import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { prisma } from '../src/shared/config/database'
import { HAS_DB, bearer, createUser, login, resetDb, stageByKind } from './helpers'

// Edição do briefing pela equipe e visão geral do cliente (Suporte > Clientes).
describe.skipIf(!HAS_DB)('briefing editado pela equipe + visão geral do cliente', () => {
  let app: FastifyInstance
  let tok: string
  let customerId: string

  beforeAll(async () => {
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
    tok = (await login(app, admin.email)).body.accessToken
    const stage = await stageByKind('WON')
    const lead = await prisma.lead.create({ data: { name: 'Arena Teste', stageId: stage.id } })
    const customer = await prisma.customer.create({ data: { leadId: lead.id, name: 'Arena Teste', onboardingStage: 'BRIEFING_CONFIG' } })
    customerId = customer.id
  })

  const validConfig = {
    quadras: [{ name: 'Quadra 1', type: 'Beach Tennis', pricePerSlot: 100, slotMinutes: 60 }],
    horarios: Array.from({ length: 7 }, (_, d) => ({ dayOfWeek: d, openTime: '08:00', closeTime: '22:00', active: true, bufferMinutes: 0 })),
    usuarios: [{ name: 'Dono', email: 'dono@arena.com', role: 'ADMIN' }],
  }

  const put = (type: string, answers: Record<string, unknown>) =>
    app.inject({ method: 'PUT', url: `/api/support/onboarding/${customerId}/briefings/${type}/answers`, headers: bearer(tok), payload: { answers } })

  it('preencher pela equipe valida, marca como respondido e avança a etapa', async () => {
    const bad = await put('CONFIGURACAO', { quadras: [{ name: '', type: 'x', pricePerSlot: 1, slotMinutes: 60 }] })
    expect(bad.statusCode).toBe(400)
    expect(Array.isArray((bad.json() as { errors?: unknown[] }).errors)).toBe(true)

    const ok = await put('CONFIGURACAO', validConfig)
    expect(ok.statusCode).toBe(200)
    expect((ok.json() as { status: string }).status).toBe('SUBMITTED')

    const c = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } })
    expect(['CONFIGURACAO', 'CONFIG_CONCLUIDA']).toContain(c.onboardingStage)
  })

  it('editar um briefing já respondido só troca as respostas (não cria outro envio)', async () => {
    await put('CONFIGURACAO', validConfig)
    const edited = await put('CONFIGURACAO', { ...validConfig, quadras: [{ name: 'Quadra Central', type: 'Futevôlei', pricePerSlot: 90, slotMinutes: 60 }] })
    expect(edited.statusCode).toBe(200)
    const reqs = await prisma.briefingRequest.findMany({ where: { customerId, type: 'CONFIGURACAO' } })
    expect(reqs).toHaveLength(1)
    expect((reqs[0].answers as { quadras: { name: string }[] }).quadras[0].name).toBe('Quadra Central')
  })

  it('visão geral traz cadastro e o último briefing de cada tipo com as respostas', async () => {
    await put('CONFIGURACAO', validConfig)
    const res = await app.inject({ method: 'GET', url: `/api/support/customers/${customerId}/overview`, headers: bearer(tok) })
    expect(res.statusCode).toBe(200)
    const body = res.json() as { name: string; cadastroBriefing: unknown; configBriefing: { status: string; fields: unknown[]; answers: Record<string, unknown> } }
    expect(body.name).toBe('Arena Teste')
    expect(body.cadastroBriefing).toBeNull()
    expect(body.configBriefing.status).toBe('SUBMITTED')
    expect(body.configBriefing.fields.length).toBeGreaterThan(0)
    expect(body.configBriefing.answers.quadras).toBeDefined()

    const missing = await app.inject({ method: 'GET', url: '/api/support/customers/nao-existe/overview', headers: bearer(tok) })
    expect(missing.statusCode).toBe(404)
  })
})
