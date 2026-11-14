import api from './axios'
import type { UserRef } from '../types'

// ── Visão geral ──────────────────────────────────────────────────────────────

export interface FinancialOverview {
  totalCustomers: number
  activeCustomers: number
  mrr: number
  arr: number
  averageTicket: number
  setupRevenue: number
  newCustomersInPeriod: number
  churnedInPeriod: number
  contractsByStatus: Record<ContractStatus, number>
  customers: {
    id: string
    name: string
    active: boolean
    mrrValue: number
    setupFee: number
    createdAt: string
    /** Primeira assinatura de contrato: quando passou a contar como cliente. */
    clientSince: string
    churnedAt: string | null
    ownerName: string | null
    signedContracts: number
  }[]
}

export async function getOverview(params: { startDate?: string; endDate?: string }): Promise<FinancialOverview> {
  const { data } = await api.get<FinancialOverview>('/financial/overview', { params })
  return data
}

// ── Contratos ────────────────────────────────────────────────────────────────

export type ContractStatus = 'DRAFT' | 'SENT' | 'SIGNED' | 'CANCELLED'
export const CONTRACT_STATUS: ContractStatus[] = ['DRAFT', 'SENT', 'SIGNED', 'CANCELLED']
export const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = {
  DRAFT: 'Rascunho', SENT: 'Aguardando assinatura', SIGNED: 'Assinado', CANCELLED: 'Cancelado',
}

export type ItemRecurrence = 'MONTHLY' | 'ONE_TIME'
export const RECURRENCE_LABEL: Record<ItemRecurrence, string> = { MONTHLY: 'Mensal', ONE_TIME: 'Único' }

export type ServiceGroup = 'MK_ARENA' | 'MK_CORE' | 'MK_GROWTH' | 'OUTROS'
export const SERVICE_GROUPS: ServiceGroup[] = ['MK_ARENA', 'MK_CORE', 'MK_GROWTH', 'OUTROS']
export const SERVICE_GROUP_LABEL: Record<ServiceGroup, string> = { MK_ARENA: 'MK Arena', MK_CORE: 'MK Core', MK_GROWTH: 'MK Growth', OUTROS: 'Outros' }

/** Linha da tabela de serviços do contrato (o contrato guarda a própria cópia). */
export interface ContractItem {
  name: string
  description?: string | null
  recurrence: ItemRecurrence
  value: number
}

export interface Contract {
  id: string
  customerId: string | null
  customer: UserRef | null
  leadId: string | null
  lead: UserRef | null
  clientName: string
  clientDocument: string | null
  clientEmail: string | null
  clientPhone: string | null
  clientAddress: string | null
  title: string
  serviceObject: string | null
  monthlyValue: number
  setupFee: number
  setupFeeInstallments: number
  items: ContractItem[]
  paymentDay: number | null
  startDate: string | null
  durationMonths: number | null
  bodyText: string | null
  notes: string | null
  status: ContractStatus
  signed: boolean
  signedAt: string | null
  zapsignToken: string | null
  signUrl: string | null
  signedPdfUrl: string | null
  /** Contrato assinado anexado (guardado no CRM e na ficha do cliente). */
  signedDocument: { id: string; fileName: string; size: number; createdAt: string } | null
  createdById: string | null
  createdBy: UserRef | null
  createdAt: string
  updatedAt: string
}

export interface ContractInput {
  customerId?: string | null
  leadId?: string | null
  clientName: string
  clientDocument?: string | null
  clientEmail?: string | null
  clientPhone?: string | null
  clientAddress?: string | null
  title?: string | null
  serviceObject?: string | null
  monthlyValue?: number
  setupFee?: number
  setupFeeInstallments?: number
  items?: ContractItem[] | null
  paymentDay?: number | null
  startDate?: string | null
  durationMonths?: number | null
  bodyText?: string | null
  notes?: string | null
}

export async function listContracts(params: { status?: ContractStatus | ''; customerId?: string; leadId?: string; q?: string } = {}): Promise<Contract[]> {
  const clean: Record<string, string> = {}
  for (const [k, v] of Object.entries(params)) if (v) clean[k] = v
  const { data } = await api.get<Contract[]>('/financial/contracts', { params: clean })
  return data
}

export async function createContract(input: ContractInput): Promise<Contract> {
  const { data } = await api.post<Contract>('/financial/contracts', input)
  return data
}

export async function updateContract(id: string, input: Partial<ContractInput>): Promise<Contract> {
  const { data } = await api.patch<Contract>(`/financial/contracts/${id}`, input)
  return data
}

export async function deleteContract(id: string): Promise<void> {
  await api.delete(`/financial/contracts/${id}`)
}

export async function sendContract(id: string): Promise<Contract> {
  const { data } = await api.post<Contract>(`/financial/contracts/${id}/send`)
  return data
}

export async function markContractSigned(id: string): Promise<Contract> {
  const { data } = await api.post<Contract>(`/financial/contracts/${id}/mark-signed`)
  return data
}

export async function cancelContract(id: string): Promise<Contract> {
  const { data } = await api.post<Contract>(`/financial/contracts/${id}/cancel`)
  return data
}

/** Baixa o PDF gerado do contrato. */
export async function downloadContractPdf(id: string, filename: string): Promise<void> {
  const res = await api.get(`/financial/contracts/${id}/pdf`, { responseType: 'blob' })
  const url = window.URL.createObjectURL(res.data as Blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.URL.revokeObjectURL(url)
}

// ── Dados da CONTRATADA / condições padrão e catálogo de serviços ────────────

export interface ContractSettings {
  id: string
  companyName: string
  companyDocument: string
  companyAddress: string
  companyEmail: string | null
  signatoryName: string | null
  forumCity: string
  forumState: string
  lateFeePercent: number
  monthlyInterestPercent: number
  suspensionAfterDays: number
  adjustmentIndex: string
  slaPercent: number
  supportHours: string
  supportResponseHours: number
  noticeDays: number
  earlyTerminationPercent: number
  dataRetentionDays: number
  updatedAt: string
}

export async function getContractSettings(): Promise<ContractSettings> {
  const { data } = await api.get<ContractSettings>('/financial/contract-settings')
  return data
}
export async function setContractSettings(input: Partial<Omit<ContractSettings, 'id' | 'updatedAt'>>): Promise<ContractSettings> {
  const { data } = await api.put<ContractSettings>('/financial/contract-settings', input)
  return data
}

export interface ContractTemplate {
  title: string
  body: string
  company: { name: string; document: string; address: string; email: string | null; signatoryName: string | null; forum: string }
}
export async function getContractTemplate(): Promise<ContractTemplate> {
  const { data } = await api.get<ContractTemplate>('/financial/contract-template')
  return data
}

/** PDF do modelo atual como Blob (para pré-visualizar ou baixar). */
export async function getContractTemplatePdf(): Promise<Blob> {
  const res = await api.get('/financial/contract-template/pdf', { responseType: 'blob' })
  return res.data as Blob
}

export interface ServiceCatalogItem {
  id: string
  group: ServiceGroup
  name: string
  description: string | null
  recurrence: ItemRecurrence
  defaultValue: number
  active: boolean
  position: number
}

export async function listCatalog(): Promise<ServiceCatalogItem[]> {
  const { data } = await api.get<ServiceCatalogItem[]>('/financial/services')
  return data
}
export async function listCatalogAll(): Promise<ServiceCatalogItem[]> {
  const { data } = await api.get<ServiceCatalogItem[]>('/financial/services/all')
  return data
}
export async function createCatalogItem(input: { group: ServiceGroup; name: string; description?: string | null; recurrence: ItemRecurrence; defaultValue: number }): Promise<ServiceCatalogItem> {
  const { data } = await api.post<ServiceCatalogItem>('/financial/services', input)
  return data
}
export async function updateCatalogItem(id: string, input: Partial<{ group: ServiceGroup; name: string; description: string | null; recurrence: ItemRecurrence; defaultValue: number; active: boolean; position: number }>): Promise<ServiceCatalogItem> {
  const { data } = await api.patch<ServiceCatalogItem>(`/financial/services/${id}`, input)
  return data
}
export async function deleteCatalogItem(id: string): Promise<void> {
  await api.delete(`/financial/services/${id}`)
}

// ── Integrações ──────────────────────────────────────────────────────────────

export interface ZapSignConfig { configured: boolean; sandbox: boolean; active: boolean; webhookSecret: string }
export interface AsaasConfig { configured: boolean; sandbox: boolean; active: boolean }

export async function getZapSignConfig(): Promise<ZapSignConfig> {
  const { data } = await api.get<ZapSignConfig>('/financial/integrations/zapsign')
  return data
}
export async function setZapSignConfig(input: { apiToken?: string; sandbox?: boolean; active?: boolean }): Promise<ZapSignConfig> {
  const { data } = await api.put<ZapSignConfig>('/financial/integrations/zapsign', input)
  return data
}
export async function getAsaasConfig(): Promise<AsaasConfig> {
  const { data } = await api.get<AsaasConfig>('/financial/integrations/asaas')
  return data
}
export async function setAsaasConfig(input: { apiKey?: string; sandbox?: boolean; active?: boolean }): Promise<AsaasConfig> {
  const { data } = await api.put<AsaasConfig>('/financial/integrations/asaas', input)
  return data
}
export async function testAsaas(): Promise<{ ok: boolean }> {
  const { data } = await api.post<{ ok: boolean }>('/financial/integrations/asaas/test')
  return data
}

// ── Subcontas Asaas por cliente ──────────────────────────────────────────────

export interface PaymentAccountRow {
  customerId: string
  name: string
  email: string | null
  document: string | null
  phone: string | null
  active: boolean
  payment: { configured: boolean; accountId: string | null; walletId: string | null; status: 'NONE' | 'PENDING' | 'ACTIVE' | 'ERROR'; lastError: string | null }
}

export interface SubaccountInput {
  name: string
  email: string
  cpfCnpj: string
  mobilePhone: string
  incomeValue: number
  address: string
  addressNumber: string
  province: string
  postalCode: string
  birthDate?: string
  companyType?: 'MEI' | 'LIMITED' | 'INDIVIDUAL' | 'ASSOCIATION'
}

export async function listPaymentAccounts(): Promise<PaymentAccountRow[]> {
  const { data } = await api.get<PaymentAccountRow[]>('/financial/payments/accounts')
  return data
}
export async function createSubaccount(customerId: string, input: SubaccountInput): Promise<PaymentAccountRow['payment']> {
  const { data } = await api.post<PaymentAccountRow['payment']>(`/financial/payments/accounts/${customerId}`, input)
  return data
}

// ── Financeiro do cliente (aba na visão geral) ───────────────────────────────

/** Vencimentos do mesmo dia (mensalidade + parcela da implantação). Datas "AAAA-MM-DD". */
export interface DueGroup { date: string; amount: number; items: { label: string; amount: number }[] }

export interface CustomerBilling {
  mrrValue: number
  setupFee: number
  active: boolean
  churnedAt: string | null
  paymentDays: number[]
  contract: null | {
    id: string
    title: string
    monthlyValue: number
    setupFee: number
    setupFeeInstallments: number
    paymentDay: number | null
    startDate: string
    signedAt: string | null
    durationMonths: number | null
    minimumTermEnd: string | null
  }
  signedContracts: number
  nextDue: DueGroup | null
  upcoming: DueGroup[]
  setup: { total: number; installments: number; remainingCount: number; remainingAmount: number }
  paymentAccountStatus: 'NONE' | 'PENDING' | 'ACTIVE' | 'ERROR'
}

export async function getCustomerBilling(customerId: string): Promise<CustomerBilling> {
  const { data } = await api.get<CustomerBilling>(`/financial/customers/${customerId}/billing`)
  return data
}

/** "AAAA-MM-DD" → "dd/mm/aaaa" (sem passar por Date, para não trocar o dia por fuso). */
export const fmtYmd = (s: string | null | undefined) => (s ? s.split('-').reverse().join('/') : '—')
