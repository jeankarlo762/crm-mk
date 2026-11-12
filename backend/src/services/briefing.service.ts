import crypto from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '../shared/config/database'
import { httpError } from '../shared/http/errors'
import { audit } from '../shared/audit'
import { BriefingField, BriefingType } from '../schemas/briefing.schema'
import { isValidBrazilianPhone, isValidCNPJ, validateBlock } from '../schemas/briefing-blocks.schema'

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
export async function sendBriefing(customerId: string, type: BriefingType, userId?: string, resend = false) {
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } })
  if (!customer) throw httpError(404, 'Cliente não encontrado')
  const pending = await prisma.briefingRequest.findFirst({ where: { customerId, type, status: 'PENDING' }, orderBy: { createdAt: 'desc' } })
  if (pending && !resend) return pending
  await listTemplates() // garante os modelos padrão
  const template = await prisma.briefingTemplate.findFirst({ where: { type, active: true }, orderBy: { createdAt: 'desc' } })
  if (!template) throw httpError(409, 'Não há modelo ativo para este tipo de briefing')
  // Reenvio: o novo link já abre com as respostas anteriores preenchidas (o cliente só corrige o que falta) e
  // os links pendentes antigos deixam de valer.
  let seed: Prisma.InputJsonValue | undefined
  if (resend) {
    const last = await prisma.briefingRequest.findFirst({ where: { customerId, type, NOT: { answers: { equals: Prisma.DbNull } } }, orderBy: { createdAt: 'desc' } })
    if (last?.answers) seed = splitAnswers(last.answers).answers as Prisma.InputJsonValue
    await prisma.briefingRequest.deleteMany({ where: { customerId, type, status: 'PENDING' } })
  }
  const req = await prisma.briefingRequest.create({
    data: {
      customerId, templateId: template.id, type, token: crypto.randomBytes(24).toString('base64url'),
      templateSnapshot: { name: template.name, fields: template.fields } as Prisma.InputJsonValue,
      ...(seed ? { answers: seed } : {}),
    },
  })
  audit('briefing.sent', { customerId, type, requestId: req.id, userId, resend })
  return req
}

export async function listForCustomer(customerId: string) {
  const rows = await prisma.briefingRequest.findMany({ where: { customerId }, orderBy: { createdAt: 'desc' } })
  return rows.map((r) => (r.answers == null ? r : { ...r, answers: splitAnswers(r.answers).answers as Prisma.JsonObject }))
}

// ── Página pública ───────────────────────────────────────────────────────────────────────────────────

/** Chave reservada dentro de `answers` que guarda o índice da etapa do rascunho. Nunca sai para fora do serviço. */
const STEP_KEY = '__step'
const DRAFT_MAX_BYTES = 1024 * 1024

function splitAnswers(raw: unknown): { answers: Record<string, unknown>; step: number | null } {
  const { [STEP_KEY]: step, ...answers } = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>
  return { answers, step: typeof step === 'number' && Number.isInteger(step) && step >= 0 ? step : null }
}

export async function getPublic(token: string) {
  const r = await prisma.briefingRequest.findUnique({ where: { token }, include: { customer: { select: { name: true } } } })
  if (!r) throw httpError(404, 'Link inválido ou expirado')
  const snap = r.templateSnapshot as { name: string; fields: BriefingField[] }
  const { answers, step } = splitAnswers(r.answers)
  return { type: r.type, status: r.status, name: snap.name, fields: snap.fields, customerName: r.customer.name, answers: r.answers == null ? null : answers, step }
}

/** Salva rascunho parcial (sem validar o conteúdo) enquanto o briefing está pendente. */
export async function saveDraft(token: string, input: { answers: Record<string, unknown>; step?: number }) {
  const r = await prisma.briefingRequest.findUnique({ where: { token }, select: { id: true, status: true, answers: true } })
  if (!r) throw httpError(404, 'Link inválido ou expirado')
  if (r.status === 'SUBMITTED') throw httpError(409, 'Este briefing já foi enviado')
  const { answers: clean } = splitAnswers(input.answers)
  const step = input.step ?? splitAnswers(r.answers).step
  const data = { ...clean, ...(step !== null && step !== undefined && { [STEP_KEY]: step }) }
  if (Buffer.byteLength(JSON.stringify(data)) > DRAFT_MAX_BYTES) throw httpError(413, 'Rascunho grande demais')
  const res = await prisma.briefingRequest.updateMany({ where: { id: r.id, status: 'PENDING' }, data: { answers: data as Prisma.InputJsonValue } })
  if (!res.count) throw httpError(409, 'Este briefing já foi enviado')
  return { savedAt: new Date().toISOString() }
}

function isBlank(v: unknown) {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
}

type FieldIssue = { fieldId: string; path: (string | number)[]; message: string }

const ITEM_NOUN: Record<string, string> = {
  PAYMENT_FEES: 'forma', BAR_CATEGORIES: 'categoria', BAR_PRODUCTS: 'produto', TIME_PERIODS: 'faixa', COUPONS: 'cupom', USERS: 'usuário', BUSINESS_HOURS: 'dia',
}

/** Texto amigável: 'Quadras: Quadra 2: Nome obrigatório' / 'Faixas de horário (faixa 1): ...'. Índice humano (começa em 1). */
function issueText(field: BriefingField, path: (string | number)[], message: string): string {
  const idx = typeof path[0] === 'number' ? path[0] + 1 : null
  if (idx === null) return `${field.label}: ${message}`
  if (field.fieldType === 'COURTS_LIST') return `${field.label}: Quadra ${idx}: ${message}`
  return `${field.label} (${ITEM_NOUN[field.fieldType] ?? 'item'} ${idx}): ${message}`
}

/** Valida as respostas contra o snapshot do template e devolve os valores normalizados. Lança 400 com `errors: [{ fieldId, path, message }]`. */
export function validateAnswers(fields: BriefingField[], answers: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const issues: FieldIssue[] = []
  const texts: string[] = []
  const add = (fieldId: string, path: (string | number)[], message: string, text: string) => {
    issues.push({ fieldId, path, message })
    texts.push(text)
  }
  const simple = (field: BriefingField, message: string) => add(field.id, [], message, message)

  for (const field of fields) {
    const v = answers[field.id]
    const forceCheck = field.fieldType === 'USERS' // o ArenaHub exige ao menos 1 usuário, mesmo se a pergunta não for obrigatória
    if (isBlank(v) && !forceCheck) {
      if (field.required) simple(field, `"${field.label}" é obrigatório`)
      continue
    }
    switch (field.fieldType) {
      case 'TEXT': case 'TEXTAREA': case 'DATE':
        if (typeof v !== 'string' || v.length > 5000) simple(field, `"${field.label}" inválido`); else out[field.id] = v.trim()
        break
      case 'NUMBER':
        if (!Number.isFinite(Number(v))) simple(field, `"${field.label}" deve ser um número`); else out[field.id] = Number(v)
        break
      case 'BOOLEAN': out[field.id] = Boolean(v); break
      case 'SELECT':
        if (typeof v !== 'string' || !field.options?.includes(v)) simple(field, `"${field.label}": opção inválida`); else out[field.id] = v
        break
      case 'MULTISELECT':
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !field.options?.includes(x))) simple(field, `"${field.label}": opção inválida`); else out[field.id] = v
        break
      case 'BUSINESS_INFO': {
        const o = v as Record<string, unknown>
        const need = ['arenaName', 'ownerName', 'legalName', 'contactName', 'email', 'phone', 'document']
        const miss = need.filter((k) => typeof o?.[k] !== 'string' || !(o[k] as string).trim())
        if (typeof v !== 'object' || v === null || Array.isArray(v) || miss.length) {
          const msg = `"${field.label}": preencha ${miss.join(', ')}`
          if (miss.length && typeof v === 'object' && v !== null) miss.forEach((k) => add(field.id, [k], msg, msg)); else simple(field, `"${field.label}" inválido`)
          break
        }
        const bad: [string, string][] = []
        if (!/^\S+@\S+\.\S+$/.test(o.email as string)) bad.push(['email', 'E-mail inválido'])
        if (!isValidCNPJ(o.document as string)) bad.push(['document', 'CNPJ inválido'])
        if (!isValidBrazilianPhone(o.phone as string)) bad.push(['phone', 'Telefone inválido (informe DDD + número)'])
        if (typeof o.phone2 === 'string' && o.phone2.trim() && !isValidBrazilianPhone(o.phone2)) bad.push(['phone2', 'Telefone 2 inválido (informe DDD + número)'])
        if (bad.length) bad.forEach(([k, m]) => add(field.id, [k], m, m))
        else out[field.id] = v
        break
      }
      case 'COURTS_LIST': case 'BUSINESS_HOURS': case 'PAYMENT_FEES': case 'BAR_CATEGORIES': case 'BAR_PRODUCTS':
      case 'TIME_PERIODS': case 'COUPONS': case 'USERS': case 'PUBLIC_SLUG': {
        const r = validateBlock(field.fieldType, field.fieldType === 'USERS' && isBlank(v) ? [] : v)
        if (r.ok) out[field.id] = r.value
        else r.issues.forEach((i) => add(field.id, i.path, i.message, issueText(field, i.path, i.message)))
        break
      }
      default:
        if (typeof v !== 'object') simple(field, `"${field.label}" inválido`); else out[field.id] = v
    }
  }

  // Checagem cruzada: categoria do produto deve existir na lista de categorias do mesmo briefing (se ela não for vazia).
  const catField = fields.find((x) => x.fieldType === 'BAR_CATEGORIES')
  const prodField = fields.find((x) => x.fieldType === 'BAR_PRODUCTS')
  const cats = catField && Array.isArray(out[catField.id]) ? (out[catField.id] as string[]) : []
  if (prodField && cats.length && Array.isArray(out[prodField.id])) {
    const known = new Set(cats.map((c) => c.trim().toLowerCase()))
    ;(out[prodField.id] as { category?: string }[]).forEach((p, i) => {
      const c = p.category?.trim()
      if (c && !known.has(c.toLowerCase())) {
        const msg = `Categoria "${c}" não está na lista de categorias do bar`
        add(prodField.id, [i, 'category'], msg, issueText(prodField, [i, 'category'], msg))
      }
    })
  }

  if (issues.length) {
    const shown = texts.slice(0, 10)
    const message = shown.join('; ') + (texts.length > 10 ? ` (e mais ${texts.length - 10} erro(s))` : '')
    throw httpError(400, message, { errors: issues.slice(0, 50) })
  }
  return out
}

/**
 * Edição pela equipe (CRM): grava as respostas do briefing mais recente do tipo, validando contra o snapshot dele
 * (mesmas regras do link público). Se o cliente ainda não respondeu, a resposta da equipe vale como envio.
 * Sem nenhum envio ainda, cria um (com o modelo ativo) para ter onde gravar.
 */
export async function saveAnswersByTeam(customerId: string, type: BriefingType, answers: Record<string, unknown>, userId: string) {
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } })
  if (!customer) throw httpError(404, 'Cliente não encontrado')
  let r = await prisma.briefingRequest.findFirst({ where: { customerId, type }, orderBy: { createdAt: 'desc' } })
  if (!r) r = await sendBriefing(customerId, type, userId)
  const snap = r.templateSnapshot as unknown as { fields: BriefingField[] }
  const clean = validateAnswers(snap.fields, splitAnswers(answers).answers)
  const wasPending = r.status !== 'SUBMITTED'
  const updated = await prisma.briefingRequest.update({
    where: { id: r.id },
    data: { answers: clean as Prisma.InputJsonValue, status: 'SUBMITTED', submittedAt: r.submittedAt ?? new Date() },
  })
  audit('briefing.edited_by_team', { customerId, type, requestId: r.id, userId, wasPending })
  return { request: updated, wasPending }
}

export async function submitPublic(token: string, answers: Record<string, unknown>) {
  const r = await prisma.briefingRequest.findUnique({ where: { token } })
  if (!r) throw httpError(404, 'Link inválido ou expirado')
  if (r.status === 'SUBMITTED') throw httpError(409, 'Este briefing já foi enviado')
  const snap = r.templateSnapshot as unknown as { fields: BriefingField[] }
  const clean = validateAnswers(snap.fields, splitAnswers(answers).answers)
  const updated = await prisma.briefingRequest.update({ where: { id: r.id }, data: { answers: clean as Prisma.InputJsonValue, status: 'SUBMITTED', submittedAt: new Date() } })
  audit('briefing.submitted', { customerId: r.customerId, type: r.type, requestId: r.id })
  return updated
}
