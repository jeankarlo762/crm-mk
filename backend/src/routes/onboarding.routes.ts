import { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma } from '../shared/config/database'
import { authenticate, isRestricted, requireRole } from '../shared/http/auth'
import { httpError } from '../shared/http/errors'
import { idParam } from '../shared/http/validation'
import * as onboarding from '../services/onboarding.service'
import * as briefing from '../services/briefing.service'
import { scheduleDeliverySchema, stageChangeSchema } from '../schemas/onboarding.schema'
import { BRIEFING_TYPES, sendBriefingSchema, submitSchema, templateInputSchema, templateUpdateSchema } from '../schemas/briefing.schema'

const briefingTypeParam = z.object({ id: z.string().min(1).max(64), type: z.enum(BRIEFING_TYPES) })
const editAnswersSchema = z.object({ answers: submitSchema })

/**
 * Vendedor só enxerga e mexe nos clientes dos PRÓPRIOS leads (README: perfil SELLER = "só os próprios ... clientes").
 * Sem isso, qualquer vendedor lia o cadastro, os contratos e os links de briefing de todos os clientes.
 */
const scopeOf = (request: FastifyRequest): Prisma.CustomerWhereInput => (isRestricted(request) ? { lead: { ownerId: request.user.id } } : {})
async function assertAccess(request: FastifyRequest, customerId: string) {
  const c = await prisma.customer.findFirst({ where: { id: customerId, ...scopeOf(request) }, select: { id: true } })
  if (!c) throw httpError(404, 'Cliente não encontrado')
}

/** Suporte > Clientes (Kanban de implantação) e Briefings. Prefixo /api/support. */
export async function onboardingRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // ── Kanban de clientes ──
  app.get('/onboarding', async (request, reply) => reply.send(await onboarding.board(scopeOf(request))))

  // Mover a etapa pode disparar o provisionamento no ArenaHub e adiantar o cliente: gestão.
  app.patch('/onboarding/:id/stage', { preHandler: [requireRole('ADMIN', 'MANAGER')] }, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const { stage } = stageChangeSchema.parse(request.body)
    return reply.send(await onboarding.moveStage(id, stage, request.user.id))
  })

  app.patch('/onboarding/:id/delivery', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = scheduleDeliverySchema.parse(request.body)
    await assertAccess(request, id)
    return reply.send(await onboarding.scheduleDelivery(id, input.scheduledDeliveryAt, input.deliveryMeetLink))
  })

  // Testa endereço, rota e chave da integração com o ArenaHub sem criar nada.
  app.post('/onboarding/provision-check', { preHandler: [requireRole('ADMIN', 'MANAGER')] }, async (_request, reply) => reply.send(await onboarding.checkArenaHubConnection()))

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
    await assertAccess(request, id)
    return reply.send(await briefing.listForCustomer(id))
  })

  app.post('/onboarding/:id/briefings', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const { type, resend } = sendBriefingSchema.parse(request.body)
    await assertAccess(request, id)
    if (resend) return reply.status(201).send(await onboarding.resendBriefing(id, type, request.user.id))
    return reply.status(201).send(await briefing.sendBriefing(id, type, request.user.id))
  })

  // Equipe edita/preenche as respostas do briefing (mesma validação do link público).
  app.put('/onboarding/:id/briefings/:type/answers', { bodyLimit: 1024 * 1024 + 4096 }, async (request, reply) => {
    const { id, type } = briefingTypeParam.parse(request.params)
    const { answers } = editAnswersSchema.parse(request.body)
    await assertAccess(request, id)
    const updated = await onboarding.editBriefing(id, type, answers, request.user.id)
    return reply.send({ id: updated.id, status: updated.status, submittedAt: updated.submittedAt })
  })

  // ── Visão geral do cliente (card clicado em qualquer módulo) ──
  app.get('/customers/:id/overview', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    await assertAccess(request, id)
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
