import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { LayoutGrid, Trash2 } from 'lucide-react'
import { Stat, StatGrid } from '../../../components/ui/Stat'
import { Badge } from '../../../components/ui/Badge'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import * as arenahubApi from '../../../api/arenahub.api'
import type { Tenant, TenantCourt, TenantDashboardSummary } from '../../../api/arenahub.api'
import { formatCurrency } from '../../../utils/format'
import { errMsg } from '../../../utils/apiError'
import { LoadingBlock, RowAction, SectionLabel } from '../components'
import { fmtDate } from '../utils'

/** Aba "Resumo" do detalhe da arena: números do ArenaHub (quadras, agendamentos, bar) e a lista de quadras. */
export function DetailSummaryTab({ tenant }: { tenant: Tenant }) {
  const [summary, setSummary] = useState<TenantDashboardSummary | null>(null)
  const [courts, setCourts] = useState<TenantCourt[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [toDelete, setToDelete] = useState<TenantCourt | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.allSettled([arenahubApi.getTenantDashboardSummary(tenant.id), arenahubApi.listTenantCourts(tenant.id)]).then(([s, c]) => {
      if (cancelled) return
      if (s.status === 'fulfilled') setSummary(s.value)
      else toast.error(errMsg(s.reason) ?? 'Erro ao carregar o resumo da arena')
      if (c.status === 'fulfilled') setCourts(c.value)
      else toast.error(errMsg(c.reason) ?? 'Erro ao carregar as quadras')
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [tenant.id])

  async function confirmDeleteCourt() {
    if (!toDelete) return
    const court = toDelete
    setDeleting(true)
    try {
      await arenahubApi.deleteTenantCourt(tenant.id, court.id)
      setCourts((prev) => prev?.filter((c) => c.id !== court.id) ?? null)
      setSummary((prev) => prev ? { ...prev, courts: { active: prev.courts.active - (court.active ? 1 : 0), total: prev.courts.total - 1 } } : prev)
      toast.success('Quadra excluída')
      setToDelete(null)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir a quadra')
    } finally {
      setDeleting(false)
    }
  }

  if (loading) return <LoadingBlock />

  return (
    <div className="flex flex-col gap-6">
      <StatGrid min={150}>
        <Stat label="Mensalidade" value={formatCurrency(tenant.mrrValue)} hint={`Implantação: ${formatCurrency(tenant.setupFee)}`} />
        <Stat label="Usuários" value={tenant._count?.users ?? 0} hint={`Arena desde ${fmtDate(tenant.createdAt)}`} />
        {summary && (
          <>
            <Stat label="Quadras ativas" value={summary.courts.active} hint={`${summary.courts.total} cadastrada(s) no total`} />
            <Stat label="Agendamentos" value={summary.bookings.total} hint={`${summary.bookings.thisMonth} este mês`} />
            <Stat label="Bar" value={formatCurrency(summary.bar.revenueTotal)} hint={`${summary.bar.ordersTotal} comanda(s) no total`} />
          </>
        )}
      </StatGrid>

      <div>
        <SectionLabel>Quadras</SectionLabel>
        {!courts ? (
          <p className="text-sm text-fg-muted">Não foi possível carregar as quadras.</p>
        ) : courts.length === 0 ? (
          <div className="flex flex-col items-center py-8 text-center text-fg-muted">
            <LayoutGrid size={32} className="opacity-40 mb-2" />
            <p className="text-sm">Nenhuma quadra cadastrada nesta arena.</p>
          </div>
        ) : (
          <div className="rounded-xl border border-border divide-y divide-border">
            {courts.map((court) => (
              <div key={court.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={court.active ? 'w-2 h-2 rounded-full shrink-0 bg-tone-green-solid' : 'w-2 h-2 rounded-full shrink-0 bg-tone-gray-solid'} />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-fg truncate">{court.name}</p>
                    <p className="text-xs text-fg-muted">{court.type} · {court._count?.bookings ?? 0} agendamento(s)</p>
                  </div>
                  {!court.active && <Badge label="Inativa" variant="gray" />}
                </div>
                <RowAction tone="danger" onClick={() => setToDelete(court)} title="Excluir quadra">
                  <Trash2 size={14} /> Excluir
                </RowAction>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDeleteCourt}
        title="Excluir quadra"
        message={`Excluir a quadra "${toDelete?.name ?? ''}"? Agendamentos e histórico continuam preservados.`}
        confirmLabel="Excluir"
        loading={deleting}
      />
    </div>
  )
}
