import { FastifyInstance } from 'fastify'
import { authenticate, requireAdmin } from '../shared/http/auth'
import { idParam } from '../shared/http/validation'
import * as support from '../services/support.service'
import { createTicketSchema, listTicketsQuerySchema, sendMessageSchema, updateTicketSchema } from '../schemas/support.schema'

/** Módulo Suporte: qualquer usuário autenticado atende tickets; excluir é só admin. */
export async function supportRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  app.get('/tickets', async (request, reply) => {
    return reply.send(await support.listTickets(listTicketsQuerySchema.parse(request.query)))
  })

  app.get('/tickets/summary', async (_request, reply) => {
    return reply.send(await support.summary())
  })

  app.post('/tickets', async (request, reply) => {
    const input = createTicketSchema.parse(request.body)
    return reply.status(201).send(await support.createTicket(input, request.user.id))
  })

  app.get('/tickets/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await support.getTicket(id))
  })

  app.patch('/tickets/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = updateTicketSchema.parse(request.body)
    return reply.send(await support.updateTicket(id, input, request.user.id))
  })

  app.delete('/tickets/:id', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    await support.deleteTicket(id, request.user.id)
    return reply.send({ success: true })
  })

  app.get('/tickets/:id/messages', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    await support.getTicket(id)
    return reply.send(await support.listMessages(id, { includeInternal: true }))
  })

  app.post('/tickets/:id/messages', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = sendMessageSchema.parse(request.body)
    return reply.status(201).send(await support.addStaffMessage(id, input, { id: request.user.id, name: request.user.name }))
  })
}
