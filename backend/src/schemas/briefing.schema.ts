import { z } from 'zod'
import { LIMITS, optionalText, requiredText } from '../shared/http/validation'

export const BRIEFING_TYPES = ['CADASTRO', 'CONFIGURACAO'] as const
export type BriefingType = (typeof BRIEFING_TYPES)[number]

// Tipos simples + blocos estruturados. Os blocos estruturados da CONFIGURACAO viram o input do provisionamento no
// ArenaHub (que valida o formato de cada um); BUSINESS_INFO (CADASTRO) atualiza o cadastro do cliente aqui.
export const SIMPLE_FIELD_TYPES = ['TEXT', 'TEXTAREA', 'NUMBER', 'SELECT', 'MULTISELECT', 'BOOLEAN', 'DATE'] as const
export const STRUCTURED_FIELD_TYPES = [
  'BUSINESS_INFO', 'COURTS_LIST', 'BUSINESS_HOURS', 'PAYMENT_FEES', 'BAR_CATEGORIES', 'BAR_PRODUCTS',
  'TIME_PERIODS', 'COUPONS', 'USERS', 'PUBLIC_SLUG',
] as const
export const FIELD_TYPES = [...SIMPLE_FIELD_TYPES, ...STRUCTURED_FIELD_TYPES] as const
export type FieldType = (typeof FIELD_TYPES)[number]
export const NEEDS_OPTIONS = new Set<string>(['SELECT', 'MULTISELECT'])

export const fieldSchema = z
  .object({
    id: z.string().min(1).max(64),
    label: requiredText(LIMITS.medium, 'Pergunta'),
    helpText: optionalText(LIMITS.medium),
    fieldType: z.enum(FIELD_TYPES),
    options: z.array(z.string().trim().min(1).max(LIMITS.short)).max(50).optional(),
    required: z.boolean().default(false),
  })
  .refine((f) => !NEEDS_OPTIONS.has(f.fieldType) || (f.options?.length ?? 0) > 0, { message: 'Informe as opções da pergunta', path: ['options'] })

export type BriefingField = z.infer<typeof fieldSchema>

export const templateInputSchema = z.object({
  type: z.enum(BRIEFING_TYPES),
  name: requiredText(LIMITS.short, 'Nome'),
  active: z.boolean().default(true),
  fields: z.array(fieldSchema).max(100),
})
export const templateUpdateSchema = templateInputSchema.omit({ type: true }).partial()

export const sendBriefingSchema = z.object({ type: z.enum(BRIEFING_TYPES), resend: z.boolean().optional() })

// Resposta pública: { [fieldId]: valor }, validada campo a campo contra o snapshot do envio.
export const submitSchema = z.record(z.string().max(64), z.unknown())
