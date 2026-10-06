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
