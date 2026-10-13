import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { Textarea } from '../../components/ui/Textarea'
import * as api from '../../api/commercial.api'
import type { BoardList, Lead, Task, UserRef } from '../../types'
import { errMsg } from '../../utils/apiError'
import { dayKey, toIso } from '../Calendario/dates'

interface Props {
  task: Task | null
  lists: BoardList[]
  users: UserRef[]
  canAssign: boolean
  onClose: () => void
  onSaved: () => void
}

/** Edição de um cartão do quadro: título, descrição, prazo (opcional), responsável, lista e lead vinculado. */
export function CardModal({ task, lists, users, canAssign, onClose, onSaved }: Props) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [due, setDue] = useState('')
  const [assigneeId, setAssigneeId] = useState('')
  const [listId, setListId] = useState('')
  const [leadId, setLeadId] = useState('')
  const [leads, setLeads] = useState<Lead[]>([])
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!task) return
    setTitle(task.title)
    setDescription(task.description ?? '')
    setDue(task.dueAt ? dayKey(task.dueAt) : '')
    setAssigneeId(task.assigneeId ?? '')
    setListId(task.listId ?? '')
    setLeadId(task.leadId ?? '')
  }, [task])

  useEffect(() => {
    if (task && leads.length === 0) api.listLeads().then(setLeads).catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id])

  const leadOptions = useMemo(() => {
    const base = leads.map((l) => ({ value: l.id, label: l.name }))
    // Mantém o lead atual mesmo que a lista ainda não tenha carregado.
    if (task?.lead && !base.some((o) => o.value === task.lead!.id)) base.unshift({ value: task.lead.id, label: task.lead.name })
    return [{ value: '', label: 'Nenhum' }, ...base]
  }, [leads, task])

  async function save() {
    if (!task || !title.trim()) return
    setSaving(true)
    try {
      await api.updateTask(task.id, {
        title: title.trim(),
        description: description.trim() || null,
        dueAt: due ? toIso(due, '23:59') : null,
        ...(canAssign ? { assigneeId: assigneeId || null } : {}),
        leadId: leadId || null,
        ...(listId && listId !== task.listId ? { listId } : {}),
      })
      toast.success('Cartão atualizado')
      onSaved()
      onClose()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar o cartão')
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!task) return
    setDeleting(true)
    try {
      await api.deleteTask(task.id)
      toast.success('Cartão excluído')
      setConfirmDelete(false)
      onSaved()
      onClose()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <Modal
        open={!!task}
        onClose={onClose}
        title="Cartão"
        size="lg"
        footer={
          <>
            <Button variant="danger" className="mr-auto" onClick={() => setConfirmDelete(true)} disabled={saving}>Excluir</Button>
            <Button variant="secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
            <Button onClick={() => void save()} loading={saving} disabled={!title.trim()}>Salvar</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2"><Input label="Título *" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="sm:col-span-2"><Textarea label="Descrição" rows={4} placeholder="Detalhes, links, o que precisa ser feito..." value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <Select label="Lista" value={listId} onChange={(e) => setListId(e.target.value)} options={lists.map((l) => ({ value: l.id, label: l.name }))} />
          <Input label="Prazo (opcional)" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          {canAssign && (
            <Select label="Responsável" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} options={[{ value: '', label: 'Sem responsável' }, ...users.map((u) => ({ value: u.id, label: u.name }))]} />
          )}
          <div className={canAssign ? '' : 'sm:col-span-2'}>
            <Select label="Lead vinculado" value={leadId} onChange={(e) => setLeadId(e.target.value)} options={leadOptions} />
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        open={confirmDelete}
        title="Excluir cartão"
        message={`Excluir o cartão "${task?.title ?? ''}"? Essa ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        loading={deleting}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => void remove()}
      />
    </>
  )
}
