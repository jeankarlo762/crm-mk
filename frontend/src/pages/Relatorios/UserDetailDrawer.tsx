import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { safeHref } from '../../utils/safeUrl'
import { X, Mail, Phone, CalendarClock } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Spinner } from '../../components/ui/Spinner'
import { Tabs } from '../../components/ui/Tabs'
import * as api from '../../api/reports.api'
import type { UserDetail } from '../../api/reports.api'
import { ACTIVITY_LABELS, type ActivityType } from '../../types'
import { MEETING_STATUS_LABEL, type MeetingStatus } from '../../api/calendar.api'
import { CONTRACT_STATUS_LABEL, type ContractStatus } from '../../api/financial.api'
import { PRIORITY_LABEL, STATUS_LABEL, type TicketPriority, type TicketStatus } from '../../api/support.api'
import { ONBOARDING_LABEL, type OnboardingStage } from '../../api/onboarding.api'
import { formatCurrency, formatPhone } from '../../utils/format'
import { Col, ReportTable, fmtDate, fmtDateTime, fmtPct, nf, useReport } from './shared'
import { PROSPECT_STATUS, CAMPAIGN_STATUS } from './CampanhasReport'

const ROLE: Record<UserDetail['user']['role'], string> = { ADMIN: 'Administrador', MANAGER: 'Gerente', SELLER: 'Vendedor' }
const STAGE_KIND: Record<'OPEN' | 'WON' | 'LOST', string> = { OPEN: 'Em andamento', WON: 'Ganho', LOST: 'Perdido' }
const METRIC: Record<string, string> = { WON_VALUE: 'Valor vendido (R$)', WON_COUNT: 'Negócios fechados', LEADS_CREATED: 'Novos leads', ACTIVITIES: 'Contatos realizados' }

type TabKey = 'resumo' | 'leads' | 'customers' | 'churned' | 'activities' | 'tasks' | 'prospects' | 'campaigns' | 'meetings' | 'contracts' | 'tickets' | 'goals'
const TABS: { key: TabKey; label: string; count?: keyof UserDetail['counts'] }[] = [
  { key: 'resumo', label: 'Resumo' },
  { key: 'leads', label: 'Oportunidades', count: 'leads' },
  { key: 'customers', label: 'Clientes', count: 'customers' },
  { key: 'churned', label: 'Cancelados', count: 'churned' },
  { key: 'activities', label: 'Registros', count: 'activities' },
  { key: 'tasks', label: 'Tarefas', count: 'tasks' },
  { key: 'prospects', label: 'Prospecção', count: 'prospects' },
  { key: 'campaigns', label: 'Campanhas', count: 'campaigns' },
  { key: 'meetings', label: 'Reuniões', count: 'meetings' },
  { key: 'contracts', label: 'Contratos', count: 'contracts' },
  { key: 'tickets', label: 'Suporte', count: 'tickets' },
  { key: 'goals', label: 'Metas', count: 'goals' },
]

const CONTRACT_VARIANT: Record<ContractStatus, 'gray' | 'yellow' | 'green' | 'red'> = { DRAFT: 'gray', SENT: 'yellow', SIGNED: 'green', CANCELLED: 'red' }

const dash = (v: ReactNode) => (v === null || v === undefined || v === '' ? '—' : v)

function Truncated({ shown, total }: { shown: number; total: number }) {
  return total > shown ? <p className="text-xs text-fg-muted mb-2">Mostrando {nf.format(shown)} de {nf.format(total)}.</p> : null
}

/** Painel lateral com tudo que está ligado ao usuário: oportunidades, clientes, registros, tarefas, prospects, campanhas, reuniões, contratos, suporte e metas. */
export function UserDetailDrawer({ userId, from, to, onClose }: { userId: string; from?: string; to?: string; onClose: () => void }) {
  const { data, loading } = useReport(() => api.userDetail(userId, { from, to }), [userId, from, to])
  const [tab, setTab] = useState<TabKey>('resumo')

  useEffect(() => { setTab('resumo') }, [userId])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const period = from || to ? `${from ? fmtDate(from + 'T12:00:00-03:00') : 'início'} a ${to ? fmtDate(to + 'T12:00:00-03:00') : 'hoje'}` : 'todo o período'

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Detalhes do usuário">
      <div className="absolute inset-0 bg-overlay/40" onClick={onClose} />
      <aside className="relative w-full max-w-3xl h-full bg-surface border-l border-border shadow-2xl flex flex-col">
        <header className="flex items-start gap-3 px-5 pt-5 pb-4">
          {data && <span className="mt-2 w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: data.user.color }} />}
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold text-fg truncate">{data?.user.name ?? 'Carregando...'}</h2>
            {data && (
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                <Badge label={ROLE[data.user.role]} variant="sky" />
                <Badge label={data.user.active ? 'Ativo' : 'Inativo'} variant={data.user.active ? 'green' : 'gray'} />
                <span className="text-xs text-fg-muted">Período dos registros e reuniões: {period}</span>
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="w-10 h-10 flex items-center justify-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg shrink-0"><X size={18} /></button>
        </header>

        <Tabs
          ariaLabel="Seções do usuário"
          className="px-3"
          items={TABS.map((t) => ({ value: t.key, label: t.label, count: t.count && data ? nf.format(data.counts[t.count]) : undefined }))}
          value={tab}
          onChange={setTab}
        />

        <div className="flex-1 overflow-y-auto p-5">
          {!data ? (
            loading ? <div className="flex justify-center py-16"><Spinner size="lg" className="text-primary-500" /></div> : null
          ) : (
            <TabBody tab={tab} data={data} onTab={setTab} />
          )}
        </div>
      </aside>
    </div>
  )
}

function TabBody({ tab, data, onTab }: { tab: TabKey; data: UserDetail; onTab: (t: TabKey) => void }) {
  const { counts } = data

  const leadsSplit = useMemo(() => {
    const open = data.leads.filter((l) => l.stage.kind === 'OPEN')
    return { open, won: data.leads.filter((l) => l.stage.kind === 'WON' && !l.customerChurned), lost: data.leads.filter((l) => l.stage.kind === 'LOST'), churned: data.leads.filter((l) => l.stage.kind === 'WON' && l.customerChurned) }
  }, [data.leads])

  if (tab === 'resumo') {
    const u = data.user
    const tiles = TABS.filter((t) => t.count)
    return (
      <>
        <section className="rounded-xl border border-border p-4 mb-5">
          <h3 className="text-base font-bold text-fg mb-3">Dados do usuário</h3>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
            <div className="flex items-center gap-2 min-w-0"><Mail size={14} className="text-fg-muted shrink-0" /><span className="truncate">{u.email}</span></div>
            <div className="flex items-center gap-2"><Phone size={14} className="text-fg-muted shrink-0" />{u.phone ? formatPhone(u.phone) : 'Sem telefone'}</div>
            <div className="flex items-center gap-2"><CalendarClock size={14} className="text-fg-muted shrink-0" />Cadastrado em {fmtDate(u.createdAt)}</div>
            <div className="flex items-center gap-2"><CalendarClock size={14} className="text-fg-muted shrink-0" />Atualizado em {fmtDateTime(u.updatedAt)}</div>
          </dl>
        </section>

        <section className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-border border border-border rounded-xl overflow-hidden mb-5">
          {tiles.map((t) => (
            <button key={t.key} type="button" onClick={() => onTab(t.key)} className="flex flex-col gap-1 bg-surface px-4 py-3.5 text-left hover:bg-surface-hover transition-colors">
              <span className="text-[12.5px] text-fg-muted">{t.label}</span>
              <span className="text-xl italic font-extrabold text-fg tabular-nums">{nf.format(counts[t.count as keyof typeof counts])}</span>
            </button>
          ))}
        </section>

        <section className="rounded-xl border border-border p-4">
          <h3 className="text-base font-bold text-fg mb-3">Oportunidades</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div><p className="text-xs text-fg-muted">Em andamento</p><p className="font-bold tabular-nums">{leadsSplit.open.length} · {formatCurrency(leadsSplit.open.reduce((s, l) => s + l.value, 0))}</p></div>
            <div><p className="text-xs text-fg-muted">Ganhas</p><p className="font-bold tabular-nums text-tone-green-fg">{leadsSplit.won.length} · {formatCurrency(leadsSplit.won.reduce((s, l) => s + l.value, 0))}</p></div>
            <div><p className="text-xs text-fg-muted">Perdidas</p><p className="font-bold tabular-nums text-tone-red-fg">{leadsSplit.lost.length}</p></div>
            <div className="sm:col-span-3 text-xs text-fg-muted">Ganhas de clientes que cancelaram ou foram arquivados ({leadsSplit.churned.length}) não entram em "Ganhas": ficam na aba Cancelados.</div>
          </div>
        </section>
      </>
    )
  }

  if (tab === 'leads') {
    const cols: Col<UserDetail['leads'][number]>[] = [
      { key: 'name', header: 'Oportunidade', cell: (l) => <div><p className="font-semibold">{l.name}{l.archived ? ' (arquivado)' : ''}{l.customerChurned ? <span className="ml-2 align-middle"><Badge label="Cliente cancelado" variant="red" /></span> : null}</p>{l.contactName && <p className="text-xs text-fg-muted">{l.contactName}</p>}</div> },
      { key: 'stage', header: 'Etapa', cell: (l) => <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: l.stage.color }} />{l.stage.name} <span className="text-xs text-fg-muted">({STAGE_KIND[l.stage.kind]})</span></span> },
      { key: 'value', header: 'Valor', align: 'right', cell: (l) => formatCurrency(l.value) },
      { key: 'contact', header: 'Contato', cell: (l) => [l.phone ? formatPhone(l.phone) : null, l.email].filter(Boolean).join(' · ') || '—' },
      { key: 'place', header: 'Local', cell: (l) => [l.city, l.state].filter(Boolean).join(' / ') || '—' },
      { key: 'source', header: 'Origem', cell: (l) => dash(l.source) },
      { key: 'segment', header: 'Segmento', cell: (l) => dash(l.segment) },
      { key: 'close', header: 'Previsão', cell: (l) => fmtDate(l.expectedCloseAt) },
      { key: 'created', header: 'Criado em', cell: (l) => fmtDate(l.createdAt) },
      { key: 'moved', header: 'Na etapa desde', cell: (l) => fmtDate(l.stageChangedAt) },
      { key: 'lost', header: 'Motivo da perda', cell: (l) => dash(l.lostReason) },
      { key: 'notes', header: 'Observações', cell: (l) => <span className="whitespace-normal block max-w-[260px]">{dash(l.notes)}</span> },
    ]
    return <><Truncated shown={data.leads.length} total={counts.leads} /><ReportTable cols={cols} rows={data.leads} rowKey={(l) => l.id} empty="Nenhuma oportunidade" /></>
  }

  if (tab === 'customers') {
    const cols: Col<UserDetail['customers'][number]>[] = [
      { key: 'name', header: 'Cliente', cell: (c) => <div><p className="font-semibold">{c.name}</p>{c.contactName && <p className="text-xs text-fg-muted">{c.contactName}</p>}</div> },
      { key: 'status', header: 'Situação', cell: (c) => (c.archivedAt ? <Badge label="Arquivado" variant="gray" /> : c.active ? <Badge label="Ativo" variant="green" /> : <Badge label="Cancelado" variant="red" />) },
      { key: 'mrr', header: 'Mensalidade', align: 'right', cell: (c) => formatCurrency(c.mrrValue) },
      { key: 'setup', header: 'Implantação', align: 'right', cell: (c) => formatCurrency(c.setupFee) },
      { key: 'contracts', header: 'Contratos assinados', align: 'right', cell: (c) => nf.format(c.signedContracts) },
      { key: 'onb', header: 'Onboarding', cell: (c) => ONBOARDING_LABEL[c.onboardingStage as OnboardingStage] ?? c.onboardingStage },
      { key: 'contact', header: 'Contato', cell: (c) => [c.phone ? formatPhone(c.phone) : null, c.email].filter(Boolean).join(' · ') || '—' },
      { key: 'since', header: 'Cliente desde', cell: (c) => fmtDate(c.createdAt) },
      { key: 'churn', header: 'Cancelado em', cell: (c) => fmtDate(c.churnedAt) },
    ]
    return <><p className="text-xs text-fg-muted mb-2">Só clientes ativos. Cancelados, inativos e arquivados estão na aba Cancelados.</p><Truncated shown={data.customers.length} total={counts.customers} /><ReportTable cols={cols} rows={data.customers} rowKey={(c) => c.id} empty="Nenhum cliente ativo" /></>
  }

  if (tab === 'churned') {
    const cols: Col<UserDetail['churnedCustomers'][number]>[] = [
      { key: 'name', header: 'Cliente', cell: (c) => <div><p className="font-semibold">{c.name}</p>{c.contactName && <p className="text-xs text-fg-muted">{c.contactName}</p>}</div> },
      { key: 'how', header: 'Como saiu', cell: (c) => (c.archivedAt ? <Badge label="Arquivado" variant="gray" /> : <Badge label="Cancelado" variant="red" />) },
      { key: 'at', header: 'Saiu em', cell: (c) => fmtDate(c.churnedAt ?? c.archivedAt) },
      { key: 'mrr', header: 'Mensalidade perdida', align: 'right', cell: (c) => formatCurrency(c.mrrValue) },
      { key: 'setup', header: 'Implantação', align: 'right', cell: (c) => formatCurrency(c.setupFee) },
      { key: 'reason', header: 'Motivo', cell: (c) => dash(c.archiveReason) },
      { key: 'contact', header: 'Contato', cell: (c) => [c.phone ? formatPhone(c.phone) : null, c.email].filter(Boolean).join(' · ') || '—' },
      { key: 'since', header: 'Cliente desde', cell: (c) => fmtDate(c.createdAt) },
    ]
    return <><p className="text-xs text-fg-muted mb-2">Churn: clientes que cancelaram, foram inativados ou arquivados. Não entram nos demais números do relatório.</p><Truncated shown={data.churnedCustomers.length} total={counts.churned} /><ReportTable cols={cols} rows={data.churnedCustomers} rowKey={(c) => c.id} empty="Nenhum cliente cancelado" /></>
  }

  if (tab === 'activities') {
    const cols: Col<UserDetail['activities'][number]>[] = [
      { key: 'date', header: 'Quando', cell: (a) => fmtDateTime(a.createdAt) },
      { key: 'type', header: 'Tipo', cell: (a) => ACTIVITY_LABELS[a.type as ActivityType] ?? a.type },
      { key: 'lead', header: 'Lead', cell: (a) => a.lead?.name ?? '—' },
      { key: 'content', header: 'Registro', cell: (a) => <span className="whitespace-pre-wrap block min-w-[260px] max-w-[420px]">{a.content}</span> },
    ]
    return <><Truncated shown={data.activities.length} total={counts.activities} /><ReportTable cols={cols} rows={data.activities} rowKey={(a) => a.id} empty="Nenhum registro no período" /></>
  }

  if (tab === 'tasks') {
    const cols: Col<UserDetail['tasks'][number]>[] = [
      { key: 'title', header: 'Tarefa', cell: (t) => <div><p className={`font-semibold ${t.done ? 'line-through text-fg-muted' : ''}`}>{t.title}</p>{t.description && <p className="text-xs text-fg-muted whitespace-normal max-w-[320px]">{t.description}</p>}</div> },
      { key: 'list', header: 'Lista', cell: (t) => dash(t.list?.name) },
      { key: 'due', header: 'Prazo', cell: (t) => <span className={!t.done && t.dueAt && new Date(t.dueAt) < new Date() ? 'text-tone-red-fg font-semibold' : ''}>{fmtDate(t.dueAt)}</span> },
      { key: 'done', header: 'Concluída em', cell: (t) => fmtDate(t.doneAt) },
      { key: 'lead', header: 'Lead', cell: (t) => t.lead?.name ?? '—' },
      { key: 'created', header: 'Criada em', cell: (t) => fmtDate(t.createdAt) },
    ]
    return <><Truncated shown={data.tasks.length} total={counts.tasks} /><ReportTable cols={cols} rows={data.tasks} rowKey={(t) => t.id} empty="Nenhuma tarefa" /></>
  }

  if (tab === 'prospects') {
    const cols: Col<UserDetail['prospects'][number]>[] = [
      { key: 'name', header: 'Prospect', cell: (p) => <span className="font-semibold">{p.arenaName}</span> },
      { key: 'status', header: 'Status', cell: (p) => PROSPECT_STATUS[p.status] ?? p.status },
      { key: 'place', header: 'Local', cell: (p) => [p.city, p.state].filter(Boolean).join(' / ') || '—' },
      { key: 'phone', header: 'WhatsApp', cell: (p) => dash(p.whatsapp) },
      { key: 'area', header: 'Área', cell: (p) => dash(p.area) },
      { key: 'lead', header: 'No funil', cell: (p) => (p.convertedLeadId ? 'Sim' : 'Não') },
      { key: 'updated', header: 'Atualizado em', cell: (p) => fmtDate(p.updatedAt) },
    ]
    return <><Truncated shown={data.prospects.length} total={counts.prospects} /><ReportTable cols={cols} rows={data.prospects} rowKey={(p) => p.id} empty="Nenhum prospect sob responsabilidade dele" /></>
  }

  if (tab === 'campaigns') {
    const cols: Col<UserDetail['campaigns'][number]>[] = [
      { key: 'name', header: 'Campanha', cell: (c) => <span className="font-semibold">{c.name}</span> },
      { key: 'status', header: 'Situação', cell: (c) => <Badge label={CAMPAIGN_STATUS[c.status]?.label ?? c.status} variant={CAMPAIGN_STATUS[c.status]?.variant ?? 'gray'} /> },
      { key: 'area', header: 'Área', cell: (c) => dash(c.area) },
      { key: 'rec', header: 'Destinatários', align: 'right', cell: (c) => nf.format(c.recipients) },
      { key: 'sent', header: 'Enviadas', align: 'right', cell: (c) => nf.format(c.sent) },
      { key: 'replied', header: 'Chamaram', align: 'right', cell: (c) => `${nf.format(c.replied)} (${fmtPct(c.sent ? (c.replied / c.sent) * 100 : 0)})` },
      { key: 'created', header: 'Criada em', cell: (c) => fmtDate(c.createdAt) },
    ]
    return <><Truncated shown={data.campaigns.length} total={counts.campaigns} /><ReportTable cols={cols} rows={data.campaigns} rowKey={(c) => c.id} empty="Nenhuma campanha" /></>
  }

  if (tab === 'meetings') {
    const cols: Col<UserDetail['meetings'][number]>[] = [
      { key: 'when', header: 'Quando', cell: (m) => fmtDateTime(m.startsAt) },
      { key: 'title', header: 'Reunião', cell: (m) => <span className="font-semibold">{m.title}</span> },
      { key: 'client', header: 'Cliente', cell: (m) => <div>{m.clientName}{m.clientPhone && <p className="text-xs text-fg-muted">{formatPhone(m.clientPhone)}</p>}</div> },
      { key: 'status', header: 'Situação', cell: (m) => MEETING_STATUS_LABEL[m.status as MeetingStatus] ?? m.status },
      { key: 'lead', header: 'Lead', cell: (m) => m.lead?.name ?? '—' },
      { key: 'link', header: 'Meet', cell: (m) => (m.meetLink ? <a href={safeHref(m.meetLink)} target="_blank" rel="noreferrer" className="italic font-semibold text-primary-soft-fg hover:underline">Abrir</a> : '—') },
    ]
    return <><Truncated shown={data.meetings.length} total={counts.meetings} /><ReportTable cols={cols} rows={data.meetings} rowKey={(m) => m.id} empty="Nenhuma reunião no período" /></>
  }

  if (tab === 'contracts') {
    const cols: Col<UserDetail['contracts'][number]>[] = [
      { key: 'client', header: 'Cliente', cell: (c) => <div><p className="font-semibold">{c.clientName}</p><p className="text-xs text-fg-muted">{c.title}</p></div> },
      { key: 'status', header: 'Situação', cell: (c) => <Badge label={CONTRACT_STATUS_LABEL[c.status as ContractStatus] ?? c.status} variant={CONTRACT_VARIANT[c.status as ContractStatus] ?? 'gray'} /> },
      { key: 'monthly', header: 'Mensalidade', align: 'right', cell: (c) => formatCurrency(c.monthlyValue) },
      { key: 'setup', header: 'Implantação', align: 'right', cell: (c) => formatCurrency(c.setupFee) },
      { key: 'created', header: 'Criado em', cell: (c) => fmtDate(c.createdAt) },
    ]
    return <><Truncated shown={data.contracts.length} total={counts.contracts} /><ReportTable cols={cols} rows={data.contracts} rowKey={(c) => c.id} empty="Nenhum contrato criado por ele" /></>
  }

  if (tab === 'tickets') {
    const cols: Col<UserDetail['tickets'][number]>[] = [
      { key: 'title', header: 'Ticket', cell: (t) => <div><p className="font-semibold">{t.title}</p>{t.customerName && <p className="text-xs text-fg-muted">{t.customerName}</p>}</div> },
      { key: 'status', header: 'Status', cell: (t) => STATUS_LABEL[t.status as TicketStatus] ?? t.status },
      { key: 'prio', header: 'Prioridade', cell: (t) => PRIORITY_LABEL[t.priority as TicketPriority] ?? t.priority },
      { key: 'created', header: 'Aberto em', cell: (t) => fmtDate(t.createdAt) },
      { key: 'resolved', header: 'Resolvido em', cell: (t) => fmtDate(t.resolvedAt) },
    ]
    return <><Truncated shown={data.tickets.length} total={counts.tickets} /><ReportTable cols={cols} rows={data.tickets} rowKey={(t) => t.id} empty="Nenhum ticket atribuído" /></>
  }

  const cols: Col<UserDetail['goals'][number]>[] = [
    { key: 'title', header: 'Meta', cell: (g) => <span className="font-semibold">{g.title || METRIC[g.metric] || g.metric}</span> },
    { key: 'metric', header: 'O que mede', cell: (g) => METRIC[g.metric] ?? g.metric },
    { key: 'target', header: 'Alvo', align: 'right', cell: (g) => (g.metric === 'WON_VALUE' ? formatCurrency(g.target) : nf.format(g.target)) },
    { key: 'period', header: 'Período', cell: (g) => `${fmtDate(g.periodStart)} a ${fmtDate(g.periodEnd)}` },
  ]
  return <><Truncated shown={data.goals.length} total={counts.goals} /><ReportTable cols={cols} rows={data.goals} rowKey={(g) => g.id} empty="Nenhuma meta individual" /></>
}
