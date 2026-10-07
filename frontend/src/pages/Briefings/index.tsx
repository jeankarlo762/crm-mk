import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { ArrowDown, ArrowUp, ClipboardList, Info, Pencil, Plus, Power, Trash2 } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import { Textarea } from '../../components/ui/Textarea'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import {
  BRIEFING_TYPE_LABEL, createTemplate, deleteTemplate, listTemplates, updateTemplate,
  type BriefingField, type BriefingTemplate, type BriefingType, type FieldType,
} from '../../api/onboarding.api'

const SIMPLE_TYPES: { value: FieldType; label: string }[] = [
  { value: 'TEXT', label: 'Texto curto' },
  { value: 'TEXTAREA', label: 'Texto longo' },
  { value: 'NUMBER', label: 'Número' },
  { value: 'SELECT', label: 'Escolha única' },
  { value: 'MULTISELECT', label: 'Múltipla escolha' },
  { value: 'BOOLEAN', label: 'Sim/Não' },
  { value: 'DATE', label: 'Data' },
]

const BLOCK_TYPES: Record<BriefingType, { value: FieldType; label: string }[]> = {
  CADASTRO: [{ value: 'BUSINESS_INFO', label: 'Dados da empresa e contato' }],
  CONFIGURACAO: [
    { value: 'COURTS_LIST', label: 'Quadras' },
    { value: 'BUSINESS_HOURS', label: 'Horário de funcionamento' },
    { value: 'PAYMENT_FEES', label: 'Taxas de pagamento' },
    { value: 'BAR_CATEGORIES', label: 'Categorias do bar' },
    { value: 'BAR_PRODUCTS', label: 'Produtos do bar' },
    { value: 'TIME_PERIODS', label: 'Faixas de horário' },
    { value: 'COUPONS', label: 'Cupons' },
    { value: 'USERS', label: 'Usuários e cargos' },
    { value: 'PUBLIC_SLUG', label: 'Link público' },
  ],
}

const ALL_LABELS: Record<string, string> = Object.fromEntries(
  [...SIMPLE_TYPES, ...BLOCK_TYPES.CADASTRO, ...BLOCK_TYPES.CONFIGURACAO].map((t) => [t.value, t.label]),
)
const isBlock = (t: FieldType) => !SIMPLE_TYPES.some((s) => s.value === t)
const hasOptions = (t: FieldType) => t === 'SELECT' || t === 'MULTISELECT'
const newId = () => crypto.randomUUID().slice(0, 8)

/** Pergunta em edição: opções ficam como texto (uma por linha) até salvar. */
interface DraftField { id: string; label: string; helpText: string; fieldType: FieldType; optionsText: string; required: boolean }

function toDraft(f: BriefingField): DraftField {
  return { id: f.id, label: f.label, helpText: f.helpText ?? '', fieldType: f.fieldType, optionsText: (f.options ?? []).join('\n'), required: f.required }
}

function toField(d: DraftField): BriefingField {
  const field: BriefingField = { id: d.id, label: d.label.trim(), fieldType: d.fieldType, required: d.required }
  if (d.helpText.trim()) field.helpText = d.helpText.trim()
  if (hasOptions(d.fieldType)) field.options = d.optionsText.split('\n').map((o) => o.trim()).filter(Boolean)
  return field
}

function TemplateEditor({
  open, type, template, onClose, onSaved,
}: { open: boolean; type: BriefingType; template: BriefingTemplate | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('')
  const [fields, setFields] = useState<DraftField[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(template?.name ?? '')
    setFields(template ? template.fields.map(toDraft) : [])
  }, [open, template])

  const typeOptions = [...SIMPLE_TYPES, ...BLOCK_TYPES[type]]

  const patch = (i: number, p: Partial<DraftField>) => setFields((fs) => fs.map((f, idx) => (idx === i ? { ...f, ...p } : f)))
  const move = (i: number, dir: -1 | 1) =>
    setFields((fs) => {
      const j = i + dir
      if (j < 0 || j >= fs.length) return fs
      const next = [...fs]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  const remove = (i: number) => setFields((fs) => fs.filter((_, idx) => idx !== i))
  const add = () => setFields((fs) => [...fs, { id: newId(), label: '', helpText: '', fieldType: 'TEXT', optionsText: '', required: false }])

  function changeType(i: number, t: FieldType) {
    const current = fields[i]
    const blockLabel = BLOCK_TYPES[type].find((b) => b.value === t)?.label
    const labelIsDefault = !current.label.trim() || current.label === ALL_LABELS[current.fieldType]
    patch(i, { fieldType: t, label: isBlock(t) && labelIsDefault ? blockLabel ?? current.label : current.label })
  }

  async function save() {
    if (!name.trim()) return toast.error('Informe o nome do modelo')
    if (fields.length === 0) return toast.error('Adicione ao menos uma pergunta')
    for (const [i, f] of fields.entries()) {
      if (!f.label.trim()) return toast.error(`Pergunta ${i + 1}: informe o rótulo`)
      if (hasOptions(f.fieldType) && f.optionsText.split('\n').every((o) => !o.trim())) {
        return toast.error(`Pergunta ${i + 1}: informe as opções (uma por linha)`)
      }
    }
    const blocks = fields.filter((f) => isBlock(f.fieldType)).map((f) => f.fieldType)
    const dup = blocks.find((b, i) => blocks.indexOf(b) !== i)
    if (dup) return toast.error(`O bloco "${ALL_LABELS[dup]}" só pode aparecer uma vez`)

    const payload = { name: name.trim(), fields: fields.map(toField) }
    setSaving(true)
    try {
      if (template) await updateTemplate(template.id, payload)
      else await createTemplate({ type, active: false, ...payload })
      toast.success(template ? 'Modelo atualizado' : 'Modelo criado')
      onSaved()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao salvar o modelo')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={`${template ? 'Editar' : 'Novo'} modelo de ${BRIEFING_TYPE_LABEL[type].toLowerCase()}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={() => void save()} loading={saving}>Salvar</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-hover/40 px-3 py-2 text-sm text-fg-muted">
          <Info size={16} className="mt-0.5 shrink-0" />
          Editar um modelo não altera briefings já enviados.
        </div>

        <Input label="Nome do modelo" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Briefing de configuração padrão" />

        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-fg">Perguntas ({fields.length})</h3>
          <Button size="sm" variant="secondary" onClick={add}><Plus size={14} /> Adicionar pergunta</Button>
        </div>

        {fields.length === 0 && <p className="text-sm text-fg-muted text-center py-6">Nenhuma pergunta ainda.</p>}

        {fields.map((f, i) => (
          <div key={f.id} className="rounded-xl border border-border p-3 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-fg-muted">
                Pergunta {i + 1}{isBlock(f.fieldType) && ' · bloco estruturado'}
              </span>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir"><ArrowUp size={14} /></Button>
                <Button size="sm" variant="ghost" onClick={() => move(i, 1)} disabled={i === fields.length - 1} aria-label="Descer"><ArrowDown size={14} /></Button>
                <Button size="sm" variant="ghost" onClick={() => remove(i)} aria-label="Remover pergunta"><Trash2 size={14} /></Button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Rótulo" value={f.label} onChange={(e) => patch(i, { label: e.target.value })} />
              <Select
                label="Tipo"
                value={f.fieldType}
                onChange={(e) => changeType(i, e.target.value as FieldType)}
                options={
                  typeOptions.some((t) => t.value === f.fieldType)
                    ? typeOptions
                    : [...typeOptions, { value: f.fieldType, label: ALL_LABELS[f.fieldType] ?? f.fieldType }]
                }
              />
            </div>
            <Input label="Texto de ajuda (opcional)" value={f.helpText} onChange={(e) => patch(i, { helpText: e.target.value })} />
            {hasOptions(f.fieldType) && (
              <Textarea
                label="Opções (uma por linha)"
                rows={4}
                value={f.optionsText}
                onChange={(e) => patch(i, { optionsText: e.target.value })}
              />
            )}
            <label className="flex items-center gap-2 text-sm text-fg cursor-pointer select-none">
              <input type="checkbox" className="h-4 w-4 rounded accent-orange-500" checked={f.required} onChange={(e) => patch(i, { required: e.target.checked })} />
              Obrigatória
            </label>
          </div>
        ))}
      </div>
    </Modal>
  )
}

export default function BriefingsPage() {
  const [tab, setTab] = useState<BriefingType>('CADASTRO')
  const [templates, setTemplates] = useState<BriefingTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [editor, setEditor] = useState<{ open: boolean; template: BriefingTemplate | null }>({ open: false, template: null })
  const [toDelete, setToDelete] = useState<BriefingTemplate | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setTemplates(await listTemplates())
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar os modelos')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const list = templates.filter((t) => t.type === tab)

  async function toggleActive(t: BriefingTemplate) {
    setBusyId(t.id)
    try {
      await updateTemplate(t.id, { active: !t.active })
      toast.success(t.active ? 'Modelo desativado' : 'Modelo ativado')
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao alterar o modelo')
    } finally {
      setBusyId(null)
    }
  }

  async function confirmDelete() {
    if (!toDelete) return
    setDeleting(true)
    try {
      await deleteTemplate(toDelete.id)
      toast.success('Modelo excluído')
      setToDelete(null)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir o modelo')
      setToDelete(null)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Modelos de briefing"
        subtitle="Perguntas enviadas ao cliente no cadastro e na configuração. Só um modelo fica ativo por tipo."
        action={<Button onClick={() => setEditor({ open: true, template: null })}><Plus size={16} /> Novo modelo</Button>}
      />

      <div className="flex gap-1 border-b border-border mb-4">
        {(['CADASTRO', 'CONFIGURACAO'] as BriefingType[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
              tab === t ? 'border-orange-500 text-fg' : 'border-transparent text-fg-muted hover:text-fg',
            )}
          >
            {BRIEFING_TYPE_LABEL[t]}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Spinner size="lg" className="text-orange-500" /></div>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardList size={40} />}
            title="Nenhum modelo cadastrado"
            description={`Crie um modelo de ${BRIEFING_TYPE_LABEL[tab].toLowerCase()} e ative-o para poder enviá-lo aos clientes.`}
            action={{ label: 'Novo modelo', onClick: () => setEditor({ open: true, template: null }) }}
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {list.map((t) => (
            <Card key={t.id} className="!p-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-semibold text-fg truncate">{t.name}</h3>
                  <Badge label={t.active ? 'Ativo' : 'Inativo'} variant={t.active ? 'green' : 'gray'} />
                </div>
                <p className="text-xs text-fg-muted mt-1">
                  {t.fields.length} {t.fields.length === 1 ? 'pergunta' : 'perguntas'} · atualizado em {new Date(t.updatedAt).toLocaleDateString('pt-BR')}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEditor({ open: true, template: t })}><Pencil size={14} /> Editar</Button>
                <Button size="sm" variant="secondary" loading={busyId === t.id} onClick={() => void toggleActive(t)}>
                  <Power size={14} /> {t.active ? 'Desativar' : 'Ativar'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setToDelete(t)}><Trash2 size={14} /> Excluir</Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <TemplateEditor
        open={editor.open}
        type={tab}
        template={editor.template}
        onClose={() => setEditor({ open: false, template: null })}
        onSaved={() => { setEditor({ open: false, template: null }); void load() }}
      />

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={() => void confirmDelete()}
        loading={deleting}
        title="Excluir modelo"
        message={`Excluir o modelo "${toDelete?.name ?? ''}"? Modelos já enviados a clientes não podem ser excluídos.`}
        confirmLabel="Excluir"
      />
    </>
  )
}
