import { useRef, useState } from 'react'
import { Plus, Trash2, CheckCircle } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button, Input, Select, Textarea } from './ui'
import type { BriefingField } from '../../api/onboarding.api'
import {
  WEEKDAY_LABELS as WEEKDAY_SHORT, ROLE_LABELS, EMAIL_REGEX, COUPON_CODE_REGEX, PUBLIC_SLUG_REGEX, formatPhone, formatCNPJ,
  BriefingAnswers, BriefingCourtItem, BriefingBusinessHourItem, BriefingPaymentFeeItem, BriefingBarProductItem,
  BriefingUserItem, BriefingTimePeriodItem, BriefingCouponItem, BriefingBusinessInfo, BriefingPaymentMethod,
} from './types'

function cn(...c: (string | false | undefined | null)[]): string { return c.filter(Boolean).join(' ') }

export interface BriefingFormTemplate { name: string; fields: BriefingField[] }

const DAY_NAMES = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']
// Dinheiro não entra na configuração de taxas (sem taxa de processamento) —
// continua disponível como forma de pagamento nas telas de reserva/bar/etc.
const PAYMENT_METHODS: BriefingPaymentMethod[] = ['CREDIT_CARD', 'DEBIT_CARD', 'PIX', 'TRANSFER']
const METHOD_LABELS: Record<BriefingPaymentMethod, string> = {
  CASH: 'Dinheiro', CREDIT_CARD: 'Cartão de Crédito', DEBIT_CARD: 'Cartão de Débito', PIX: 'PIX', TRANSFER: 'Transferência',
}

function parseOptions(field: BriefingField): string[] {
  return Array.isArray(field.options) ? field.options.map(String) : []
}

function defaultBusinessHours(): BriefingBusinessHourItem[] {
  return Array.from({ length: 7 }, (_, d) => ({ dayOfWeek: d, openTime: '08:00', closeTime: '22:00', active: true, bufferMinutes: 0 }))
}

function defaultPaymentFees(): BriefingPaymentFeeItem[] {
  return PAYMENT_METHODS.map((method) => ({ method, feePercent: 0 }))
}

function buildInitialValues(template: BriefingFormTemplate): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  for (const field of template.fields) {
    switch (field.fieldType) {
      case 'MULTISELECT': values[field.id] = []; break
      case 'BOOLEAN': values[field.id] = undefined; break
      case 'COURTS_LIST': values[field.id] = [{ name: '', type: '', pricePerSlot: 0, slotMinutes: 60 }] as BriefingCourtItem[]; break
      case 'BAR_PRODUCTS': values[field.id] = [] as BriefingBarProductItem[]; break
      case 'BUSINESS_HOURS': values[field.id] = defaultBusinessHours(); break
      case 'PAYMENT_FEES': values[field.id] = defaultPaymentFees(); break
      case 'USERS': values[field.id] = [] as BriefingUserItem[]; break
      case 'TIME_PERIODS': values[field.id] = [] as BriefingTimePeriodItem[]; break
      case 'COUPONS': values[field.id] = [] as BriefingCouponItem[]; break
      case 'BAR_CATEGORIES': values[field.id] = [] as string[]; break
      case 'BUSINESS_INFO':
        values[field.id] = {
          arenaName: '', ownerName: '', legalName: '', contactName: '', email: '', phone: '', phone2: '', document: '', address: '',
        } as BriefingBusinessInfo
        break
      default: values[field.id] = ''
    }
  }
  return values
}

function validCourtRow(c: BriefingCourtItem): boolean {
  return !!c.name?.trim() && !!c.type?.trim() && Number(c.pricePerSlot) >= 0 && Number(c.slotMinutes) > 0
}

function validProductRow(p: BriefingBarProductItem): boolean {
  return !!p.name?.trim() && Number(p.price) > 0
}

function validUserRow(u: BriefingUserItem): boolean {
  return !!u.name?.trim() && EMAIL_REGEX.test(u.email?.trim() ?? '') && (u.role === 'ADMIN' || u.role === 'OPERATOR')
}

function validTimePeriodRow(p: BriefingTimePeriodItem): boolean {
  return !!p.startTime && !!p.endTime && p.startTime < p.endTime
}

function validCouponRow(c: BriefingCouponItem): boolean {
  return COUPON_CODE_REGEX.test(c.code?.trim() ?? '') && Number(c.discountPercent) > 0 && Number(c.discountPercent) <= 100
}

// Checagem client-side leve — o dígito verificador do CNPJ e o formato do
// telefone são validados de fato no backend (isValidCNPJ/isValidBrazilianPhone).
function validBusinessInfo(b: BriefingBusinessInfo | undefined): boolean {
  return !!b
    && !!b.arenaName?.trim()
    && !!b.ownerName?.trim()
    && !!b.legalName?.trim()
    && !!b.contactName?.trim()
    && EMAIL_REGEX.test(b.email?.trim() ?? '')
    && !!b.phone?.trim()
    && (b.document ?? '').replace(/\D/g, '').length === 14
}

function isRequiredFilled(field: BriefingField, value: unknown): boolean {
  switch (field.fieldType) {
    case 'TEXT':
    case 'TEXTAREA':
      return typeof value === 'string' && value.trim().length > 0
    case 'NUMBER':
      return typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))
    case 'SELECT':
      return typeof value === 'string' && value !== ''
    case 'MULTISELECT':
      return Array.isArray(value) && value.length > 0
    case 'BOOLEAN':
      return value === true || value === false
    case 'DATE':
      return typeof value === 'string' && value !== ''
    case 'COURTS_LIST':
      return Array.isArray(value) && (value as BriefingCourtItem[]).some(validCourtRow)
    case 'BAR_PRODUCTS':
      return Array.isArray(value) && (value as BriefingBarProductItem[]).some(validProductRow)
    case 'BUSINESS_HOURS':
    case 'PAYMENT_FEES':
      return true // grade fixa — sempre considerada preenchida
    case 'USERS':
      return Array.isArray(value) && (value as BriefingUserItem[]).some(validUserRow)
    case 'TIME_PERIODS':
      return Array.isArray(value) && (value as BriefingTimePeriodItem[]).some(validTimePeriodRow)
    case 'COUPONS':
      return Array.isArray(value) && (value as BriefingCouponItem[]).some(validCouponRow)
    case 'BAR_CATEGORIES':
      return Array.isArray(value) && (value as string[]).some((c) => c.trim().length > 0)
    case 'BUSINESS_INFO':
      return validBusinessInfo(value as BriefingBusinessInfo | undefined)
    case 'PUBLIC_SLUG':
      return typeof value === 'string' && PUBLIC_SLUG_REGEX.test(value.trim().toLowerCase()) && value.trim().length >= 3
    default:
      return true
  }
}

// Monta o payload final { [fieldId]: valor } no mesmo shape esperado pelo
// backend (submitBriefingSchema + validateFieldValue em briefing.service.ts).
// Campos vazios/opcionais não entram no objeto.
function buildAnswers(template: BriefingFormTemplate, values: Record<string, unknown>): BriefingAnswers {
  const answers: BriefingAnswers = {}
  for (const field of template.fields) {
    const raw = values[field.id]
    switch (field.fieldType) {
      case 'TEXT':
      case 'TEXTAREA': {
        const v = typeof raw === 'string' ? raw.trim() : ''
        if (v) answers[field.id] = v
        break
      }
      case 'NUMBER': {
        if (typeof raw === 'string' && raw.trim() !== '') {
          const n = Number(raw)
          if (!Number.isNaN(n)) answers[field.id] = n
        }
        break
      }
      case 'SELECT': {
        if (typeof raw === 'string' && raw) answers[field.id] = raw
        break
      }
      case 'MULTISELECT': {
        if (Array.isArray(raw) && raw.length > 0) answers[field.id] = raw as string[]
        break
      }
      case 'BOOLEAN': {
        if (raw === true || raw === false) answers[field.id] = raw
        break
      }
      case 'DATE': {
        if (typeof raw === 'string' && raw) answers[field.id] = raw
        break
      }
      case 'COURTS_LIST': {
        const rows = ((raw as BriefingCourtItem[]) ?? []).filter(validCourtRow).map((c) => ({
          name: c.name.trim(),
          type: c.type.trim(),
          pricePerSlot: Number(c.pricePerSlot) || 0,
          slotMinutes: Number(c.slotMinutes) || 60,
          ...(c.capacity !== undefined && c.capacity !== null && String(c.capacity) !== '' ? { capacity: Number(c.capacity) } : {}),
        }))
        if (rows.length > 0) answers[field.id] = rows
        break
      }
      case 'BAR_PRODUCTS': {
        const rows = ((raw as BriefingBarProductItem[]) ?? []).filter(validProductRow).map((p) => ({
          name: p.name.trim(),
          price: Number(p.price) || 0,
          costPrice: Number(p.costPrice) || 0,
          ...(p.category && p.category.trim() ? { category: p.category.trim() } : {}),
        }))
        if (rows.length > 0) answers[field.id] = rows
        break
      }
      case 'BUSINESS_HOURS': {
        answers[field.id] = (raw as BriefingBusinessHourItem[]) ?? defaultBusinessHours()
        break
      }
      case 'PAYMENT_FEES': {
        const rows = ((raw as BriefingPaymentFeeItem[]) ?? defaultPaymentFees()).map((f) => ({
          method: f.method,
          feePercent: Number(f.feePercent) || 0,
        }))
        answers[field.id] = rows
        break
      }
      case 'USERS': {
        const rows = ((raw as BriefingUserItem[]) ?? []).filter(validUserRow).map((u) => ({
          name: u.name.trim(),
          email: u.email.trim().toLowerCase(),
          role: u.role,
        }))
        if (rows.length > 0) answers[field.id] = rows
        break
      }
      case 'TIME_PERIODS': {
        const rows = ((raw as BriefingTimePeriodItem[]) ?? []).filter(validTimePeriodRow).map((p) => ({
          startTime: p.startTime,
          endTime: p.endTime,
          ...(p.label?.trim() ? { label: p.label.trim() } : {}),
          ...(p.weekdays && p.weekdays.length > 0 ? { weekdays: p.weekdays } : {}),
          premium: !!p.premium,
          ...(p.price != null && String(p.price) !== '' ? { price: Number(p.price) } : {}),
          ...(p.promoPrice != null && String(p.promoPrice) !== '' ? { promoPrice: Number(p.promoPrice) } : {}),
          ...(p.promoLabel?.trim() ? { promoLabel: p.promoLabel.trim() } : {}),
        }))
        if (rows.length > 0) answers[field.id] = rows
        break
      }
      case 'COUPONS': {
        const rows = ((raw as BriefingCouponItem[]) ?? []).filter(validCouponRow).map((c) => ({
          code: c.code.trim().toUpperCase(),
          discountPercent: Number(c.discountPercent) || 0,
          ...(c.description?.trim() ? { description: c.description.trim() } : {}),
          ...(c.minAmount != null && String(c.minAmount) !== '' ? { minAmount: Number(c.minAmount) } : {}),
          ...(c.maxDiscount != null && String(c.maxDiscount) !== '' ? { maxDiscount: Number(c.maxDiscount) } : {}),
          ...(c.expiresAt ? { expiresAt: c.expiresAt } : {}),
          ...(c.maxUses != null && String(c.maxUses) !== '' ? { maxUses: Number(c.maxUses) } : {}),
        }))
        if (rows.length > 0) answers[field.id] = rows
        break
      }
      case 'BAR_CATEGORIES': {
        const rows = ((raw as string[]) ?? []).map((c) => c.trim()).filter(Boolean)
        if (rows.length > 0) answers[field.id] = rows
        break
      }
      case 'BUSINESS_INFO': {
        const info = raw as BriefingBusinessInfo | undefined
        if (validBusinessInfo(info)) {
          answers[field.id] = {
            arenaName: info!.arenaName.trim(),
            ownerName: info!.ownerName.trim(),
            legalName: info!.legalName.trim(),
            contactName: info!.contactName.trim(),
            email: info!.email.trim().toLowerCase(),
            phone: info!.phone.trim(),
            document: info!.document.trim(),
            ...(info!.phone2?.trim() ? { phone2: info!.phone2.trim() } : {}),
            ...(info!.address?.trim() ? { address: info!.address.trim() } : {}),
          }
        }
        break
      }
      case 'PUBLIC_SLUG': {
        const v = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
        if (v) answers[field.id] = v
        break
      }
    }
  }
  return answers
}

// Usuários é sempre obrigatório (ao menos 1), como no ArenaHub.
function isEffectivelyRequired(field: BriefingField): boolean {
  return field.required || field.fieldType === 'USERS'
}

function MultiSelectField({ options, value, onChange }: { options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  function toggle(opt: string) {
    onChange(value.includes(opt) ? value.filter((v) => v !== opt) : [...value, opt])
  }
  if (options.length === 0) {
    return <p className="text-xs text-gray-400">Nenhuma opção configurada para este campo.</p>
  }
  return (
    <div className="flex flex-col gap-2">
      {options.map((opt) => (
        <label key={opt} className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={value.includes(opt)}
            onChange={() => toggle(opt)}
            className="w-4 h-4 rounded border-gray-300 accent-orange-500 shrink-0"
          />
          <span className="text-sm text-gray-700">{opt}</span>
        </label>
      ))}
    </div>
  )
}

function BooleanField({ value, onChange }: { value: boolean | undefined; onChange: (v: boolean) => void }) {
  return (
    <div className="flex gap-2">
      <button
        type="button"
        onClick={() => onChange(true)}
        className={cn(
          'flex-1 py-2 rounded-lg border text-sm font-medium transition-colors',
          value === true ? 'bg-orange-500 border-orange-500 text-white' : 'bg-white border-gray-300 text-gray-600 hover:border-orange-300',
        )}
      >
        Sim
      </button>
      <button
        type="button"
        onClick={() => onChange(false)}
        className={cn(
          'flex-1 py-2 rounded-lg border text-sm font-medium transition-colors',
          value === false ? 'bg-orange-500 border-orange-500 text-white' : 'bg-white border-gray-300 text-gray-600 hover:border-orange-300',
        )}
      >
        Não
      </button>
    </div>
  )
}

function CourtsListField({ value, onChange }: { value: BriefingCourtItem[]; onChange: (v: BriefingCourtItem[]) => void }) {
  function update(idx: number, patch: Partial<BriefingCourtItem>) {
    onChange(value.map((c, i) => (i === idx ? { ...c, ...patch } : c)))
  }
  function add() {
    onChange([...value, { name: '', type: '', pricePerSlot: 0, slotMinutes: 60 }])
  }
  function remove(idx: number) {
    onChange(value.filter((_, i) => i !== idx))
  }
  return (
    <div className="flex flex-col gap-2">
      {value.map((c, idx) => (
        <div key={idx} className="flex flex-col gap-2 p-3 rounded-xl bg-gray-50 border border-gray-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-400">Quadra {idx + 1}</span>
            {value.length > 1 && (
              <button type="button" onClick={() => remove(idx)} className="text-gray-400 hover:text-red-600" title="Remover quadra">
                <Trash2 size={15} />
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input label="Nome" value={c.name} onChange={(e) => update(idx, { name: e.target.value })} placeholder="Quadra 1" />
            <Input label="Tipo" value={c.type} onChange={(e) => update(idx, { type: e.target.value })} placeholder="Society, Beach Tennis..." />
            <Input label="Preço por horário (R$)" type="number" min={0} step="0.01" value={c.pricePerSlot} onChange={(e) => update(idx, { pricePerSlot: Number(e.target.value) })} />
            <Input label="Duração do horário (min)" type="number" min={1} value={c.slotMinutes} onChange={(e) => update(idx, { slotMinutes: Number(e.target.value) })} />
            <div className="col-span-2">
              <Input
                label="Capacidade (opcional)"
                type="number"
                min={1}
                value={c.capacity ?? ''}
                onChange={(e) => update(idx, { capacity: e.target.value === '' ? undefined : Number(e.target.value) })}
              />
            </div>
          </div>
        </div>
      ))}
      <Button type="button" variant="secondary" size="sm" onClick={add} className="self-start"><Plus size={14} /> Adicionar quadra</Button>
    </div>
  )
}

function BusinessHoursField({ value, onChange }: { value: BriefingBusinessHourItem[]; onChange: (v: BriefingBusinessHourItem[]) => void }) {
  function update(day: number, patch: Partial<BriefingBusinessHourItem>) {
    onChange(value.map((h) => (h.dayOfWeek === day ? { ...h, ...patch } : h)))
  }
  return (
    <div className="flex flex-col gap-2">
      {value.map((h) => (
        <div key={h.dayOfWeek} className="flex items-center gap-3 p-2.5 rounded-xl border border-gray-200 flex-wrap">
          <label className="flex items-center gap-2 w-36 shrink-0 cursor-pointer">
            <input type="checkbox" checked={h.active} onChange={(e) => update(h.dayOfWeek, { active: e.target.checked })} className="w-4 h-4 rounded accent-orange-500" />
            <span className="text-sm text-gray-700">{DAY_NAMES[h.dayOfWeek]}</span>
          </label>
          {h.active ? (
            <div className="flex items-center gap-2 flex-wrap">
              <input type="time" value={h.openTime} onChange={(e) => update(h.dayOfWeek, { openTime: e.target.value })} className="rounded-lg border border-gray-300 bg-white px-2 py-1 text-sm" />
              <span className="text-gray-400 text-sm">até</span>
              <input type="time" value={h.closeTime} onChange={(e) => update(h.dayOfWeek, { closeTime: e.target.value })} className="rounded-lg border border-gray-300 bg-white px-2 py-1 text-sm" />
              <input
                type="number"
                min={0}
                max={120}
                step={5}
                value={h.bufferMinutes}
                onChange={(e) => update(h.dayOfWeek, { bufferMinutes: Math.max(0, Number(e.target.value) || 0) })}
                title="Intervalo entre reservas (min)"
                className="w-16 rounded-lg border border-gray-300 bg-white px-2 py-1 text-sm"
              />
              <span className="text-xs text-gray-400 whitespace-nowrap">min intervalo</span>
            </div>
          ) : (
            <span className="text-xs text-gray-400">Fechado</span>
          )}
        </div>
      ))}
    </div>
  )
}

function PaymentFeesField({ value, onChange }: { value: BriefingPaymentFeeItem[]; onChange: (v: BriefingPaymentFeeItem[]) => void }) {
  function update(method: string, feePercent: number) {
    onChange(value.map((f) => (f.method === method ? { ...f, feePercent } : f)))
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {value.map((f) => (
        <div key={f.method} className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-gray-200">
          <span className="text-sm text-gray-700">{METHOD_LABELS[f.method]}</span>
          <div className="relative w-24">
            <input
              type="number" min={0} max={100} step={0.1}
              value={f.feePercent}
              onChange={(e) => update(f.method, Number(e.target.value))}
              className="w-full pr-6 py-1.5 pl-2 text-sm rounded-lg border border-gray-300 bg-white text-right"
            />
            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">%</span>
          </div>
        </div>
      ))}
    </div>
  )
}

function BarProductsField({ value, onChange }: { value: BriefingBarProductItem[]; onChange: (v: BriefingBarProductItem[]) => void }) {
  function update(idx: number, patch: Partial<BriefingBarProductItem>) {
    onChange(value.map((p, i) => (i === idx ? { ...p, ...patch } : p)))
  }
  function add() {
    onChange([...value, { name: '', price: 0, costPrice: 0 }])
  }
  function remove(idx: number) {
    onChange(value.filter((_, i) => i !== idx))
  }
  return (
    <div className="flex flex-col gap-2">
      {value.map((p, idx) => (
        <div key={idx} className="flex flex-col gap-2 p-3 rounded-xl bg-gray-50 border border-gray-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-400">Produto {idx + 1}</span>
            <button type="button" onClick={() => remove(idx)} className="text-gray-400 hover:text-red-600" title="Remover produto">
              <Trash2 size={15} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input label="Nome" value={p.name} onChange={(e) => update(idx, { name: e.target.value })} placeholder="Água mineral" />
            <Input label="Categoria (opcional)" value={p.category ?? ''} onChange={(e) => update(idx, { category: e.target.value || undefined })} placeholder="Bebidas" />
            <Input label="Preço de venda (R$)" type="number" min={0} step="0.01" value={p.price} onChange={(e) => update(idx, { price: Number(e.target.value) })} />
            <Input label="Custo (R$)" type="number" min={0} step="0.01" value={p.costPrice} onChange={(e) => update(idx, { costPrice: Number(e.target.value) })} />
          </div>
        </div>
      ))}
      <Button type="button" variant="secondary" size="sm" onClick={add} className="self-start"><Plus size={14} /> Adicionar produto</Button>
      {value.length === 0 && <p className="text-xs text-gray-400">Nenhum produto adicionado ainda (opcional).</p>}
    </div>
  )
}

function UsersField({ value, onChange }: { value: BriefingUserItem[]; onChange: (v: BriefingUserItem[]) => void }) {
  function update(idx: number, patch: Partial<BriefingUserItem>) {
    onChange(value.map((u, i) => (i === idx ? { ...u, ...patch } : u)))
  }
  function add() {
    onChange([...value, { name: '', email: '', role: 'OPERATOR' }])
  }
  function remove(idx: number) {
    onChange(value.filter((_, i) => i !== idx))
  }
  return (
    <div className="flex flex-col gap-2">
      {value.map((u, idx) => {
        const emailInvalid = u.email.trim() !== '' && !EMAIL_REGEX.test(u.email.trim())
        return (
          <div key={idx} className="flex flex-col gap-2 p-3 rounded-xl bg-gray-50 border border-gray-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-400">Usuário {idx + 1}</span>
              <button type="button" onClick={() => remove(idx)} className="text-gray-400 hover:text-red-600" title="Remover usuário">
                <Trash2 size={15} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Input label="Nome" value={u.name} onChange={(e) => update(idx, { name: e.target.value })} placeholder="Nome completo" />
              <Select
                label="Cargo"
                options={(['ADMIN', 'OPERATOR'] as const).map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
                value={u.role}
                onChange={(e) => update(idx, { role: e.target.value as 'ADMIN' | 'OPERATOR' })}
              />
              <div className="col-span-2">
                <Input
                  label="E-mail"
                  type="email"
                  value={u.email}
                  onChange={(e) => update(idx, { email: e.target.value })}
                  placeholder="usuario@suaarena.com"
                  error={emailInvalid ? 'E-mail inválido' : undefined}
                />
              </div>
            </div>
          </div>
        )
      })}
      <Button type="button" variant="secondary" size="sm" onClick={add} className="self-start"><Plus size={14} /> Adicionar usuário</Button>
      {value.length === 0 && <p className="text-xs text-gray-400">Nenhum usuário adicional (opcional — dá pra criar depois).</p>}
    </div>
  )
}

function TimePeriodsField({ value, onChange }: { value: BriefingTimePeriodItem[]; onChange: (v: BriefingTimePeriodItem[]) => void }) {
  function update(idx: number, patch: Partial<BriefingTimePeriodItem>) {
    onChange(value.map((p, i) => (i === idx ? { ...p, ...patch } : p)))
  }
  function add() {
    onChange([...value, { startTime: '18:00', endTime: '22:00', premium: false, weekdays: [] }])
  }
  function remove(idx: number) {
    onChange(value.filter((_, i) => i !== idx))
  }
  function toggleWeekday(idx: number, day: number) {
    const current = value[idx].weekdays ?? []
    const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day].sort()
    update(idx, { weekdays: next })
  }
  return (
    <div className="flex flex-col gap-2">
      {value.map((p, idx) => (
        <div key={idx} className="flex flex-col gap-3 p-3 rounded-xl bg-gray-50 border border-gray-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-400">Faixa {idx + 1}</span>
            <button type="button" onClick={() => remove(idx)} className="text-gray-400 hover:text-red-600" title="Remover faixa">
              <Trash2 size={15} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input label="Início" type="time" value={p.startTime} onChange={(e) => update(idx, { startTime: e.target.value })} />
            <Input label="Fim" type="time" value={p.endTime} onChange={(e) => update(idx, { endTime: e.target.value })} />
          </div>
          <Input label="Nome da faixa (opcional)" value={p.label ?? ''} onChange={(e) => update(idx, { label: e.target.value })} placeholder="Ex: Horário mais desejado" />
          <div>
            <p className="text-xs font-medium text-gray-500 mb-1">Dias da semana (vazio = todos)</p>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_SHORT.map((label, day) => {
                const on = (p.weekdays ?? []).includes(day)
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleWeekday(idx, day)}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors',
                      on ? 'bg-orange-500 border-orange-500 text-white' : 'bg-white border-gray-300 text-gray-600',
                    )}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input label="Valor do horário (R$, opcional)" type="number" min={0} step="0.01" value={p.price ?? ''} onChange={(e) => update(idx, { price: e.target.value === '' ? undefined : Number(e.target.value) })} />
            <Input label="Valor promocional (R$, opcional)" type="number" min={0} step="0.01" value={p.promoPrice ?? ''} onChange={(e) => update(idx, { promoPrice: e.target.value === '' ? undefined : Number(e.target.value) })} />
          </div>
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input type="checkbox" checked={!!p.premium} onChange={(e) => update(idx, { premium: e.target.checked })} className="w-4 h-4 rounded accent-orange-500" />
            <span className="text-sm text-gray-700">Horário mais desejado (destaque)</span>
          </label>
        </div>
      ))}
      <Button type="button" variant="secondary" size="sm" onClick={add} className="self-start"><Plus size={14} /> Adicionar faixa</Button>
      {value.length === 0 && <p className="text-xs text-gray-400">Nenhuma faixa adicionada ainda (opcional).</p>}
    </div>
  )
}

function CouponsField({ value, onChange }: { value: BriefingCouponItem[]; onChange: (v: BriefingCouponItem[]) => void }) {
  function update(idx: number, patch: Partial<BriefingCouponItem>) {
    onChange(value.map((c, i) => (i === idx ? { ...c, ...patch } : c)))
  }
  function add() {
    onChange([...value, { code: '', discountPercent: 10 }])
  }
  function remove(idx: number) {
    onChange(value.filter((_, i) => i !== idx))
  }
  return (
    <div className="flex flex-col gap-2">
      {value.map((c, idx) => (
        <div key={idx} className="flex flex-col gap-2 p-3 rounded-xl bg-gray-50 border border-gray-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-400">Cupom {idx + 1}</span>
            <button type="button" onClick={() => remove(idx)} className="text-gray-400 hover:text-red-600" title="Remover cupom">
              <Trash2 size={15} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input
              label="Código"
              value={c.code}
              onChange={(e) => update(idx, { code: e.target.value.toUpperCase().replace(/\s+/g, '') })}
              placeholder="BEMVINDO10"
              className="font-mono uppercase"
            />
            <Input label="Desconto (%)" type="number" min={1} max={100} value={c.discountPercent} onChange={(e) => update(idx, { discountPercent: Number(e.target.value) })} />
            <Input label="Valor mínimo (R$, opcional)" type="number" min={0} step="0.01" value={c.minAmount ?? ''} onChange={(e) => update(idx, { minAmount: e.target.value === '' ? undefined : Number(e.target.value) })} />
            <Input label="Limite de usos (opcional)" type="number" min={1} value={c.maxUses ?? ''} onChange={(e) => update(idx, { maxUses: e.target.value === '' ? undefined : Number(e.target.value) })} />
            <div className="col-span-2">
              <Input label="Expira em (opcional)" type="date" value={c.expiresAt ?? ''} onChange={(e) => update(idx, { expiresAt: e.target.value || undefined })} />
            </div>
          </div>
        </div>
      ))}
      <Button type="button" variant="secondary" size="sm" onClick={add} className="self-start"><Plus size={14} /> Adicionar cupom</Button>
      {value.length === 0 && <p className="text-xs text-gray-400">Nenhum cupom adicionado ainda (opcional).</p>}
    </div>
  )
}

function BarCategoriesField({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  function update(idx: number, v: string) {
    onChange(value.map((c, i) => (i === idx ? v : c)))
  }
  function add() {
    onChange([...value, ''])
  }
  function remove(idx: number) {
    onChange(value.filter((_, i) => i !== idx))
  }
  return (
    <div className="flex flex-col gap-2">
      {value.map((cat, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <input
            value={cat}
            onChange={(e) => update(idx, e.target.value)}
            placeholder="Bebidas, Lanches, Acessórios..."
            className="flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
          />
          <button type="button" onClick={() => remove(idx)} className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 size={14} /></button>
        </div>
      ))}
      <Button type="button" variant="secondary" size="sm" onClick={add} className="self-start"><Plus size={14} /> Adicionar categoria</Button>
      {value.length === 0 && <p className="text-xs text-gray-400">Nenhuma categoria adicionada ainda (opcional).</p>}
    </div>
  )
}

function BusinessInfoField({ value, onChange }: { value: BriefingBusinessInfo; onChange: (v: BriefingBusinessInfo) => void }) {
  function update(patch: Partial<BriefingBusinessInfo>) {
    onChange({ ...value, ...patch })
  }
  const emailInvalid = value.email.trim() !== '' && !EMAIL_REGEX.test(value.email.trim())
  const documentDigits = (value.document ?? '').replace(/\D/g, '')
  const documentInvalid = documentDigits !== '' && documentDigits.length !== 14
  return (
    <div className="grid grid-cols-2 gap-2">
      <Input label="Nome da arena" value={value.arenaName} onChange={(e) => update({ arenaName: e.target.value })} placeholder="Nome do seu espaço esportivo" />
      <Input label="Nome do dono" value={value.ownerName} onChange={(e) => update({ ownerName: e.target.value })} placeholder="Nome completo do responsável legal" />
      <Input label="Razão social" value={value.legalName} onChange={(e) => update({ legalName: e.target.value })} placeholder="Nome registrado no CNPJ" />
      <Input
        label="CNPJ"
        value={value.document ?? ''}
        onChange={(e) => update({ document: formatCNPJ(e.target.value) })}
        placeholder="00.000.000/0000-00"
        error={documentInvalid ? 'CNPJ deve ter 14 dígitos' : undefined}
      />
      <Input label="Nome do contato" value={value.contactName} onChange={(e) => update({ contactName: e.target.value })} placeholder="Quem vamos falar no dia a dia" />
      <Input
        label="E-mail"
        type="email"
        value={value.email}
        onChange={(e) => update({ email: e.target.value })}
        placeholder="voce@email.com"
        error={emailInvalid ? 'E-mail inválido' : undefined}
      />
      <Input label="Telefone 1" type="tel" value={value.phone} onChange={(e) => update({ phone: formatPhone(e.target.value) })} placeholder="(11) 99999-9999" />
      <Input label="Telefone 2 (opcional)" type="tel" value={value.phone2 ?? ''} onChange={(e) => update({ phone2: formatPhone(e.target.value) })} placeholder="(11) 99999-9999" />
      <Input label="Endereço (opcional)" value={value.address ?? ''} onChange={(e) => update({ address: e.target.value })} />
    </div>
  )
}

function FieldRenderer({ field, value, error, onChange }: { field: BriefingField; value: unknown; error?: string; onChange: (v: unknown) => void }) {
  const options = parseOptions(field)

  return (
    <div className="flex flex-col gap-1.5">
      <div>
        <label className="text-sm font-semibold text-gray-800">
          {field.label}{(field.required || field.fieldType === 'USERS') && <span className="text-orange-500"> *</span>}
        </label>
        {field.helpText && <p className="text-xs text-gray-400 mt-0.5">{field.helpText}</p>}
      </div>

      {field.fieldType === 'TEXT' && (
        <Input value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="Digite aqui" />
      )}
      {field.fieldType === 'TEXTAREA' && (
        <Textarea value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} rows={4} placeholder="Digite aqui" />
      )}
      {field.fieldType === 'NUMBER' && (
        <Input type="number" value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="0" />
      )}
      {field.fieldType === 'SELECT' && (
        <Select
          options={options.map((o) => ({ value: o, label: o }))}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Selecione..."
        />
      )}
      {field.fieldType === 'MULTISELECT' && (
        <MultiSelectField options={options} value={(value as string[]) ?? []} onChange={onChange} />
      )}
      {field.fieldType === 'BOOLEAN' && (
        <BooleanField value={value as boolean | undefined} onChange={onChange} />
      )}
      {field.fieldType === 'DATE' && (
        <Input type="date" value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} />
      )}
      {field.fieldType === 'COURTS_LIST' && (
        <CourtsListField value={(value as BriefingCourtItem[]) ?? []} onChange={onChange} />
      )}
      {field.fieldType === 'BUSINESS_HOURS' && (
        <BusinessHoursField value={(value as BriefingBusinessHourItem[]) ?? defaultBusinessHours()} onChange={onChange} />
      )}
      {field.fieldType === 'PAYMENT_FEES' && (
        <PaymentFeesField value={(value as BriefingPaymentFeeItem[]) ?? defaultPaymentFees()} onChange={onChange} />
      )}
      {field.fieldType === 'BAR_PRODUCTS' && (
        <BarProductsField value={(value as BriefingBarProductItem[]) ?? []} onChange={onChange} />
      )}
      {field.fieldType === 'USERS' && (
        <UsersField value={(value as BriefingUserItem[]) ?? []} onChange={onChange} />
      )}
      {field.fieldType === 'TIME_PERIODS' && (
        <TimePeriodsField value={(value as BriefingTimePeriodItem[]) ?? []} onChange={onChange} />
      )}
      {field.fieldType === 'COUPONS' && (
        <CouponsField value={(value as BriefingCouponItem[]) ?? []} onChange={onChange} />
      )}
      {field.fieldType === 'BAR_CATEGORIES' && (
        <BarCategoriesField value={(value as string[]) ?? []} onChange={onChange} />
      )}
      {field.fieldType === 'BUSINESS_INFO' && (
        <BusinessInfoField
          value={(value as BriefingBusinessInfo) ?? { arenaName: '', ownerName: '', legalName: '', contactName: '', email: '', phone: '', document: '' }}
          onChange={onChange}
        />
      )}
      {field.fieldType === 'PUBLIC_SLUG' && (
        <div>
          <Input
            value={(value as string) ?? ''}
            onChange={(e) => onChange(e.target.value.toLowerCase())}
            placeholder="arena-do-ze"
          />
          <p className="text-xs text-gray-400 mt-1">
            Seu link vai ficar: <span className="font-mono">.../agendamento/{(value as string)?.trim() || 'arena-do-ze'}</span>
          </p>
        </div>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  )
}

interface DynamicFormProps {
  template: BriefingFormTemplate
  submitting: boolean
  onSubmit: (answers: BriefingAnswers) => void
}

// Formulário único com rolagem: cada pergunta vira um cartão; valida tudo no envio.
export function DynamicForm({ template, submitting, onSubmit }: DynamicFormProps) {
  const [values, setValues] = useState<Record<string, unknown>>(() => buildInitialValues(template))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const refs = useRef<Record<string, HTMLDivElement | null>>({})

  function setValue(fieldId: string, value: unknown) {
    setValues((prev) => ({ ...prev, [fieldId]: value }))
    setErrors((prev) => {
      if (!prev[fieldId]) return prev
      const next = { ...prev }
      delete next[fieldId]
      return next
    })
  }

  function handleSubmit() {
    const nextErrors: Record<string, string> = {}
    for (const field of template.fields) {
      if (isEffectivelyRequired(field) && !isRequiredFilled(field, values[field.id])) {
        nextErrors[field.id] = field.fieldType === 'USERS' ? 'Informe ao menos 1 usuário' : 'Campo obrigatório'
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      const first = template.fields.find((f) => nextErrors[f.id])
      if (first) refs.current[first.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      toast.error('Preencha os campos obrigatórios destacados')
      return
    }
    onSubmit(buildAnswers(template, values))
  }

  return (
    <div className="flex flex-col gap-4 pb-10">
      {template.fields.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">Este formulário ainda não tem perguntas configuradas.</p>
      ) : (
        template.fields.map((field) => (
          <div
            key={field.id}
            ref={(el) => { refs.current[field.id] = el }}
            className="bg-white border border-gray-100 rounded-2xl shadow-sm p-4 sm:p-5"
          >
            <FieldRenderer field={field} value={values[field.id]} error={errors[field.id]} onChange={(v) => setValue(field.id, v)} />
          </div>
        ))
      )}

      <Button onClick={handleSubmit} loading={submitting} disabled={template.fields.length === 0} className="w-full py-3 text-base shadow-lg shadow-orange-500/30">
        <CheckCircle size={18} /> Enviar respostas
      </Button>
    </div>
  )
}
