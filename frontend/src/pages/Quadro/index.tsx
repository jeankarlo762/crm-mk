import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import {
  DndContext, DragOverlay, PointerSensor, pointerWithin, rectIntersection, useDraggable, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core'
import { AlignLeft, ArrowLeft, ArrowRight, Calendar, Check, Link2, MoreHorizontal, Pencil, Plus, Trash2, X } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Button } from '../../components/ui/Button'
import { Avatar } from '../../components/ui/Avatar'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { SearchInput } from '../../components/ui/SearchInput'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import { useCommercialData } from '../../hooks/useCommercialData'
import * as api from '../../api/commercial.api'
import type { BoardList, Task } from '../../types'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { dayKey, todayKey } from '../Calendario/dates'
import { CardModal } from './CardModal'

const dueLabel = (iso: string) => dayKey(iso).split('-').reverse().slice(0, 2).join('/')

// Soltar sobre um cartão = inserir antes dele; fora de cartões, a coluna recebe o cartão no fim.
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  const card = hits.find((h) => String(h.id).startsWith('card:'))
  if (card) return [card]
  return hits.length ? hits : rectIntersection(args)
}

type DueState = 'late' | 'today' | 'next'

/** Situação do prazo: atrasado (passou do horário), vence hoje ou futuro. Mesmo critério de atraso de antes. */
function dueState(task: Task): DueState | null {
  if (!task.dueAt) return null
  if (!task.done && new Date(task.dueAt) < new Date()) return 'late'
  if (!task.done && dayKey(task.dueAt) === todayKey()) return 'today'
  return 'next'
}

const DUE_TONE: Record<DueState, string> = {
  late: 'bg-tone-red-bg text-tone-red-fg',
  today: 'bg-tone-amber-bg text-tone-amber-fg',
  next: 'bg-tone-gray-bg text-tone-gray-fg',
}

function CardView({ task, dragging }: { task: Task; dragging?: boolean }) {
  const due = dueState(task)
  return (
    <div
      className={cn(
        'flex flex-col gap-2.5 rounded-[10px] border border-border bg-surface p-3.5 text-left shadow-card dark:shadow-none transition-shadow',
        dragging ? 'shadow-lg rotate-2' : 'hover:border-fg-muted/40',
        task.done && 'opacity-70',
      )}
    >
      <p className={cn('text-[13.5px] leading-snug font-semibold text-fg break-words', task.done && 'line-through text-fg-muted')}>{task.title}</p>
      {task.lead && (
        <span className="self-start inline-flex items-center gap-1.5 max-w-full rounded-md bg-surface-hover px-2 py-0.5 text-xs text-fg-muted" title={task.lead.name}>
          <Link2 size={12} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{task.lead.name}</span>
        </span>
      )}
      {(due || task.description || task.assignee) && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {task.dueAt && due && (
              <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold', DUE_TONE[due])}>
                <Calendar size={12} aria-hidden="true" />{dueLabel(task.dueAt)}
              </span>
            )}
            {task.description && <AlignLeft size={14} className="text-fg-muted" aria-label="Tem descrição" />}
          </div>
          {task.assignee && <Avatar name={task.assignee.name} size="xs" />}
        </div>
      )}
    </div>
  )
}

function DraggableCard({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const drag = useDraggable({ id: task.id })
  const drop = useDroppable({ id: `card:${task.id}` })
  return (
    <div
      ref={(el) => { drag.setNodeRef(el); drop.setNodeRef(el) }}
      {...drag.listeners}
      {...drag.attributes}
      onClick={onOpen}
      className={cn('cursor-grab active:cursor-grabbing touch-none', drag.isDragging && 'opacity-40', drop.isOver && !drag.isDragging && 'ring-2 ring-primary-500 rounded-[10px]')}
    >
      <CardView task={task} />
    </div>
  )
}

function AddCard({ onAdd }: { onAdd: (title: string) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    const t = title.trim()
    if (!t || busy) return
    setBusy(true)
    try {
      await onAdd(t)
      setTitle('')
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full flex items-center gap-2 min-h-[40px] px-2.5 rounded-lg text-[13px] italic font-semibold text-fg-muted hover:text-fg hover:bg-surface">
        <Plus size={16} /> Adicionar cartão
      </button>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <textarea
        autoFocus
        rows={2}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit() }
          if (e.key === 'Escape') { setOpen(false); setTitle('') }
        }}
        placeholder="Título do cartão..."
        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted/70 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-orange-400/30 resize-none"
      />
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => void submit()} loading={busy} disabled={!title.trim()}>Adicionar</Button>
        <button type="button" onClick={() => { setOpen(false); setTitle('') }} aria-label="Cancelar" className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-fg-muted hover:bg-surface hover:text-fg"><X size={16} /></button>
      </div>
    </div>
  )
}

interface ColumnProps {
  list: BoardList
  tasks: Task[]
  index: number
  total: number
  canManage: boolean
  onOpen: (t: Task) => void
  onAdd: (listId: string, title: string) => Promise<void>
  onRename: (id: string, name: string) => void
  onToggleKind: (list: BoardList) => void
  onMove: (id: string, dir: -1 | 1) => void
  onDelete: (list: BoardList) => void
}

function Column({ list, tasks, index, total, canManage, onOpen, onAdd, onRename, onToggleKind, onMove, onDelete }: ColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: `list:${list.id}` })
  const [menu, setMenu] = useState(false)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(list.name)

  function commitName() {
    setEditing(false)
    const n = name.trim()
    if (n && n !== list.name) onRename(list.id, n)
    else setName(list.name)
  }

  const item = 'w-full flex items-center gap-2 min-h-[40px] px-3 text-sm text-fg hover:bg-surface-hover text-left disabled:opacity-40'
  return (
    <section aria-label={list.name} className="w-[296px] max-w-[85vw] shrink-0 flex flex-col gap-2.5 max-h-[calc(100vh-240px)] rounded-xl bg-surface-hover p-3">
      <div className="flex items-center gap-2 px-1 pt-1">
        {editing ? (
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => { if (e.key === 'Enter') commitName(); if (e.key === 'Escape') { setEditing(false); setName(list.name) } }}
            className="flex-1 min-w-0 min-h-[36px] rounded-lg border border-primary-500 bg-surface px-2 text-sm font-bold text-fg focus:outline-none focus:ring-2 focus:ring-orange-400/30"
            maxLength={120}
          />
        ) : (
          <h2 className="flex-1 min-w-0 flex items-center gap-2 text-[13.5px] font-bold text-fg" title={list.name}>
            <span className="truncate">{list.name}</span>
            <span className="shrink-0 bg-surface border border-border rounded-full px-2 text-[11.5px] not-italic font-semibold text-fg-muted tabular-nums">{tasks.length}</span>
          </h2>
        )}
        {list.kind === 'DONE' && (
          <span title="Cartões desta lista contam como concluídos" className="shrink-0 rounded-full bg-tone-green-bg text-tone-green-fg px-2 py-0.5 text-[11px] italic font-semibold">Concluídos</span>
        )}
        {canManage && (
          <div className="relative">
            <button type="button" onClick={() => setMenu((v) => !v)} aria-label={`Ações da lista ${list.name}`} className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-fg-muted hover:bg-surface hover:text-fg"><MoreHorizontal size={16} /></button>
            {menu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
                <div className="absolute right-0 top-10 z-20 w-60 rounded-xl border border-border bg-surface shadow-lg py-1">
                  <button className={item} onClick={() => { setMenu(false); setEditing(true) }}><Pencil size={14} /> Renomear</button>
                  <button className={item} disabled={index === 0} onClick={() => { setMenu(false); onMove(list.id, -1) }}><ArrowLeft size={14} /> Mover para a esquerda</button>
                  <button className={item} disabled={index === total - 1} onClick={() => { setMenu(false); onMove(list.id, 1) }}><ArrowRight size={14} /> Mover para a direita</button>
                  <button className={item} onClick={() => { setMenu(false); onToggleKind(list) }}>
                    <Check size={14} /> {list.kind === 'DONE' ? 'Não é lista de concluídos' : 'Marcar como concluídos'}
                  </button>
                  <button className={cn(item, 'text-tone-red-fg')} onClick={() => { setMenu(false); onDelete(list) }}><Trash2 size={14} /> Excluir lista</button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <div ref={setNodeRef} className={cn('flex-1 overflow-y-auto -mx-1 px-1 py-0.5 flex flex-col gap-2.5 min-h-[48px] rounded-lg transition-colors', isOver && 'bg-primary-soft/40')}>
        {tasks.map((t) => <DraggableCard key={t.id} task={t} onOpen={() => onOpen(t)} />)}
      </div>
      <AddCard onAdd={(title) => onAdd(list.id, title)} />
    </section>
  )
}

export default function QuadroPage() {
  const { users, canAssign } = useCommercialData()
  const [lists, setLists] = useState<BoardList[]>([])
  const [loading, setLoading] = useState(true)
  const [mine, setMine] = useState(false)
  const [assignee, setAssignee] = useState('')
  const [search, setSearch] = useState('')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Task | null>(null)
  const [newList, setNewList] = useState<string | null>(null)
  const [deletingList, setDeletingList] = useState<BoardList | null>(null)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      setLists(await api.getBoard({ mine, assigneeId: assignee || undefined }))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar o quadro')
    } finally {
      setLoading(false)
    }
  }, [mine, assignee])

  useEffect(() => { void load() }, [load])

  const q = search.trim().toLowerCase()
  const shown = useMemo(
    () => lists.map((l) => ({ ...l, tasks: q ? l.tasks.filter((t) => [t.title, t.description, t.lead?.name, t.assignee?.name].some((v) => v?.toLowerCase().includes(q))) : l.tasks })),
    [lists, q],
  )
  const all = useMemo(() => lists.flatMap((l) => l.tasks), [lists])
  const activeTask = activeId ? all.find((t) => t.id === activeId) : undefined
  const lateCount = all.filter((t) => dueState(t) === 'late').length
  const todayCount = all.filter((t) => dueState(t) === 'today').length

  async function addCard(listId: string, title: string) {
    try {
      await api.createTask({ title, listId })
      await load(true)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível criar o cartão')
      throw err
    }
  }

  function handleDragEnd(e: DragEndEvent) {
    setActiveId(null)
    if (!e.over) return
    const task = all.find((t) => t.id === e.active.id)
    if (!task) return
    const overId = String(e.over.id)

    let targetListId: string
    let prevId: string | null = null
    let nextId: string | null = null
    if (overId.startsWith('card:')) {
      const target = all.find((t) => t.id === overId.slice(5))
      if (!target || target.id === task.id) return
      targetListId = target.listId ?? ''
      const col = (lists.find((l) => l.id === targetListId)?.tasks ?? []).filter((t) => t.id !== task.id)
      const i = col.findIndex((t) => t.id === target.id)
      nextId = target.id
      prevId = i > 0 ? col[i - 1].id : null
    } else if (overId.startsWith('list:')) {
      targetListId = overId.slice(5)
      const col = (lists.find((l) => l.id === targetListId)?.tasks ?? []).filter((t) => t.id !== task.id)
      prevId = col.length ? col[col.length - 1].id : null
      if (task.listId === targetListId && col.length === (lists.find((l) => l.id === targetListId)?.tasks.length ?? 0) - 1 && prevId === null) return
    } else {
      return
    }
    const targetList = lists.find((l) => l.id === targetListId)
    if (!targetList) return

    // Otimista: tira de onde estava e coloca no destino (done acompanha o tipo da lista); a API confirma em seguida.
    const moved: Task = { ...task, listId: targetListId, done: targetList.kind === 'DONE', doneAt: targetList.kind === 'DONE' ? task.doneAt ?? new Date().toISOString() : null }
    setLists((prev) => prev.map((l) => {
      const without = l.tasks.filter((t) => t.id !== task.id)
      if (l.id !== targetListId) return { ...l, tasks: without }
      const at = nextId ? without.findIndex((t) => t.id === nextId) : without.length
      const copy = [...without]
      copy.splice(at < 0 ? copy.length : at, 0, moved)
      return { ...l, tasks: copy }
    }))
    api.moveTask(task.id, { listId: targetListId, prevId, nextId })
      .then(() => load(true))
      .catch((err) => { toast.error(errMsg(err) ?? 'Não foi possível mover o cartão'); void load(true) })
  }

  async function run(fn: () => Promise<void>, fail: string) {
    try {
      await fn()
      await load(true)
    } catch (err) {
      toast.error(errMsg(err) ?? fail)
    }
  }

  const move = (id: string, dir: -1 | 1) => {
    const ids = lists.map((l) => l.id)
    const i = ids.indexOf(id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    void run(() => api.reorderTaskLists(ids), 'Não foi possível reordenar')
  }

  return (
    <>
      <PageHeader
        title="Quadro de tarefas"
        subtitle={
          <span className="flex flex-wrap gap-x-4 gap-y-1.5">
            {!loading && (
              <>
                <span><strong className={cn('font-bold', lateCount > 0 ? 'text-tone-red-fg' : 'text-fg')}>{lateCount}</strong> atrasada(s)</span>
                <span><strong className="font-semibold text-fg">{todayCount}</strong> para hoje</span>
              </>
            )}
            <span>Arraste os cartões entre as listas, como no Trello</span>
          </span>
        }
        action={
          <>
            <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar cartões" wrapperClassName="w-full sm:w-[280px]" />
            {canAssign && (
              <div className="w-full sm:w-56">
                <Select aria-label="Responsável" value={assignee} onChange={(e) => { setAssignee(e.target.value); setMine(false) }} options={[{ value: '', label: 'Todos os responsáveis' }, { value: 'none', label: 'Sem responsável' }, ...users.map((u) => ({ value: u.id, label: u.name }))]} />
              </div>
            )}
            <label className="inline-flex items-center gap-2 min-h-[44px] text-sm text-fg-muted cursor-pointer select-none">
              <input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); if (e.target.checked) setAssignee('') }} className="w-4 h-4 rounded accent-primary-500" />
              Somente meus cartões
            </label>
          </>
        }
      />

      {loading ? (
        <div className="flex justify-center py-20"><Spinner size="lg" className="text-primary-500" /></div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={collision} onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))} onDragEnd={handleDragEnd} onDragCancel={() => setActiveId(null)}>
          <div className="scroll-x overflow-x-auto pb-3 -mx-4 px-4 sm:mx-0 sm:px-0">
            <div className="flex gap-3.5 items-start min-w-max">
              {shown.map((l, i) => (
                <Column
                  key={l.id}
                  list={l}
                  tasks={l.tasks}
                  index={i}
                  total={shown.length}
                  canManage={canAssign}
                  onOpen={setEditing}
                  onAdd={addCard}
                  onRename={(id, name) => void run(() => api.updateTaskList(id, { name }), 'Não foi possível renomear')}
                  onToggleKind={(list) => void run(() => api.updateTaskList(list.id, { kind: list.kind === 'DONE' ? 'OPEN' : 'DONE' }), 'Não foi possível alterar a lista')}
                  onMove={move}
                  onDelete={setDeletingList}
                />
              ))}

              {canAssign && (
                <div className="w-[272px] shrink-0">
                  {newList === null ? (
                    <button type="button" onClick={() => setNewList('')} className="w-full min-h-[52px] flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border px-3 text-[13.5px] italic font-semibold text-fg-muted hover:text-fg hover:border-fg-muted/50">
                      <Plus size={16} /> Nova lista
                    </button>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        const name = newList.trim()
                        if (!name) return
                        void run(() => api.createTaskList({ name }), 'Não foi possível criar a lista').then(() => setNewList(null))
                      }}
                      className="rounded-xl bg-surface-hover p-3 flex flex-col gap-2.5"
                    >
                      <input autoFocus value={newList} onChange={(e) => setNewList(e.target.value)} placeholder="Nome da lista" maxLength={120} className="min-h-[40px] rounded-lg border border-border bg-surface px-3 text-sm text-fg placeholder:text-fg-muted/70 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-orange-400/30" />
                      <div className="flex items-center gap-2">
                        <Button size="sm" type="submit" disabled={!newList.trim()}>Criar lista</Button>
                        <button type="button" onClick={() => setNewList(null)} aria-label="Cancelar" className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-fg-muted hover:bg-surface hover:text-fg"><X size={16} /></button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
          <DragOverlay>{activeTask ? <CardView task={activeTask} dragging /> : null}</DragOverlay>
        </DndContext>
      )}

      <CardModal task={editing} lists={lists} users={users} canAssign={canAssign} onClose={() => setEditing(null)} onSaved={() => void load(true)} />

      <ConfirmDialog
        open={!!deletingList}
        title="Excluir lista"
        message={`Excluir a lista "${deletingList?.name ?? ''}"? Ela precisa estar vazia (mova os cartões antes).`}
        confirmLabel="Excluir"
        onClose={() => setDeletingList(null)}
        onConfirm={() => {
          const l = deletingList
          setDeletingList(null)
          if (l) void run(() => api.deleteTaskList(l.id), 'Não foi possível excluir a lista')
        }}
      />
    </>
  )
}
