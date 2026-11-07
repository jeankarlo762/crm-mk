import { prisma } from '../config/database'

// Visão financeira da carteira: receita recorrente (MRR/ARR) dos clientes ativos e receita de implantação
// (única, contada na data em que virou cliente) dentro do período pedido.
//
// "Cliente" aqui é quem assinou contrato. Lead ganho no funil sem contrato assinado ainda não é cliente de verdade:
// fica de fora de MRR, implantação, contagens e da tabela (mesmo critério da tela Clientes ativos). O cliente passa
// a contar na data da primeira assinatura, não na data em que o lead foi marcado como ganho.

function periodBounds(startDate?: string, endDate?: string) {
  const start = startDate ? new Date(`${startDate}T00:00:00-03:00`) : null
  let end: Date | null = null
  if (endDate) {
    end = new Date(`${endDate}T00:00:00-03:00`)
    end.setDate(end.getDate() + 1)
  }
  return { start, end }
}

/** Contrato ASSINADO: a única fonte dos valores financeiros. */
export interface SignedContractRow {
  signedAt: Date | null
  startDate: Date | null
  monthlyValue: unknown
  setupFee: unknown
  freeMonths: number
}

export interface OverviewCustomerRow {
  id: string
  name: string
  active: boolean
  createdAt: Date
  churnedAt: Date | null
  lead: { owner: { id: string; name: string } | null }
  /** Só contratos ASSINADOS; signedAt pode faltar em registros antigos. */
  contracts: SignedContractRow[]
}

/** Data em que virou cliente: primeira assinatura (cai para a criação do registro se nenhum contrato tem data). */
export function clientSince(c: Pick<OverviewCustomerRow, 'createdAt' | 'contracts'>): Date {
  const dates = c.contracts.map((k) => k.signedAt).filter((d): d is Date => !!d)
  return dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : c.createdAt
}

function addMonths(d: Date, months: number): Date {
  const r = new Date(d.getTime())
  r.setUTCMonth(r.getUTCMonth() + months)
  return r
}

/** Quando a mensalidade do contrato começa a ser cobrada (fim da carência). Sem meses grátis: já está cobrando. */
export function billingStart(k: SignedContractRow, fallback: Date): Date | null {
  if (!k.freeMonths || k.freeMonths <= 0) return null
  return addMonths(k.startDate ?? k.signedAt ?? fallback, k.freeMonths)
}

/** Valores do cliente tirados só dos contratos assinados, respeitando os meses grátis. */
export function contractFigures(c: Pick<OverviewCustomerRow, 'createdAt' | 'contracts'>, now: Date) {
  let contractedMrr = 0
  let billingMrr = 0
  let setup = 0
  let freeUntil: Date | null = null
  for (const k of c.contracts) {
    const monthly = Number(k.monthlyValue)
    contractedMrr += monthly
    setup += Number(k.setupFee)
    const from = billingStart(k, c.createdAt)
    if (from && from > now) {
      if (monthly > 0 && (!freeUntil || from > freeUntil)) freeUntil = from
    } else {
      billingMrr += monthly
    }
  }
  return { contractedMrr, billingMrr, setup, freeUntil }
}

export function computeOverview(
  all: OverviewCustomerRow[],
  contracts: { status: string; _count: { _all: number } }[],
  q: { startDate?: string; endDate?: string },
  now: Date = new Date(),
) {
  const { start, end } = periodBounds(q.startDate, q.endDate)
  const inPeriod = (d: Date) => (!start || d >= start) && (!end || d < end)

  // Só quem tem contrato assinado é cliente; os valores vêm dos contratos, nunca do cadastro do cliente.
  const customers = all
    .filter((c) => c.contracts.length > 0)
    .map((c) => ({ ...c, since: clientSince(c), ...contractFigures(c, now) }))

  let mrr = 0
  let mrrInFreePeriod = 0
  let activeSetupTotal = 0
  let setupRevenue = 0
  let newCustomersInPeriod = 0
  let churnedInPeriod = 0
  let activeCount = 0
  for (const c of customers) {
    if (c.active) {
      activeCount += 1
      mrr += c.billingMrr
      mrrInFreePeriod += c.contractedMrr - c.billingMrr
      activeSetupTotal += c.setup
    }
    // Implantação conta na data de assinatura de cada contrato.
    for (const k of c.contracts) {
      if (inPeriod(k.signedAt ?? c.createdAt)) setupRevenue += Number(k.setupFee)
    }
    if (inPeriod(c.since)) newCustomersInPeriod += 1
    if (c.churnedAt && inPeriod(c.churnedAt)) churnedInPeriod += 1
  }

  const contractsByStatus: Record<string, number> = { DRAFT: 0, SENT: 0, SIGNED: 0, CANCELLED: 0 }
  for (const g of contracts) contractsByStatus[g.status] = g._count._all

  return {
    totalCustomers: customers.length,
    activeCustomers: activeCount,
    mrr,
    mrrInFreePeriod,
    arr: mrr * 12,
    averageTicket: activeCount ? mrr / activeCount : 0,
    activeSetupTotal,
    setupRevenue,
    newCustomersInPeriod,
    churnedInPeriod,
    contractsByStatus,
    customers: customers.map((c) => ({
      id: c.id,
      name: c.name,
      active: c.active,
      mrrValue: c.contractedMrr,
      billingMrr: c.billingMrr,
      freeUntil: c.freeUntil,
      setupFee: c.setup,
      createdAt: c.createdAt,
      clientSince: c.since,
      churnedAt: c.churnedAt,
      ownerName: c.lead.owner?.name ?? null,
      signedContracts: c.contracts.length,
    })),
  }
}

const customerSelect = {
  id: true, name: true, active: true, createdAt: true, churnedAt: true,
  lead: { select: { owner: { select: { id: true, name: true } } } },
  contracts: { where: { status: 'SIGNED' }, select: { signedAt: true, startDate: true, monthlyValue: true, setupFee: true, freeMonths: true } },
} as const

export async function getOverview(q: { startDate?: string; endDate?: string }) {
  const [customers, contracts] = await Promise.all([
    prisma.customer.findMany({
      where: { contracts: { some: { status: 'SIGNED' } } },
      orderBy: { createdAt: 'desc' },
      select: customerSelect,
    }),
    prisma.contract.groupBy({ by: ['status'], _count: { _all: true } }),
  ])
  return computeOverview(customers, contracts, q)
}

/** Resumo para o dashboard: MRR e implantação dos clientes ativos (somente contratos assinados). */
export async function getActiveSummary() {
  const customers = await prisma.customer.findMany({
    where: { active: true, contracts: { some: { status: 'SIGNED' } } },
    select: customerSelect,
  })
  const o = computeOverview(customers, [], {})
  return { mrr: o.mrr, mrrInFreePeriod: o.mrrInFreePeriod, activeSetupTotal: o.activeSetupTotal, activeCustomers: o.activeCustomers }
}
