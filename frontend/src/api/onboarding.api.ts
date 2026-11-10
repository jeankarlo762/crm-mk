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

// Produto (linha de serviço) do cliente. ArenaHub > Clientes só lista MK_ARENA.
export type ProductLine = 'MK_ARENA' | 'MK_CORE' | 'MK_GROWTH' | 'OUTROS'
export const PRODUCT_LINE_LABEL: Record<ProductLine, string> = { MK_ARENA: 'MK Arena (ArenaHub)', MK_CORE: 'MK Core', MK_GROWTH: 'MK Growth', OUTROS: 'Outros' }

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
  /** "Provisionando..." há tempo demais, sem erro nem conclusão: a execução morreu (dá para tentar de novo). */
  provisionStale?: boolean
  hasArena: boolean
  /** Chamada ao ArenaHub em andamento agora. */
  provisioning: boolean
  contractState: ContractState
  cadastroBriefing: BriefingStatus | null
  configBriefing: BriefingStatus | null
  owner: { id: string; name: string } | null
  /** Produto que vale para o cliente (definido à mão ou deduzido); null = não identificado. */
  productLine: ProductLine | null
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
/** Testa endereço, rota e chave da integração com o ArenaHub, sem criar nada. */
export const checkProvisionConnection = () => api.post<{ ok: boolean; message: string }>('/support/onboarding/provision-check').then((r) => r.data)
export const provision = (id: string) => api.post<{ tenantId: string }>(`/support/onboarding/${id}/provision`).then((r) => r.data)
export const getCredentials = (id: string) => api.get<Credential[]>(`/support/onboarding/${id}/credentials`).then((r) => r.data)
export const listBriefings = (id: string) => api.get<BriefingRequest[]>(`/support/onboarding/${id}/briefings`).then((r) => r.data)
export const sendBriefing = (id: string, type: BriefingType, resend = false) => api.post<BriefingRequest>(`/support/onboarding/${id}/briefings`, resend ? { type, resend: true } : { type }).then((r) => r.data)

/** Equipe edita/preenche as respostas do briefing (mesma validação do link público). Pendente vira respondido. */
export const saveBriefingAnswers = (id: string, type: BriefingType, answers: Record<string, unknown>) =>
  api.put<{ id: string; status: 'SUBMITTED'; submittedAt: string }>(`/support/onboarding/${id}/briefings/${type}/answers`, { answers }).then((r) => r.data)

// ── Visão geral do cliente ──
export interface OverviewBriefing {
  id: string
  type: BriefingType
  status: 'PENDING' | 'SUBMITTED'
  token: string
  sentAt: string
  submittedAt: string | null
  name: string
  fields: BriefingField[]
  answers: Record<string, unknown> | null
}

export interface CustomerOverview {
  id: string
  name: string
  contactName: string | null
  email: string | null
  phone: string | null
  document: string | null
  notes: string | null
  mrrValue: number
  setupFee: number
  active: boolean
  churnedAt: string | null
  archivedAt: string | null
  archiveReason: string | null
  createdAt: string
  arenahubTenantId: string | null
  /** Produto definido pela equipe; null = automático. */
  productLine: ProductLine | null
  /** Produto que vale de fato (o definido ou o deduzido); null = não identificado. */
  resolvedProductLine: ProductLine | null
  onboardingStage: OnboardingStage
  onboardingStageChangedAt: string
  scheduledDeliveryAt: string | null
  deliveryMeetLink: string | null
  deliveredAt: string | null
  provisionedAt: string | null
  provisionError: string | null
  lead: { id: string; source: string | null; segment: string | null; city: string | null; state: string | null; owner: { id: string; name: string } | null } | null
  contracts: { id: string; title: string; status: 'DRAFT' | 'SENT' | 'SIGNED' | 'CANCELLED'; monthlyValue: number; setupFee: number; signedAt: string | null; createdAt: string; signUrl: string | null; signedPdfUrl: string | null }[]
  tickets: { id: string; title: string; status: string; priority: string; createdAt: string }[]
  openTickets: number
  cadastroBriefing: OverviewBriefing | null
  configBriefing: OverviewBriefing | null
}

export const getCustomerOverview = (id: string) => api.get<CustomerOverview>(`/support/customers/${id}/overview`).then((r) => r.data)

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
