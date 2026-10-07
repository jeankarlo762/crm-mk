// Formatos dos blocos estruturados do briefing. IDENTICOS aos do ArenaHub
// (o backend repassa as respostas ao ArenaHub, que valida).

export interface BriefingCourtItem {
  name: string
  type: string
  pricePerSlot: number
  slotMinutes: number
  capacity?: number | null
}

export interface BriefingBusinessHourItem {
  dayOfWeek: number
  openTime: string
  closeTime: string
  active: boolean
  bufferMinutes: number
}

export type BriefingPaymentMethod = 'CASH' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'PIX' | 'TRANSFER'

export interface BriefingPaymentFeeItem {
  method: BriefingPaymentMethod
  feePercent: number
}

export interface BriefingBarProductItem {
  name: string
  price: number
  costPrice: number
  category?: string
}

export interface BriefingUserItem {
  name: string
  email: string
  role: 'ADMIN' | 'OPERATOR'
}

export interface BriefingTimePeriodItem {
  label?: string
  weekdays?: number[]
  startTime: string
  endTime: string
  premium?: boolean
  price?: number | null
  promoPrice?: number | null
  promoLabel?: string | null
}

export interface BriefingCouponItem {
  code: string
  description?: string
  discountPercent: number
  minAmount?: number | null
  maxDiscount?: number | null
  expiresAt?: string | null
  maxUses?: number | null
}

export interface BriefingBusinessInfo {
  arenaName: string
  ownerName: string
  legalName: string
  contactName: string
  email: string
  phone: string
  phone2?: string
  document: string
  address?: string
}

export type BriefingAnswerValue =
  | string | number | boolean | string[]
  | BriefingCourtItem[] | BriefingBusinessHourItem[] | BriefingPaymentFeeItem[] | BriefingBarProductItem[]
  | BriefingUserItem[] | BriefingTimePeriodItem[] | BriefingCouponItem[] | BriefingBusinessInfo

export type BriefingAnswers = Record<string, BriefingAnswerValue>

export const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
export const ROLE_LABELS: Record<string, string> = { ADMIN: 'Administrador', OPERATOR: 'Operador' }
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const COUPON_CODE_REGEX = /^[A-Z0-9-]{3,24}$/
export const PUBLIC_SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/

export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11)
  if (digits.length <= 2) return digits.length ? `(${digits}` : ''
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

export function formatCNPJ(value: string): string {
  const d = value.replace(/\D/g, '').slice(0, 14)
  let out = d.slice(0, 2)
  if (d.length > 2) out += `.${d.slice(2, 5)}`
  if (d.length > 5) out += `.${d.slice(5, 8)}`
  if (d.length > 8) out += `/${d.slice(8, 12)}`
  if (d.length > 12) out += `-${d.slice(12)}`
  return out
}
