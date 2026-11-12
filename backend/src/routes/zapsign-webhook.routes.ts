import { FastifyInstance } from 'fastify'
import { handleWebhook } from '../services/contract.service'
import { getWebhookSecret } from '../services/zapsign.service'
import { secretsMatch } from '../shared/security/crypto'

// Rota PÚBLICA do webhook do ZapSign: chamada quando um documento muda de estado (ex.: assinado).
// A segurança vem do segredo no path (/webhook/:secret), que faz parte da URL cadastrada no painel do
// ZapSign. Responde sempre 200 para o ZapSign não reenviar indefinidamente; sem o segredo certo, ignora.
export async function zapsignWebhookRoutes(app: FastifyInstance) {
  app.post<{ Params: { secret: string } }>(
    '/webhook/:secret',
    { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request, reply) => {
      try {
        const expected = await getWebhookSecret()
        if (!secretsMatch(request.params.secret ?? '', expected)) {
          request.log.warn('ZapSign webhook com segredo inválido')
          return reply.send({ ok: false })
        }
        const result = await handleWebhook(request.body)
        return reply.send({ ok: true, ...result })
      } catch (err) {
        request.log.error({ err }, 'Erro no webhook do ZapSign')
        return reply.send({ ok: false })
      }
    },
  )
}
