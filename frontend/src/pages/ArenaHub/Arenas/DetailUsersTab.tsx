import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ArrowRight, Pencil, Plus, Trash2, UsersRound } from 'lucide-react'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import * as arenahubApi from '../../../api/arenahub.api'
import { ARENA_ROLE_LABEL, type Tenant, type TenantUser } from '../../../api/arenahub.api'
import { errMsg } from '../../../utils/apiError'
import { ActiveBadge, LoadingBlock, RowAction } from '../components'
import { CreateArenaUserModal, EditArenaUserModal } from '../UserFormModals'

/** Aba "Usuários" do detalhe da arena: lista, cria, edita (inclui redefinir senha), ativa/desativa e exclui. */
export function DetailUsersTab({ tenant, onCountChange }: { tenant: Tenant; onCountChange: (n: number) => void }) {
  const [users, setUsers] = useState<TenantUser[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<TenantUser | null>(null)
  const [toDeactivate, setToDeactivate] = useState<TenantUser | null>(null)
  const [toDelete, setToDelete] = useState<TenantUser | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const list = await arenahubApi.listTenantUsers(tenant.id)
      setUsers(list)
      onCountChange(list.length)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar os usuários da arena')
    } finally {
      setLoading(false)
    }
  }, [tenant.id, onCountChange])

  useEffect(() => { void load() }, [load])

  async function setActive(user: TenantUser, active: boolean) {
    setBusyId(user.id)
    try {
      await arenahubApi.updateUser(user.id, { active })
      toast.success(active ? 'Usuário ativado' : 'Usuário desativado')
      setToDeactivate(null)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível alterar o status')
    } finally {
      setBusyId(null)
    }
  }

  // Exclusão definitiva — o ArenaHub recusa quando é o único admin da arena.
  async function confirmDelete() {
    if (!toDelete) return
    const user = toDelete
    setBusyId(user.id)
    try {
      await arenahubApi.deleteUser(user.id)
      toast.success(`${user.name} excluído`)
      setToDelete(null)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir o usuário')
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <LoadingBlock label="Carregando usuários..." />

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={`/arenahub/usuarios?arena=${encodeURIComponent(tenant.name)}`}
          className="inline-flex items-center gap-1 text-[13px] italic font-semibold text-primary-soft-fg hover:underline"
        >
          Abrir na tela de usuários <ArrowRight size={14} />
        </Link>
        <Button size="sm" onClick={() => setCreating(true)}><Plus size={15} /> Novo usuário</Button>
      </div>

      {users.length === 0 ? (
        <div className="flex flex-col items-center py-10 text-center text-fg-muted">
          <UsersRound size={32} className="opacity-40 mb-2" />
          <p className="text-sm">Nenhum usuário cadastrado nesta arena.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-border divide-y divide-border">
          {users.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-fg truncate">{u.name}</p>
                <p className="text-xs text-fg-muted truncate">{u.email}</p>
              </div>
              <Badge label={ARENA_ROLE_LABEL[u.role] ?? u.role} variant={u.role === 'ADMIN' ? 'sky' : 'gray'} />
              <ActiveBadge active={u.active} />
              <div className="flex items-center gap-1 w-full sm:w-auto justify-end">
                <RowAction onClick={() => setEditing(u)}><Pencil size={14} /> Editar</RowAction>
                {u.active ? (
                  <RowAction tone="danger" onClick={() => setToDeactivate(u)} disabled={busyId === u.id}>Desativar</RowAction>
                ) : (
                  <RowAction tone="success" onClick={() => setActive(u, true)} disabled={busyId === u.id}>Ativar</RowAction>
                )}
                <RowAction tone="danger" onClick={() => setToDelete(u)} disabled={busyId === u.id} title="Excluir usuário"><Trash2 size={14} /></RowAction>
              </div>
            </div>
          ))}
        </div>
      )}

      <CreateArenaUserModal open={creating} onClose={() => setCreating(false)} onCreated={load} fixedTenant={{ id: tenant.id, name: tenant.name }} />
      <EditArenaUserModal user={editing} tenantName={tenant.name} onClose={() => setEditing(null)} onSaved={load} />

      <ConfirmDialog
        open={!!toDeactivate}
        onClose={() => setToDeactivate(null)}
        onConfirm={() => toDeactivate && setActive(toDeactivate, false)}
        title="Desativar usuário"
        message={`Desativar o acesso de "${toDeactivate?.name ?? ''}"? ${toDeactivate?.role === 'ADMIN' ? 'Este usuário é administrador da arena. ' : ''}Ele perde o login imediatamente.`}
        confirmLabel="Desativar"
        loading={!!toDeactivate && busyId === toDeactivate.id}
      />
      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        title="Excluir usuário"
        message={`Excluir permanentemente "${toDelete?.name ?? ''}" (${toDelete?.email ?? ''})? Esta ação não pode ser desfeita — para apenas bloquear o acesso, use "Desativar".`}
        confirmLabel="Excluir"
        loading={!!toDelete && busyId === toDelete.id}
      />
    </div>
  )
}
