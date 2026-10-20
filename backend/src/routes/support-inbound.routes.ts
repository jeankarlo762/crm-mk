import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { requireInboundApiKey } from '../middlewares/inbound-api-key'
import * as support from '../services/support.service'
import { inboundMessageSchema, inboundTicketSchema } from '../schemas/support.schema'

const strictLimit = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }
const externalParam = z.object({ externalId: z.string().min(1).max(64) })

/**
 * Entrada de tickets vindos do ArenaHub (ou de outro sistema), sem usuário logado:
 * autenticação por chave de API no header `x-api-key` (SUPPORT_INBOUND_API_KEY).
 */
export async function supportInboundRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireInboundApiKey)

  app.post('/tickets', strictLimit, async (request, reply) => {
    const input = inboundTicketSchema.parse(request.body)
    const r = await support.inboundTicket(input)
    return reply.status(r.created ? 201 : 200).send(r)
  })

  app.post('/tickets/:externalId/messages', strictLimit, async (request, reply) => {
    const { externalId } = externalParam.parse(request.params)
    const input = inboundMessageSchema.parse(request.body)
    const r = await support.inboundMessage(externalId, input)
    return reply.status(r.created ? 201 : 200).send(r)
  })

  // O ArenaHub consulta aqui as respostas da equipe para mostrar à arena.
  app.get('/tickets/:externalId/messages', async (request, reply) => {
    const { externalId } = externalParam.parse(request.params)
    return reply.send(await support.outboundMessages(externalId))
  })
}
