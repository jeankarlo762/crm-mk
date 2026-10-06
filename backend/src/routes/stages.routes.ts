import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../config/database'
import { authenticate, requireAdmin } from '../middlewares/auth'
import { httpError } from '../utils/errors'

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida (use #RRGGBB)')

const createSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório'),
  color: colorSchema.default('#64748b'),
  kind: z.enum(['OPEN', 'WON', 'LOST']).default('OPEN'),
})
const updateSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório').optional(),
  color: colorSchema.optional(),
  kind: z.enum(['OPEN', 'WON', 'LOST']).optional(),
})
const reorderSchema = z.object({ ids: z.array(z.string()).min(1) })

export async function stageRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  app.get('/', async (_request, reply) => {
    return reply.send(await prisma.stage.findMany({ orderBy: { position: 'asc' } }))
  })

  app.post('/', { preHandler: [requireAdmin] }, async (request, reply) => {
    const input = createSchema.parse(request.body)
    const last = await prisma.stage.findFirst({ orderBy: { position: 'desc' }, select: { position: true } })
    const stage = await prisma.stage.create({ data: { ...input, position: (last?.position ?? -1) + 1 } })
    return reply.status(201).send(stage)
  })

  // Reordenar — rota fixa declarada antes de /:id.
  app.put('/reorder', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { ids } = reorderSchema.parse(request.body)
    await prisma.$transaction(ids.map((id, position) => prisma.stage.update({ where: { id }, data: { position } })))
    return reply.send(await prisma.stage.findMany({ orderBy: { position: 'asc' } }))
  })

  app.patch('/:id', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: z.string() }).parse(request.params)
    const input = updateSchema.parse(request.body)
    return reply.send(await prisma.stage.update({ where: { id }, data: input }))
  })

  app.delete('/:id', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: z.string() }).parse(request.params)
    const inUse = await prisma.lead.count({ where: { stageId: id } })
    if (inUse > 0) throw httpError(409, `Esta etapa tem ${inUse} lead(s). Mova-os para outra etapa antes de excluir.`)
    const total = await prisma.stage.count()
    if (total <= 1) throw httpError(409, 'O funil precisa ter ao menos uma etapa')
    await prisma.stage.delete({ where: { id } })
    return reply.send({ success: true })
  })
}
