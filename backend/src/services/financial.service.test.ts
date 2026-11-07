import { describe, it, expect } from 'vitest'
import { clientSince, computeOverview, type OverviewCustomerRow, type SignedContractRow } from './financial.service'

const d = (iso: string) => new Date(iso)
const NOW = d('2026-06-15T12:00:00Z')

function signed(over: Partial<SignedContractRow> = {}): SignedContractRow {
  return { signedAt: d('2026-02-10T12:00:00Z'), startDate: null, monthlyValue: 0, setupFee: 0, freeMonths: 0, ...over }
}

/** Cliente com UM contrato assinado de mensalidade `mrr` e implantação `setup` (os valores financeiros vêm do contrato). */
function customer(over: Partial<OverviewCustomerRow> & { id: string; mrr?: number; setup?: number }): OverviewCustomerRow {
  const { mrr = 0, setup = 0, ...rest } = over
  return {
    name: over.id, active: true, createdAt: d('2026-01-10T12:00:00Z'), churnedAt: null,
    lead: { owner: null }, contracts: [signed({ monthlyValue: mrr, setupFee: setup })], ...rest,
  }
}

const NO_CONTRACTS: { status: string; _count: { _all: number } }[] = []
const run = (rows: OverviewCustomerRow[], q: { startDate?: string; endDate?: string } = {}) => computeOverview(rows, NO_CONTRACTS, q, NOW)

describe('financeiro: só conta quem é cliente de verdade (contrato assinado)', () => {
  it('lead ganho no funil sem contrato assinado fica fora de MRR, implantação, contagens e tabela', () => {
    const o = run([
      customer({ id: 'real', mrr: 300, setup: 1000 }),
      customer({ id: 'so-funil', contracts: [] }),
    ])

    expect(o.mrr).toBe(300)
    expect(o.arr).toBe(3600)
    expect(o.activeCustomers).toBe(1)
    expect(o.totalCustomers).toBe(1)
    expect(o.setupRevenue).toBe(1000)
    expect(o.activeSetupTotal).toBe(1000)
    expect(o.newCustomersInPeriod).toBe(1)
    expect(o.averageTicket).toBe(300)
    expect(o.customers.map((c) => c.id)).toEqual(['real'])
  })

  it('os valores vêm do contrato assinado, somando contratos do mesmo cliente', () => {
    const o = run([customer({ id: 'x', contracts: [signed({ monthlyValue: 200, setupFee: 500 }), signed({ monthlyValue: 100, setupFee: 300 })] })])
    expect(o.mrr).toBe(300)
    expect(o.activeSetupTotal).toBe(800)
    expect(o.customers[0]).toMatchObject({ mrrValue: 300, setupFee: 800, signedContracts: 2 })
  })

  it('sem nenhum contrato assinado, a visão fica zerada (sem divisão por zero)', () => {
    const o = run([customer({ id: 'a', contracts: [] })])
    expect(o).toMatchObject({ mrr: 0, arr: 0, activeCustomers: 0, totalCustomers: 0, averageTicket: 0, setupRevenue: 0, customers: [] })
  })

  it('cliente cancelado que já assinou sai do MRR, continua na tabela e conta no churn do período', () => {
    const o = run([
      customer({ id: 'ativo', mrr: 300 }),
      customer({ id: 'cancelado', mrr: 200, active: false, churnedAt: d('2026-03-05T12:00:00Z') }),
    ], { startDate: '2026-03-01', endDate: '2026-03-31' })

    expect(o.mrr).toBe(300)
    expect(o.activeCustomers).toBe(1)
    expect(o.totalCustomers).toBe(2)
    expect(o.churnedInPeriod).toBe(1)
  })

  it('lead ganho que nunca assinou e depois cancelou não vira churn', () => {
    const o = run([customer({ id: 'fantasma', contracts: [], active: false, churnedAt: d('2026-03-05T12:00:00Z') })], { startDate: '2026-03-01', endDate: '2026-03-31' })
    expect(o.churnedInPeriod).toBe(0)
    expect(o.totalCustomers).toBe(0)
  })

  it('implantação e "novos clientes" contam na data da assinatura, não na de quando o lead foi ganho', () => {
    const rows = [customer({ id: 'x', createdAt: d('2026-01-15T12:00:00Z'), contracts: [signed({ setupFee: 800, signedAt: d('2026-03-20T12:00:00Z') })] })]

    const jan = run(rows, { startDate: '2026-01-01', endDate: '2026-01-31' })
    expect(jan.setupRevenue).toBe(0)
    expect(jan.newCustomersInPeriod).toBe(0)

    const mar = run(rows, { startDate: '2026-03-01', endDate: '2026-03-31' })
    expect(mar.setupRevenue).toBe(800)
    expect(mar.newCustomersInPeriod).toBe(1)
    expect(mar.customers[0].clientSince).toEqual(d('2026-03-20T12:00:00Z'))
  })

  it('o MRR é sempre o atual, independente do período', () => {
    expect(run([customer({ id: 'x', mrr: 300 })], { startDate: '2020-01-01', endDate: '2020-01-31' }).mrr).toBe(300)
  })

  it('contratos assinados por cliente e vendedor aparecem na linha; contratos por status vêm do agrupamento', () => {
    const o = computeOverview(
      [customer({ id: 'x', lead: { owner: { id: 'u', name: 'Ana' } }, contracts: [signed(), signed({ signedAt: d('2026-05-01T12:00:00Z') })] })],
      [{ status: 'SIGNED', _count: { _all: 2 } }, { status: 'DRAFT', _count: { _all: 4 } }],
      {}, NOW,
    )
    expect(o.customers[0]).toMatchObject({ signedContracts: 2, ownerName: 'Ana' })
    expect(o.contractsByStatus).toEqual({ DRAFT: 4, SENT: 0, SIGNED: 2, CANCELLED: 0 })
  })
})

describe('financeiro: meses grátis do contrato', () => {
  it('em carência: não entra no MRR faturado, aparece como MRR em carência, e a implantação segue contando', () => {
    // Assinou em 10/02, 3 meses grátis → cobra a partir de 10/05... mas aqui a carência ainda não acabou.
    const o = run([customer({ id: 'novo', contracts: [signed({ monthlyValue: 400, setupFee: 1000, signedAt: d('2026-05-20T12:00:00Z'), freeMonths: 3 })] })])
    expect(o.mrr).toBe(0)
    expect(o.mrrInFreePeriod).toBe(400)
    expect(o.activeSetupTotal).toBe(1000)
    expect(o.activeCustomers).toBe(1)
    expect(o.customers[0]).toMatchObject({ mrrValue: 400, billingMrr: 0 })
    expect(o.customers[0].freeUntil).toEqual(d('2026-08-20T12:00:00Z'))
  })

  it('carência acabou: passa a contar no MRR', () => {
    const o = run([customer({ id: 'x', contracts: [signed({ monthlyValue: 400, signedAt: d('2026-02-10T12:00:00Z'), freeMonths: 3 })] })])
    expect(o.mrr).toBe(400)
    expect(o.mrrInFreePeriod).toBe(0)
    expect(o.customers[0].freeUntil).toBeNull()
  })

  it('a carência conta a partir do início da vigência quando ele existe', () => {
    const o = run([customer({ id: 'x', contracts: [signed({ monthlyValue: 400, signedAt: d('2026-01-10T12:00:00Z'), startDate: d('2026-06-01T00:00:00Z'), freeMonths: 2 })] })])
    expect(o.mrr).toBe(0)
    expect(o.mrrInFreePeriod).toBe(400)
  })

  it('cliente cancelado em carência não conta em nada do MRR', () => {
    const o = run([customer({ id: 'x', active: false, contracts: [signed({ monthlyValue: 400, signedAt: d('2026-06-01T12:00:00Z'), freeMonths: 3 })] })])
    expect(o).toMatchObject({ mrr: 0, mrrInFreePeriod: 0, activeCustomers: 0 })
  })
})

describe('clientSince', () => {
  it('usa a assinatura mais antiga', () => {
    expect(clientSince({ createdAt: d('2026-01-01T00:00:00Z'), contracts: [signed({ signedAt: d('2026-05-01T00:00:00Z') }), signed({ signedAt: d('2026-03-01T00:00:00Z') })] }))
      .toEqual(d('2026-03-01T00:00:00Z'))
  })
  it('sem data de assinatura registrada, cai para a criação do cliente', () => {
    expect(clientSince({ createdAt: d('2026-01-01T00:00:00Z'), contracts: [signed({ signedAt: null })] })).toEqual(d('2026-01-01T00:00:00Z'))
  })
})
