import { useEffect, useState, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowUpRight } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Card, CardTitle } from '../../components/ui/Card'
import { Spinner } from '../../components/ui/Spinner'
import * as api from '../../api/commercial.api'
import { useAuthStore } from '../../store/auth.store'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { formatCompactCurrency, formatCurrency, initials } from '../../utils/format'
import type { DashboardData } from '../../types'

const PERIODS = [
  { value: '7', label: '7 dias' },
  { value: '30', label: '30 dias' },
  { value: '90', label: '90 dias' },
]

const tooltipStyle = {
  background: 'rgb(var(--surface))',
  border: '1px solid rgb(var(--border))',
  borderRadius: 8,
  color: 'rgb(var(--fg))',
  fontSize: 12,
}

function shortDate(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

/** Número de apoio dentro do card principal. */
function MiniStat({ label, value, hint }: { label: string; value: ReactNode; hint: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 min-w-0">
      <span className="text-xs text-fg-muted">{label}</span>
      <span className="text-2xl italic font-bold text-fg truncate">{value}</span>
      <span className="text-xs text-fg-muted truncate">{hint}</span>
    </div>
  )
}

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user)
  const [days, setDays] = useState('30')
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api
      .getDashboard(Number(days))
      .then((d) => { if (!cancelled) setData(d) })
      .catch((err) => toast.error(errMsg(err) ?? 'Erro ao carregar o dashboard'))
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [days])

  const k = data?.kpis
  const firstName = user?.name.split(' ')[0]

  const openStages = data ? data.funnel.filter((f) => f.kind === 'OPEN' && f.value > 0) : []
  const openTotal = openStages.reduce((sum, f) => sum + f.value, 0)
  const maxCount = data ? Math.max(1, ...data.funnel.map((f) => f.count)) : 1
  const maxSource = data?.bySource[0]?.count ?? 1
  const newInPeriod = data ? data.leadsPerDay.reduce((sum, d) => sum + d.count, 0) : 0

  return (
    <>
      <PageHeader
        title={`Olá${firstName ? `, ${firstName}` : ''}`}
        subtitle={`Visão geral do comercial nos últimos ${days} dias`}
        action={
          <div role="group" aria-label="Período" className="flex gap-0.5 p-[3px] rounded-[10px] bg-surface-hover border border-border">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                aria-pressed={days === p.value}
                onClick={() => setDays(p.value)}
                className={cn(
                  'min-h-[36px] px-3.5 rounded-lg text-[13px] italic font-semibold transition-colors',
                  days === p.value ? 'bg-surface text-fg shadow-card' : 'text-fg-muted hover:text-fg',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        }
      />

      {loading && !data ? (
        <div className="flex justify-center py-20"><Spinner size="lg" className="text-primary-500" /></div>
      ) : data && k ? (
        <div className={cn('flex flex-col gap-4', loading ? 'opacity-60 transition-opacity' : 'transition-opacity')}>
          {/* Principal: MRR e implantação dos clientes ativos (somente o que foi fechado em contrato assinado) */}
          {data.financial && (
            <section className="flex flex-wrap items-end gap-x-10 gap-y-6 p-6 sm:p-7 rounded-xl bg-gray-900 text-white shadow-card dark:shadow-none dark:ring-1 dark:ring-border">
              <div className="flex flex-col gap-2 min-w-0">
                <span className="text-[13px] italic font-semibold text-white/70">MRR · clientes ativos</span>
                <span className="text-4xl sm:text-[52px] leading-none italic font-extrabold tracking-tight">{formatCurrency(data.financial.mrr)}</span>
                <span className="text-[13px] text-white/70">
                  {data.financial.activeCustomers} cliente(s) ativo(s)
                  {data.financial.mrrInFreePeriod > 0 ? ` · +${formatCurrency(data.financial.mrrInFreePeriod)} em meses grátis` : ''}
                </span>
              </div>
              <div className="flex flex-col gap-2 min-w-0 sm:pl-10 sm:border-l border-white/15">
                <span className="text-[13px] italic font-semibold text-white/70">IMPL · implantação</span>
                <span className="text-4xl sm:text-[52px] leading-none italic font-extrabold tracking-tight">{formatCurrency(data.financial.activeSetupTotal)}</span>
                <span className="text-[13px] text-white/70">fechada em contrato dos clientes ativos</span>
              </div>
              <Link to="/financeiro" className="ml-auto inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-white/25 text-white text-[13px] italic font-semibold hover:bg-white/10 transition-colors">
                Ver financeiro <ArrowUpRight size={14} />
              </Link>
            </section>
          )}

          <section className="flex flex-wrap gap-4">
            {/* Valor no funil: o número que mais importa, em destaque */}
            <Card className="flex-[2_1_480px] min-w-0 flex flex-col gap-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] italic font-semibold text-fg-muted">Valor no funil</span>
                  <span className="text-4xl sm:text-[44px] leading-none italic font-extrabold tracking-tight text-fg">{formatCompactCurrency(k.pipelineValue)}</span>
                  <span className="text-[13px] text-fg-muted">{formatCurrency(k.pipelineValue)} em leads abertos</span>
                </div>
                <Link to="/funil" className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-border text-fg text-[13px] italic font-semibold hover:bg-surface-hover transition-colors">
                  Ver funil <ArrowUpRight size={14} />
                </Link>
              </div>
              {openTotal > 0 && (
                <div className="flex h-2.5 rounded-full overflow-hidden gap-0.5" role="img" aria-label="Divisão do valor em aberto por etapa">
                  {openStages.map((f) => (
                    <span key={f.id} title={`${f.name}: ${formatCurrency(f.value)}`} style={{ width: `${(f.value / openTotal) * 100}%`, backgroundColor: f.color }} />
                  ))}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-border">
                <MiniStat label="Leads em aberto" value={k.openLeads} hint="no funil agora" />
                <MiniStat label="Novos leads" value={k.newLeads} hint={`nos últimos ${data.days} dias`} />
                <MiniStat label="Ganhos" value={k.wonCount} hint={formatCurrency(k.wonValue)} />
              </div>
            </Card>

            <Card className="flex-[1_1_240px] min-w-0 flex flex-col gap-3.5">
              <span className="text-[13px] italic font-semibold text-fg-muted">Conversão</span>
              <span className="text-4xl sm:text-[44px] leading-none italic font-extrabold tracking-tight text-fg">
                {k.conversionRate === null ? '—' : `${k.conversionRate.toLocaleString('pt-BR')}%`}
              </span>
              <div className="h-2 rounded-full bg-surface-hover overflow-hidden" aria-hidden="true">
                <div className="h-full rounded-full bg-tone-green-solid" style={{ width: `${Math.min(100, k.conversionRate ?? 0)}%` }} />
              </div>
              <div className="flex flex-wrap gap-2 mt-auto">
                <span className="px-2.5 py-1 rounded-full bg-tone-green-bg text-tone-green-fg text-xs italic font-semibold">{k.wonCount} ganho(s)</span>
                <span className="px-2.5 py-1 rounded-full bg-tone-gray-bg text-tone-gray-fg text-xs italic font-semibold">{k.lostCount} perdido(s)</span>
              </div>
            </Card>

            <Card className="flex-[1_1_240px] min-w-0 flex flex-col gap-3.5">
              <span className="text-[13px] italic font-semibold text-fg-muted">Tarefas</span>
              <div className="flex items-baseline gap-2.5">
                <span className={cn('text-4xl sm:text-[44px] leading-none italic font-extrabold tracking-tight', k.overdueTasks > 0 ? 'text-tone-red-fg' : 'text-fg')}>{k.overdueTasks}</span>
                <span className={cn('text-sm italic font-semibold', k.overdueTasks > 0 ? 'text-tone-red-fg' : 'text-fg-muted')}>atrasada(s)</span>
              </div>
              <span className="text-[13px] text-fg-muted">{k.todayTasks} para hoje</span>
              <Link to="/quadro" className="mt-auto inline-flex items-center justify-center min-h-[40px] rounded-lg border border-border text-fg text-[13px] italic font-semibold hover:bg-surface-hover transition-colors">
                Abrir quadro de tarefas
              </Link>
            </Card>
          </section>

          <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Card>
              <CardTitle aside="leads · valor">Funil por etapa</CardTitle>
              <ul className="flex flex-col gap-3.5">
                {data.funnel.map((f) => (
                  <li key={f.id} className="grid grid-cols-[minmax(110px,170px)_minmax(0,1fr)_88px] items-center gap-3.5">
                    <span className="flex items-center gap-2 text-[13px] font-medium text-fg min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: f.color }} />
                      <span className="truncate">{f.name}</span>
                    </span>
                    <div className="h-[26px] rounded-md bg-surface-hover overflow-hidden">
                      <div
                        className="h-full rounded-md flex items-center justify-end pr-2 text-white text-xs italic font-bold"
                        style={{ width: `${Math.max(f.count ? 8 : 0, (f.count / maxCount) * 100)}%`, backgroundColor: f.color }}
                      >
                        {f.count > 0 && f.count}
                      </div>
                    </div>
                    <span className="text-right text-[13px] text-fg-muted whitespace-nowrap">{formatCompactCurrency(f.value)}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardTitle aside={`${newInPeriod} no período`}>Novos leads por dia</CardTitle>
              <div className="text-fg-muted h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.leadsPerDay} margin={{ left: -20, right: 4 }}>
                    <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.15} />
                    <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={24} tick={{ fill: 'currentColor', fontSize: 11 }} stroke="currentColor" strokeOpacity={0.3} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fill: 'currentColor', fontSize: 11 }} stroke="currentColor" strokeOpacity={0} />
                    <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'currentColor', fillOpacity: 0.08 }} labelFormatter={(l) => shortDate(String(l))} formatter={(value) => [value, 'Leads']} />
                    <Bar dataKey="count" fill="#B80000" radius={[3, 3, 0, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </section>

          <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Card>
              <CardTitle>Origem dos novos leads</CardTitle>
              {data.bySource.length === 0 ? (
                <p className="text-sm text-fg-muted py-8 text-center">Sem leads novos no período.</p>
              ) : (
                <ul className="flex flex-col gap-3.5">
                  {data.bySource.map((s) => (
                    <li key={s.source} className="flex flex-col gap-1.5">
                      <div className="flex justify-between text-[13px]">
                        <span className="font-medium text-fg">{s.source}</span>
                        <span className="text-fg-muted">{s.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-surface-hover overflow-hidden">
                        <div className="h-full rounded-full bg-fg" style={{ width: `${(s.count / maxSource) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card padding={false} className="overflow-hidden">
              <h2 className="text-base font-bold text-fg px-6 pt-6 pb-4">Desempenho por vendedor</h2>
              {data.bySeller.length === 0 ? (
                <p className="text-sm text-fg-muted pb-8 text-center">Sem dados no período.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-[13px]">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wider text-fg-muted border-y border-border">
                        <th className="px-6 py-2.5 font-semibold">Vendedor</th>
                        <th className="px-3 py-2.5 font-semibold">Ganhos</th>
                        <th className="px-3 py-2.5 font-semibold">Valor ganho</th>
                        <th className="px-6 py-2.5 font-semibold text-right">Em aberto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.bySeller.map((s) => (
                        <tr key={s.id}>
                          <td className="px-6 py-3">
                            <span className="flex items-center gap-2.5">
                              <span className="w-[30px] h-[30px] rounded-full bg-primary-soft text-primary-soft-fg text-[11px] italic font-bold flex items-center justify-center shrink-0">{initials(s.name)}</span>
                              <span className="font-semibold text-fg">{s.name}</span>
                            </span>
                          </td>
                          <td className="px-3 py-3 text-fg">{s.wonCount}</td>
                          <td className="px-3 py-3 text-fg whitespace-nowrap">{formatCurrency(s.wonValue)}</td>
                          <td className="px-6 py-3 text-fg-muted whitespace-nowrap text-right">{s.openCount} · {formatCompactCurrency(s.openValue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </section>
        </div>
      ) : null}
    </>
  )
}
