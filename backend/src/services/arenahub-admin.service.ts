import { env } from '../shared/config/env'
import { prisma } from '../shared/config/database'
import { httpError } from '../shared/http/errors'
import { explainArenaHubError, networkMessage } from './onboarding.service'

/**
 * Cliente da API de administração do ArenaHub (/api/integrations/crm/admin/*), usada pelo módulo ArenaHub do CRM
 * (antigo painel Super Admin). Mesma URL e chave do provisionamento (ARENAHUB_URL + ARENAHUB_PROVISION_API_KEY).
 */
const ADMIN_PATH = '/api/integrations/crm/admin'

export type AdminActor = { id: string; name: string; email: string }
export type AdminResponse = { status: number; body: unknown }

export function isArenaHubConfigured(): boolean {
  return !!(env.ARENAHUB_URL && env.ARENAHUB_PROVISION_API_KEY)
}

/** Chama a API de admin e devolve status + corpo como vieram. Só falhas de configuração/rede viram erro aqui. */
export async function adminRequest(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  opts: { actor: AdminActor; query?: Record<string, string>; body?: unknown },
): Promise<AdminResponse> {
  if (!isArenaHubConfigured()) throw httpError(503, 'Integração com o ArenaHub não configurada: defina ARENAHUB_URL e ARENAHUB_PROVISION_API_KEY no CRM.')
  const qs = opts.query && Object.keys(opts.query).length ? `?${new URLSearchParams(opts.query)}` : ''
  const url = `${(env.ARENAHUB_URL as string).replace(/\/+$/, '')}${ADMIN_PATH}${path}${qs}`
  const hasBody = opts.body !== undefined && method !== 'GET' && method !== 'DELETE'

  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers: {
        'x-api-key': env.ARENAHUB_PROVISION_API_KEY as string,
        // Quem fez a ação, para o registro do lado de lá (a autorização é a chave, não este header).
        'x-crm-user': Buffer.from(JSON.stringify(opts.actor)).toString('base64'),
        ...(hasBody ? { 'content-type': 'application/json' } : {}),
      },
      body: hasBody ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(30_000),
    })
  } catch (err) {
    throw httpError(502, networkMessage(err))
  }

  if (res.status === 204) return { status: 204, body: null }
  const body = await res.json().catch(() => null)
  // Chave recusada / integração desligada / rota ausente: a mensagem crua não diz o que fazer.
  if (res.status === 401 || res.status === 503 || (res.status === 404 && !(body as { message?: string } | null)?.message)) {
    throw httpError(502, explainArenaHubError(res.status, (body as { message?: string } | null)?.message, false))
  }
  return { status: res.status, body }
}

/** Liga cada arena ao cliente do CRM (Customer.arenahubTenantId) para a lista mostrar de quem é. */
export async function withCrmCustomers<T extends { id: string }>(tenants: T[]): Promise<(T & { crmCustomer: { id: string; name: string } | null })[]> {
  const customers = await prisma.customer.findMany({
    where: { arenahubTenantId: { in: tenants.map((t) => t.id) } },
    select: { id: true, name: true, arenahubTenantId: true },
  })
  const byTenant = new Map(customers.map((c) => [c.arenahubTenantId as string, { id: c.id, name: c.name }]))
  return tenants.map((t) => ({ ...t, crmCustomer: byTenant.get(t.id) ?? null }))
}
