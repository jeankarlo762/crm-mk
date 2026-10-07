import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import * as briefing from '../services/briefing.service'
import * as onboarding from '../services/onboarding.service'
import { submitSchema } from '../schemas/briefing.schema'

const tokenParam = z.object({ token: z.string().min(10).max(100) })
const draftLimit = { bodyLimit: 1024 * 1024 + 4096, config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }
const draftSchema = z.object({ answers: z.record(z.string().max(64), z.unknown()), step: z.number().int().min(0).max(10_000).optional() })
const limit = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }

/** Página pública do briefing (sem login): o token do link identifica o envio. Prefixo /api/public/briefing. */
export async function briefingPublicRoutes(app: FastifyInstance) {
  app.get('/:token', limit, async (request, reply) => {
    const { token } = tokenParam.parse(request.params)
    return reply.send(await briefing.getPublic(token))
  })

  app.put('/:token/draft', draftLimit, async (request, reply) => {
    const { token } = tokenParam.parse(request.params)
    return reply.send({ success: true, ...(await briefing.saveDraft(token, draftSchema.parse(request.body))) })
  })

  app.post('/:token', limit, async (request, reply) => {
    const { token } = tokenParam.parse(request.params)
    const req = await briefing.submitPublic(token, submitSchema.parse(request.body))
    await onboarding.onBriefingSubmitted(req.id)
    return reply.status(201).send({ success: true })
  })
}
