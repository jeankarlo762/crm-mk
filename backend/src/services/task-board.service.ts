import { Prisma } from '@prisma/client'
import { prisma } from '../config/database'
import { httpError } from '../utils/errors'

/**
 * Quadro de tarefas (estilo Trello): listas (colunas) com cartões (Task). Uma lista do tipo DONE marca os cartões dela como
 * concluídos (done/doneAt), então dashboard, relatórios e a aba de tarefas do lead continuam valendo sem mudança.
 */

export const LIST_KINDS = ['OPEN', 'DONE'] as const
export type ListKind = (typeof LIST_KINDS)[number]

const DEFAULT_LISTS: { name: string; kind: ListKind }[] = [
  { name: 'A fazer', kind: 'OPEN' },
  { name: 'Em andamento', kind: 'OPEN' },
  { name: 'Concluído', kind: 'DONE' },
]

// Concluídos antigos saem do quadro (continuam no banco e nos relatórios) para ele não crescer sem fim.
export const DONE_VISIBLE_DAYS = 45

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

/** Posição entre dois vizinhos (acima e abaixo). Sem vizinhos = 1; só um lado = ±1 dele. */
export function computePosition(prev: number | null | undefined, next: number | null | undefined): number {
  if (prev != null && next != null) return prev < next ? (prev + next) / 2 : prev + 1
  if (prev != null) return prev + 1
  if (next != null) return next - 1
  return 1
}

async function lastPosition(listId: string): Promise<number> {
  const last = await prisma.task.findFirst({ where: { listId }, orderBy: { position: 'desc' }, select: { position: true } })
  return last?.position ?? 0
}

/** Posição para um cartão novo no fim da lista. */
export async function appendPosition(listId: string): Promise<number> {
  return (await lastPosition(listId)) + 1
}

/** done/doneAt coerentes com o tipo da lista. */
export const doneFields = (kind: string, alreadyDoneAt?: Date | null) =>
  kind === 'DONE' ? { done: true, doneAt: alreadyDoneAt ?? new Date() } : { done: false, doneAt: null }

export interface MoveInput { listId: string; prevId?: string | null; nextId?: string | null }

export async function moveTask(taskId: string, input: MoveInput) {
  const [list, task] = await Promise.all([
    prisma.taskList.findUnique({ where: { id: input.listId } }),
    prisma.task.findUnique({ where: { id: taskId }, select: { id: true, doneAt: true } }),
  ])
  if (!list) throw httpError(404, 'Lista não encontrada')
  if (!task) throw httpError(404, 'Tarefa não encontrada')
  const neighbors = await prisma.task.findMany({
    where: { id: { in: [input.prevId, input.nextId].filter((x): x is string => !!x) }, listId: input.listId },
    select: { id: true, position: true },
  })
  const pos = (id?: string | null) => neighbors.find((n) => n.id === id)?.position ?? null
  const position = computePosition(pos(input.prevId), pos(input.nextId))
  return prisma.task.update({ where: { id: taskId }, data: { listId: list.id, position, ...doneFields(list.kind, task.doneAt) } })
}

export interface BoardFilter { assigneeId?: string; unassigned?: boolean }

export async function loadBoard(scope: Prisma.TaskWhereInput, f: BoardFilter) {
  const lists = await ensureLists()
  const since = new Date(Date.now() - DONE_VISIBLE_DAYS * 86_400_000)
  const tasks = await prisma.task.findMany({
    where: {
      ...scope,
      listId: { in: lists.map((l) => l.id) },
      ...(f.assigneeId ? { assigneeId: f.assigneeId } : f.unassigned ? { assigneeId: null } : {}),
      OR: [{ done: false }, { doneAt: { gte: since } }, { doneAt: null }],
    },
    include: { lead: { select: { id: true, name: true } }, assignee: { select: { id: true, name: true } } },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    take: 2000,
  })
  return lists.map((l) => ({ ...l, tasks: tasks.filter((t) => t.listId === l.id) }))
}
