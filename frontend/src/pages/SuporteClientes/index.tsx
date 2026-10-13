import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { safeHref } from '../../utils/safeUrl'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import { Calendar, Copy, ExternalLink, Eye, FileText, KeyRound, RefreshCw, Search, Send, Users, Video } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import { useAuthStore } from '../../store/auth.store'
import { useCustomerOverview } from '../../store/customerOverview.store'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { formatCurrency, formatDateTime, formatPhone, timeAgo, toDateTimeInput } from '../../utils/format'
import {
  CONTRACT_STATE_LABEL, ONBOARDING_LABEL, ONBOARDING_STAGES, briefingLink, getBoard, getCredentials, moveStage, provision,
  scheduleDelivery, sendBriefing,
  type BriefingStatus, type BriefingType, type Credential, type OnboardingCard, type OnboardingStage,
} from '../../api/onboarding.api'

const REFRESH_MS = 60_000

const CONTRACT_VARIANT = { NONE: 'gray', DRAFT: 'gray', SENT: 'yellow', SIGNED: 'green', CANCELLED: 'red' } as const

async function copyText(text: string, okMsg: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(okMsg)
  } catch {
    toast.error('Não foi possível copiar. Copie manualmente: ' + text)
  }
}

function BriefingBadge({ b }: { b: BriefingStatus | null }) {
  if (!b) return <Badge label="Briefing não enviado" variant="gray" />
  if (b.status === 'SUBMITTED') return <Badge label="Briefing respondido" variant="green" />
  return <Badge label="Briefing enviado (aguardando)" variant="yellow" />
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
        'rounded-lg border border-border bg-surface p-3 shadow-sm cursor-grab active:cursor-grabbing space-y-2 hover:border-orange-300 dark:hover:border-orange-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 transition-colors',
        busy && 'opacity-60',
      )}
    >
      <div>
        <p className="font-medium text-fg text-sm leading-tight hover:text-orange-600 dark:hover:text-orange-400">{card.name}</p>
        {(card.contactName || card.phone) && (
          <p className="text-xs text-fg-muted mt-0.5">
            {[card.contactName, card.phone ? formatPhone(card.phone) : null].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-fg-muted">
        <span title={formatDateTime(card.stageChangedAt)}>{timeAgo(card.stageChangedAt)} na etapa</span>
        <span className="font-medium text-fg">{formatCurrency(card.mrrValue)}/mês</span>
      </div>
      <p className="text-xs text-fg-muted">Resp.: {card.owner?.name ?? 'Sem responsável'}</p>

      {/* Sub-status por etapa */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(card.stage === 'CADASTRO' || card.stage === 'BRIEFING_CONFIG') && <BriefingBadge b={briefing} />}
        {card.stage === 'CONTRATO' && <Badge label={CONTRACT_STATE_LABEL[card.contractState]} variant={CONTRACT_VARIANT[card.contractState]} />}
        {card.stage === 'CONFIGURACAO' && !card.provisionError && !card.provisionedAt && (
          <span className="inline-flex items-center gap-1.5 text-xs text-fg-muted"><Spinner size="sm" /> Provisionando...</span>
        )}
        {card.stage === 'CONFIGURACAO' && card.provisionedAt && !card.provisionError && <Badge label="Provisionado" variant="green" />}
      </div>

      {card.stage === 'CONFIGURACAO' && card.provisionError && (
        <p className="text-xs text-red-600 dark:text-red-400 break-words">{card.provisionError}</p>
      )}

      {card.stage === 'ENTREGA' && (
        <div className="text-xs text-fg-muted space-y-1">
          {card.scheduledDeliveryAt ? (
            <p className="flex items-center gap-1.5"><Calendar size={13} /> {formatDateTime(card.scheduledDeliveryAt)}</p>
          ) : (
            <p>Entrega não agendada</p>
          )}
          {card.deliveryMeetLink && (
            <a href={safeHref(card.deliveryMeetLink)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-orange-600 hover:underline">
              <Video size={13} /> Link da reunião
            </a>
          )}
        </div>
      )}

      {card.stage === 'ATIVO' && (
        <p className="text-xs text-fg-muted">{card.deliveredAt ? `Entregue em ${formatDateTime(card.deliveredAt)}` : 'Entrega não registrada'}</p>
      )}

      {/* Ações */}
      <div className="flex flex-wrap gap-1.5">
        {(card.stage === 'CADASTRO' || card.stage === 'BRIEFING_CONFIG') &&
          (pending ? (
            <Button size="sm" variant="secondary" onClick={() => copyText(briefingLink(pending.token), 'Link copiado')}>
              <Copy size={14} /> Copiar link
            </Button>
          ) : briefing ? null : (
            <Button size="sm" variant="secondary" onClick={() => a.onSendBriefing(card, briefingType)}>
              <Send size={14} /> Enviar briefing
            </Button>
          ))}
        {(card.stage === 'CADASTRO' || card.stage === 'BRIEFING_CONFIG') && briefing && (
          <Button size="sm" variant="secondary" onClick={() => a.onSendBriefing(card, briefingType, true)} loading={busy}>
            <RefreshCw size={14} /> Reenviar briefing
          </Button>
        )}
        {card.stage === 'CONFIGURACAO' && card.provisionError && (
          <Button size="sm" variant="secondary" onClick={() => a.onSendBriefing(card, 'CONFIGURACAO', true)} loading={busy}>
            <Send size={14} /> Reenviar briefing
          </Button>
        )}
        {card.stage === 'CONTRATO' && (
          <Link to="/contratos" className="inline-flex items-center gap-1.5 text-xs text-orange-600 hover:underline py-1">
            <FileText size={14} /> Abrir contratos <ExternalLink size={12} />
          </Link>
        )}
        {card.stage === 'CONFIGURACAO' && card.provisionError && canManage && (
          <Button size="sm" variant="secondary" onClick={() => a.onProvision(card)} loading={busy}>
            <RefreshCw size={14} /> Tentar novamente
          </Button>
        )}
        {card.stage === 'CONFIG_CONCLUIDA' && (
          <>
            {canManage && (
              <Button size="sm" variant="secondary" onClick={() => a.onShowLogins(card)}>
                <KeyRound size={14} /> Ver logins
              </Button>
            )}
            {canManage && <Button size="sm" onClick={() => a.onMove(card, 'ENTREGA')}>Validar e ir para entrega</Button>}
          </>
        )}
        {card.stage === 'ENTREGA' && (
          <>
            <Button size="sm" variant="secondary" onClick={() => a.onSchedule(card)}>
              <Calendar size={14} /> Agendar entrega
            </Button>
            <Button size="sm" onClick={() => a.onFinish(card)}>Concluir entrega</Button>
          </>
        )}
      </div>

      {canManage && <Select
        aria-label="Mover para"
        value=""
        onChange={(e) => e.target.value && a.onMove(card, e.target.value as OnboardingStage)}
        placeholder="Mover para..."
        options={ONBOARDING_STAGES.filter((s) => s !== card.stage).map((s) => ({ value: s, label: ONBOARDING_LABEL[s] }))}
        className="!py-1 text-xs"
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

  async function onProvision(card: OnboardingCard) {
    setBusy(card.id, true)
    try {
      await provision(card.id)
      toast.success('Provisionamento iniciado')
      await load(true)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Falha ao provisionar')
    } finally {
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
        title="Suporte > Pipeline"
        subtitle="Acompanhe cada cliente do cadastro até a entrega"
        action={
          <Button variant="secondary" onClick={() => load()} loading={refreshing}>
            <RefreshCw size={16} /> Atualizar
          </Button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="flex-1">
          <Input placeholder="Buscar cliente por nome" value={search} onChange={(e) => setSearch(e.target.value)} icon={<Search size={16} />} aria-label="Buscar por nome" />
        </div>
        <div className="sm:w-60">
          <Select
            aria-label="Filtrar por responsável"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            options={[{ value: '', label: 'Todos os responsáveis' }, { value: '__none', label: 'Sem responsável' }, ...owners.map(([id, name]) => ({ value: id, label: name }))]}
          />
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><Spinner size="lg" /></div>
      ) : cards.length === 0 ? (
        <EmptyState icon={<Users size={40} />} title="Nenhum cliente em onboarding" description="Quando um cliente for ganho, ele aparecerá aqui." />
      ) : (
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-4 min-w-max">
            {ONBOARDING_STAGES.map((stage) => {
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
                    'w-72 shrink-0 rounded-xl border border-border bg-surface-hover/40 flex flex-col max-h-[calc(100vh-18rem)] min-h-[16rem]',
                    overStage === stage && 'ring-2 ring-orange-400',
                  )}
                >
                  <header className="flex items-center justify-between px-3 py-2.5 border-b border-border">
                    <h2 className="text-sm font-semibold text-fg">{ONBOARDING_LABEL[stage]}</h2>
                    <span className="text-xs font-medium text-fg-muted bg-surface border border-border rounded-full px-2 py-0.5">{items.length}</span>
                  </header>
                  <div className="p-2 space-y-2 overflow-y-auto flex-1">
                    {items.length === 0 ? (
                      <p className="text-xs text-fg-muted text-center py-6">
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
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-yellow-700 dark:text-yellow-400 bg-yellow-100/60 dark:bg-yellow-900/20 rounded-lg px-3 py-2">
              Repasse ao cliente e peça para trocar a senha.
            </p>
            {logins.length === 0 && <p className="text-sm text-fg-muted">Nenhum login encontrado.</p>}
            {logins.map((c) => (
              <div key={c.email} className="rounded-lg border border-border p-3 text-sm space-y-1">
                <p className="font-medium text-fg">{c.name}</p>
                <p className="text-fg-muted">E-mail: <span className="text-fg">{c.email}</span></p>
                <p className="text-fg-muted">Senha: <span className="text-fg font-mono">{c.password}</span></p>
                <div className="flex gap-2 pt-1">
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
