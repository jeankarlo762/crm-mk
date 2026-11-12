import { FastifyInstance } from 'fastify'
import { actorOf, authenticate } from '../../shared/http/auth'
import { idParam } from '../../shared/http/validation'
import { boardQuery, createTaskSchema, listTasksQuery, moveTaskSchema, updateTaskSchema } from './tarefas.schema'
import * as tarefas from './tarefas.service'

/** Cartões do quadro de tarefas. Vendedor só enxerga e mexe nos cartões atribuídos a ele. */
export async function taskRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  app.get('/board', async (request) => tarefas.loadBoard(actorOf(request), boardQuery.parse(request.query)))

  app.get('/', async (request) => tarefas.listTasks(actorOf(request), listTasksQuery.parse(request.query)))

  app.post('/', async (request, reply) => {
    const task = await tarefas.createTask(actorOf(request), createTaskSchema.parse(request.body))
    return reply.status(201).send(task)
  })

  app.patch('/:id', async (request) => {
    const { id } = idParam.parse(request.params)
    return tarefas.updateTask(actorOf(request), id, updateTaskSchema.parse(request.body))
  })

  // Arrastar no quadro: lista de destino + cartões vizinhos (acima/abaixo) onde o cartão foi solto.
  app.post('/:id/move', async (request) => {
    const { id } = idParam.parse(request.params)
    return tarefas.moveTaskFor(actorOf(request), id, moveTaskSchema.parse(request.body))
  })

  app.delete('/:id', async (request) => {
    const { id } = idParam.parse(request.params)
    await tarefas.deleteTask(actorOf(request), id)
    return { success: true }
  })
}
