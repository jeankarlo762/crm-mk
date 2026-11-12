import { FastifyInstance } from 'fastify'
import { authenticate, requireRole } from '../../shared/http/auth'
import { audit } from '../../shared/audit'
import { idParam } from '../../shared/http/validation'
import { createListSchema, reorderListsSchema, updateListSchema } from './tarefas.schema'
import * as tarefas from './tarefas.service'

/** Listas do quadro de tarefas: todos enxergam; só ADMIN/MANAGER criam, renomeiam, reordenam e apagam. */
export async function taskListRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)
  const manage = { preHandler: [requireRole('ADMIN', 'MANAGER')] }

  app.get('/', async () => tarefas.ensureLists())

  app.post('/', manage, async (request, reply) => {
    const list = await tarefas.createList(createListSchema.parse(request.body))
    return reply.status(201).send(list)
  })

  // Rota fixa declarada antes de /:id.
  app.put('/reorder', manage, async (request) => tarefas.reorderLists(reorderListsSchema.parse(request.body).ids))

  app.patch('/:id', manage, async (request) => {
    const { id } = idParam.parse(request.params)
    return tarefas.updateList(id, updateListSchema.parse(request.body))
  })

  app.delete('/:id', manage, async (request) => {
    const { id } = idParam.parse(request.params)
    await tarefas.deleteList(id)
    audit('task_list.deleted', { listId: id, by: request.user.id })
    return { success: true }
  })
}
