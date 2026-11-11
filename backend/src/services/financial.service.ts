import { prisma } from '../shared/config/database'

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

export interface OverviewCustomerRow {
  id: string
  name: string
  active: boolean
  mrrValue: unknown
  setupFee: unknown
  createdAt: Date
  churnedAt: Date | null
  lead: { owner: { id: string; name: string } | null }
  /** Só contratos ASSINADOS; signedAt pode faltar em registros antigos. */
  contracts: { signedAt: Date | null }[]
}

/** Data em que virou cliente: primeira assinatura (cai para a criação do registro se nenhum contrato tem data). */
export function clientSince(c: Pick<OverviewCustomerRow, 'createdAt' | 'contracts'>): Date {
  const dates = c.contracts.map((k) => k.signedAt).filter((d): d is Date => !!d)
  return dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : c.createdAt
}

export function computeOverview(
  all: OverviewCustomerRow[],
  contracts: { status: string; _count: { _all: number } }[],
  q: { startDate?: string; endDate?: string },
) {
  const { start, end } = periodBounds(q.startDate, q.endDate)
  const inPeriod = (d: Date) => (!start || d >= start) && (!end || d < end)

  // Só quem tem contrato assinado é cliente.
  const customers = all
    .filter((c) => c.contracts.length > 0)
    .map((c) => ({ ...c, since: clientSince(c) }))

  let mrr = 0
  let setupRevenue = 0
  let newCustomersInPeriod = 0
  let churnedInPeriod = 0
  let activeCount = 0
  for (const c of customers) {
    if (c.active) {
      activeCount += 1
      mrr += Number(c.mrrValue)
    }
    if (inPeriod(c.since)) {
      setupRevenue += Number(c.setupFee)
      newCustomersInPeriod += 1
    }
    if (c.churnedAt && inPeriod(c.churnedAt)) churnedInPeriod += 1
  }

  const contractsByStatus: Record<string, number> = { DRAFT: 0, SENT: 0, SIGNED: 0, CANCELLED: 0 }
  for (const g of contracts) contractsByStatus[g.status] = g._count._all

  return {
    totalCustomers: customers.length,
    activeCustomers: activeCount,
    mrr,
    arr: mrr * 12,
    averageTicket: activeCount ? mrr / activeCount : 0,
    setupRevenue,
    newCustomersInPeriod,
    churnedInPeriod,
    contractsByStatus,
    customers: customers.map((c) => ({
      id: c.id,
      name: c.name,
      active: c.active,
      mrrValue: Number(c.mrrValue),
      setupFee: Number(c.setupFee),
      createdAt: c.createdAt,
      clientSince: c.since,
      churnedAt: c.churnedAt,
      ownerName: c.lead.owner?.name ?? null,
      signedContracts: c.contracts.length,
    })),
  }
}

export async function getOverview(q: { startDate?: string; endDate?: string }) {
  const [customers, contracts] = await Promise.all([
    prisma.customer.findMany({
      where: { contracts: { some: { status: 'SIGNED' } } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, name: true, active: true, mrrValue: true, setupFee: true, createdAt: true, churnedAt: true,
        lead: { select: { owner: { select: { id: true, name: true } } } },
        contracts: { where: { status: 'SIGNED' }, select: { signedAt: true } },
      },
    }),
    prisma.contract.groupBy({ by: ['status'], _count: { _all: true } }),
  ])
  return computeOverview(customers, contracts, q)
}
