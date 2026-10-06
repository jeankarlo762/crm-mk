import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma } from '../config/database'
import { authenticate, isRestricted } from '../middlewares/auth'
import { httpError } from '../utils/errors'
import { LIMITS, emailField, idParam, moneyField, optionalText, requiredText } from '../utils/validation'

const updateSchema = z.object({
  name: requiredText(LIMITS.short, 'Nome').optional(),
  contactName: optionalText(LIMITS.short),
  email: emailField,
  phone: optionalText(40),
  document: optionalText(40),
  mrrValue: moneyField.optional(),
  notes: optionalText(LIMITS.long),
  arenahubTenantId: optionalText(64),
})

const customerInclude = {
  lead: { select: { id: true, ownerId: true, owner: { select: { id: true, name: true } }, source: true, city: true, state: true } },
} satisfies Prisma.CustomerInclude

type CustomerWithRels = Prisma.CustomerGetPayload<{ include: typeof customerInclude }>

function serialize(c: CustomerWithRels) {
  return { ...c, mrrValue: Number(c.mrrValue) }
}

export async function customerRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  app.get('/', async (request, reply) => {
    const q = z.object({ q: z.string().trim().max(LIMITS.short).optional() }).parse(request.query)
    const where: Prisma.CustomerWhereInput = {
      ...(isRestricted(request) && { lead: { ownerId: request.user.id } }),
      ...(q.q && {
        OR: [
          { name: { contains: q.q, mode: 'insensitive' } },
          { contactName: { contains: q.q, mode: 'insensitive' } },
          { email: { contains: q.q, mode: 'insensitive' } },
          { phone: { contains: q.q } },
        ],
      }),
    }
    const customers = await prisma.customer.findMany({
      where, include: customerInclude, orderBy: { createdAt: 'desc' }, take: 1000,
    })
    return reply.send(customers.map(serialize))
  })

  app.patch('/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = updateSchema.parse(request.body)
    const existing = await prisma.customer.findFirst({
      where: { id, ...(isRestricted(request) && { lead: { ownerId: request.user.id } }) },
      select: { id: true },
    })
    if (!existing) throw httpError(404, 'Cliente não encontrado')
    const customer = await prisma.customer.update({ where: { id }, data: input, include: customerInclude })
    return reply.send(serialize(customer))
  })
}
