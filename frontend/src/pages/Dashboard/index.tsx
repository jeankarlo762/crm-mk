import { useCallback, useEffect, useState, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowUpRight } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Card, CardTitle } from '../../components/ui/Card'
import { Spinner } from '../../components/ui/Spinner'
import { Segmented } from '../../components/ui/Segmented'
import * as api from '../../api/commercial.api'
import { useAuthStore } from '../../store/auth.store'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { formatCompactCurrency, formatCurrency, initials } from '../../utils/format'
import type { DashboardData, Task } from '../../types'

const PERIODS = [
  { value: '7', label: '7 dias' },
  { value: '30', label: '30 dias' },
  { value: '90', label: '90 dias' },
]

const tooltipStyle = {
  background: 'rgb(var(--surface))',
  border: '1px solid rgb(var(--border))',
  borderRadius: 12,
  color: 'rgb(var(--fg))',
  fontSize: 12,
}

function shortDate(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

const MAX_TASKS = 6

/** Indicador do topo (identidade Pulso). Só o primeiro da tela vai em vermelho MK. */
function Kpi({ label, value, hint, primary, children }: { label: string; value: ReactNode; hint: ReactNode; primary?: boolean; children?: ReactNode }) {
  return (
    <div className={cn('flex flex-col gap-1.5 min-w-0 rounded-[20px] border p-5', primary ? 'bg-primary-500 border-primary-500 text-white' : 'bg-surface border-border text-fg')}>
      <span className="text-[13px] font-semibold">{label}</span>
      <span className="text-4xl leading-[44px] font-bold tracking-[-0.03em] truncate">{value}</span>
      <span className="text-[13px] truncate">{hint}</span>
      {children}
    </div>
  )
}

function startOfToday(): number {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Prazo da tarefa em palavras, para a lista "Para fazer hoje". */
function dueLabel(dueAt: string, today: number): { text: string; late: boolean } {
  const due = new Date(dueAt)
  if (due.getTime() < today) {
    const days = Math.max(1, Math.ceil((today - due.getTime()) / DAY_MS))
    return { text: `Atrasada ${days}d`, late: true }
  }
  const hasTime = due.getHours() !== 0 || due.getMinutes() !== 0
  return { text: hasTime ? `Hoje ${due.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Hoje', late: false }
}

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user)
  const [days, setDays] = useState('30')
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [finishing, setFinishing] = useState<string | null>(null)

  const load = useCallback(async (period: number) => {
    setLoading(true)
    try {
      setData(await api.getDashboard(period))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar o dashboard')
    } finally {
      setLoading(false)
    }
  }, [])

  // Tarefas abertas com prazo até hoje (a API já devolve por prazo, as mais antigas primeiro).
  const loadTasks = useCallback(async () => {
    try {
      const limit = startOfToday() + DAY_MS
      const open = await api.listTasks({ status: 'open' })
      setTasks(open.filter((t) => t.dueAt && new Date(t.dueAt).getTime() < limit))
    } catch {
      setTasks([]) // a lista é um atalho: se falhar, o resto do painel continua valendo
    }
  }, [])

  useEffect(() => { void load(Number(days)) }, [days, load])
  useEffect(() => { void loadTasks() }, [loadTasks])

  async function finishTask(task: Task) {
    setFinishing(task.id)
    try {
      await api.updateTask(task.id, { done: true })
      toast.success('Tarefa concluída')
      await Promise.all([loadTasks(), load(Number(days))])
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível concluir a tarefa')
    } finally {
      setFinishing(null)
    }
  }

  const k = data?.kpis
  const firstName = user?.name.split(' ')[0]
  const today = startOfToday()

  const openStages = data ? data.funnel.filter((f) => f.kind === 'OPEN') : []
  const maxCount = Math.max(1, ...openStages.map((f) => f.count))
  const newInPeriod = data ? data.leadsPerDay.reduce((sum, d) => sum + d.count, 0) : 0

  return (
    <>
      <PageHeader
        title={`Olá${firstName ? `, ${firstName}` : ''}`}
        subtitle={`Comercial nos últimos ${days} dias`}
        action={<Segmented options={PERIODS} value={days} onChange={setDays} ariaLabel="Período" />}
      />

      {loading && !data ? (
        <div className="flex justify-center py-20"><Spinner size="lg" className="text-primary-500" /></div>
      ) : data && k ? (
        <div className={cn('flex flex-col gap-4', loading ? 'opacity-60 transition-opacity' : 'transition-opacity')}>
          <section aria-label="Indicadores" className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(min(230px,100%),1fr))]">
            {/* Valor no funil: o número que mais importa, único bloco em vermelho da tela */}
            <Kpi primary label="Valor no funil" value={formatCompactCurrency(k.pipelineValue)} hint={`em ${k.openLeads} lead(s) aberto(s)`}>
              <Link to="/funil" className="mt-1.5 inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-white underline underline-offset-2 hover:no-underline">
                Ver funil <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </Kpi>
            <Kpi label="Conversão" value={k.conversionRate === null ? '—' : `${k.conversionRate.toLocaleString('pt-BR')}%`} hint={`${k.wonCount} ganho(s) · ${k.lostCount} perdido(s)`}>
              <div className="mt-2.5 h-2 rounded-full bg-surface-hover overflow-hidden" aria-hidden="true">
                <div className="h-full rounded-full bg-tone-green-fg" style={{ width: `${Math.min(100, k.conversionRate ?? 0)}%` }} />
              </div>
            </Kpi>
            <Kpi label="Novos leads" value={k.newLeads} hint={`nos últimos ${data.days} dias`} />
            <Kpi label="Ganhos" value={k.wonCount} hint={`${formatCurrency(k.wonValue)} em contratos`} />
          </section>

          <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Card className="flex flex-col gap-2">
              <CardTitle className="mb-1" aside={`${k.overdueTasks} atrasada(s) · ${k.todayTasks} para hoje`}>Para fazer hoje</CardTitle>
              {tasks === null ? (
                <div className="flex justify-center py-8"><Spinner className="text-primary-500" /></div>
              ) : tasks.length === 0 ? (
                <p className="text-sm text-fg py-6">Nada pendente para hoje. Tudo em dia.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border">
                  {tasks.slice(0, MAX_TASKS).map((t) => {
                    const due = dueLabel(t.dueAt as string, today)
                    return (
                      <li key={t.id} className="flex items-center gap-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => void finishTask(t)}
                          disabled={finishing === t.id}
                          aria-label={`Concluir: ${t.title}`}
                          title="Concluir tarefa"
                          className="w-6 h-6 rounded-full border-[1.5px] border-fg-muted shrink-0 hover:border-tone-green-fg hover:bg-tone-green-bg transition-colors disabled:opacity-50"
                        />
                        <span className="flex-1 min-w-0 flex flex-col">
                          <span className="text-sm font-semibold text-fg break-words">{t.title}</span>
                          {(t.lead || (t.assignee && t.assignee.id !== user?.id)) && (
                            <span className="text-[13px] text-fg-muted truncate">{[t.lead?.name, t.assignee && t.assignee.id !== user?.id ? t.assignee.name : null].filter(Boolean).join(' · ')}</span>
                          )}
                        </span>
                        <span className={cn('px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap', due.late ? 'bg-tone-red-bg text-tone-red-fg' : 'bg-tone-amber-bg text-tone-amber-fg')}>{due.text}</span>
                      </li>
                    )
                  })}
                </ul>
              )}
              <Link to="/quadro" className="mt-auto pt-1 inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-fg underline underline-offset-2 hover:no-underline">
                {tasks && tasks.length > MAX_TASKS ? `Ver as ${tasks.length} tarefas` : 'Abrir todas as tarefas'} <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </Card>

            <Card>
              <CardTitle aside="leads · valor">Funil por etapa</CardTitle>
              {openStages.length === 0 ? (
                <p className="text-sm text-fg py-6">Nenhuma etapa aberta no funil.</p>
              ) : (
                <ul className="flex flex-col gap-5">
                  {openStages.map((f) => (
                    <li key={f.id} className="grid grid-cols-[minmax(110px,180px)_minmax(0,1fr)_28px_88px] items-center gap-3">
                      <span className="flex items-center gap-2 text-[13px] font-medium text-fg min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: f.color }} />
                        <span className="truncate">{f.name}</span>
                      </span>
                      <div className="h-2.5 rounded-full bg-surface-hover overflow-hidden" aria-hidden="true">
                        <div className="h-full rounded-full" style={{ width: `${f.count ? Math.max(4, (f.count / maxCount) * 100) : 0}%`, backgroundColor: f.color }} />
                      </div>
                      <span className="text-right text-sm font-bold text-fg">{f.count}</span>
                      <span className="text-right text-[13px] text-fg whitespace-nowrap">{formatCompactCurrency(f.value)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>

          <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Card>
              <CardTitle aside={`${newInPeriod} no período`}>Novos leads por dia</CardTitle>
              <div className="text-fg-muted h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.leadsPerDay} margin={{ left: -20, right: 4 }}>
                    <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.15} />
                    <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={24} tick={{ fill: 'currentColor', fontSize: 11 }} stroke="currentColor" strokeOpacity={0.3} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fill: 'currentColor', fontSize: 11 }} stroke="currentColor" strokeOpacity={0} />
                    <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'currentColor', fillOpacity: 0.08 }} labelFormatter={(l) => shortDate(String(l))} formatter={(value) => [value, 'Leads']} />
                    <Bar dataKey="count" fill="rgb(var(--fg))" radius={[5, 5, 0, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card padding={false} className="overflow-hidden">
              <h2 className="text-base font-semibold text-fg px-6 pt-6 pb-4">Desempenho por vendedor</h2>
              {data.bySeller.length === 0 ? (
                <p className="text-sm text-fg pb-8 text-center">Sem dados no período.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-[13.5px]">
                    <thead>
                      <tr className="text-left text-[12px] uppercase tracking-wider text-fg border-y border-border">
                        <th className="px-6 py-3 font-semibold">Vendedor</th>
                        <th className="px-3 py-3 font-semibold">Ganhos</th>
                        <th className="px-3 py-3 font-semibold">Valor ganho</th>
                        <th className="px-6 py-3 font-semibold text-right">Em aberto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.bySeller.map((s) => (
                        <tr key={s.id}>
                          <td className="px-6 py-3">
                            <span className="flex items-center gap-2.5">
                              <span className="w-[30px] h-[30px] rounded-full bg-border text-fg text-[11px] font-bold flex items-center justify-center shrink-0">{initials(s.name)}</span>
                              <span className="font-semibold text-fg">{s.name}</span>
                            </span>
                          </td>
                          <td className="px-3 py-3 font-semibold text-fg">{s.wonCount}</td>
                          <td className="px-3 py-3 text-fg whitespace-nowrap">{formatCurrency(s.wonValue)}</td>
                          <td className="px-6 py-3 text-fg whitespace-nowrap text-right">{s.openCount} · {formatCompactCurrency(s.openValue)}</td>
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
