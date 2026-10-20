import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { ChevronLeft, ChevronRight, KeyRound } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { SearchInput } from '../../components/ui/SearchInput'
import { Select } from '../../components/ui/Select'
import { Table } from '../../components/ui/Table'
import * as arenahubApi from '../../api/arenahub.api'
import type { GlobalAuditLog, Tenant } from '../../api/arenahub.api'
import { errMsg } from '../../utils/apiError'
import { ArenaHubPage } from './components'

const ENTITY_LABELS: Record<string, string> = {
  Court: 'Quadra', Schedule: 'Horário', Booking: 'Agendamento', Payment: 'Pagamento',
  Tournament: 'Torneio', TournamentTeam: 'Time de torneio', BarProduct: 'Produto do bar',
  BarOrder: 'Comanda', BarOrderItem: 'Item de comanda', BarCategory: 'Categoria do bar',
  BarTransaction: 'Transação do bar', Client: 'Cliente', Rental: 'Mensalista',
  RentalPayment: 'Mensalidade', Player: 'Jogador', User: 'Usuário',
  Tenant: 'Arena', PaymentFee: 'Taxa de pagamento', Auth: 'Autenticação',
}

const ACTION_LABELS: Record<string, string> = {
  CREATE: 'Criação', UPDATE: 'Edição', DELETE: 'Exclusão',
  UPDATE_MANY: 'Edição em lote', DELETE_MANY: 'Exclusão em lote', UPSERT: 'Atualização',
  MASTER_KEY_LOGIN: 'Acesso master key',
}

const ACTION_VARIANT: Record<string, 'green' | 'sky' | 'red' | 'yellow'> = {
  CREATE: 'green', UPDATE: 'sky', UPSERT: 'sky', UPDATE_MANY: 'sky', DELETE: 'red', DELETE_MANY: 'red', MASTER_KEY_LOGIN: 'yellow',
}

const ACTIONS = ['CREATE', 'UPDATE', 'DELETE', 'UPDATE_MANY', 'DELETE_MANY', 'UPSERT', 'MASTER_KEY_LOGIN']
const PAGE_SIZE = 50

const entityLabel = (e: string) => ENTITY_LABELS[e] ?? e
const actionLabel = (a: string) => ACTION_LABELS[a] ?? a

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function AuditoriaContent() {
  const [logs, setLogs] = useState<GlobalAuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [tenants, setTenants] = useState<Tenant[]>([])

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [tenantId, setTenantId] = useState('')
  const [action, setAction] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await arenahubApi.listAudit({ page, pageSize: PAGE_SIZE, tenantId, action, search: search.trim(), startDate, endDate })
      setLogs(res.logs)
      setTotal(res.total)
      setTotalPages(res.totalPages)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar a auditoria')
    } finally {
      setLoading(false)
    }
  }, [page, tenantId, action, search, startDate, endDate])

  useEffect(() => { void load() }, [load])
  useEffect(() => { arenahubApi.listTenants().then(setTenants).catch(() => {}) }, [])
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 350)
    return () => clearTimeout(t)
  }, [searchInput])

  // Qualquer filtro novo volta para a primeira página.
  function withReset<T>(setter: (v: T) => void) {
    return (v: T) => { setter(v); setPage(1) }
  }

  return (
    <>
      <Card className="mb-4" padding={false}>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <SearchInput
            value={searchInput}
            onChange={(e) => { setSearchInput(e.target.value); setPage(1) }}
            placeholder="Responsável ou descrição"
            aria-label="Buscar na auditoria"
            wrapperClassName="md:col-span-2 lg:col-span-1"
          />
          <Select
            aria-label="Arena"
            value={tenantId}
            onChange={(e) => withReset(setTenantId)(e.target.value)}
            options={[{ value: '', label: 'Todas as arenas' }, ...tenants.map((t) => ({ value: t.id, label: t.name }))]}
          />
          <Select
            aria-label="Ação"
            value={action}
            onChange={(e) => withReset(setAction)(e.target.value)}
            options={[{ value: '', label: 'Toda ação' }, ...ACTIONS.map((a) => ({ value: a, label: actionLabel(a) }))]}
          />
          <Input aria-label="Data inicial" type="date" value={startDate} onChange={(e) => withReset(setStartDate)(e.target.value)} />
          <Input aria-label="Data final" type="date" value={endDate} onChange={(e) => withReset(setEndDate)(e.target.value)} />
        </div>
      </Card>

      <p className="text-xs text-fg-muted mb-2">{total} registro(s)</p>

      <Table
        loading={loading}
        data={logs}
        keyExtractor={(l) => l.id}
        emptyMessage="Nenhum registro encontrado"
        columns={[
          { key: 'date', header: 'Data / hora', className: 'whitespace-nowrap', cell: (l) => <span className="text-fg-muted">{fmtDateTime(l.createdAt)}</span> },
          { key: 'arena', header: 'Arena', cell: (l) => <span className="font-semibold">{l.tenantName}</span> },
          {
            key: 'user',
            header: 'Responsável',
            cell: (l) => (
              <div className="min-w-[160px]">
                <p className="font-semibold flex items-center gap-1.5">
                  {l.action === 'MASTER_KEY_LOGIN' && <KeyRound size={13} className="text-tone-amber-fg" />}
                  {l.userName ?? 'Sistema'}
                </p>
                {l.userEmail && <p className="text-xs text-fg-muted">{l.userEmail}</p>}
              </div>
            ),
          },
          { key: 'action', header: 'Ação', cell: (l) => <Badge label={actionLabel(l.action)} variant={ACTION_VARIANT[l.action] ?? 'gray'} /> },
          { key: 'entity', header: 'Onde', cell: (l) => entityLabel(l.entity) },
          { key: 'summary', header: 'O que foi feito', cell: (l) => <span className="text-fg-muted">{l.summary ?? '—'}</span> },
        ]}
      />

      {!loading && totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 mt-4">
          <p className="text-xs text-fg-muted">Página {page} de {totalPages}</p>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
              <ChevronLeft size={14} /> Anterior
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>
              Próxima <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      )}
    </>
  )
}

export default function ArenaHubAuditoriaPage() {
  return (
    <ArenaHubPage title="Auditoria" subtitle="Registro de todas as ações em todas as arenas do ArenaHub">
      <AuditoriaContent />
    </ArenaHubPage>
  )
}
