import { z } from 'zod'
import { httpUrl } from '../shared/http/validation'

/**
 * Validação dos blocos estruturados do briefing de CONFIGURACAO, espelhando as regras do ArenaHub
 * (court/time-period/bar/marketing/briefing schemas) com mensagens em português. O valor devolvido já vem normalizado
 * (ex.: código de cupom em maiúsculas, defaults aplicados) e é o que vai para o provisionamento.
 */

// ── Utilitários (cópia das funções puras de arenahub utils/date.ts, br-document.ts) ─────────────────────
function parseTime(time: string): { hours: number; minutes: number } {
  const [h, m] = time.split(':').map(Number)
  if (isNaN(h) || isNaN(m)) return { hours: 0, minutes: 0 }
  return { hours: h, minutes: m }
}
export function timeToMinutes(time: string): number {
  const { hours, minutes } = parseTime(time)
  return hours * 60 + minutes
}
/** Fechamento "00:00" = meia-noite (fim do dia, 1440 min). */
export function closingTimeToMinutes(closeTime: string): number {
  return closeTime === '00:00' ? 1440 : timeToMinutes(closeTime)
}

const onlyDigits = (v: string) => v.replace(/\D/g, '')

export function isValidCNPJ(value: string): boolean {
  const digits = onlyDigits(value)
  if (digits.length !== 14) return false
  if (/^(\d)\1{13}$/.test(digits)) return false
  const calc = (base: string, weights: number[]) => {
    const sum = base.split('').reduce((acc, d, i) => acc + Number(d) * weights[i], 0)
    const rest = sum % 11
    return rest < 2 ? 0 : 11 - rest
  }
  const base = digits.slice(0, 12)
  const d1 = calc(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  const d2 = calc(base + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  return digits === base + String(d1) + String(d2)
}

export function isValidBrazilianPhone(value: string): boolean {
  const digits = onlyDigits(value)
  if (digits.length !== 10 && digits.length !== 11) return false
  const ddd = Number(digits.slice(0, 2))
  if (ddd < 11 || ddd > 99) return false
  if (/^(\d)\1+$/.test(digits)) return false
  return true
}

// Formas de pagamento (ArenaHub settings.service PAYMENT_METHODS)
export const PAYMENT_METHODS = ['CREDIT_CARD', 'DEBIT_CARD', 'PIX', 'TRANSFER'] as const

// ── Mensagens em português para erros genéricos do zod ──────────────────────────────────────────────────
const FIELD_LABEL: Record<string, string> = {
  name: 'Nome', type: 'Tipo', description: 'Descrição', capacity: 'Capacidade', pricePerSlot: 'Valor por horário',
  slotMinutes: 'Duração', slotInterval: 'Intervalo', imageUrl: 'Imagem', dayOfWeek: 'Dia da semana', openTime: 'Abertura',
  closeTime: 'Fechamento', active: 'Ativo', bufferMinutes: 'Intervalo entre reservas', method: 'Forma de pagamento',
  feePercent: 'Taxa (%)', price: 'Valor', costPrice: 'Custo', category: 'Categoria', stockQuantity: 'Estoque',
  courtId: 'Quadra', label: 'Nome da faixa', weekdays: 'Dias da semana', startTime: 'Início', endTime: 'Fim',
  premium: 'Horário nobre', promoPrice: 'Valor promocional', promoLabel: 'Rótulo da promoção', code: 'Código',
  discountPercent: 'Desconto (%)', minAmount: 'Valor mínimo', maxDiscount: 'Desconto máximo', expiresAt: 'Validade',
  maxUses: 'Limite de usos', email: 'E-mail', role: 'Cargo',
}

const ptErrorMap: z.ZodErrorMap = (issue, ctx) => {
  const last = issue.path[issue.path.length - 1]
  const prefix = typeof last === 'string' && FIELD_LABEL[last] ? `${FIELD_LABEL[last]}: ` : ''
  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      if (ctx.data === undefined || ctx.data === null) return { message: prefix ? `${FIELD_LABEL[last as string]} obrigatório` : 'Campo obrigatório' }
      return { message: `${prefix}${issue.expected === 'number' ? 'informe um número' : issue.expected === 'string' ? 'informe um texto' : issue.expected === 'array' ? 'informe uma lista' : issue.expected === 'boolean' ? 'valor inválido' : 'valor inválido'}` }
    case z.ZodIssueCode.invalid_string:
      if (issue.validation === 'email') return { message: 'E-mail inválido' }
      if (issue.validation === 'url') return { message: `${prefix}endereço inválido` }
      if (issue.validation === 'datetime') return { message: `${prefix}data inválida` }
      return { message: `${prefix}formato inválido` }
    case z.ZodIssueCode.invalid_enum_value:
      return { message: `${prefix}opção inválida` }
    case z.ZodIssueCode.too_small:
      if (issue.type === 'string' && issue.minimum === 1) return { message: prefix ? `${FIELD_LABEL[last as string]} obrigatório` : 'Campo obrigatório' }
      if (issue.type === 'array') return { message: `Informe ao menos ${issue.minimum} item(ns)` }
      return { message: `${prefix}valor abaixo do mínimo` }
    case z.ZodIssueCode.too_big:
      return { message: `${prefix}valor acima do máximo` }
    default:
      return { message: ctx.defaultError }
  }
}

// ── Schemas dos blocos ──────────────────────────────────────────────────────────────────────────────────
const timeString = z.string().regex(/^\d{2}:\d{2}$/, 'Formato HH:MM')
const norm = (s: string) => s.trim().toLowerCase()

/** Marca como repetidos (a partir da 2ª ocorrência) os itens cuja chave coincide. */
function dupIssues<T>(items: T[], key: (i: T) => string | null | undefined, path: (idx: number) => (string | number)[], message: string, ctx: z.RefinementCtx) {
  const seen = new Set<string>()
  items.forEach((it, idx) => {
    const k = key(it)
    if (!k) return
    if (seen.has(k)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: path(idx), message })
    seen.add(k)
  })
}

export const createCourtSchema = z.object({
  name: z.string().min(1, 'Nome obrigatório'),
  type: z.string().min(1, 'Tipo obrigatório'),
  description: z.string().optional(),
  capacity: z.number().int().positive('Capacidade deve ser positiva').optional().nullable(),
  pricePerSlot: z.number().min(0, 'Preço deve ser maior ou igual a zero').default(0),
  slotMinutes: z.number().int().positive('Duração deve ser positiva').default(60),
  slotInterval: z.number().int().positive('Intervalo deve ser positivo').optional().nullable(),
  imageUrl: httpUrl().optional().or(z.literal('')),
})

export const dayHoursSchema = z.object({
  dayOfWeek: z.number().int().min(0, 'Dia da semana inválido').max(6, 'Dia da semana inválido'),
  openTime: timeString,
  closeTime: timeString,
  active: z.boolean().default(true),
  bufferMinutes: z.number().int().min(0, 'Intervalo entre reservas não pode ser negativo').max(120, 'Intervalo entre reservas deve ser de no máximo 120 minutos').default(0),
}).refine((d) => timeToMinutes(d.openTime) < closingTimeToMinutes(d.closeTime), {
  message: 'Horário de abertura deve ser anterior ao fechamento',
  path: ['closeTime'],
})

export const createProductSchema = z.object({
  name: z.string().min(1, 'Nome obrigatório'),
  description: z.string().optional(),
  price: z.number().positive('Preço de venda deve ser positivo'),
  costPrice: z.number().min(0, 'Custo deve ser maior ou igual a zero').default(0),
  category: z.string().optional(),
  stockQuantity: z.number().int().min(0, 'Quantidade deve ser maior ou igual a zero').optional().nullable(),
})

export const timePeriodSchema = z.object({
  courtId: z.string().min(1).nullable().optional(),
  label: z.string().max(60, 'Nome da faixa deve ter no máximo 60 caracteres').nullable().optional(),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  startTime: timeString,
  endTime: timeString,
  premium: z.boolean().optional(),
  price: z.number().min(0, 'Valor não pode ser negativo').nullable().optional(),
  promoPrice: z.number().min(0, 'Valor promocional não pode ser negativo').nullable().optional(),
  promoLabel: z.string().max(60, 'Rótulo da promoção deve ter no máximo 60 caracteres').nullable().optional(),
  active: z.boolean().optional(),
}).superRefine((d, ctx) => {
  if (timeToMinutes(d.startTime) >= closingTimeToMinutes(d.endTime)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endTime'], message: 'Horário final deve ser depois do inicial' })
  }
  // Sem price informado a promoção não é bloqueada (o preço da quadra é a base no ArenaHub).
  if (d.promoPrice != null && d.price != null && d.promoPrice >= d.price) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['promoPrice'], message: 'Valor promocional deve ser menor que o valor do horário' })
  }
})

const couponCode = z
  .string()
  .min(3, 'Código deve ter ao menos 3 caracteres')
  .max(24, 'Código deve ter no máximo 24 caracteres')
  .transform((v) => v.trim().toUpperCase().replace(/\s+/g, ''))
  .refine((v) => /^[A-Z0-9-]+$/.test(v), 'Use apenas letras, números e hífen')
const optionalMoney = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number({ invalid_type_error: 'Valor inválido' }).min(0, 'Valor não pode ser negativo').nullable().optional(),
)
const optionalPositiveInt = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
  z.number({ invalid_type_error: 'Valor inválido' }).int('Deve ser um número inteiro').positive('Deve ser maior que zero').nullable().optional(),
)
export const createCouponSchema = z.object({
  code: couponCode,
  description: z.string().max(200, 'Descrição deve ter no máximo 200 caracteres').optional().nullable(),
  discountPercent: z.coerce.number({ invalid_type_error: 'Desconto inválido' }).gt(0, 'Desconto deve ser maior que zero').max(100, 'Desconto não pode passar de 100%'),
  minAmount: optionalMoney,
  maxDiscount: optionalMoney,
  expiresAt: z.string().datetime({ message: 'Validade inválida' }).optional().nullable(),
  maxUses: optionalPositiveInt,
  active: z.boolean().default(true),
})

export const courtsListValueSchema = z.array(createCourtSchema).min(1, 'Cadastre ao menos 1 quadra').superRefine((arr, ctx) =>
  dupIssues(arr, (c) => norm(c.name), (i) => [i, 'name'], 'Já existe outra quadra com este nome', ctx))

export const businessHoursValueSchema = z.array(dayHoursSchema).length(7, 'Informe os 7 dias da semana').superRefine((arr, ctx) =>
  dupIssues(arr, (d) => String(d.dayOfWeek), (i) => [i, 'dayOfWeek'], 'Dia da semana repetido', ctx))

export const paymentFeesValueSchema = z.array(z.object({
  method: z.enum(PAYMENT_METHODS, { errorMap: () => ({ message: 'Forma de pagamento inválida' }) }),
  feePercent: z.number().min(0, 'Taxa não pode ser negativa').max(100, 'Taxa não pode passar de 100%'),
})).superRefine((arr, ctx) => dupIssues(arr, (f) => f.method, (i) => [i, 'method'], 'Forma de pagamento repetida', ctx))

export const barCategoriesValueSchema = z.array(z.string().trim().min(1, 'Categoria não pode ficar vazia')).superRefine((arr, ctx) =>
  dupIssues(arr, (c) => norm(c), (i) => [i], 'Categoria repetida', ctx))

export const barProductsValueSchema = z.array(createProductSchema).superRefine((arr, ctx) =>
  dupIssues(arr, (p) => norm(p.name), (i) => [i, 'name'], 'Já existe outro produto com este nome', ctx))

export const timePeriodsValueSchema = z.array(timePeriodSchema)

export const couponsValueSchema = z.array(createCouponSchema).superRefine((arr, ctx) =>
  dupIssues(arr, (c) => c.code, (i) => [i, 'code'], 'Código de cupom repetido', ctx))

export const usersValueSchema = z.array(z.object({
  name: z.string().min(1, 'Nome obrigatório'),
  email: z.string().email('E-mail inválido'),
  role: z.enum(['ADMIN', 'OPERATOR'], { errorMap: () => ({ message: 'Cargo inválido (use Administrador ou Operador)' }) }),
})).min(1, 'Informe ao menos 1 usuário').superRefine((arr, ctx) =>
  dupIssues(arr, (u) => norm(u.email), (i) => [i, 'email'], 'E-mail repetido', ctx))

const RESERVED_SLUGS = new Set(['admin', 'api', 'superadmin', 'app', 'www', 'login', 'agendamento', 'booking'])
export const publicSlugValueSchema = z.string()
  .trim()
  .toLowerCase()
  .min(3, 'Link público precisa ter pelo menos 3 caracteres')
  .max(40, 'Link público muito longo (máx. 40 caracteres)')
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use só letras minúsculas, números e hífen (ex.: arena-do-ze)')
  .refine((v) => !RESERVED_SLUGS.has(v), 'Esse link é reservado, escolha outro')

// ── Execução ────────────────────────────────────────────────────────────────────────────────────────────
export type BlockIssue = { path: (string | number)[]; message: string }
export type BlockResult = { ok: true; value: unknown } | { ok: false; issues: BlockIssue[] }

export const BLOCK_SCHEMAS: Record<string, z.ZodTypeAny> = {
  COURTS_LIST: courtsListValueSchema,
  BUSINESS_HOURS: businessHoursValueSchema,
  PAYMENT_FEES: paymentFeesValueSchema,
  BAR_CATEGORIES: barCategoriesValueSchema,
  BAR_PRODUCTS: barProductsValueSchema,
  TIME_PERIODS: timePeriodsValueSchema,
  COUPONS: couponsValueSchema,
  USERS: usersValueSchema,
  PUBLIC_SLUG: publicSlugValueSchema,
}

export function validateBlock(fieldType: string, value: unknown): BlockResult {
  const schema = BLOCK_SCHEMAS[fieldType]
  if (!schema) return { ok: true, value }
  const r = schema.safeParse(value, { errorMap: ptErrorMap })
  if (r.success) return { ok: true, value: r.data }
  return { ok: false, issues: r.error.issues.map((i) => ({ path: i.path, message: i.message })) }
}
