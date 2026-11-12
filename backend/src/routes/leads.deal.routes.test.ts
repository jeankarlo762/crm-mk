import { describe, it, expect, vi, beforeEach } from 'vitest'
import Fastify from 'fastify'

const db = vi.hoisted(() => ({
  stage: { findFirst: vi.fn(), findUnique: vi.fn() },
  lead: { create: vi.fn(), findFirst: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
  activity: { create: vi.fn() },
  customer: { upsert: vi.fn() },
  $transaction: vi.fn(),
}))
vi.mock('../shared/config/database', () => ({ prisma: db }))
vi.mock('../shared/audit', () => ({ audit: vi.fn() }))
vi.mock('../shared/http/auth', () => ({
  authenticate: async (req: { user?: unknown }) => { req.user = { id: 'u1', role: 'MANAGER' } },
  requireRole: () => async () => undefined,
  isRestricted: () => false,
}))

import { leadRoutes } from './leads.routes'
import { errorHandler } from '../shared/http/error-handler'

const OPEN = { id: 's1', name: 'Novo', color: '#000', kind: 'OPEN', position: 0 }
const leadRow = (over: Record<string, unknown> = {}) => ({
  id: 'l1', name: 'Arena', contactName: null, email: null, phone: null, document: null, city: null, state: null,
  source: null, segment: null, notes: null, lostReason: null, archived: false, expectedCloseAt: null,
  value: 7000, monthlyValue: 500, setupValue: 1000, termMonths: 12,
  stageId: 's1', stage: OPEN, stageChangedAt: new Date(), ownerId: 'u1', owner: { id: 'u1', name: 'Jean' },
  _count: { tasks: 0 }, createdAt: new Date(), updatedAt: new Date(),
  ...over,
})

async function build() {
  const app = Fastify()
  app.setErrorHandler(errorHandler)
  await app.register(leadRoutes, { prefix: '/api/commercial/leads' })
  return app
}
const URL = '/api/commercial/leads'

beforeEach(() => {
  vi.resetAllMocks()
  db.$transaction.mockImplementation(async (fn: (tx: typeof db) => unknown) => fn(db))
  db.stage.findFirst.mockResolvedValue(OPEN)
  db.lead.create.mockResolvedValue(leadRow())
})

describe('POST /leads — condições comerciais', () => {
  it('grava mensal, implantação e prazo e calcula o total do contrato em `value`', async () => {
    const app = await build()
    const res = await app.inject({ method: 'POST', url: URL, payload: { name: 'Arena', monthlyValue: 500, setupValue: 1000, termMonths: 12 } })
    expect(res.statusCode).toBe(201)
    expect(db.lead.create.mock.calls[0][0].data).toMatchObject({ monthlyValue: 500, setupValue: 1000, termMonths: 12, value: 7000 })
    expect(res.json()).toMatchObject({ monthlyValue: 500, setupValue: 1000, termMonths: 12, value: 7000 })
    await app.close()
  })

  it('calcula os três cenários', async () => {
    const app = await build()
    for (const [term, total] of [[3, 2500], [6, 4000], [12, 7000]] as const) {
      await app.inject({ method: 'POST', url: URL, payload: { name: 'Arena', monthlyValue: 500, setupValue: 1000, termMonths: term } })
      expect(db.lead.create.mock.calls.at(-1)?.[0].data).toMatchObject({ termMonths: term, value: total })
    }
    await app.close()
  })

  it('lead sem condições ainda é válido (vale 0)', async () => {
    const app = await build()
    expect((await app.inject({ method: 'POST', url: URL, payload: { name: 'Arena' } })).statusCode).toBe(201)
    expect(db.lead.create.mock.calls[0][0].data).toMatchObject({ monthlyValue: 0, setupValue: 0, termMonths: null, value: 0 })
    await app.close()
  })

  it('só implantação não exige prazo', async () => {
    const app = await build()
    expect((await app.inject({ method: 'POST', url: URL, payload: { name: 'Arena', setupValue: 800 } })).statusCode).toBe(201)
    expect(db.lead.create.mock.calls[0][0].data).toMatchObject({ value: 800, termMonths: null })
    await app.close()
  })

  it('valor mensal sem prazo, ou prazo fora de 3/6/12, é recusado', async () => {
    const app = await build()
    const semPrazo = await app.inject({ method: 'POST', url: URL, payload: { name: 'Arena', monthlyValue: 500 } })
    expect(semPrazo.statusCode).toBe(400)
    expect(semPrazo.json().message).toMatch(/prazo/i)
    expect((await app.inject({ method: 'POST', url: URL, payload: { name: 'Arena', monthlyValue: 500, termMonths: 5 } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: URL, payload: { name: 'Arena', monthlyValue: -5, termMonths: 3 } })).statusCode).toBe(400)
    expect(db.lead.create).not.toHaveBeenCalled()
    await app.close()
  })

  it('o `value` enviado diretamente é ignorado (agora é sempre calculado)', async () => {
    const app = await build()
    await app.inject({ method: 'POST', url: URL, payload: { name: 'Arena', value: 999999 } })
    expect(db.lead.create.mock.calls[0][0].data.value).toBe(0)
    await app.close()
  })
})

describe('PATCH /leads/:id — recálculo do total', () => {
  function current(triple = { monthlyValue: 500, setupValue: 1000, termMonths: 12 as number | null }) {
    db.lead.findFirst.mockResolvedValue(leadRow(triple))
    db.lead.findUniqueOrThrow.mockResolvedValue({ id: 'l1', ownerId: 'u1', ...triple })
    db.lead.update.mockResolvedValue(leadRow())
  }
  const sent = () => db.lead.update.mock.calls[0][0].data

  it('trocar só o prazo (12 → 6) recalcula com a mensalidade e a implantação atuais', async () => {
    current()
    const app = await build()
    expect((await app.inject({ method: 'PATCH', url: `${URL}/l1`, payload: { termMonths: 6 } })).statusCode).toBe(200)
    expect(sent()).toMatchObject({ termMonths: 6, value: 4000 })
    await app.close()
  })

  it('mudar a mensalidade recalcula', async () => {
    current()
    const app = await build()
    await app.inject({ method: 'PATCH', url: `${URL}/l1`, payload: { monthlyValue: 700 } })
    expect(sent()).toMatchObject({ monthlyValue: 700, value: 9400 })
    await app.close()
  })

  it('editar outro campo não mexe no `value`', async () => {
    current()
    const app = await build()
    await app.inject({ method: 'PATCH', url: `${URL}/l1`, payload: { name: 'Arena Nova' } })
    expect(sent()).toEqual({ name: 'Arena Nova' })
    await app.close()
  })

  it('reenviar as mesmas condições (como o formulário faz) não recalcula nem altera `value`', async () => {
    current()
    const app = await build()
    await app.inject({ method: 'PATCH', url: `${URL}/l1`, payload: { name: 'X', monthlyValue: 500, setupValue: 1000, termMonths: 12 } })
    expect(sent()).not.toHaveProperty('value')
    await app.close()
  })

  it('lead antigo (só valor estimado, sem condições) mantém o valor ao editar outros campos', async () => {
    current({ monthlyValue: 0, setupValue: 0, termMonths: null })
    const app = await build()
    await app.inject({ method: 'PATCH', url: `${URL}/l1`, payload: { name: 'X', monthlyValue: 0, setupValue: 0, termMonths: null } })
    expect(sent()).not.toHaveProperty('value')
    await app.close()
  })

  it('lead antigo que recebe as condições novas passa a ter o total calculado', async () => {
    current({ monthlyValue: 0, setupValue: 0, termMonths: null })
    const app = await build()
    await app.inject({ method: 'PATCH', url: `${URL}/l1`, payload: { monthlyValue: 300, setupValue: 600, termMonths: 3 } })
    expect(sent()).toMatchObject({ value: 1500 })
    await app.close()
  })

  it('definir mensalidade sem haver prazo (nem no lead nem no envio) é recusado', async () => {
    current({ monthlyValue: 0, setupValue: 0, termMonths: null })
    const app = await build()
    const res = await app.inject({ method: 'PATCH', url: `${URL}/l1`, payload: { monthlyValue: 300 } })
    expect(res.statusCode).toBe(400)
    expect(db.lead.update).not.toHaveBeenCalled()
    await app.close()
  })

  it('limpar o prazo de um lead com mensalidade é recusado', async () => {
    current()
    const app = await build()
    expect((await app.inject({ method: 'PATCH', url: `${URL}/l1`, payload: { termMonths: null } })).statusCode).toBe(400)
    await app.close()
  })
})

describe('PATCH /leads/:id/stage — ganho vira cliente', () => {
  async function win(over: Record<string, unknown>) {
    const lead = leadRow({ stageId: 's1', ...over })
    db.lead.findFirst.mockResolvedValue(lead)
    db.stage.findUnique.mockResolvedValue({ id: 'won', name: 'Ganho', kind: 'WON' })
    db.lead.update.mockResolvedValue(lead)
    db.customer.upsert.mockResolvedValue({})
    const app = await build()
    const res = await app.inject({ method: 'PATCH', url: `${URL}/l1/stage`, payload: { stageId: 'won' } })
    await app.close()
    return res
  }

  it('cliente nasce com a mensalidade e a implantação negociadas', async () => {
    expect((await win({})).statusCode).toBe(200)
    expect(db.customer.upsert.mock.calls[0][0].create).toMatchObject({ leadId: 'l1', mrrValue: 500, setupFee: 1000 })
  })

  it('lead antigo (sem mensalidade) segue usando o valor estimado como mensalidade', async () => {
    await win({ monthlyValue: 0, setupValue: 0, termMonths: null, value: 800 })
    expect(db.customer.upsert.mock.calls[0][0].create).toMatchObject({ mrrValue: 800, setupFee: 0 })
  })
})
