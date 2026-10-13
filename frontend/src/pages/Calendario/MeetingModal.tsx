import { useEffect, useMemo, useState } from 'react'
import { safeHref } from '../../utils/safeUrl'
import toast from 'react-hot-toast'
import { Copy, ExternalLink, RefreshCw, Video } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { Textarea } from '../../components/ui/Textarea'
import * as calendarApi from '../../api/calendar.api'
import * as commercialApi from '../../api/commercial.api'
import { MEETING_STATUS_LABEL, type CalendarUser, type Meeting, type MeetingStatus } from '../../api/calendar.api'
import type { Lead } from '../../types'
import { errMsg } from '../../utils/apiError'
import { dayKey, timeOf, toIso } from './dates'

interface Props {
  open: boolean
  meeting: Meeting | null
  defaultDate: string
  defaultStart: string
  users: CalendarUser[]
  canAssign: boolean
  currentUserId: string
  onClose: () => void
  /** `created` = acabou de ser criada (a tela reabre a reunião para copiar a mensagem do cliente). */
  onSaved: (m: Meeting, created: boolean) => void
  onDeleted: () => void
}

const addMinutes = (hhmm: string, min: number): string => {
  const [h, m] = hhmm.split(':').map(Number)
  const t = Math.min(h * 60 + m + min, 23 * 60 + 59)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

export async function copyText(text: string, okMsg: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(okMsg)
  } catch {
    toast.error('Não foi possível copiar automaticamente. Selecione o texto e copie.')
  }
}

export function MeetingModal({ open, meeting, defaultDate, defaultStart, users, canAssign, currentUserId, onClose, onSaved, onDeleted }: Props) {
  const editing = !!meeting
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(defaultDate)
  const [start, setStart] = useState(defaultStart)
  const [end, setEnd] = useState(addMinutes(defaultStart, 60))
  const [ownerId, setOwnerId] = useState(currentUserId)
  const [leadId, setLeadId] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientPhone, setClientPhone] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [notes, setNotes] = useState('')
  const [meetLink, setMeetLink] = useState('')
  const [status, setStatus] = useState<MeetingStatus>('SCHEDULED')
  const [leads, setLeads] = useState<Lead[]>([])
  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!open) return
    if (meeting) {
      setTitle(meeting.title)
      setDate(dayKey(meeting.startsAt))
      setStart(timeOf(meeting.startsAt))
      setEnd(timeOf(meeting.endsAt))
      setOwnerId(meeting.owner?.id ?? '')
      setLeadId(meeting.lead?.id ?? '')
      setClientName(meeting.clientName)
      setClientPhone(meeting.clientPhone ?? '')
      setClientEmail(meeting.clientEmail ?? '')
      setNotes(meeting.notes ?? '')
      setMeetLink(meeting.meetLink ?? '')
      setStatus(meeting.status)
    } else {
      setTitle('')
      setDate(defaultDate)
      setStart(defaultStart)
      setEnd(addMinutes(defaultStart, 60))
      setOwnerId(currentUserId)
      setLeadId('')
      setClientName('')
      setClientPhone('')
      setClientEmail('')
      setNotes('')
      setMeetLink('')
      setStatus('SCHEDULED')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, meeting])

  // Leads do funil para vincular (carrega só quando o modal abre).
  useEffect(() => {
    if (open && leads.length === 0) commercialApi.listLeads().then(setLeads).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const ownerUser = users.find((u) => u.id === ownerId)
  // Sem Google conectado para o responsável não há Meet automático: deixa colar um link à mão.
  const ownerHasGoogle = ownerUser?.googleConnected ?? false

  function pickLead(id: string) {
    setLeadId(id)
    const l = leads.find((x) => x.id === id)
    if (!l) return
    if (!clientName.trim()) setClientName(l.contactName || l.name)
    if (!clientPhone.trim() && l.phone) setClientPhone(l.phone)
    if (!clientEmail.trim() && l.email) setClientEmail(l.email)
    if (!title.trim()) setTitle(`Reunião com ${l.name}`)
  }

  function changeStart(v: string) {
    setStart(v)
    if (v >= end) setEnd(addMinutes(v, 60))
  }

  const leadOptions = useMemo(() => [{ value: '', label: 'Nenhum' }, ...leads.map((l) => ({ value: l.id, label: l.name }))], [leads])
  const valid = !!title.trim() && !!clientName.trim() && !!date && !!start && !!end && end > start

  async function save() {
    if (!valid) return
    setSaving(true)
    try {
      const payload = {
        title: title.trim(),
        startsAt: toIso(date, start),
        endsAt: toIso(date, end),
        ...(canAssign ? { ownerId: ownerId || null } : {}),
        leadId: leadId || null,
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim() || null,
        clientEmail: clientEmail.trim() || null,
        notes: notes.trim() || null,
        ...(!ownerHasGoogle ? { meetLink: meetLink.trim() || null } : {}),
      }
      const saved = meeting
        ? await calendarApi.updateMeeting(meeting.id, { ...payload, status })
        : await calendarApi.createMeeting(payload)
      if (saved.googleSyncError) toast.error('Reunião salva, mas não sincronizou com o Google: ' + saved.googleSyncError)
      else toast.success(meeting ? 'Reunião atualizada' : 'Reunião criada')
      onSaved(saved, !meeting)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar a reunião')
    } finally {
      setSaving(false)
    }
  }

  async function resync() {
    if (!meeting) return
    setSyncing(true)
    try {
      const saved = await calendarApi.syncMeeting(meeting.id)
      if (saved.googleSyncError) toast.error(saved.googleSyncError)
      else toast.success('Sincronizado com o Google Calendar')
      onSaved(saved, false)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível sincronizar')
    } finally {
      setSyncing(false)
    }
  }

  async function remove() {
    if (!meeting) return
    setDeleting(true)
    try {
      await calendarApi.deleteMeeting(meeting.id)
      toast.success('Reunião excluída')
      setConfirmDelete(false)
      onDeleted()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={editing ? 'Reunião' : 'Nova reunião'}
        size="lg"
        footer={
          <>
            {editing && <Button variant="danger" className="mr-auto" onClick={() => setConfirmDelete(true)} disabled={saving}>Excluir</Button>}
            <Button variant="secondary" onClick={onClose} disabled={saving}>Fechar</Button>
            <Button onClick={() => void save()} loading={saving} disabled={!valid}>{editing ? 'Salvar' : 'Criar reunião'}</Button>
          </>
        }
      >
        {meeting && (
          <div className="mb-5 rounded-xl border border-border bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-sm font-bold text-fg flex items-center gap-2"><Video size={16} className="text-fg-muted" /> Mensagem para o cliente</p>
              <div className="flex flex-wrap gap-2">
                {meeting.meetLink && (
                  <a href={safeHref(meeting.meetLink)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-border bg-surface text-[13px] italic font-semibold text-fg hover:bg-surface-hover">
                    <ExternalLink size={14} /> Abrir o Meet
                  </a>
                )}
                <Button size="sm" onClick={() => void copyText(meeting.clientMessage, 'Mensagem copiada. É só colar no WhatsApp do cliente.')}>
                  <Copy size={14} />Copiar mensagem do cliente
                </Button>
              </div>
            </div>
            <textarea readOnly value={meeting.clientMessage} rows={9} className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg resize-none focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-orange-400/30" aria-label="Mensagem para o cliente" />
            {!meeting.meetLink && (
              <p className="text-xs text-fg-muted mt-2">
                {meeting.ownerGoogleConnected
                  ? 'O link do Meet ainda não foi gerado. Use "Sincronizar de novo" abaixo.'
                  : 'Esta reunião não tem link: o responsável precisa conectar o Google Calendar (Minha conta) ou você pode colar um link no campo abaixo.'}
              </p>
            )}
            {meeting.googleSyncError && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-tone-red-bg text-tone-red-fg text-xs px-3 py-2">
                <span>Falha ao sincronizar com o Google: {meeting.googleSyncError}</span>
                <Button size="sm" variant="secondary" onClick={() => void resync()} loading={syncing}><RefreshCw size={13} />Sincronizar de novo</Button>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-3"><Input label="Título *" placeholder="Ex.: Apresentação do sistema" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <Input label="Data *" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Input label="Início *" type="time" value={start} onChange={(e) => changeStart(e.target.value)} />
          <Input label="Fim *" type="time" value={end} error={end <= start ? 'Depois do início' : undefined} onChange={(e) => setEnd(e.target.value)} />

          {canAssign ? (
            <div className="sm:col-span-3">
              <Select label="Responsável" value={ownerId} onChange={(e) => setOwnerId(e.target.value)} options={users.map((u) => ({ value: u.id, label: u.name + (u.googleConnected ? '' : ' (sem Google)') }))} />
            </div>
          ) : null}

          <div className="sm:col-span-3"><Select label="Vincular a um lead do funil" value={leadId} onChange={(e) => pickLead(e.target.value)} options={leadOptions} /></div>
          <div className="sm:col-span-3"><Input label="Nome do cliente *" value={clientName} onChange={(e) => setClientName(e.target.value)} /></div>
          <div className="sm:col-span-1"><Input label="Telefone / WhatsApp" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} /></div>
          <div className="sm:col-span-2"><Input label="E-mail (recebe o convite do Google)" type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} /></div>

          {!ownerHasGoogle && (
            <div className="sm:col-span-3"><Input label="Link da reunião (opcional, sem Google conectado)" placeholder="https://meet.google.com/..." value={meetLink} onChange={(e) => setMeetLink(e.target.value)} /></div>
          )}
          {editing && (
            <div className="sm:col-span-3">
              <Select label="Situação" value={status} onChange={(e) => setStatus(e.target.value as MeetingStatus)} options={(Object.keys(MEETING_STATUS_LABEL) as MeetingStatus[]).map((s) => ({ value: s, label: MEETING_STATUS_LABEL[s] }))} />
            </div>
          )}
          <div className="sm:col-span-3"><Textarea label="Observações" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title="Excluir reunião"
        message={`Excluir a reunião "${meeting?.title ?? ''}"? O evento também é removido do Google Calendar.`}
        confirmLabel="Excluir"
        loading={deleting}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => void remove()}
      />
    </>
  )
}
