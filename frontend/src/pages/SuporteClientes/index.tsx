import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { safeHref } from '../../utils/safeUrl'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { AlertTriangle, Calendar, Check, Clock, Copy, ExternalLink, Eye, FileText, KeyRound, Minus, RefreshCw, Send, Users, Video } from 'lucide-react'
import type { ReactNode } from 'react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { SearchInput } from '../../components/ui/SearchInput'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import { useAuthStore } from '../../store/auth.store'
import { useCustomerOverview } from '../../store/customerOverview.store'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { formatCurrency, formatDateTime, formatPhone, toDateTimeInput } from '../../utils/format'
import {
  CONTRACT_STATE_LABEL, ONBOARDING_LABEL, ONBOARDING_STAGES, briefingLink, checkProvisionConnection, getBoard, getCredentials, moveStage, provision,
  scheduleDelivery, sendBriefing,
  type BriefingStatus, type BriefingType, type Credential, type OnboardingCard, type OnboardingStage,
} from '../../api/onboarding.api'

const REFRESH_MS = 60_000

type CheckState = 'ok' | 'wait' | 'no' | 'error'
const CONTRACT_CHECK = { NONE: 'no', DRAFT: 'wait', SENT: 'wait', SIGNED: 'ok', CANCELLED: 'error' } as const

const CHECK_TONE: Record<CheckState, { text: string; dot: string }> = {
  ok: { text: 'text-tone-green-fg', dot: 'bg-tone-green-bg' },
  wait: { text: 'text-tone-amber-fg', dot: 'bg-tone-amber-bg' },
  no: { text: 'text-fg-muted', dot: 'bg-tone-gray-bg' },
  error: { text: 'text-tone-red-fg', dot: 'bg-tone-red-bg' },
}
const CHECK_ICON: Record<CheckState, ReactNode> = {
  ok: <Check size={11} strokeWidth={3} />,
  wait: <Clock size={11} strokeWidth={2.5} />,
  no: <Minus size={11} strokeWidth={3} />,
  error: <AlertTriangle size={11} strokeWidth={2.5} />,
}

/** Linha do checklist do card: bolinha com ícone + rótulo, na cor do estado. */
function CheckItem({ state, children, icon }: { state: CheckState; children: ReactNode; icon?: ReactNode }) {
  const tone = CHECK_TONE[state]
  return (
    <li className={cn('flex items-center gap-2 text-[12.5px] font-medium', tone.text)}>
      <span className={cn('w-[18px] h-[18px] rounded-full flex items-center justify-center shrink-0', tone.dot)} aria-hidden="true">{icon ?? CHECK_ICON[state]}</span>
      <span className="min-w-0 break-words">{children}</span>
    </li>
  )
}

const DAY_MS = 86_400_000

async function copyText(text: string, okMsg: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(okMsg)
  } catch {
    toast.error('Não foi possível copiar. Copie manualmente: ' + text)
  }
}

function BriefingCheck({ b }: { b: BriefingStatus | null }) {
  if (!b) return <CheckItem state="no">Briefing não enviado</CheckItem>
  if (b.status === 'SUBMITTED') return <CheckItem state="ok">Briefing respondido</CheckItem>
  return <CheckItem state="wait">Briefing enviado (aguardando)</CheckItem>
}

// ── Card ────────────────────────────────────────────────────────────────────

interface CardProps {
  card: OnboardingCard
  canManage: boolean
  busy: boolean
  onDragStart: (id: string) => void
  onDragEnd: () => void
  onMove: (card: OnboardingCard, stage: OnboardingStage) => void
  onSendBriefing: (card: OnboardingCard, type: BriefingType, resend?: boolean) => void
  onProvision: (card: OnboardingCard) => void
  onShowLogins: (card: OnboardingCard) => void
  onSchedule: (card: OnboardingCard) => void
  onFinish: (card: OnboardingCard) => void
  onOpen: (card: OnboardingCard) => void
}

/** Clique em botão, link ou campo do card faz a ação dele; no resto do card abre a visão geral do cliente. */
const isControl = (el: EventTarget) => el instanceof Element && !!el.closest('button, a, select, input, textarea, label')

function KanbanCard({ card, canManage, busy, ...a }: CardProps) {
  const briefing = card.stage === 'CADASTRO' ? card.cadastroBriefing : card.configBriefing
  const briefingType: BriefingType = card.stage === 'CADASTRO' ? 'CADASTRO' : 'CONFIGURACAO'
  const pending = briefing?.status === 'PENDING' ? briefing : null
  const days = Math.max(0, Math.floor((Date.now() - new Date(card.stageChangedAt).getTime()) / DAY_MS))
  const stale = card.stage !== 'ATIVO' && days > 5

  const secondary: ReactNode[] = []
  if (card.stage === 'CADASTRO' || card.stage === 'BRIEFING_CONFIG') {
    if (pending) {
      secondary.push(
        <Button key="copy" size="sm" variant="secondary" onClick={() => copyText(briefingLink(pending.token), 'Link copiado')}>
          <Copy size={14} /> Copiar link
        </Button>,
      )
    } else if (!briefing) {
      secondary.push(
        <Button key="send" size="sm" variant="secondary" onClick={() => a.onSendBriefing(card, briefingType)}>
          <Send size={14} /> Enviar briefing
        </Button>,
      )
    }
    if (briefing) {
      secondary.push(
        <Button key="resend" size="sm" variant="secondary" onClick={() => a.onSendBriefing(card, briefingType, true)} loading={busy}>
          <RefreshCw size={14} /> Reenviar briefing
        </Button>,
      )
    }
  }
  if (card.stage === 'CONFIGURACAO' && card.provisionError) {
    secondary.push(
      <Button key="resend-cfg" size="sm" variant="secondary" onClick={() => a.onSendBriefing(card, 'CONFIGURACAO', true)} loading={busy}>
        <Send size={14} /> Reenviar briefing
      </Button>,
    )
  }
  if (card.stage === 'CONTRATO') {
    secondary.push(
      <Link key="contracts" to="/contratos" className="inline-flex items-center gap-1.5 min-h-[36px] text-xs italic font-semibold text-primary-500 dark:text-primary-soft-fg hover:underline">
        <FileText size={14} /> Abrir contratos <ExternalLink size={12} />
      </Link>,
    )
  }
  // Sem arena e sem chamada em andamento (falhou, foi interrompida ou a automação não chegou a rodar): a gestão inicia à mão.
  if (card.stage === 'CONFIGURACAO' && !card.provisionedAt && !card.provisioning && canManage) {
    secondary.push(
      <Button key="retry" size="sm" variant="secondary" onClick={() => a.onProvision(card)} loading={busy}>
        <RefreshCw size={14} /> {card.provisionError || card.provisionStale ? 'Tentar novamente' : 'Criar arena'}
      </Button>,
    )
  }
  if (card.stage === 'CONFIG_CONCLUIDA' && canManage) {
    secondary.push(
      <Button key="logins" size="sm" variant="secondary" onClick={() => a.onShowLogins(card)}>
        <KeyRound size={14} /> Ver logins
      </Button>,
    )
  }
  if (card.stage === 'ENTREGA') {
    secondary.push(
      <Button key="schedule" size="sm" variant="secondary" onClick={() => a.onSchedule(card)}>
        <Calendar size={14} /> Agendar entrega
      </Button>,
    )
  }

  return (
    <div
      draggable={canManage}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', card.id)
        a.onDragStart(card.id)
      }}
      onDragEnd={a.onDragEnd}
      onClick={(e) => { if (!isControl(e.target)) a.onOpen(card) }}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) a.onOpen(card) }}
      tabIndex={0}
      title="Clique para abrir a visão geral do cliente"
      className={cn(
        'bg-surface border border-border rounded-[10px] p-3.5 shadow-card dark:shadow-none flex flex-col gap-2.5 cursor-grab active:cursor-grabbing hover:border-fg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 transition-colors',
        busy && 'opacity-60',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex flex-col gap-0.5">
          <p className="font-semibold text-fg text-sm leading-snug break-words">{card.name}</p>
          {(card.contactName || card.phone) && (
            <p className="text-xs text-fg-muted">
              {[card.contactName, card.phone ? formatPhone(card.phone) : null].filter(Boolean).join(' · ')}
            </p>
          )}
          <p className="text-xs font-semibold text-fg">{formatCurrency(card.mrrValue)}<span className="font-normal text-fg-muted">/mês</span></p>
        </div>
        {card.owner ? (
          <Avatar name={card.owner.name} size="sm" />
        ) : (
          <span title="Sem responsável" aria-label="Sem responsável" className="w-7 h-7 rounded-full border border-dashed border-border shrink-0" />
        )}
      </div>

      {/* Checklist por etapa (contrato / briefing / provisionamento / entrega) */}
      <ul className="flex flex-col gap-1.5">
        {card.stage !== 'ENTREGA' && card.stage !== 'ATIVO' && (
          <CheckItem state={CONTRACT_CHECK[card.contractState]}>{CONTRACT_STATE_LABEL[card.contractState]}</CheckItem>
        )}
        {(card.stage === 'CADASTRO' || card.stage === 'BRIEFING_CONFIG') && <BriefingCheck b={briefing} />}
        {card.stage === 'CONFIGURACAO' && !card.provisionError && !card.provisionedAt && !card.provisionStale && (
          card.provisioning ? (
            <CheckItem state="wait" icon={<Spinner size="sm" className="!w-3 !h-3" />}>Provisionando...</CheckItem>
          ) : (
            <CheckItem state="wait">Arena ainda não criada</CheckItem>
          )
        )}
        {(card.stage === 'CONFIGURACAO' || card.stage === 'CONFIG_CONCLUIDA') && card.provisionedAt && !card.provisionError && (
          <CheckItem state="ok">Provisionado</CheckItem>
        )}
        {card.stage === 'CONFIGURACAO' && card.provisionError && <CheckItem state="error">Falha no provisionamento</CheckItem>}
        {card.stage === 'CONFIGURACAO' && card.provisionStale && <CheckItem state="error">Provisionamento interrompido</CheckItem>}
        {card.stage === 'ENTREGA' && (
          card.scheduledDeliveryAt ? (
            <CheckItem state="ok" icon={<Calendar size={11} strokeWidth={2.5} />}>Entrega em {formatDateTime(card.scheduledDeliveryAt)}</CheckItem>
          ) : (
            <CheckItem state="wait">Entrega não agendada</CheckItem>
          )
        )}
        {card.stage === 'ATIVO' && (
          <CheckItem state={card.deliveredAt ? 'ok' : 'no'}>{card.deliveredAt ? `Entregue em ${formatDateTime(card.deliveredAt)}` : 'Entrega não registrada'}</CheckItem>
        )}
      </ul>

      {card.stage === 'CONFIGURACAO' && card.provisionError && (
        <p className="text-xs text-tone-red-fg bg-tone-red-bg rounded-lg px-2.5 py-1.5 break-words">{card.provisionError}</p>
      )}
      {card.stage === 'CONFIGURACAO' && card.provisionStale && (
        <p className="text-xs text-tone-red-fg bg-tone-red-bg rounded-lg px-2.5 py-1.5">A criação da arena não terminou (o servidor pode ter reiniciado). Use "Tentar novamente".</p>
      )}

      {card.stage === 'ENTREGA' && card.deliveryMeetLink && (
        <a href={safeHref(card.deliveryMeetLink)} target="_blank" rel="noreferrer" className="self-start inline-flex items-center gap-1.5 text-xs font-semibold text-primary-500 dark:text-primary-soft-fg hover:underline">
          <Video size={13} /> Link da reunião
        </a>
      )}

      {/* Ações secundárias */}
      {(secondary.length > 0) && <div className="flex flex-wrap gap-1.5">{secondary}</div>}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border text-xs">
        <span
          title={formatDateTime(card.stageChangedAt)}
          className={cn('inline-flex items-center px-2 py-0.5 rounded-full font-semibold', stale ? 'bg-tone-red-bg text-tone-red-fg' : 'bg-tone-gray-bg text-tone-gray-fg')}
        >
          {stale ? `parado há ${days}d` : `${days}d na etapa`}
        </span>
        {card.stage === 'CONFIG_CONCLUIDA' && canManage && <Button size="sm" onClick={() => a.onMove(card, 'ENTREGA')}>Validar e ir para entrega</Button>}
        {card.stage === 'ENTREGA' && <Button size="sm" onClick={() => a.onFinish(card)}>Concluir entrega</Button>}
      </div>

      {canManage && <Select
        aria-label="Mover para"
        value=""
        onChange={(e) => e.target.value && a.onMove(card, e.target.value as OnboardingStage)}
        placeholder="Mover para..."
        options={ONBOARDING_STAGES.filter((s) => s !== card.stage).map((s) => ({ value: s, label: ONBOARDING_LABEL[s] }))}
        className="!min-h-[36px] !py-1 text-xs"
      />}
    </div>
  )
}

// ── Página ──────────────────────────────────────────────────────────────────

export default function SuporteClientesPage() {
  const canManage = useAuthStore((s) => s.hasRole('ADMIN', 'MANAGER'))
  const openOverview = useCustomerOverview((s) => s.open)
  const overviewVersion = useCustomerOverview((s) => s.version)
  const [cards, setCards] = useState<OnboardingCard[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [ownerFilter, setOwnerFilter] = useState('')
  const [dragId, setDragId] = useState<string | null>(null)
  const [overStage, setOverStage] = useState<OnboardingStage | null>(null)
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set())
  const movingRef = useRef(0) // evita que o polling sobrescreva um movimento otimista em andamento

  const [loginsFor, setLoginsFor] = useState<OnboardingCard | null>(null)
  const [logins, setLogins] = useState<Credential[] | null>(null)
  const [scheduleFor, setScheduleFor] = useState<OnboardingCard | null>(null)
  const [when, setWhen] = useState('')
  const [meet, setMeet] = useState('')
  const [scheduling, setScheduling] = useState(false)
  const [finishFor, setFinishFor] = useState<OnboardingCard | null>(null)
  const [finishing, setFinishing] = useState(false)

  const load = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true)
    try {
      const data = await getBoard()
      if (movingRef.current === 0) setCards(data)
    } catch (err) {
      if (!silent) toast.error(errMsg(err) ?? 'Não foi possível carregar o board')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(() => load(true), REFRESH_MS)
    return () => clearInterval(t)
  }, [load])

  // Briefing editado/enviado pela visão geral: atualiza o board.
  useEffect(() => {
    if (overviewVersion > 0) void load(true)
  }, [overviewVersion, load])

  const setBusy = (id: string, on: boolean) =>
    setBusyIds((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const owners = useMemo(() => {
    const m = new Map<string, string>()
    cards.forEach((c) => c.owner && m.set(c.owner.id, c.owner.name))
    return [...m.entries()].sort((x, y) => x[1].localeCompare(y[1]))
  }, [cards])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return cards.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q)) return false
      if (ownerFilter === '__none') return !c.owner
      if (ownerFilter && c.owner?.id !== ownerFilter) return false
      return true
    })
  }, [cards, search, ownerFilter])

  const countBy = useMemo(() => {
    const m = Object.fromEntries(ONBOARDING_STAGES.map((st) => [st, 0])) as Record<OnboardingStage, number>
    filtered.forEach((c: OnboardingCard) => { m[c.stage] = (m[c.stage] ?? 0) + 1 })
    return m
  }, [filtered])
  const inProgress = cards.filter((c) => c.stage !== 'ATIVO').length

  async function move(card: OnboardingCard, stage: OnboardingStage) {
    if (card.stage === stage) return
    const previous = card
    movingRef.current++
    setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, stage, stageChangedAt: new Date().toISOString() } : c)))
    setBusy(card.id, true)
    try {
      await moveStage(card.id, stage)
      movingRef.current--
      await load(true)
    } catch (err) {
      movingRef.current--
      setCards((prev) => prev.map((c) => (c.id === card.id ? previous : c)))
      toast.error(errMsg(err) ?? 'Não foi possível mover o cliente')
    } finally {
      setBusy(card.id, false)
    }
  }

  async function onSendBriefing(card: OnboardingCard, type: BriefingType, resend = false) {
    setBusy(card.id, true)
    try {
      const b = await sendBriefing(card.id, type, resend)
      await copyText(briefingLink(b.token), resend ? 'Novo link copiado (respostas anteriores já preenchidas)' : 'Briefing criado e link copiado')
      await load(true)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível enviar o briefing')
    } finally {
      setBusy(card.id, false)
    }
  }

  const [testing, setTesting] = useState(false)
  async function testConnection() {
    setTesting(true)
    try {
      const r = await checkProvisionConnection()
      if (r.ok) toast.success(r.message)
      else toast.error(r.message, { duration: 9000 })
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível testar a conexão')
    } finally {
      setTesting(false)
    }
  }

  async function onProvision(card: OnboardingCard) {
    setBusy(card.id, true)
    try {
      // A rota espera o ArenaHub terminar: ao voltar sem erro, a arena já existe.
      await provision(card.id)
      toast.success('Arena criada no ArenaHub')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Falha ao provisionar')
    } finally {
      await load(true)
      setBusy(card.id, false)
    }
  }

  async function openLogins(card: OnboardingCard) {
    setLoginsFor(card)
    setLogins(null)
    try {
      setLogins(await getCredentials(card.id))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível carregar os logins')
      setLoginsFor(null)
    }
  }

  function openSchedule(card: OnboardingCard) {
    setScheduleFor(card)
    setWhen(card.scheduledDeliveryAt ? toDateTimeInput(new Date(card.scheduledDeliveryAt)) : '')
    setMeet(card.deliveryMeetLink ?? '')
  }

  async function saveSchedule() {
    if (!scheduleFor || !when) return
    setScheduling(true)
    try {
      await scheduleDelivery(scheduleFor.id, new Date(when).toISOString(), meet.trim() || null)
      toast.success('Entrega agendada')
      setScheduleFor(null)
      await load(true)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível agendar')
    } finally {
      setScheduling(false)
    }
  }

  async function finishDelivery() {
    if (!finishFor) return
    setFinishing(true)
    try {
      await moveStage(finishFor.id, 'ATIVO')
      toast.success('Entrega concluída')
      setFinishFor(null)
      await load(true)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível concluir a entrega')
    } finally {
      setFinishing(false)
    }
  }

  function drop(stage: OnboardingStage) {
    const card = cards.find((c) => c.id === dragId)
    setDragId(null)
    setOverStage(null)
    if (card && card.stage !== stage) move(card, stage)
  }

  return (
    <div>
      <PageHeader
        title="Onboarding de clientes"
        subtitle={
          <>
            Acompanhe cada cliente do cadastro até a entrega
            {!loading && <> · <strong className="font-semibold text-fg">{inProgress}</strong> em andamento</>}
          </>
        }
        action={
          <>
            {canManage && (
              <Button variant="secondary" onClick={() => void testConnection()} loading={testing} title="Confere o endereço, a rota e a chave da integração com o ArenaHub, sem criar nada">
                Testar conexão com o ArenaHub
              </Button>
            )}
            <Button variant="secondary" onClick={() => load()} loading={refreshing}>
              <RefreshCw size={16} /> Atualizar
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <SearchInput placeholder="Buscar cliente por nome" aria-label="Buscar por nome" value={search} onChange={(e) => setSearch(e.target.value)} wrapperClassName="flex-1 min-w-[200px] max-w-sm" />
        <div className="w-full sm:w-60">
          <Select
            aria-label="Filtrar por responsável"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            options={[{ value: '', label: 'Todos os responsáveis' }, { value: '__none', label: 'Sem responsável' }, ...owners.map(([id, name]) => ({ value: id, label: name }))]}
          />
        </div>
        {!loading && cards.length > 0 && (
          <span className="text-[13px] text-fg-muted sm:ml-auto">{filtered.length} de {cards.length} cliente(s)</span>
        )}
      </div>

      {!loading && cards.length > 0 && (
        <ol aria-label="Etapas do onboarding" className="flex flex-wrap gap-1.5 mb-4">
          {ONBOARDING_STAGES.map((stage, i) => (
            <li key={stage} className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full bg-surface border border-border text-[12.5px]">
              <span className="w-[22px] h-[22px] rounded-full bg-fg text-surface flex items-center justify-center text-[11px] italic font-bold">{i + 1}</span>
              <span className="italic font-semibold text-fg">{ONBOARDING_LABEL[stage]}</span>
              <span className="text-fg-muted">{countBy[stage]}</span>
            </li>
          ))}
        </ol>
      )}

      {loading ? (
        <div className="flex justify-center py-20"><Spinner size="lg" className="text-primary-500" /></div>
      ) : cards.length === 0 ? (
        <EmptyState icon={<Users size={40} />} title="Nenhum cliente em onboarding" description="Quando um cliente for ganho, ele aparecerá aqui." />
      ) : (
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-3.5 items-start min-w-max">
            {ONBOARDING_STAGES.map((stage, i) => {
              const items = filtered.filter((c) => c.stage === stage)
              return (
                <section
                  key={stage}
                  aria-label={ONBOARDING_LABEL[stage]}
                  onDragOver={(e) => {
                    if (!dragId) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    if (overStage !== stage) setOverStage(stage)
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverStage((s) => (s === stage ? null : s))
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    drop(stage)
                  }}
                  className={cn(
                    'w-[264px] shrink-0 rounded-xl bg-surface-hover p-3 flex flex-col gap-2.5 max-h-[calc(100vh-18rem)] min-h-[16rem] transition-shadow',
                    overStage === stage && 'ring-2 ring-primary-500',
                  )}
                >
                  <header className="flex items-center justify-between gap-2 px-1 pt-1">
                    <h2 className="text-[13.5px] font-bold text-fg leading-snug">{i + 1}. {ONBOARDING_LABEL[stage]}</h2>
                    <span className="shrink-0 bg-surface border border-border rounded-full px-2 text-[11.5px] font-semibold text-fg-muted">{items.length}</span>
                  </header>
                  <div className="flex flex-col gap-2.5 overflow-y-auto flex-1 -mx-1 px-1 pb-1">
                    {items.length === 0 ? (
                      <p className="text-xs text-fg-muted text-center py-6 rounded-lg border border-dashed border-border">
                        {cards.length > 0 && filtered.length === 0 ? 'Nenhum resultado' : 'Sem clientes'}
                      </p>
                    ) : (
                      items.map((c) => (
                        <KanbanCard
                          key={c.id}
                          card={c}
                          canManage={canManage}
                          busy={busyIds.has(c.id)}
                          onDragStart={setDragId}
                          onDragEnd={() => { setDragId(null); setOverStage(null) }}
                          onMove={move}
                          onSendBriefing={onSendBriefing}
                          onProvision={onProvision}
                          onShowLogins={openLogins}
                          onSchedule={openSchedule}
                          onFinish={setFinishFor}
                          onOpen={(card) => openOverview(card.id)}
                        />
                      ))
                    )}
                  </div>
                </section>
              )
            })}
          </div>
        </div>
      )}

      <Modal open={!!loginsFor} onClose={() => setLoginsFor(null)} title={`Logins — ${loginsFor?.name ?? ''}`} footer={<Button variant="secondary" onClick={() => setLoginsFor(null)}>Fechar</Button>}>
        {logins === null ? (
          <div className="flex justify-center py-8"><Spinner className="text-primary-500" /></div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-tone-amber-fg bg-tone-amber-bg rounded-lg px-3 py-2">
              Repasse ao cliente e peça para trocar a senha.
            </p>
            {logins.length === 0 && <p className="text-sm text-fg-muted">Nenhum login encontrado.</p>}
            {logins.map((c) => (
              <div key={c.email} className="rounded-xl border border-border p-3.5 text-sm space-y-1">
                <p className="font-semibold text-fg">{c.name}</p>
                <p className="text-fg-muted [overflow-wrap:anywhere]">E-mail: <span className="text-fg">{c.email}</span></p>
                <p className="text-fg-muted">Senha: <span className="text-fg font-mono">{c.password}</span></p>
                <div className="flex flex-wrap gap-2 pt-1.5">
                  <Button size="sm" variant="secondary" onClick={() => copyText(c.email, 'E-mail copiado')}><Copy size={13} /> E-mail</Button>
                  <Button size="sm" variant="secondary" onClick={() => copyText(c.password, 'Senha copiada')}><Copy size={13} /> Senha</Button>
                  <Button size="sm" variant="secondary" onClick={() => copyText(`${c.email}\n${c.password}`, 'Login copiado')}><Eye size={13} /> Tudo</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal
        open={!!scheduleFor}
        onClose={() => setScheduleFor(null)}
        title={`Agendar entrega — ${scheduleFor?.name ?? ''}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setScheduleFor(null)}>Cancelar</Button>
            <Button onClick={saveSchedule} loading={scheduling} disabled={!when}>Salvar</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="Data e hora" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
          <Input label="Link da reunião (opcional)" type="url" placeholder="https://meet.google.com/..." value={meet} onChange={(e) => setMeet(e.target.value)} />
        </div>
      </Modal>

      <ConfirmDialog
        open={!!finishFor}
        onClose={() => setFinishFor(null)}
        onConfirm={finishDelivery}
        loading={finishing}
        title="Concluir entrega"
        message={`Confirmar a entrega de ${finishFor?.name ?? 'este cliente'}? Ele passará para Ativo.`}
        confirmLabel="Concluir entrega"
      />
    </div>
  )
}
