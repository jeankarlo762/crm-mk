import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { PageHeader } from '../../components/layout/AppLayout'
import { Avatar } from '../../components/ui/Avatar'
import { SearchInput } from '../../components/ui/SearchInput'
import { Table } from '../../components/ui/Table'
import { useCustomerOverview } from '../../store/customerOverview.store'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { formatCurrency, formatDateTime, formatPhone } from '../../utils/format'
import { getBoard, type OnboardingCard } from '../../api/onboarding.api'

/**
 * ArenaHub > Clientes: só quem já passou pelo onboarding e está ativo na base (etapa "Ativo") E tem o produto MK Arena.
 * Clientes de outros produtos (MK Core, MK Growth...) ou sem produto identificado ficam fora da lista e do MRR daqui;
 * o produto é definido na visão geral do cliente. Quem ainda está em implantação fica no Pipeline.
 */
export default function SuporteBasePage() {
  const [cards, setCards] = useState<OnboardingCard[]>([])
  const [otherProducts, setOtherProducts] = useState<OnboardingCard[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const openOverview = useCustomerOverview((s) => s.open)
  // Recarrega quando algo é alterado pela visão geral do cliente (ex.: briefing editado).
  const version = useCustomerOverview((s) => s.version)

  const load = useCallback(async () => {
    try {
      const active = (await getBoard()).filter((c) => c.stage === 'ATIVO')
      setCards(active.filter((c) => c.productLine === 'MK_ARENA'))
      setOtherProducts(active.filter((c) => c.productLine !== 'MK_ARENA'))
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
        title="Clientes entregues"
        subtitle={
          <>
            <strong className="font-semibold text-fg">{cards.length}</strong> cliente(s) na base
            {' · '}<strong className="font-semibold text-fg">{formatCurrency(mrr)}</strong> de receita recorrente mensal
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar nome, contato, e-mail, telefone, responsável"
          wrapperClassName="flex-[1_1_280px] max-w-md"
        />
        {!loading && cards.length > 0 && (
          <span className="text-[13px] text-fg-muted ml-auto">Mostrando {visible.length} de {cards.length}</span>
        )}
      </div>

      {!loading && otherProducts.length > 0 && (
        <p className="text-[13px] text-fg-muted mb-3">
          {otherProducts.length} cliente(s) ativo(s) de outros produtos ou sem produto identificado não entram nesta lista nem no MRR:{' '}
          {otherProducts.map((c, i) => (
            <span key={c.id}>
              {i > 0 && ', '}
              <button type="button" onClick={() => openOverview(c.id)} className="font-semibold text-primary-soft-fg hover:underline">
                {c.name}{c.productLine ? '' : ' (sem produto)'}
              </button>
            </span>
          ))}
          . Para mudar, abra o cliente e ajuste o produto.
        </p>
      )}

      <Table
        loading={loading}
        data={visible}
        keyExtractor={(c: OnboardingCard) => c.id}
        onRowClick={(c: OnboardingCard) => openOverview(c.id)}
        emptyMessage={cards.length ? 'Nenhum cliente encontrado para essa busca.' : 'Ainda não há clientes na base. Eles aparecem aqui quando concluem a implantação (etapa Ativo do Pipeline).'}
        columns={[
          {
            key: 'name',
            header: 'Cliente',
            cell: (c: OnboardingCard) => (
              <div className="min-w-[180px] flex flex-col gap-0.5">
                <p className="font-semibold text-fg">{c.name}</p>
                {c.contactName && <p className="text-xs text-fg-muted">{c.contactName}</p>}
              </div>
            ),
          },
          {
            key: 'arena',
            header: 'Arena',
            cell: (c: OnboardingCard) => (
              <span className={cn(
                'inline-flex items-center gap-1.5 pl-2 pr-2.5 py-0.5 rounded-full text-xs italic font-semibold whitespace-nowrap',
                c.hasArena ? 'bg-tone-green-bg text-tone-green-fg' : 'bg-tone-gray-bg text-tone-gray-fg',
              )}>
                <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
                {c.hasArena ? 'Arena criada' : 'Sem arena'}
              </span>
            ),
          },
          {
            key: 'owner',
            header: 'Responsável',
            cell: (c: OnboardingCard) => (c.owner ? (
              <span className="inline-flex items-center gap-2 whitespace-nowrap"><Avatar name={c.owner.name} size="xs" />{c.owner.name}</span>
            ) : <span className="text-fg-muted">—</span>),
          },
          { key: 'email', header: 'E-mail', cell: (c: OnboardingCard) => <span className="text-fg-muted">{c.email ?? '—'}</span> },
          { key: 'phone', header: 'Telefone', cell: (c: OnboardingCard) => <span className="whitespace-nowrap text-fg-muted">{c.phone ? formatPhone(c.phone) : '—'}</span> },
          { key: 'mrr', header: 'Mensalidade', className: 'text-right', cell: (c: OnboardingCard) => <span className="whitespace-nowrap font-bold">{formatCurrency(c.mrrValue)}</span> },
          { key: 'delivered', header: 'Entregue em', cell: (c: OnboardingCard) => <span className="whitespace-nowrap text-fg-muted">{c.deliveredAt ? formatDateTime(c.deliveredAt) : '—'}</span> },
        ]}
      />
    </>
  )
}
