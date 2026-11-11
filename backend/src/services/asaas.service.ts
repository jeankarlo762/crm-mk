import { prisma } from '../shared/config/database'
import { httpError } from '../shared/http/errors'
import { encryptSecret, decryptSecret } from '../shared/security/crypto'
import type { SubaccountInput } from '../schemas/financial.schema'

// Integração com o Asaas (pagamentos). A API key da conta RAIZ da MK fica criptografada no banco.
// Modelo: uma subconta por cliente (o dinheiro das cobranças nasce na conta do cliente).
// Docs: https://docs.asaas.com/ — auth via header `access_token`.

const CONFIG_ID = 'default'
const PROD_URL = 'https://api.asaas.com/v3'
const SANDBOX_URL = 'https://api-sandbox.asaas.com/v3'
const TIMEOUT_MS = 30_000

async function getRow() {
  return prisma.asaasConfig.findUnique({ where: { id: CONFIG_ID } })
}

async function getApiKey(): Promise<string | null> {
  const row = await getRow()
  if (!row?.apiKeyEnc || row.active === false) return null
  return decryptSecret(row.apiKeyEnc)
}

export async function getConfig() {
  const row = await getRow()
  return { configured: !!row?.apiKeyEnc, sandbox: row?.sandbox ?? true, active: row?.active ?? true }
}

export async function setConfig(data: { apiKey?: string; sandbox?: boolean; active?: boolean }) {
  const update: { apiKeyEnc?: string; sandbox?: boolean; active?: boolean } = {}
  if (data.apiKey !== undefined && data.apiKey !== '') update.apiKeyEnc = encryptSecret(data.apiKey)
  if (data.sandbox !== undefined) update.sandbox = data.sandbox
  if (data.active !== undefined) update.active = data.active
  await prisma.asaasConfig.upsert({
    where: { id: CONFIG_ID },
    create: { id: CONFIG_ID, ...update },
    update,
  })
  return getConfig()
}

// Cliente HTTP autenticado. `apiKeyOverride` permite operar com a key de uma SUBCONTA.
export async function asaasRequest<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown; apiKeyOverride?: string } = {},
): Promise<T> {
  const key = init.apiKeyOverride ?? (await getApiKey())
  if (!key) throw httpError(400, 'Asaas não configurado (defina a API key em Financeiro → Integrações)')
  const row = await getRow()
  const baseUrl = row?.sandbox === false ? PROD_URL : SANDBOX_URL
  let res: Response
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method: init.method ?? 'GET',
      headers: { 'Content-Type': 'application/json', access_token: key },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw httpError(502, 'Não foi possível falar com o Asaas')
  }
  const json = (await res.json().catch(() => ({}))) as T & { errors?: { description?: string }[] }
  if (!res.ok) throw httpError(502, json?.errors?.[0]?.description || 'Falha na chamada ao Asaas')
  return json
}

// Testa a API key consultando a conta (endpoint leve /myAccount).
export async function testConnection(): Promise<{ ok: true }> {
  await asaasRequest('/myAccount')
  return { ok: true }
}

// ─── Subcontas por cliente ──────────────────────────────────────────────────────────────────────

type AccountRow = {
  asaasAccountId: string | null
  asaasWalletId: string | null
  status: string
  asaasApiKeyEnc: string | null
  lastError: string | null
} | null

export function paymentPublic(row: AccountRow) {
  return {
    configured: !!row?.asaasApiKeyEnc,
    accountId: row?.asaasAccountId ?? null,
    walletId: row?.asaasWalletId ?? null,
    status: row ? row.status : 'NONE',
    lastError: row?.lastError ?? null,
  }
}

export async function listCustomerAccounts() {
  const customers = await prisma.customer.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true, email: true, document: true, phone: true, active: true, paymentAccount: true },
  })
  return customers.map((c) => ({
    customerId: c.id,
    name: c.name,
    email: c.email,
    document: c.document,
    phone: c.phone,
    active: c.active,
    payment: paymentPublic(c.paymentAccount),
  }))
}

export async function getCustomerPayment(customerId: string) {
  const row = await prisma.customerPaymentAccount.findUnique({ where: { customerId } })
  return paymentPublic(row)
}

// Cria a subconta Asaas do cliente usando a conta raiz. Guarda a apiKey (devolvida só uma vez) criptografada.
export async function createSubaccount(customerId: string, data: SubaccountInput) {
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } })
  if (!customer) throw httpError(404, 'Cliente não encontrado')
  const existing = await prisma.customerPaymentAccount.findUnique({ where: { customerId } })
  if (existing?.asaasApiKeyEnc) throw httpError(409, 'Este cliente já tem conta de pagamento criada')

  const digits = data.cpfCnpj.replace(/\D/g, '')
  const isCnpj = digits.length === 14
  const body: Record<string, unknown> = {
    name: data.name,
    email: data.email,
    cpfCnpj: digits,
    mobilePhone: data.mobilePhone.replace(/\D/g, ''),
    incomeValue: data.incomeValue,
    address: data.address,
    addressNumber: data.addressNumber,
    province: data.province,
    postalCode: data.postalCode.replace(/\D/g, ''),
    ...(data.birthDate && !isCnpj ? { birthDate: data.birthDate } : {}),
    ...(isCnpj ? { companyType: data.companyType || 'LIMITED' } : {}),
  }

  try {
    const res = await asaasRequest<{ id: string; apiKey: string; walletId: string }>('/accounts', { method: 'POST', body })
    const saved = await prisma.customerPaymentAccount.upsert({
      where: { customerId },
      create: { customerId, asaasAccountId: res.id, asaasApiKeyEnc: encryptSecret(res.apiKey), asaasWalletId: res.walletId, status: 'ACTIVE' },
      update: { asaasAccountId: res.id, asaasApiKeyEnc: encryptSecret(res.apiKey), asaasWalletId: res.walletId, status: 'ACTIVE', lastError: null },
    })
    return paymentPublic(saved)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Falha ao criar subconta'
    await prisma.customerPaymentAccount.upsert({
      where: { customerId },
      create: { customerId, status: 'ERROR', lastError: msg.slice(0, 500) },
      update: { status: 'ERROR', lastError: msg.slice(0, 500) },
    })
    throw err
  }
}
