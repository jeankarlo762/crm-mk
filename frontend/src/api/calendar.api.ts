import api from './axios'

export type MeetingStatus = 'SCHEDULED' | 'DONE' | 'NO_SHOW' | 'CANCELLED'

export const MEETING_STATUS_LABEL: Record<MeetingStatus, string> = {
  SCHEDULED: 'Agendada', DONE: 'Realizada', NO_SHOW: 'Não compareceu', CANCELLED: 'Cancelada',
}

export interface Meeting {
  id: string
  title: string
  startsAt: string
  endsAt: string
  status: MeetingStatus
  clientName: string
  clientPhone: string | null
  clientEmail: string | null
  notes: string | null
  meetLink: string | null
  googleSynced: boolean
  googleSyncError: string | null
  owner: { id: string; name: string; color: string } | null
  ownerGoogleConnected: boolean
  lead: { id: string; name: string } | null
  /** Mensagem padrão pronta para enviar ao cliente (data, hora e link do Meet). */
  clientMessage: string
  createdAt: string
}

export interface MeetingInput {
  title: string
  startsAt: string
  endsAt: string
  ownerId?: string | null
  leadId?: string | null
  clientName: string
  clientPhone?: string | null
  clientEmail?: string | null
  notes?: string | null
  meetLink?: string | null
  status?: MeetingStatus
}

export interface CalendarUser { id: string; name: string; color: string; googleConnected: boolean }
export interface GoogleStatus { configured: boolean; connected: boolean; email: string | null; connectedAt: string | null }

export async function listMeetings(params: { from: string; to: string; ownerIds?: string[] }): Promise<Meeting[]> {
  const { data } = await api.get<Meeting[]>('/calendar/meetings', {
    params: { from: params.from, to: params.to, ...(params.ownerIds?.length ? { ownerIds: params.ownerIds.join(',') } : {}) },
  })
  return data
}
export async function createMeeting(input: MeetingInput): Promise<Meeting> {
  return (await api.post<Meeting>('/calendar/meetings', input)).data
}
export async function updateMeeting(id: string, input: Partial<MeetingInput>): Promise<Meeting> {
  return (await api.patch<Meeting>(`/calendar/meetings/${id}`, input)).data
}
export async function syncMeeting(id: string): Promise<Meeting> {
  return (await api.post<Meeting>(`/calendar/meetings/${id}/sync`)).data
}
export async function deleteMeeting(id: string): Promise<void> {
  await api.delete(`/calendar/meetings/${id}`)
}
export async function listCalendarUsers(): Promise<CalendarUser[]> {
  return (await api.get<CalendarUser[]>('/calendar/users')).data
}
export async function googleStatus(): Promise<GoogleStatus> {
  return (await api.get<GoogleStatus>('/calendar/google/status')).data
}
export async function googleConnectUrl(): Promise<string> {
  return (await api.post<{ url: string }>('/calendar/google/connect')).data.url
}
export async function googleDisconnect(): Promise<void> {
  await api.delete('/calendar/google')
}

// ── Credenciais do Google (Configurações, só ADMIN) ──────────────────────────
export interface GoogleConfigView {
  configured: boolean
  /** Onde estão as credenciais em uso: tela de Configurações (db), variáveis do servidor (env) ou nenhuma. */
  source: 'db' | 'env' | 'none'
  clientId: string
  hasSecret: boolean
  redirectUri: string
  appUrl: string
  suggestedRedirectUri: string
  suggestedAppUrl: string
}
export async function getGoogleConfig(): Promise<GoogleConfigView> {
  return (await api.get<GoogleConfigView>('/calendar/google/config')).data
}
export async function saveGoogleConfig(input: { clientId?: string; clientSecret?: string; redirectUri?: string; appUrl?: string }): Promise<GoogleConfigView> {
  return (await api.put<GoogleConfigView>('/calendar/google/config', input)).data
}
export async function clearGoogleConfig(): Promise<GoogleConfigView> {
  return (await api.delete<GoogleConfigView>('/calendar/google/config')).data
}
