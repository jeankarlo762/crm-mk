import { FastifyReply, FastifyRequest } from 'fastify'
import crypto from 'node:crypto'
import { env } from '../config/env'

/**
 * Entradas server-to-server vindas do ArenaHub (tickets de suporte, leads do site), sem usuário logado:
 * header `x-api-key` igual a SUPPORT_INBOUND_API_KEY. Sem a variável, as rotas respondem 503 e nada entra.
 */
export async function requireInboundApiKey(request: FastifyRequest, reply: FastifyReply) {
  const expected = env.SUPPORT_INBOUND_API_KEY
  if (!expected) return reply.status(503).send({ error: true, message: 'Entrada do ArenaHub desativada (SUPPORT_INBOUND_API_KEY não configurada)', code: 'DISABLED' })
  const given = request.headers['x-api-key']
  const a = Buffer.from(typeof given === 'string' ? given : '')
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return reply.status(401).send({ error: true, message: 'Chave de API inválida', code: 'UNAUTHORIZED' })
  }
  return undefined
}
