import { useCallback, useEffect, useState, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import { Plus, Pencil, Trash2, Eye, EyeOff } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { ScrollX } from '../../components/ui/ScrollX'
import { Segmented } from '../../components/ui/Segmented'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import { Textarea } from '../../components/ui/Textarea'
import * as financialApi from '../../api/financial.api'
import {
  RECURRENCE_LABEL, SERVICE_GROUP_LABEL, SERVICE_GROUPS,
  type ContractSettings, type ServiceCatalogItem, type ServiceGroup,
} from '../../api/financial.api'
import { errMsg, getFieldErrors } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { formatCurrency } from '../../utils/format'

// ── Peças visuais compartilhadas pelas seções de configuração ──────────────

/** Cabeçalho de seção de configuração: título, descrição curta e (opcional) status/ações à direita. */
export function ConfigHeader({ title, description, aside, className }: { title: ReactNode; description?: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="min-w-0 flex-1 basis-[240px] flex flex-col gap-1">
        <h2 className="text-base font-bold text-fg">{title}</h2>
        {description && <p className="text-[13px] text-fg-muted">{description}</p>}
      </div>
      {aside && <div className="flex flex-wrap items-center gap-2 shrink-0">{aside}</div>}
    </div>
  )
}

/** Caixa de seleção com rótulo (alvo de toque de 40px). */
export function CheckField({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="inline-flex items-center gap-2.5 min-h-[40px] text-sm text-fg cursor-pointer select-none">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4 rounded accent-primary-500" />
      {children}
    </label>
  )
}

/** Cartão de carregamento das seções. */
export function LoadingCard() {
  return <Card><div className="flex justify-center py-6"><Spinner size="md" className="text-primary-500" /></div></Card>
}

const iconBtn = 'w-10 h-10 inline-flex items-center justify-center rounded-lg transition-colors'

const GROUP_VARIANT: Record<ServiceGroup, 'green' | 'sky' | 'purple' | 'gray'> = { MK_ARENA: 'green', MK_CORE: 'sky', MK_GROWTH: 'purple', OUTROS: 'gray' }

// ── Dados da CONTRATADA e condições padrão das cláusulas ────────────────────

type SettingsForm = Record<keyof Omit<ContractSettings, 'id' | 'updatedAt'>, string>

function toForm(s: ContractSettings): SettingsForm {
  return {
    companyName: s.companyName, companyDocument: s.companyDocument, companyAddress: s.companyAddress, companyEmail: s.companyEmail ?? '',
    signatoryName: s.signatoryName ?? '', forumCity: s.forumCity, forumState: s.forumState,
    lateFeePercent: String(s.lateFeePercent), monthlyInterestPercent: String(s.monthlyInterestPercent), suspensionAfterDays: String(s.suspensionAfterDays),
    adjustmentIndex: s.adjustmentIndex, slaPercent: String(s.slaPercent), supportHours: s.supportHours, supportResponseHours: String(s.supportResponseHours),
    noticeDays: String(s.noticeDays), earlyTerminationPercent: String(s.earlyTerminationPercent), dataRetentionDays: String(s.dataRetentionDays),
  }
}

export function ContractSettingsCard() {
  const [form, setForm] = useState<SettingsForm | null>(null)
  const [placeholder, setPlaceholder] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    financialApi.getContractSettings()
      .then((s) => { setForm(toForm(s)); setPlaceholder(/^0{2}\.0{3}\.0{3}\/0{4}-0{2}$/.test(s.companyDocument)) })
      .catch((err) => toast.error(errMsg(err) ?? 'Erro ao carregar os dados do contrato'))
  }, [])

  function set<K extends keyof SettingsForm>(k: K, v: string) {
    setForm((f) => (f ? { ...f, [k]: v } : f))
  }

  async function save() {
    if (!form) return
    setSaving(true)
    setErrors({})
    try {
      const s = await financialApi.setContractSettings({
        companyName: form.companyName.trim(), companyDocument: form.companyDocument.trim(), companyAddress: form.companyAddress.trim(),
        companyEmail: form.companyEmail.trim() || null, signatoryName: form.signatoryName.trim() || null,
        forumCity: form.forumCity.trim(), forumState: form.forumState.trim(),
        lateFeePercent: Number(form.lateFeePercent), monthlyInterestPercent: Number(form.monthlyInterestPercent), suspensionAfterDays: Number(form.suspensionAfterDays),
        adjustmentIndex: form.adjustmentIndex.trim(), slaPercent: Number(form.slaPercent), supportHours: form.supportHours.trim(),
        supportResponseHours: Number(form.supportResponseHours), noticeDays: Number(form.noticeDays), earlyTerminationPercent: Number(form.earlyTerminationPercent),
        dataRetentionDays: Number(form.dataRetentionDays),
      })
      setForm(toForm(s))
      setPlaceholder(/^0{2}\.0{3}\.0{3}\/0{4}-0{2}$/.test(s.companyDocument))
      toast.success('Dados do contrato salvos')
    } catch (err) {
      setErrors(getFieldErrors(err) ?? {})
      toast.error(errMsg(err) ?? 'Não foi possível salvar')
    } finally {
      setSaving(false)
    }
  }

  if (!form) return <LoadingCard />

  return (
    <Card className="flex flex-col gap-5">
      <ConfigHeader
        title="Contratos: dados da CONTRATADA e condições padrão"
        description="Entram no cabeçalho, nas cláusulas e na assinatura de todos os contratos gerados."
        aside={placeholder ? <Badge label="CNPJ pendente" variant="red" /> : <Badge label="Pronto" variant="green" />}
      />
      {placeholder && <p className="-mt-2 rounded-lg bg-tone-red-bg text-tone-red-fg px-3.5 py-2.5 text-[13px]">O CNPJ ainda é o valor de exemplo. Contratos não podem ser enviados para assinatura até você preencher o real.</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Input label="Razão social *" value={form.companyName} error={errors.companyName} onChange={(e) => set('companyName', e.target.value)} />
        <Input label="CNPJ *" value={form.companyDocument} error={errors.companyDocument} onChange={(e) => set('companyDocument', e.target.value)} placeholder="00.000.000/0001-00" />
        <div className="sm:col-span-2"><Input label="Endereço completo *" value={form.companyAddress} error={errors.companyAddress} onChange={(e) => set('companyAddress', e.target.value)} /></div>
        <Input label="E-mail oficial (cláusula de comunicações)" type="email" value={form.companyEmail} error={errors.companyEmail} onChange={(e) => set('companyEmail', e.target.value)} />
        <Input label="Quem assina pela CONTRATADA" value={form.signatoryName} error={errors.signatoryName} onChange={(e) => set('signatoryName', e.target.value)} placeholder="Nome do sócio/representante" />
        <Input label="Cidade do foro *" value={form.forumCity} error={errors.forumCity} onChange={(e) => set('forumCity', e.target.value)} />
        <Input label="UF do foro *" value={form.forumState} error={errors.forumState} onChange={(e) => set('forumState', e.target.value)} maxLength={2} />
      </div>

      <div className="flex flex-col gap-3.5 pt-5 border-t border-border">
        <h3 className="text-sm font-bold text-fg">Condições padrão das cláusulas</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <Input label="Multa por atraso (%)" type="number" step="0.1" min={0} value={form.lateFeePercent} error={errors.lateFeePercent} onChange={(e) => set('lateFeePercent', e.target.value)} />
          <Input label="Juros de mora (% ao mês)" type="number" step="0.1" min={0} value={form.monthlyInterestPercent} error={errors.monthlyInterestPercent} onChange={(e) => set('monthlyInterestPercent', e.target.value)} />
          <Input label="Suspender após (dias de atraso)" type="number" min={1} value={form.suspensionAfterDays} error={errors.suspensionAfterDays} onChange={(e) => set('suspensionAfterDays', e.target.value)} />
          <Input label="Índice de reajuste anual" value={form.adjustmentIndex} error={errors.adjustmentIndex} onChange={(e) => set('adjustmentIndex', e.target.value)} placeholder="IPCA, IGP-M..." />
          <Input label="Disponibilidade mínima (SLA %)" type="number" step="0.1" min={0} max={100} value={form.slaPercent} error={errors.slaPercent} onChange={(e) => set('slaPercent', e.target.value)} />
          <Input label="Primeira resposta do suporte (horas úteis)" type="number" min={1} value={form.supportResponseHours} error={errors.supportResponseHours} onChange={(e) => set('supportResponseHours', e.target.value)} />
          <Input label="Aviso prévio para rescisão (dias)" type="number" min={0} value={form.noticeDays} error={errors.noticeDays} onChange={(e) => set('noticeDays', e.target.value)} />
          <Input label="Multa por rescisão antecipada (% das mensalidades restantes)" type="number" step="1" min={0} max={100} value={form.earlyTerminationPercent} error={errors.earlyTerminationPercent} onChange={(e) => set('earlyTerminationPercent', e.target.value)} />
          <Input label="Dados disponíveis após o fim (dias)" type="number" min={0} value={form.dataRetentionDays} error={errors.dataRetentionDays} onChange={(e) => set('dataRetentionDays', e.target.value)} />
          <div className="sm:col-span-2 lg:col-span-3"><Input label="Horário de suporte (texto da cláusula)" value={form.supportHours} error={errors.supportHours} onChange={(e) => set('supportHours', e.target.value)} /></div>
        </div>
      </div>
      <div className="flex justify-end"><Button onClick={save} loading={saving}>Salvar dados do contrato</Button></div>
    </Card>
  )
}

// ── Catálogo de serviços ────────────────────────────────────────────────────

type ItemForm = { group: ServiceGroup; name: string; description: string; recurrence: 'MONTHLY' | 'ONE_TIME'; defaultValue: string }
const EMPTY_ITEM: ItemForm = { group: 'MK_ARENA', name: '', description: '', recurrence: 'MONTHLY', defaultValue: '0' }

export function ServiceCatalogCard() {
  const [items, setItems] = useState<ServiceCatalogItem[] | null>(null)
  const [showInactive, setShowInactive] = useState(false)
  const [editing, setEditing] = useState<ServiceCatalogItem | null | 'new'>(null)
  const [form, setForm] = useState<ItemForm>(EMPTY_ITEM)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<ServiceCatalogItem | null>(null)

  const load = useCallback(async () => {
    try {
      setItems(await financialApi.listCatalogAll())
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar o catálogo de serviços')
    }
  }, [])
  useEffect(() => { void load() }, [load])

  function openNew() {
    setEditing('new'); setForm(EMPTY_ITEM); setErrors({})
  }
  function openEdit(i: ServiceCatalogItem) {
    setEditing(i)
    setErrors({})
    setForm({ group: i.group, name: i.name, description: i.description ?? '', recurrence: i.recurrence, defaultValue: String(i.defaultValue) })
  }
  function set<K extends keyof ItemForm>(k: K, v: ItemForm[K]) {
    setForm((f) => ({ ...f, [k]: v }))
  }

  async function save() {
    const value = Number(form.defaultValue)
    if (!form.name.trim()) { setErrors({ name: 'Informe o nome' }); return }
    if (!Number.isFinite(value) || value < 0) { setErrors({ defaultValue: 'Valor inválido' }); return }
    setSaving(true)
    setErrors({})
    try {
      const payload = { group: form.group, name: form.name.trim(), description: form.description.trim() || null, recurrence: form.recurrence, defaultValue: value }
      if (editing === 'new') await financialApi.createCatalogItem(payload)
      else if (editing) await financialApi.updateCatalogItem(editing.id, payload)
      toast.success('Serviço salvo')
      setEditing(null)
      await load()
    } catch (err) {
      setErrors(getFieldErrors(err) ?? {})
      toast.error(errMsg(err) ?? 'Não foi possível salvar')
    } finally {
      setSaving(false)
    }
  }

  async function toggle(i: ServiceCatalogItem) {
    try {
      await financialApi.updateCatalogItem(i.id, { active: !i.active })
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível alterar')
    }
  }

  async function remove() {
    if (!deleting) return
    try {
      await financialApi.deleteCatalogItem(deleting.id)
      toast.success('Serviço excluído')
      setDeleting(null)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir')
    }
  }

  const visible = (items ?? []).filter((i) => showInactive || i.active)

  // Mesma ordem de antes: agrupado por área (MK Arena, MK Core, MK Growth, Outros).
  const ordered: ServiceCatalogItem[] = SERVICE_GROUPS.flatMap((g) => visible.filter((i) => i.group === g))
  const th = 'px-4 py-3 text-left text-[11px] italic font-semibold text-fg-muted uppercase tracking-wider whitespace-nowrap'

  return (
    <Card padding={false} className="overflow-hidden">
      <ConfigHeader
        className="px-6 pt-5 pb-4"
        title="Catálogo de serviços"
        description="Serviços da MK Arena, MK Core e MK Growth que entram na tabela do contrato. Valor padrão é só sugestão: cada contrato pode ajustar."
        aside={
          <>
            <Segmented
              ariaLabel="Serviços exibidos"
              size="sm"
              options={[{ value: 'active', label: 'Ativos' }, { value: 'all', label: 'Mostrar inativos' }]}
              value={showInactive ? 'all' : 'active'}
              onChange={(v) => setShowInactive(v === 'all')}
            />
            <Button size="sm" onClick={openNew}><Plus size={14} /> Novo serviço</Button>
          </>
        }
      />
      {!items ? (
        <div className="flex justify-center py-8 border-t border-border"><Spinner size="md" className="text-primary-500" /></div>
      ) : visible.length === 0 ? (
        <p className="text-sm text-fg-muted text-center py-8 border-t border-border">Nenhum serviço no catálogo.</p>
      ) : (
        <ScrollX>
          <table className="min-w-full text-sm">
            <thead className="bg-background border-y border-border">
              <tr>
                <th className={cn(th, 'pl-6')}>Serviço</th>
                <th className={th}>Área</th>
                <th className={th}>Cobrança</th>
                <th className={cn(th, 'text-right')}>Valor padrão</th>
                <th className={cn(th, 'pr-6 text-right')}><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {ordered.map((i) => (
                <tr key={i.id} className={cn('hover:bg-surface-hover transition-colors', !i.active && 'opacity-60')}>
                  <td className="pl-6 pr-4 py-3 min-w-[220px]">
                    <p className="font-semibold text-fg">{i.name}{!i.active && <span className="ml-2 align-middle"><Badge label="Inativo" variant="gray" /></span>}</p>
                    {i.description && <p className="text-xs text-fg-muted max-w-[420px] truncate">{i.description}</p>}
                  </td>
                  <td className="px-4 py-3"><Badge label={SERVICE_GROUP_LABEL[i.group]} variant={GROUP_VARIANT[i.group] ?? 'gray'} /></td>
                  <td className="px-4 py-3 text-fg-muted whitespace-nowrap">{RECURRENCE_LABEL[i.recurrence]}</td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums whitespace-nowrap text-fg">{i.defaultValue > 0 ? formatCurrency(i.defaultValue) : <span className="font-normal text-fg-muted">—</span>}</td>
                  <td className="pl-4 pr-6 py-1.5">
                    <div className="flex items-center justify-end gap-1">
                      <button type="button" onClick={() => toggle(i)} className={cn(iconBtn, 'text-fg-muted hover:bg-surface-hover hover:text-fg')} aria-label={i.active ? 'Desativar' : 'Ativar'} title={i.active ? 'Desativar' : 'Ativar'}>{i.active ? <Eye size={15} /> : <EyeOff size={15} />}</button>
                      <button type="button" onClick={() => openEdit(i)} className={cn(iconBtn, 'text-fg-muted hover:bg-surface-hover hover:text-fg')} aria-label="Editar" title="Editar"><Pencil size={15} /></button>
                      <button type="button" onClick={() => setDeleting(i)} className={cn(iconBtn, 'text-tone-red-fg hover:bg-tone-red-bg')} aria-label="Excluir" title="Excluir"><Trash2 size={15} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollX>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Novo serviço' : 'Editar serviço'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>Cancelar</Button>
            <Button onClick={save} loading={saving}>Salvar</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Select label="Área" value={form.group} onChange={(e) => set('group', e.target.value as ServiceGroup)} options={SERVICE_GROUPS.map((g) => ({ value: g, label: SERVICE_GROUP_LABEL[g] }))} />
          <Select label="Natureza" value={form.recurrence} onChange={(e) => set('recurrence', e.target.value as ItemForm['recurrence'])} options={[{ value: 'MONTHLY', label: 'Mensal (recorrente)' }, { value: 'ONE_TIME', label: 'Único (implantação/projeto)' }]} />
          <div className="sm:col-span-2"><Input label="Nome do serviço *" value={form.name} error={errors.name} onChange={(e) => set('name', e.target.value)} /></div>
          <div className="sm:col-span-2"><Textarea label="Descrição (aparece na tabela do contrato)" rows={2} value={form.description} error={errors.description} onChange={(e) => set('description', e.target.value)} /></div>
          <Input label="Valor padrão (R$)" type="number" step="0.01" min={0} value={form.defaultValue} error={errors.defaultValue} onChange={(e) => set('defaultValue', e.target.value)} />
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        title="Excluir serviço do catálogo"
        message="Contratos já criados não mudam (eles guardam a própria cópia dos itens). Se preferir manter o histórico, desative em vez de excluir."
        confirmLabel="Excluir"
      />
    </Card>
  )
}
