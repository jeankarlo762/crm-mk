import api from './axios'
import type { UserRef } from '../types'

export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'WAITING_CUSTOMER' | 'RESOLVED' | 'CLOSED'
export type TicketPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'
export type TicketSource = 'MANUAL' | 'ARENAHUB' | 'IMPORT'

export const TICKET_STATUS: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED']
export const STATUS_LABEL: Record<TicketStatus, string> = {
  OPEN: 'Aberto', IN_PROGRESS: 'Em andamento', WAITING_CUSTOMER: 'Aguardando cliente', RESOLVED: 'Resolvido', CLOSED: 'Fechado',
}
export const TICKET_PRIORITY: TicketPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT']
export const PRIORITY_LABEL: Record<TicketPriority, string> = { LOW: 'Baixa', NORMAL: 'Normal', HIGH: 'Alta', URGENT: 'Urgente' }
export const SOURCE_LABEL: Record<TicketSource, string> = { MANUAL: 'Equipe', ARENAHUB: 'ArenaHub', IMPORT: 'Importado' }

export interface Ticket {
  id: string
  customerId: string | null
  customer: UserRef | null
  customerName: string | null
  contactName: string | null
  contactEmail: string | null
  contactPhone: string | null
  title: string
  category: string | null
  priority: TicketPriority
  status: TicketStatus
  source: TicketSource
  externalId: string | null
  attachmentName: string | null
  assigneeId: string | null
  assignee: UserRef | null
  createdById: string | null
  createdBy: UserRef | null
  firstReplyAt: string | null
  resolvedAt: string | null
  closedAt: string | null
  createdAt: string
  updatedAt: string
  _count: { messages: number }
}

export interface TicketDetail extends Ticket {
  description: string
  attachmentBase64: string | null
}

export interface TicketMessage {
  id: string
  ticketId: string
  authorType: 'CUSTOMER' | 'STAFF' | 'SYSTEM'
  authorName: string | null
  authorUserId: string | null
  authorUser: UserRef | null
  body: string
  internal: boolean
  attachmentBase64: string | null
  attachmentName: string | null
  createdAt: string
}

export interface TicketListResponse { tickets: Ticket[]; total: number; page: number; pageSize: number; totalPages: number }
export interface TicketSummary { byStatus: Record<TicketStatus, number>; unassignedOpen: number }

export interface TicketFilters {
  status?: TicketStatus | ''
  customerId?: string
  assigneeId?: string | 'none' | ''
  priority?: TicketPriority | ''
  q?: string
  page?: number
  pageSize?: number
}

export async function listTickets(f: TicketFilters = {}): Promise<TicketListResponse> {
  const params: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '') params[k] = v as string | number
  const { data } = await api.get<TicketListResponse>('/support/tickets', { params })
  return data
}

export async function getSummary(): Promise<TicketSummary> {
  const { data } = await api.get<TicketSummary>('/support/tickets/summary')
  return data
}

export interface CreateTicketInput {
  customerId?: string | null
  customerName?: string | null
  contactName?: string | null
  contactEmail?: string | null
  contactPhone?: string | null
  title: string
  description: string
  category?: string | null
  priority?: TicketPriority
  assigneeId?: string | null
  attachmentBase64?: string | null
  attachmentName?: string | null
}

export async function createTicket(input: CreateTicketInput): Promise<TicketDetail> {
  const { data } = await api.post<TicketDetail>('/support/tickets', input)
  return data
}

export async function getTicket(id: string): Promise<TicketDetail> {
  const { data } = await api.get<TicketDetail>(`/support/tickets/${id}`)
  return data
}

export async function updateTicket(
  id: string,
  input: { title?: string; status?: TicketStatus; priority?: TicketPriority; category?: string | null; assigneeId?: string | null; customerId?: string | null },
): Promise<TicketDetail> {
  const { data } = await api.patch<TicketDetail>(`/support/tickets/${id}`, input)
  return data
}

export async function deleteTicket(id: string): Promise<void> {
  await api.delete(`/support/tickets/${id}`)
}

export async function listMessages(id: string): Promise<TicketMessage[]> {
  const { data } = await api.get<TicketMessage[]>(`/support/tickets/${id}/messages`)
  return data
}

export async function sendMessage(
  id: string,
  input: { body: string; internal?: boolean; attachmentBase64?: string | null; attachmentName?: string | null },
): Promise<TicketMessage> {
  const { data } = await api.post<TicketMessage>(`/support/tickets/${id}/messages`, input)
  return data
}
