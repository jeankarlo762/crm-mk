import { Prisma } from '@prisma/client'
import { prisma } from '../shared/config/database'
import { httpError } from '../shared/http/errors'
import { audit } from '../shared/audit'
import { onContractSigned } from './onboarding.service'
import { generateContractPdf, type ContractPdfInput } from './contract-pdf.service'
import { createDocument, parseWebhook } from './zapsign.service'
import { getSettings, isPlaceholderDocument } from './contract-settings.service'
import { contractItemSchema, type ContractInput, type ContractItem } from '../schemas/financial.schema'

const contractInclude = {
  customer: { select: { id: true, name: true } },
  lead: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  // Contrato assinado anexado (o mais recente); o arquivo em si nunca vem na listagem.
  documents: { where: { kind: 'SIGNED_CONTRACT' }, orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, fileName: true, size: true, createdAt: true } },
} satisfies Prisma.ContractInclude

type ContractRow = Prisma.ContractGetPayload<{ include: typeof contractInclude }>

function parseItems(raw: Prisma.JsonValue | null): ContractItem[] {
  if (!Array.isArray(raw)) return []
  const out: ContractItem[] = []
  for (const r of raw) {
    const p = contractItemSchema.safeParse(r)
    if (p.success) out.push(p.data)
  }
  return out
}

export function serialize(c: ContractRow) {
  const { documents, ...rest } = c
  return { ...rest, signedDocument: documents[0] ?? null, monthlyValue: Number(c.monthlyValue), setupFee: Number(c.setupFee), items: parseItems(c.items) }
}

function toDate(s: string | null | undefined): Date | null {
  return s ? new Date(`${s}T00:00:00Z`) : null
}

export async function listContracts(f: { status?: string; customerId?: string; leadId?: string; q?: string }) {
  const where: Prisma.ContractWhereInput = {
    ...(f.status && { status: f.status }),
    ...(f.customerId && { customerId: f.customerId }),
    ...(f.leadId && { leadId: f.leadId }),
    ...(f.q && {
      OR: [
        { clientName: { contains: f.q, mode: 'insensitive' } },
        { clientDocument: { contains: f.q } },
        { clientEmail: { contains: f.q, mode: 'insensitive' } },
      ],
    }),
  }
  const rows = await prisma.contract.findMany({ where, include: contractInclude, orderBy: { createdAt: 'desc' }, take: 500 })
  return rows.map(serialize)
}

export async function getContract(id: string) {
  const c = await prisma.contract.findUnique({ where: { id }, include: contractInclude })
  if (!c) throw httpError(404, 'Contrato não encontrado')
  return c
}

async function resolveLinks(input: Partial<ContractInput>) {
  if (input.customerId) {
    const c = await prisma.customer.findUnique({ where: { id: input.customerId }, select: { id: true } })
    if (!c) throw httpError(400, 'Cliente não encontrado')
  }
  if (input.leadId) {
    const l = await prisma.lead.findUnique({ where: { id: input.leadId }, select: { id: true } })
    if (!l) throw httpError(400, 'Lead não encontrado')
  }
}

function dataFrom(input: Partial<ContractInput>): Prisma.ContractUncheckedUpdateInput {
  const d: Prisma.ContractUncheckedUpdateInput = {}
  if (input.customerId !== undefined) d.customerId = input.customerId || null
  if (input.leadId !== undefined) d.leadId = input.leadId || null
  if (input.clientName !== undefined) d.clientName = input.clientName
  if (input.clientDocument !== undefined) d.clientDocument = input.clientDocument
  if (input.clientEmail !== undefined) d.clientEmail = input.clientEmail
  if (input.clientPhone !== undefined) d.clientPhone = input.clientPhone
  if (input.clientAddress !== undefined) d.clientAddress = input.clientAddress
  if (input.title !== undefined) d.title = input.title || 'Contrato de Prestação de Serviço'
  if (input.serviceObject !== undefined) d.serviceObject = input.serviceObject
  if (input.monthlyValue !== undefined) d.monthlyValue = input.monthlyValue
  if (input.setupFee !== undefined) d.setupFee = input.setupFee
  if (input.setupFeeInstallments !== undefined) d.setupFeeInstallments = input.setupFeeInstallments
  if (input.items !== undefined) d.items = input.items === null ? Prisma.DbNull : (input.items as Prisma.InputJsonValue)
  if (input.paymentDay !== undefined) d.paymentDay = input.paymentDay
  if (input.startDate !== undefined) d.startDate = toDate(input.startDate)
  if (input.durationMonths !== undefined) d.durationMonths = input.durationMonths
  if (input.bodyText !== undefined) d.bodyText = input.bodyText
  if (input.notes !== undefined) d.notes = input.notes
  return d
}

export async function createContract(input: ContractInput, createdById: string) {
  await resolveLinks(input)
  const c = await prisma.contract.create({
    data: { ...(dataFrom(input) as Prisma.ContractUncheckedCreateInput), clientName: input.clientName, createdById },
    include: contractInclude,
  })
  audit('contract.created', { contractId: c.id, userId: createdById, customerId: c.customerId })
  return serialize(c)
}

export async function updateContract(id: string, input: Partial<ContractInput>) {
  const existing = await getContract(id)
  // Um contrato já enviado/assinado não tem os termos alterados: cancele ou crie outro.
  if (existing.status !== 'DRAFT') throw httpError(409, 'Só é possível editar contratos em rascunho. Cancele ou crie um novo.')
  await resolveLinks(input)
  const c = await prisma.contract.update({ where: { id }, data: dataFrom(input), include: contractInclude })
  return serialize(c)
}

/**
 * Exclui o contrato em qualquer situação (rascunho, enviado, assinado ou cancelado).
 * Rascunho: qualquer perfil do Financeiro apaga. Contrato já enviado, assinado ou cancelado é um registro
 * formal, então só administrador remove — e a trilha de auditoria guarda o que foi apagado.
 * O arquivo assinado anexado continua na ficha do cliente (o vínculo com o contrato é só desfeito);
 * o documento que estiver no ZapSign não é tocado.
 */
export async function deleteContract(id: string, actor: { id: string; role: string }) {
  const existing = await getContract(id)
  if (existing.status !== 'DRAFT' && actor.role !== 'ADMIN') {
    throw httpError(403, 'Só um administrador pode excluir um contrato que já foi enviado, assinado ou cancelado')
  }
  await prisma.contract.delete({ where: { id } })
  audit('contract.deleted', {
    contractId: id,
    userId: actor.id,
    status: existing.status,
    signedAt: existing.signedAt,
    customerId: existing.customerId,
    clientName: existing.clientName,
  })
}

export async function cancelContract(id: string, userId: string) {
  const existing = await getContract(id)
  if (existing.status === 'SIGNED') throw httpError(409, 'Contrato assinado não pode ser cancelado por aqui')
  const c = await prisma.contract.update({ where: { id }, data: { status: 'CANCELLED' }, include: contractInclude })
  audit('contract.cancelled', { contractId: id, userId })
  return serialize(c)
}

async function toPdfInput(c: ContractRow): Promise<ContractPdfInput> {
  return {
    settings: await getSettings(),
    items: parseItems(c.items),
    setupFeeInstallments: c.setupFeeInstallments,
    clientPhone: c.clientPhone,
    id: c.id,
    title: c.title,
    clientName: c.clientName,
    clientDocument: c.clientDocument,
    clientEmail: c.clientEmail,
    clientAddress: c.clientAddress,
    serviceObject: c.serviceObject,
    monthlyValue: Number(c.monthlyValue),
    setupFee: Number(c.setupFee),
    paymentDay: c.paymentDay,
    startDate: c.startDate,
    durationMonths: c.durationMonths,
    bodyText: c.bodyText,
  }
}

export async function generatePdf(id: string): Promise<{ buffer: Buffer; filename: string }> {
  const c = await getContract(id)
  const buffer = await generateContractPdf(await toPdfInput(c))
  const safeName = c.clientName.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()
  return { buffer, filename: `contrato-${safeName}-${c.id.slice(-6)}.pdf` }
}

// Gera o PDF e envia para assinatura via ZapSign.
export async function sendForSignature(id: string, userId: string) {
  const c = await getContract(id)
  if (c.status === 'SIGNED') throw httpError(409, 'Contrato já assinado')
  if (c.status === 'CANCELLED') throw httpError(409, 'Contrato cancelado')
  if (!c.clientEmail && !c.clientPhone) throw httpError(400, 'Informe e-mail ou telefone do cliente para enviar a assinatura')
  const pdfInput = await toPdfInput(c)
  if (isPlaceholderDocument(pdfInput.settings.companyDocument)) {
    throw httpError(400, 'Preencha o CNPJ da CONTRATADA em Financeiro → Configurações antes de enviar contratos')
  }

  const buffer = await generateContractPdf(pdfInput)
  const { token, signUrl } = await createDocument({
    name: `${c.title} — ${c.clientName}`,
    base64Pdf: buffer.toString('base64'),
    signerName: c.clientName,
    signerEmail: c.clientEmail,
    signerPhone: c.clientPhone,
    externalId: c.id,
  })
  const updated = await prisma.contract.update({ where: { id }, data: { status: 'SENT', zapsignToken: token, signUrl }, include: contractInclude })
  audit('contract.sent', { contractId: id, userId })
  return serialize(updated)
}

// Baixa manual (assinatura física ou fora do ZapSign). Mesmo efeito do webhook.
export async function markSigned(id: string, userId: string) {
  const c = await getContract(id)
  if (c.status === 'SIGNED') return serialize(c)
  if (c.status === 'CANCELLED') throw httpError(409, 'Contrato cancelado não pode ser marcado como assinado')
  const updated = await prisma.contract.update({ where: { id }, data: { status: 'SIGNED', signed: true, signedAt: new Date() }, include: contractInclude })
  audit('contract.signed', { contractId: id, userId, via: 'manual' })
  await onContractSigned(updated.customerId)
  return serialize(updated)
}

// Webhook do ZapSign: quando o cliente assina, dá baixa automática.
export async function handleWebhook(payload: unknown): Promise<{ handled: boolean }> {
  const w = parseWebhook(payload)
  if (!w.isSigned) return { handled: false }

  let contract = w.token ? await prisma.contract.findFirst({ where: { zapsignToken: w.token } }) : null
  if (!contract && w.externalId) contract = await prisma.contract.findUnique({ where: { id: w.externalId } })
  if (!contract) return { handled: false }
  if (contract.signed) return { handled: true }

  await prisma.contract.update({
    where: { id: contract.id },
    data: { status: 'SIGNED', signed: true, signedAt: new Date(), ...(w.signedFileUrl ? { signedPdfUrl: w.signedFileUrl } : {}) },
  })
  audit('contract.signed', { contractId: contract.id, via: 'zapsign' })
  await onContractSigned(contract.customerId)
  return { handled: true }
}
