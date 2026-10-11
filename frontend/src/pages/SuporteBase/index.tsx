import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Search } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Badge } from '../../components/ui/Badge'
import { Table } from '../../components/ui/Table'
import { useCustomerOverview } from '../../store/customerOverview.store'
import { errMsg } from '../../utils/apiError'
import { formatCurrency, formatDateTime, formatPhone } from '../../utils/format'
import { getBoard, type OnboardingCard } from '../../api/onboarding.api'

/** Suporte > Clientes: só quem já passou pelo onboarding e está ativo na base (etapa "Ativo"). Quem ainda está em implantação fica no Pipeline. */
export default function SuporteBasePage() {
  const [cards, setCards] = useState<OnboardingCard[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const openOverview = useCustomerOverview((s) => s.open)
  // Recarrega quando algo é alterado pela visão geral do cliente (ex.: briefing editado).
  const version = useCustomerOverview((s) => s.version)

  const load = useCallback(async () => {
    try {
      setCards((await getBoard()).filter((c) => c.stage === 'ATIVO'))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar os clientes')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load, version])

  const q = search.trim().toLowerCase()
  const visible = useMemo(
    () => (q ? cards.filter((c) => [c.name, c.contactName, c.email, c.phone, c.owner?.name].some((v) => v?.toLowerCase().includes(q))) : cards),
    [cards, q],
  )
  const mrr = cards.reduce((sum, c) => sum + c.mrrValue, 0)

  return (
    <>
      <PageHeader
        title="Suporte > Clientes"
        subtitle={`${cards.length} cliente(s) na base · ${formatCurrency(mrr)} de receita recorrente mensal`}
      />

      <div className="relative max-w-sm mb-5">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar nome, contato, e-mail, telefone, responsável"
          className="w-full rounded-lg border border-border bg-surface pl-9 pr-3 py-2 text-sm text-fg placeholder:text-fg-muted focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-400"
        />
      </div>

      <Table
        loading={loading}
        data={visible}
        keyExtractor={(c) => c.id}
        onRowClick={(c) => openOverview(c.id)}
        emptyMessage={cards.length ? 'Nenhum cliente encontrado para essa busca.' : 'Ainda não há clientes na base. Eles aparecem aqui quando concluem a implantação (etapa Ativo do Pipeline).'}
        columns={[
          {
            key: 'name',
            header: 'Cliente',
            cell: (c) => (
              <div className="min-w-[180px]">
                <p className="font-medium text-fg">{c.name}</p>
                {c.contactName && <p className="text-xs text-fg-muted">{c.contactName}</p>}
              </div>
            ),
          },
          { key: 'phone', header: 'Telefone', cell: (c) => (c.phone ? formatPhone(c.phone) : '—') },
          { key: 'email', header: 'E-mail', cell: (c) => c.email ?? '—' },
          { key: 'mrr', header: 'Mensalidade', cell: (c) => <span className="whitespace-nowrap">{formatCurrency(c.mrrValue)}</span> },
          { key: 'owner', header: 'Responsável', cell: (c) => c.owner?.name ?? '—' },
          { key: 'arena', header: 'Arena', cell: (c) => <Badge label={c.hasArena ? 'Provisionada' : 'Sem arena'} variant={c.hasArena ? 'green' : 'gray'} /> },
          { key: 'delivered', header: 'Entregue em', cell: (c) => <span className="whitespace-nowrap text-fg-muted">{c.deliveredAt ? formatDateTime(c.deliveredAt) : '—'}</span> },
        ]}
      />
    </>
  )
}
