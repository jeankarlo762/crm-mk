import crypto from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../config/database'
import { httpError } from '../utils/errors'
import { audit } from '../utils/audit'
import { BriefingField, BriefingType } from '../schemas/briefing.schema'

const f = (id: string, label: string, fieldType: BriefingField['fieldType'], required = true, helpText?: string): BriefingField =>
  ({ id, label, fieldType, required, ...(helpText ? { helpText } : {}) })

/** Modelos iniciais (editáveis na tela Briefings). Criados sob demanda quando não existe nenhum template ativo do tipo. */
const DEFAULTS: Record<BriefingType, { name: string; fields: BriefingField[] }> = {
  CADASTRO: {
    name: 'Briefing de cadastro',
    fields: [f('info', 'Dados da empresa e do contato', 'BUSINESS_INFO', true, 'Usamos estes dados no contrato e no cadastro da sua arena.')],
  },
  CONFIGURACAO: {
    name: 'Briefing de configuração',
    fields: [
      f('quadras', 'Quadras', 'COURTS_LIST', true, 'Cadastre cada quadra com esporte e valores.'),
      f('horarios', 'Horário de funcionamento', 'BUSINESS_HOURS', true),
      f('taxas', 'Taxas das formas de pagamento', 'PAYMENT_FEES', false),
      f('faixas', 'Faixas de horário (horário nobre / promoção)', 'TIME_PERIODS', false),
      f('bar_cat', 'Categorias do bar', 'BAR_CATEGORIES', false),
      f('bar_prod', 'Produtos do bar', 'BAR_PRODUCTS', false),
      f('cupons', 'Cupons de desconto', 'COUPONS', false),
      f('usuarios', 'Usuários e cargos', 'USERS', true, 'As senhas são geradas pela equipe MK.'),
      f('link', 'Link público de agendamento', 'PUBLIC_SLUG', false, 'Ex.: arena-do-ze'),
    ],
  },
}

export async function listTemplates() {
  for (const type of Object.keys(DEFAULTS) as BriefingType[]) {
    const has = await prisma.briefingTemplate.count({ where: { type } })
    if (!has) await prisma.briefingTemplate.create({ data: { type, name: DEFAULTS[type].name, fields: DEFAULTS[type].fields as unknown as Prisma.InputJsonValue } })
  }
  return prisma.briefingTemplate.findMany({ orderBy: [{ type: 'asc' }, { createdAt: 'asc' }] })
}

/** Só um template ativo por tipo: ativar um desativa os demais do mesmo tipo. */
async function exclusiveActive(tx: Prisma.TransactionClient, type: string, keepId: string) {
  await tx.briefingTemplate.updateMany({ where: { type, id: { not: keepId }, active: true }, data: { active: false } })
}

export async function createTemplate(input: { type: BriefingType; name: string; active: boolean; fields: BriefingField[] }) {
  return prisma.$transaction(async (tx) => {
    const t = await tx.briefingTemplate.create({ data: { type: input.type, name: input.name, active: input.active, fields: input.fields as unknown as Prisma.InputJsonValue } })
    if (t.active) await exclusiveActive(tx, t.type, t.id)
    return t
  })
}

export async function updateTemplate(id: string, input: { name?: string; active?: boolean; fields?: BriefingField[] }) {
  const cur = await prisma.briefingTemplate.findUnique({ where: { id } })
  if (!cur) throw httpError(404, 'Modelo não encontrado')
  return prisma.$transaction(async (tx) => {
    const t = await tx.briefingTemplate.update({
      where: { id },
      data: { ...(input.name !== undefined && { name: input.name }), ...(input.active !== undefined && { active: input.active }), ...(input.fields && { fields: input.fields as unknown as Prisma.InputJsonValue }) },
    })
    if (t.active) await exclusiveActive(tx, t.type, t.id)
    return t
  })
}

export async function deleteTemplate(id: string) {
  const used = await prisma.briefingRequest.count({ where: { templateId: id } })
  if (used) throw httpError(409, 'Este modelo já foi enviado a clientes. Desative-o em vez de excluir.')
  await prisma.briefingTemplate.delete({ where: { id } })
}

/** Cria o envio (e o link) do briefing do tipo pedido. Reenvia o mesmo link enquanto o último estiver pendente. */
export async function sendBriefing(customerId: string, type: BriefingType, userId?: string) {
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } })
  if (!customer) throw httpError(404, 'Cliente não encontrado')
  const pending = await prisma.briefingRequest.findFirst({ where: { customerId, type, status: 'PENDING' }, orderBy: { createdAt: 'desc' } })
  if (pending) return pending
  await listTemplates() // garante os modelos padrão
  const template = await prisma.briefingTemplate.findFirst({ where: { type, active: true }, orderBy: { createdAt: 'desc' } })
  if (!template) throw httpError(409, 'Não há modelo ativo para este tipo de briefing')
  const req = await prisma.briefingRequest.create({
    data: { customerId, templateId: template.id, type, token: crypto.randomBytes(24).toString('base64url'), templateSnapshot: { name: template.name, fields: template.fields } as Prisma.InputJsonValue },
  })
  audit('briefing.sent', { customerId, type, requestId: req.id, userId })
  return req
}

export async function listForCustomer(customerId: string) {
  return prisma.briefingRequest.findMany({ where: { customerId }, orderBy: { createdAt: 'desc' } })
}

// ── Página pública ───────────────────────────────────────────────────────────────────────────────────

export async function getPublic(token: string) {
  const r = await prisma.briefingRequest.findUnique({ where: { token }, include: { customer: { select: { name: true } } } })
  if (!r) throw httpError(404, 'Link inválido ou expirado')
  const snap = r.templateSnapshot as { name: string; fields: BriefingField[] }
  return { type: r.type, status: r.status, name: snap.name, fields: snap.fields, customerName: r.customer.name, answers: r.status === 'SUBMITTED' ? r.answers : null }
}

function isBlank(v: unknown) {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
}

/** Validação genérica por tipo. Os blocos estruturados de configuração são validados em detalhe pelo ArenaHub ao provisionar. */
export function validateAnswers(fields: BriefingField[], answers: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const errors: string[] = []
  for (const field of fields) {
    const v = answers[field.id]
    if (isBlank(v)) {
      if (field.required) errors.push(`"${field.label}" é obrigatório`)
      continue
    }
    switch (field.fieldType) {
      case 'TEXT': case 'TEXTAREA': case 'DATE': case 'PUBLIC_SLUG':
        if (typeof v !== 'string' || v.length > 5000) errors.push(`"${field.label}" inválido`); else out[field.id] = v.trim()
        break
      case 'NUMBER':
        if (!Number.isFinite(Number(v))) errors.push(`"${field.label}" deve ser um número`); else out[field.id] = Number(v)
        break
      case 'BOOLEAN': out[field.id] = Boolean(v); break
      case 'SELECT':
        if (typeof v !== 'string' || !field.options?.includes(v)) errors.push(`"${field.label}": opção inválida`); else out[field.id] = v
        break
      case 'MULTISELECT':
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !field.options?.includes(x))) errors.push(`"${field.label}": opção inválida`); else out[field.id] = v
        break
      case 'BUSINESS_INFO': {
        const o = v as Record<string, unknown>
        const need = ['arenaName', 'ownerName', 'legalName', 'contactName', 'email', 'phone', 'document']
        const miss = need.filter((k) => typeof o?.[k] !== 'string' || !(o[k] as string).trim())
        if (typeof v !== 'object' || miss.length) errors.push(`"${field.label}": preencha ${miss.join(', ')}`)
        else if (!/^\S+@\S+\.\S+$/.test(o.email as string)) errors.push('E-mail inválido')
        else out[field.id] = v
        break
      }
      default: // blocos estruturados: precisam ser lista/objeto; formato fino é validado no provisionamento
        if (typeof v !== 'object') errors.push(`"${field.label}" inválido`); else out[field.id] = v
    }
  }
  if (errors.length) throw httpError(400, errors.join('; '))
  return out
}

export async function submitPublic(token: string, answers: Record<string, unknown>) {
  const r = await prisma.briefingRequest.findUnique({ where: { token } })
  if (!r) throw httpError(404, 'Link inválido ou expirado')
  if (r.status === 'SUBMITTED') throw httpError(409, 'Este briefing já foi enviado')
  const snap = r.templateSnapshot as unknown as { fields: BriefingField[] }
  const clean = validateAnswers(snap.fields, answers)
  const updated = await prisma.briefingRequest.update({ where: { id: r.id }, data: { answers: clean as Prisma.InputJsonValue, status: 'SUBMITTED', submittedAt: new Date() } })
  audit('briefing.submitted', { customerId: r.customerId, type: r.type, requestId: r.id })
  return updated
}
