import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Building2, Clock, Pencil, Plus, Trash2 } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { SearchInput } from '../../components/ui/SearchInput'
import { Table } from '../../components/ui/Table'
import * as arenahubApi from '../../api/arenahub.api'
import { ARENA_ROLE_LABEL, type GlobalUser, type Tenant } from '../../api/arenahub.api'
import { errMsg } from '../../utils/apiError'
import { ActiveBadge, ArenaHubPage, RowAction } from './components'
import { formatExpiryLabel } from './utils'
import { CreateArenaUserModal, EditArenaUserModal } from './UserFormModals'

function UsuariosContent({ creating, setCreating, onTenantsLoaded }: { creating: boolean; setCreating: (v: boolean) => void; onTenantsLoaded: (n: number) => void }) {
  const [params] = useSearchParams()
  const [users, setUsers] = useState<GlobalUser[]>([])
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [loading, setLoading] = useState(true)
  // Vindo do detalhe de uma arena (?arena=Nome), já abre filtrado por ela.
  const [search, setSearch] = useState(() => params.get('arena') ?? '')
  const [editing, setEditing] = useState<GlobalUser | null>(null)
  const [toDeactivate, setToDeactivate] = useState<GlobalUser | null>(null)
  const [toDelete, setToDelete] = useState<GlobalUser | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [u, t] = await Promise.all([arenahubApi.listAllUsers(), arenahubApi.listTenants()])
      setUsers(u)
      setTenants(t)
      onTenantsLoaded(t.length)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar os usuários')
    } finally {
      setLoading(false)
    }
  }, [onTenantsLoaded])

  useEffect(() => { void load() }, [load])

  // Todos os usuários, ordenados por arena (os sem arena por último); a busca
  // casa nome da arena, nome ou e-mail do usuário.
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = !q ? users : users.filter((u) =>
      u.tenantName.toLowerCase().includes(q) || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q),
    )
    return [...base].sort((a, b) => {
      const an = a.tenantId ? a.tenantName : '￿'
      const bn = b.tenantId ? b.tenantName : '￿'
      return an.localeCompare(bn, 'pt') || a.name.localeCompare(b.name, 'pt')
    })
  }, [users, search])

  async function setActive(user: GlobalUser, active: boolean) {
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
      toast.success(`${user.name} excluído${user.tenantId ? ` de ${user.tenantName}` : ''}`)
      setToDelete(null)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir o usuário')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <Card padding={false} className="overflow-hidden mb-4">
        <div className="flex flex-wrap items-center gap-2.5 p-4">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar pela arena, nome ou e-mail"
            aria-label="Buscar usuários"
            wrapperClassName="flex-1 min-w-[220px] max-w-md"
          />
          <span className="text-[13px] text-fg-muted ml-auto">{filtered.length} usuário(s)</span>
        </div>
      </Card>

      <Table
        loading={loading}
        data={filtered}
        keyExtractor={(u) => u.id}
        emptyMessage={search ? 'Nenhum usuário encontrado' : 'Nenhum usuário cadastrado ainda'}
        columns={[
          {
            key: 'arena',
            header: 'Arena',
            cell: (u) => (
              <div className="flex flex-col items-start gap-1 min-w-[150px]">
                <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-fg" title={u.tenantId ? `Arena do usuário: ${u.tenantName}` : 'Usuário sem arena vinculada'}>
                  <Building2 size={13} className="text-fg-muted" /> {u.tenantId ? u.tenantName : 'Sem arena'}
                </span>
                {u.tenantActive === false && <Badge label="Arena inativa" variant="red" />}
                {u.tenantTrialExpiresAt && (
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-tone-amber-fg" title="Login temporário da arena">
                    <Clock size={11} /> {formatExpiryLabel(u.tenantTrialExpiresAt)}
                  </span>
                )}
              </div>
            ),
          },
          { key: 'name', header: 'Usuário', cell: (u) => <span className="font-semibold">{u.name}</span> },
          { key: 'email', header: 'E-mail', cell: (u) => <span className="text-fg-muted">{u.email}</span> },
          { key: 'role', header: 'Função', cell: (u) => <Badge label={ARENA_ROLE_LABEL[u.role] ?? u.role} variant={u.role === 'ADMIN' ? 'sky' : 'gray'} /> },
          { key: 'status', header: 'Status', cell: (u) => <ActiveBadge active={u.active} /> },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            cell: (u) => (
              <div className="flex items-center justify-end gap-1">
                <RowAction onClick={() => setEditing(u)}><Pencil size={14} /> Editar</RowAction>
                {u.active ? (
                  <RowAction tone="danger" onClick={() => setToDeactivate(u)} disabled={busyId === u.id}>Desativar</RowAction>
                ) : (
                  <RowAction tone="success" onClick={() => setActive(u, true)} disabled={busyId === u.id}>Ativar</RowAction>
                )}
                <RowAction tone="danger" onClick={() => setToDelete(u)} disabled={busyId === u.id} title="Excluir usuário permanentemente"><Trash2 size={14} /></RowAction>
              </div>
            ),
          },
        ]}
      />

      <CreateArenaUserModal open={creating} onClose={() => setCreating(false)} onCreated={load} tenants={tenants} />
      <EditArenaUserModal user={editing} tenantName={editing?.tenantName} onClose={() => setEditing(null)} onSaved={load} />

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
        message={`Excluir permanentemente "${toDelete?.name ?? ''}" (${toDelete?.email ?? ''})${toDelete?.tenantId ? ` da arena ${toDelete.tenantName}` : ''}? Esta ação não pode ser desfeita — para apenas bloquear o acesso, use "Desativar".`}
        confirmLabel="Excluir"
        loading={!!toDelete && busyId === toDelete.id}
      />
    </>
  )
}

export default function ArenaHubUsuariosPage() {
  const [creating, setCreating] = useState(false)
  const [tenantCount, setTenantCount] = useState(0)
  return (
    <ArenaHubPage
      title="Usuários das arenas"
      subtitle="Todos os usuários de todas as arenas do ArenaHub"
      action={<Button onClick={() => setCreating(true)} disabled={tenantCount === 0}><Plus size={16} /> Novo usuário</Button>}
    >
      <UsuariosContent creating={creating} setCreating={setCreating} onTenantsLoaded={setTenantCount} />
    </ArenaHubPage>
  )
}
