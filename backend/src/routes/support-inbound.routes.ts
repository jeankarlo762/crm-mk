import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import crypto from 'node:crypto'
import { z } from 'zod'
import { env } from '../config/env'
import * as support from '../services/support.service'
import { inboundMessageSchema, inboundTicketSchema } from '../schemas/support.schema'

/**
 * Entrada de tickets vindos do ArenaHub (ou de outro sistema), sem usuário logado:
 * autenticação por chave de API no header `x-api-key` (SUPPORT_INBOUND_API_KEY).
 * Sem a variável configurada, as rotas respondem 503 e nada entra.
 */
async function requireApiKey(request: FastifyRequest, reply: FastifyReply) {
  const expected = env.SUPPORT_INBOUND_API_KEY
  if (!expected) return reply.status(503).send({ error: true, message: 'Entrada de tickets desativada (SUPPORT_INBOUND_API_KEY não configurada)', code: 'DISABLED' })
  const given = request.headers['x-api-key']
  const a = Buffer.from(typeof given === 'string' ? given : '')
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return reply.status(401).send({ error: true, message: 'Chave de API inválida', code: 'UNAUTHORIZED' })
  }
  return undefined
}

const strictLimit = { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }
const externalParam = z.object({ externalId: z.string().min(1).max(64) })

export async function supportInboundRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireApiKey)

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
