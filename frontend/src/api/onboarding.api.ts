import axios from 'axios'
import api from './axios'

export type OnboardingStage = 'CADASTRO' | 'CONTRATO' | 'BRIEFING_CONFIG' | 'CONFIGURACAO' | 'CONFIG_CONCLUIDA' | 'ENTREGA' | 'ATIVO'
export const ONBOARDING_STAGES: OnboardingStage[] = ['CADASTRO', 'CONTRATO', 'BRIEFING_CONFIG', 'CONFIGURACAO', 'CONFIG_CONCLUIDA', 'ENTREGA', 'ATIVO']
export const ONBOARDING_LABEL: Record<OnboardingStage, string> = {
  CADASTRO: 'Cadastro',
  CONTRATO: 'Contrato',
  BRIEFING_CONFIG: 'Briefing de configuração',
  CONFIGURACAO: 'Configuração em andamento',
  CONFIG_CONCLUIDA: 'Configuração concluída',
  ENTREGA: 'Entrega',
  ATIVO: 'Ativo',
}

export type ContractState = 'NONE' | 'DRAFT' | 'SENT' | 'SIGNED' | 'CANCELLED'
export const CONTRACT_STATE_LABEL: Record<ContractState, string> = {
  NONE: 'Sem contrato', DRAFT: 'Contrato em rascunho', SENT: 'Aguardando assinatura', SIGNED: 'Contrato assinado', CANCELLED: 'Contrato cancelado',
}

export type BriefingType = 'CADASTRO' | 'CONFIGURACAO'
export const BRIEFING_TYPE_LABEL: Record<BriefingType, string> = { CADASTRO: 'Cadastro', CONFIGURACAO: 'Configuração' }

export interface BriefingStatus { status: 'PENDING' | 'SUBMITTED'; token: string; sentAt: string; submittedAt: string | null }

export interface OnboardingCard {
  id: string
  name: string
  contactName: string | null
  email: string | null
  phone: string | null
  mrrValue: number
  stage: OnboardingStage
  stageChangedAt: string
  scheduledDeliveryAt: string | null
  deliveryMeetLink: string | null
  deliveredAt: string | null
  provisionedAt: string | null
  provisionError: string | null
  hasArena: boolean
  contractState: ContractState
  cadastroBriefing: BriefingStatus | null
  configBriefing: BriefingStatus | null
  owner: { id: string; name: string } | null
}

export interface BriefingRequest {
  id: string
  customerId: string
  type: BriefingType
  token: string
  status: 'PENDING' | 'SUBMITTED'
  sentAt: string
  submittedAt: string | null
  answers: Record<string, unknown> | null
  templateSnapshot: { name: string; fields: BriefingField[] }
}

export type FieldType =
  | 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'SELECT' | 'MULTISELECT' | 'BOOLEAN' | 'DATE'
  | 'BUSINESS_INFO' | 'COURTS_LIST' | 'BUSINESS_HOURS' | 'PAYMENT_FEES' | 'BAR_CATEGORIES' | 'BAR_PRODUCTS' | 'TIME_PERIODS' | 'COUPONS' | 'USERS' | 'PUBLIC_SLUG'

export interface BriefingField {
  id: string
  label: string
  helpText?: string | null
  fieldType: FieldType
  options?: string[]
  required: boolean
}

export interface BriefingTemplate { id: string; type: BriefingType; name: string; active: boolean; fields: BriefingField[]; createdAt: string; updatedAt: string }
export interface BriefingTemplateInput { type: BriefingType; name: string; active: boolean; fields: BriefingField[] }

export interface Credential { name: string; email: string; password: string }

export const getBoard = () => api.get<OnboardingCard[]>('/support/onboarding').then((r) => r.data)
export const moveStage = (id: string, stage: OnboardingStage) => api.patch(`/support/onboarding/${id}/stage`, { stage }).then((r) => r.data)
export const scheduleDelivery = (id: string, scheduledDeliveryAt: string, deliveryMeetLink: string | null) =>
  api.patch(`/support/onboarding/${id}/delivery`, { scheduledDeliveryAt, deliveryMeetLink }).then((r) => r.data)
export const provision = (id: string) => api.post<{ tenantId: string }>(`/support/onboarding/${id}/provision`).then((r) => r.data)
export const getCredentials = (id: string) => api.get<Credential[]>(`/support/onboarding/${id}/credentials`).then((r) => r.data)
export const listBriefings = (id: string) => api.get<BriefingRequest[]>(`/support/onboarding/${id}/briefings`).then((r) => r.data)
export const sendBriefing = (id: string, type: BriefingType, resend = false) => api.post<BriefingRequest>(`/support/onboarding/${id}/briefings`, resend ? { type, resend: true } : { type }).then((r) => r.data)

export const listTemplates = () => api.get<BriefingTemplate[]>('/support/briefing-templates').then((r) => r.data)
export const createTemplate = (b: BriefingTemplateInput) => api.post<BriefingTemplate>('/support/briefing-templates', b).then((r) => r.data)
export const updateTemplate = (id: string, b: Partial<Omit<BriefingTemplateInput, 'type'>>) => api.patch<BriefingTemplate>(`/support/briefing-templates/${id}`, b).then((r) => r.data)
export const deleteTemplate = (id: string) => api.delete(`/support/briefing-templates/${id}`).then((r) => r.data)

/** Link público que o cliente abre (sem login). */
export const briefingLink = (token: string) => `${window.location.origin}/briefing/${token}`

// Página pública: sem o interceptor de login (um 401 aqui não pode mandar o cliente ao /login).
const publicApi = axios.create({ baseURL: api.defaults.baseURL, headers: { 'Content-Type': 'application/json' } })
export interface PublicBriefing { type: BriefingType; status: 'PENDING' | 'SUBMITTED'; name: string; fields: BriefingField[]; customerName: string; answers: Record<string, unknown> | null; step: number | null; draftSavedAt?: string | null }
export const getPublicBriefing = (token: string) => publicApi.get<PublicBriefing>(`/public/briefing/${token}`).then((r) => r.data)
export const submitPublicBriefing = (token: string, answers: Record<string, unknown>) => publicApi.post(`/public/briefing/${token}`, answers).then((r) => r.data)

/** Rascunho (salvamento automático). `step` = índice (base 0) da etapa atual do wizard. */
export const saveBriefingDraft = (token: string, answers: Record<string, unknown>, step: number) =>
  publicApi.put(`/public/briefing/${token}/draft`, { answers, step }).then((r) => r.data)

/** Versão para saída da página (fetch com keepalive). Retorna false se nem foi possível disparar. */
export function saveBriefingDraftKeepalive(token: string, answers: Record<string, unknown>, step: number): boolean {
  try {
    const base = String(api.defaults.baseURL ?? '').replace(/\/$/, '')
    void fetch(`${base}/public/briefing/${encodeURIComponent(token)}/draft`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers, step }),
      keepalive: true,
    }).catch(() => undefined)
    return true
  } catch {
    return false
  }
}
