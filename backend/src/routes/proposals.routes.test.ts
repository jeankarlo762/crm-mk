import { describe, it, expect, vi, beforeEach } from 'vitest'
import Fastify from 'fastify'

const db = vi.hoisted(() => ({
  proposal: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  lead: { findFirst: vi.fn() },
}))
vi.mock('../shared/config/database', () => ({ prisma: db }))
vi.mock('../shared/audit', () => ({ audit: vi.fn() }))
vi.mock('../shared/http/auth', () => ({
  authenticate: async (req: { user?: unknown; headers: Record<string, unknown> }) => {
    req.user = { id: String(req.headers['x-user'] ?? 'u1'), role: String(req.headers['x-role'] ?? 'MANAGER') }
  },
  isRestricted: (req: { user: { role: string } }) => req.user.role === 'SELLER',
}))
vi.mock('../services/contract-settings.service', () => ({
  getSettings: async () => ({ companyName: 'Grupo MK', companyDocument: '12.345.678/0001-90', companyAddress: 'SC', companyEmail: 'a@b.com', signatoryName: null, forumCity: 'Florianópolis', forumState: 'SC' }),
}))

import { proposalRoutes } from './proposals.routes'
import { errorHandler } from '../shared/http/error-handler'

const row = (over: Record<string, unknown> = {}) => ({
  id: 'p1', number: 7, leadId: 'l1', title: 'Proposta Comercial', clientName: 'Arena Tubarão Esportes',
  clientDocument: null, clientContact: 'Maria', clientEmail: null, clientPhone: null, clientAddress: null,
  scope: 'Plataforma ArenaHub', items: [{ name: 'ArenaHub', description: null }],
  monthlyValue: 500, setupValue: 1000, setupInstallments: 1, termMonths: 12, paymentDay: null,
  startDate: null, validUntil: null, notes: null, createdById: 'u1',
  createdAt: new Date('2026-10-14T12:00:00Z'), updatedAt: new Date('2026-10-14T12:00:00Z'),
  lead: { id: 'l1', name: 'Arena' }, createdBy: { id: 'u1', name: 'Jean' },
  ...over,
})

async function build() {
  const app = Fastify()
  app.setErrorHandler(errorHandler) // o mesmo do app real: ZodError vira 400
  await app.register(proposalRoutes, { prefix: '/api/commercial/proposals' })
  return app
}
const as = (role: string, id = 'u1') => ({ 'x-role': role, 'x-user': id })
const URL = '/api/commercial/proposals'
const valid = { clientName: 'Arena Tubarão Esportes', monthlyValue: 500, setupValue: 1000, termMonths: 12 }

beforeEach(() => { vi.clearAllMocks() })

describe('POST /proposals', () => {
  it('cria a proposta e devolve código, itens e total calculado', async () => {
    db.proposal.create.mockResolvedValue(row())
    db.lead.findFirst.mockResolvedValue({ id: 'l1' })
    const app = await build()
    const res = await app.inject({ method: 'POST', url: URL, headers: as('MANAGER'), payload: { ...valid, leadId: 'l1', items: [{ name: 'ArenaHub', description: '' }] } })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ code: 'PROP-0007', total: 7000, termMonths: 12, monthlyValue: 500, setupValue: 1000 })
    const data = db.proposal.create.mock.calls[0][0].data
    expect(data).toMatchObject({ leadId: 'l1', clientName: 'Arena Tubarão Esportes', termMonths: 12, setupInstallments: 1, createdById: 'u1' })
    expect(data.items).toEqual([{ name: 'ArenaHub', description: null }])
    await app.close()
  })

  it('exige preço (mensal ou implantação) e prazo de 3, 6 ou 12 meses', async () => {
    const app = await build()
    const post = (payload: object) => app.inject({ method: 'POST', url: URL, headers: as('MANAGER'), payload })
    expect((await post({ clientName: 'X', termMonths: 12 })).statusCode).toBe(400) // sem valor
    expect((await post({ ...valid, termMonths: 4 })).statusCode).toBe(400)
    expect((await post({ ...valid, termMonths: undefined })).statusCode).toBe(400)
    expect((await post({ ...valid, clientName: '   ' })).statusCode).toBe(400)
    expect((await post({ ...valid, setupInstallments: 11 })).statusCode).toBe(400)
    expect((await post({ ...valid, monthlyValue: -1 })).statusCode).toBe(400)
    expect(db.proposal.create).not.toHaveBeenCalled()
    await app.close()
  })

  it('aceita só implantação ou só mensalidade, nos três prazos', async () => {
    db.proposal.create.mockResolvedValue(row())
    const app = await build()
    for (const term of [3, 6, 12]) {
      expect((await app.inject({ method: 'POST', url: URL, headers: as('MANAGER'), payload: { clientName: 'X', setupValue: 900, termMonths: term } })).statusCode).toBe(201)
      expect((await app.inject({ method: 'POST', url: URL, headers: as('MANAGER'), payload: { clientName: 'X', monthlyValue: 300, termMonths: term } })).statusCode).toBe(201)
    }
    await app.close()
  })

  it('vendedor só vincula proposta a lead dele', async () => {
    db.lead.findFirst.mockResolvedValue(null)
    const app = await build()
    const res = await app.inject({ method: 'POST', url: URL, headers: as('SELLER', 's1'), payload: { ...valid, leadId: 'lead-de-outro' } })
    expect(res.statusCode).toBe(404)
    expect(db.lead.findFirst).toHaveBeenCalledWith({ where: { id: 'lead-de-outro', ownerId: 's1' }, select: { id: true } })
    expect(db.proposal.create).not.toHaveBeenCalled()
    await app.close()
  })
})

describe('GET /proposals', () => {
  it('gerente/admin listam todas; vendedor só as próprias ou de leads dele', async () => {
    db.proposal.findMany.mockResolvedValue([row()])
    const app = await build()
    await app.inject({ method: 'GET', url: URL, headers: as('MANAGER') })
    expect(db.proposal.findMany.mock.calls[0][0].where).toEqual({})
    await app.inject({ method: 'GET', url: URL, headers: as('SELLER', 's1') })
    expect(db.proposal.findMany.mock.calls[1][0].where).toEqual({ OR: [{ createdById: 's1' }, { lead: { ownerId: 's1' } }] })
    await app.close()
  })

  it('busca por nome do cliente ou pelo número (PROP-0007)', async () => {
    db.proposal.findMany.mockResolvedValue([])
    const app = await build()
    await app.inject({ method: 'GET', url: `${URL}?q=PROP-0007`, headers: as('MANAGER') })
    const or = db.proposal.findMany.mock.calls[0][0].where.OR
    expect(or).toContainEqual({ number: 7 })
    expect(or).toContainEqual({ clientName: { contains: 'PROP-0007', mode: 'insensitive' } })
    await app.close()
  })

  it('devolve valores numéricos e total por proposta', async () => {
    db.proposal.findMany.mockResolvedValue([row({ termMonths: 3 })])
    const app = await build()
    const res = await app.inject({ method: 'GET', url: URL, headers: as('MANAGER') })
    expect(res.json()[0]).toMatchObject({ code: 'PROP-0007', total: 2500, monthlyValue: 500 })
    await app.close()
  })
})

describe('GET/PATCH/DELETE /proposals/:id', () => {
  it('404 quando não existe ou não é do vendedor', async () => {
    db.proposal.findFirst.mockResolvedValue(null)
    const app = await build()
    expect((await app.inject({ method: 'GET', url: `${URL}/x`, headers: as('SELLER', 's1') })).statusCode).toBe(404)
    expect(db.proposal.findFirst.mock.calls[0][0].where).toEqual({ id: 'x', OR: [{ createdById: 's1' }, { lead: { ownerId: 's1' } }] })
    expect((await app.inject({ method: 'DELETE', url: `${URL}/x`, headers: as('SELLER', 's1') })).statusCode).toBe(404)
    expect(db.proposal.delete).not.toHaveBeenCalled()
    await app.close()
  })

  it('PATCH troca o prazo (outro cenário) e recalcula o total', async () => {
    db.proposal.findFirst.mockResolvedValue(row())
    db.proposal.update.mockResolvedValue(row({ termMonths: 6 }))
    const app = await build()
    const res = await app.inject({ method: 'PATCH', url: `${URL}/p1`, headers: as('MANAGER'), payload: { termMonths: 6 } })
    expect(res.statusCode).toBe(200)
    expect(res.json().total).toBe(4000)
    expect(db.proposal.update.mock.calls[0][0].data).toEqual({ termMonths: 6 })
    await app.close()
  })

  it('PATCH não deixa a proposta sem nenhum valor, nem aceita prazo fora de 3/6/12', async () => {
    db.proposal.findFirst.mockResolvedValue(row())
    const app = await build()
    const patch = (payload: object) => app.inject({ method: 'PATCH', url: `${URL}/p1`, headers: as('MANAGER'), payload })
    expect((await patch({ monthlyValue: 0, setupValue: 0 })).statusCode).toBe(400)
    expect((await patch({ termMonths: 9 })).statusCode).toBe(400)
    expect(db.proposal.update).not.toHaveBeenCalled()
    await app.close()
  })

  it('PATCH com título apagado volta ao título padrão', async () => {
    db.proposal.findFirst.mockResolvedValue(row())
    db.proposal.update.mockResolvedValue(row())
    const app = await build()
    await app.inject({ method: 'PATCH', url: `${URL}/p1`, headers: as('MANAGER'), payload: { title: '' } })
    expect(db.proposal.update.mock.calls[0][0].data.title).toBe('Proposta Comercial')
    await app.close()
  })

  it('DELETE remove a proposta', async () => {
    db.proposal.findFirst.mockResolvedValue(row())
    db.proposal.delete.mockResolvedValue(row())
    const app = await build()
    expect((await app.inject({ method: 'DELETE', url: `${URL}/p1`, headers: as('MANAGER') })).statusCode).toBe(200)
    expect(db.proposal.delete).toHaveBeenCalledWith({ where: { id: 'p1' } })
    await app.close()
  })
})

describe('GET /proposals/:id/pdf', () => {
  it('baixa o PDF com nome de arquivo seguro', async () => {
    db.proposal.findFirst.mockResolvedValue(row({ clientName: 'Arena São João — Eventos & Cia' }))
    const app = await build()
    const res = await app.inject({ method: 'GET', url: `${URL}/p1/pdf`, headers: as('MANAGER') })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('application/pdf')
    expect(res.headers['content-disposition']).toBe('attachment; filename="proposta-prop-0007-arena-sao-joao-eventos-cia.pdf"')
    expect(res.rawPayload.subarray(0, 5).toString()).toBe('%PDF-')
    await app.close()
  })

  it('404 para proposta de outro vendedor', async () => {
    db.proposal.findFirst.mockResolvedValue(null)
    const app = await build()
    expect((await app.inject({ method: 'GET', url: `${URL}/p9/pdf`, headers: as('SELLER', 's1') })).statusCode).toBe(404)
    await app.close()
  })
})
