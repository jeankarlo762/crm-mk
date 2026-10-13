import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import toast from 'react-hot-toast'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { Input } from './ui/Input'
import { Select } from './ui/Select'
import { Textarea } from './ui/Textarea'
import { ownerOptions } from '../utils/owners'
import * as api from '../api/commercial.api'
import { errMsg } from '../utils/apiError'
import { formatCurrency, toDateInput } from '../utils/format'
import { TERM_OPTIONS, dealTotal } from '../utils/deal'
import { LEAD_SOURCES, type Lead, type LeadInput, type Stage, type UserRef } from '../types'

const schema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório'),
  contactName: z.string().optional(),
  email: z.union([z.string().trim().email('Email inválido'), z.literal('')]).optional(),
  phone: z.string().optional(),
  document: z.string().optional(),
  city: z.string().optional(),
  state: z.string().max(2, 'Use a sigla (ex.: SP)').optional(),
  source: z.string().optional(),
  segment: z.string().optional(),
  monthlyValue: z.number({ invalid_type_error: 'Valor inválido' }).min(0, 'Valor inválido'),
  setupValue: z.number({ invalid_type_error: 'Valor inválido' }).min(0, 'Valor inválido'),
  termMonths: z.string().optional(),
  expectedCloseAt: z.string().optional(),
  ownerId: z.string().optional(),
  stageId: z.string().optional(),
  notes: z.string().optional(),
}).superRefine((d, ctx) => {
  if (d.monthlyValue > 0 && !d.termMonths) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['termMonths'], message: 'Escolha o prazo (3, 6 ou 12 meses)' })
  }
})

type FormData = z.infer<typeof schema>

const nz = (v?: string) => (v && v.trim() ? v.trim() : null)
// Campo de valor vazio vale 0 (em vez de NaN, que o navegador devolve para <input type="number"> em branco).
const money = { setValueAs: (v: unknown) => (v === '' || v == null ? 0 : Number(v)) }

interface Props {
  open: boolean
  onClose: () => void
  /** Sem `lead` = criação. */
  lead?: Lead | null
  stages: Stage[]
  users: UserRef[]
  /** Gerente/admin podem escolher o responsável; vendedor sempre é o dono. */
  canAssign: boolean
  defaultStageId?: string
  onSaved: (lead: Lead) => void
}

export function LeadFormModal({ open, onClose, lead, stages, users, canAssign, defaultStageId, onSaved }: Props) {
  const editing = !!lead
  const openStages = stages.filter((s) => s.kind === 'OPEN')

  const {
    register, handleSubmit, reset, watch, formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema), defaultValues: { monthlyValue: 0, setupValue: 0, termMonths: '' } })

  const [monthly, setup, term] = watch(['monthlyValue', 'setupValue', 'termMonths'])
  const total = dealTotal(Number(monthly) || 0, Number(setup) || 0, term ? Number(term) : null)
  // Lead antigo: só tinha o "valor estimado". Ele segue valendo até as condições novas serem preenchidas.
  const legacyValue = editing && lead && lead.value > 0 && lead.monthlyValue === 0 && lead.setupValue === 0 ? lead.value : 0

  useEffect(() => {
    if (!open) return
    reset({
      name: lead?.name ?? '',
      contactName: lead?.contactName ?? '',
      email: lead?.email ?? '',
      phone: lead?.phone ?? '',
      document: lead?.document ?? '',
      city: lead?.city ?? '',
      state: lead?.state ?? '',
      source: lead?.source ?? '',
      segment: lead?.segment ?? '',
      monthlyValue: lead?.monthlyValue ?? 0,
      setupValue: lead?.setupValue ?? 0,
      termMonths: lead?.termMonths ? String(lead.termMonths) : '',
      expectedCloseAt: toDateInput(lead?.expectedCloseAt ?? null),
      ownerId: lead?.ownerId ?? '',
      stageId: defaultStageId ?? openStages[0]?.id ?? '',
      notes: lead?.notes ?? '',
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lead?.id])

  async function onSubmit(data: FormData) {
    const payload: LeadInput = {
      name: data.name.trim(),
      contactName: nz(data.contactName),
      email: nz(data.email),
      phone: nz(data.phone),
      document: nz(data.document),
      city: nz(data.city),
      state: nz(data.state)?.toUpperCase() ?? null,
      source: nz(data.source),
      segment: nz(data.segment),
      monthlyValue: data.monthlyValue,
      setupValue: data.setupValue,
      termMonths: data.termMonths ? Number(data.termMonths) : null,
      expectedCloseAt: nz(data.expectedCloseAt),
      notes: nz(data.notes),
    }
    try {
      let saved: Lead
      if (editing && lead) {
        // Só manda o responsável se ele mudou: assim editar outro campo nunca
        // apaga/troca o dono por acidente (ex.: lista de usuários ainda carregando).
        const newOwner = data.ownerId || null
        const ownerChanged = canAssign && newOwner !== (lead.ownerId ?? null)
        saved = await api.updateLead(lead.id, { ...payload, ...(ownerChanged && { ownerId: newOwner }) })
        toast.success('Lead atualizado')
      } else {
        saved = await api.createLead({
          ...payload,
          stageId: data.stageId || undefined,
          ...(canAssign && data.ownerId && { ownerId: data.ownerId }),
        })
        toast.success('Lead criado')
      }
      onSaved(saved)
      onClose()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar o lead')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Editar lead' : 'Novo lead'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>Cancelar</Button>
          <Button onClick={handleSubmit(onSubmit)} loading={isSubmitting}>{editing ? 'Salvar' : 'Criar lead'}</Button>
        </>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <h3 className="sm:col-span-2 text-base font-bold text-fg">Dados do lead</h3>
        <div className="sm:col-span-2">
          <Input label="Empresa / Lead *" autoFocus error={errors.name?.message} {...register('name')} />
        </div>
        <Input label="Contato" error={errors.contactName?.message} {...register('contactName')} />
        <Input label="E-mail" type="email" error={errors.email?.message} {...register('email')} />
        <Input label="Telefone / WhatsApp" inputMode="tel" error={errors.phone?.message} {...register('phone')} />
        <Input label="CPF / CNPJ" error={errors.document?.message} {...register('document')} />
        <Input label="Cidade" error={errors.city?.message} {...register('city')} />
        <Input label="UF" maxLength={2} error={errors.state?.message} {...register('state')} />

        <Select
          label="Origem"
          options={[{ value: '', label: '—' }, ...LEAD_SOURCES.map((s) => ({ value: s, label: s }))]}
          {...register('source')}
        />
        <Input label="Segmento" placeholder="Ex.: arenas esportivas" error={errors.segment?.message} {...register('segment')} />

        <h3 className="sm:col-span-2 mt-2 pt-4 border-t border-border text-base font-bold text-fg">Condições do negócio</h3>
        <Input
          label="Valor mensal (R$)"
          type="number"
          step="0.01"
          min="0"
          error={errors.monthlyValue?.message}
          {...register('monthlyValue', money)}
        />
        <Input
          label="Valor de implantação (R$)"
          type="number"
          step="0.01"
          min="0"
          error={errors.setupValue?.message}
          {...register('setupValue', money)}
        />
        <Select
          label="Prazo do contrato (meses)"
          error={errors.termMonths?.message}
          options={[{ value: '', label: '—' }, ...TERM_OPTIONS.map((t) => ({ value: String(t), label: `${t} meses` }))]}
          {...register('termMonths')}
        />
        <Input label="Previsão de fechamento" type="date" {...register('expectedCloseAt')} />
        <div className="sm:col-span-2 rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm">
          {total > 0 ? (
            <span className="text-fg">
              Total do contrato: <strong className="italic font-extrabold">{formatCurrency(total)}</strong>
              <span className="text-fg-muted"> (valor mensal × meses + implantação)</span>
            </span>
          ) : legacyValue > 0 ? (
            <span className="text-fg-muted">
              Valor estimado anterior: <strong className="text-fg">{formatCurrency(legacyValue)}</strong>. Preencha as condições acima para substituí-lo.
            </span>
          ) : (
            <span className="text-fg-muted">Informe o valor mensal, a implantação e o prazo para calcular o total do contrato.</span>
          )}
        </div>

        {(!editing || canAssign) && (
          <h3 className="sm:col-span-2 mt-2 pt-4 border-t border-border text-base font-bold text-fg">Funil</h3>
        )}
        {!editing && (
          <Select
            label="Etapa inicial"
            options={openStages.map((s) => ({ value: s.id, label: s.name }))}
            {...register('stageId')}
          />
        )}
        {canAssign && (
          <Select
            label="Responsável"
            options={ownerOptions(users, lead?.owner ?? null, editing ? 'Sem responsável' : 'Eu mesmo')}
            {...register('ownerId')}
          />
        )}

        <div className="sm:col-span-2 mt-2 pt-4 border-t border-border">
          <Textarea label="Observações" rows={3} {...register('notes')} />
        </div>
      </form>
    </Modal>
  )
}
