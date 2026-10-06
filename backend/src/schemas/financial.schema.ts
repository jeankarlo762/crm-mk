import { z } from 'zod'
import { LIMITS, emailField, moneyField, optionalText, requiredText } from '../utils/validation'

export const CONTRACT_STATUS = ['DRAFT', 'SENT', 'SIGNED', 'CANCELLED'] as const
export type ContractStatus = (typeof CONTRACT_STATUS)[number]

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida (use AAAA-MM-DD)')

export const contractSchema = z.object({
  customerId: z.string().trim().max(64).optional().nullable(),
  leadId: z.string().trim().max(64).optional().nullable(),
  clientName: requiredText(LIMITS.short, 'Nome do cliente'),
  clientDocument: optionalText(40),
  clientEmail: emailField,
  clientPhone: optionalText(40),
  clientAddress: optionalText(LIMITS.medium),
  title: optionalText(LIMITS.short),
  serviceObject: optionalText(2000),
  monthlyValue: moneyField.optional(),
  setupFee: moneyField.optional(),
  paymentDay: z.coerce.number().int().min(1).max(31).optional().nullable(),
  startDate: dateOnly.optional().nullable().or(z.literal('')),
  durationMonths: z.coerce.number().int().min(0).max(240).optional().nullable(),
  bodyText: optionalText(20000),
  notes: optionalText(LIMITS.long),
})
export type ContractInput = z.infer<typeof contractSchema>

export const contractUpdateSchema = contractSchema.partial()

export const listContractsQuerySchema = z.object({
  status: z.enum(CONTRACT_STATUS).optional().or(z.literal('')),
  customerId: z.string().trim().max(64).optional(),
  leadId: z.string().trim().max(64).optional(),
  q: z.string().trim().max(LIMITS.short).optional(),
})

export const overviewQuerySchema = z.object({
  startDate: dateOnly.optional(),
  endDate: dateOnly.optional(),
})

export const zapsignConfigSchema = z.object({
  apiToken: z.string().trim().max(400).optional(),
  sandbox: z.boolean().optional(),
  active: z.boolean().optional(),
})

export const asaasConfigSchema = z.object({
  apiKey: z.string().trim().max(600).optional(),
  sandbox: z.boolean().optional(),
  active: z.boolean().optional(),
})

export const subaccountSchema = z.object({
  name: requiredText(200, 'Nome'),
  email: z.string().trim().email('E-mail inválido').max(LIMITS.short),
  cpfCnpj: z.string().trim().min(11).max(20),
  mobilePhone: z.string().trim().min(10).max(20),
  incomeValue: z.coerce.number().finite().min(0),
  address: requiredText(200, 'Endereço'),
  addressNumber: requiredText(20, 'Número'),
  province: requiredText(100, 'Bairro'),
  postalCode: z.string().trim().min(8).max(9),
  birthDate: dateOnly.optional().or(z.literal('')),
  companyType: z.enum(['MEI', 'LIMITED', 'INDIVIDUAL', 'ASSOCIATION']).optional(),
})
export type SubaccountInput = z.infer<typeof subaccountSchema>
