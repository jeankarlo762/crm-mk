import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { ArchiveRestore, ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/layout/AppLayout'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { ScrollX } from '../../components/ui/ScrollX'
import { SearchInput } from '../../components/ui/SearchInput'
import { Spinner } from '../../components/ui/Spinner'
import * as api from '../../api/commercial.api'
import { useAuthStore } from '../../store/auth.store'
import { openCustomerOverview } from '../../store/customerOverview.store'
import { errMsg } from '../../utils/apiError'
import { formatCurrency, formatPhone, initials } from '../../utils/format'
import type { Customer } from '../../types'

export default function ClientesArquivadosPage() {
  const canManage = useAuthStore((s) => s.hasRole('ADMIN', 'MANAGER'))
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [toRestore, setToRestore] = useState<Customer | null>(null)
  const [restoring, setRestoring] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setCustomers(await api.listCustomers(debounced || undefined, true))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar os clientes arquivados')
    } finally {
      setLoading(false)
    }
  }, [debounced])

  useEffect(() => { void load() }, [load])

  async function confirmRestore() {
    if (!toRestore) return
    setRestoring(true)
    try {
      await api.unarchiveCustomer(toRestore.id)
      toast.success('Cliente desarquivado')
      setToRestore(null)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível desarquivar')
    } finally {
      setRestoring(false)
    }
  }

  const th = 'px-3 py-3 text-left text-[11px] uppercase tracking-wider italic font-semibold text-fg-muted whitespace-nowrap'
  const td = 'px-3 py-3.5 text-[13.5px] text-fg'

  return (
    <>
      <PageHeader
        title="Clientes arquivados"
        subtitle={<><strong className="font-semibold text-fg">{customers.length}</strong> cliente(s) arquivado(s)</>}
        action={
          <Link
            to="/clientes"
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg border border-border bg-surface text-sm italic font-semibold text-fg hover:bg-surface-hover transition-colors"
          >
            <ArrowLeft size={16} /> Voltar para Clientes
          </Link>
        }
      />

      <Card padding={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2.5 p-4 border-b border-border">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar nome, contato, e-mail, telefone"
            aria-label="Buscar clientes arquivados"
            wrapperClassName="flex-1 min-w-[220px] max-w-sm"
          />
          <span className="text-[13px] text-fg-muted ml-auto">Clique no cliente para abrir a visão geral</span>
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Spinner className="text-primary-500" /></div>
        ) : customers.length === 0 ? (
          <p className="px-6 py-12 text-center text-sm text-fg-muted">Nenhum cliente arquivado. Para arquivar, abra o cliente em Clientes e use o botão Arquivar.</p>
        ) : (
          <ScrollX>
            <table className="min-w-full">
              <thead className="bg-background border-b border-border">
                <tr>
                  <th className={`${th} pl-5`}>Cliente</th>
                  <th className={th}>E-mail</th>
                  <th className={th}>Telefone</th>
                  <th className={`${th} text-right`}>Última mensalidade</th>
                  <th className={th}>Vendedor</th>
                  <th className={th}>Cliente desde</th>
                  <th className={th}>Arquivado em</th>
                  <th className={th}>Motivo</th>
                  {canManage && <th className={`${th} pr-5`}><span className="sr-only">Ações</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {customers.map((c) => (
                  <tr key={c.id} onClick={() => openCustomerOverview(c.id)} className="hover:bg-surface-hover transition-colors cursor-pointer">
                    <td className={`${td} pl-5`}>
                      <div className="flex items-center gap-3 min-w-[200px]">
                        <span className="w-[34px] h-[34px] rounded-[9px] bg-tone-gray-bg text-tone-gray-fg flex items-center justify-center text-xs italic font-extrabold shrink-0" aria-hidden="true">
                          {initials(c.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-fg flex flex-wrap items-center gap-2">{c.name}{!c.active && <Badge label="Inativo" variant="gray" />}</p>
                          {c.contactName && <p className="text-xs text-fg-muted">{c.contactName}</p>}
                        </div>
                      </div>
                    </td>
                    <td className={`${td} text-fg-muted`}>{c.email ?? '—'}</td>
                    <td className={`${td} text-fg-muted whitespace-nowrap`}>{c.phone ? formatPhone(c.phone) : '—'}</td>
                    <td className={`${td} text-right text-fg-muted whitespace-nowrap`}>{formatCurrency(c.mrrValue)}</td>
                    <td className={`${td} whitespace-nowrap`}>{c.lead.owner?.name ?? '—'}</td>
                    <td className={`${td} text-fg-muted whitespace-nowrap`}>{new Date(c.createdAt).toLocaleDateString('pt-BR')}</td>
                    <td className={`${td} whitespace-nowrap`}>{c.archivedAt ? new Date(c.archivedAt).toLocaleDateString('pt-BR') : '—'}</td>
                    <td className={`${td} text-fg-muted`}>{c.archiveReason ?? '—'}</td>
                    {canManage && (
                      <td className="px-3 pr-5 py-2 text-right">
                        <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); setToRestore(c) }}>
                          <ArchiveRestore size={14} />Desarquivar
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollX>
        )}
      </Card>

      <ConfirmDialog
        open={!!toRestore}
        title="Desarquivar cliente"
        message={`Desarquivar "${toRestore?.name ?? ''}"? Ele volta para a lista de Clientes${toRestore?.churnedAt && toRestore.archivedAt && toRestore.churnedAt === toRestore.archivedAt ? ' e é reativado (volta ao MRR)' : ' (continua inativo, pois já havia cancelado antes de ser arquivado)'}.`}
        confirmLabel="Desarquivar"
        loading={restoring}
        onClose={() => setToRestore(null)}
        onConfirm={() => void confirmRestore()}
      />
    </>
  )
}
