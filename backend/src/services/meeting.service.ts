import { Prisma } from '@prisma/client'
import { prisma } from '../shared/config/database'
import { httpError } from '../shared/http/errors'
import { effectiveColor } from '../utils/user-color'
import {
  MEETING_TZ, connectedUserIds, createEvent, deleteEvent, getConnection, isGoogleConfigured, updateEvent, type EventInput,
} from './google-calendar.service'

export const MEETING_STATUSES = ['SCHEDULED', 'DONE', 'NO_SHOW', 'CANCELLED'] as const
export type MeetingStatus = (typeof MEETING_STATUSES)[number]

export interface Actor { id: string; role: string }
const isRestricted = (a: Actor) => a.role === 'SELLER'

const include = {
  owner: { select: { id: true, name: true, color: true } },
  lead: { select: { id: true, name: true } },
} satisfies Prisma.MeetingInclude
type MeetingRow = Prisma.MeetingGetPayload<{ include: typeof include }>

// ── Mensagem padrão para o cliente ───────────────────────────────────────────

const dateFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: MEETING_TZ, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: MEETING_TZ, hour: '2-digit', minute: '2-digit' })

/** Mensagem pronta para colar no WhatsApp com a data, o horário e o link da reunião. */
export function buildClientMessage(m: { clientName: string; startsAt: Date; meetLink?: string | null; ownerName?: string | null }): string {
  const first = m.clientName.trim().split(/\s+/)[0] || 'tudo bem'
  return [
    `Olá, ${first}! Tudo bem?`,
    '',
    'Confirmando nossa reunião com o Grupo MK:',
    `📅 ${dateFmt.format(m.startsAt)}`,
    `🕒 ${timeFmt.format(m.startsAt)} (horário de Brasília)`,
    m.meetLink ? `🔗 Link da reunião (Google Meet): ${m.meetLink}` : '🔗 O link da reunião será enviado em breve.',
    '',
    'Se tiver qualquer imprevisto, é só me avisar por aqui. Até lá!',
    m.ownerName ? `— ${m.ownerName}, Grupo MK` : '— Grupo MK',
  ].join('\n')
}

async function serialize(rows: MeetingRow[]) {
  const connected = await connectedUserIds([...new Set(rows.map((r) => r.ownerId).filter((x): x is string => !!x))])
  return rows.map((m) => ({
    id: m.id, title: m.title, startsAt: m.startsAt, endsAt: m.endsAt, status: m.status,
    clientName: m.clientName, clientPhone: m.clientPhone, clientEmail: m.clientEmail, notes: m.notes,
    meetLink: m.meetLink, googleSynced: !!m.googleEventId, googleSyncError: m.googleSyncError,
    owner: m.owner ? { id: m.owner.id, name: m.owner.name, color: effectiveColor(m.owner) } : null,
    ownerGoogleConnected: !!m.ownerId && connected.has(m.ownerId),
    lead: m.lead,
    clientMessage: buildClientMessage({ clientName: m.clientName, startsAt: m.startsAt, meetLink: m.meetLink, ownerName: m.owner?.name }),
    createdAt: m.createdAt,
  }))
}
export type MeetingDto = Awaited<ReturnType<typeof serialize>>[number]

const one = async (id: string) => {
  const row = await prisma.meeting.findUniqueOrThrow({ where: { id }, include })
  return (await serialize([row]))[0]
}

// ── Sincronização com o Google Calendar ──────────────────────────────────────

const toEvent = (m: { id: string; title: string; startsAt: Date; endsAt: Date; clientName: string; clientPhone: string | null; clientEmail: string | null; notes: string | null }): EventInput => m

/**
 * Leva a reunião para o calendário Google do responsável (cria, atualiza ou apaga) e grava o link do Meet.
 * Nunca lança: qualquer falha vira `googleSyncError` na própria reunião (dá para tentar de novo).
 */
export async function syncMeeting(id: string, previous?: { ownerId: string | null; googleEventId: string | null }): Promise<void> {
  if (!(await isGoogleConfigured())) return
  const m = await prisma.meeting.findUnique({ where: { id } })
  if (!m) return
  const save = (data: Prisma.MeetingUpdateInput) => prisma.meeting.update({ where: { id }, data })
  try {
    let eventId = m.googleEventId
    // Mudou o responsável: o evento sai do calendário do anterior e nasce no do novo.
    if (previous?.googleEventId && previous.ownerId && previous.ownerId !== m.ownerId) {
      await deleteEvent(previous.ownerId, previous.googleEventId).catch(() => undefined)
      eventId = null
    }
    if (m.status === 'CANCELLED') {
      if (eventId && m.ownerId) await deleteEvent(m.ownerId, eventId)
      await save({ googleEventId: null, meetLink: null, googleSyncError: null })
      return
    }
    if (!m.ownerId || !(await getConnection(m.ownerId))) {
      await save({ googleEventId: eventId, googleSyncError: null })
      return
    }
    if (!eventId) {
      const r = await createEvent(m.ownerId, toEvent(m))
      await save({ googleEventId: r.eventId, meetLink: r.meetLink ?? m.meetLink, googleSyncError: null })
    } else {
      const r = await updateEvent(m.ownerId, eventId, toEvent(m))
      await save({ googleEventId: eventId, meetLink: r.meetLink ?? m.meetLink, googleSyncError: null })
    }
  } catch (err) {
    await save({ googleSyncError: (err instanceof Error ? err.message : String(err)).slice(0, 300) })
  }
}

// ── CRUD ─────────────────────────────────────────────────────────────────────

export interface MeetingInput {
  title: string
  startsAt: Date
  endsAt: Date
  ownerId?: string | null
  leadId?: string | null
  clientName: string
  clientPhone?: string | null
  clientEmail?: string | null
  notes?: string | null
  meetLink?: string | null
  status?: MeetingStatus
}

async function assertLead(leadId: string | null | undefined, actor: Actor) {
  if (!leadId) return
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { ownerId: true } })
  if (!lead) throw httpError(404, 'Lead não encontrado')
  if (isRestricted(actor) && lead.ownerId !== actor.id) throw httpError(403, 'Esse lead não é seu')
}

async function assertOwner(ownerId: string | null | undefined) {
  if (!ownerId) return
  const u = await prisma.user.findUnique({ where: { id: ownerId }, select: { active: true } })
  if (!u?.active) throw httpError(400, 'Responsável inválido ou inativo')
}

export async function listMeetings(f: { from?: Date; to?: Date; ownerIds?: string[] }, actor: Actor) {
  const where: Prisma.MeetingWhereInput = {
    ...(f.from || f.to ? { startsAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
    ...(isRestricted(actor) ? { ownerId: actor.id } : f.ownerIds?.length ? { ownerId: { in: f.ownerIds } } : {}),
  }
  const rows = await prisma.meeting.findMany({ where, include, orderBy: { startsAt: 'asc' }, take: 1000 })
  return serialize(rows)
}

export async function createMeeting(input: MeetingInput, actor: Actor) {
  const ownerId = isRestricted(actor) ? actor.id : input.ownerId === undefined ? actor.id : input.ownerId
  await assertOwner(ownerId)
  await assertLead(input.leadId, actor)
  const created = await prisma.meeting.create({
    data: {
      title: input.title, startsAt: input.startsAt, endsAt: input.endsAt, ownerId, createdById: actor.id, leadId: input.leadId ?? null,
      clientName: input.clientName, clientPhone: input.clientPhone ?? null, clientEmail: input.clientEmail ?? null,
      notes: input.notes ?? null, meetLink: input.meetLink ?? null, status: input.status ?? 'SCHEDULED',
    },
  })
  await syncMeeting(created.id)
  return one(created.id)
}

async function loadEditable(id: string, actor: Actor) {
  const m = await prisma.meeting.findUnique({ where: { id } })
  if (!m) throw httpError(404, 'Reunião não encontrada')
  if (isRestricted(actor) && m.ownerId !== actor.id) throw httpError(403, 'Essa reunião não é sua')
  return m
}

export async function updateMeeting(id: string, input: Partial<MeetingInput>, actor: Actor) {
  const current = await loadEditable(id, actor)
  const startsAt = input.startsAt ?? current.startsAt
  const endsAt = input.endsAt ?? current.endsAt
  if (endsAt <= startsAt) throw httpError(400, 'O fim da reunião deve ser depois do início')
  if (input.ownerId !== undefined && !isRestricted(actor)) await assertOwner(input.ownerId)
  if (input.leadId !== undefined) await assertLead(input.leadId, actor)
  await prisma.meeting.update({
    where: { id },
    data: {
      ...(input.title !== undefined && { title: input.title }),
      startsAt, endsAt,
      ...(input.ownerId !== undefined && !isRestricted(actor) && { ownerId: input.ownerId }),
      ...(input.leadId !== undefined && { leadId: input.leadId }),
      ...(input.clientName !== undefined && { clientName: input.clientName }),
      ...(input.clientPhone !== undefined && { clientPhone: input.clientPhone }),
      ...(input.clientEmail !== undefined && { clientEmail: input.clientEmail }),
      ...(input.notes !== undefined && { notes: input.notes }),
      ...(input.meetLink !== undefined && { meetLink: input.meetLink }),
      ...(input.status !== undefined && { status: input.status }),
    },
  })
  await syncMeeting(id, { ownerId: current.ownerId, googleEventId: current.googleEventId })
  return one(id)
}

export async function resyncMeeting(id: string, actor: Actor) {
  await loadEditable(id, actor)
  await syncMeeting(id)
  return one(id)
}

export async function deleteMeeting(id: string, actor: Actor) {
  const m = await loadEditable(id, actor)
  if (m.googleEventId && m.ownerId && (await isGoogleConfigured())) await deleteEvent(m.ownerId, m.googleEventId).catch(() => undefined)
  await prisma.meeting.delete({ where: { id } })
}

/** Usuários que aparecem no calendário (com a cor de cada um). Vendedor só vê a si mesmo. */
export async function calendarUsers(actor: Actor) {
  const users = await prisma.user.findMany({
    where: { active: true, ...(isRestricted(actor) ? { id: actor.id } : {}) },
    select: { id: true, name: true, color: true },
    orderBy: { name: 'asc' },
  })
  const connected = await connectedUserIds(users.map((u) => u.id))
  return users.map((u) => ({ id: u.id, name: u.name, color: effectiveColor(u), googleConnected: connected.has(u.id) }))
}
