import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authenticate } from '../middlewares/auth'
import { httpError } from '../utils/errors'
import { audit } from '../utils/audit'
import { LIMITS, idParam, optionalText, requiredText } from '../utils/validation'
import * as meetings from '../services/meeting.service'
import * as google from '../services/google-calendar.service'
import * as googleConfig from '../services/google-config.service'
import { requireAdmin } from '../middlewares/auth'

const isoDate = z.string().datetime({ offset: true, message: 'Data/hora inválida' }).transform((v) => new Date(v))
const optionalEmail = z.string().trim().max(LIMITS.short).email('E-mail inválido').nullish().or(z.literal('').transform(() => null))
const optionalLink = z.string().trim().url('Link inválido').max(500).nullish().or(z.literal('').transform(() => null))

const shape = {
  title: requiredText(LIMITS.short, 'Título'),
  startsAt: isoDate,
  endsAt: isoDate,
  ownerId: z.string().min(1).max(64).nullish(),
  leadId: z.string().min(1).max(64).nullish(),
  clientName: requiredText(LIMITS.short, 'Nome do cliente'),
  clientPhone: optionalText(40),
  clientEmail: optionalEmail,
  notes: optionalText(LIMITS.long),
  meetLink: optionalLink,
  status: z.enum(meetings.MEETING_STATUSES),
}
const createSchema = z.object({ ...shape, status: shape.status.optional() }).refine((v) => v.endsAt > v.startsAt, { message: 'O fim da reunião deve ser depois do início', path: ['endsAt'] })
const updateSchema = z.object(shape).partial()

const listQuery = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  // ids separados por vírgula
  ownerIds: z.string().max(2000).optional().transform((v) => (v ? v.split(',').map((x) => x.trim()).filter(Boolean) : undefined)),
})

export async function calendarRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  app.get('/meetings', async (request, reply) => {
    const q = listQuery.parse(request.query)
    return reply.send(await meetings.listMeetings(q, request.user))
  })

  app.post('/meetings', async (request, reply) => {
    const input = createSchema.parse(request.body)
    const created = await meetings.createMeeting(input, request.user)
    audit('meeting.created', { meetingId: created.id, by: request.user.id })
    return reply.status(201).send(created)
  })

  app.patch('/meetings/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = updateSchema.parse(request.body)
    return reply.send(await meetings.updateMeeting(id, input, request.user))
  })

  app.post('/meetings/:id/sync', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await meetings.resyncMeeting(id, request.user))
  })

  app.delete('/meetings/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    await meetings.deleteMeeting(id, request.user)
    audit('meeting.deleted', { meetingId: id, by: request.user.id })
    return reply.send({ success: true })
  })

  app.get('/users', async (request, reply) => reply.send(await meetings.calendarUsers(request.user)))

  // ── Conexão do usuário logado com o Google Calendar ──
  app.get('/google/status', async (request, reply) => {
    const conn = await google.getConnection(request.user.id)
    return reply.send({ configured: await google.isGoogleConfigured(), connected: !!conn, email: conn?.googleEmail ?? null, connectedAt: conn?.connectedAt ?? null })
  })

  app.post('/google/connect', async (request, reply) => {
    if (!(await google.isGoogleConfigured())) throw httpError(503, 'O administrador ainda não configurou a integração com o Google (Configurações > Google Calendar)')
    return reply.send({ url: await google.buildAuthUrl(request.user.id) })
  })

  // ── Credenciais do Google (tela de Configurações, só ADMIN) ──
  const configBody = z.object({
    clientId: z.string().trim().max(300).optional(),
    clientSecret: z.string().trim().max(300).optional(), // vazio = mantém o atual
    redirectUri: z.string().trim().url('URL de retorno inválida').max(500).or(z.literal('')).optional(),
    appUrl: z.string().trim().url('Endereço do CRM inválido').max(500).or(z.literal('')).optional(),
  })

  // Sugestões para a tela: o backend vê a própria URL pública e a origem do frontend que fez a chamada.
  const suggestions = (request: { headers: Record<string, string | string[] | undefined> }) => {
    const h = (k: string) => { const v = request.headers[k]; return Array.isArray(v) ? v[0] : v }
    const host = h('x-forwarded-host') ?? h('host')
    const proto = h('x-forwarded-proto')?.split(',')[0] ?? (host?.startsWith('localhost') ? 'http' : 'https')
    return { suggestedRedirectUri: host ? `${proto}://${host}/api/public/google-calendar/callback` : '', suggestedAppUrl: h('origin') ?? '' }
  }

  app.get('/google/config', { preHandler: [requireAdmin] }, async (request, reply) => {
    return reply.send({ ...(await googleConfig.getAdminView()), ...suggestions(request) })
  })

  app.put('/google/config', { preHandler: [requireAdmin] }, async (request, reply) => {
    const input = configBody.parse(request.body)
    await googleConfig.saveConfig(input)
    audit('integration.google_calendar.updated', { by: request.user.id, secretChanged: !!input.clientSecret })
    return reply.send({ ...(await googleConfig.getAdminView()), ...suggestions(request) })
  })

  app.delete('/google/config', { preHandler: [requireAdmin] }, async (request, reply) => {
    await googleConfig.clearConfig()
    audit('integration.google_calendar.cleared', { by: request.user.id })
    return reply.send({ ...(await googleConfig.getAdminView()), ...suggestions(request) })
  })

  app.delete('/google', async (request, reply) => {
    await google.disconnect(request.user.id)
    audit('google_calendar.disconnected', { by: request.user.id })
    return reply.send({ success: true })
  })
}

/** Retorno do OAuth do Google (rota PÚBLICA: quem chama é o navegador vindo do Google; a segurança está no `state` assinado). */
export async function googleCalendarCallbackRoutes(app: FastifyInstance) {
  app.get('/callback', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const q = z.object({ code: z.string().max(2048).optional(), state: z.string().max(2048).optional(), error: z.string().max(200).optional() }).parse(request.query)
    const base = await google.appUrl()
    const back = (status: string, extra = '') => reply.redirect(`${base}/calendario?google=${status}${extra}`)
    if (q.error || !q.code || !q.state) return back('erro', `&motivo=${encodeURIComponent(q.error ?? 'cancelado')}`)
    try {
      const userId = await google.completeOAuth(q.code, q.state)
      audit('google_calendar.connected', { by: userId })
      return back('conectado')
    } catch (err) {
      request.log.error({ err }, 'Falha ao concluir a conexão com o Google Calendar')
      return back('erro', `&motivo=${encodeURIComponent(err instanceof Error ? err.message.slice(0, 200) : 'falha')}`)
    }
  })
}
