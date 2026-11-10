import { describe, it, expect } from 'vitest'
import { buildFinancialReport, chargesBetween, setupRemaining, upcoming, type BillingContract } from './billing.service'

const noon = (s: string) => new Date(`${s}T15:00:00Z`) // meio-dia em Brasília

function contract(over: Partial<BillingContract> = {}): BillingContract {
  return {
    id: 'k1', title: 'Contrato', monthlyValue: 120, setupFee: 0, setupFeeInstallments: 1, paymentDay: 10,
    startDate: noon('2026-10-10'), signedAt: noon('2026-10-08'), durationMonths: 12, createdAt: noon('2026-10-01'), ...over,
  }
}

describe('cobranças previstas pelo contrato', () => {
  it('mensalidade vence todo dia de pagamento a partir do mês de início', () => {
    const c = chargesBetween([contract()], '2026-09-01', '2027-01-31')
    expect(c.map((x) => x.date)).toEqual(['2026-10-10', '2026-11-10', '2026-12-10', '2027-01-10'])
    expect(c.every((x) => x.amount === 120 && x.kind === 'MENSALIDADE')).toBe(true)
  })

  it('dia 31 cai no último dia dos meses mais curtos', () => {
    const c = chargesBetween([contract({ paymentDay: 31, startDate: noon('2027-01-05') })], '2027-01-01', '2027-04-30')
    expect(c.map((x) => x.date)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  })

  it('implantação parcelada: primeira na assinatura e as demais a cada 30 dias', () => {
    const c = chargesBetween([contract({ monthlyValue: 0, setupFee: 1000, setupFeeInstallments: 3 })], '2026-01-01', '2027-12-31')
    expect(c.map((x) => [x.date, x.amount, x.label])).toEqual([
      ['2026-10-08', 333.33, 'Implantação 1/3'],
      ['2026-11-07', 333.33, 'Implantação 2/3'],
      ['2026-12-07', 333.34, 'Implantação 3/3'],
    ])
  })

  it('sem dia de pagamento não há previsão de mensalidade', () => {
    expect(chargesBetween([contract({ paymentDay: null })], '2026-01-01', '2027-12-31')).toEqual([])
  })

  it('cliente cancelado para de gerar mensalidade depois da saída', () => {
    const c = chargesBetween([contract()], '2026-10-01', '2027-03-31', { churnedAt: noon('2026-12-01') })
    expect(c.map((x) => x.date)).toEqual(['2026-10-10', '2026-11-10'])
  })

  it('próximos vencimentos juntam mensalidade e parcela do mesmo dia', () => {
    const k = contract({ setupFee: 200, setupFeeInstallments: 2, signedAt: noon('2026-11-10'), startDate: noon('2026-11-10') })
    const next = upcoming([k], '2026-11-03', 3)
    expect(next[0]).toEqual({ date: '2026-11-10', amount: 220, items: [{ label: 'Implantação 1/2', amount: 100 }, { label: 'Mensalidade', amount: 120 }] })
    expect(next.map((g) => g.date)).toEqual(['2026-11-10', '2026-12-10', '2027-01-10'])
  })

  it('parcelas da implantação que ainda vão vencer', () => {
    const k = contract({ setupFee: 900, setupFeeInstallments: 3 }) // 08/10, 07/11, 07/12
    expect(setupRemaining([k], '2026-11-03')).toEqual({ total: 900, installments: 3, remainingCount: 2, remainingAmount: 600 })
  })
})

describe('relatório financeiro', () => {
  it('soma o previsto no período, agrupa por dia de pagamento e conta quem está sem dia', () => {
    const r = buildFinancialReport([
      { id: 'a', name: 'Arena A', mrrValue: 120, owner: 'Jean', contracts: [contract()] },
      { id: 'b', name: 'Arena B', mrrValue: 200, owner: null, contracts: [contract({ id: 'k2', monthlyValue: 200, paymentDay: 5, setupFee: 300, setupFeeInstallments: 1, signedAt: noon('2026-11-02'), startDate: noon('2026-11-02') })] },
      { id: 'c', name: 'Arena C', mrrValue: 90, owner: null, contracts: [contract({ id: 'k3', monthlyValue: 90, paymentDay: null })] },
    ], { from: '2026-11-01', to: '2026-11-30', today: '2026-11-03', explicit: false })

    expect(r.kpis).toMatchObject({ activeCustomers: 3, mrr: 410, dueMonthly: 320, dueSetup: 300, dueTotal: 620, dueCount: 3, withoutPaymentDay: 1 })
    expect(r.byDay).toEqual([{ day: 5, customers: 1, amount: 200 }, { day: 10, customers: 1, amount: 120 }])
    expect(r.dues.map((d) => [d.date, d.customer, d.label])).toEqual([
      ['2026-11-02', 'Arena B', 'Implantação'],
      ['2026-11-05', 'Arena B', 'Mensalidade'],
      ['2026-11-10', 'Arena A', 'Mensalidade'],
    ])
    expect(r.customers.find((c) => c.id === 'a')?.nextDue).toEqual({ date: '2026-11-10', amount: 120 })
    expect(r.customers.find((c) => c.id === 'c')?.nextDue).toBeNull()
  })
})
