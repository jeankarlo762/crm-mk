import jwt from 'jsonwebtoken'
import { prisma } from '../shared/config/database'
import { env } from '../shared/config/env'
import { decryptSecret, encryptSecret } from '../shared/security/crypto'
import { httpError } from '../shared/http/errors'
import { defaultAppUrl, getEffectiveConfig, type GoogleConfig } from './google-config.service'

/**
 * Google Calendar por usuário (OAuth 2.0 com refresh token criptografado). Cada reunião vira um evento no calendário
 * principal do responsável, com link do Google Meet gerado pelo próprio Google (conferenceData). Sem dependência do SDK:
 * só chamadas REST. Falhas aqui nunca impedem de salvar a reunião no CRM (quem chama grava o erro e permite tentar de novo).
 */

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const API = 'https://www.googleapis.com/calendar/v3'
const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events']
export const MEETING_TZ = 'America/Sao_Paulo'
const TIMEOUT_MS = 15_000

export class GoogleReconnectError extends Error {}

export async function isGoogleConfigured(): Promise<boolean> {
  return !!(await getEffectiveConfig())
}

/** Endereço do frontend para onde o usuário volta depois de autorizar. */
export async function appUrl(): Promise<string> {
  return (await getEffectiveConfig())?.appUrl ?? defaultAppUrl()
}

async function requireConfigured(): Promise<GoogleConfig> {
  const cfg = await getEffectiveConfig()
  if (!cfg) throw httpError(503, 'Integração com o Google Calendar não configurada (Configurações > Google Calendar)')
  return cfg
}

// O "state" do OAuth é um JWT curto assinado: prova que o retorno do Google pertence ao usuário que iniciou a conexão.
export function signState(userId: string): string {
  return jwt.sign({ sub: userId, purpose: 'gcal' }, env.JWT_SECRET, { expiresIn: '10m' })
}
export function verifyState(state: string): string {
  const d = jwt.verify(state, env.JWT_SECRET, { algorithms: ['HS256'] }) as { sub?: string; purpose?: string }
  if (d.purpose !== 'gcal' || !d.sub) throw new Error('state inválido')
  return d.sub
}

export async function buildAuthUrl(userId: string): Promise<string> {
  const cfg = await requireConfigured()
  const q = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline', // refresh token
    prompt: 'consent', // garante o refresh token mesmo em reconexões
    include_granted_scopes: 'true',
    state: signState(userId),
  })
  return `${AUTH_URL}?${q.toString()}`
}

async function postForm(url: string, body: Record<string, string>) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  return { ok: res.ok, status: res.status, json }
}

function emailFromIdToken(idToken: unknown): string | null {
  if (typeof idToken !== 'string') return null
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as { email?: string }
    return payload.email ?? null
  } catch {
    return null
  }
}

const cache = new Map<string, { token: string; until: number }>()

/** Conclui a autorização: troca o código pelo refresh token e guarda criptografado. Devolve o usuário que conectou. */
export async function completeOAuth(code: string, state: string): Promise<string> {
  const cfg = await requireConfigured()
  const userId = verifyState(state)
  const r = await postForm(TOKEN_URL, {
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: cfg.redirectUri,
    grant_type: 'authorization_code',
  })
  if (!r.ok) throw new Error(`Google recusou o código (${r.status}): ${String(r.json.error_description ?? r.json.error ?? '')}`)
  const refresh = r.json.refresh_token
  if (typeof refresh !== 'string') {
    throw new Error('O Google não devolveu o refresh token. Remova o acesso do CRM em myaccount.google.com/permissions e conecte de novo.')
  }
  const data = { googleEmail: emailFromIdToken(r.json.id_token), refreshTokenEnc: encryptSecret(refresh), connectedAt: new Date() }
  await prisma.googleCalendarAccount.upsert({ where: { userId }, create: { userId, ...data }, update: data })
  cache.delete(userId)
  return userId
}

export async function getConnection(userId: string) {
  return prisma.googleCalendarAccount.findUnique({ where: { userId }, select: { googleEmail: true, connectedAt: true } })
}

export async function connectedUserIds(userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set()
  const rows = await prisma.googleCalendarAccount.findMany({ where: { userId: { in: userIds } }, select: { userId: true } })
  return new Set(rows.map((r) => r.userId))
}

export async function disconnect(userId: string): Promise<void> {
  const acc = await prisma.googleCalendarAccount.findUnique({ where: { userId } })
  cache.delete(userId)
  if (!acc) return
  await prisma.googleCalendarAccount.delete({ where: { userId } })
  // Revoga no Google (melhor esforço: se falhar, a conexão local já foi removida).
  try {
    await postForm(REVOKE_URL, { token: decryptSecret(acc.refreshTokenEnc) })
  } catch { /* ignore */ }
}

async function accessToken(userId: string): Promise<string> {
  const hit = cache.get(userId)
  if (hit && hit.until > Date.now() + 60_000) return hit.token
  const cfg = await requireConfigured()
  const acc = await prisma.googleCalendarAccount.findUnique({ where: { userId } })
  if (!acc) throw new GoogleReconnectError('Google Calendar não conectado')
  const r = await postForm(TOKEN_URL, {
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    refresh_token: decryptSecret(acc.refreshTokenEnc),
    grant_type: 'refresh_token',
  })
  if (!r.ok) {
    // invalid_grant = o usuário revogou o acesso (ou a senha mudou): a conexão não serve mais.
    if (r.json.error === 'invalid_grant') {
      await prisma.googleCalendarAccount.delete({ where: { userId } }).catch(() => undefined)
      throw new GoogleReconnectError('A conexão com o Google expirou. Reconecte o Google Calendar.')
    }
    throw new Error(`Falha ao renovar o acesso ao Google (${r.status})`)
  }
  const token = String(r.json.access_token)
  cache.set(userId, { token, until: Date.now() + Number(r.json.expires_in ?? 3600) * 1000 })
  return token
}

export interface EventInput {
  id: string
  title: string
  startsAt: Date
  endsAt: Date
  clientName: string
  clientPhone?: string | null
  clientEmail?: string | null
  notes?: string | null
}

/** Corpo do evento no formato do Google Calendar (puro, testável). `withMeet` pede a criação do link do Meet. */
export function buildEventBody(m: EventInput, withMeet: boolean) {
  const description = [
    `Cliente: ${m.clientName}`,
    m.clientPhone ? `Telefone: ${m.clientPhone}` : null,
    m.clientEmail ? `E-mail: ${m.clientEmail}` : null,
    m.notes ? `\n${m.notes}` : null,
    '\nAgendado pelo CRM Grupo MK',
  ].filter(Boolean).join('\n')
  return {
    summary: m.title,
    description,
    start: { dateTime: m.startsAt.toISOString(), timeZone: MEETING_TZ },
    end: { dateTime: m.endsAt.toISOString(), timeZone: MEETING_TZ },
    ...(m.clientEmail ? { attendees: [{ email: m.clientEmail, displayName: m.clientName }] } : {}),
    ...(withMeet ? { conferenceData: { createRequest: { requestId: `crm-${m.id}`, conferenceSolutionKey: { type: 'hangoutsMeet' } } } } : {}),
  }
}

async function call(userId: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken(userId)}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (res.status === 204) return {} as Record<string, unknown>
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string } }
  if (!res.ok) {
    if (res.status === 401) cache.delete(userId)
    throw new Error(`Google Calendar (${res.status}): ${json.error?.message ?? 'erro desconhecido'}`)
  }
  return json
}

export function meetLinkOf(ev: Record<string, unknown>): string | null {
  if (typeof ev.hangoutLink === 'string') return ev.hangoutLink
  const entry = (ev.conferenceData as { entryPoints?: { entryPointType?: string; uri?: string }[] } | undefined)?.entryPoints?.find((e) => e.entryPointType === 'video')
  return entry?.uri ?? null
}

// Convidados só recebem e-mail do Google quando o evento tem o e-mail do cliente.
const sendUpdates = (m: EventInput) => (m.clientEmail ? 'all' : 'none')

export async function createEvent(userId: string, m: EventInput): Promise<{ eventId: string; meetLink: string | null }> {
  const ev = await call(userId, 'POST', `/calendars/primary/events?conferenceDataVersion=1&sendUpdates=${sendUpdates(m)}`, buildEventBody(m, true))
  return { eventId: String(ev.id), meetLink: meetLinkOf(ev) }
}

/** Atualiza data/título/etc. Não recria a conferência: o link do Meet continua o mesmo. */
export async function updateEvent(userId: string, eventId: string, m: EventInput): Promise<{ meetLink: string | null }> {
  const ev = await call(userId, 'PATCH', `/calendars/primary/events/${encodeURIComponent(eventId)}?conferenceDataVersion=1&sendUpdates=${sendUpdates(m)}`, buildEventBody(m, false))
  return { meetLink: meetLinkOf(ev) }
}

export async function deleteEvent(userId: string, eventId: string): Promise<void> {
  try {
    await call(userId, 'DELETE', `/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=none`)
  } catch (err) {
    // Já apagado no Google (404/410) é o estado desejado.
    if (/\((404|410)\)/.test(err instanceof Error ? err.message : '')) return
    throw err
  }
}
