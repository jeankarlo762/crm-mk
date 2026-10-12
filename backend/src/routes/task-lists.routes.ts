import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../config/database'
import { authenticate, requireRole } from '../middlewares/auth'
import { httpError } from '../utils/errors'
import { audit } from '../utils/audit'
import { LIMITS, idParam, requiredText } from '../utils/validation'
import { LIST_KINDS, ensureLists } from '../services/task-board.service'

const createSchema = z.object({ name: requiredText(LIMITS.short, 'Nome'), kind: z.enum(LIST_KINDS).default('OPEN') })
const updateSchema = z.object({ name: requiredText(LIMITS.short, 'Nome').optional(), kind: z.enum(LIST_KINDS).optional() })
const reorderSchema = z.object({ ids: z.array(z.string().max(64)).min(1).max(100) })

/** Listas do quadro de tarefas: todos enxergam; só ADMIN/MANAGER criam, renomeiam, reordenam e apagam. */
export async function taskListRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)
  const manage = { preHandler: [requireRole('ADMIN', 'MANAGER')] }

  app.get('/', async (_request, reply) => reply.send(await ensureLists()))

  app.post('/', manage, async (request, reply) => {
    const input = createSchema.parse(request.body)
    const last = await prisma.taskList.findFirst({ orderBy: { position: 'desc' }, select: { position: true } })
    return reply.status(201).send(await prisma.taskList.create({ data: { ...input, position: (last?.position ?? -1) + 1 } }))
  })

  // Rota fixa declarada antes de /:id.
  app.put('/reorder', manage, async (request, reply) => {
    const { ids } = reorderSchema.parse(request.body)
    const existing = await prisma.taskList.findMany({ select: { id: true } })
    const unique = new Set(ids)
    if (unique.size !== ids.length || unique.size !== existing.length || !existing.every((l) => unique.has(l.id))) {
      throw httpError(400, 'A lista de reordenação deve conter todas as listas, uma vez cada')
    }
    await prisma.$transaction(ids.map((id, position) => prisma.taskList.update({ where: { id }, data: { position } })))
    return reply.send(await prisma.taskList.findMany({ orderBy: { position: 'asc' } }))
  })

  app.patch('/:id', manage, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = updateSchema.parse(request.body)
    const current = await prisma.taskList.findUnique({ where: { id }, select: { kind: true } })
    if (!current) throw httpError(404, 'Lista não encontrada')
    // Mudar o tipo com cartões dentro deixaria cartões "concluídos" em lista aberta (ou o contrário): reaplica done/doneAt neles.
    const list = await prisma.taskList.update({ where: { id }, data: input })
    if (input.kind && input.kind !== current.kind) {
      await prisma.task.updateMany({ where: { listId: id }, data: input.kind === 'DONE' ? { done: true, doneAt: new Date() } : { done: false, doneAt: null } })
    }
    return reply.send(list)
  })

  app.delete('/:id', manage, async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const count = await prisma.task.count({ where: { listId: id } })
    if (count > 0) throw httpError(409, `Esta lista tem ${count} cartão(ões). Mova-os para outra lista antes de excluir.`)
    if ((await prisma.taskList.count()) <= 1) throw httpError(409, 'O quadro precisa ter ao menos uma lista')
    await prisma.taskList.delete({ where: { id } })
    audit('task_list.deleted', { listId: id, by: request.user.id })
    return reply.send({ success: true })
  })
}
