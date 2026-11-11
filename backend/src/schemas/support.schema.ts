import { z } from 'zod'
import { LIMITS, optionalText, requiredText } from '../shared/http/validation'

export const TICKET_STATUS = ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED'] as const
export const TICKET_PRIORITY = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const
export type TicketStatus = (typeof TICKET_STATUS)[number]

// Extensões que o navegador pode interpretar como documento/script ao abrir via data: URI
// (um atendente abrindo o anexo em nova aba). Bloqueadas para o anexo nunca executar script.
const DANGEROUS_ATTACHMENT_EXTENSIONS = new Set(['svg', 'svgz', 'html', 'htm', 'xhtml', 'xml', 'js', 'mjs'])
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024 // 2 MB
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/

/** Anexa validação de attachmentBase64/attachmentName: os dois juntos, extensão segura, base64 válido, até 2 MB. */
export function withAttachment<T extends z.ZodRawShape>(shape: T) {
  return z
    .object({
      ...shape,
      attachmentBase64: z.string().optional().nullable(),
      attachmentName: z.string().max(200).optional().nullable(),
    })
    .superRefine((data, ctx) => {
      if (!data.attachmentBase64 && !data.attachmentName) return
      if (!data.attachmentName) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['attachmentName'], message: 'Nome do anexo obrigatório' })
        return
      }
      const ext = data.attachmentName.split('.').pop()?.toLowerCase() ?? ''
      if (DANGEROUS_ATTACHMENT_EXTENSIONS.has(ext)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['attachmentName'], message: 'Tipo de arquivo não permitido' })
      }
      if (!data.attachmentBase64) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['attachmentBase64'], message: 'Conteúdo do anexo obrigatório' })
        return
      }
      if (!BASE64_RE.test(data.attachmentBase64)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['attachmentBase64'], message: 'Anexo inválido (base64 malformado)' })
        return
      }
      if ((data.attachmentBase64.length * 3) / 4 > MAX_ATTACHMENT_BYTES) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['attachmentBase64'], message: 'Anexo maior que 2MB' })
      }
    })
}

export const createTicketSchema = withAttachment({
  customerId: z.string().max(64).nullish(),
  customerName: optionalText(LIMITS.short),
  contactName: optionalText(LIMITS.short),
  contactEmail: z.union([z.string().trim().max(LIMITS.short).email('Email inválido'), z.literal(''), z.null()]).optional().transform((v) => v || null),
  contactPhone: optionalText(40),
  title: requiredText(200, 'Título'),
  description: requiredText(LIMITS.long, 'Descrição'),
  category: optionalText(LIMITS.short),
  priority: z.enum(TICKET_PRIORITY).default('NORMAL'),
  assigneeId: z.string().max(64).nullish(),
})

export const updateTicketSchema = z
  .object({
    title: requiredText(200, 'Título'),
    status: z.enum(TICKET_STATUS),
    priority: z.enum(TICKET_PRIORITY),
    category: optionalText(LIMITS.short),
    assigneeId: z.string().max(64).nullable(),
    customerId: z.string().max(64).nullable(),
  })
  .partial()
  .refine((d) => Object.keys(d).length > 0, 'Nada para atualizar')

export const sendMessageSchema = withAttachment({
  body: z.string().trim().min(1, 'Mensagem obrigatória').max(LIMITS.long),
  internal: z.boolean().default(false),
})

export const listTicketsQuerySchema = z.object({
  status: z.enum(TICKET_STATUS).optional(),
  customerId: z.string().max(64).optional(),
  assigneeId: z.union([z.string().max(64), z.literal('none')]).optional(),
  priority: z.enum(TICKET_PRIORITY).optional(),
  q: z.string().trim().max(LIMITS.short).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})

// ── Entrada vinda do ArenaHub (rota pública com chave de API) ──
export const inboundTicketSchema = withAttachment({
  externalId: z.string().min(1).max(64),
  externalTenantId: z.string().max(64).nullish(),
  tenantName: optionalText(LIMITS.short),
  userName: optionalText(LIMITS.short),
  userEmail: z.union([z.string().trim().max(LIMITS.short).email(), z.literal(''), z.null()]).optional().transform((v) => v || null),
  title: requiredText(200, 'Título'),
  description: requiredText(LIMITS.long, 'Descrição'),
  // Situação do ticket no sistema de origem; sem ela, entra como OPEN (padrão do modelo).
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']).optional(),
  createdAt: z.string().datetime().optional(),
})

export const inboundMessageSchema = withAttachment({
  externalId: z.string().min(1).max(64),
  authorName: optionalText(LIMITS.short),
  body: z.string().trim().min(1).max(LIMITS.long),
  createdAt: z.string().datetime().optional(),
})
