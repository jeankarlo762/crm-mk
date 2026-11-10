import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, CalendarClock, Receipt, Repeat, Users, Wrench } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import * as api from '../../api/reports.api'
import { fmtYmd } from '../../api/financial.api'
import { useCustomerOverview } from '../../store/customerOverview.store'
import { formatCompactCurrency, formatCurrency } from '../../utils/format'
import { ChartBox, CsvButton, Kpi, KpiGrid, ReportState, ReportTable, Section, axisProps, downloadCsv, nf, tooltipStyle, useReport } from './shared'

const MK_RED = '#B80000'
const daysLabel = (days: number[]) => (days.length ? days.join(' e ') : '—')

/** Dia de pagamento e valor a receber dos clientes ativos, previstos pelos contratos assinados. */
export default function FinanceiroReport({ from, to }: { from?: string; to?: string }) {
  const { data, loading } = useReport(() => api.financialReport({ from, to }), [from, to])
  const openCustomer = useCustomerOverview((s) => s.open)

  function exportCsv() {
    if (!data) return
    downloadCsv('relatorio-financeiro.csv',
      ['Cliente', 'Vendedor', 'Dia de pagamento', 'Mensalidade', 'Próximo vencimento', 'Valor do próximo', 'Previsto no período', 'Parcelas de implantação a vencer', 'Implantação a vencer'],
      data.customers.map((c) => [c.name, c.owner, daysLabel(c.paymentDays), c.mrrValue, c.nextDue ? fmtYmd(c.nextDue.date) : '', c.nextDue?.amount ?? '', c.dueInPeriod, c.setupRemainingCount, c.setupRemainingAmount]))
  }

  const periodHint = data ? (data.period.explicit ? `${fmtYmd(data.period.from)} a ${fmtYmd(data.period.to)}` : `mês atual (${fmtYmd(data.period.from)} a ${fmtYmd(data.period.to)})`) : ''

  return (
    <>
      <div className="flex flex-wrap items-end gap-2.5 mb-5">
        <p className="text-xs text-fg-muted">Previsão pelos contratos assinados dos clientes ativos. O CRM ainda não registra os pagamentos recebidos.</p>
        <div className="ml-auto"><CsvButton onClick={exportCsv} disabled={!data} /></div>
      </div>
      <ReportState loading={loading} hasData={!!data}>
        {data && (
          <>
            <KpiGrid>
              <Kpi icon={Receipt} label="A receber no período" value={formatCurrency(data.kpis.dueTotal)} hint={`${nf.format(data.kpis.dueCount)} vencimento(s) · ${periodHint}`} tone="green" />
              <Kpi icon={Repeat} label="Mensalidades no período" value={formatCurrency(data.kpis.dueMonthly)} tone="primary" />
              <Kpi icon={Wrench} label="Implantação no período" value={formatCurrency(data.kpis.dueSetup)} tone="primary" />
              <Kpi icon={Users} label="MRR (clientes ativos)" value={formatCurrency(data.kpis.mrr)} hint={`${nf.format(data.kpis.activeCustomers)} cliente(s) com contrato assinado`} tone="sky" />
              <Kpi icon={AlertTriangle} label="Sem dia de pagamento" value={nf.format(data.kpis.withoutPaymentDay)} hint="contrato sem vencimento definido" tone={data.kpis.withoutPaymentDay ? 'red' : 'primary'} />
            </KpiGrid>

            <Section title="Mensalidade por dia de pagamento" hint="Quanto vence em cada dia do mês, somando as mensalidades dos contratos assinados.">
              {data.byDay.length === 0 ? <p className="text-sm text-fg-muted py-6 text-center">Nenhum contrato com dia de pagamento</p> : (
                <ChartBox height={220}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.byDay} margin={{ left: 0, right: 8 }}>
                      <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.15} />
                      <XAxis dataKey="day" tickFormatter={(d) => `Dia ${d}`} {...axisProps} />
                      <YAxis tickFormatter={(v) => formatCompactCurrency(Number(v))} width={72} {...axisProps} />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        cursor={{ fill: 'currentColor', fillOpacity: 0.08 }}
                        labelFormatter={(d) => `Dia ${d}`}
                        formatter={(v, _n, item) => [`${formatCurrency(Number(v))} · ${(item.payload as { customers: number }).customers} cliente(s)`, 'Mensalidades']}
                      />
                      <Bar dataKey="amount" fill={MK_RED} radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartBox>
              )}
            </Section>

            <Section title="Clientes" hint="Clique no cliente para abrir a ficha (aba Financeiro).">
              <ReportTable
                rows={data.customers}
                rowKey={(c) => c.id}
                empty="Nenhum cliente ativo com contrato assinado"
                onRowClick={(c) => openCustomer(c.id)}
                cols={[
                  { key: 'name', header: 'Cliente', cell: (c) => <span className="font-semibold">{c.name}</span>, total: 'Total' },
                  { key: 'owner', header: 'Vendedor', cell: (c) => c.owner ?? '—' },
                  { key: 'day', header: 'Dia de pagamento', cell: (c) => (c.paymentDays.length ? daysLabel(c.paymentDays) : <Badge label="Não definido" variant="yellow" />) },
                  { key: 'mrr', header: 'Mensalidade', align: 'right', cell: (c) => <span className="font-bold">{formatCurrency(c.mrrValue)}</span>, total: formatCurrency(data.kpis.mrr) },
                  { key: 'next', header: 'Próximo vencimento', cell: (c) => (c.nextDue ? `${fmtYmd(c.nextDue.date)} · ${formatCurrency(c.nextDue.amount)}` : '—') },
                  { key: 'period', header: 'No período', align: 'right', cell: (c) => formatCurrency(c.dueInPeriod), total: formatCurrency(data.kpis.dueTotal) },
                  { key: 'setup', header: 'Implantação a vencer', align: 'right', cell: (c) => (c.setupRemainingCount ? `${c.setupRemainingCount}x · ${formatCurrency(c.setupRemainingAmount)}` : '—') },
                ]}
              />
            </Section>

            <Section title="Vencimentos no período" hint={periodHint}>
              <ReportTable
                rows={data.dues}
                rowKey={(d) => `${d.date}-${d.customerId}-${d.label}`}
                empty="Nenhum vencimento no período"
                onRowClick={(d) => openCustomer(d.customerId)}
                cols={[
                  { key: 'date', header: 'Vencimento', cell: (d) => <span className="inline-flex items-center gap-1.5 tabular-nums"><CalendarClock size={13} className="text-fg-muted" />{fmtYmd(d.date)}</span>, total: 'Total' },
                  { key: 'customer', header: 'Cliente', cell: (d) => <span className="font-semibold">{d.customer}</span> },
                  { key: 'label', header: 'Cobrança', cell: (d) => <Badge label={d.label} variant={d.kind === 'MENSALIDADE' ? 'sky' : 'purple'} /> },
                  { key: 'amount', header: 'Valor', align: 'right', cell: (d) => <span className="font-bold">{formatCurrency(d.amount)}</span>, total: formatCurrency(data.kpis.dueTotal) },
                ]}
              />
            </Section>
          </>
        )}
      </ReportState>
    </>
  )
}
