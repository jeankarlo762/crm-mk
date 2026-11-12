import { z } from 'zod'
import { LIMITS, optionalText, requiredText } from '../../shared/http/validation'

export const LIST_KINDS = ['OPEN', 'DONE'] as const
export type ListKind = (typeof LIST_KINDS)[number]

const dateString = z.string().max(40).refine((v) => !Number.isNaN(new Date(v).getTime()), 'Data inválida')

// ── Tarefas (cartões) ──

export const createTaskSchema = z.object({
  title: requiredText(LIMITS.medium, 'Título'),
  description: optionalText(LIMITS.long),
  dueAt: dateString.nullish(),
  leadId: z.string().max(64).nullish(),
  assigneeId: z.string().max(64).nullish(),
  listId: z.string().max(64).nullish(),
})
export type CreateTaskInput = z.infer<typeof createTaskSchema>

export const updateTaskSchema = z.object({
  title: requiredText(LIMITS.medium, 'Título').optional(),
  description: optionalText(LIMITS.long),
  dueAt: dateString.nullish(),
  done: z.boolean().optional(),
  assigneeId: z.string().max(64).nullish(),
  leadId: z.string().max(64).nullish(),
  listId: z.string().max(64).optional(),
})
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>

export const moveTaskSchema = z.object({
  listId: z.string().min(1).max(64),
  prevId: z.string().max(64).nullish(),
  nextId: z.string().max(64).nullish(),
})
export type MoveInput = z.infer<typeof moveTaskSchema>

export const listTasksQuery = z.object({
  status: z.enum(['open', 'done', 'all']).default('open'),
  mine: z.enum(['true', 'false']).default('false'),
  leadId: z.string().max(64).optional(),
})
export type ListTasksQuery = z.infer<typeof listTasksQuery>

export const boardQuery = z.object({
  mine: z.enum(['true', 'false']).default('false'),
  // id do responsável, ou 'none' para cartões sem responsável
  assigneeId: z.string().max(64).optional(),
})
export type BoardQuery = z.infer<typeof boardQuery>

// ── Listas (colunas do quadro) ──

export const createListSchema = z.object({ name: requiredText(LIMITS.short, 'Nome'), kind: z.enum(LIST_KINDS).default('OPEN') })
export type CreateListInput = z.infer<typeof createListSchema>

export const updateListSchema = z.object({ name: requiredText(LIMITS.short, 'Nome').optional(), kind: z.enum(LIST_KINDS).optional() })
export type UpdateListInput = z.infer<typeof updateListSchema>

export const reorderListsSchema = z.object({ ids: z.array(z.string().max(64)).min(1).max(100) })
