import api from './axios'

// Módulo ArenaHub: o CRM passa a ser o painel de administração da plataforma
// ArenaHub (antigo Super Admin). O backend do CRM repassa as chamadas para o
// ArenaHub e devolve os mesmos formatos JSON do antigo /api/superadmin.

// ---------- Status da integração ----------
export interface ArenaHubStatus {
  configured: boolean
  message: string
}

export async function getStatus(): Promise<ArenaHubStatus> {
  const { data } = await api.get<ArenaHubStatus>('/arenahub/status')
  return data
}

// ---------- Arenas (tenants) ----------
export interface Tenant {
  id: string
  name: string
  email: string
  phone?: string | null
  mrrValue: number
  setupFee: number
  active: boolean
  modulesConfig?: string | null
  trialExpiresAt?: string | null
  bookingSlug?: string | null
  createdAt: string
  updatedAt: string
  _count?: { users: number }
  /** Cliente do CRM ligado a esta arena (Customer.arenahubTenantId). */
  crmCustomer?: { id: string; name: string } | null
}

export interface CreateTenantInput {
  name: string
  email: string
  phone?: string
  mrrValue: number
  setupFee: number
  modulesConfig?: string | null
  // Opcionais — toda arena já ganha um usuário de suporte MK automático.
  adminName?: string
  adminEmail?: string
  adminPassword?: string
  expiresAt?: string | null
}

export type UpdateTenantInput = Partial<Pick<Tenant, 'name' | 'mrrValue' | 'setupFee' | 'active' | 'modulesConfig'>> & {
  phone?: string
  /** `null` remove a expiração (torna a arena permanente). */
  expiresAt?: string | null
}

export async function listTenants(): Promise<Tenant[]> {
  const { data } = await api.get<Tenant[]>('/arenahub/tenants')
  return data
}

export async function createTenant(input: CreateTenantInput): Promise<Tenant & { reactivated?: boolean }> {
  const { data } = await api.post<Tenant & { reactivated?: boolean }>('/arenahub/tenants', input)
  return data
}

export async function updateTenant(id: string, input: UpdateTenantInput): Promise<Tenant> {
  const { data } = await api.patch<Tenant>(`/arenahub/tenants/${id}`, input)
  return data
}

export async function setBookingSlug(id: string, slug: string): Promise<Tenant> {
  const { data } = await api.post<Tenant>(`/arenahub/tenants/${id}/booking-slug`, { slug })
  return data
}

export async function deleteTenant(id: string): Promise<void> {
  await api.delete(`/arenahub/tenants/${id}`)
}

// ---------- Usuários das arenas ----------
export type ArenaUserRole = 'ADMIN' | 'OPERATOR'

export const ARENA_ROLE_LABEL: Record<ArenaUserRole, string> = { ADMIN: 'Admin', OPERATOR: 'Operador' }

export interface TenantUser {
  id: string
  name: string
  email: string
  role: ArenaUserRole
  active: boolean
  createdAt: string
}

export interface GlobalUser extends TenantUser {
  tenantId: string | null
  tenantName: string
  tenantActive: boolean | null
  tenantTrialExpiresAt: string | null
}

export interface CreateTenantUserInput {
  name: string
  email: string
  password: string
  role: ArenaUserRole
}

export interface UpdateUserInput {
  name?: string
  role?: ArenaUserRole
  active?: boolean
  password?: string
}

export async function listAllUsers(): Promise<GlobalUser[]> {
  const { data } = await api.get<GlobalUser[]>('/arenahub/users')
  return data
}

export async function listTenantUsers(tenantId: string): Promise<TenantUser[]> {
  const { data } = await api.get<TenantUser[]>(`/arenahub/tenants/${tenantId}/users`)
  return data
}

export async function createTenantUser(tenantId: string, input: CreateTenantUserInput): Promise<TenantUser> {
  const { data } = await api.post<TenantUser>(`/arenahub/tenants/${tenantId}/users`, input)
  return data
}

export async function updateUser(userId: string, input: UpdateUserInput): Promise<TenantUser> {
  const { data } = await api.patch<TenantUser>(`/arenahub/users/${userId}`, input)
  return data
}

export async function deleteUser(userId: string): Promise<void> {
  await api.delete(`/arenahub/users/${userId}`)
}

// ---------- Resumo e quadras de uma arena ----------
export interface TenantDashboardSummary {
  courts: { active: number; total: number }
  bookings: { total: number; thisMonth: number }
  bar: { ordersTotal: number; revenueTotal: number }
}

export async function getTenantDashboardSummary(tenantId: string): Promise<TenantDashboardSummary> {
  const { data } = await api.get<TenantDashboardSummary>(`/arenahub/tenants/${tenantId}/dashboard-summary`)
  return data
}

export interface TenantCourt {
  id: string
  name: string
  type: string
  active: boolean
  _count: { bookings: number }
}

export async function listTenantCourts(tenantId: string): Promise<TenantCourt[]> {
  const { data } = await api.get<TenantCourt[]>(`/arenahub/tenants/${tenantId}/courts`)
  return data
}

export async function deleteTenantCourt(tenantId: string, courtId: string): Promise<void> {
  await api.delete(`/arenahub/tenants/${tenantId}/courts/${courtId}`)
}

// ---------- Master key ----------
export interface MasterKeyStatus {
  configured: boolean
  updatedAt: string | null
}

export async function getMasterKeyStatus(): Promise<MasterKeyStatus> {
  const { data } = await api.get<MasterKeyStatus>('/arenahub/master-key')
  return data
}

export async function setMasterKey(key: string): Promise<{ configured: boolean }> {
  const { data } = await api.put<{ configured: boolean }>('/arenahub/master-key', { key })
  return data
}

export async function removeMasterKey(): Promise<void> {
  await api.delete('/arenahub/master-key')
}

// ---------- Auditoria (todas as arenas) ----------
export interface GlobalAuditLog {
  id: string
  tenantId: string | null
  tenantName: string
  userId: string | null
  userName: string | null
  userEmail: string | null
  userRole: string | null
  action: string
  entity: string
  entityId: string | null
  summary: string | null
  createdAt: string
}

export interface GlobalAuditPage {
  logs: GlobalAuditLog[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export interface GlobalAuditFilters {
  page?: number
  pageSize?: number
  tenantId?: string
  entity?: string
  action?: string
  search?: string
  startDate?: string
  endDate?: string
}

export async function listAudit(filters: GlobalAuditFilters = {}): Promise<GlobalAuditPage> {
  const params: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== '') params[k] = v as string | number
  const { data } = await api.get<GlobalAuditPage>('/arenahub/audit', { params })
  return data
}

// ---------- Alertas de envio ----------
export interface SystemAlert {
  id: string
  tenantId: string | null
  channel: 'WHATSAPP' | 'EMAIL'
  context: string
  recipient: string | null
  message: string | null
  error: string | null
  resolved: boolean
  createdAt: string
}

export async function listAlerts(): Promise<SystemAlert[]> {
  const { data } = await api.get<SystemAlert[]>('/arenahub/alerts')
  return data
}

export async function resolveAlert(id: string): Promise<SystemAlert> {
  const { data } = await api.patch<SystemAlert>(`/arenahub/alerts/${id}/resolve`)
  return data
}

// ---------- E-mail (Gmail via OAuth2) ----------
export interface EmailTemplates {
  clientSubject: string
  clientBodyHtml: string
  ownerSubject: string
  ownerBodyHtml: string
}

export interface EmailConfig {
  senderEmail: string
  senderName: string
  clientId: string
  hasClientSecret: boolean
  connected: boolean
  connectedAt: string | null
  active: boolean
  redirectUri: string
  templates: EmailTemplates
}

export interface UpdateEmailConfigInput {
  senderEmail?: string
  senderName?: string
  clientId?: string
  clientSecret?: string
  active?: boolean
  clientSubject?: string
  clientBodyHtml?: string
  ownerSubject?: string
  ownerBodyHtml?: string
}

export async function getEmailConfig(): Promise<EmailConfig> {
  const { data } = await api.get<EmailConfig>('/arenahub/email')
  return data
}

export async function updateEmailConfig(input: UpdateEmailConfigInput): Promise<EmailConfig> {
  const { data } = await api.put<EmailConfig>('/arenahub/email', input)
  return data
}

export async function getGoogleAuthUrl(): Promise<{ url: string }> {
  const { data } = await api.post<{ url: string }>('/arenahub/email/auth-url')
  return data
}

export async function disconnectEmail(): Promise<void> {
  await api.post('/arenahub/email/disconnect')
}

export async function sendTestEmail(to: string): Promise<void> {
  await api.post('/arenahub/email/test', { to })
}

// ---------- WhatsApp Cloud (App oficial da MK) ----------
export interface WhatsAppCloudGlobalConfig {
  configured: boolean
  appId: string | null
  embeddedSignupConfigId: string | null
  active: boolean
}

export interface UpdateWhatsAppCloudInput {
  appId?: string
  appSecret?: string
  embeddedSignupConfigId?: string
  webhookVerifyToken?: string
  active?: boolean
}

export async function getWhatsAppCloudConfig(): Promise<WhatsAppCloudGlobalConfig> {
  const { data } = await api.get<WhatsAppCloudGlobalConfig>('/arenahub/integrations/whatsapp-cloud')
  return data
}

export async function setWhatsAppCloudConfig(input: UpdateWhatsAppCloudInput): Promise<WhatsAppCloudGlobalConfig> {
  const { data } = await api.put<WhatsAppCloudGlobalConfig>('/arenahub/integrations/whatsapp-cloud', input)
  return data
}
