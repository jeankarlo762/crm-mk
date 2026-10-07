import { FastifyInstance } from 'fastify'
import { authenticate, requireRole } from '../middlewares/auth'
import { idParam } from '../utils/validation'
import * as onboarding from '../services/onboarding.service'
import * as briefing from '../services/briefing.service'
import { scheduleDeliverySchema, stageChangeSchema } from '../schemas/onboarding.schema'
import { sendBriefingSchema, templateInputSchema, templateUpdateSchema } from '../schemas/briefing.schema'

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
