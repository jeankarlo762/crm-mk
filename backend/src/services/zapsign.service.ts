import crypto from 'node:crypto'
import { prisma } from '../shared/config/database'
import { httpError } from '../shared/http/errors'
import { encryptSecret, decryptSecret } from '../shared/security/crypto'

// Integração com o ZapSign (assinatura eletrônica). O token é configurado em Integrações
// e guardado criptografado. Docs: https://docs.zapsign.com.br/

const CONFIG_ID = 'default'
const PROD_URL = 'https://api.zapsign.com.br/api/v1'
const SANDBOX_URL = 'https://sandbox.api.zapsign.com.br/api/v1'
const TIMEOUT_MS = 30_000

async function getRow() {
  return prisma.zapSignConfig.findUnique({ where: { id: CONFIG_ID } })
}

async function getToken(): Promise<string | null> {
  const row = await getRow()
  if (!row?.apiTokenEnc || row.active === false) return null
  return decryptSecret(row.apiTokenEnc)
}

// Config pública (sem expor o token) para a tela.
export async function getConfig() {
  const row = await getRow()
  return {
    configured: !!row?.apiTokenEnc,
    sandbox: row?.sandbox ?? false,
    active: row?.active ?? true,
    // Segredo do path do webhook: vai na URL cadastrada no painel do ZapSign (…/webhook/<segredo>).
    webhookSecret: await ensureWebhookSecret(),
  }
}

// Segredo aleatório que autentica o remetente do webhook. Gerado uma vez e guardado criptografado.
async function ensureWebhookSecret(): Promise<string> {
  const row = await getRow()
  if (row?.webhookSecretEnc) return decryptSecret(row.webhookSecretEnc)
  const secret = crypto.randomBytes(24).toString('hex')
  await prisma.zapSignConfig.upsert({
    where: { id: CONFIG_ID },
    create: { id: CONFIG_ID, webhookSecretEnc: encryptSecret(secret) },
    update: { webhookSecretEnc: encryptSecret(secret) },
  })
  return secret
}

export async function getWebhookSecret(): Promise<string | null> {
  const row = await getRow()
  return row?.webhookSecretEnc ? decryptSecret(row.webhookSecretEnc) : null
}

export async function setConfig(data: { apiToken?: string; sandbox?: boolean; active?: boolean }) {
  const update: { apiTokenEnc?: string; sandbox?: boolean; active?: boolean } = {}
  if (data.apiToken !== undefined && data.apiToken !== '') update.apiTokenEnc = encryptSecret(data.apiToken)
  if (data.sandbox !== undefined) update.sandbox = data.sandbox
  if (data.active !== undefined) update.active = data.active
  await prisma.zapSignConfig.upsert({
    where: { id: CONFIG_ID },
    create: { id: CONFIG_ID, ...update },
    update,
  })
  return getConfig()
}

interface CreateDocInput {
  name: string
  base64Pdf: string
  signerName: string
  signerEmail?: string | null
  signerPhone?: string | null
  externalId: string
}

// Cria o documento no ZapSign a partir do PDF e adiciona o signatário; o ZapSign envia o link por e-mail/WhatsApp.
export async function createDocument(input: CreateDocInput): Promise<{ token: string; signUrl: string | null }> {
  const token = await getToken()
  if (!token) throw httpError(400, 'ZapSign não configurado (defina o token em Financeiro → Integrações)')
  const row = await getRow()
  const baseUrl = row?.sandbox ? SANDBOX_URL : PROD_URL
  await ensureWebhookSecret()

  const signer: Record<string, unknown> = { name: input.signerName, send_automatic_email: true }
  if (input.signerEmail) signer.email = input.signerEmail
  if (input.signerPhone) {
    signer.phone_country = '55'
    signer.phone_number = input.signerPhone.replace(/\D/g, '').replace(/^55/, '')
    signer.send_automatic_whatsapp = true
  }

  let res: Response
  try {
    res = await fetch(`${baseUrl}/docs/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: input.name, base64_pdf: input.base64Pdf, external_id: input.externalId, signers: [signer] }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw httpError(502, 'Não foi possível falar com o ZapSign')
  }

  const json = (await res.json().catch(() => ({}))) as {
    token?: string; signers?: { sign_url?: string }[]; message?: string; error?: string
  }
  if (!res.ok || !json.token) throw httpError(502, json.message || json.error || 'Falha ao criar documento no ZapSign')
  return { token: json.token, signUrl: json.signers?.[0]?.sign_url ?? null }
}

export interface ZapSignWebhook {
  token?: string
  externalId?: string
  status?: string
  signedFileUrl?: string
  isSigned: boolean
}

// Normaliza o payload do webhook do ZapSign para o que precisamos.
export function parseWebhook(body: unknown): ZapSignWebhook {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
  const status = str(b.status) ?? ''
  const signedFileUrl = str(b.signed_file) ?? str(b.signed_file_url)
  const eventType = str(b.event_type) ?? ''
  return {
    token: str(b.token),
    externalId: str(b.external_id),
    status,
    signedFileUrl,
    isSigned: status === 'signed' || eventType === 'doc_signed' || !!signedFileUrl,
  }
}
