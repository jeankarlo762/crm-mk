import crypto from 'node:crypto'
import { env } from '../shared/config/env'
import { createSystemAlert } from './system-alert.service'

// WhatsApp das campanhas via Evolution API v2 (código aberto, roda como serviço "evolution-api" no projeto do Railway).
// A sessão do WhatsApp fica na Evolution (schema evolution_api do mesmo Postgres); o CRM só fala com ela por HTTP,
// pela rede privada do Railway. Mesma interface do antigo baileys.service.ts (getInfo/connect/disconnect/sendMessage/
// onIncomingMessage), com o parâmetro `tenantId` mantido por compatibilidade: hoje só a campanha usa, numa instância única.

type Status = 'disconnected' | 'connecting' | 'connected'

const state: { status: Status; qrDataUrl: string | null; lastError: string | null } = { status: 'disconnected', qrDataUrl: null, lastError: null }
// Chave lógica que recebe as mensagens (a campanha). Atualizada no connect().
let activeKey = 'campaign-broadcast'

const REQUEST_TIMEOUT_MS = 20_000
const POLL_IDLE_MS = 15_000
const POLL_CONNECTING_MS = 3_000

const instanceName = () => env.EVOLUTION_INSTANCE
export function isConfigured(): boolean {
  return !!env.EVOLUTION_API_URL && !!env.EVOLUTION_API_KEY
}
const NOT_CONFIGURED = 'Evolution API não configurada (defina EVOLUTION_API_URL e EVOLUTION_API_KEY no backend)'

// ── Cliente HTTP ────────────────────────────────────────────────────────────────────────────────────

class EvolutionError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function call<T = any>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  if (!isConfigured()) throw new EvolutionError(NOT_CONFIGURED, 0)
  const res = await fetch(`${env.EVOLUTION_API_URL!.replace(/\/+$/, '')}${path}`, {
    method,
    headers: { apikey: env.EVOLUTION_API_KEY!, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  const text = await res.text()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data: any
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const r = data && typeof data === 'object' ? (data.response?.message ?? data.message ?? data.error) : data
    const msg = Array.isArray(r) ? r.join('; ') : typeof r === 'string' ? r : JSON.stringify(r ?? `HTTP ${res.status}`)
    throw new EvolutionError(`Evolution: ${msg}`, res.status)
  }
  return data as T
}

const enc = (s: string) => encodeURIComponent(s)

// ── Status / QR ─────────────────────────────────────────────────────────────────────────────────────

function toDataUrl(qr: unknown): string | null {
  if (typeof qr !== 'string' || !qr) return null
  return qr.startsWith('data:') ? qr : `data:image/png;base64,${qr}`
}

function applyState(raw: unknown): void {
  state.status = raw === 'open' ? 'connected' : raw === 'connecting' ? 'connecting' : 'disconnected'
  if (state.status !== 'connecting') state.qrDataUrl = null
}

// GET /instance/connect: com a instância "connecting" devolve o QR atual ({ base64, code, ... }) sem reiniciar o fluxo;
// com "close" inicia um novo; com "open" devolve o connectionState.
async function fetchQr(): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data: any = await call('GET', `/instance/connect/${enc(instanceName())}`)
  const qr = toDataUrl(data?.base64 ?? data?.qrcode?.base64)
  if (data?.instance?.state) applyState(data.instance.state)
  else if (qr) state.status = 'connecting'
  if (qr) state.qrDataUrl = qr
}

/** Consulta o status na Evolution e atualiza o cache em memória. */
export async function refreshInfo(): Promise<void> {
  if (!isConfigured()) {
    state.status = 'disconnected'
    state.qrDataUrl = null
    state.lastError = NOT_CONFIGURED
    return
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await call('GET', `/instance/connectionState/${enc(instanceName())}`)
    applyState(data?.instance?.state)
    if (state.status === 'connecting') await fetchQr()
    state.lastError = null
  } catch (err) {
    state.lastError = err instanceof Error ? err.message : String(err)
    // Instância inexistente = desconectado. Falha de rede não derruba o status na hora (o loop da campanha já espera/pausa).
    if (err instanceof EvolutionError && (err.status === 404 || err.status === 401 || err.status === 403)) {
      state.status = 'disconnected'
      state.qrDataUrl = null
    }
  }
}

// Síncrono de propósito (o loop de disparo consulta a cada 2s): devolve o cache mantido pelo poller.
export function getInfo(_tenantId?: string) {
  return { status: state.status, qr: state.qrDataUrl, ...(state.lastError ? { error: state.lastError } : {}) }
}

let pollTimer: ReturnType<typeof setTimeout> | null = null
function schedulePoll(): void {
  if (pollTimer) clearTimeout(pollTimer)
  pollTimer = setTimeout(async () => {
    await refreshInfo()
    schedulePoll()
  }, state.status === 'connecting' ? POLL_CONNECTING_MS : POLL_IDLE_MS)
  pollTimer.unref?.()
}

// ── Webhook (mensagens recebidas) ───────────────────────────────────────────────────────────────────

/** Segredo do path do webhook, derivado do JWT_SECRET (não precisa de variável nova). */
export function webhookSecret(): string {
  return crypto.createHmac('sha256', env.JWT_SECRET).update('whatsapp-webhook').digest('hex').slice(0, 40)
}

export function webhookUrl(): string | null {
  if (!env.WHATSAPP_WEBHOOK_BASE_URL) return null
  return `${env.WHATSAPP_WEBHOOK_BASE_URL.replace(/\/+$/, '')}/api/public/whatsapp/webhook/${webhookSecret()}`
}

const WEBHOOK_EVENTS = ['MESSAGES_UPSERT', 'CONNECTION_UPDATE', 'QRCODE_UPDATED']

async function ensureWebhook(): Promise<void> {
  const url = webhookUrl()
  if (!url) {
    console.warn('[WhatsApp/Evolution] WHATSAPP_WEBHOOK_BASE_URL ausente: respostas às campanhas não serão registradas')
    return
  }
  try {
    await call('POST', `/webhook/set/${enc(instanceName())}`, {
      webhook: { enabled: true, url, byEvents: false, base64: false, events: WEBHOOK_EVENTS },
    })
  } catch (err) {
    console.error('[WhatsApp/Evolution] Falha ao configurar o webhook:', err)
  }
}

type IncomingHandler = (tenantId: string, phoneDigits: string) => void | Promise<void>
const incomingHandlers: IncomingHandler[] = []
export function onIncomingMessage(handler: IncomingHandler): void {
  incomingHandlers.push(handler)
}

// Telefone de quem escreveu. Contatos com LID (@lid): a Evolution troca remoteJid pelo remoteJidAlt quando tem o número.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function senderPhone(key: any): string | null {
  for (const c of [key?.remoteJid, key?.remoteJidAlt, key?.senderPn, key?.participantAlt]) {
    if (typeof c === 'string' && c.endsWith('@s.whatsapp.net')) return c.split('@')[0].split(':')[0]
  }
  return null
}

// "messages.upsert" (webhook) ou "MESSAGES_UPSERT" (nome do evento na configuração) → "messages_upsert"
const normEvent = (e: unknown) => String(e ?? '').toLowerCase().replace(/\./g, '_')

/** Processa o POST do webhook da Evolution. Retorna sem erro em payload irrelevante. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function handleWebhook(body: any): Promise<{ handled: boolean }> {
  if (!body || typeof body !== 'object') return { handled: false }
  if (typeof body.instance === 'string' && body.instance !== instanceName()) return { handled: false }
  const event = normEvent(body.event)
  const data = body.data

  if (event === 'connection_update') {
    if (data?.state) applyState(data.state)
    schedulePoll()
    return { handled: true }
  }
  if (event === 'qrcode_updated') {
    const qr = toDataUrl(data?.qrcode?.base64 ?? data?.base64)
    if (qr) { state.qrDataUrl = qr; state.status = 'connecting' }
    return { handled: true }
  }
  if (event !== 'messages_upsert') return { handled: false }

  let handled = false
  for (const m of Array.isArray(data) ? data : [data]) {
    const key = m?.key
    if (!key || key.fromMe) continue
    const jid: string = key.remoteJid ?? ''
    if (jid.endsWith('@g.us') || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) continue
    const phone = senderPhone(key)
    if (!phone) continue
    handled = true
    for (const h of incomingHandlers) {
      try { await h(activeKey, phone) } catch (err) { console.error('[WhatsApp/Evolution] Erro ao processar mensagem recebida:', err) }
    }
  }
  return { handled }
}

// ── Conexão ─────────────────────────────────────────────────────────────────────────────────────────

async function ensureInstance(): Promise<void> {
  try {
    await call('GET', `/instance/connectionState/${enc(instanceName())}`)
  } catch (err) {
    if (!(err instanceof EvolutionError && err.status === 404)) throw err
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const created: any = await call('POST', '/instance/create', { instanceName: instanceName(), qrcode: true, integration: 'WHATSAPP-BAILEYS' })
    const qr = toDataUrl(created?.qrcode?.base64)
    if (qr) { state.qrDataUrl = qr; state.status = 'connecting' }
  }
}

export async function connect(tenantId: string): Promise<void> {
  activeKey = tenantId
  if (!isConfigured()) {
    state.lastError = NOT_CONFIGURED
    throw Object.assign(new Error(NOT_CONFIGURED), { statusCode: 400 })
  }
  await ensureInstance()
  await ensureWebhook()
  await refreshInfo()
  if (state.status === 'disconnected') {
    await fetchQr()
    if (state.status === 'disconnected' && state.qrDataUrl) state.status = 'connecting'
  }
  schedulePoll()
}

export async function disconnect(_tenantId?: string): Promise<void> {
  if (isConfigured()) {
    // 400 = instância já desconectada.
    try { await call('DELETE', `/instance/logout/${enc(instanceName())}`) } catch (err) {
      if (!(err instanceof EvolutionError && (err.status === 400 || err.status === 404))) console.error('[WhatsApp/Evolution] Erro ao desconectar:', err)
    }
  }
  state.status = 'disconnected'
  state.qrDataUrl = null
}

// ── Envio ───────────────────────────────────────────────────────────────────────────────────────────

// Variações de um telefone brasileiro (com e sem o 9º dígito): alguns números estão no WhatsApp com o 9, outros sem.
export function brazilCandidates(raw: string): string[] {
  const digits = raw.replace(/\D/g, '')
  if (raw.trim().startsWith('+') && !digits.startsWith('55')) return [digits]
  const base = digits.startsWith('55') ? digits : `55${digits}`
  const set = new Set<string>([base])
  if (base.length === 13 && base[4] === '9') set.add(base.slice(0, 4) + base.slice(5))
  if (base.length === 12) set.add(`${base.slice(0, 4)}9${base.slice(4)}`)
  return [...set]
}

// Descobre o número que realmente existe no WhatsApp. null = nenhuma variação existe.
async function resolveNumber(raw: string): Promise<string | null> {
  const candidates = brazilCandidates(raw)
  try {
    const res = await call<Array<{ exists?: boolean; jid?: string; number?: string }>>('POST', `/chat/whatsappNumbers/${enc(instanceName())}`, { numbers: candidates })
    const rows = Array.isArray(res) ? res : []
    const digits = (v?: string) => (v ?? '').split('@')[0].replace(/\D/g, '')
    // Mantém a ordem de preferência dos candidatos (o número como cadastrado primeiro).
    for (const c of candidates) {
      const hit = rows.find((r) => r?.exists && digits(r.number) === c)
      if (hit) return hit.jid || c
    }
    const any = rows.find((r) => r?.exists)
    if (any) return any.jid || digits(any.number) || candidates[0]
    return rows.length > 0 ? null : candidates[0]
  } catch (err) {
    // Verificação indisponível: tenta enviar para o número como cadastrado (a Evolution devolve erro se não existir).
    console.warn('[WhatsApp/Evolution] Falha ao verificar número, enviando sem checagem:', err instanceof Error ? err.message : err)
    return candidates[0]
  }
}

// Retorna { ok, error }: campaign.service.ts usa para marcar o destinatário como enviado/falhou.
// Erro começando com "WhatsApp não conectado" faz a campanha pausar sem consumir a fila.
export async function sendMessage(tenantId: string, to: string, text: string): Promise<{ ok: boolean; error?: string }> {
  if (state.status !== 'connected') {
    const error = `WhatsApp não conectado (status=${state.status})`
    console.warn(`[WhatsApp/Evolution] Mensagem não enviada: ${error}`)
    await createSystemAlert({ tenantId, channel: 'WHATSAPP', context: 'envio-mensagem', recipient: to, error })
    return { ok: false, error }
  }
  try {
    const number = await resolveNumber(to)
    if (!number) {
      console.warn(`[WhatsApp/Evolution] Número ${to} não encontrado no WhatsApp — mensagem não enviada`)
      return { ok: false, error: 'Número não encontrado no WhatsApp' }
    }
    await call('POST', `/message/sendText/${enc(instanceName())}`, { number, text })
    console.log(`[WhatsApp/Evolution] Mensagem enviada para ${number}`)
    return { ok: true }
  } catch (err) {
    // Sessão caiu do lado da Evolution: trata como desconexão (pausa a campanha em vez de queimar o destinatário).
    await refreshInfo()
    if (state.status !== 'connected') return { ok: false, error: `WhatsApp não conectado (status=${state.status})` }
    const error = err instanceof Error ? err.message : String(err)
    console.error(`[WhatsApp/Evolution] Erro ao enviar mensagem para ${to}:`, err)
    await createSystemAlert({ tenantId, channel: 'WHATSAPP', context: 'envio-mensagem', recipient: to, error })
    return { ok: false, error }
  }
}

// Na inicialização: lê o status atual (a sessão continua viva na Evolution entre reinícios do backend),
// garante o webhook e começa o polling.
if (isConfigured() && !process.env.VITEST) {
  refreshInfo()
    .then(async () => {
      if (state.status !== 'disconnected') await ensureWebhook()
      schedulePoll()
    })
    .catch((err) => console.error('[WhatsApp/Evolution] Erro na inicialização:', err))
}
