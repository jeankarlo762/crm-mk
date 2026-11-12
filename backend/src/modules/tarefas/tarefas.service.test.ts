import { describe, it, expect, vi, beforeEach } from 'vitest'

const db = vi.hoisted(() => ({
  taskList: { findMany: vi.fn(), findUnique: vi.fn(), createMany: vi.fn() },
  task: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
}))
vi.mock('../../shared/config/database', () => ({ prisma: db }))

import { appendPosition, computePosition, doneFields, ensureLists, firstListOfKind, loadBoard, moveTask } from './tarefas.service'

const lists = [
  { id: 'a', name: 'A fazer', position: 0, kind: 'OPEN' },
  { id: 'b', name: 'Em andamento', position: 1, kind: 'OPEN' },
  { id: 'c', name: 'Concluído', position: 2, kind: 'DONE' },
]

beforeEach(() => {
  vi.clearAllMocks()
  db.taskList.findMany.mockResolvedValue(lists)
  db.task.update.mockImplementation(async ({ data }) => data)
})

describe('posição do cartão (ordem fracionária)', () => {
  it('entre dois vizinhos fica no meio; nas pontas, ±1; lista vazia começa em 1', () => {
    expect(computePosition(1, 2)).toBe(1.5)
    expect(computePosition(3, null)).toBe(4)
    expect(computePosition(null, 3)).toBe(2)
    expect(computePosition(null, null)).toBe(1)
  })
  it('vizinhos fora de ordem não geram posição inválida', () => {
    expect(computePosition(5, 5)).toBe(6)
    expect(computePosition(7, 2)).toBe(8)
  })
  it('cartão novo vai para o fim da lista', async () => {
    db.task.findFirst.mockResolvedValue({ position: 9 })
    expect(await appendPosition('a')).toBe(10)
    db.task.findFirst.mockResolvedValue(null)
    expect(await appendPosition('a')).toBe(1)
  })
})

describe('lista concluída marca o cartão como feito', () => {
  it('done/doneAt seguem o tipo da lista e preservam a data de conclusão já registrada', () => {
    const at = new Date('2026-10-01')
    expect(doneFields('DONE', at)).toEqual({ done: true, doneAt: at })
    expect(doneFields('DONE').done).toBe(true)
    expect(doneFields('OPEN', at)).toEqual({ done: false, doneAt: null })
  })

  it('mover para a lista Concluído: done=true, na posição entre os vizinhos', async () => {
    db.taskList.findUnique.mockResolvedValue(lists[2])
    db.task.findUnique.mockResolvedValue({ id: 't1', doneAt: null })
    db.task.findMany.mockResolvedValue([{ id: 'x', position: 1 }, { id: 'y', position: 2 }])
    const r = await moveTask('t1', { listId: 'c', prevId: 'x', nextId: 'y' })
    expect(r).toMatchObject({ listId: 'c', position: 1.5, done: true })
    expect(r.doneAt).toBeInstanceOf(Date)
  })

  it('reabrir (mover para lista em aberto): done=false e doneAt limpo', async () => {
    db.taskList.findUnique.mockResolvedValue(lists[0])
    db.task.findUnique.mockResolvedValue({ id: 't1', doneAt: new Date() })
    db.task.findMany.mockResolvedValue([])
    expect(await moveTask('t1', { listId: 'a' })).toMatchObject({ listId: 'a', position: 1, done: false, doneAt: null })
  })

  it('vizinho de outra lista é ignorado; lista ou tarefa inexistente dá 404', async () => {
    db.taskList.findUnique.mockResolvedValue(lists[0])
    db.task.findUnique.mockResolvedValue({ id: 't1', doneAt: null })
    db.task.findMany.mockResolvedValue([]) // a busca filtra por listId: vizinho de outra lista não volta
    expect(await moveTask('t1', { listId: 'a', prevId: 'fora' })).toMatchObject({ position: 1 })
    db.taskList.findUnique.mockResolvedValue(null)
    await expect(moveTask('t1', { listId: 'zzz' })).rejects.toMatchObject({ statusCode: 404 })
    db.taskList.findUnique.mockResolvedValue(lists[0])
    db.task.findUnique.mockResolvedValue(null)
    await expect(moveTask('nada', { listId: 'a' })).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('quadro', () => {
  it('sem listas, cria as padrão (A fazer, Em andamento, Concluído)', async () => {
    db.taskList.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce(lists)
    await ensureLists()
    expect(db.taskList.createMany).toHaveBeenCalledWith({ data: [
      { name: 'A fazer', kind: 'OPEN', position: 0 }, { name: 'Em andamento', kind: 'OPEN', position: 1 }, { name: 'Concluído', kind: 'DONE', position: 2 },
    ] })
  })

  it('primeira lista de cada tipo recebe cartões novos e concluídos', async () => {
    expect((await firstListOfKind('OPEN')).id).toBe('a')
    expect((await firstListOfKind('DONE')).id).toBe('c')
  })

  it('agrupa os cartões por lista, respeita o escopo do vendedor e limita concluídos antigos', async () => {
    db.task.findMany.mockResolvedValue([
      { id: 't1', listId: 'a' }, { id: 't2', listId: 'c' }, { id: 't3', listId: 'a' },
    ])
    const board = await loadBoard({ id: 'u1', role: 'SELLER', restricted: true }, { mine: 'false', assigneeId: 'u1' })
    expect(board.map((l) => [l.id, l.tasks.map((t) => t.id)])).toEqual([['a', ['t1', 't3']], ['b', []], ['c', ['t2']]])
    const where = db.task.findMany.mock.calls[0][0].where
    expect(where.assigneeId).toBe('u1')
    expect(where.OR).toEqual(expect.arrayContaining([{ done: false }, { doneAt: null }, { doneAt: { gte: expect.any(Date) } }]))
  })
})
