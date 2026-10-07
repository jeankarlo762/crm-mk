// Validação pura (sem React) do briefing público. Espelha as regras do ArenaHub.
import type { BriefingField } from '../../api/onboarding.api'
import {
  EMAIL_REGEX, COUPON_CODE_REGEX, PUBLIC_SLUG_REGEX,
  BriefingCourtItem, BriefingBusinessHourItem, BriefingPaymentFeeItem, BriefingBarProductItem,
  BriefingUserItem, BriefingTimePeriodItem, BriefingCouponItem, BriefingBusinessInfo,
} from './types'

/** Problemas de um campo: `message` = nível do bloco; `items` = por linha/campo ("0.name", "3.closeTime"). */
export interface FieldIssues { message?: string; items: Record<string, string> }
export type FormErrors = Record<string, FieldIssues>

export const RESERVED_SLUGS = ['admin', 'api', 'superadmin', 'app', 'www', 'login', 'agendamento', 'booking']

export function isEffectivelyRequired(field: BriefingField): boolean {
  return field.required || field.fieldType === 'USERS' || field.fieldType === 'COURTS_LIST'
}

// ---------- helpers ----------
const key = (s: string | undefined | null) => (s ?? '').trim().toLowerCase()
const isBlank = (s: unknown) => typeof s !== 'string' || s.trim() === ''
/** null = vazio; NaN = inválido. */
export function parseNum(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null
  if (typeof v === 'string' && v.trim() === '') return null
  return Number(v)
}
export function toMinutes(t: unknown): number | null {
  if (typeof t !== 'string') return null
  const m = /^(\d{1,2}):(\d{2})/.exec(t)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}
/** Fim "00:00" = meia-noite (1440). */
export function timeRangeOk(start: unknown, end: unknown): boolean {
  const s = toMinutes(start)
  let e = toMinutes(end)
  if (s === null || e === null) return false
  if (e === 0) e = 1440
  return s < e
}
export function normalizeCouponCode(code: string | undefined): string {
  return (code ?? '').toUpperCase().replace(/\s+/g, '')
}
function todayStr(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
function asArray<T>(v: unknown): T[] { return Array.isArray(v) ? (v as T[]) : [] }

function issues(): FieldIssues { return { items: {} } }
function hasIssues(i: FieldIssues): boolean { return !!i.message || Object.keys(i.items).length > 0 }

export interface ValidationContext { categories: string[] }

export function categoriesFrom(fields: BriefingField[], values: Record<string, unknown>): string[] {
  const out: string[] = []
  for (const f of fields) {
    if (f.fieldType === 'BAR_CATEGORIES') for (const c of asArray<string>(values[f.id])) if (!isBlank(c)) out.push(c.trim())
  }
  return out
}

// ---------- por tipo ----------
function validateCourts(rows: BriefingCourtItem[], required: boolean): FieldIssues {
  const out = issues()
  const seen = new Set<string>()
  let filled = 0
  rows.forEach((c, i) => {
    if (isBlank(c.name) && isBlank(c.type)) return
    filled++
    if (isBlank(c.name)) out.items[`${i}.name`] = 'Informe o nome da quadra'
    else if (seen.has(key(c.name))) out.items[`${i}.name`] = 'Já existe uma quadra com este nome'
    else seen.add(key(c.name))
    if (isBlank(c.type)) out.items[`${i}.type`] = 'Informe o tipo'
    const price = parseNum(c.pricePerSlot)
    if (price === null || Number.isNaN(price) || price < 0) out.items[`${i}.pricePerSlot`] = 'Preço não pode ser negativo'
    const dur = parseNum(c.slotMinutes)
    if (dur === null || !Number.isInteger(dur) || dur <= 0) out.items[`${i}.slotMinutes`] = 'Informe um número inteiro maior que zero'
    const cap = parseNum(c.capacity)
    if (cap !== null && (!Number.isInteger(cap) || cap <= 0)) out.items[`${i}.capacity`] = 'Capacidade deve ser um inteiro maior que zero'
  })
  if (required && filled === 0) out.message = 'Informe ao menos 1 quadra'
  return out
}

function validateHours(rows: BriefingBusinessHourItem[]): FieldIssues {
  const out = issues()
  if (rows.length !== 7) { out.message = 'Informe os horários dos 7 dias da semana'; return out }
  rows.forEach((h, i) => {
    if (!h.active) return
    if (!h.openTime || !h.closeTime) out.items[`${i}.closeTime`] = 'Informe abertura e fechamento'
    else if (!timeRangeOk(h.openTime, h.closeTime)) out.items[`${i}.closeTime`] = 'A abertura deve ser antes do fechamento (00:00 = meia-noite)'
    const b = parseNum(h.bufferMinutes)
    if (b === null || Number.isNaN(b) || b < 0 || b > 120) out.items[`${i}.bufferMinutes`] = 'Intervalo deve ficar entre 0 e 120 minutos'
  })
  return out
}

function validateFees(rows: BriefingPaymentFeeItem[]): FieldIssues {
  const out = issues()
  rows.forEach((f, i) => {
    const n = parseNum(f.feePercent)
    if (n === null || Number.isNaN(n) || n < 0 || n > 100) out.items[`${i}.feePercent`] = 'A taxa deve ficar entre 0 e 100'
  })
  return out
}

function validateUsers(rows: BriefingUserItem[], required: boolean): FieldIssues {
  const out = issues()
  const seen = new Set<string>()
  let filled = 0
  rows.forEach((u, i) => {
    if (isBlank(u.name) && isBlank(u.email)) return
    filled++
    if (isBlank(u.name)) out.items[`${i}.name`] = 'Informe o nome'
    if (isBlank(u.email)) out.items[`${i}.email`] = 'Informe o e-mail'
    else if (!EMAIL_REGEX.test(u.email.trim())) out.items[`${i}.email`] = 'E-mail inválido'
    else if (seen.has(key(u.email))) out.items[`${i}.email`] = 'Este e-mail já foi informado em outro usuário'
    else seen.add(key(u.email))
    if (u.role !== 'ADMIN' && u.role !== 'OPERATOR') out.items[`${i}.role`] = 'Escolha o cargo'
  })
  if (required && filled === 0) out.message = 'Informe ao menos 1 usuário'
  return out
}

function validateCategories(rows: string[], required: boolean): FieldIssues {
  const out = issues()
  const seen = new Set<string>()
  let filled = 0
  rows.forEach((c, i) => {
    if (isBlank(c)) { out.items[`${i}`] = 'Informe o nome da categoria ou remova a linha'; return }
    filled++
    if (seen.has(key(c))) out.items[`${i}`] = 'Categoria repetida'
    else seen.add(key(c))
  })
  if (required && filled === 0) out.message = 'Informe ao menos 1 categoria'
  return out
}

function validateProducts(rows: BriefingBarProductItem[], required: boolean, ctx: ValidationContext): FieldIssues {
  const out = issues()
  const seen = new Set<string>()
  const cats = new Set(ctx.categories.map(key))
  let filled = 0
  rows.forEach((p, i) => {
    const price = parseNum(p.price)
    const cost = parseNum(p.costPrice)
    if (isBlank(p.name) && !(price) && !(cost) && isBlank(p.category)) return
    filled++
    if (isBlank(p.name)) out.items[`${i}.name`] = 'Informe o nome do produto'
    else if (seen.has(key(p.name))) out.items[`${i}.name`] = 'Já existe um produto com este nome'
    else seen.add(key(p.name))
    if (price === null || Number.isNaN(price) || price <= 0) out.items[`${i}.price`] = 'Preço de venda deve ser maior que zero'
    if (cost !== null && (Number.isNaN(cost) || cost < 0)) out.items[`${i}.costPrice`] = 'Custo não pode ser negativo'
    if (!isBlank(p.category) && cats.size > 0 && !cats.has(key(p.category))) out.items[`${i}.category`] = 'Categoria não existe na lista de categorias'
  })
  if (required && filled === 0) out.message = 'Informe ao menos 1 produto'
  return out
}

function validatePeriods(rows: BriefingTimePeriodItem[], required: boolean): FieldIssues {
  const out = issues()
  rows.forEach((p, i) => {
    if (!p.startTime) out.items[`${i}.startTime`] = 'Informe o horário inicial'
    if (!p.endTime) out.items[`${i}.endTime`] = 'Informe o horário final'
    if (p.startTime && p.endTime && !timeRangeOk(p.startTime, p.endTime)) out.items[`${i}.endTime`] = 'O horário final deve ser depois do inicial (00:00 = meia-noite)'
    const price = parseNum(p.price)
    const promo = parseNum(p.promoPrice)
    if (price !== null && (Number.isNaN(price) || price < 0)) out.items[`${i}.price`] = 'Valor não pode ser negativo'
    if (promo !== null) {
      if (Number.isNaN(promo) || promo < 0) out.items[`${i}.promoPrice`] = 'Valor promocional não pode ser negativo'
      else if (price !== null && !Number.isNaN(price) && price > 0 && promo >= price) out.items[`${i}.promoPrice`] = 'Valor promocional deve ser menor que o valor do horário'
    }
  })
  if (required && rows.length === 0) out.message = 'Informe ao menos 1 faixa de horário'
  return out
}

function validateCoupons(rows: BriefingCouponItem[], required: boolean): FieldIssues {
  const out = issues()
  const seen = new Set<string>()
  const today = todayStr()
  let filled = 0
  rows.forEach((c, i) => {
    const hasOther = !isBlank(c.description) || parseNum(c.minAmount) !== null || parseNum(c.maxDiscount) !== null || !!c.expiresAt || parseNum(c.maxUses) !== null
    if (isBlank(c.code) && !hasOther) return
    filled++
    const code = normalizeCouponCode(c.code)
    if (!COUPON_CODE_REGEX.test(code)) out.items[`${i}.code`] = 'Código com 3 a 24 caracteres: letras, números e hífen'
    else if (seen.has(code)) out.items[`${i}.code`] = 'Código repetido'
    else seen.add(code)
    const d = parseNum(c.discountPercent)
    if (d === null || Number.isNaN(d) || d <= 0 || d > 100) out.items[`${i}.discountPercent`] = 'Desconto deve ser maior que 0 e até 100'
    const min = parseNum(c.minAmount)
    if (min !== null && (Number.isNaN(min) || min < 0)) out.items[`${i}.minAmount`] = 'Valor mínimo não pode ser negativo'
    const max = parseNum(c.maxDiscount)
    if (max !== null && (Number.isNaN(max) || max < 0)) out.items[`${i}.maxDiscount`] = 'Desconto máximo não pode ser negativo'
    const uses = parseNum(c.maxUses)
    if (uses !== null && (!Number.isInteger(uses) || uses <= 0)) out.items[`${i}.maxUses`] = 'Limite de usos deve ser um inteiro maior que zero'
    if (c.expiresAt && c.expiresAt < today) out.items[`${i}.expiresAt`] = 'A validade não pode estar no passado'
  })
  if (required && filled === 0) out.message = 'Informe ao menos 1 cupom'
  return out
}

function validateBusinessInfo(b: BriefingBusinessInfo | undefined, required: boolean): FieldIssues {
  const out = issues()
  const v = b ?? ({} as Partial<BriefingBusinessInfo>)
  const touched = Object.values(v).some((x) => typeof x === 'string' && x.trim() !== '')
  if (!required && !touched) return out
  const need: [keyof BriefingBusinessInfo, string][] = [
    ['arenaName', 'Informe o nome da arena'], ['ownerName', 'Informe o nome do dono'], ['legalName', 'Informe a razão social'],
    ['contactName', 'Informe o nome do contato'], ['phone', 'Informe o telefone'],
  ]
  for (const [k, msg] of need) if (isBlank(v[k])) out.items[k] = msg
  if (isBlank(v.email)) out.items.email = 'Informe o e-mail'
  else if (!EMAIL_REGEX.test(v.email!.trim())) out.items.email = 'E-mail inválido'
  if ((v.document ?? '').replace(/\D/g, '').length !== 14) out.items.document = 'CNPJ deve ter 14 dígitos'
  return out
}

export function validateSlug(raw: string): string | null {
  const v = raw.trim().toLowerCase()
  if (v.length < 3 || v.length > 40) return 'O link deve ter de 3 a 40 caracteres'
  if (!PUBLIC_SLUG_REGEX.test(v)) return 'Use apenas letras minúsculas, números e hífen (sem espaços, sem hífen no começo ou fim)'
  if (RESERVED_SLUGS.includes(v)) return 'Este link é reservado, escolha outro'
  return null
}

/** Valida um campo. Retorna null se estiver tudo certo. */
export function validateField(field: BriefingField, value: unknown, ctx: ValidationContext): FieldIssues | null {
  const required = isEffectivelyRequired(field)
  let out = issues()
  const str = typeof value === 'string' ? value : value == null ? '' : String(value)
  switch (field.fieldType) {
    case 'TEXT':
    case 'TEXTAREA':
    case 'SELECT':
    case 'DATE':
      if (required && str.trim() === '') out.message = 'Campo obrigatório'
      break
    case 'NUMBER':
      if (str.trim() === '') { if (required) out.message = 'Campo obrigatório' }
      else if (Number.isNaN(Number(str))) out.message = 'Número inválido'
      break
    case 'MULTISELECT':
      if (required && !(Array.isArray(value) && value.length > 0)) out.message = 'Selecione ao menos uma opção'
      break
    case 'BOOLEAN':
      if (required && value !== true && value !== false) out.message = 'Selecione Sim ou Não'
      break
    case 'PUBLIC_SLUG':
      if (str.trim() === '') { if (required) out.message = 'Campo obrigatório' }
      else { const m = validateSlug(str); if (m) out.message = m }
      break
    case 'BUSINESS_INFO': out = validateBusinessInfo(value as BriefingBusinessInfo | undefined, required); break
    case 'COURTS_LIST': out = validateCourts(asArray(value), required); break
    case 'BUSINESS_HOURS': out = validateHours(asArray(value)); break
    case 'PAYMENT_FEES': out = validateFees(asArray(value)); break
    case 'USERS': out = validateUsers(asArray(value), required); break
    case 'BAR_CATEGORIES': out = validateCategories(asArray(value), required); break
    case 'BAR_PRODUCTS': out = validateProducts(asArray(value), required, ctx); break
    case 'TIME_PERIODS': out = validatePeriods(asArray(value), required); break
    case 'COUPONS': out = validateCoupons(asArray(value), required); break
  }
  return hasIssues(out) ? out : null
}

/** Valida os campos dados (`allFields` serve para achar a lista de categorias do bar). */
export function validateFields(fields: BriefingField[], values: Record<string, unknown>, allFields: BriefingField[] = fields): FormErrors {
  const ctx: ValidationContext = { categories: categoriesFrom(allFields, values) }
  const errors: FormErrors = {}
  for (const f of fields) {
    const r = validateField(f, values[f.id], ctx)
    if (r) errors[f.id] = r
  }
  return errors
}

/** Alertas (não bloqueiam): chave "idx.campo" -> texto. */
export function getWarnings(field: BriefingField, value: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (field.fieldType === 'TIME_PERIODS') {
    asArray<BriefingTimePeriodItem>(value).forEach((p, i) => {
      const price = parseNum(p.price)
      const promo = parseNum(p.promoPrice)
      if (promo !== null && !Number.isNaN(promo) && (price === null || Number.isNaN(price) || price <= 0)) {
        out[`${i}.promoPrice`] = 'Atenção: sem valor do horário, o valor promocional não terá efeito.'
      }
    })
  }
  return out
}

// ---------- erros vindos do servidor ----------
export interface ServerErrorItem { fieldId?: string; path?: string | (string | number)[]; message: string }

function pathTokens(path: ServerErrorItem['path'], fieldId: string): string[] {
  let t: string[] = Array.isArray(path) ? path.map(String) : typeof path === 'string' ? path.replace(/\[(\w+)\]/g, '.$1').split('.') : []
  t = t.filter(Boolean)
  if (t[0] === 'answers') t.shift()
  if (t[0] === fieldId) t.shift()
  return t
}

export function serverErrorsToIssues(list: ServerErrorItem[]): FormErrors {
  const out: FormErrors = {}
  for (const e of list) {
    if (!e.fieldId) continue
    const entry = (out[e.fieldId] ??= issues())
    const tokens = pathTokens(e.path, e.fieldId)
    if (tokens.length === 0) entry.message = entry.message ? `${entry.message}; ${e.message}` : e.message
    else entry.items[tokens.join('.')] = e.message
  }
  return out
}
