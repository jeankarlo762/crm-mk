import { useEffect, useState, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import { CalendarClock, Receipt, Wallet } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Spinner } from '../ui/Spinner'
import { errMsg } from '../../utils/apiError'
import { formatCurrency } from '../../utils/format'
import { fmtYmd, getCustomerBilling, type CustomerBilling } from '../../api/financial.api'

const ACCOUNT_LABEL: Record<CustomerBilling['paymentAccountStatus'], { label: string; variant: 'gray' | 'yellow' | 'green' | 'red' }> = {
  NONE: { label: 'Sem subconta Asaas', variant: 'gray' },
  PENDING: { label: 'Subconta Asaas pendente', variant: 'yellow' },
  ACTIVE: { label: 'Subconta Asaas ativa', variant: 'green' },
  ERROR: { label: 'Erro na subconta Asaas', variant: 'red' },
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="text-sm text-fg mt-0.5 break-words">{children ?? '—'}</dd>
    </div>
  )
}

function Title({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <h3 className="text-base font-bold text-fg inline-flex items-center gap-2 mb-3"><span className="text-fg-muted">{icon}</span>{children}</h3>
}

/** Financeiro do cliente: valores, dia de pagamento e próximos vencimentos previstos pelo contrato assinado. */
export function CustomerFinanceTab({ customerId }: { customerId: string }) {
  const [data, setData] = useState<CustomerBilling | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    getCustomerBilling(customerId)
      .then((d) => { if (alive) setData(d) })
      .catch((err) => { if (alive) { setFailed(true); toast.error(errMsg(err) ?? 'Não foi possível carregar o financeiro') } })
    return () => { alive = false }
  }, [customerId])

  if (failed) return <p className="text-sm text-fg-muted py-10 text-center">Não foi possível carregar o financeiro deste cliente.</p>
  if (!data) return <div className="flex justify-center py-16"><Spinner size="lg" className="text-primary-500" /></div>

  const k = data.contract
  const days = data.paymentDays
  const account = ACCOUNT_LABEL[data.paymentAccountStatus]

  return (
    <div className="flex flex-col gap-6 [&>section+section]:pt-6 [&>section+section]:border-t [&>section+section]:border-border">
      <section>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-[10px] border border-border px-4 py-3">
            <p className="text-xs text-fg-muted">Dia de pagamento</p>
            <p className="text-2xl font-bold text-fg mt-1">{days.length ? days.map((d) => `Dia ${d}`).join(' e ') : '—'}</p>
            <p className="text-xs text-fg-muted mt-0.5">{days.length ? 'todo mês' : k ? 'não definido no contrato' : 'sem contrato assinado'}</p>
          </div>
          <div className="rounded-[10px] border border-border px-4 py-3">
            <p className="text-xs text-fg-muted">Mensalidade</p>
            <p className="text-2xl font-bold text-fg mt-1">{formatCurrency(data.mrrValue)}</p>
            <p className="text-xs text-fg-muted mt-0.5">por mês</p>
          </div>
          <div className="rounded-[10px] border border-border px-4 py-3">
            <p className="text-xs text-fg-muted">Próximo vencimento</p>
            <p className="text-2xl font-bold text-fg mt-1">{data.nextDue ? formatCurrency(data.nextDue.amount) : '—'}</p>
            <p className="text-xs text-fg-muted mt-0.5">{data.nextDue ? `em ${fmtYmd(data.nextDue.date)}` : data.active ? 'nenhum previsto' : 'cliente cancelado'}</p>
          </div>
        </div>
        {!data.active && (
          <p className="mt-3 rounded-lg bg-tone-red-bg px-3.5 py-2.5 text-sm text-tone-red-fg">
            Cliente cancelado{data.churnedAt ? ` em ${new Date(data.churnedAt).toLocaleDateString('pt-BR')}` : ''}: a mensalidade não é mais prevista.
          </p>
        )}
      </section>

      <section>
        <Title icon={<Wallet size={15} />}>Condições do contrato</Title>
        {!k ? (
          <p className="text-sm text-fg-muted">Nenhum contrato assinado. O dia de pagamento e os vencimentos aparecem aqui quando o contrato for assinado.</p>
        ) : (
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
            <Info label="Contrato">{k.title}{data.signedContracts > 1 ? ` (+${data.signedContracts - 1} assinado${data.signedContracts > 2 ? 's' : ''})` : ''}</Info>
            <Info label="Mensalidade no contrato"><span className="font-bold">{formatCurrency(k.monthlyValue)}</span></Info>
            <Info label="Vencimento">{k.paymentDay ? `Todo dia ${k.paymentDay}` : 'Não definido'}</Info>
            <Info label="Implantação">
              {k.setupFee > 0 ? `${formatCurrency(k.setupFee)}${k.setupFeeInstallments > 1 ? ` em ${k.setupFeeInstallments}x` : ' à vista'}` : 'Sem implantação'}
            </Info>
            <Info label="Início da vigência">{fmtYmd(k.startDate)}</Info>
            <Info label="Vigência mínima">{k.durationMonths ? `${k.durationMonths} meses (até ${fmtYmd(k.minimumTermEnd)}, renova automaticamente)` : 'Não definida'}</Info>
            {data.setup.total > 0 && (
              <Info label="Implantação a vencer">
                {data.setup.remainingCount > 0
                  ? `${data.setup.remainingCount} de ${data.setup.installments} parcela${data.setup.installments > 1 ? 's' : ''} · ${formatCurrency(data.setup.remainingAmount)}`
                  : 'Todas as parcelas já venceram'}
              </Info>
            )}
            <Info label="Cobrança"><Badge label={account.label} variant={account.variant} /></Info>
          </dl>
        )}
      </section>

      <section>
        <Title icon={<CalendarClock size={15} />}>Próximos vencimentos</Title>
        {data.upcoming.length === 0 ? (
          <p className="text-sm text-fg-muted">Nenhum vencimento previsto.</p>
        ) : (
          <ul className="divide-y divide-border rounded-[10px] border border-border">
            {data.upcoming.map((g) => (
              <li key={g.date} className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 text-sm">
                <span className="inline-flex items-center gap-1.5 font-semibold text-fg tabular-nums"><Receipt size={13} className="text-fg-muted" />{fmtYmd(g.date)}</span>
                <span className="text-xs text-fg-muted">{g.items.map((i) => i.label).join(' + ')}</span>
                <span className="ml-auto font-bold text-fg tabular-nums">{formatCurrency(g.amount)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-fg-muted">Previsão calculada pelo contrato assinado. O CRM ainda não registra os pagamentos recebidos.</p>
      </section>
    </div>
  )
}
