import type { ReactNode } from 'react'
import type { BriefingField } from '../../api/onboarding.api'
import type {
  BriefingBarProductItem, BriefingBusinessHourItem, BriefingBusinessInfo, BriefingCouponItem, BriefingCourtItem,
  BriefingPaymentFeeItem, BriefingTimePeriodItem, BriefingUserItem,
} from '../../pages/BriefingPublic/types'
import { ROLE_LABELS, WEEKDAY_LABELS } from '../../pages/BriefingPublic/types'
import { formatCurrency, formatDateOnly } from '../../utils/format'

// Leitura das respostas de um briefing dentro do CRM (tema do CRM, claro/escuro). A edição usa o mesmo formulário
// do link público (BriefingAnswersEditor).

const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const METHOD_LABELS: Record<string, string> = {
  CASH: 'Dinheiro', CREDIT_CARD: 'Cartão de crédito', DEBIT_CARD: 'Cartão de débito', PIX: 'PIX', TRANSFER: 'Transferência',
}
const INFO_LABELS: [keyof BriefingBusinessInfo, string][] = [
  ['arenaName', 'Nome da arena'], ['ownerName', 'Dono'], ['legalName', 'Razão social'], ['document', 'CNPJ'],
  ['contactName', 'Contato'], ['email', 'E-mail'], ['phone', 'Telefone 1'], ['phone2', 'Telefone 2'], ['address', 'Endereço'],
]

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
const num = (v: unknown): number | null => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v))
const money = (v: unknown) => (num(v) === null ? '—' : formatCurrency(num(v) as number))
const dash = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v))

function isEmpty(v: unknown): boolean {
  if (v === undefined || v === null || v === '') return true
  if (Array.isArray(v)) return v.length === 0
  if (typeof v === 'object') return Object.values(v as object).every((x) => x === undefined || x === null || x === '')
  return false
}

function MiniTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-[10px] border border-border">
      <table className="min-w-full text-sm">
        <thead className="bg-background">
          <tr>{head.map((h) => <th key={h} className="px-3 py-2.5 text-left text-[11px] uppercase tracking-wider italic font-semibold text-fg-muted whitespace-nowrap border-b border-border">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r, i) => (
            <tr key={i} className="hover:bg-surface-hover transition-colors">{r.map((c, j) => <td key={j} className="px-3 py-2 text-fg whitespace-nowrap">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Chips({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((t) => <span key={t} className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-fg">{t}</span>)}
    </div>
  )
}

function weekdays(list: number[] | undefined): string {
  if (!list || list.length === 0 || list.length === 7) return 'Todos os dias'
  return [...list].sort().map((d) => WEEKDAY_LABELS[d] ?? d).join(', ')
}

function AnswerValue({ field, value }: { field: BriefingField; value: unknown }) {
  switch (field.fieldType) {
    case 'BOOLEAN':
      return <p className="text-sm text-fg">{value ? 'Sim' : 'Não'}</p>
    case 'DATE':
      return <p className="text-sm text-fg">{typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? formatDateOnly(value) : dash(value)}</p>
    case 'MULTISELECT':
    case 'BAR_CATEGORIES':
      return <Chips items={arr<string>(value)} />
    case 'PUBLIC_SLUG':
      return <p className="text-sm text-fg font-mono">.../agendamento/{String(value)}</p>
    case 'BUSINESS_INFO': {
      const o = (value ?? {}) as Partial<BriefingBusinessInfo>
      return (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
          {INFO_LABELS.filter(([k]) => o[k]).map(([k, label]) => (
            <div key={k} className="min-w-0">
              <dt className="text-xs text-fg-muted">{label}</dt>
              <dd className="text-fg mt-0.5 break-words">{o[k]}</dd>
            </div>
          ))}
        </dl>
      )
    }
    case 'COURTS_LIST':
      return (
        <MiniTable
          head={['Quadra', 'Esporte', 'Valor por horário', 'Duração', 'Capacidade']}
          rows={arr<BriefingCourtItem>(value).map((c) => [c.name, c.type, money(c.pricePerSlot), `${dash(c.slotMinutes)} min`, dash(c.capacity)])}
        />
      )
    case 'BUSINESS_HOURS':
      return (
        <MiniTable
          head={['Dia', 'Horário', 'Intervalo entre reservas']}
          rows={[...arr<BriefingBusinessHourItem>(value)].sort((a, b) => a.dayOfWeek - b.dayOfWeek).map((h) => [
            DAY_NAMES[h.dayOfWeek] ?? h.dayOfWeek,
            h.active ? `${h.openTime} às ${h.closeTime}` : <span className="text-fg-muted">Fechado</span>,
            h.active ? `${h.bufferMinutes ?? 0} min` : '—',
          ])}
        />
      )
    case 'PAYMENT_FEES':
      return (
        <MiniTable
          head={['Forma de pagamento', 'Taxa']}
          rows={arr<BriefingPaymentFeeItem>(value).map((f) => [METHOD_LABELS[f.method] ?? f.method, `${num(f.feePercent) ?? 0}%`])}
        />
      )
    case 'BAR_PRODUCTS':
      return (
        <MiniTable
          head={['Produto', 'Categoria', 'Preço', 'Custo']}
          rows={arr<BriefingBarProductItem>(value).map((p) => [p.name, dash(p.category), money(p.price), money(p.costPrice)])}
        />
      )
    case 'TIME_PERIODS':
      return (
        <MiniTable
          head={['Faixa', 'Dias', 'Horário', 'Tipo', 'Valor', 'Promoção']}
          rows={arr<BriefingTimePeriodItem>(value).map((p) => [
            dash(p.label), weekdays(p.weekdays), `${p.startTime} às ${p.endTime}`, p.premium ? 'Horário nobre' : 'Normal',
            money(p.price), num(p.promoPrice) === null ? '—' : `${money(p.promoPrice)}${p.promoLabel ? ` (${p.promoLabel})` : ''}`,
          ])}
        />
      )
    case 'COUPONS':
      return (
        <MiniTable
          head={['Código', 'Desconto', 'Descrição', 'Mínimo', 'Desconto máx.', 'Validade', 'Usos']}
          rows={arr<BriefingCouponItem>(value).map((c) => [
            <span className="font-mono">{c.code}</span>, `${c.discountPercent}%`, dash(c.description), money(c.minAmount), money(c.maxDiscount),
            c.expiresAt ? formatDateOnly(c.expiresAt) : 'Sem validade', c.maxUses ? String(c.maxUses) : 'Ilimitado',
          ])}
        />
      )
    case 'USERS':
      return (
        <MiniTable
          head={['Nome', 'E-mail', 'Cargo']}
          rows={arr<BriefingUserItem>(value).map((u) => [u.name, u.email, ROLE_LABELS[u.role] ?? u.role])}
        />
      )
    default:
      return <p className="text-sm text-fg whitespace-pre-wrap break-words">{dash(value)}</p>
  }
}

export function BriefingAnswersView({ fields, answers }: { fields: BriefingField[]; answers: Record<string, unknown> | null }) {
  if (fields.length === 0) return <p className="text-sm text-fg-muted">Este briefing não tem perguntas.</p>
  return (
    <div className="flex flex-col divide-y divide-border">
      {fields.map((f) => {
        const v = answers?.[f.id]
        return (
          <section key={f.id} className="py-4 first:pt-0 last:pb-0">
            <h4 className="text-sm font-bold text-fg mb-2">{f.label}</h4>
            {isEmpty(v) ? <p className="text-sm text-fg-muted">Sem resposta</p> : <AnswerValue field={f} value={v} />}
          </section>
        )
      })}
    </div>
  )
}
