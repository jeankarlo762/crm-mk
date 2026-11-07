import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { FileSignature } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Badge } from '../../components/ui/Badge'
import { Input } from '../../components/ui/Input'
import { Segmented } from '../../components/ui/Segmented'
import { Spinner } from '../../components/ui/Spinner'
import { Stat, StatGrid } from '../../components/ui/Stat'
import { Table } from '../../components/ui/Table'
import * as financialApi from '../../api/financial.api'
import { CONTRACT_STATUS_LABEL, type FinancialOverview } from '../../api/financial.api'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { formatCurrency } from '../../utils/format'
import { openCustomerOverview } from '../../store/customerOverview.store'

type Period = 'month' | 'quarter' | 'year' | 'custom'

// Bolinha de status dos contratos: rascunho cinza, aguardando âmbar, assinado verde, cancelado vermelho.
const CONTRACT_DOT: Record<keyof typeof CONTRACT_STATUS_LABEL, string> = {
  DRAFT: 'bg-tone-gray-fg', SENT: 'bg-tone-amber-solid', SIGNED: 'bg-tone-green-solid', CANCELLED: 'bg-tone-red-solid',
}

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

  const rows = data ? data.customers.filter((c) => !onlyActive || c.active) : []

  return (
    <>
      <PageHeader
        title="Financeiro"
        subtitle={data
          ? <><strong className="font-semibold text-fg">{data.activeCustomers}</strong> de <strong className="font-semibold text-fg">{data.totalCustomers}</strong> cliente(s) ativos com contrato assinado · valores vêm só dos contratos assinados</>
          : 'Receita recorrente e de implantação dos clientes'}
        action={
          <>
            <Segmented<Period>
              ariaLabel="Período"
              options={[{ value: 'month', label: 'Este mês' }, { value: 'quarter', label: 'Trimestre' }, { value: 'year', label: 'Este ano' }]}
              value={period}
              onChange={(p) => { if (p !== 'custom') selectPeriod(p) }}
            />
            <div className="w-40"><Input aria-label="De" title="De" type="date" value={range.startDate} onChange={(e) => { setRange((r) => ({ ...r, startDate: e.target.value })); setPeriod('custom') }} /></div>
            <div className="w-40"><Input aria-label="Até" title="Até" type="date" value={range.endDate} onChange={(e) => { setRange((r) => ({ ...r, endDate: e.target.value })); setPeriod('custom') }} /></div>
          </>
        }
      />
      <p className="-mt-2 mb-5 text-[13px] text-fg-muted">Só contam clientes com contrato assinado e os valores são os do contrato (lead ganho sem assinatura não entra). Meses grátis ficam fora do MRR até a carência acabar. O período filtra implantação, novos clientes e cancelamentos; o MRR é sempre o atual.</p>

      {loading && !data ? (
        <div className="flex justify-center py-20"><Spinner size="lg" className="text-primary-500" /></div>
      ) : data && (
        <>
          <section className="flex flex-wrap gap-4 mb-5">
            {/* Painel escuro de destaque: só o número principal da tela (MRR) e o ARR ao lado. */}
            <div className="flex-[2_1_460px] min-w-0 flex flex-wrap items-end gap-x-10 gap-y-6 p-6 sm:p-7 rounded-xl bg-gray-900 text-white shadow-card dark:shadow-none dark:ring-1 dark:ring-border">
              <div className="flex flex-col gap-2 min-w-0">
                <span className="text-[13px] italic font-semibold text-white/70">MRR · receita mensal recorrente</span>
                <span className="text-4xl sm:text-[46px] leading-none italic font-extrabold tracking-tight">{formatCurrency(data.mrr)}</span>
                <span className="text-[13px] text-white/70">{data.activeCustomers} cliente(s) ativos{data.mrrInFreePeriod > 0 ? ` · +${formatCurrency(data.mrrInFreePeriod)} em carência (meses grátis)` : ''}</span>
              </div>
              <div className="flex flex-col gap-2 min-w-0 pl-6 border-l border-white/15">
                <span className="text-[13px] italic font-semibold text-white/70">ARR · receita anual</span>
                <span className="text-[28px] leading-none italic font-extrabold tracking-tight">{formatCurrency(data.arr)}</span>
                <span className="text-[13px] text-white/70">MRR × 12</span>
              </div>
            </div>
            <StatGrid className="flex-[1_1_380px] min-w-0" min={180}>
              <Stat label="Ticket médio por cliente ativo" value={formatCurrency(data.averageTicket)} />
              <Stat label="Implantação dos clientes ativos" value={formatCurrency(data.activeSetupTotal)} />
              <Stat label="Implantação no período" value={formatCurrency(data.setupRevenue)} />
              <Stat label="Novos clientes no período" value={String(data.newCustomersInPeriod)} tone={data.newCustomersInPeriod ? 'green' : 'default'} />
              <Stat label="Cancelamentos no período" value={String(data.churnedInPeriod)} tone={data.churnedInPeriod ? 'red' : 'default'} />
            </StatGrid>
          </section>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-5 px-4 py-3 rounded-xl border border-border bg-surface shadow-card dark:shadow-none">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-fg"><FileSignature size={16} className="text-fg-muted" aria-hidden="true" />Contratos</span>
            {(Object.keys(CONTRACT_STATUS_LABEL) as (keyof typeof CONTRACT_STATUS_LABEL)[]).map((s) => (
              <Link key={s} to={`/contratos?status=${s}`} className="inline-flex items-center gap-1.5 min-h-[32px] px-3 rounded-full border border-border text-[13px] text-fg-muted hover:text-fg hover:bg-surface-hover transition-colors">
                <span className={cn('w-2 h-2 rounded-full', CONTRACT_DOT[s])} />
                {CONTRACT_STATUS_LABEL[s]}: <span className="italic font-extrabold text-fg">{data.contractsByStatus[s] ?? 0}</span>
              </Link>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <h2 className="text-base font-bold text-fg">
              Faturamento por cliente <span className="ml-1 text-[13px] not-italic font-normal text-fg-muted">{rows.length} cliente(s)</span>
            </h2>
            <Segmented
              ariaLabel="Situação"
              size="sm"
              options={[{ value: 'active', label: 'Só ativos' }, { value: 'all', label: 'Todos' }]}
              value={onlyActive ? 'active' : 'all'}
              onChange={(v) => setOnlyActive(v === 'active')}
            />
          </div>
          <Table
            data={rows}
            keyExtractor={(c) => c.id}
            onRowClick={(c) => openCustomerOverview(c.id)}
            emptyMessage="Nenhum cliente ainda. Eles entram aqui depois que o primeiro contrato é assinado."
            columns={[
              { key: 'name', header: 'Cliente', cell: (c) => <span className="font-semibold text-fg hover:underline">{c.name}</span> },
              { key: 'status', header: 'Situação', cell: (c) => <Badge label={c.active ? 'Ativo' : 'Cancelado'} variant={c.active ? 'green' : 'red'} /> },
              { key: 'mrr', header: 'Mensalidade', className: 'text-right', cell: (c) => (
                <div className="flex flex-col items-end">
                  <span className={cn('whitespace-nowrap font-bold tabular-nums', c.active ? 'text-fg' : 'text-fg-muted line-through')}>{formatCurrency(c.mrrValue)}</span>
                  {c.freeUntil && c.active && <span className="text-[11px] text-tone-amber-fg whitespace-nowrap">grátis até {new Date(c.freeUntil).toLocaleDateString('pt-BR')}</span>}
                </div>
              ) },
              { key: 'setup', header: 'Implantação', className: 'text-right', cell: (c) => <span className="whitespace-nowrap tabular-nums text-fg-muted">{formatCurrency(c.setupFee)}</span> },
              { key: 'contracts', header: 'Contratos assinados', className: 'text-center', cell: (c) => c.signedContracts },
              { key: 'owner', header: 'Vendedor', cell: (c) => <span className="whitespace-nowrap">{c.ownerName ?? '—'}</span> },
              { key: 'since', header: 'Cliente desde', cell: (c) => <span className="whitespace-nowrap text-fg-muted">{new Date(c.clientSince).toLocaleDateString('pt-BR')}</span> },
            ]}
          />
        </>
      )}
    </>
  )
}
