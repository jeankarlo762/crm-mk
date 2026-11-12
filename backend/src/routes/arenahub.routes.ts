import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { authenticate, requireAdmin } from '../shared/http/auth'
import { audit } from '../shared/audit'
import { adminRequest, AdminResponse, withCrmCustomers } from '../services/arenahub-admin.service'
import { checkArenaHubConnection } from '../services/onboarding.service'

/**
 * Módulo ArenaHub (antigo painel Super Admin do ArenaHub): administração das arenas, só para ADMIN.
 * Cada rota repassa para a API de admin do ArenaHub com os mesmos caminhos e formatos de resposta. A lista abaixo é
 * fechada de propósito: nada além destas rotas chega ao ArenaHub, e os ids de caminho são validados antes de montar a URL.
 */

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

// Ids do ArenaHub (cuid). Validar impede que um id forjado ("../master-key") mude a rota chamada lá.
const pathId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Identificador inválido')
const AUDIT_QUERY_KEYS = ['page', 'pageSize', 'tenantId', 'entity', 'action', 'search', 'startDate', 'endDate'] as const
const PAGINATION_KEYS = ['page', 'pageSize'] as const

type Route = {
  method: Method
  /** Caminho no CRM (depois de /api/arenahub) e no ArenaHub (depois de /api/integrations/crm/admin) — são iguais. */
  path: string
  /** Evento de auditoria das ações que alteram algo. */
  event?: string
  query?: readonly string[]
}

const ROUTES: Route[] = [
  { method: 'POST', path: '/tenants', event: 'arenahub.tenant_created' },
  { method: 'PATCH', path: '/tenants/:id', event: 'arenahub.tenant_updated' },
  { method: 'POST', path: '/tenants/:id/booking-slug', event: 'arenahub.tenant_slug_changed' },
  { method: 'DELETE', path: '/tenants/:id', event: 'arenahub.tenant_deleted' },
  { method: 'GET', path: '/tenants/:id/users', query: PAGINATION_KEYS },
  { method: 'POST', path: '/tenants/:id/users', event: 'arenahub.user_created' },
  { method: 'GET', path: '/tenants/:id/dashboard-summary' },
  { method: 'GET', path: '/tenants/:id/courts' },
  { method: 'DELETE', path: '/tenants/:id/courts/:courtId', event: 'arenahub.court_deleted' },
  { method: 'GET', path: '/users', query: PAGINATION_KEYS },
  { method: 'PATCH', path: '/users/:id', event: 'arenahub.user_updated' },
  { method: 'DELETE', path: '/users/:id', event: 'arenahub.user_deleted' },
  { method: 'GET', path: '/master-key' },
  { method: 'PUT', path: '/master-key', event: 'arenahub.master_key_set' },
  { method: 'DELETE', path: '/master-key', event: 'arenahub.master_key_removed' },
  { method: 'GET', path: '/audit', query: AUDIT_QUERY_KEYS },
  { method: 'GET', path: '/alerts' },
  { method: 'PATCH', path: '/alerts/:id/resolve', event: 'arenahub.alert_resolved' },
  { method: 'GET', path: '/email' },
  { method: 'PUT', path: '/email', event: 'arenahub.email_config_changed' },
  { method: 'POST', path: '/email/auth-url' },
  { method: 'POST', path: '/email/disconnect', event: 'arenahub.email_disconnected' },
  { method: 'POST', path: '/email/test' },
  { method: 'GET', path: '/integrations/whatsapp-cloud' },
  { method: 'PUT', path: '/integrations/whatsapp-cloud', event: 'arenahub.whatsapp_cloud_changed' },
]

/** Monta o caminho do ArenaHub trocando cada `:param` pelo valor validado. */
export function resolvePath(pattern: string, params: Record<string, string>): string {
  return pattern.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(pathId.parse(params[name])))
}

function pickQuery(raw: unknown, keys: readonly string[] = []): Record<string, string> {
  const out: Record<string, string> = {}
  const q = (raw ?? {}) as Record<string, unknown>
  for (const k of keys) if (typeof q[k] === 'string' && q[k] !== '') out[k] = (q[k] as string).slice(0, 200)
  return out
}

const actorOf = (request: FastifyRequest) => ({ id: request.user.id, name: request.user.name, email: request.user.email })

function send(reply: FastifyReply, r: AdminResponse) {
  return r.status === 204 ? reply.status(204).send() : reply.status(r.status).send(r.body)
}

export async function arenahubRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)
  app.addHook('preHandler', requireAdmin)

  // Situação da integração: as telas mostram um aviso em vez de erros quando ela não está configurada.
  app.get('/status', async (_request, reply) => {
    const r = await checkArenaHubConnection()
    return reply.send({ configured: r.ok, message: r.message })
  })

  // Lista de arenas com o cliente do CRM ligado a cada uma.
  app.get('/tenants', async (request, reply) => {
    const r = await adminRequest('GET', '/tenants', { actor: actorOf(request), query: pickQuery(request.query, PAGINATION_KEYS) })
    if (r.status !== 200) return send(reply, r)
    if (Array.isArray(r.body)) return reply.send(await withCrmCustomers(r.body as { id: string }[]))
    const page = r.body as { items: { id: string }[] }
    return reply.send({ ...page, items: await withCrmCustomers(page.items) })
  })

  for (const route of ROUTES) {
    app.route({
      method: route.method,
      url: route.path,
      handler: async (request, reply) => {
        const path = resolvePath(route.path, request.params as Record<string, string>)
        const r = await adminRequest(route.method, path, {
          actor: actorOf(request),
          query: pickQuery(request.query, route.query),
          body: request.body ?? undefined,
        })
        if (route.event && r.status < 400) audit(route.event, { userId: request.user.id, path })
        return send(reply, r)
      },
    })
  }
}
