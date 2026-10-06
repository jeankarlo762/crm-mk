import { prisma } from '../config/database'

// Visão financeira da carteira: receita recorrente (MRR/ARR) dos clientes ativos e receita de implantação
// (única, contada na data em que virou cliente) dentro do período pedido.

function periodBounds(startDate?: string, endDate?: string) {
  const start = startDate ? new Date(`${startDate}T00:00:00-03:00`) : null
  let end: Date | null = null
  if (endDate) {
    end = new Date(`${endDate}T00:00:00-03:00`)
    end.setDate(end.getDate() + 1)
  }
  return { start, end }
}

export async function getOverview(q: { startDate?: string; endDate?: string }) {
  const { start, end } = periodBounds(q.startDate, q.endDate)
  const inPeriod = (d: Date) => (!start || d >= start) && (!end || d < end)

  const [customers, contracts] = await Promise.all([
    prisma.customer.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, name: true, active: true, mrrValue: true, setupFee: true, createdAt: true, churnedAt: true,
        lead: { select: { owner: { select: { id: true, name: true } } } },
        _count: { select: { contracts: { where: { status: 'SIGNED' } } } },
      },
    }),
    prisma.contract.groupBy({ by: ['status'], _count: { _all: true } }),
  ])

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
    if (inPeriod(c.createdAt)) {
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
      churnedAt: c.churnedAt,
      ownerName: c.lead.owner?.name ?? null,
      signedContracts: c._count.contracts,
    })),
  }
}
