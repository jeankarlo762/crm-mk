import { Prisma } from '@prisma/client'
import { prisma } from '../../shared/config/database'
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/http/errors'
import { assertActiveUser } from '../../shared/http/validation'
import type { Actor } from '../../shared/actor'
import type {
  BoardQuery, CreateListInput, CreateTaskInput, ListKind, ListTasksQuery, MoveInput, UpdateListInput, UpdateTaskInput,
} from './tarefas.schema'

/**
 * Quadro de tarefas (estilo Trello): listas (colunas) com cartões (Task). Uma lista do tipo DONE marca os cartões dela como
 * concluídos (done/doneAt), então dashboard, relatórios e a aba de tarefas do lead continuam valendo sem mudança.
 */

const DEFAULT_LISTS: { name: string; kind: ListKind }[] = [
  { name: 'A fazer', kind: 'OPEN' },
  { name: 'Em andamento', kind: 'OPEN' },
  { name: 'Concluído', kind: 'DONE' },
]

// Concluídos antigos saem do quadro (continuam no banco e nos relatórios) para ele não crescer sem fim.
export const DONE_VISIBLE_DAYS = 45

const taskInclude = {
  lead: { select: { id: true, name: true } },
  assignee: { select: { id: true, name: true } },
} satisfies Prisma.TaskInclude

/** Vendedor só enxerga os cartões atribuídos a ele. */
const scope = (actor: Actor): Prisma.TaskWhereInput => (actor.restricted ? { assigneeId: actor.id } : {})

// ── Posição e estado dos cartões ──

/** Posição entre dois vizinhos (acima e abaixo). Sem vizinhos = 1; só um lado = ±1 dele. */
export function computePosition(prev: number | null | undefined, next: number | null | undefined): number {
  if (prev != null && next != null) return prev < next ? (prev + next) / 2 : prev + 1
  if (prev != null) return prev + 1
  if (next != null) return next - 1
  return 1
}

/** Posição para um cartão novo no fim da lista. */
export async function appendPosition(listId: string): Promise<number> {
  const last = await prisma.task.findFirst({ where: { listId }, orderBy: { position: 'desc' }, select: { position: true } })
  return (last?.position ?? 0) + 1
}

/** done/doneAt coerentes com o tipo da lista. */
export const doneFields = (kind: string, alreadyDoneAt?: Date | null) =>
  kind === 'DONE' ? { done: true, doneAt: alreadyDoneAt ?? new Date() } : { done: false, doneAt: null }

// ── Listas ──

/** Cria as listas padrão se o quadro estiver vazio (ex.: todas apagadas). */
export async function ensureLists() {
  const lists = await prisma.taskList.findMany({ orderBy: { position: 'asc' } })
  if (lists.length > 0) return lists
  await prisma.taskList.createMany({ data: DEFAULT_LISTS.map((l, position) => ({ ...l, position })) })
  return prisma.taskList.findMany({ orderBy: { position: 'asc' } })
}

/** Primeira lista do tipo pedido (onde cai um cartão novo sem lista, ou o que foi concluído/reaberto). */
export async function firstListOfKind(kind: ListKind) {
  const lists = await ensureLists()
  return lists.find((l) => l.kind === kind) ?? lists[0]
}

async function getList(id: string) {
  const list = await prisma.taskList.findUnique({ where: { id } })
  if (!list) throw new NotFoundError('Lista não encontrada')
  return list
}

export async function createList(input: CreateListInput) {
  const last = await prisma.taskList.findFirst({ orderBy: { position: 'desc' }, select: { position: true } })
  return prisma.taskList.create({ data: { ...input, position: (last?.position ?? -1) + 1 } })
}

/** Reordena o quadro inteiro: `ids` precisa conter todas as listas, uma vez cada. */
export async function reorderLists(ids: string[]) {
  const existing = await prisma.taskList.findMany({ select: { id: true } })
  const unique = new Set(ids)
  if (unique.size !== ids.length || unique.size !== existing.length || !existing.every((l) => unique.has(l.id))) {
    throw new BadRequestError('A lista de reordenação deve conter todas as listas, uma vez cada')
  }
  await prisma.$transaction(ids.map((id, position) => prisma.taskList.update({ where: { id }, data: { position } })))
  return prisma.taskList.findMany({ orderBy: { position: 'asc' } })
}

export async function updateList(id: string, input: UpdateListInput) {
  const current = await getList(id)
  const list = await prisma.taskList.update({ where: { id }, data: input })
  // Mudar o tipo com cartões dentro deixaria cartões "concluídos" em lista aberta (ou o contrário): reaplica done/doneAt neles.
  if (input.kind && input.kind !== current.kind) {
    await prisma.task.updateMany({ where: { listId: id }, data: input.kind === 'DONE' ? { done: true, doneAt: new Date() } : { done: false, doneAt: null } })
  }
  return list
}

export async function deleteList(id: string) {
  const count = await prisma.task.count({ where: { listId: id } })
  if (count > 0) throw new ConflictError(`Esta lista tem ${count} cartão(ões). Mova-os para outra lista antes de excluir.`)
  if ((await prisma.taskList.count()) <= 1) throw new ConflictError('O quadro precisa ter ao menos uma lista')
  await prisma.taskList.delete({ where: { id } })
}

// ── Cartões ──

async function findScoped(actor: Actor, id: string) {
  const task = await prisma.task.findFirst({ where: { id, ...scope(actor) } })
  if (!task) throw new NotFoundError('Tarefa não encontrada')
  return task
}

/** O lead vinculado precisa existir e, para vendedor, ser dele. */
async function assertLead(actor: Actor, leadId: string | null | undefined) {
  if (!leadId) return
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, ...(actor.restricted && { ownerId: actor.id }) },
    select: { id: true },
  })
  if (!lead) throw new NotFoundError('Lead não encontrado')
}

/** Quadro: listas com os cartões dentro (vendedor só enxerga os cartões atribuídos a ele). */
export async function loadBoard(actor: Actor, q: BoardQuery) {
  const mine = q.mine === 'true'
  const assigneeId = mine ? actor.id : q.assigneeId && q.assigneeId !== 'none' ? q.assigneeId : undefined
  const unassigned = !mine && q.assigneeId === 'none'
  const lists = await ensureLists()
  const since = new Date(Date.now() - DONE_VISIBLE_DAYS * 86_400_000)
  const tasks = await prisma.task.findMany({
    where: {
      ...scope(actor),
      listId: { in: lists.map((l) => l.id) },
      ...(assigneeId ? { assigneeId } : unassigned ? { assigneeId: null } : {}),
      OR: [{ done: false }, { doneAt: { gte: since } }, { doneAt: null }],
    },
    include: taskInclude,
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    take: 2000,
  })
  return lists.map((l) => ({ ...l, tasks: tasks.filter((t) => t.listId === l.id) }))
}

export async function listTasks(actor: Actor, q: ListTasksQuery) {
  return prisma.task.findMany({
    where: {
      ...(q.status !== 'all' && { done: q.status === 'done' }),
      ...(q.mine === 'true' && { assigneeId: actor.id }),
      ...(q.leadId && { leadId: q.leadId }),
      ...scope(actor),
    },
    include: taskInclude,
    orderBy: q.status === 'done' ? { doneAt: 'desc' } : [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    take: 500,
  })
}

export async function createTask(actor: Actor, input: CreateTaskInput) {
  await assertLead(actor, input.leadId)
  const assigneeId = actor.restricted ? actor.id : (input.assigneeId ?? actor.id)
  if (assigneeId !== actor.id) await assertActiveUser(assigneeId)
  const list = input.listId ? await getList(input.listId) : await firstListOfKind('OPEN')
  return prisma.task.create({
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
}

export async function updateTask(actor: Actor, id: string, input: UpdateTaskInput) {
  const existing = await findScoped(actor, id)
  if (input.assigneeId !== undefined && actor.restricted && input.assigneeId !== actor.id) {
    throw new ForbiddenError('Apenas gerentes podem reatribuir tarefas')
  }
  if (input.assigneeId) await assertActiveUser(input.assigneeId)
  if (input.leadId !== undefined) await assertLead(actor, input.leadId)

  // Trocar de lista, ou marcar como feita/reaberta, leva o cartão para o fim da lista certa (e acerta done/doneAt).
  let move: Prisma.TaskUncheckedUpdateInput = {}
  if (input.listId !== undefined && input.listId !== existing.listId) {
    const list = await getList(input.listId)
    move = { listId: list.id, position: await appendPosition(list.id), ...doneFields(list.kind, existing.doneAt) }
  } else if (input.done !== undefined && input.done !== existing.done) {
    const list = await firstListOfKind(input.done ? 'DONE' : 'OPEN')
    move = { listId: list.id, position: await appendPosition(list.id), ...doneFields(list.kind, existing.doneAt) }
  }

  return prisma.task.update({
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
}

/** Põe o cartão numa lista, entre os vizinhos (acima/abaixo) onde ele foi solto. Não verifica escopo: use moveTaskFor. */
export async function moveTask(taskId: string, input: MoveInput) {
  const [list, task] = await Promise.all([
    prisma.taskList.findUnique({ where: { id: input.listId } }),
    prisma.task.findUnique({ where: { id: taskId }, select: { id: true, doneAt: true } }),
  ])
  if (!list) throw new NotFoundError('Lista não encontrada')
  if (!task) throw new NotFoundError('Tarefa não encontrada')
  const neighbors = await prisma.task.findMany({
    where: { id: { in: [input.prevId, input.nextId].filter((x): x is string => !!x) }, listId: input.listId },
    select: { id: true, position: true },
  })
  const pos = (id?: string | null) => neighbors.find((n) => n.id === id)?.position ?? null
  const position = computePosition(pos(input.prevId), pos(input.nextId))
  return prisma.task.update({ where: { id: taskId }, data: { listId: list.id, position, ...doneFields(list.kind, task.doneAt) } })
}

/** Arrastar no quadro, respeitando o escopo de quem arrasta. Devolve o cartão completo. */
export async function moveTaskFor(actor: Actor, id: string, input: MoveInput) {
  await findScoped(actor, id)
  await moveTask(id, input)
  return prisma.task.findUniqueOrThrow({ where: { id }, include: taskInclude })
}

export async function deleteTask(actor: Actor, id: string) {
  await findScoped(actor, id)
  await prisma.task.delete({ where: { id } })
}
