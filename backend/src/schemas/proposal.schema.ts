import { z } from 'zod'
import { LIMITS, emailField, moneyField, optionalText, requiredText } from '../utils/validation'
import { isTerm } from '../utils/deal'

const dateField = z
  .string()
  .max(40)
  .nullish()
  .refine((v) => !v || !Number.isNaN(new Date(v).getTime()), 'Data inválida')
  .transform((v) => (v === undefined ? undefined : v ? new Date(v) : null))

// O que foi fechado, em itens: [{ name, description }] (ex.: "Plataforma ArenaHub", "Implantação e treinamento").
const itemSchema = z.object({
  name: requiredText(LIMITS.short, 'Nome do item'),
  description: optionalText(LIMITS.medium),
})

const shape = {
  leadId: z.string().min(1).max(64).nullish(),
  title: optionalText(LIMITS.short),
  clientName: requiredText(LIMITS.short, 'Cliente'),
  clientDocument: optionalText(40),
  clientContact: optionalText(LIMITS.short),
  clientEmail: emailField,
  clientPhone: optionalText(40),
  clientAddress: optionalText(LIMITS.medium),
  scope: optionalText(LIMITS.long),
  items: z.array(itemSchema).max(30, 'Máximo de 30 itens'),
  monthlyValue: moneyField,
  setupValue: moneyField,
  setupInstallments: z.coerce.number().int().min(1, 'Mínimo 1 parcela').max(10, 'Máximo 10 parcelas'),
  termMonths: z.coerce.number().int().refine(isTerm, 'O prazo deve ser 3, 6 ou 12 meses'),
  freeMonths: z.coerce.number().int().min(0, 'Valor inválido').max(12, 'Máximo 12 meses grátis'),
  paymentDay: z.coerce.number().int().min(1, 'Dia inválido').max(31, 'Dia inválido').nullish(),
  startDate: dateField,
  validUntil: dateField,
  notes: optionalText(LIMITS.long),
}

export const createProposalSchema = z
  .object({
    ...shape,
    items: shape.items.default([]),
    monthlyValue: shape.monthlyValue.default(0),
    setupValue: shape.setupValue.default(0),
    setupInstallments: shape.setupInstallments.default(1),
    freeMonths: shape.freeMonths.default(0),
  })
  .refine((d) => d.freeMonths <= d.termMonths, { message: 'Os meses grátis não podem passar do prazo', path: ['freeMonths'] })
  .refine((d) => d.monthlyValue + d.setupValue > 0, { message: 'Informe o valor mensal ou o valor de implantação', path: ['monthlyValue'] })

export const updateProposalSchema = z.object(shape).partial()

export const listProposalsQuery = z.object({
  q: z.string().trim().max(LIMITS.short).optional(),
  leadId: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
})

export type CreateProposalInput = z.infer<typeof createProposalSchema>
export type UpdateProposalInput = z.infer<typeof updateProposalSchema>
export type ProposalItem = z.infer<typeof itemSchema>
