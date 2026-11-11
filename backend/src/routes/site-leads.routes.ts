import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../shared/config/database'
import { requireInboundApiKey } from '../shared/http/inbound-api-key'
import { audit } from '../shared/audit'
import { httpError } from '../shared/http/errors'
import { LIMITS, optionalText, requiredText } from '../shared/http/validation'

/** Formulário "Tenho interesse" do site público, repassado pelo ArenaHub (POST /api/public/leads de lá). */
const siteLeadSchema = z.object({
  contactName: requiredText(120, 'Nome'),
  arenaName: requiredText(120, 'Nome da arena'),
  address: optionalText(200),
  phone: requiredText(30, 'Telefone'),
  email: z.string().trim().toLowerCase().email('E-mail inválido').max(LIMITS.short),
})

export const SITE_LEAD_SOURCE = 'Site'

export async function siteLeadRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireInboundApiKey)

  app.post('/', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const input = siteLeadSchema.parse(request.body)
    // Primeira etapa em aberto do funil, sem responsável: a equipe distribui.
    const stage = await prisma.stage.findFirst({ where: { kind: 'OPEN' }, orderBy: { position: 'asc' } })
    if (!stage) throw httpError(503, 'Funil sem etapa em aberto')

    const lead = await prisma.lead.create({
      data: {
        name: input.arenaName,
        contactName: input.contactName,
        email: input.email,
        phone: input.phone,
        source: SITE_LEAD_SOURCE,
        notes: input.address ? `Endereço: ${input.address}` : null,
        stageId: stage.id,
        activities: { create: { type: 'NOTE', content: 'Lead recebido pelo formulário do site' } },
      },
      select: { id: true },
    })
    audit('lead.site_inbound', { leadId: lead.id })
    return reply.status(201).send({ id: lead.id })
  })
}
