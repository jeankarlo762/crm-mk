import { prisma } from '../shared/config/database'
import { httpError } from '../shared/http/errors'
import { installmentValues } from './contract-pdf.service'

/**
 * Cobranças previstas de um cliente, calculadas a partir dos contratos ASSINADOS (o CRM ainda não registra pagamentos):
 *
 * - Mensalidade: vence todo `paymentDay` de cada mês, a partir do mês de início da vigência (cláusula do contrato).
 *   Mês sem esse dia (ex.: 31 em fevereiro) vence no último dia do mês. Contrato sem dia de vencimento não gera previsão.
 *   O contrato renova sozinho, então a mensalidade segue até o cliente cancelar (churnedAt).
 * - Implantação: `setupFee` em `setupFeeInstallments` parcelas, a primeira na assinatura e as demais a cada 30 dias.
 *
 * Datas trabalham como "AAAA-MM-DD" no fuso de Brasília.
 */

const TZ = 'America/Sao_Paulo'
const DAY_MS = 86_400_000

export const ymd = (d: Date): string => d.toLocaleDateString('en-CA', { timeZone: TZ })
export const todayYmd = (): string => ymd(new Date())

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const pad = (n: number) => String(n).padStart(2, '0')
const fmt = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
function parts(s: string): [number, number, number] {
  const [y, m, d] = s.split('-').map(Number)
  return [y, m, d]
}
function addDaysYmd(s: string, n: number): string {
  const [y, m, d] = parts(s)
  return new Date(Date.UTC(y, m - 1, d) + n * DAY_MS).toISOString().slice(0, 10)
}
/** Dia `day` do mês (y, m) + `offset` meses, preso ao último dia do mês. */
function dueInMonth(y: number, m: number, offset: number, day: number): string {
  const idx = y * 12 + (m - 1) + offset
  const yy = Math.floor(idx / 12)
  const mm = (idx % 12) + 1
  return fmt(yy, mm, Math.min(day, daysInMonth(yy, mm)))
}

export function addMonthsYmd(s: string, n: number): string {
  const [y, m, d] = parts(s)
  return dueInMonth(y, m, n, d)
}

export function monthBounds(today = todayYmd()): { from: string; to: string } {
  const [y, m] = parts(today)
  return { from: fmt(y, m, 1), to: fmt(y, m, daysInMonth(y, m)) }
}

export interface BillingContract {
  id: string
  title: string
  monthlyValue: number
  setupFee: number
  setupFeeInstallments: number
  paymentDay: number | null
  startDate: Date | null
  signedAt: Date | null
  durationMonths: number | null
  createdAt: Date
}

export type ChargeKind = 'MENSALIDADE' | 'IMPLANTACAO'
export interface Charge {
  date: string
  kind: ChargeKind
  amount: number
  contractId: string
  /** "Mensalidade" ou "Implantação 2/3". */
  label: string
}

/** Início da vigência (cai para a assinatura e depois para a criação do contrato). */
export const contractStart = (k: BillingContract): string => ymd(k.startDate ?? k.signedAt ?? k.createdAt)
/** Base das parcelas da implantação: a assinatura. */
const setupBase = (k: BillingContract): string => ymd(k.signedAt ?? k.startDate ?? k.createdAt)

/** Cobranças previstas com vencimento entre `from` e `to` (inclusive), em ordem de data. */
export function chargesBetween(contracts: BillingContract[], from: string, to: string, opts: { churnedAt?: Date | null } = {}): Charge[] {
  const stop = opts.churnedAt ? ymd(opts.churnedAt) : null
  const out: Charge[] = []
  for (const k of contracts) {
    if (k.paymentDay && k.monthlyValue > 0) {
      const [sy, sm] = parts(contractStart(k))
      const [fy, fm] = parts(from)
      let offset = Math.max(0, fy * 12 + fm - (sy * 12 + sm))
      for (;;) {
        const date = dueInMonth(sy, sm, offset, k.paymentDay)
        if (date > to || (stop && date > stop)) break
        if (date >= from) out.push({ date, kind: 'MENSALIDADE', amount: k.monthlyValue, contractId: k.id, label: 'Mensalidade' })
        offset += 1
      }
    }
    if (k.setupFee > 0) {
      const parcelas = installmentValues(k.setupFee, k.setupFeeInstallments)
      const base = setupBase(k)
      parcelas.forEach((amount, i) => {
        const date = addDaysYmd(base, 30 * i)
        if (date < from || date > to) return
        out.push({ date, kind: 'IMPLANTACAO', amount, contractId: k.id, label: parcelas.length > 1 ? `Implantação ${i + 1}/${parcelas.length}` : 'Implantação' })
      })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind))
}

export interface DueGroup { date: string; amount: number; items: { label: string; amount: number }[] }

/** Junta as cobranças do mesmo dia (mensalidade + parcela da implantação vencem juntas). */
export function groupByDate(charges: Charge[]): DueGroup[] {
  const map = new Map<string, DueGroup>()
  for (const c of charges) {
    const g = map.get(c.date) ?? { date: c.date, amount: 0, items: [] }
    g.amount = Math.round((g.amount + c.amount) * 100) / 100
    g.items.push({ label: c.label, amount: c.amount })
    map.set(c.date, g)
  }
  return [...map.values()]
}

/** Próximos `count` vencimentos a partir de hoje (inclusive). */
export function upcoming(contracts: BillingContract[], today: string, count: number, opts: { churnedAt?: Date | null } = {}): DueGroup[] {
  return groupByDate(chargesBetween(contracts, today, addMonthsYmd(today, count + 1), opts)).slice(0, count)
}

/** Parcelas da implantação que ainda vão vencer (depois de hoje). */
export function setupRemaining(contracts: BillingContract[], today: string) {
  let count = 0
  let amount = 0
  let total = 0
  let installments = 0
  for (const k of contracts) {
    if (k.setupFee <= 0) continue
    const parcelas = installmentValues(k.setupFee, k.setupFeeInstallments)
    total += k.setupFee
    installments += parcelas.length
    const base = setupBase(k)
    parcelas.forEach((v, i) => {
      if (addDaysYmd(base, 30 * i) > today) { count += 1; amount += v }
    })
  }
  return { total, installments, remainingCount: count, remainingAmount: Math.round(amount * 100) / 100 }
}

// ── Leitura no banco ────────────────────────────────────────────────────────────────────────────────

const contractSelect = {
  id: true, title: true, monthlyValue: true, setupFee: true, setupFeeInstallments: true, paymentDay: true,
  startDate: true, signedAt: true, durationMonths: true, createdAt: true,
} as const

type ContractRow = Omit<BillingContract, 'monthlyValue' | 'setupFee'> & { monthlyValue: unknown; setupFee: unknown }
const toBilling = (k: ContractRow): BillingContract => ({ ...k, monthlyValue: Number(k.monthlyValue), setupFee: Number(k.setupFee) })

/** Aba Financeiro do cliente: valores, dia de pagamento, próximos vencimentos e parcelas da implantação. */
export async function customerBilling(customerId: string, today = todayYmd()) {
  const c = await prisma.customer.findUnique({
    where: { id: customerId },
    select: {
      id: true, mrrValue: true, setupFee: true, active: true, churnedAt: true, archivedAt: true,
      contracts: { where: { status: 'SIGNED' }, select: contractSelect, orderBy: { signedAt: 'desc' } },
      paymentAccount: { select: { status: true } },
    },
  })
  if (!c) throw httpError(404, 'Cliente não encontrado')
  const contracts = c.contracts.map(toBilling)
  const churned = !c.active || !!c.archivedAt
  const opts = { churnedAt: churned ? (c.churnedAt ?? c.archivedAt ?? new Date()) : null }
  const next = upcoming(contracts, today, 6, opts)
  const main = contracts[0] ?? null
  return {
    mrrValue: Number(c.mrrValue),
    setupFee: Number(c.setupFee),
    active: !churned,
    churnedAt: c.churnedAt ?? c.archivedAt,
    paymentDays: [...new Set(contracts.map((k) => k.paymentDay).filter((d): d is number => !!d))].sort((a, b) => a - b),
    contract: main && {
      id: main.id,
      title: main.title,
      monthlyValue: main.monthlyValue,
      setupFee: main.setupFee,
      setupFeeInstallments: main.setupFeeInstallments,
      paymentDay: main.paymentDay,
      startDate: contractStart(main),
      signedAt: main.signedAt,
      durationMonths: main.durationMonths,
      /** Fim da vigência mínima (o contrato renova automaticamente). */
      minimumTermEnd: main.durationMonths ? addMonthsYmd(contractStart(main), main.durationMonths) : null,
    },
    signedContracts: contracts.length,
    nextDue: next[0] ?? null,
    upcoming: next,
    setup: setupRemaining(contracts, today),
    paymentAccountStatus: (c.paymentAccount?.status ?? 'NONE') as 'NONE' | 'PENDING' | 'ACTIVE' | 'ERROR',
  }
}

/**
 * Relatório financeiro (Relatórios > Financeiro): clientes ativos com contrato assinado, dia de pagamento,
 * valor mensal e o que está previsto para vencer no período (sem período: o mês atual).
 */
export async function financialReport(q: { from?: string; to?: string }, today = todayYmd()) {
  const month = monthBounds(today)
  const from = q.from ?? (q.to ? '0000-01-01' : month.from)
  const to = q.to ?? (q.from ? addMonthsYmd(today, 12) : month.to)
  const customers = await prisma.customer.findMany({
    where: { active: true, archivedAt: null, contracts: { some: { status: 'SIGNED' } } },
    orderBy: { name: 'asc' },
    select: {
      id: true, name: true, mrrValue: true,
      lead: { select: { owner: { select: { name: true } } } },
      contracts: { where: { status: 'SIGNED' }, select: contractSelect, orderBy: { signedAt: 'desc' } },
    },
  })
  return buildFinancialReport(
    customers.map((c) => ({ id: c.id, name: c.name, mrrValue: Number(c.mrrValue), owner: c.lead?.owner?.name ?? null, contracts: c.contracts.map(toBilling) })),
    { from, to, today, explicit: !!(q.from || q.to) },
  )
}

export interface ReportCustomer { id: string; name: string; mrrValue: number; owner: string | null; contracts: BillingContract[] }

export function buildFinancialReport(customers: ReportCustomer[], p: { from: string; to: string; today: string; explicit: boolean }) {
  const r2 = (n: number) => Math.round(n * 100) / 100
  const dues: { date: string; customerId: string; customer: string; label: string; kind: ChargeKind; amount: number }[] = []
  const byDay = new Map<number, { day: number; customers: number; amount: number }>()
  let mrr = 0
  let withoutDay = 0
  const rows = customers.map((c) => {
    mrr += c.mrrValue
    const days = [...new Set(c.contracts.map((k) => k.paymentDay).filter((d): d is number => !!d))].sort((a, b) => a - b)
    if (days.length === 0) withoutDay += 1
    for (const d of days) {
      const g = byDay.get(d) ?? { day: d, customers: 0, amount: 0 }
      g.customers += 1
      g.amount = r2(g.amount + c.contracts.filter((k) => k.paymentDay === d).reduce((a, k) => a + k.monthlyValue, 0))
      byDay.set(d, g)
    }
    const inPeriod = chargesBetween(c.contracts, p.from, p.to)
    for (const ch of inPeriod) dues.push({ date: ch.date, customerId: c.id, customer: c.name, label: ch.label, kind: ch.kind, amount: ch.amount })
    const next = upcoming(c.contracts, p.today, 1)[0] ?? null
    const setup = setupRemaining(c.contracts, p.today)
    return {
      id: c.id,
      name: c.name,
      owner: c.owner,
      mrrValue: c.mrrValue,
      paymentDays: days,
      nextDue: next && { date: next.date, amount: next.amount },
      dueInPeriod: r2(inPeriod.reduce((a, ch) => a + ch.amount, 0)),
      setupRemainingCount: setup.remainingCount,
      setupRemainingAmount: setup.remainingAmount,
    }
  })
  dues.sort((a, b) => a.date.localeCompare(b.date) || a.customer.localeCompare(b.customer))
  const sum = (k: ChargeKind) => r2(dues.filter((d) => d.kind === k).reduce((a, d) => a + d.amount, 0))
  return {
    period: { from: p.from, to: p.to, explicit: p.explicit },
    kpis: {
      activeCustomers: customers.length,
      mrr: r2(mrr),
      dueTotal: r2(sum('MENSALIDADE') + sum('IMPLANTACAO')),
      dueMonthly: sum('MENSALIDADE'),
      dueSetup: sum('IMPLANTACAO'),
      dueCount: dues.length,
      withoutPaymentDay: withoutDay,
    },
    byDay: [...byDay.values()].sort((a, b) => a.day - b.day),
    customers: rows,
    dues,
  }
}
