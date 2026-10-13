import { describe, it, expect } from 'vitest'
import { clientSince, computeOverview, type OverviewCustomerRow } from './financial.service'

const d = (iso: string) => new Date(iso)

function customer(over: Partial<OverviewCustomerRow> & { id: string }): OverviewCustomerRow {
  return {
    name: over.id, active: true, mrrValue: 0, setupFee: 0, createdAt: d('2026-01-10T12:00:00Z'), churnedAt: null,
    lead: { owner: null }, contracts: [{ signedAt: d('2026-02-10T12:00:00Z') }], ...over,
  }
}

const NO_CONTRACTS: { status: string; _count: { _all: number } }[] = []

describe('financeiro: só conta quem é cliente de verdade (contrato assinado)', () => {
  it('lead ganho no funil sem contrato assinado fica fora de MRR, implantação, contagens e tabela', () => {
    const o = computeOverview([
      customer({ id: 'real', mrrValue: 300, setupFee: 1000 }),
      customer({ id: 'so-funil', mrrValue: 999, setupFee: 5000, contracts: [] }),
    ], NO_CONTRACTS, {})

    expect(o.mrr).toBe(300)
    expect(o.arr).toBe(3600)
    expect(o.activeCustomers).toBe(1)
    expect(o.totalCustomers).toBe(1)
    expect(o.setupRevenue).toBe(1000)
    expect(o.newCustomersInPeriod).toBe(1)
    expect(o.averageTicket).toBe(300)
    expect(o.customers.map((c) => c.id)).toEqual(['real'])
  })

  it('sem nenhum contrato assinado, a visão fica zerada (sem divisão por zero)', () => {
    const o = computeOverview([customer({ id: 'a', mrrValue: 500, contracts: [] })], NO_CONTRACTS, {})
    expect(o).toMatchObject({ mrr: 0, arr: 0, activeCustomers: 0, totalCustomers: 0, averageTicket: 0, setupRevenue: 0, customers: [] })
  })

  it('cliente cancelado que já assinou sai do MRR, continua na tabela e conta no churn do período', () => {
    const o = computeOverview([
      customer({ id: 'ativo', mrrValue: 300 }),
      customer({ id: 'cancelado', mrrValue: 200, active: false, churnedAt: d('2026-03-05T12:00:00Z') }),
    ], NO_CONTRACTS, { startDate: '2026-03-01', endDate: '2026-03-31' })

    expect(o.mrr).toBe(300)
    expect(o.activeCustomers).toBe(1)
    expect(o.totalCustomers).toBe(2)
    expect(o.churnedInPeriod).toBe(1)
  })

  it('lead ganho que nunca assinou e depois cancelou não vira churn', () => {
    const o = computeOverview([
      customer({ id: 'fantasma', contracts: [], active: false, churnedAt: d('2026-03-05T12:00:00Z') }),
    ], NO_CONTRACTS, { startDate: '2026-03-01', endDate: '2026-03-31' })
    expect(o.churnedInPeriod).toBe(0)
    expect(o.totalCustomers).toBe(0)
  })

  it('implantação e "novos clientes" contam na data da assinatura, não na de quando o lead foi ganho', () => {
    // Ganho em janeiro, assinou em março.
    const rows = [customer({ id: 'x', setupFee: 800, createdAt: d('2026-01-15T12:00:00Z'), contracts: [{ signedAt: d('2026-03-20T12:00:00Z') }] })]

    const jan = computeOverview(rows, NO_CONTRACTS, { startDate: '2026-01-01', endDate: '2026-01-31' })
    expect(jan.setupRevenue).toBe(0)
    expect(jan.newCustomersInPeriod).toBe(0)

    const mar = computeOverview(rows, NO_CONTRACTS, { startDate: '2026-03-01', endDate: '2026-03-31' })
    expect(mar.setupRevenue).toBe(800)
    expect(mar.newCustomersInPeriod).toBe(1)
    expect(mar.customers[0].clientSince).toEqual(d('2026-03-20T12:00:00Z'))
  })

  it('o MRR é sempre o atual, independente do período', () => {
    const rows = [customer({ id: 'x', mrrValue: 300 })]
    expect(computeOverview(rows, NO_CONTRACTS, { startDate: '2020-01-01', endDate: '2020-01-31' }).mrr).toBe(300)
  })

  it('contratos assinados por cliente e vendedor aparecem na linha; contratos por status vêm do agrupamento', () => {
    const o = computeOverview(
      [customer({ id: 'x', lead: { owner: { id: 'u', name: 'Ana' } }, contracts: [{ signedAt: d('2026-02-01T12:00:00Z') }, { signedAt: d('2026-05-01T12:00:00Z') }] })],
      [{ status: 'SIGNED', _count: { _all: 2 } }, { status: 'DRAFT', _count: { _all: 4 } }],
      {},
    )
    expect(o.customers[0]).toMatchObject({ signedContracts: 2, ownerName: 'Ana' })
    expect(o.contractsByStatus).toEqual({ DRAFT: 4, SENT: 0, SIGNED: 2, CANCELLED: 0 })
  })
})

describe('clientSince', () => {
  it('usa a assinatura mais antiga', () => {
    expect(clientSince({ createdAt: d('2026-01-01T00:00:00Z'), contracts: [{ signedAt: d('2026-05-01T00:00:00Z') }, { signedAt: d('2026-03-01T00:00:00Z') }] }))
      .toEqual(d('2026-03-01T00:00:00Z'))
  })
  it('sem data de assinatura registrada, cai para a criação do cliente', () => {
    expect(clientSince({ createdAt: d('2026-01-01T00:00:00Z'), contracts: [{ signedAt: null }] })).toEqual(d('2026-01-01T00:00:00Z'))
  })
})
