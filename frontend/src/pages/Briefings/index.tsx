import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { ArrowDown, ArrowUp, ClipboardList, Info, Pencil, Plus, Power, Trash2, X } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import { Tabs } from '../../components/ui/Tabs'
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

/** Editor do modelo: painel à direita da lista (antes era um modal). Mesmo estado, validações e chamadas. */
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

  if (!open) return null

  return (
    <section aria-label="Editar modelo" className="bg-surface border border-border rounded-xl shadow-card dark:shadow-none p-5 sm:p-6 flex flex-col gap-[18px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex flex-col gap-1">
          <h2 className="text-lg font-extrabold text-fg leading-snug">{`${template ? 'Editar' : 'Novo'} modelo de ${BRIEFING_TYPE_LABEL[type].toLowerCase()}`}</h2>
          <p className="flex items-center gap-1.5 text-[13px] text-fg-muted">
            <Info size={14} className="shrink-0" />
            Editar um modelo não altera briefings já enviados.
          </p>
        </div>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Fechar editor" className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-50"><X size={18} /></button>
      </div>

      <Input label="Nome do modelo" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Briefing de configuração padrão" />

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="text-base font-bold text-fg">Perguntas ({fields.length})</h3>
        <Button variant="secondary" onClick={add}><Plus size={14} /> Adicionar pergunta</Button>
      </div>

      {fields.length === 0 && <p className="text-sm text-fg-muted text-center py-6 rounded-[10px] border border-dashed border-border">Nenhuma pergunta ainda.</p>}

      <ol className="flex flex-col gap-2">
        {fields.map((f, i) => (
          <li key={f.id} className="rounded-[10px] border border-border bg-background p-3 sm:p-3.5 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span className="w-[26px] h-[26px] rounded-lg bg-surface border border-border flex items-center justify-center text-xs italic font-bold text-fg shrink-0">{i + 1}</span>
              <div className="flex-1 min-w-0 flex flex-col">
                <span className="text-[13.5px] font-semibold text-fg truncate">{f.label.trim() || `Pergunta ${i + 1}`}</span>
                <span className="text-xs text-fg-muted">{ALL_LABELS[f.fieldType] ?? f.fieldType}{isBlock(f.fieldType) && ' · bloco estruturado'}</span>
              </div>
              {f.required && <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-primary-soft text-primary-soft-fg text-[11px] italic font-semibold">Obrigatória</span>}
              <div className="flex items-center gap-0.5 shrink-0">
                <Button size="sm" variant="ghost" className="!px-2" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir"><ArrowUp size={14} /></Button>
                <Button size="sm" variant="ghost" className="!px-2" onClick={() => move(i, 1)} disabled={i === fields.length - 1} aria-label="Descer"><ArrowDown size={14} /></Button>
                <Button size="sm" variant="ghost" className="!px-2" onClick={() => remove(i)} aria-label="Remover pergunta"><Trash2 size={14} /></Button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
            <label className="flex items-center gap-2 min-h-[32px] text-sm text-fg cursor-pointer select-none">
              <input type="checkbox" className="h-4 w-4 rounded accent-primary-500" checked={f.required} onChange={(e) => patch(i, { required: e.target.checked })} />
              Obrigatória
            </label>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap justify-end gap-2.5 pt-4 border-t border-border">
        <Button variant="secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
        <Button onClick={() => void save()} loading={saving}>Salvar modelo</Button>
      </div>
    </section>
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
  const listRef = useRef<HTMLElement>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  // Incrementa a cada abertura pedida pelo usuário — dispara a rolagem até o editor.
  const [openNonce, setOpenNonce] = useState(0)

  function openEditor(template: BriefingTemplate | null) {
    setEditor({ open: true, template })
    setOpenNonce((n) => n + 1)
  }

  // No celular a lista e o editor ficam empilhados (flex-wrap) e o editor abre lá
  // embaixo, fora da vista. Só rola quando o editor está ABAIXO da lista; no
  // desktop (lado a lado) nada acontece.
  useEffect(() => {
    if (!openNonce) return
    const editorEl = editorRef.current
    const listEl = listRef.current
    if (!editorEl || !listEl) return
    const stacked = editorEl.getBoundingClientRect().top >= listEl.getBoundingClientRect().bottom - 1
    if (!stacked) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    editorEl.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }, [openNonce])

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
  const tabLabel = BRIEFING_TYPE_LABEL[tab as BriefingType]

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
        subtitle="Perguntas enviadas ao cliente no cadastro e na configuração. Só um modelo fica em uso por tipo."
        action={<Button onClick={() => openEditor(null)}><Plus size={16} /> Novo modelo</Button>}
      />

      <Tabs<BriefingType>
        ariaLabel="Tipo de briefing"
        className="mb-5"
        value={tab}
        onChange={(t) => { setTab(t); setEditor({ open: false, template: null }) }}
        items={(['CADASTRO', 'CONFIGURACAO'] as BriefingType[]).map((t) => ({
          value: t,
          label: BRIEFING_TYPE_LABEL[t],
          count: loading ? undefined : templates.filter((x) => x.type === t).length,
        }))}
      />

      {loading ? (
        <div className="flex justify-center py-16"><Spinner size="lg" className="text-primary-500" /></div>
      ) : (
        <div className="flex flex-wrap gap-4 items-start">
          <section ref={listRef} aria-label="Modelos" className="flex-[1_1_300px] min-w-0 flex flex-col gap-2.5">
            {list.length === 0 ? (
              <Card>
                <EmptyState
                  icon={<ClipboardList size={40} />}
                  title="Nenhum modelo cadastrado"
                  description={`Crie um modelo de ${tabLabel.toLowerCase()} e ative-o para poder enviá-lo aos clientes.`}
                  action={{ label: 'Novo modelo', onClick: () => openEditor(null) }}
                />
              </Card>
            ) : (
              list.map((t: BriefingTemplate) => {
                const selected = editor.open && editor.template?.id === t.id
                return (
                  <div
                    key={t.id}
                    className={cn(
                      'bg-surface border rounded-xl shadow-card dark:shadow-none flex flex-col transition-colors',
                      selected ? 'border-primary-500 ring-1 ring-primary-500' : 'border-border hover:border-fg-muted/40',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => openEditor(t)}
                      aria-pressed={selected}
                      className="text-left flex flex-col gap-2.5 px-[18px] pt-4 pb-3 rounded-t-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="text-[14.5px] italic font-bold text-fg break-words min-w-0">{t.name}</span>
                        <span className={cn(
                          'shrink-0 px-2.5 py-0.5 rounded-full text-[11px] italic font-semibold whitespace-nowrap',
                          t.active ? 'bg-tone-green-bg text-tone-green-fg' : 'bg-tone-gray-bg text-tone-gray-fg',
                        )}>
                          {t.active ? 'Em uso' : 'Inativo'}
                        </span>
                      </span>
                      <span className="text-[12.5px] text-fg-muted">
                        {tabLabel} · {t.fields.length} {t.fields.length === 1 ? 'pergunta' : 'perguntas'} · atualizado em {new Date(t.updatedAt).toLocaleDateString('pt-BR')}
                      </span>
                    </button>
                    <div className="flex flex-wrap gap-1.5 px-3.5 pb-3.5">
                      <Button size="sm" variant="secondary" onClick={() => openEditor(t)}><Pencil size={14} /> Editar</Button>
                      <Button size="sm" variant="secondary" loading={busyId === t.id} onClick={() => void toggleActive(t)}>
                        <Power size={14} /> {t.active ? 'Desativar' : 'Ativar'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setToDelete(t)}><Trash2 size={14} /> Excluir</Button>
                    </div>
                  </div>
                )
              })
            )}
          </section>

          <div ref={editorRef} className="flex-[2.4_1_560px] min-w-0 scroll-mt-[72px] lg:scroll-mt-4">
            {editor.open ? (
              <TemplateEditor
                open={editor.open}
                type={tab}
                template={editor.template}
                onClose={() => setEditor({ open: false, template: null })}
                onSaved={() => { setEditor({ open: false, template: null }); void load() }}
              />
            ) : (
              <div className="rounded-xl border border-dashed border-border px-6 py-14 flex flex-col items-center gap-3 text-center">
                <ClipboardList size={32} className="text-fg-muted" />
                <p className="text-sm font-semibold text-fg">Selecione um modelo para editar as perguntas</p>
                <p className="text-[13px] text-fg-muted max-w-sm">Ou crie um novo modelo de {tabLabel.toLowerCase()}.</p>
                <Button variant="secondary" onClick={() => openEditor(null)}><Plus size={16} /> Novo modelo</Button>
              </div>
            )}
          </div>
        </div>
      )}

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
