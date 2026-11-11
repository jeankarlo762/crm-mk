import { prisma } from '../shared/config/database'
import { env } from '../shared/config/env'
import { decryptSecret, encryptSecret } from '../shared/security/crypto'

/**
 * Credenciais OAuth do Google Calendar. Configuráveis pela tela de Configurações (guardadas no banco, com o segredo
 * criptografado); as variáveis de ambiente GOOGLE_OAUTH_* continuam valendo como alternativa quando a tela não foi usada.
 * O que está salvo no banco tem prioridade, campo a campo.
 */

const ID = 'default'
const CACHE_MS = 15_000

export interface GoogleConfig { clientId: string; clientSecret: string; redirectUri: string; appUrl: string }

async function row() {
  try {
    return await prisma.googleCalendarSettings.findUnique({ where: { id: ID } })
  } catch {
    return null // tabela ainda não migrada: usa só as variáveis de ambiente
  }
}

function secretOf(r: { clientSecretEnc: string | null } | null): string | undefined {
  if (r?.clientSecretEnc) {
    try { return decryptSecret(r.clientSecretEnc) } catch { /* ENCRYPTION_KEY mudou: trata como não configurado */ return undefined }
  }
  return env.GOOGLE_OAUTH_CLIENT_SECRET
}

export const defaultAppUrl = (): string => (env.APP_URL ?? env.CORS_ORIGINS?.split(',')[0]?.trim() ?? 'http://localhost:5173').replace(/\/$/, '')

let cache: { at: number; value: GoogleConfig | null } | null = null
export const invalidateGoogleConfig = () => { cache = null }

/** Configuração em uso (banco por cima das variáveis de ambiente), ou null se estiver incompleta. */
export async function getEffectiveConfig(): Promise<GoogleConfig | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value
  const r = await row()
  const clientId = r?.clientId || env.GOOGLE_OAUTH_CLIENT_ID
  const clientSecret = secretOf(r)
  const redirectUri = r?.redirectUri || env.GOOGLE_OAUTH_REDIRECT_URI
  const value = clientId && clientSecret && redirectUri
    ? { clientId, clientSecret, redirectUri, appUrl: (r?.appUrl || defaultAppUrl()).replace(/\/$/, '') }
    : null
  cache = { at: Date.now(), value }
  return value
}

export interface AdminView {
  configured: boolean
  /** De onde vêm as credenciais em uso: 'db' (tela de Configurações), 'env' (variáveis do servidor) ou 'none'. */
  source: 'db' | 'env' | 'none'
  clientId: string
  hasSecret: boolean
  redirectUri: string
  appUrl: string
}

/** Visão para a tela de Configurações (nunca devolve o segredo). */
export async function getAdminView(): Promise<AdminView> {
  const r = await row()
  const cfg = await getEffectiveConfig()
  const fromDb = !!(r?.clientId || r?.clientSecretEnc || r?.redirectUri || r?.appUrl)
  return {
    configured: !!cfg,
    source: !cfg ? 'none' : fromDb ? 'db' : 'env',
    clientId: r?.clientId ?? env.GOOGLE_OAUTH_CLIENT_ID ?? '',
    hasSecret: !!(r?.clientSecretEnc || env.GOOGLE_OAUTH_CLIENT_SECRET),
    redirectUri: r?.redirectUri ?? env.GOOGLE_OAUTH_REDIRECT_URI ?? '',
    appUrl: r?.appUrl ?? env.APP_URL ?? '',
  }
}

export interface SaveInput { clientId?: string; clientSecret?: string; redirectUri?: string; appUrl?: string }

/** Salva os campos informados. Segredo vazio mantém o atual; os demais campos vazios são limpos. */
export async function saveConfig(input: SaveInput): Promise<void> {
  const data = {
    ...(input.clientId !== undefined && { clientId: input.clientId.trim() || null }),
    ...(input.redirectUri !== undefined && { redirectUri: input.redirectUri.trim() || null }),
    ...(input.appUrl !== undefined && { appUrl: input.appUrl.trim().replace(/\/$/, '') || null }),
    ...(input.clientSecret && { clientSecretEnc: encryptSecret(input.clientSecret.trim()) }),
  }
  await prisma.googleCalendarSettings.upsert({ where: { id: ID }, create: { id: ID, ...data }, update: data })
  invalidateGoogleConfig()
}

/** Apaga o que foi salvo na tela (volta a valer só as variáveis de ambiente, se existirem). */
export async function clearConfig(): Promise<void> {
  await prisma.googleCalendarSettings.deleteMany({ where: { id: ID } })
  invalidateGoogleConfig()
}
