import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { safeHref } from '../../utils/safeUrl'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import {
  AlertTriangle, Building2, CheckCircle2, ClipboardList, Copy, ExternalLink, FileSignature, LifeBuoy, Pencil, RefreshCw, Send, Settings2, Video,
} from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Badge } from '../ui/Badge'
import { Avatar } from '../ui/Avatar'
import { Button } from '../ui/Button'
import { Select } from '../ui/Select'
import { Spinner } from '../ui/Spinner'
import { Tabs } from '../ui/Tabs'
import { cn } from '../../utils/cn'
import { errMsg } from '../../utils/apiError'
import { formatCurrency, formatDateTime, formatPhone, timeAgo, whatsappLink } from '../../utils/format'
import { useCustomerOverview } from '../../store/customerOverview.store'
import {
  CONTRACT_STATE_LABEL, ONBOARDING_LABEL, PRODUCT_LINE_LABEL, briefingLink, getCustomerOverview, sendBriefing,
  type BriefingType, type CustomerOverview, type OverviewBriefing, type ProductLine,
} from '../../api/onboarding.api'
import { updateCustomer } from '../../api/commercial.api'
import { STATUS_LABEL as TICKET_STATUS_LABEL, type TicketStatus } from '../../api/support.api'
import { BriefingAnswersView } from './BriefingAnswersView'
import { CustomerDocumentsTab } from './CustomerDocumentsTab'
import { CustomerFinanceTab } from './CustomerFinanceTab'
import { useAuthStore } from '../../store/auth.store'
import { BriefingAnswersEditor, type BriefingAnswersEditorHandle } from './BriefingAnswersEditor'

type Tab = 'overview' | 'CADASTRO' | 'CONFIGURACAO' | 'FINANCEIRO' | 'DOCUMENTOS'
const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Visão geral' },
  { key: 'CADASTRO', label: 'Briefing' },
  { key: 'CONFIGURACAO', label: 'Configuração' },
  { key: 'FINANCEIRO', label: 'Financeiro' },
  { key: 'DOCUMENTOS', label: 'Documentos' },
]

const CONTRACT_VARIANT = { DRAFT: 'gray', SENT: 'yellow', SIGNED: 'green', CANCELLED: 'red' } as const

async function copyText(text: string, okMsg: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(okMsg)
  } catch {
    toast.error('Não foi possível copiar. Copie manualmente: ' + text)
  }
}

function Info({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="text-sm text-fg mt-0.5 break-words">{children ?? '—'}</dd>
    </div>
  )
}

function SectionTitle({ icon, children, action }: { icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-3">
      <h3 className="text-base font-bold text-fg inline-flex items-center gap-2"><span className="text-fg-muted">{icon}</span>{children}</h3>
      {action}
    </div>
  )
}

function BriefingStatusBadge({ b }: { b: OverviewBriefing | null }) {
  if (!b) return <Badge label="Não enviado" variant="gray" />
  if (b.status === 'SUBMITTED') return <Badge label="Respondido" variant="green" />
  return <Badge label="Aguardando o cliente" variant="yellow" />
}

// Produto do cliente: só MK Arena aparece em ArenaHub > Clientes. "Automático" deduz pelo ArenaHub, contratos e segmento.
function ProductField({ c, onSaved }: { c: CustomerOverview; onSaved: () => void }) {
  const [saving, setSaving] = useState(false)
  const auto = c.productLine ? null : (c.resolvedProductLine ? PRODUCT_LINE_LABEL[c.resolvedProductLine] : 'não identificado')
  async function change(value: string) {
    setSaving(true)
    try {
      await updateCustomer(c.id, { productLine: (value || null) as ProductLine | null })
      toast.success('Produto atualizado')
      onSaved()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível alterar o produto')
    } finally {
      setSaving(false)
    }
  }
  return (
    <Select
      aria-label="Produto"
      value={c.productLine ?? ''}
      disabled={saving}
      onChange={(e) => void change(e.target.value)}
      className="min-h-[36px] py-1"
      options={[
        { value: '', label: c.productLine ? 'Automático' : `Automático (${auto})` },
        ...(Object.keys(PRODUCT_LINE_LABEL) as ProductLine[]).map((k) => ({ value: k, label: PRODUCT_LINE_LABEL[k] })),
      ]}
    />
  )
}

// ── Aba Visão geral ─────────────────────────────────────────────────────────

function OverviewTab({ c, onGoTo, onNavigate, onSaved }: { c: CustomerOverview; onGoTo: (t: Tab) => void; onNavigate: () => void; onSaved: () => void }) {
  const owner = c.lead?.owner?.name
  const place = [c.lead?.city, c.lead?.state].filter(Boolean).join(' / ')
  return (
    <div className="flex flex-col gap-6 [&>section+section]:pt-6 [&>section+section]:border-t [&>section+section]:border-border">
      <section>
        <SectionTitle icon={<Building2 size={15} />}>Cadastro</SectionTitle>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
          <Info label="Contato">{c.contactName}</Info>
          <Info label="Telefone">
            {c.phone ? (
              <a href={whatsappLink(c.phone)} target="_blank" rel="noreferrer" className="text-primary-soft-fg font-semibold hover:underline">{formatPhone(c.phone)}</a>
            ) : null}
          </Info>
          <Info label="E-mail">{c.email}</Info>
          <Info label="CPF / CNPJ">{c.document}</Info>
          <Info label="Mensalidade"><span className="font-bold">{formatCurrency(c.mrrValue)}</span></Info>
          <Info label="Implantação">{formatCurrency(c.setupFee)}</Info>
          <Info label="Produto"><ProductField c={c} onSaved={onSaved} /></Info>
          <Info label="Vendedor">{owner && <span className="inline-flex items-center gap-1.5"><Avatar name={owner} size="xs" />{owner}</span>}</Info>
          <Info label="Origem">{c.lead?.source}</Info>
          <Info label="Cidade / UF">{place || null}</Info>
          <Info label="Cliente desde">{new Date(c.createdAt).toLocaleDateString('pt-BR')}</Info>
          {c.churnedAt && <Info label="Cancelou em">{new Date(c.churnedAt).toLocaleDateString('pt-BR')}</Info>}
          {c.archivedAt && <Info label="Arquivado em">{`${new Date(c.archivedAt).toLocaleDateString('pt-BR')}${c.archiveReason ? ` · ${c.archiveReason}` : ''}`}</Info>}
        </dl>
        {c.notes && (
          <div className="mt-3">
            <p className="text-xs text-fg-muted">Observações</p>
            <p className="text-sm text-fg whitespace-pre-wrap break-words">{c.notes}</p>
          </div>
        )}
      </section>

      <section>
        <SectionTitle icon={<Settings2 size={15} />}>Implantação</SectionTitle>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
          <Info label="Etapa">{`${ONBOARDING_LABEL[c.onboardingStage] ?? c.onboardingStage} · ${timeAgo(c.onboardingStageChangedAt)}`}</Info>
          <Info label="Briefing de cadastro">
            <button type="button" onClick={() => onGoTo('CADASTRO')} className="min-h-[32px] hover:opacity-80"><BriefingStatusBadge b={c.cadastroBriefing} /></button>
          </Info>
          <Info label="Briefing de configuração">
            <button type="button" onClick={() => onGoTo('CONFIGURACAO')} className="min-h-[32px] hover:opacity-80"><BriefingStatusBadge b={c.configBriefing} /></button>
          </Info>
          <Info label="Arena no ArenaHub">
            {c.provisionedAt ? `Criada em ${formatDateTime(c.provisionedAt)}` : c.arenahubTenantId ? 'Vinculada' : 'Ainda não criada'}
          </Info>
          <Info label="Entrega">
            {c.deliveredAt ? `Entregue em ${formatDateTime(c.deliveredAt)}` : c.scheduledDeliveryAt ? `Agendada para ${formatDateTime(c.scheduledDeliveryAt)}` : 'Não agendada'}
          </Info>
          {c.deliveryMeetLink && !c.deliveredAt && (
            <Info label="Reunião de entrega">
              <a href={safeHref(c.deliveryMeetLink)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary-soft-fg font-semibold hover:underline"><Video size={13} /> Abrir link</a>
            </Info>
          )}
        </dl>
        {c.provisionError && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-tone-red-bg px-3.5 py-2.5 text-sm text-tone-red-fg">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" /> <span className="break-words">Erro ao criar a arena: {c.provisionError}</span>
          </p>
        )}
      </section>

      <section>
        <SectionTitle
          icon={<FileSignature size={15} />}
          action={<Link to="/contratos" onClick={onNavigate} className="inline-flex items-center min-h-[32px] text-xs italic text-primary-soft-fg font-semibold hover:underline">Ver contratos</Link>}
        >
          Contratos
        </SectionTitle>
        {c.contracts.length === 0 ? (
          <p className="text-sm text-fg-muted">{CONTRACT_STATE_LABEL.NONE}.</p>
        ) : (
          <ul className="divide-y divide-border rounded-[10px] border border-border">
            {c.contracts.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 text-sm hover:bg-surface-hover transition-colors">
                <span className="font-semibold text-fg">{k.title}</span>
                <Badge label={CONTRACT_STATE_LABEL[k.status]} variant={CONTRACT_VARIANT[k.status]} />
                <span className="text-fg"><strong className="font-bold">{formatCurrency(k.monthlyValue)}</strong><span className="text-fg-muted">/mês</span></span>
                <span className="text-xs text-fg-muted ml-auto">{k.signedAt ? `assinado em ${formatDateTime(k.signedAt)}` : `criado em ${formatDateTime(k.createdAt)}`}</span>
                {k.signedPdfUrl && (
                  <a href={safeHref(k.signedPdfUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs italic text-primary-soft-fg font-semibold hover:underline"><ExternalLink size={12} /> PDF</a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <SectionTitle
          icon={<LifeBuoy size={15} />}
          action={<Link to="/suporte" onClick={onNavigate} className="inline-flex items-center min-h-[32px] text-xs italic text-primary-soft-fg font-semibold hover:underline">Ver tickets</Link>}
        >
          Suporte {c.openTickets > 0 && <Badge label={`${c.openTickets} em aberto`} variant="orange" className="ml-1" />}
        </SectionTitle>
        {c.tickets.length === 0 ? (
          <p className="text-sm text-fg-muted">Nenhum ticket.</p>
        ) : (
          <ul className="divide-y divide-border rounded-[10px] border border-border">
            {c.tickets.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 text-sm hover:bg-surface-hover transition-colors">
                <Badge label={TICKET_STATUS_LABEL[t.status as TicketStatus] ?? t.status} status={t.status} />
                <span className="font-medium text-fg truncate">{t.title}</span>
                <span className="text-xs text-fg-muted ml-auto">{timeAgo(t.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

// ── Abas de briefing ────────────────────────────────────────────────────────

function BriefingTab({
  c, type, editorRef, editing, busy, onEdit, onSend,
}: {
  c: CustomerOverview
  type: BriefingType
  editorRef: RefObject<BriefingAnswersEditorHandle>
  editing: boolean
  busy: boolean
  onEdit: () => void
  onSend: (resend: boolean) => void
}) {
  const b = type === 'CADASTRO' ? c.cadastroBriefing : c.configBriefing
  const what = type === 'CADASTRO' ? 'de cadastro' : 'de configuração'

  if (!b) {
    return (
      <div className="flex flex-col items-center text-center gap-3 py-10">
        <span className="w-14 h-14 rounded-full bg-surface-hover flex items-center justify-center text-fg-muted"><ClipboardList size={26} /></span>
        <p className="text-sm text-fg">O briefing {what} ainda não foi enviado para este cliente.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => onSend(false)} loading={busy}><Send size={14} /> Gerar link para o cliente</Button>
          <Button size="sm" onClick={onEdit} loading={busy}><Pencil size={14} /> Preencher pela equipe</Button>
        </div>
      </div>
    )
  }

  if (editing) {
    return (
      <div className="flex flex-col gap-3">
        {b.status === 'PENDING' && (
          <p className="rounded-lg bg-tone-amber-bg px-3.5 py-2.5 text-sm text-tone-amber-fg">
            O cliente ainda não respondeu. Ao salvar, o briefing passa a contar como respondido e o cliente segue para a próxima etapa
            {type === 'CONFIGURACAO' ? ' (a arena é criada no ArenaHub com estes dados).' : '.'}
          </p>
        )}
        {b.status === 'SUBMITTED' && type === 'CONFIGURACAO' && c.provisionedAt && (
          <p className="rounded-lg bg-surface-hover px-3.5 py-2.5 text-sm text-fg-muted">
            A arena já foi criada no ArenaHub. Salvar aqui atualiza o briefing no CRM, mas não altera a arena: ajustes já aplicados devem ser feitos no ArenaHub.
          </p>
        )}
        <BriefingAnswersEditor key={b.id} ref={editorRef} customerId={c.id} briefing={b} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <BriefingStatusBadge b={b} />
        <span className="text-xs text-fg-muted">
          {b.name} · enviado {formatDateTime(b.sentAt)}{b.submittedAt ? ` · respondido ${formatDateTime(b.submittedAt)}` : ''}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {b.status === 'PENDING' && (
            <Button size="sm" variant="secondary" onClick={() => copyText(briefingLink(b.token), 'Link copiado')}><Copy size={14} /> Copiar link</Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => onSend(true)} loading={busy}><RefreshCw size={14} /> Reenviar ao cliente</Button>
          <Button size="sm" onClick={onEdit}><Pencil size={14} /> {b.status === 'PENDING' ? 'Preencher pela equipe' : `Editar briefing ${what}`}</Button>
        </div>
      </div>
      {b.status === 'PENDING' && !b.answers ? (
        <p className="text-sm text-fg-muted">O cliente ainda não começou a responder.</p>
      ) : (
        <>
          {b.status === 'PENDING' && <p className="text-xs text-fg-muted">Rascunho do cliente (ainda não enviado):</p>}
          <BriefingAnswersView fields={b.fields} answers={b.answers} />
        </>
      )}
    </div>
  )
}

// ── Modal ───────────────────────────────────────────────────────────────────

/** Visão geral do cliente. Montado uma vez no layout; abre com `useCustomerOverview().open(id)` em qualquer módulo. */
export function CustomerOverviewModal() {
  const customerId = useCustomerOverview((s) => s.customerId)
  // key: cada cliente aberto começa do zero (aba, edição e dados).
  return customerId ? <OverviewDialog key={customerId} customerId={customerId} /> : null
}

function OverviewDialog({ customerId }: { customerId: string }) {
  const close = useCustomerOverview((s) => s.close)
  const changed = useCustomerOverview((s) => s.changed)
  const [data, setData] = useState<CustomerOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('overview')
  const [editing, setEditing] = useState<BriefingType | null>(null)
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const editorRef = useRef<BriefingAnswersEditorHandle>(null)
  // Financeiro e Documentos (contrato assinado etc.) são só para gerente/administrador.
  const canSeeDocs = useAuthStore((s) => s.hasRole('ADMIN', 'MANAGER'))

  const load = useCallback(async (id: string) => {
    setLoading(true)
    try {
      setData(await getCustomerOverview(id))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível carregar o cliente')
      close()
    } finally {
      setLoading(false)
    }
  }, [close])

  useEffect(() => {
    void load(customerId)
  }, [customerId, load])

  const confirmDiscard = () => !editing || !editorRef.current?.isDirty() || window.confirm('Descartar as alterações do briefing?')

  function handleClose() {
    if (confirmDiscard()) close()
  }

  function goTo(t: Tab) {
    if (t === tab) return
    if (!confirmDiscard()) return
    setEditing(null)
    setTab(t)
  }

  async function send(type: BriefingType, resend: boolean) {
    if (!data) return
    setBusy(true)
    try {
      const b = await sendBriefing(data.id, type, resend)
      await copyText(briefingLink(b.token), resend ? 'Novo link copiado (respostas anteriores já preenchidas)' : 'Briefing criado e link copiado')
      changed()
      await load(data.id)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível enviar o briefing')
    } finally {
      setBusy(false)
    }
  }

  async function startEdit(type: BriefingType) {
    if (!data) return
    const has = type === 'CADASTRO' ? data.cadastroBriefing : data.configBriefing
    if (!has) {
      // Sem envio ainda: cria um (com o modelo ativo) para ter as perguntas, sem copiar link.
      setBusy(true)
      try {
        await sendBriefing(data.id, type)
        await load(data.id)
      } catch (err) {
        toast.error(errMsg(err) ?? 'Não foi possível preparar o briefing')
        return
      } finally {
        setBusy(false)
      }
    }
    setEditing(type)
  }

  async function save() {
    if (!data || !editorRef.current) return
    setSaving(true)
    const ok = await editorRef.current.save()
    setSaving(false)
    if (!ok) return
    toast.success('Briefing salvo')
    setEditing(null)
    changed()
    await load(data.id)
  }

  const title = data?.name ?? 'Cliente'
  const footer = editing ? (
    <>
      <Button variant="secondary" onClick={() => { if (confirmDiscard()) setEditing(null) }} disabled={saving}>Cancelar</Button>
      <Button onClick={() => void save()} loading={saving}><CheckCircle2 size={15} /> Salvar briefing</Button>
    </>
  ) : (
    <Button variant="secondary" onClick={handleClose}>Fechar</Button>
  )

  return (
    <Modal open onClose={handleClose} title={title} size="xl" footer={footer}>
      {loading && !data ? (
        <div className="flex justify-center py-16"><Spinner size="lg" className="text-primary-500" /></div>
      ) : data ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge label={ONBOARDING_LABEL[data.onboardingStage] ?? data.onboardingStage} variant="sky" />
            {data.archivedAt ? <Badge label="Arquivado" variant="gray" /> : data.active ? <Badge label="Ativo" variant="green" /> : <Badge label="Cancelado" variant="red" />}
            {loading && <Spinner size="sm" className="text-fg-muted" />}
          </div>

          <Tabs
            ariaLabel="Seções do cliente"
            value={tab}
            onChange={goTo}
            items={TABS.filter((t) => (t.key !== 'DOCUMENTOS' && t.key !== 'FINANCEIRO') || canSeeDocs).map((t) => ({
              value: t.key,
              label: (
                <>
                  {t.label}
                  {(t.key === 'CADASTRO' || t.key === 'CONFIGURACAO') && (t.key === 'CADASTRO' ? data.cadastroBriefing : data.configBriefing)?.status === 'PENDING' && (
                    <span className="w-2 h-2 rounded-full bg-tone-amber-solid" aria-label="aguardando o cliente" />
                  )}
                </>
              ),
            }))}
          />

          {tab === 'overview' ? (
            <OverviewTab c={data} onGoTo={goTo} onNavigate={close} onSaved={() => { changed(); void load(data.id) }} />
          ) : tab === 'DOCUMENTOS' ? (
            <CustomerDocumentsTab customerId={data.id} />
          ) : tab === 'FINANCEIRO' ? (
            <CustomerFinanceTab customerId={data.id} />
          ) : (
            <BriefingTab
              c={data}
              type={tab}
              editorRef={editorRef}
              editing={editing === tab}
              busy={busy}
              onEdit={() => void startEdit(tab)}
              onSend={(resend) => void send(tab, resend)}
            />
          )}
        </div>
      ) : null}
    </Modal>
  )
}

