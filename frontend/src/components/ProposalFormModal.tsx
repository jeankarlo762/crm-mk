import { useEffect, useRef, useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import toast from 'react-hot-toast'
import { Plus, Trash2 } from 'lucide-react'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { Input } from './ui/Input'
import { Select } from './ui/Select'
import { Textarea } from './ui/Textarea'
import * as leadsApi from '../api/commercial.api'
import * as api from '../api/proposals.api'
import { errMsg } from '../utils/apiError'
import { cn } from '../utils/cn'
import { formatCurrency, toDateInput } from '../utils/format'
import { TERM_OPTIONS, dealTotal } from '../utils/deal'
import type { Lead } from '../types'

const schema = z
  .object({
    leadId: z.string().optional(),
    clientName: z.string().trim().min(1, 'Cliente obrigatório'),
    clientContact: z.string().optional(),
    clientDocument: z.string().optional(),
    clientEmail: z.union([z.string().trim().email('E-mail inválido'), z.literal('')]).optional(),
    clientPhone: z.string().optional(),
    clientAddress: z.string().optional(),
    scope: z.string().optional(),
    items: z.array(z.object({ name: z.string(), description: z.string().optional() })),
    monthlyValue: z.number({ invalid_type_error: 'Valor inválido' }).min(0, 'Valor inválido'),
    setupValue: z.number({ invalid_type_error: 'Valor inválido' }).min(0, 'Valor inválido'),
    setupInstallments: z.string(),
    termMonths: z.enum(['3', '6', '12']),
    freeMonths: z.string(),
    paymentDay: z.string().optional(),
    startDate: z.string().optional(),
    validUntil: z.string().optional(),
    notes: z.string().optional(),
  })
  .superRefine((d, ctx) => {
    if (d.monthlyValue + d.setupValue <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['monthlyValue'], message: 'Informe o valor mensal ou o de implantação' })
    }
    if (Number(d.freeMonths) > Number(d.termMonths)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['freeMonths'], message: 'Os meses grátis não podem passar do prazo' })
    }
    if (d.paymentDay && !(Number(d.paymentDay) >= 1 && Number(d.paymentDay) <= 31)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['paymentDay'], message: 'Dia de 1 a 31' })
    }
  })

type FormData = z.infer<typeof schema>

const nz = (v?: string) => (v && v.trim() ? v.trim() : null)
const money = { setValueAs: (v: unknown) => (v === '' || v == null ? 0 : Number(v)) }

/** Dados do lead que preenchem a proposta. */
type LeadSeed = Pick<Lead, 'id' | 'name' | 'contactName' | 'email' | 'phone' | 'document' | 'city' | 'state' | 'monthlyValue' | 'setupValue' | 'termMonths'>

function inDays(days: number): string {
  return toDateInput(new Date(Date.now() + days * 86_400_000).toISOString())
}

function seedFromLead(l: LeadSeed): Partial<FormData> {
  return {
    leadId: l.id,
    clientName: l.name,
    clientContact: l.contactName ?? '',
    clientDocument: l.document ?? '',
    clientEmail: l.email ?? '',
    clientPhone: l.phone ?? '',
    clientAddress: [l.city, l.state].filter(Boolean).join(' / '),
    monthlyValue: l.monthlyValue,
    setupValue: l.setupValue,
    termMonths: String(l.termMonths ?? 12) as FormData['termMonths'],
  }
}

const EMPTY: FormData = {
  leadId: '', clientName: '', clientContact: '', clientDocument: '', clientEmail: '', clientPhone: '', clientAddress: '',
  scope: '', items: [], monthlyValue: 0, setupValue: 0, setupInstallments: '1', termMonths: '12', freeMonths: '0',
  paymentDay: '', startDate: '', validUntil: '', notes: '',
}

interface Props {
  open: boolean
  onClose: () => void
  /** Sem `proposal` = criação. */
  proposal?: api.Proposal | null
  /** Criação a partir de um lead: cliente e condições já vêm preenchidos. */
  lead?: LeadSeed | null
  onSaved: (proposal: api.Proposal, opts: { download: boolean }) => void
}

export function ProposalFormModal({ open, onClose, proposal, lead, onSaved }: Props) {
  const editing = !!proposal
  const {
    register, handleSubmit, reset, watch, setValue, control, formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema), defaultValues: EMPTY })
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const [leads, setLeads] = useState<Lead[]>([])
  const downloadRef = useRef(false)

  useEffect(() => {
    if (!open) return
    if (proposal) {
      reset({
        leadId: proposal.leadId ?? '',
        clientName: proposal.clientName,
        clientContact: proposal.clientContact ?? '',
        clientDocument: proposal.clientDocument ?? '',
        clientEmail: proposal.clientEmail ?? '',
        clientPhone: proposal.clientPhone ?? '',
        clientAddress: proposal.clientAddress ?? '',
        scope: proposal.scope ?? '',
        items: proposal.items.map((i) => ({ name: i.name, description: i.description ?? '' })),
        monthlyValue: proposal.monthlyValue,
        setupValue: proposal.setupValue,
        setupInstallments: String(proposal.setupInstallments),
        termMonths: String(proposal.termMonths) as FormData['termMonths'],
        freeMonths: String(proposal.freeMonths ?? 0),
        paymentDay: proposal.paymentDay ? String(proposal.paymentDay) : '',
        startDate: toDateInput(proposal.startDate),
        validUntil: toDateInput(proposal.validUntil),
        notes: proposal.notes ?? '',
      })
    } else {
      reset({ ...EMPTY, validUntil: inDays(15), ...(lead ? seedFromLead(lead) : {}) })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, proposal?.id, lead?.id])

  // Sem lead de origem, deixa escolher um (opcional): preenche cliente e condições com os dados dele.
  useEffect(() => {
    if (!open || editing || lead) return
    leadsApi.listLeads({}).then(setLeads).catch(() => setLeads([]))
  }, [open, editing, lead])

  function pickLead(id: string) {
    const l = leads.find((x) => x.id === id)
    if (!l) { setValue('leadId', ''); return }
    const seed = seedFromLead(l)
    for (const [k, v] of Object.entries(seed)) setValue(k as keyof FormData, v as never, { shouldDirty: true })
  }

  const [monthly, setup, term, freeRaw] = watch(['monthlyValue', 'setupValue', 'termMonths', 'freeMonths'])
  const free = Number(freeRaw) || 0
  const m = Number(monthly) || 0
  const s = Number(setup) || 0

  async function onSubmit(data: FormData) {
    const payload: api.ProposalInput = {
      leadId: data.leadId || null,
      clientName: data.clientName.trim(),
      clientContact: nz(data.clientContact),
      clientDocument: nz(data.clientDocument),
      clientEmail: nz(data.clientEmail),
      clientPhone: nz(data.clientPhone),
      clientAddress: nz(data.clientAddress),
      scope: nz(data.scope),
      items: data.items.filter((i) => i.name.trim()).map((i) => ({ name: i.name.trim(), description: nz(i.description) })),
      monthlyValue: data.monthlyValue,
      setupValue: data.setupValue,
      setupInstallments: Number(data.setupInstallments),
      termMonths: Number(data.termMonths),
      freeMonths: Number(data.freeMonths),
      paymentDay: data.paymentDay ? Number(data.paymentDay) : null,
      startDate: nz(data.startDate),
      validUntil: nz(data.validUntil),
      notes: nz(data.notes),
    }
    try {
      const saved = editing && proposal ? await api.updateProposal(proposal.id, payload) : await api.createProposal(payload)
      toast.success(editing ? 'Proposta atualizada' : `Proposta ${saved.code} criada`)
      onSaved(saved, { download: downloadRef.current })
      onClose()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar a proposta')
    }
  }

  const submit = (download: boolean) => () => { downloadRef.current = download; return handleSubmit(onSubmit)() }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Editar proposta ${proposal?.code}` : 'Nova proposta'}
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>Cancelar</Button>
          <Button variant="secondary" onClick={submit(false)} disabled={isSubmitting}>Salvar</Button>
          <Button onClick={submit(true)} loading={isSubmitting}>Salvar e baixar PDF</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void submit(false)() }} className="flex flex-col gap-6 [&>section+section]:pt-6 [&>section+section]:border-t [&>section+section]:border-border">
        {/* Cliente */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <h3 className="sm:col-span-2 text-base font-bold text-fg">Cliente</h3>
          {!editing && !lead && (
            <div className="sm:col-span-2">
              <Select
                label="Vincular a um lead (opcional)"
                options={[{ value: '', label: '— sem lead —' }, ...leads.map((l) => ({ value: l.id, label: l.name }))]}
                {...register('leadId', { onChange: (e) => pickLead(e.target.value) })}
              />
              <p className="mt-1 text-xs text-fg-muted">Ao escolher, o cliente e as condições do lead preenchem os campos abaixo.</p>
            </div>
          )}
          <div className="sm:col-span-2">
            <Input label="Cliente / Empresa *" error={errors.clientName?.message} {...register('clientName')} />
          </div>
          <Input label="Contato (A/C)" {...register('clientContact')} />
          <Input label="CPF / CNPJ" {...register('clientDocument')} />
          <Input label="E-mail" type="email" error={errors.clientEmail?.message} {...register('clientEmail')} />
          <Input label="Telefone / WhatsApp" inputMode="tel" {...register('clientPhone')} />
          <div className="sm:col-span-2">
            <Input label="Endereço" {...register('clientAddress')} />
          </div>
        </section>

        {/* O que foi fechado */}
        <section className="flex flex-col gap-3">
          <h3 className="text-base font-bold text-fg">O que foi fechado</h3>
          <Textarea label="Resumo do que foi contratado" rows={3} placeholder="Ex.: Plataforma ArenaHub com implantação completa e treinamento da equipe." {...register('scope')} />
          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-semibold text-fg-muted">Itens incluídos</p>
            {fields.length === 0 && <p className="text-xs text-fg-muted">Nenhum item. Liste o que está incluído (plataforma, implantação, treinamento, suporte...).</p>}
            {fields.map((f, i) => (
              <div key={f.id} className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2 items-start">
                <Input aria-label={`Item ${i + 1}`} placeholder="Item (ex.: Plataforma ArenaHub)" {...register(`items.${i}.name` as const)} />
                <Input aria-label={`Descrição do item ${i + 1}`} placeholder="Descrição (opcional)" {...register(`items.${i}.description` as const)} />
                <button type="button" onClick={() => remove(i)} aria-label={`Remover item ${i + 1}`} className="w-11 h-11 flex items-center justify-center rounded-lg text-fg-muted hover:bg-tone-red-bg hover:text-tone-red-fg">
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => append({ name: '', description: '' })}>
              <Plus size={14} /> Adicionar item
            </Button>
          </div>
        </section>

        {/* Investimento */}
        <section className="flex flex-col gap-4">
          <h3 className="text-base font-bold text-fg">Investimento</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Input label="Valor mensal (R$)" type="number" step="0.01" min="0" error={errors.monthlyValue?.message} {...register('monthlyValue', money)} />
            <Input label="Valor de implantação (R$)" type="number" step="0.01" min="0" error={errors.setupValue?.message} {...register('setupValue', money)} />
            <Select
              label="Parcelas da implantação"
              options={Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? 'À vista' : `${i + 1}x` }))}
              {...register('setupInstallments')}
            />
          </div>

          {/* Cenários de prazo */}
          <div>
            <p className="text-[13px] font-semibold text-fg-muted mb-2">Prazo do contrato</p>
            <div role="radiogroup" aria-label="Prazo do contrato" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {TERM_OPTIONS.map((t) => {
                const selected = term === String(t)
                return (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setValue('termMonths', String(t) as FormData['termMonths'], { shouldDirty: true })}
                    className={cn(
                      'rounded-xl border px-3 py-3 text-left transition-colors',
                      selected ? 'border-primary-500 ring-1 ring-primary-500 bg-primary-soft' : 'border-border bg-surface hover:bg-surface-hover',
                    )}
                  >
                    <span className="block text-sm italic font-semibold text-fg">{t} meses</span>
                    <span className="block text-xs text-fg-muted mt-0.5">{free > 0 ? `Total (${Math.min(free, t)} grátis)` : 'Total do contrato'}</span>
                    <span className="block text-lg italic font-extrabold text-fg mt-1">{formatCurrency(dealTotal(m, s, t, free))}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Oferta: meses gratuitos. Entram no prazo, mas não na cobrança nem no financeiro. */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Select
              label="Meses grátis (oferta)"
              options={[{ value: '0', label: 'Sem meses grátis' }, ...Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} ${i === 0 ? 'mês grátis' : 'meses grátis'}` }))]}
              error={errors.freeMonths?.message}
              {...register('freeMonths')}
            />
            {free > 0 && m > 0 && (
              <p className="sm:col-span-2 self-end text-xs text-fg-muted">
                A mensalidade só é cobrada a partir do {free + 1}º mês: {Math.max(0, Number(term) - free)} mensalidades cobradas de {formatCurrency(m)}. O financeiro só passa a contar o MRR depois da carência.
              </p>
            )}
          </div>
        </section>

        {/* Condições */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <h3 className="sm:col-span-3 text-base font-bold text-fg">Condições</h3>
          <Input label="Dia do vencimento" type="number" min="1" max="31" placeholder="Ex.: 10" error={errors.paymentDay?.message} {...register('paymentDay')} />
          <Input label="Início previsto" type="date" {...register('startDate')} />
          <Input label="Proposta válida até" type="date" {...register('validUntil')} />
          <div className="sm:col-span-3">
            <Textarea label="Observações" rows={3} placeholder="Condições adicionais que devem constar no PDF." {...register('notes')} />
          </div>
        </section>
      </form>
    </Modal>
  )
}
