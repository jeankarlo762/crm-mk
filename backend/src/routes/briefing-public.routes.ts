import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import * as briefing from '../services/briefing.service'
import * as onboarding from '../services/onboarding.service'
import { submitSchema } from '../schemas/briefing.schema'

const tokenParam = z.object({ token: z.string().min(10).max(100) })
const limit = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }

/** Página pública do briefing (sem login): o token do link identifica o envio. Prefixo /api/public/briefing. */
export async function briefingPublicRoutes(app: FastifyInstance) {
  app.get('/:token', limit, async (request, reply) => {
    const { token } = tokenParam.parse(request.params)
    return reply.send(await briefing.getPublic(token))
  })

  app.post('/:token', limit, async (request, reply) => {
    const { token } = tokenParam.parse(request.params)
    const req = await briefing.submitPublic(token, submitSchema.parse(request.body))
    await onboarding.onBriefingSubmitted(req.id)
    return reply.status(201).send({ success: true })
  })
}
