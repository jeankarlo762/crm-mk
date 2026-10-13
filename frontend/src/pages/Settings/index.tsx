import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Spinner } from '../../components/ui/Spinner'
import { GoogleCalendarCard } from '../../components/GoogleCalendarCard'
import { GoogleCalendarSettings } from './GoogleCalendarSettings'
import * as api from '../../api/commercial.api'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import type { Stage, StageKind } from '../../types'

const KIND_OPTIONS: Array<{ value: StageKind; label: string; hint: string }> = [
  { value: 'OPEN', label: 'Em andamento', hint: 'Lead ainda em negociação' },
  { value: 'WON', label: 'Ganho', hint: 'Vira cliente automaticamente' },
  { value: 'LOST', label: 'Perdido', hint: 'Exige motivo da perda' },
]

// Pílula do tipo: Em andamento céu, Ganho verde, Perdido vermelho.
const KIND_TONE: Record<StageKind, string> = {
  OPEN: 'bg-tone-sky-bg text-tone-sky-fg',
  WON: 'bg-tone-green-bg text-tone-green-fg',
  LOST: 'bg-tone-red-bg text-tone-red-fg',
}

function StageRow({
  stage, index, total, onSave, onMove, onDelete,
}: {
  stage: Stage
  index: number
  total: number
  onSave: (id: string, patch: { name?: string; color?: string; kind?: StageKind }) => void
  onMove: (index: number, dir: -1 | 1) => void
  onDelete: (stage: Stage) => void
}) {
  const [name, setName] = useState(stage.name)
  const [color, setColor] = useState(stage.color)

  // Mantém os campos em sincronia quando a lista é recarregada.
  useEffect(() => setName(stage.name), [stage.name])
  useEffect(() => setColor(stage.color), [stage.color])

  // O seletor de cor dispara a cada movimento do mouse: só salva quando para de mexer.
  useEffect(() => {
    if (color === stage.color) return
    const t = setTimeout(() => onSave(stage.id, { color }), 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color])

  return (
    <li className="flex flex-wrap items-center gap-2.5 py-2 pl-2 pr-2.5 rounded-[10px] border border-border bg-background">
      <label className="relative w-10 h-10 shrink-0 flex items-center justify-center rounded-lg cursor-pointer hover:bg-surface-hover" title="Cor da etapa">
        <span className="w-6 h-6 rounded-full border border-border" style={{ backgroundColor: color }} />
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          aria-label={`Cor da etapa ${stage.name}`}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </label>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          const trimmed = name.trim()
          if (!trimmed) setName(stage.name)
          else if (trimmed !== stage.name) onSave(stage.id, { name: trimmed })
        }}
        aria-label="Nome da etapa"
        className="flex-1 min-w-[160px] min-h-[40px] rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-fg focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-orange-400/30"
      />
      <select
        value={stage.kind}
        onChange={(e) => onSave(stage.id, { kind: e.target.value as StageKind })}
        aria-label="Tipo da etapa"
        title={KIND_OPTIONS.find((k) => k.value === stage.kind)?.hint}
        className={cn(
          'min-h-[36px] rounded-full border-0 pl-3 pr-2 py-1 text-xs italic font-semibold cursor-pointer focus:outline-none focus:ring-2 focus:ring-orange-400/30',
          KIND_TONE[stage.kind],
        )}
      >
        {KIND_OPTIONS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
      </select>
      <div className="flex items-center gap-0.5">
        <button type="button" onClick={() => onMove(index, -1)} disabled={index === 0} aria-label="Mover para cima" className="w-10 h-10 flex items-center justify-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-30 disabled:cursor-not-allowed">
          <ArrowUp size={16} />
        </button>
        <button type="button" onClick={() => onMove(index, 1)} disabled={index === total - 1} aria-label="Mover para baixo" className="w-10 h-10 flex items-center justify-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-30 disabled:cursor-not-allowed">
          <ArrowDown size={16} />
        </button>
        <button type="button" onClick={() => onDelete(stage)} aria-label="Excluir etapa" className="w-10 h-10 flex items-center justify-center rounded-lg text-fg-muted hover:bg-tone-red-bg hover:text-tone-red-fg">
          <Trash2 size={16} />
        </button>
      </div>
    </li>
  )
}

export default function SettingsPage() {
  const [stages, setStages] = useState<Stage[]>([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [deleting, setDeleting] = useState<Stage | null>(null)
  const [deletingBusy, setDeletingBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setStages(await api.listStages())
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar o funil')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function save(id: string, patch: { name?: string; color?: string; kind?: StageKind }) {
    // Atualização otimista (o seletor de cor dispara a cada movimento).
    setStages((s) => s.map((x) => (x.id === id ? { ...x, ...patch } : x)))
    try {
      await api.updateStage(id, patch)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar a etapa')
      await load()
    }
  }

  async function move(index: number, dir: -1 | 1) {
    const next = [...stages]
    const target = index + dir
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    setStages(next)
    try {
      setStages(await api.reorderStages(next.map((s) => s.id)))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível reordenar')
      await load()
    }
  }

  async function add() {
    setAdding(true)
    try {
      const created = await api.createStage({ name: 'Nova etapa', color: '#64748b', kind: 'OPEN' })
      setStages((s) => [...s, created])
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível criar a etapa')
    } finally {
      setAdding(false)
    }
  }

  async function confirmDelete() {
    if (!deleting) return
    setDeletingBusy(true)
    try {
      await api.deleteStage(deleting.id)
      toast.success('Etapa excluída')
      setDeleting(null)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir a etapa')
      setDeleting(null)
    } finally {
      setDeletingBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="Configurações" subtitle="Funil de vendas e integrações" />

      <div className="flex flex-wrap items-start gap-4">
        <Card className="flex-[3_1_520px] min-w-0 flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1 min-w-0 flex-1">
              <h2 className="text-base font-bold text-fg">Etapas do funil</h2>
              <p className="text-[13px] text-fg-muted">
                A ordem aqui é a ordem das colunas no Funil. Etapas do tipo <strong className="font-semibold text-fg">Ganho</strong> criam o cliente automaticamente
                e as do tipo <strong className="font-semibold text-fg">Perdido</strong> pedem o motivo da perda.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={add} loading={adding}><Plus size={15} /> Adicionar etapa</Button>
          </div>

          {loading ? (
            <div className="flex justify-center py-12"><Spinner size="lg" className="text-primary-500" /></div>
          ) : (
            <ol className="flex flex-col gap-2">
              {stages.map((s, i) => (
                <StageRow key={s.id} stage={s} index={i} total={stages.length} onSave={save} onMove={move} onDelete={setDeleting} />
              ))}
            </ol>
          )}
        </Card>

        <div className="flex-[2_1_380px] min-w-0 flex flex-col gap-4">
          <GoogleCalendarSettings />
          <GoogleCalendarCard />
        </div>
      </div>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        loading={deletingBusy}
        title="Excluir etapa"
        message={`Excluir a etapa "${deleting?.name}"? Só é possível se ela não tiver nenhum lead.`}
        confirmLabel="Excluir"
      />
    </>
  )
}
