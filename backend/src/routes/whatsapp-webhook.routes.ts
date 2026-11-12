import { FastifyInstance } from 'fastify'
import { handleWebhook, webhookSecret } from '../services/evolution.service'
import { secretsMatch } from '../shared/security/crypto'

// Rota PÚBLICA do webhook da Evolution API: mensagens recebidas no WhatsApp da campanha (alimenta o relatório de
// respostas) e mudanças de conexão/QR. Segurança: segredo no path (derivado do JWT_SECRET, cadastrado pelo próprio CRM
// na Evolution). Responde sempre 200 para a Evolution não reenviar indefinidamente.
export async function whatsappWebhookRoutes(app: FastifyInstance) {
  app.post<{ Params: { secret: string } }>(
    '/webhook/:secret',
    { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } },
    async (request, reply) => {
      try {
        if (!secretsMatch(request.params.secret ?? '', webhookSecret())) {
          request.log.warn('Webhook do WhatsApp com segredo inválido')
          return reply.send({ ok: false })
        }
        const result = await handleWebhook(request.body)
        return reply.send({ ok: true, ...result })
      } catch (err) {
        request.log.error({ err }, 'Erro no webhook do WhatsApp')
        return reply.send({ ok: false })
      }
    },
  )
}
