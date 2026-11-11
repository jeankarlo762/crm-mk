import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '../shared/config/database'
import { httpError } from '../shared/http/errors'
import { audit } from '../shared/audit'
import { assertActiveUser } from '../shared/http/validation'
import {
  createTicketSchema, inboundMessageSchema, inboundTicketSchema, listTicketsQuerySchema, sendMessageSchema,
  updateTicketSchema, TICKET_STATUS, type TicketStatus,
} from '../schemas/support.schema'

type CreateInput = z.infer<typeof createTicketSchema>
type UpdateInput = z.infer<typeof updateTicketSchema>
type MessageInput = z.infer<typeof sendMessageSchema>
type ListQuery = z.infer<typeof listTicketsQuerySchema>
type InboundTicket = z.infer<typeof inboundTicketSchema>
type InboundMessage = z.infer<typeof inboundMessageSchema>

const ticketInclude = {
  customer: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  _count: { select: { messages: true } },
} satisfies Prisma.SupportTicketInclude

// A listagem nunca devolve o anexo (pode ter 2 MB por ticket); só o detalhe.
const listSelect = {
  id: true, customerId: true, customerName: true, contactName: true, contactEmail: true, contactPhone: true,
  title: true, category: true, priority: true, status: true, source: true, externalId: true, attachmentName: true,
  assigneeId: true, createdById: true, firstReplyAt: true, resolvedAt: true, closedAt: true, createdAt: true, updatedAt: true,
  ...ticketInclude,
} satisfies Prisma.SupportTicketSelect

/** Datas de marco que mudam junto com o status. */
function statusTimestamps(status: TicketStatus): Prisma.SupportTicketUpdateInput {
  if (status === 'RESOLVED') return { resolvedAt: new Date() }
  if (status === 'CLOSED') return { closedAt: new Date() }
  return { resolvedAt: null, closedAt: null }
}

export async function listTickets(q: ListQuery) {
  const where: Prisma.SupportTicketWhereInput = {
    ...(q.status && { status: q.status }),
    ...(q.customerId && { customerId: q.customerId }),
    ...(q.priority && { priority: q.priority }),
    ...(q.assigneeId && { assigneeId: q.assigneeId === 'none' ? null : q.assigneeId }),
    ...(q.q && {
      OR: [
        { title: { contains: q.q, mode: 'insensitive' } },
        { customerName: { contains: q.q, mode: 'insensitive' } },
        { contactName: { contains: q.q, mode: 'insensitive' } },
        { contactEmail: { contains: q.q, mode: 'insensitive' } },
        { customer: { name: { contains: q.q, mode: 'insensitive' } } },
      ],
    }),
  }
  const [tickets, total] = await Promise.all([
    prisma.supportTicket.findMany({
      where, select: listSelect, orderBy: [{ updatedAt: 'desc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize,
    }),
    prisma.supportTicket.count({ where }),
  ])
  return { tickets, total, page: q.page, pageSize: q.pageSize, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) }
}

/** Contagem por status (cartões da tela) numa consulta só. */
export async function summary() {
  const rows = await prisma.supportTicket.groupBy({ by: ['status'], _count: { _all: true } })
  const byStatus = Object.fromEntries(TICKET_STATUS.map((s) => [s, 0])) as Record<TicketStatus, number>
  for (const r of rows) byStatus[r.status as TicketStatus] = r._count._all
  const unassignedOpen = await prisma.supportTicket.count({ where: { assigneeId: null, status: { in: ['OPEN', 'IN_PROGRESS'] } } })
  return { byStatus, unassignedOpen }
}

export async function getTicket(id: string) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id }, include: ticketInclude })
  if (!ticket) throw httpError(404, 'Ticket não encontrado')
  return ticket
}

export async function createTicket(input: CreateInput, userId: string) {
  let customerName = input.customerName ?? null
  if (input.customerId) {
    const customer = await prisma.customer.findUnique({ where: { id: input.customerId }, select: { name: true, contactName: true, email: true, phone: true } })
    if (!customer) throw httpError(400, 'Cliente não encontrado')
    customerName = customerName ?? customer.name
    input.contactName = input.contactName ?? customer.contactName
    input.contactEmail = input.contactEmail ?? customer.email
    input.contactPhone = input.contactPhone ?? customer.phone
  }
  if (input.assigneeId) await assertActiveUser(input.assigneeId)
  const ticket = await prisma.supportTicket.create({
    data: {
      customerId: input.customerId ?? null,
      customerName,
      contactName: input.contactName ?? null,
      contactEmail: input.contactEmail ?? null,
      contactPhone: input.contactPhone ?? null,
      title: input.title,
      description: input.description,
      category: input.category ?? null,
      priority: input.priority,
      assigneeId: input.assigneeId ?? null,
      createdById: userId,
      source: 'MANUAL',
      attachmentBase64: input.attachmentBase64 ?? null,
      attachmentName: input.attachmentName ?? null,
    },
    include: ticketInclude,
  })
  audit('support.ticket_created', { ticketId: ticket.id, by: userId, customerId: ticket.customerId })
  return ticket
}

export async function updateTicket(id: string, input: UpdateInput, userId: string) {
  const current = await prisma.supportTicket.findUnique({ where: { id }, select: { status: true } })
  if (!current) throw httpError(404, 'Ticket não encontrado')
  if (input.assigneeId) await assertActiveUser(input.assigneeId)
  if (input.customerId) {
    const c = await prisma.customer.findUnique({ where: { id: input.customerId }, select: { id: true } })
    if (!c) throw httpError(400, 'Cliente não encontrado')
  }
  const data: Prisma.SupportTicketUpdateInput = {
    ...(input.title !== undefined && { title: input.title }),
    ...(input.priority !== undefined && { priority: input.priority }),
    ...(input.category !== undefined && { category: input.category }),
    ...(input.assigneeId !== undefined && { assignee: input.assigneeId ? { connect: { id: input.assigneeId } } : { disconnect: true } }),
    ...(input.customerId !== undefined && { customer: input.customerId ? { connect: { id: input.customerId } } : { disconnect: true } }),
    ...(input.status !== undefined && input.status !== current.status && { status: input.status, ...statusTimestamps(input.status) }),
  }
  const ticket = await prisma.supportTicket.update({ where: { id }, data, include: ticketInclude })
  if (input.status && input.status !== current.status) {
    await prisma.supportTicketMessage.create({
      data: { ticketId: id, authorType: 'SYSTEM', authorUserId: userId, body: `Status alterado: ${current.status} → ${input.status}`, internal: true },
    })
    audit('support.ticket_status', { ticketId: id, from: current.status, to: input.status, by: userId })
  }
  return ticket
}

export async function deleteTicket(id: string, userId: string) {
  const t = await prisma.supportTicket.findUnique({ where: { id }, select: { id: true } })
  if (!t) throw httpError(404, 'Ticket não encontrado')
  await prisma.supportTicket.delete({ where: { id } })
  audit('support.ticket_deleted', { ticketId: id, by: userId })
}

export function listMessages(ticketId: string, opts: { includeInternal: boolean }) {
  return prisma.supportTicketMessage.findMany({
    where: { ticketId, ...(opts.includeInternal ? {} : { internal: false }) },
    orderBy: { createdAt: 'asc' },
    include: { authorUser: { select: { id: true, name: true } } },
  })
}

/** Resposta da equipe. Primeira resposta pública em ticket OPEN leva para IN_PROGRESS. */
export async function addStaffMessage(ticketId: string, input: MessageInput, user: { id: string; name: string }) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId }, select: { status: true, firstReplyAt: true } })
  if (!ticket) throw httpError(404, 'Ticket não encontrado')
  const message = await prisma.supportTicketMessage.create({
    data: {
      ticketId, authorType: 'STAFF', authorName: user.name, authorUserId: user.id, body: input.body, internal: input.internal,
      attachmentBase64: input.attachmentBase64 ?? null, attachmentName: input.attachmentName ?? null,
    },
    include: { authorUser: { select: { id: true, name: true } } },
  })
  if (!input.internal) {
    await prisma.supportTicket.update({
      where: { id: ticketId },
      data: {
        ...(ticket.firstReplyAt ? {} : { firstReplyAt: new Date() }),
        ...(ticket.status === 'OPEN' ? { status: 'IN_PROGRESS' } : {}),
        updatedAt: new Date(),
      },
    })
  }
  return message
}

/** Mensagem do cliente (vinda do ArenaHub). Ticket resolvido/fechado reabre. */
async function addCustomerMessage(ticketId: string, data: { authorName: string | null; body: string; attachmentBase64?: string | null; attachmentName?: string | null; externalId?: string; createdAt?: Date }) {
  const message = await prisma.supportTicketMessage.create({
    data: {
      ticketId, authorType: 'CUSTOMER', authorName: data.authorName, body: data.body,
      attachmentBase64: data.attachmentBase64 ?? null, attachmentName: data.attachmentName ?? null,
      externalId: data.externalId ?? null, ...(data.createdAt && { createdAt: data.createdAt }),
    },
  })
  const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId }, select: { status: true } })
  if (ticket && (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED' || ticket.status === 'WAITING_CUSTOMER')) {
    await prisma.supportTicket.update({ where: { id: ticketId }, data: { status: 'OPEN', resolvedAt: null, closedAt: null } })
  } else {
    await prisma.supportTicket.update({ where: { id: ticketId }, data: { updatedAt: new Date() } })
  }
  return message
}

// ── Entrada do ArenaHub ──────────────────────────────────────────────────────

/** Ticket aberto por uma arena no ArenaHub. Idempotente por externalId. */
export async function inboundTicket(input: InboundTicket) {
  const existing = await prisma.supportTicket.findUnique({ where: { externalId: input.externalId }, select: { id: true } })
  if (existing) return { id: existing.id, created: false }
  const customer = input.externalTenantId
    ? await prisma.customer.findUnique({ where: { arenahubTenantId: input.externalTenantId }, select: { id: true, name: true } })
    : null
  const ticket = await prisma.supportTicket.create({
    data: {
      externalId: input.externalId,
      externalTenantId: input.externalTenantId ?? null,
      customerId: customer?.id ?? null,
      customerName: customer?.name ?? input.tenantName ?? null,
      contactName: input.userName ?? null,
      contactEmail: input.userEmail ?? null,
      title: input.title,
      description: input.description,
      source: 'ARENAHUB',
      // Ticket já resolvido/fechado na origem não pode entrar na fila como novo.
      ...(input.status && { status: input.status }),
      ...(input.status === 'RESOLVED' && { resolvedAt: new Date() }),
      ...(input.status === 'CLOSED' && { closedAt: new Date() }),
      attachmentBase64: input.attachmentBase64 ?? null,
      attachmentName: input.attachmentName ?? null,
      ...(input.createdAt && { createdAt: new Date(input.createdAt) }),
    },
    select: { id: true },
  })
  audit('support.ticket_inbound', { ticketId: ticket.id, externalId: input.externalId, customerId: customer?.id ?? null })
  return { id: ticket.id, created: true }
}

/** Mensagem da arena num ticket já existente (por externalId do ticket). Idempotente por externalId da mensagem. */
export async function inboundMessage(ticketExternalId: string, input: InboundMessage) {
  const ticket = await prisma.supportTicket.findUnique({ where: { externalId: ticketExternalId }, select: { id: true } })
  if (!ticket) throw httpError(404, 'Ticket não encontrado')
  const dup = await prisma.supportTicketMessage.findUnique({ where: { externalId: input.externalId }, select: { id: true } })
  if (dup) return { id: dup.id, created: false }
  const m = await addCustomerMessage(ticket.id, {
    authorName: input.authorName ?? null, body: input.body, attachmentBase64: input.attachmentBase64, attachmentName: input.attachmentName,
    externalId: input.externalId, createdAt: input.createdAt ? new Date(input.createdAt) : undefined,
  })
  return { id: m.id, created: true }
}

/** Respostas públicas da equipe, para o ArenaHub mostrar à arena (notas internas nunca saem). */
export async function outboundMessages(ticketExternalId: string) {
  const ticket = await prisma.supportTicket.findUnique({ where: { externalId: ticketExternalId }, select: { id: true, status: true } })
  if (!ticket) throw httpError(404, 'Ticket não encontrado')
  const messages = await prisma.supportTicketMessage.findMany({
    where: { ticketId: ticket.id, internal: false, authorType: { in: ['STAFF', 'CUSTOMER'] } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, externalId: true, authorType: true, authorName: true, body: true, attachmentBase64: true, attachmentName: true, createdAt: true },
  })
  return { status: ticket.status, messages }
}
