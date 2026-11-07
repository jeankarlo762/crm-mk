import { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { prisma } from '../config/database'
import { authenticate, isRestricted } from '../middlewares/auth'
import { httpError } from '../utils/errors'
import { audit } from '../utils/audit'
import { idParam } from '../utils/validation'
import { createProposalSchema, listProposalsQuery, updateProposalSchema, type ProposalItem } from '../schemas/proposal.schema'
import { dealTotal } from '../utils/deal'
import { getSettings } from '../services/contract-settings.service'
import { generateProposalPdf, proposalCode } from '../services/proposal-pdf.service'

const include = {
  lead: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.ProposalInclude

type ProposalRow = Prisma.ProposalGetPayload<{ include: typeof include }>

function serialize(p: ProposalRow) {
  const monthlyValue = Number(p.monthlyValue)
  const setupValue = Number(p.setupValue)
  return {
    ...p,
    code: proposalCode(p.number),
    items: (Array.isArray(p.items) ? p.items : []) as unknown as ProposalItem[],
    monthlyValue,
    setupValue,
    total: dealTotal(monthlyValue, setupValue, p.termMonths, p.freeMonths),
  }
}

/** Vendedor só vê propostas que ele criou ou de leads dele; gerente/admin veem todas. */
function scope(request: FastifyRequest): Prisma.ProposalWhereInput {
  return isRestricted(request) ? { OR: [{ createdById: request.user.id }, { lead: { ownerId: request.user.id } }] } : {}
}

async function findScoped(request: FastifyRequest, id: string) {
  const proposal = await prisma.proposal.findFirst({ where: { id, ...scope(request) }, include })
  if (!proposal) throw httpError(404, 'Proposta não encontrada')
  return proposal
}

/** Garante que o lead existe e que o vendedor só vincula proposta a lead dele. */
async function assertLeadAccess(request: FastifyRequest, leadId: string) {
  const lead = await prisma.lead.findFirst({ where: { id: leadId, ...(isRestricted(request) ? { ownerId: request.user.id } : {}) }, select: { id: true } })
  if (!lead) throw httpError(404, 'Lead não encontrado')
}

const asciiSlug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) || 'cliente'

export async function proposalRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  app.get('/', async (request, reply) => {
    const q = listProposalsQuery.parse(request.query)
    const number = q.q ? Number(q.q.replace(/\D/g, '')) : NaN
    const where: Prisma.ProposalWhereInput = {
      ...(q.leadId && { leadId: q.leadId }),
      ...(q.q && {
        OR: [
          { clientName: { contains: q.q, mode: 'insensitive' } },
          { clientContact: { contains: q.q, mode: 'insensitive' } },
          ...(Number.isInteger(number) && number > 0 && number < 2_000_000_000 ? [{ number }] : []),
        ],
      }),
      ...scope(request),
    }
    const rows = await prisma.proposal.findMany({ where, include, orderBy: { createdAt: 'desc' }, take: q.limit })
    return reply.send(rows.map(serialize))
  })

  app.post('/', async (request, reply) => {
    const { leadId, ...input } = createProposalSchema.parse(request.body)
    if (leadId) await assertLeadAccess(request, leadId)

    const created = await prisma.proposal.create({
      data: {
        leadId: leadId ?? null,
        title: input.title ?? undefined,
        clientName: input.clientName,
        clientDocument: input.clientDocument ?? null,
        clientContact: input.clientContact ?? null,
        clientEmail: input.clientEmail ?? null,
        clientPhone: input.clientPhone ?? null,
        clientAddress: input.clientAddress ?? null,
        scope: input.scope ?? null,
        items: input.items as unknown as Prisma.InputJsonValue,
        monthlyValue: input.monthlyValue,
        setupValue: input.setupValue,
        setupInstallments: input.setupInstallments,
        termMonths: input.termMonths,
        freeMonths: input.freeMonths,
        paymentDay: input.paymentDay ?? null,
        startDate: input.startDate ?? null,
        validUntil: input.validUntil ?? null,
        notes: input.notes ?? null,
        createdById: request.user.id,
      },
      include,
    })
    audit('proposal.created', { proposalId: created.id, number: created.number, leadId: leadId ?? null, by: request.user.id })
    return reply.status(201).send(serialize(created))
  })

  app.get('/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(serialize(await findScoped(request, id)))
  })

  app.patch('/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const { leadId, items, title, ...input } = updateProposalSchema.parse(request.body)
    const current = await findScoped(request, id)
    if (leadId) await assertLeadAccess(request, leadId)

    // Depois de editar, o preço continua precisando existir (mensal ou implantação).
    const monthly = input.monthlyValue ?? Number(current.monthlyValue)
    const setup = input.setupValue ?? Number(current.setupValue)
    if (monthly + setup <= 0) throw httpError(400, 'Informe o valor mensal ou o valor de implantação')

    const term = input.termMonths ?? current.termMonths
    const free = input.freeMonths ?? current.freeMonths
    if (free > term) throw httpError(400, 'Os meses grátis não podem passar do prazo')

    const updated = await prisma.proposal.update({
      where: { id },
      data: {
        ...input,
        ...(title !== undefined && { title: title ?? 'Proposta Comercial' }), // título apagado volta ao padrão
        ...(leadId !== undefined && { leadId }),
        ...(items !== undefined && { items: items as unknown as Prisma.InputJsonValue }),
      },
      include,
    })
    audit('proposal.updated', { proposalId: id, by: request.user.id })
    return reply.send(serialize(updated))
  })

  app.delete('/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const current = await findScoped(request, id)
    await prisma.proposal.delete({ where: { id } })
    audit('proposal.deleted', { proposalId: id, number: current.number, by: request.user.id })
    return reply.send({ success: true })
  })

  // PDF da proposta (sempre gerado na hora, com os dados atuais e a identidade da empresa em Contratos > Configurações).
  app.get('/:id/pdf', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const p = await findScoped(request, id)
    const buffer = await generateProposalPdf({
      ...serialize(p),
      settings: await getSettings(),
    })
    const filename = `proposta-${proposalCode(p.number).toLowerCase()}-${asciiSlug(p.clientName)}.pdf`
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .send(buffer)
  })
}
