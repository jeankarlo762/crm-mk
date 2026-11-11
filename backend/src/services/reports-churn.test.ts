import { describe, it, expect, vi, beforeEach } from 'vitest'

const db = vi.hoisted(() => ({
  lead: { findMany: vi.fn() },
  user: { findMany: vi.fn() },
  customer: { findMany: vi.fn(), count: vi.fn(), aggregate: vi.fn() },
  stage: { findMany: vi.fn() },
  activity: { findMany: vi.fn() },
}))
vi.mock('../shared/config/database', () => ({ prisma: db }))

import { commercialReport, funnelReport, isChurnedCustomer, parsePeriod } from './reports.service'

const live = { active: true, archivedAt: null }
const cancelled = { active: false, archivedAt: null }
const archived = { active: false, archivedAt: new Date('2026-10-05') }
const won = (id: string, value: number, customer: unknown) => ({ id, name: id, value, source: 'Indicação', ownerId: 'u1', lostReason: null, createdAt: new Date('2026-09-01'), stageChangedAt: new Date('2026-10-02'), stage: { kind: 'WON' }, customer })

beforeEach(() => {
  vi.clearAllMocks()
  db.user.findMany.mockResolvedValue([{ id: 'u1', name: 'Ana' }])
  db.lead.findMany.mockImplementation(async ({ where }: { where: { archived?: boolean; stage?: { kind?: { in?: string[] } } } }) => {
    if (where.stage?.kind?.in) return [won('L1', 1000, live), won('L2', 500, cancelled), won('L3', 300, archived), won('L4', 200, null)]
    return []
  })
  db.customer.findMany.mockImplementation(async ({ where }: { where: { active?: boolean } }) => (where.active === true ? [{ mrrValue: 1000 }] : [
    { id: 'c2', name: 'Cliente cancelado', mrrValue: 500, churnedAt: new Date('2026-10-03'), createdAt: new Date('2026-09-02'), archivedAt: null, archiveReason: null, lead: { owner: { name: 'Ana' } } },
    { id: 'c3', name: 'Cliente arquivado', mrrValue: 300, churnedAt: new Date('2026-10-05'), createdAt: new Date('2026-09-03'), archivedAt: new Date('2026-10-05'), archiveReason: 'duplicado', lead: { owner: null } },
  ]))
  db.customer.count.mockImplementation(async ({ where }: { where: { churnedAt?: unknown; createdAt?: unknown; active?: boolean } }) => {
    if (where.churnedAt) return 2 // cancelados no período
    if (where.createdAt && where.active === undefined) return 8 // base: clientes no início do período
    return 1 // novos clientes (só ativos)
  })
  db.customer.aggregate.mockResolvedValue({ _sum: { mrrValue: 800 } })
})

describe('cliente cancelado/inativo/arquivado fora dos relatórios', () => {
  it('reconhece cancelado, arquivado e ativo', () => {
    expect(isChurnedCustomer(live)).toBe(false)
    expect(isChurnedCustomer(cancelled)).toBe(true)
    expect(isChurnedCustomer(archived)).toBe(true)
    expect(isChurnedCustomer(null)).toBe(false) // lead sem cliente
  })

  it('comercial: ganhos só de clientes ativos; cancelados viram churn (qtd, MRR perdido, taxa e lista)', async () => {
    const r = await commercialReport(parsePeriod('2026-10-01', '2026-10-31'))
    expect(r.kpis.won).toBe(2) // L1 (ativo) e L4 (sem cliente)
    expect(r.kpis.wonValue).toBe(1200)
    expect(r.kpis.activeCustomers).toBe(1)
    expect(r.kpis.mrr).toBe(1000)
    expect(r.kpis.newCustomers).toBe(1)
    expect(r.kpis.churned).toBe(2)
    expect(r.kpis.churnedMrr).toBe(800)
    expect(r.kpis.churnRate).toBe(25) // 2 de 8 clientes no início do período
    expect(r.churnList.map((c) => c.name)).toEqual(['Cliente cancelado', 'Cliente arquivado'])
    expect(r.churnList[1]).toMatchObject({ archived: true, reason: 'duplicado', owner: null })
    expect(r.recentWins.map((w) => w.id).sort()).toEqual(['L1', 'L4'])
  })

  it('consulta de clientes ativos exclui arquivados', async () => {
    await commercialReport({})
    expect(db.customer.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { active: true, archivedAt: null } }))
  })

  it('funil: lead ganho de cliente cancelado não conta na etapa Ganho', async () => {
    db.stage.findMany.mockResolvedValue([
      { id: 's1', name: 'Reunião', color: '#000', kind: 'OPEN', position: 0 },
      { id: 's2', name: 'Ganho', color: '#0f0', kind: 'WON', position: 1 },
    ])
    db.lead.findMany.mockResolvedValue([
      { stageId: 's1', value: 100, ownerId: 'u1', stageChangedAt: new Date(), createdAt: new Date(), customer: null },
      { stageId: 's2', value: 900, ownerId: 'u1', stageChangedAt: new Date(), createdAt: new Date(), customer: live },
      { stageId: 's2', value: 700, ownerId: 'u1', stageChangedAt: new Date(), createdAt: new Date(), customer: cancelled },
      { stageId: 's2', value: 600, ownerId: 'u1', stageChangedAt: new Date(), createdAt: new Date(), customer: archived },
    ])
    db.activity.findMany.mockResolvedValue([])
    const r = await funnelReport({})
    expect(r.stages[1]).toMatchObject({ count: 1, value: 900 })
    expect(r.totals).toMatchObject({ won: 1, leads: 2 })
  })
})
