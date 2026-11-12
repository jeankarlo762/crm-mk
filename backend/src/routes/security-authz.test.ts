import { describe, it, expect, vi, beforeEach } from 'vitest'
import Fastify from 'fastify'

const db = vi.hoisted(() => ({
  customer: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
}))
const onboarding = vi.hoisted(() => ({
  board: vi.fn(), moveStage: vi.fn(), scheduleDelivery: vi.fn(), overview: vi.fn(), runProvision: vi.fn(), getCredentials: vi.fn(),
  resendBriefing: vi.fn(), editBriefing: vi.fn(),
}))
const briefing = vi.hoisted(() => ({ listForCustomer: vi.fn(), sendBriefing: vi.fn(), listTemplates: vi.fn(), createTemplate: vi.fn(), updateTemplate: vi.fn(), deleteTemplate: vi.fn() }))
const role = vi.hoisted(() => ({ current: 'SELLER' as 'SELLER' | 'MANAGER' | 'ADMIN' }))

vi.mock('../shared/config/database', () => ({ prisma: db }))
vi.mock('../services/onboarding.service', () => onboarding)
vi.mock('../services/briefing.service', () => briefing)
vi.mock('../shared/http/auth', () => ({
  authenticate: async (req: { user?: unknown }) => { req.user = { id: 'u1', role: role.current } },
  requireRole: (...roles: string[]) => async (req: { user: { role: string } }, reply: { status: (n: number) => { send: (b: unknown) => unknown } }) => {
    if (!roles.includes(req.user.role)) return reply.status(403).send({ error: true, message: 'Permissão insuficiente' })
    return undefined
  },
  requireAdmin: async () => undefined,
  isRestricted: (req: { user: { role: string } }) => req.user.role === 'SELLER',
}))

import { onboardingRoutes } from './onboarding.routes'
import { customerRoutes } from './customers.routes'
import { redactUrl } from '../shared/security/log-redact'
import { withoutSecrets } from '../utils/customer-safe'

async function app() {
  const a = Fastify()
  a.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => reply.status(err.statusCode ?? 500).send({ message: err.message }))
  await a.register(onboardingRoutes, { prefix: '/api/support' })
  await a.register(customerRoutes, { prefix: '/api/commercial/customers' })
  return a
}

beforeEach(() => {
  vi.clearAllMocks()
  role.current = 'SELLER'
  db.customer.findFirst.mockResolvedValue({ id: 'c1' })
})

describe('onboarding: vendedor só enxerga os próprios clientes', () => {
  it('o quadro de implantação é filtrado pelos clientes dos leads do vendedor; gerente vê tudo', async () => {
    onboarding.board.mockResolvedValue([])
    const a = await app()
    await a.inject({ method: 'GET', url: '/api/support/onboarding' })
    expect(onboarding.board).toHaveBeenLastCalledWith({ lead: { ownerId: 'u1' } })
    role.current = 'MANAGER'
    await a.inject({ method: 'GET', url: '/api/support/onboarding' })
    expect(onboarding.board).toHaveBeenLastCalledWith({})
  })

  it('cliente de outro vendedor: visão geral, briefings e edição dão 404 e nada é executado', async () => {
    db.customer.findFirst.mockResolvedValue(null) // não é dono
    const a = await app()
    const calls = [
      a.inject({ method: 'GET', url: '/api/support/customers/c9/overview' }),
      a.inject({ method: 'GET', url: '/api/support/onboarding/c9/briefings' }),
      a.inject({ method: 'POST', url: '/api/support/onboarding/c9/briefings', payload: { type: 'CADASTRO' } }),
      a.inject({ method: 'POST', url: '/api/support/onboarding/c9/briefings', payload: { type: 'CONFIGURACAO', resend: true } }),
      a.inject({ method: 'PATCH', url: '/api/support/onboarding/c9/delivery', payload: { scheduledDeliveryAt: '2026-11-01T12:00:00.000Z' } }),
    ]
    for (const res of await Promise.all(calls)) expect(res.statusCode).toBe(404)
    expect(db.customer.findFirst).toHaveBeenCalledWith({ where: { id: 'c9', lead: { ownerId: 'u1' } }, select: { id: true } })
    expect(onboarding.overview).not.toHaveBeenCalled()
    expect(briefing.listForCustomer).not.toHaveBeenCalled()
    expect(briefing.sendBriefing).not.toHaveBeenCalled()
    expect(onboarding.resendBriefing).not.toHaveBeenCalled()
    expect(onboarding.scheduleDelivery).not.toHaveBeenCalled()
  })

  it('cliente próprio: o vendedor continua vendo a visão geral', async () => {
    onboarding.overview.mockResolvedValue({ id: 'c1' })
    const a = await app()
    const res = await a.inject({ method: 'GET', url: '/api/support/customers/c1/overview' })
    expect(res.statusCode).toBe(200)
    expect(onboarding.overview).toHaveBeenCalledWith('c1')
  })

  it('mover a etapa (dispara provisionamento e pode pular o contrato) é só de gerente/admin', async () => {
    const a = await app()
    const denied = await a.inject({ method: 'PATCH', url: '/api/support/onboarding/c1/stage', payload: { stage: 'CONFIGURACAO' } })
    expect(denied.statusCode).toBe(403)
    expect(onboarding.moveStage).not.toHaveBeenCalled()
    role.current = 'MANAGER'
    onboarding.moveStage.mockResolvedValue({ id: 'c1' })
    expect((await a.inject({ method: 'PATCH', url: '/api/support/onboarding/c1/stage', payload: { stage: 'ATIVO' } })).statusCode).toBe(200)
  })

  it('provisionar e ver logins continuam restritos a gerente/admin', async () => {
    const a = await app()
    expect((await a.inject({ method: 'POST', url: '/api/support/onboarding/c1/provision' })).statusCode).toBe(403)
    expect((await a.inject({ method: 'GET', url: '/api/support/onboarding/c1/credentials' })).statusCode).toBe(403)
  })
})

describe('clientes: o que o vendedor pode alterar e o que nunca sai na resposta', () => {
  const row = { id: 'c1', name: 'Arena', mrrValue: 100, setupFee: 0, provisionCredentialsEnc: 'segredo-criptografado', lead: { id: 'L', ownerId: 'u1' } }

  it('vendedor não altera mensalidade, implantação nem a ligação com o ArenaHub', async () => {
    db.customer.findFirst.mockResolvedValue({ id: 'c1', active: true, archivedAt: null })
    const a = await app()
    for (const payload of [{ mrrValue: 0 }, { setupFee: 0 }, { arenahubTenantId: 'tenant-alheio' }]) {
      const res = await a.inject({ method: 'PATCH', url: '/api/commercial/customers/c1', payload })
      expect(res.statusCode, JSON.stringify(payload)).toBe(403)
    }
    expect(db.customer.update).not.toHaveBeenCalled()
  })

  it('vendedor ainda edita contato e observações; gerente altera valores', async () => {
    db.customer.findFirst.mockResolvedValue({ id: 'c1', active: true, archivedAt: null })
    db.customer.update.mockResolvedValue(row)
    const a = await app()
    expect((await a.inject({ method: 'PATCH', url: '/api/commercial/customers/c1', payload: { contactName: 'Maria', notes: 'ok' } })).statusCode).toBe(200)
    role.current = 'MANAGER'
    expect((await a.inject({ method: 'PATCH', url: '/api/commercial/customers/c1', payload: { mrrValue: 250 } })).statusCode).toBe(200)
  })

  it('a resposta nunca traz os logins criptografados do provisionamento', async () => {
    db.customer.findMany.mockResolvedValue([row])
    const a = await app()
    const res = await a.inject({ method: 'GET', url: '/api/commercial/customers' })
    expect(res.statusCode).toBe(200)
    expect(res.body).not.toContain('provisionCredentialsEnc')
    expect(res.body).not.toContain('segredo-criptografado')
    expect(withoutSecrets(row)).not.toHaveProperty('provisionCredentialsEnc')
  })
})

describe('logs não carregam segredos da URL', () => {
  it('tira o token do briefing, o segredo do webhook e o code/state do OAuth', () => {
    expect(redactUrl('/api/public/briefing/abc123tokenSECRETO')).toBe('/api/public/briefing/[redacted]')
    expect(redactUrl('/api/public/briefing/abc123/draft')).toBe('/api/public/briefing/[redacted]/draft')
    expect(redactUrl('/api/public/zapsign/webhook/segredoDoWebhook')).toBe('/api/public/zapsign/webhook/[redacted]')
    expect(redactUrl('/api/public/google-calendar/callback?code=4/0Abc&state=eyJ.x.y')).toBe('/api/public/google-calendar/callback?[redacted]')
    expect(redactUrl('/api/commercial/leads?x=1')).toBe('/api/commercial/leads?x=1')
    expect(redactUrl(undefined)).toBeUndefined()
  })
})
