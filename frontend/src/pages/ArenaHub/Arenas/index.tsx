import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Building2, Clock, Pencil, Plus, Power, PowerOff, Trash2, UserCheck } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { ScrollX } from '../../../components/ui/ScrollX'
import { SearchInput } from '../../../components/ui/SearchInput'
import { FilterStat } from '../../../components/ui/Stat'
import * as arenahubApi from '../../../api/arenahub.api'
import type { Tenant } from '../../../api/arenahub.api'
import { parseModulesConfig } from '../../../config/arenahub-modules'
import { openCustomerOverview } from '../../../store/customerOverview.store'
import { formatCurrency, initials } from '../../../utils/format'
import { errMsg } from '../../../utils/apiError'
import { ActiveBadge, ArenaHubPage, LoadingBlock, RowAction } from '../components'
import { fmtDate, formatExpiryLabel } from '../utils'
import { ArenaDetailDrawer } from './ArenaDetailDrawer'
import { CreateArenaModal, EditArenaModal } from './ArenaFormModals'
import { DeleteArenaDialog } from './DeleteArenaDialog'

type Filter = 'all' | 'active' | 'inactive'

const th = 'px-3 py-3 text-left text-[11px] uppercase tracking-wider italic font-semibold text-fg-muted whitespace-nowrap'
const td = 'px-3 py-3.5 text-[13.5px] text-fg'

function ArenasContent({ creating, setCreating }: { creating: boolean; setCreating: (v: boolean) => void }) {
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [detailId, setDetailId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Tenant | null>(null)
  const [toDeactivate, setToDeactivate] = useState<Tenant | null>(null)
  const [toDelete, setToDelete] = useState<Tenant | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setTenants(await arenahubApi.listTenants())
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar as arenas')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  // PATCH devolve a arena "crua" (sem _count/crmCustomer): mescla sobre o que já temos.
  const patchTenant = useCallback((patch: Partial<Tenant> & { id: string }) => {
    setTenants((prev) => prev.map((t) => (t.id === patch.id ? { ...t, ...patch, _count: patch._count ?? t._count, crmCustomer: t.crmCustomer } : t)))
  }, [])

  const counts = useMemo(() => {
    const active = tenants.filter((t) => t.active).length
    return { all: tenants.length, active, inactive: tenants.length - active }
  }, [tenants])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tenants.filter((t) => {
      if (filter === 'active' && !t.active) return false
      if (filter === 'inactive' && t.active) return false
      if (!q) return true
      return t.name.toLowerCase().includes(q) || t.email.toLowerCase().includes(q) || (t.crmCustomer?.name.toLowerCase().includes(q) ?? false)
    })
  }, [tenants, search, filter])

  async function setActive(tenant: Tenant, active: boolean) {
    setBusyId(tenant.id)
    try {
      const updated = await arenahubApi.updateTenant(tenant.id, { active })
      patchTenant(updated)
      toast.success(active ? 'Arena ativada' : 'Arena desativada')
      setToDeactivate(null)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível alterar o status')
    } finally {
      setBusyId(null)
    }
  }

  async function confirmDelete() {
    if (!toDelete) return
    const tenant = toDelete
    setBusyId(tenant.id)
    try {
      await arenahubApi.deleteTenant(tenant.id)
      toast.success(`${tenant.name} excluída permanentemente`)
      setToDelete(null)
      if (detailId === tenant.id) setDetailId(null)
      setTenants((prev) => prev.filter((t) => t.id !== tenant.id))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir a arena')
    } finally {
      setBusyId(null)
    }
  }

  const detail = detailId ? tenants.find((t) => t.id === detailId) ?? null : null

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        <FilterStat label="Todas as arenas" value={counts.all} active={filter === 'all'} onClick={() => setFilter('all')} />
        <FilterStat label="Ativas" value={counts.active} active={filter === 'active'} onClick={() => setFilter('active')} dotClassName="bg-tone-green-solid" />
        <FilterStat label="Inativas" value={counts.inactive} active={filter === 'inactive'} onClick={() => setFilter('inactive')} dotClassName="bg-tone-red-solid" />
      </div>

      <Card padding={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2.5 p-4 border-b border-border">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar arena por nome, e-mail ou cliente"
            aria-label="Buscar arenas"
            wrapperClassName="flex-1 min-w-[220px] max-w-sm"
          />
          <span className="text-[13px] text-fg-muted ml-auto">Clique na arena para ver o detalhe</span>
        </div>

        {loading ? (
          <LoadingBlock label="Carregando arenas..." />
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center py-14 text-center text-fg-muted">
            <Building2 size={36} className="opacity-40 mb-3" />
            <p className="text-sm">{search || filter !== 'all' ? 'Nenhuma arena encontrada' : 'Nenhuma arena cadastrada ainda'}</p>
            {!search && filter === 'all' && <Button variant="secondary" className="mt-4" onClick={() => setCreating(true)}>Criar primeira arena</Button>}
          </div>
        ) : (
          <ScrollX>
            <table className="min-w-full">
              <thead className="bg-background border-b border-border">
                <tr>
                  <th className={`${th} pl-5`}>Arena</th>
                  <th className={th}>Cliente no CRM</th>
                  <th className={th}>Usuários</th>
                  <th className={`${th} text-right`}>Mensalidade</th>
                  {/* Módulos também aparecem no detalhe da arena: a coluna só entra em telas largas, para a tabela caber sem rolagem. */}
                  <th className={`${th} hidden xl:table-cell`}>Módulos</th>
                  <th className={th}>Cadastro</th>
                  <th className={th}>Status</th>
                  <th className={`${th} pr-5`}><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((t) => {
                  const modules = parseModulesConfig(t.modulesConfig)
                  const busy = busyId === t.id
                  return (
                    <tr key={t.id} onClick={() => setDetailId(t.id)} className="hover:bg-surface-hover transition-colors cursor-pointer">
                      <td className={`${td} pl-5`}>
                        <div className="flex items-center gap-3 min-w-[220px]">
                          <span className="w-[34px] h-[34px] rounded-[9px] bg-tone-gray-bg text-tone-gray-fg flex items-center justify-center text-xs italic font-extrabold shrink-0" aria-hidden="true">
                            {initials(t.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-fg">{t.name}</p>
                            <p className="text-xs text-fg-muted">{t.email}</p>
                            {t.trialExpiresAt && (
                              <p className="mt-0.5 inline-flex items-center gap-1 text-[11.5px] font-semibold text-tone-amber-fg">
                                <Clock size={11} /> Login temporário — {formatExpiryLabel(t.trialExpiresAt)}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className={td} onClick={(e) => e.stopPropagation()}>
                        {t.crmCustomer ? (
                          <button
                            type="button"
                            onClick={() => openCustomerOverview(t.crmCustomer!.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold italic bg-tone-sky-bg text-tone-sky-fg hover:brightness-95 whitespace-nowrap"
                            title="Abrir a visão geral do cliente"
                          >
                            <UserCheck size={12} /> {t.crmCustomer.name}
                          </button>
                        ) : (
                          <span className="text-fg-muted">—</span>
                        )}
                      </td>
                      <td className={td}>{t._count?.users ?? 0}</td>
                      <td className={`${td} text-right whitespace-nowrap font-semibold`}>{formatCurrency(t.mrrValue)}</td>
                      <td className={`${td} text-fg-muted whitespace-nowrap text-xs hidden xl:table-cell`}>Admin {modules.admin.length} · Operador {modules.operator.length}</td>
                      <td className={`${td} text-fg-muted whitespace-nowrap`}>{fmtDate(t.createdAt)}</td>
                      <td className={td}><ActiveBadge active={t.active} on="Ativa" off="Inativa" /></td>
                      <td className={`${td} pr-5`} onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <RowAction onClick={() => setEditing(t)} title="Editar arena"><Pencil size={15} /></RowAction>
                          {t.active ? (
                            <RowAction tone="danger" onClick={() => setToDeactivate(t)} disabled={busy} title="Desativar arena"><PowerOff size={15} /></RowAction>
                          ) : (
                            <RowAction tone="success" onClick={() => setActive(t, true)} disabled={busy} title="Ativar arena"><Power size={15} /></RowAction>
                          )}
                          <RowAction tone="danger" onClick={() => setToDelete(t)} disabled={busy} title="Excluir arena"><Trash2 size={15} /></RowAction>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </ScrollX>
        )}
      </Card>

      {detail && <ArenaDetailDrawer tenant={detail} onClose={() => setDetailId(null)} onTenantChange={patchTenant} />}

      <CreateArenaModal open={creating} onClose={() => setCreating(false)} onCreated={load} />
      <EditArenaModal tenant={editing} onClose={() => setEditing(null)} onSaved={patchTenant} />

      <ConfirmDialog
        open={!!toDeactivate}
        onClose={() => setToDeactivate(null)}
        onConfirm={() => toDeactivate && setActive(toDeactivate, false)}
        title="Desativar arena"
        message={`Desativar "${toDeactivate?.name ?? ''}"? Os usuários dessa arena perdem o acesso ao ArenaHub imediatamente. Os dados ficam guardados e dá para reativar depois.`}
        confirmLabel="Desativar"
        loading={!!toDeactivate && busyId === toDeactivate.id}
      />
      <DeleteArenaDialog tenant={toDelete} loading={!!toDelete && busyId === toDelete.id} onClose={() => setToDelete(null)} onConfirm={confirmDelete} />
    </>
  )
}

export default function ArenaHubArenasPage() {
  const [creating, setCreating] = useState(false)
  return (
    <ArenaHubPage
      title="Arenas"
      subtitle="Todas as arenas cadastradas no ArenaHub"
      action={<Button onClick={() => setCreating(true)}><Plus size={16} /> Nova arena</Button>}
    >
      <ArenasContent creating={creating} setCreating={setCreating} />
    </ArenaHubPage>
  )
}
