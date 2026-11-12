import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import Fastify from 'fastify'

const db = vi.hoisted(() => ({
  customer: { findMany: vi.fn() },
  stage: { findFirst: vi.fn() },
  lead: { create: vi.fn() },
}))
const role = vi.hoisted(() => ({ current: 'ADMIN' as 'SELLER' | 'MANAGER' | 'ADMIN' }))

vi.mock('../shared/config/database', () => ({ prisma: db }))
vi.mock('../shared/http/auth', async (orig) => ({
  ...(await orig<typeof import('../shared/http/auth')>()),
  authenticate: async (req: { user?: unknown }) => { req.user = { id: 'u1', name: 'Ana', email: 'ana@grupomk.com', role: role.current } },
}))

import { env } from '../shared/config/env'
import { arenahubRoutes } from './arenahub.routes'
import { siteLeadRoutes } from './site-leads.routes'

const KEY = 'k'.repeat(40)
const fetchMock = vi.fn()
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

async function app() {
  const a = Fastify()
  a.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => reply.status(err.statusCode ?? (err.name === 'ZodError' ? 400 : 500)).send({ message: err.message }))
  await a.register(arenahubRoutes, { prefix: '/api/arenahub' })
  await a.register(siteLeadRoutes, { prefix: '/api/public/site-leads' })
  return a
}
const call = async (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: object, headers?: Record<string, string>) =>
  (await app()).inject({ method, url, payload, headers })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  role.current = 'ADMIN'
  Object.assign(env, { ARENAHUB_URL: 'https://arena.exemplo.com', ARENAHUB_PROVISION_API_KEY: KEY, SUPPORT_INBOUND_API_KEY: KEY })
  db.customer.findMany.mockResolvedValue([])
})
afterEach(() => vi.unstubAllGlobals())

describe('módulo ArenaHub (/api/arenahub)', () => {
  it('é exclusivo do ADMIN: gerente e vendedor recebem 403 e nada chega ao ArenaHub', async () => {
    for (const r of ['MANAGER', 'SELLER'] as const) {
      role.current = r
      expect((await call('GET', '/api/arenahub/tenants')).statusCode).toBe(403)
      expect((await call('PUT', '/api/arenahub/master-key', { key: 'x'.repeat(12) })).statusCode).toBe(403)
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('repassa para a API de admin com a chave e quem fez a ação', async () => {
    fetchMock.mockResolvedValue(json(200, { id: 'u9', active: false }))
    const res = await call('PATCH', '/api/arenahub/users/u9', { active: false })
    expect(res.statusCode).toBe(200)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://arena.exemplo.com/api/integrations/crm/admin/users/u9')
    expect(init.method).toBe('PATCH')
    expect(init.headers['x-api-key']).toBe(KEY)
    expect(JSON.parse(Buffer.from(init.headers['x-crm-user'], 'base64').toString())).toEqual({ id: 'u1', name: 'Ana', email: 'ana@grupomk.com' })
    expect(JSON.parse(init.body)).toEqual({ active: false })
  })

  it('id forjado no caminho é recusado antes de chamar o ArenaHub', async () => {
    const res = await call('DELETE', '/api/arenahub/tenants/..%2Fmaster-key')
    expect(res.statusCode).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('lista as arenas com o cliente do CRM ligado a cada uma', async () => {
    fetchMock.mockResolvedValue(json(200, [{ id: 't1', name: 'Arena 1' }, { id: 't2', name: 'Arena 2' }]))
    db.customer.findMany.mockResolvedValue([{ id: 'c1', name: 'Cliente 1', arenahubTenantId: 't1' }])
    const res = await call('GET', '/api/arenahub/tenants')
    expect(res.json()).toEqual([
      { id: 't1', name: 'Arena 1', crmCustomer: { id: 'c1', name: 'Cliente 1' } },
      { id: 't2', name: 'Arena 2', crmCustomer: null },
    ])
  })

  it('devolve status e mensagem do ArenaHub (ex.: 409 do último admin) e 204 sem corpo', async () => {
    fetchMock.mockResolvedValueOnce(json(409, { error: true, message: 'Este é o único administrador da arena.' }))
    const conflict = await call('DELETE', '/api/arenahub/users/u1')
    expect(conflict.statusCode).toBe(409)
    expect(conflict.json().message).toContain('único administrador')

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    const removed = await call('DELETE', '/api/arenahub/master-key')
    expect(removed.statusCode).toBe(204)
    expect(removed.body).toBe('')
  })

  it('auditoria repassa só os filtros conhecidos', async () => {
    fetchMock.mockResolvedValue(json(200, { logs: [], total: 0 }))
    await call('GET', '/api/arenahub/audit?page=2&action=DELETE&hack=1')
    expect(fetchMock.mock.calls[0][0]).toBe('https://arena.exemplo.com/api/integrations/crm/admin/audit?page=2&action=DELETE')
  })

  it('chave recusada pelo ArenaHub vira orientação acionável (502), e sem configuração responde 503', async () => {
    fetchMock.mockResolvedValue(json(401, { message: 'Chave de API inválida' }))
    const bad = await call('GET', '/api/arenahub/alerts')
    expect(bad.statusCode).toBe(502)
    expect(bad.json().message).toContain('ARENAHUB_PROVISION_API_KEY')

    Object.assign(env, { ARENAHUB_URL: undefined })
    expect((await call('GET', '/api/arenahub/alerts')).statusCode).toBe(503)
  })
})

describe('leads do site (/api/public/site-leads)', () => {
  const lead = { contactName: 'Zé', arenaName: 'Arena do Zé', phone: '48999990000', email: 'ZE@arena.com', address: 'Rua 1' }

  it('exige a chave do ArenaHub', async () => {
    expect((await call('POST', '/api/public/site-leads', lead)).statusCode).toBe(401)
    expect(db.lead.create).not.toHaveBeenCalled()
  })

  it('cria o lead na primeira etapa em aberto, sem responsável, com origem Site', async () => {
    db.stage.findFirst.mockResolvedValue({ id: 's1' })
    db.lead.create.mockResolvedValue({ id: 'l1' })
    const res = await call('POST', '/api/public/site-leads', lead, { 'x-api-key': KEY })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toEqual({ id: 'l1' })
    expect(db.stage.findFirst).toHaveBeenCalledWith({ where: { kind: 'OPEN' }, orderBy: { position: 'asc' } })
    const data = db.lead.create.mock.calls[0][0].data
    expect(data).toMatchObject({ name: 'Arena do Zé', contactName: 'Zé', email: 'ze@arena.com', source: 'Site', stageId: 's1', notes: 'Endereço: Rua 1' })
    expect(data.ownerId).toBeUndefined()
  })
})
