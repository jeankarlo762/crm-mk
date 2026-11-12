import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { prisma } from '../src/shared/config/database'
import { env } from '../src/shared/config/env'
import { HAS_DB, bearer, createUser, login, resetDb } from './helpers'

const API_KEY = 'k'.repeat(40)

describe.skipIf(!HAS_DB)('suporte', () => {
  let app: FastifyInstance
  let adminTok: string
  let sellerTok: string

  beforeAll(async () => {
    ;(env as { SUPPORT_INBOUND_API_KEY?: string }).SUPPORT_INBOUND_API_KEY = API_KEY
    app = buildApp()
    await app.ready()
  })
  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })
  beforeEach(async () => {
    await resetDb()
    const admin = await createUser('ADMIN')
    const seller = await createUser('SELLER')
    adminTok = (await login(app, admin.email)).body.accessToken
    sellerTok = (await login(app, seller.email)).body.accessToken
  })

  async function create(tok: string, extra: Record<string, unknown> = {}) {
    const res = await app.inject({ method: 'POST', url: '/api/support/tickets', headers: bearer(tok), payload: { title: 'Site fora do ar', description: 'Desde ontem', ...extra } })
    return { status: res.statusCode, body: res.json() as { id: string; status: string; customerName: string | null } }
  }

  it('qualquer usuário abre e lista tickets; resposta da equipe leva OPEN → IN_PROGRESS', async () => {
    const { status, body } = await create(sellerTok)
    expect(status).toBe(201)
    expect(body.status).toBe('OPEN')

    const list = await app.inject({ method: 'GET', url: '/api/support/tickets', headers: bearer(adminTok) })
    expect((list.json() as { total: number }).total).toBe(1)

    const reply = await app.inject({ method: 'POST', url: `/api/support/tickets/${body.id}/messages`, headers: bearer(adminTok), payload: { body: 'Estamos verificando' } })
    expect(reply.statusCode).toBe(201)
    const after = await app.inject({ method: 'GET', url: `/api/support/tickets/${body.id}`, headers: bearer(adminTok) })
    expect((after.json() as { status: string; firstReplyAt: string | null }).status).toBe('IN_PROGRESS')
    expect((after.json() as { firstReplyAt: string | null }).firstReplyAt).not.toBeNull()
  })

  it('nota interna não muda status e mudança de status gera mensagem de sistema', async () => {
    const { body } = await create(adminTok)
    await app.inject({ method: 'POST', url: `/api/support/tickets/${body.id}/messages`, headers: bearer(adminTok), payload: { body: 'cliente é chato', internal: true } })
    let t = (await app.inject({ method: 'GET', url: `/api/support/tickets/${body.id}`, headers: bearer(adminTok) })).json() as { status: string }
    expect(t.status).toBe('OPEN')

    const upd = await app.inject({ method: 'PATCH', url: `/api/support/tickets/${body.id}`, headers: bearer(adminTok), payload: { status: 'RESOLVED', priority: 'HIGH' } })
    expect(upd.statusCode).toBe(200)
    t = (await app.inject({ method: 'GET', url: `/api/support/tickets/${body.id}`, headers: bearer(adminTok) })).json() as { status: string }
    expect(t.status).toBe('RESOLVED')
    const msgs = (await app.inject({ method: 'GET', url: `/api/support/tickets/${body.id}/messages`, headers: bearer(adminTok) })).json() as Array<{ authorType: string; internal: boolean }>
    expect(msgs.map((m) => m.authorType)).toEqual(['STAFF', 'SYSTEM'])
    expect(msgs.every((m) => m.internal)).toBe(true)
  })

  it('anexo perigoso ou grande é recusado', async () => {
    const svg = await create(adminTok, { attachmentBase64: 'QUJD', attachmentName: 'x.svg' })
    expect(svg.status).toBe(400)
    const big = await create(adminTok, { attachmentBase64: 'A'.repeat(3 * 1024 * 1024), attachmentName: 'x.pdf' })
    expect(big.status).toBe(400)
    const ok = await create(adminTok, { attachmentBase64: 'QUJD', attachmentName: 'x.pdf' })
    expect(ok.status).toBe(201)
  })

  it('ticket vinculado a cliente herda contato; só admin exclui', async () => {
    const stage = await prisma.stage.findFirstOrThrow({ where: { kind: 'WON' } })
    const lead = await prisma.lead.create({ data: { name: 'Arena X', stageId: stage.id, contactName: 'Dona Maria', phone: '48999990000' } })
    const customer = await prisma.customer.create({ data: { leadId: lead.id, name: 'Arena X', contactName: 'Dona Maria', phone: '48999990000' } })
    const { body } = await create(sellerTok, { customerId: customer.id })
    expect(body.customerName).toBe('Arena X')
    const detail = (await app.inject({ method: 'GET', url: `/api/support/tickets/${body.id}`, headers: bearer(sellerTok) })).json() as { contactName: string }
    expect(detail.contactName).toBe('Dona Maria')

    const delSeller = await app.inject({ method: 'DELETE', url: `/api/support/tickets/${body.id}`, headers: bearer(sellerTok) })
    expect(delSeller.statusCode).toBe(403)
    const delAdmin = await app.inject({ method: 'DELETE', url: `/api/support/tickets/${body.id}`, headers: bearer(adminTok) })
    expect(delAdmin.statusCode).toBe(200)
  })

  it('entrada do ArenaHub: exige chave, é idempotente, vincula pelo tenant e reabre ao responder', async () => {
    const stage = await prisma.stage.findFirstOrThrow({ where: { kind: 'WON' } })
    const lead = await prisma.lead.create({ data: { name: 'Arena Y', stageId: stage.id } })
    await prisma.customer.create({ data: { leadId: lead.id, name: 'Arena Y', arenahubTenantId: 'tenant-y' } })

    const payload = { externalId: 'ah-1', externalTenantId: 'tenant-y', tenantName: 'Arena Y (app)', userName: 'João', title: 'Erro ao reservar', description: 'Dá erro 500' }
    const noKey = await app.inject({ method: 'POST', url: '/api/public/support/tickets', payload })
    expect(noKey.statusCode).toBe(401)
    const first = await app.inject({ method: 'POST', url: '/api/public/support/tickets', headers: { 'x-api-key': API_KEY }, payload })
    expect(first.statusCode).toBe(201)
    const again = await app.inject({ method: 'POST', url: '/api/public/support/tickets', headers: { 'x-api-key': API_KEY }, payload })
    expect(again.statusCode).toBe(200)
    expect(await prisma.supportTicket.count()).toBe(1)
    const t = await prisma.supportTicket.findUniqueOrThrow({ where: { externalId: 'ah-1' }, include: { customer: true } })
    expect(t.customer?.name).toBe('Arena Y')
    expect(t.customerName).toBe('Arena Y')
    expect(t.source).toBe('ARENAHUB')

    // Equipe responde (pública) e uma nota interna; ArenaHub só vê a pública.
    await app.inject({ method: 'POST', url: `/api/support/tickets/${t.id}/messages`, headers: bearer(adminTok), payload: { body: 'Corrigido' } })
    await app.inject({ method: 'POST', url: `/api/support/tickets/${t.id}/messages`, headers: bearer(adminTok), payload: { body: 'segredo', internal: true } })
    await app.inject({ method: 'PATCH', url: `/api/support/tickets/${t.id}`, headers: bearer(adminTok), payload: { status: 'RESOLVED' } })
    const out = (await app.inject({ method: 'GET', url: '/api/public/support/tickets/ah-1/messages', headers: { 'x-api-key': API_KEY } })).json() as { status: string; messages: Array<{ body: string }> }
    expect(out.status).toBe('RESOLVED')
    expect(out.messages.map((m) => m.body)).toEqual(['Corrigido'])

    // Arena responde: reabre.
    const msg = await app.inject({ method: 'POST', url: '/api/public/support/tickets/ah-1/messages', headers: { 'x-api-key': API_KEY }, payload: { externalId: 'ahm-1', authorName: 'João', body: 'Ainda dá erro' } })
    expect(msg.statusCode).toBe(201)
    const reopened = await prisma.supportTicket.findUniqueOrThrow({ where: { id: t.id } })
    expect(reopened.status).toBe('OPEN')
  })
})
