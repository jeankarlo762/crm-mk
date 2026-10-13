import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { DollarSign, TrendingUp, Wrench, Users, FileSignature, UserMinus } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { Table } from '../../components/ui/Table'
import * as financialApi from '../../api/financial.api'
import { CONTRACT_STATUS_LABEL, type FinancialOverview } from '../../api/financial.api'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { formatCurrency } from '../../utils/format'
import { openCustomerOverview } from '../../store/customerOverview.store'

type Period = 'month' | 'quarter' | 'year' | 'custom'

function toInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function rangeFor(period: Exclude<Period, 'custom'>): { startDate: string; endDate: string } {
  const now = new Date()
  const endDate = toInput(now)
  if (period === 'month') return { startDate: toInput(new Date(now.getFullYear(), now.getMonth(), 1)), endDate }
  if (period === 'quarter') return { startDate: toInput(new Date(now.getFullYear(), now.getMonth() - 2, 1)), endDate }
  return { startDate: toInput(new Date(now.getFullYear(), 0, 1)), endDate }
}

export default function FinanceiroPage() {
  const [data, setData] = useState<FinancialOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [period, setPeriod] = useState<Period>('month')
  const [range, setRange] = useState(() => rangeFor('month'))
  const [onlyActive, setOnlyActive] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setData(await financialApi.getOverview(range))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar o financeiro')
    } finally {
      setLoading(false)
    }
  }, [range])

  useEffect(() => { void load() }, [load])

  function selectPeriod(p: Exclude<Period, 'custom'>) {
    setPeriod(p)
    setRange(rangeFor(p))
  }

  const stats = data ? [
    { label: 'MRR (receita mensal recorrente)', value: formatCurrency(data.mrr), icon: DollarSign, tone: 'text-green-600 bg-green-50 dark:bg-green-900/20' },
    { label: 'ARR (receita anual)', value: formatCurrency(data.arr), icon: TrendingUp, tone: 'text-sky-600 bg-sky-50 dark:bg-sky-900/20' },
    { label: 'Ticket médio por cliente ativo', value: formatCurrency(data.averageTicket), icon: Users, tone: 'text-purple-600 bg-purple-50 dark:bg-purple-900/20' },
    { label: 'Implantação no período', value: formatCurrency(data.setupRevenue), icon: Wrench, tone: 'text-orange-600 bg-orange-50 dark:bg-orange-900/20' },
    { label: 'Novos clientes no período', value: String(data.newCustomersInPeriod), icon: Users, tone: 'text-teal-600 bg-teal-50 dark:bg-teal-900/20' },
    { label: 'Cancelamentos no período', value: String(data.churnedInPeriod), icon: UserMinus, tone: 'text-red-600 bg-red-50 dark:bg-red-900/20' },
  ] : []

  const rows = data ? data.customers.filter((c) => !onlyActive || c.active) : []

  return (
    <>
      <PageHeader
        title="Financeiro"
        subtitle={data ? `${data.activeCustomers} de ${data.totalCustomers} cliente(s) ativos com contrato assinado · MRR vem da mensalidade de cada cliente` : 'Receita recorrente e de implantação dos clientes'}
      />

      <Card className="mb-5 !p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex gap-1.5">
            {([['month', 'Este mês'], ['quarter', 'Trimestre'], ['year', 'Este ano']] as const).map(([p, label]) => (
              <button
                key={p}
                type="button"
                onClick={() => selectPeriod(p)}
                className={cn('px-3 py-1.5 rounded-lg text-xs font-medium transition-colors', period === p ? 'bg-orange-500 text-white' : 'bg-surface-hover text-fg-muted hover:text-fg')}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="h-6 w-px bg-border hidden sm:block" />
          <Input label="De" type="date" value={range.startDate} onChange={(e) => { setRange((r) => ({ ...r, startDate: e.target.value })); setPeriod('custom') }} className="w-40" />
          <Input label="Até" type="date" value={range.endDate} onChange={(e) => { setRange((r) => ({ ...r, endDate: e.target.value })); setPeriod('custom') }} className="w-40" />
          <p className="text-xs text-fg-muted basis-full sm:basis-auto">Só contam clientes com contrato assinado (lead ganho sem assinatura não entra). O período filtra implantação, novos clientes e cancelamentos; o MRR é sempre o atual.</p>
        </div>
      </Card>

      {loading && !data ? (
        <div className="flex justify-center py-20"><Spinner size="lg" className="text-orange-500" /></div>
      ) : data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 mb-5">
            {stats.map((s) => (
              <Card key={s.label} className="!p-4">
                <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center mb-2', s.tone)}><s.icon size={18} /></div>
                <p className="text-xl font-bold text-fg truncate">{s.value}</p>
                <p className="text-xs text-fg-muted mt-0.5">{s.label}</p>
              </Card>
            ))}
          </div>

          <Card className="mb-5 !p-4">
            <div className="flex flex-wrap items-center gap-3">
              <FileSignature size={16} className="text-fg-muted" />
              <span className="text-sm font-medium text-fg">Contratos</span>
              {(Object.keys(CONTRACT_STATUS_LABEL) as (keyof typeof CONTRACT_STATUS_LABEL)[]).map((s) => (
                <Link key={s} to={`/contratos?status=${s}`} className="text-sm text-fg-muted hover:text-fg">
                  {CONTRACT_STATUS_LABEL[s]}: <span className="font-semibold text-fg">{data.contractsByStatus[s] ?? 0}</span>
                </Link>
              ))}
            </div>
          </Card>

          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-fg">Faturamento por cliente</h2>
            <label className="flex items-center gap-2 text-sm text-fg-muted cursor-pointer select-none">
              <input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} className="w-4 h-4 rounded accent-orange-500" />
              Só ativos
            </label>
          </div>
          <Table
            data={rows}
            keyExtractor={(c) => c.id}
            onRowClick={(c) => openCustomerOverview(c.id)}
            emptyMessage="Nenhum cliente ainda. Eles entram aqui depois que o primeiro contrato é assinado."
            columns={[
              { key: 'name', header: 'Cliente', cell: (c) => <span className="font-medium text-fg hover:underline">{c.name}</span> },
              { key: 'status', header: 'Situação', cell: (c) => <Badge label={c.active ? 'Ativo' : 'Cancelado'} variant={c.active ? 'green' : 'red'} /> },
              { key: 'mrr', header: 'Mensalidade', cell: (c) => <span className={cn('whitespace-nowrap font-semibold', c.active ? 'text-green-600 dark:text-green-400' : 'text-fg-muted line-through')}>{formatCurrency(c.mrrValue)}</span> },
              { key: 'setup', header: 'Implantação', cell: (c) => <span className="whitespace-nowrap">{formatCurrency(c.setupFee)}</span> },
              { key: 'contracts', header: 'Contratos assinados', cell: (c) => c.signedContracts },
              { key: 'owner', header: 'Vendedor', cell: (c) => c.ownerName ?? '—' },
              { key: 'since', header: 'Cliente desde', cell: (c) => <span className="whitespace-nowrap text-fg-muted">{new Date(c.clientSince).toLocaleDateString('pt-BR')}</span> },
            ]}
          />
        </>
      )}
    </>
  )
}
