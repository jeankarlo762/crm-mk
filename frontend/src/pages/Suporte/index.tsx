import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useSearchParams } from 'react-router-dom'
import {
  LifeBuoy, Plus, RefreshCw, Paperclip, X, Send, Download, Lock, ChevronLeft, ChevronRight, Trash2, UserCircle, Building2, MessageSquare,
} from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { SearchInput } from '../../components/ui/SearchInput'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import { Tabs } from '../../components/ui/Tabs'
import { Textarea } from '../../components/ui/Textarea'
import { useAttachmentPicker } from '../../hooks/useAttachmentPicker'
import { useCommercialData } from '../../hooks/useCommercialData'
import { useAuthStore } from '../../store/auth.store'
import * as supportApi from '../../api/support.api'
import * as commercialApi from '../../api/commercial.api'
import { attachmentDataUrl, downloadAttachment, isImageAttachment } from '../../utils/attachment'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { formatDateTime, timeAgo } from '../../utils/format'
import type { Customer } from '../../types'
import {
  PRIORITY_LABEL, SOURCE_LABEL, STATUS_LABEL, TICKET_PRIORITY, TICKET_STATUS,
  type Ticket, type TicketDetail, type TicketFilters, type TicketMessage, type TicketPriority, type TicketStatus, type TicketSummary,
} from '../../api/support.api'
import { openCustomerOverview } from '../../store/customerOverview.store'

const ATTACHMENT_ACCEPT = 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip'

// Status: aberto azul, em andamento roxo, aguardando cliente âmbar, resolvido verde, fechado cinza.
const STATUS_TONE: Record<TicketStatus, string> = {
  OPEN: 'bg-tone-blue-bg text-tone-blue-fg',
  IN_PROGRESS: 'bg-tone-purple-bg text-tone-purple-fg',
  WAITING_CUSTOMER: 'bg-tone-amber-bg text-tone-amber-fg',
  RESOLVED: 'bg-tone-green-bg text-tone-green-fg',
  CLOSED: 'bg-tone-gray-bg text-tone-gray-fg',
}
// Prioridade: urgente vermelho, alta âmbar, normal/baixa cinza.
const PRIORITY_TONE: Record<TicketPriority, string> = {
  URGENT: 'bg-tone-red-bg text-tone-red-fg',
  HIGH: 'bg-tone-amber-bg text-tone-amber-fg',
  NORMAL: 'bg-tone-gray-bg text-tone-gray-fg',
  LOW: 'bg-tone-gray-bg text-tone-gray-fg',
}
const PRIORITY_DOT: Record<TicketPriority, string> = {
  URGENT: 'bg-tone-red-solid',
  HIGH: 'bg-tone-amber-solid',
  NORMAL: 'bg-fg-muted/60',
  LOW: 'bg-fg-muted/30',
}

function Pill({ label, tone }: { label: string; tone: string }) {
  return <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-[11px] italic font-semibold whitespace-nowrap', tone)}>{label}</span>
}
const StatusPill = ({ status }: { status: TicketStatus }) => <Pill label={STATUS_LABEL[status]} tone={STATUS_TONE[status]} />
const PriorityPill = ({ priority }: { priority: TicketPriority }) => <Pill label={PRIORITY_LABEL[priority]} tone={PRIORITY_TONE[priority]} />

function Attachment({ base64, name }: { base64: string | null; name: string | null }) {
  if (!base64 || !name) return null
  if (isImageAttachment(name)) {
    return (
      <a href={attachmentDataUrl(base64, name)} target="_blank" rel="noreferrer" className="block mt-2">
        <img src={attachmentDataUrl(base64, name)} alt={name} className="max-h-40 rounded-lg border border-border" />
      </a>
    )
  }
  return (
    <button type="button" onClick={() => downloadAttachment(base64, name)} className="mt-2 inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg border border-border bg-surface text-xs font-semibold text-fg hover:bg-surface-hover">
      <Download size={13} /> {name}
    </button>
  )
}

// ── Painel do ticket ────────────────────────────────────────────────────────

function TicketDrawer({ ticketId, onClose, onChanged }: { ticketId: string | null; onClose: () => void; onChanged: () => void }) {
  const me = useAuthStore((s) => s.user)
  const isAdmin = useAuthStore((s) => s.hasRole('ADMIN'))
  const { users } = useCommercialData()
  const [ticket, setTicket] = useState<TicketDetail | null>(null)
  const [messages, setMessages] = useState<TicketMessage[]>([])
  const [loading, setLoading] = useState(false)
  const [text, setText] = useState('')
  const [internal, setInternal] = useState(false)
  const [sending, setSending] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { attachment, handleFileChange, clear } = useAttachmentPicker(2)
  const fileRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    if (!ticketId) return
    try {
      const [t, m] = await Promise.all([supportApi.getTicket(ticketId), supportApi.listMessages(ticketId)])
      setTicket(t)
      setMessages(m)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível carregar o ticket')
      onClose()
    }
  }, [ticketId, onClose])

  useEffect(() => {
    setTicket(null)
    setMessages([])
    setText('')
    setInternal(false)
    clear()
    if (!ticketId) return
    setLoading(true)
    load().finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketId])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])

  if (!ticketId) return null

  async function patch(input: Parameters<typeof supportApi.updateTicket>[1]) {
    if (!ticket) return
    try {
      await supportApi.updateTicket(ticket.id, input)
      await load()
      onChanged()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível atualizar')
    }
  }

  async function send() {
    if (!ticket || (!text.trim() && !attachment)) return
    setSending(true)
    try {
      await supportApi.sendMessage(ticket.id, {
        body: text.trim() || (attachment ? attachment.name : ''),
        internal,
        attachmentBase64: attachment?.base64 ?? null,
        attachmentName: attachment?.name ?? null,
      })
      setText('')
      clear()
      await load()
      onChanged()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível enviar')
    } finally {
      setSending(false)
    }
  }

  async function remove() {
    if (!ticket) return
    setDeleting(true)
    try {
      await supportApi.deleteTicket(ticket.id)
      toast.success('Ticket excluído')
      setDeleteOpen(false)
      onChanged()
      onClose()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 bg-overlay/40" onClick={onClose} aria-hidden />
      <aside className="fixed top-0 right-0 z-40 h-full w-full max-w-2xl bg-surface border-l border-border shadow-2xl flex flex-col" role="dialog" aria-label="Ticket de suporte">
        {loading || !ticket ? (
          <div className="flex-1 flex items-center justify-center"><Spinner size="lg" className="text-primary-500" /></div>
        ) : (
          <>
            <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-border shrink-0 flex flex-col gap-4 max-h-[50vh] overflow-y-auto sm:max-h-none sm:overflow-visible">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex flex-col gap-1.5">
                  <span className="text-xs italic font-bold text-fg-muted">
                    aberto {timeAgo(ticket.createdAt)} · via {SOURCE_LABEL[ticket.source]}
                    {ticket.firstReplyAt && <> · 1ª resposta {timeAgo(ticket.firstReplyAt)}</>}
                  </span>
                  <h2 className="text-xl leading-snug font-extrabold text-fg break-words">{ticket.title}</h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusPill status={ticket.status} />
                    <PriorityPill priority={ticket.priority} />
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {isAdmin && (
                    <button onClick={() => setDeleteOpen(true)} aria-label="Excluir" title="Excluir" className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-fg-muted hover:bg-tone-red-bg hover:text-tone-red-fg"><Trash2 size={16} /></button>
                  )}
                  <button onClick={onClose} aria-label="Fechar" className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg"><X size={18} /></button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <div className="col-span-2 sm:col-span-4 flex flex-col gap-0.5">
                  <p className="text-[13px] font-semibold text-fg-muted">Cliente</p>
                  <p className="text-fg inline-flex items-center gap-1.5 font-semibold">
                    <Building2 size={14} className="text-fg-muted shrink-0" />
                    {ticket.customer ? (
                      <button type="button" onClick={() => openCustomerOverview(ticket.customer!.id)} className="text-left text-primary-500 dark:text-primary-soft-fg hover:underline" title="Abrir visão geral do cliente">
                        {ticket.customer.name}
                      </button>
                    ) : ticket.customerName ?? <span className="text-fg-muted font-normal">não vinculado</span>}
                  </p>
                  {(ticket.contactName || ticket.contactEmail || ticket.contactPhone) && (
                    <p className="text-xs text-fg-muted">{[ticket.contactName, ticket.contactEmail, ticket.contactPhone].filter(Boolean).join(' · ')}</p>
                  )}
                </div>
                <Select
                  label="Status"
                  value={ticket.status}
                  onChange={(e) => patch({ status: e.target.value as TicketStatus })}
                  options={TICKET_STATUS.map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
                />
                <Select
                  label="Prioridade"
                  value={ticket.priority}
                  onChange={(e) => patch({ priority: e.target.value as TicketPriority })}
                  options={TICKET_PRIORITY.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
                />
                <div className="col-span-2">
                  <Select
                    label="Responsável"
                    value={ticket.assigneeId ?? ''}
                    onChange={(e) => patch({ assigneeId: e.target.value || null })}
                    options={[{ value: '', label: 'Ninguém' }, ...users.map((u) => ({ value: u.id, label: u.name }))]}
                  />
                </div>
                <div className="col-span-2 flex items-end">
                  {!ticket.assigneeId && me && (
                    <Button size="sm" variant="secondary" onClick={() => patch({ assigneeId: me.id })}><UserCircle size={14} /> Assumir</Button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4 flex flex-col gap-3">
              <div className="rounded-[10px] bg-surface-hover p-3.5">
                <p className="text-xs font-semibold text-fg-muted mb-1.5">Descrição{ticket.contactName ? ` · ${ticket.contactName}` : ''} · {formatDateTime(ticket.createdAt)}</p>
                <p className="text-[13.5px] leading-relaxed text-fg whitespace-pre-wrap break-words">{ticket.description}</p>
                <Attachment base64={ticket.attachmentBase64} name={ticket.attachmentName} />
              </div>
              {messages.map((m) => {
                const mine = m.authorType === 'STAFF'
                if (m.authorType === 'SYSTEM') {
                  return <p key={m.id} className="text-center text-[11px] text-fg-muted py-1">{m.body} · {formatDateTime(m.createdAt)}</p>
                }
                return (
                  <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                    <div className={cn(
                      'max-w-[85%] rounded-xl px-3 py-2 text-sm',
                      m.internal ? 'bg-tone-amber-bg text-tone-amber-fg border border-dashed border-tone-amber-solid/40'
                        : mine ? 'bg-primary-soft text-primary-soft-fg' : 'bg-surface-hover text-fg',
                    )}>
                      <p className={cn('text-[11px] font-semibold mb-0.5', mine && !m.internal ? 'text-primary-soft-fg/80' : 'text-fg-muted')}>
                        {m.internal && <Lock size={10} className="inline mr-1" />}
                        {m.authorUser?.name ?? m.authorName ?? (mine ? 'Equipe MK' : 'Cliente')} · {formatDateTime(m.createdAt)}
                        {m.internal && ' · nota interna'}
                      </p>
                      <p className="whitespace-pre-wrap break-words">{m.body}</p>
                      <Attachment base64={m.attachmentBase64} name={m.attachmentName} />
                    </div>
                  </div>
                )
              })}
              <div ref={endRef} />
            </div>

            <div className="border-t border-border p-4 shrink-0">
              <div className={cn('rounded-xl border p-2', internal ? 'border-tone-amber-solid/60 bg-tone-amber-bg/40' : 'border-border')}>
                <Textarea
                  rows={2}
                  value={text}
                  maxLength={5000}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send() } }}
                  placeholder={internal ? 'Nota interna (o cliente não vê)' : 'Resposta para o cliente… Enter envia, Shift+Enter quebra linha'}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <input ref={fileRef} type="file" accept={ATTACHMENT_ACCEPT} className="hidden" onChange={handleFileChange} />
                    <button type="button" onClick={() => fileRef.current?.click()} className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg" aria-label="Anexar"><Paperclip size={16} /></button>
                    {attachment && (
                      <span className="inline-flex items-center gap-1 text-xs text-fg-muted min-w-0 max-w-full"><span className="truncate">{attachment.name}</span><button type="button" onClick={clear} aria-label="Remover anexo" className="p-3 -my-2 sm:p-1 sm:my-0 rounded hover:text-fg shrink-0"><X size={12} /></button></span>
                    )}
                    <label className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-semibold text-fg-muted cursor-pointer">
                      <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} className="accent-primary-500" /> Nota interna
                    </label>
                  </div>
                  <Button onClick={send} loading={sending} disabled={!text.trim() && !attachment}><Send size={14} /> {internal ? 'Salvar nota' : 'Enviar'}</Button>
                </div>
              </div>
            </div>
          </>
        )}
      </aside>
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={remove}
        loading={deleting}
        title="Excluir ticket"
        message="Excluir este ticket e toda a conversa? Essa ação não pode ser desfeita."
        confirmLabel="Excluir"
      />
    </>
  )
}

// ── Novo ticket ─────────────────────────────────────────────────────────────

function NewTicketModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { users } = useCommercialData()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [form, setForm] = useState({ customerId: '', customerName: '', contactName: '', contactEmail: '', contactPhone: '', title: '', description: '', category: '', priority: 'NORMAL' as TicketPriority, assigneeId: '' })
  const [saving, setSaving] = useState(false)
  const { attachment, handleFileChange, clear } = useAttachmentPicker(2)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setForm({ customerId: '', customerName: '', contactName: '', contactEmail: '', contactPhone: '', title: '', description: '', category: '', priority: 'NORMAL', assigneeId: '' })
    clear()
    commercialApi.listCustomers().then(setCustomers).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }))

  async function save() {
    if (!form.title.trim() || !form.description.trim()) return
    setSaving(true)
    try {
      const t = await supportApi.createTicket({
        customerId: form.customerId || null,
        customerName: form.customerId ? null : form.customerName.trim() || null,
        contactName: form.contactName.trim() || null,
        contactEmail: form.contactEmail.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category.trim() || null,
        priority: form.priority,
        assigneeId: form.assigneeId || null,
        attachmentBase64: attachment?.base64 ?? null,
        attachmentName: attachment?.name ?? null,
      })
      toast.success('Ticket aberto')
      onCreated(t.id)
      onClose()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível abrir o ticket')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo ticket"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={save} loading={saving} disabled={!form.title.trim() || !form.description.trim()}>Abrir ticket</Button>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <Select
            label="Cliente"
            value={form.customerId}
            onChange={(e) => set('customerId', e.target.value)}
            options={[{ value: '', label: 'Sem vínculo (informe o nome abaixo)' }, ...customers.map((c) => ({ value: c.id, label: c.name }))]}
          />
        </div>
        {!form.customerId && <Input label="Nome do cliente / arena" value={form.customerName} onChange={(e) => set('customerName', e.target.value)} />}
        <Input label="Contato" value={form.contactName} onChange={(e) => set('contactName', e.target.value)} />
        <Input label="E-mail do contato" type="email" value={form.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} />
        <Input label="Telefone do contato" value={form.contactPhone} onChange={(e) => set('contactPhone', e.target.value)} />
        <div className="sm:col-span-2"><Input label="Título *" value={form.title} onChange={(e) => set('title', e.target.value)} maxLength={200} autoFocus /></div>
        <div className="sm:col-span-2"><Textarea label="Descrição *" rows={4} maxLength={5000} value={form.description} onChange={(e) => set('description', e.target.value)} /></div>
        <Input label="Categoria" placeholder="Ex.: financeiro, bug, dúvida" value={form.category} onChange={(e) => set('category', e.target.value)} />
        <Select label="Prioridade" value={form.priority} onChange={(e) => set('priority', e.target.value as TicketPriority)} options={TICKET_PRIORITY.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))} />
        <Select label="Responsável" value={form.assigneeId} onChange={(e) => set('assigneeId', e.target.value)} options={[{ value: '', label: 'Ninguém' }, ...users.map((u) => ({ value: u.id, label: u.name }))]} />
        <div className="flex items-end gap-2 min-w-0">
          <input ref={fileRef} type="file" accept={ATTACHMENT_ACCEPT} className="hidden" onChange={handleFileChange} />
          <Button variant="secondary" onClick={() => fileRef.current?.click()}><Paperclip size={14} /> {attachment ? 'Trocar anexo' : 'Anexar (até 2 MB)'}</Button>
          {attachment && <span className="text-xs text-fg-muted truncate min-w-0">{attachment.name}</span>}
        </div>
      </div>
    </Modal>
  )
}

// ── Página ──────────────────────────────────────────────────────────────────

export default function SuportePage() {
  const { users } = useCommercialData()
  const [searchParams, setSearchParams] = useSearchParams()
  const [filters, setFilters] = useState<TicketFilters>({ status: '', assigneeId: '', priority: '', q: '', page: 1, pageSize: 20 })
  const [search, setSearch] = useState('')
  const [data, setData] = useState<supportApi.TicketListResponse | null>(null)
  const [summary, setSummary] = useState<TicketSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [openId, setOpenId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => ({ ...f, q: search.trim(), page: 1 })), 300)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const [list, sum] = await Promise.all([supportApi.listTickets(filters), supportApi.getSummary()])
      setData(list)
      setSummary(sum)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar os tickets')
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => { void load() }, [load])

  // /suporte?open=<id> abre o ticket direto; /suporte?novo=1 abre o cadastro de ticket (usado pelo "Criar" do topo).
  useEffect(() => {
    const id = searchParams.get('open')
    const novo = searchParams.get('novo')
    if (!id && !novo) return
    if (id) setOpenId(id)
    else setFormOpen(true)
    setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

  // Atualização leve a cada 30 s: tickets novos do ArenaHub aparecem sem F5.
  useEffect(() => {
    const t = setInterval(() => { void load(true) }, 30_000)
    return () => clearInterval(t)
  }, [load])

  const closeDrawer = useCallback(() => setOpenId(null), [])
  const setStatus = (s: TicketStatus | '') => setFilters((f) => ({ ...f, status: s, page: 1 }))
  const openCount = summary ? summary.byStatus.OPEN + summary.byStatus.IN_PROGRESS + summary.byStatus.WAITING_CUSTOMER : 0
  const totalCount = summary ? TICKET_STATUS.reduce((n, s) => n + summary.byStatus[s], 0) : undefined

  return (
    <>
      <PageHeader
        title="Tickets"
        subtitle={
          <>
            Abertos pela equipe ou recebidos do ArenaHub
            {summary && (
              <>
                {' · '}<strong className="font-semibold text-fg">{openCount}</strong> em aberto
                {' · '}<strong className={cn('font-semibold', summary.unassignedOpen > 0 ? 'text-tone-red-fg' : 'text-fg')}>{summary.unassignedOpen}</strong> sem responsável
              </>
            )}
          </>
        }
        action={
          <>
            <Button variant="secondary" onClick={() => void load(true)} aria-label="Atualizar" title="Atualizar"><RefreshCw size={16} /></Button>
            <Button onClick={() => setFormOpen(true)}><Plus size={16} /> Novo ticket</Button>
          </>
        }
      />

      <Tabs<TicketStatus | ''>
        ariaLabel="Status"
        className="mb-5"
        value={filters.status ?? ''}
        onChange={setStatus}
        items={[
          { value: '', label: 'Todos', count: totalCount ?? '–' },
          ...TICKET_STATUS.map((s) => ({ value: s, label: STATUS_LABEL[s], count: summary?.byStatus[s] ?? '–' })),
        ]}
      />

      <Card padding={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2.5 p-4 border-b border-border">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por título, cliente ou contato"
            wrapperClassName="flex-[1_1_220px]"
          />
          <div className="flex-[0_1_200px] min-w-[160px]">
            <Select
              aria-label="Prioridade"
              value={filters.priority ?? ''}
              onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value as TicketFilters['priority'], page: 1 }))}
              options={[{ value: '', label: 'Todas as prioridades' }, ...TICKET_PRIORITY.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))]}
            />
          </div>
          <div className="flex-[0_1_220px] min-w-[160px]">
            <Select
              aria-label="Responsável"
              value={filters.assigneeId ?? ''}
              onChange={(e) => setFilters((f) => ({ ...f, assigneeId: e.target.value as TicketFilters['assigneeId'], page: 1 }))}
              options={[{ value: '', label: 'Todos os responsáveis' }, { value: 'none', label: 'Sem responsável' }, ...users.map((u) => ({ value: u.id, label: u.name }))]}
            />
          </div>
          {data && <span className="text-[13px] text-fg-muted ml-auto">{data.total} ticket(s)</span>}
        </div>

        {loading && !data ? (
          <div className="flex justify-center py-20"><Spinner size="lg" className="text-primary-500" /></div>
        ) : !data || data.tickets.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-14 px-4 text-center">
            <LifeBuoy size={32} className="text-fg-muted" />
            <p className="text-sm font-semibold text-fg">Nenhum ticket{filters.status || filters.q ? ' com esses filtros' : ''}</p>
            <p className="text-xs text-fg-muted">{openCount === 0 ? 'Tudo em dia.' : 'Ajuste os filtros para ver os outros.'}</p>
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {data.tickets.map((t: Ticket) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setOpenId(t.id)}
                    className={cn(
                      'w-full text-left flex gap-3.5 p-4 transition-colors hover:bg-surface-hover',
                      openId === t.id && 'bg-surface-hover',
                    )}
                  >
                    <span className={cn('w-2.5 h-2.5 mt-[5px] rounded-full shrink-0', PRIORITY_DOT[t.priority])} title={PRIORITY_LABEL[t.priority]} aria-hidden="true" />
                    <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                      <div className="flex items-start justify-between gap-2.5">
                        <span className="font-semibold text-sm text-fg break-words min-w-0">
                          {t.title}
                          {t.attachmentName && <Paperclip size={13} className="inline ml-1.5 -mt-0.5 text-fg-muted" aria-label="Com anexo" />}
                        </span>
                        <span className="text-xs text-fg-muted whitespace-nowrap">{timeAgo(t.updatedAt)}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-fg-muted">
                        <span className="text-fg">{t.customer?.name ?? t.customerName ?? 'Sem cliente'}</span>
                        {t.contactName && <span>{t.contactName}</span>}
                        {t.source === 'ARENAHUB' && <span className="px-1.5 py-px rounded-md border border-border text-[11px] font-semibold">via ArenaHub</span>}
                        <PriorityPill priority={t.priority} />
                        <StatusPill status={t.status} />
                        <span className="inline-flex items-center gap-1"><MessageSquare size={12} aria-hidden="true" />{t._count.messages}</span>
                        <span className="ml-auto">{t.assignee ? t.assignee.name : <span className="text-tone-red-fg font-semibold">Sem responsável</span>}</span>
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            {data.totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-border text-[13px] text-fg-muted">
                <span>{data.total} ticket(s) · página {data.page} de {data.totalPages}</span>
                <div className="flex gap-1">
                  <Button variant="ghost" aria-label="Página anterior" disabled={data.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) - 1 }))}><ChevronLeft size={16} /></Button>
                  <Button variant="ghost" aria-label="Próxima página" disabled={data.page >= data.totalPages} onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) + 1 }))}><ChevronRight size={16} /></Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      <TicketDrawer ticketId={openId} onClose={closeDrawer} onChanged={() => void load(true)} />
      <NewTicketModal open={formOpen} onClose={() => setFormOpen(false)} onCreated={(id) => { void load(true); setOpenId(id) }} />
    </>
  )
}
