import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { authenticate, requireRole } from '../middlewares/auth'
import { idParam } from '../utils/validation'
import * as onboarding from '../services/onboarding.service'
import * as briefing from '../services/briefing.service'
import { scheduleDeliverySchema, stageChangeSchema } from '../schemas/onboarding.schema'
import { BRIEFING_TYPES, sendBriefingSchema, submitSchema, templateInputSchema, templateUpdateSchema } from '../schemas/briefing.schema'

const briefingTypeParam = z.object({ id: z.string().min(1).max(64), type: z.enum(BRIEFING_TYPES) })
const editAnswersSchema = z.object({ answers: submitSchema })

/** Suporte > Clientes (Kanban de implantação) e Briefings. Prefixo /api/support. */
export async function onboardingRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // ── Kanban de clientes ──
  app.get('/onboarding', async (_req, reply) => reply.send(await onboarding.board()))

  app.patch('/onboarding/:id/stage', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const { stage } = stageChangeSchema.parse(request.body)
    return reply.send(await onboarding.moveStage(id, stage, request.user.id))
  })

  app.patch('/onboarding/:id/delivery', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = scheduleDeliverySchema.parse(request.body)
    return reply.send(await onboarding.scheduleDelivery(id, input.scheduledDeliveryAt, input.deliveryMeetLink))
  })

  app.post('/onboarding/:id/provision', { preHandler: [requireRole('ADMIN', 'MANAGER')] }, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await onboarding.runProvision(id))
  })

  app.get('/onboarding/:id/credentials', { preHandler: [requireRole('ADMIN', 'MANAGER')] }, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await onboarding.getCredentials(id, request.user.id))
  })

  // ── Envio e acompanhamento dos briefings de um cliente ──
  app.get('/onboarding/:id/briefings', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await briefing.listForCustomer(id))
  })

  app.post('/onboarding/:id/briefings', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const { type, resend } = sendBriefingSchema.parse(request.body)
    if (resend) return reply.status(201).send(await onboarding.resendBriefing(id, type, request.user.id))
    return reply.status(201).send(await briefing.sendBriefing(id, type, request.user.id))
  })

  // Equipe edita/preenche as respostas do briefing (mesma validação do link público).
  app.put('/onboarding/:id/briefings/:type/answers', { bodyLimit: 1024 * 1024 + 4096 }, async (request, reply) => {
    const { id, type } = briefingTypeParam.parse(request.params)
    const { answers } = editAnswersSchema.parse(request.body)
    const updated = await onboarding.editBriefing(id, type, answers, request.user.id)
    return reply.send({ id: updated.id, status: updated.status, submittedAt: updated.submittedAt })
  })

  // ── Visão geral do cliente (card clicado em qualquer módulo) ──
  app.get('/customers/:id/overview', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await onboarding.overview(id))
  })

  // ── Modelos de briefing (ADMIN/MANAGER) ──
  app.get('/briefing-templates', { preHandler: [requireRole('ADMIN', 'MANAGER')] }, async (_req, reply) => reply.send(await briefing.listTemplates()))

  app.post('/briefing-templates', { preHandler: [requireRole('ADMIN', 'MANAGER')] }, async (request, reply) => {
    return reply.status(201).send(await briefing.createTemplate(templateInputSchema.parse(request.body)))
  })

  app.patch('/briefing-templates/:id', { preHandler: [requireRole('ADMIN', 'MANAGER')] }, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await briefing.updateTemplate(id, templateUpdateSchema.parse(request.body)))
  })

  app.delete('/briefing-templates/:id', { preHandler: [requireRole('ADMIN', 'MANAGER')] }, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    await briefing.deleteTemplate(id)
    return reply.send({ success: true })
  })
}
