import { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma } from '../config/database'
import { authenticate, isRestricted } from '../middlewares/auth'
import { httpError } from '../utils/errors'
import { LIMITS, assertActiveUser, idParam, optionalText, requiredText } from '../utils/validation'
import { appendPosition, doneFields, firstListOfKind, loadBoard, moveTask } from '../services/task-board.service'

const dateString = z.string().max(40).refine((v) => !Number.isNaN(new Date(v).getTime()), 'Data inválida')

const createSchema = z.object({
  title: requiredText(LIMITS.medium, 'Título'),
  description: optionalText(LIMITS.long),
  dueAt: dateString.nullish(),
  leadId: z.string().max(64).nullish(),
  assigneeId: z.string().max(64).nullish(),
  listId: z.string().max(64).nullish(),
})
const updateSchema = z.object({
  title: requiredText(LIMITS.medium, 'Título').optional(),
  description: optionalText(LIMITS.long),
  dueAt: dateString.nullish(),
  done: z.boolean().optional(),
  assigneeId: z.string().max(64).nullish(),
  leadId: z.string().max(64).nullish(),
  listId: z.string().max(64).optional(),
})
const moveSchema = z.object({
  listId: z.string().min(1).max(64),
  prevId: z.string().max(64).nullish(),
  nextId: z.string().max(64).nullish(),
})
const listQuery = z.object({
  status: z.enum(['open', 'done', 'all']).default('open'),
  mine: z.enum(['true', 'false']).default('false'),
  leadId: z.string().max(64).optional(),
})
const boardQuery = z.object({
  mine: z.enum(['true', 'false']).default('false'),
  // id do responsável, ou 'none' para cartões sem responsável
  assigneeId: z.string().max(64).optional(),
})

const taskInclude = {
  lead: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true } },
} satisfies Prisma.TaskInclude

function scope(request: FastifyRequest): Prisma.TaskWhereInput {
  return isRestricted(request) ? { assigneeId: request.user.id } : {}
}

async function findScoped(request: FastifyRequest, id: string) {
  const task = await prisma.task.findFirst({ where: { id, ...scope(request) } })
  if (!task) throw httpError(404, 'Tarefa não encontrada')
  return task
}

async function assertLead(request: FastifyRequest, leadId: string | null | undefined) {
  if (!leadId) return
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, ...(isRestricted(request) && { ownerId: request.user.id }) },
    select: { id: true },
  })
  if (!lead) throw httpError(404, 'Lead não encontrado')
}

export async function taskRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // Quadro: listas com os cartões dentro (vendedor só enxerga os cartões atribuídos a ele).
  app.get('/board', async (request, reply) => {
    const q = boardQuery.parse(request.query)
    const mine = q.mine === 'true'
    const lists = await loadBoard(scope(request), {
      assigneeId: mine ? request.user.id : q.assigneeId && q.assigneeId !== 'none' ? q.assigneeId : undefined,
      unassigned: !mine && q.assigneeId === 'none',
    })
    return reply.send(lists)
  })

  app.get('/', async (request, reply) => {
    const q = listQuery.parse(request.query)
    const where: Prisma.TaskWhereInput = {
      ...(q.status !== 'all' && { done: q.status === 'done' }),
      ...(q.mine === 'true' && { assigneeId: request.user.id }),
      ...(q.leadId && { leadId: q.leadId }),
      ...scope(request),
    }
    const tasks = await prisma.task.findMany({
      where,
      include: taskInclude,
      orderBy: q.status === 'done' ? { doneAt: 'desc' } : [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: 500,
    })
    return reply.send(tasks)
  })

  app.post('/', async (request, reply) => {
    const input = createSchema.parse(request.body)
    await assertLead(request, input.leadId)
    const assigneeId = isRestricted(request) ? request.user.id : (input.assigneeId ?? request.user.id)
    if (assigneeId !== request.user.id) await assertActiveUser(assigneeId)
    const list = input.listId ? await prisma.taskList.findUnique({ where: { id: input.listId } }) : await firstListOfKind('OPEN')
    if (!list) throw httpError(404, 'Lista não encontrada')
    const task = await prisma.task.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
        leadId: input.leadId ?? null,
        assigneeId,
        listId: list.id,
        position: await appendPosition(list.id),
        ...doneFields(list.kind),
      },
      include: taskInclude,
    })
    return reply.status(201).send(task)
  })

  app.patch('/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = updateSchema.parse(request.body)
    const existing = await findScoped(request, id)
    if (input.assigneeId !== undefined && isRestricted(request) && input.assigneeId !== request.user.id) {
      throw httpError(403, 'Apenas gerentes podem reatribuir tarefas')
    }
    if (input.assigneeId) await assertActiveUser(input.assigneeId)
    if (input.leadId !== undefined) await assertLead(request, input.leadId)

    // Trocar de lista, ou marcar como feita/reaberta, leva o cartão para o fim da lista certa (e acerta done/doneAt).
    let move: Prisma.TaskUncheckedUpdateInput = {}
    if (input.listId !== undefined && input.listId !== existing.listId) {
      const list = await prisma.taskList.findUnique({ where: { id: input.listId } })
      if (!list) throw httpError(404, 'Lista não encontrada')
      move = { listId: list.id, position: await appendPosition(list.id), ...doneFields(list.kind, existing.doneAt) }
    } else if (input.done !== undefined && input.done !== existing.done) {
      const list = await firstListOfKind(input.done ? 'DONE' : 'OPEN')
      move = { listId: list.id, position: await appendPosition(list.id), ...doneFields(list.kind, existing.doneAt) }
    }

    const task = await prisma.task.update({
      where: { id },
      data: {
        ...(input.title !== undefined && { title: input.title }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.dueAt !== undefined && { dueAt: input.dueAt ? new Date(input.dueAt) : null }),
        ...(input.assigneeId !== undefined && { assigneeId: input.assigneeId }),
        ...(input.leadId !== undefined && { leadId: input.leadId }),
        ...move,
      },
      include: taskInclude,
    })
    return reply.send(task)
  })

  // Arrastar no quadro: lista de destino + cartões vizinhos (acima/abaixo) onde o cartão foi solto.
  app.post('/:id/move', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = moveSchema.parse(request.body)
    await findScoped(request, id)
    await moveTask(id, input)
    return reply.send(await prisma.task.findUniqueOrThrow({ where: { id }, include: taskInclude }))
  })

  app.delete('/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    await findScoped(request, id)
    await prisma.task.delete({ where: { id } })
    return reply.send({ success: true })
  })
}
