import { useMemo, useState } from 'react'
import {
  DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core'
import { SiWhatsapp } from 'react-icons/si'
import { Phone } from 'lucide-react'
import { cn } from '../../../utils/cn'
import { initials } from '../../../utils/format'
import type { Lead, StatusContato } from '../../../api/lead.api'
import { ClassificationPill, CONTATO_LABEL, Highlight, OwnerGroupBadge, isMobilePhone, whatsappDigits } from './shared'

// Faixa de 3px no topo da coluna, no tom do status (tokens, funcionam no tema escuro).
const COLUMN_BAR: Record<StatusContato, string> = {
  nao_contatado: 'bg-tone-slate-solid', contato_1: 'bg-tone-sky-solid', contato_2: 'bg-tone-indigo-solid', contato_3: 'bg-tone-purple-solid', reuniao_agendada: 'bg-tone-purple-solid',
  sem_retorno: 'bg-tone-slate-solid', negociando: 'bg-tone-blue-solid', fechado: 'bg-tone-green-solid', recusado: 'bg-tone-red-solid',
}
// Colunas fixas do quadro de prospecção; os demais status só aparecem quando há leads neles (nada some do quadro).
const MAIN_STATUSES: StatusContato[] = ['nao_contatado', 'contato_1', 'contato_2', 'contato_3', 'reuniao_agendada']
const EXTRA_STATUSES: StatusContato[] = ['sem_retorno', 'negociando', 'fechado', 'recusado']
const COLUMN_LABEL: Partial<Record<StatusContato, string>> = { nao_contatado: 'Lead novo' }
const PAGE = 50 // cards renderizados por coluna antes de "mostrar mais" (a prospecção chega a milhares)

function subtitle(l: Lead): string {
  const rating = l.avaliacao != null ? `★ ${l.avaliacao.toFixed(1)} (${l.numAvaliacoes ?? 0})` : ''
  const place = [l.city, l.state].filter(Boolean).join(' - ')
  return [rating, place].filter(Boolean).join(' · ')
}

function CardView({ lead, query, checked, onToggle, dragging }: { lead: Lead; query?: string; checked?: boolean; onToggle?: () => void; dragging?: boolean }) {
  const digits = whatsappDigits(lead)
  const mobile = isMobilePhone(lead)
  return (
    <div className={cn('flex flex-col gap-2.5 rounded-[10px] border bg-surface p-3.5 shadow-card dark:shadow-none text-left transition-shadow', checked ? 'border-primary-500 ring-1 ring-primary-500' : 'border-border', dragging ? 'shadow-lg rotate-1' : 'hover:shadow-md')}>
      <div className="flex items-start gap-2">
        {onToggle && (
          <input
            type="checkbox"
            checked={!!checked}
            onChange={onToggle}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label={`Selecionar ${lead.arenaName}`}
            className="mt-0.5 w-4 h-4 rounded accent-primary-500 shrink-0 cursor-pointer"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg truncate"><Highlight text={lead.arenaName} query={query ?? ''} /></p>
          {subtitle(lead) && <p className="text-xs text-fg-muted truncate tabular-nums">{subtitle(lead)}</p>}
        </div>
        {lead.responsavelNome && (
          <span title={lead.responsavelNome} className="w-6 h-6 rounded-full bg-primary-soft text-primary-soft-fg text-[10px] italic font-bold flex items-center justify-center shrink-0">
            {initials(lead.responsavelNome)}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <ClassificationPill lead={lead} />
      </div>
      <div className="flex items-center justify-between gap-2">
        {digits && lead.whatsapp ? (
          mobile ? (
            <a
              href={`https://wa.me/${digits}`}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              title="Chamar no WhatsApp"
              className="inline-flex items-center gap-1.5 min-h-[28px] text-xs font-medium tabular-nums rounded-md px-2 py-1 bg-tone-green-bg text-tone-green-fg hover:brightness-95"
            >
              <SiWhatsapp size={12} />{lead.whatsapp}
            </a>
          ) : (
            <span title="Telefone fixo" className="inline-flex items-center gap-1.5 min-h-[28px] text-xs font-medium tabular-nums rounded-md px-2 py-1 bg-surface-hover text-fg-muted"><Phone size={12} />{lead.whatsapp}</span>
          )
        ) : (
          <span className="text-xs text-fg-muted/70">Sem telefone</span>
        )}
        <OwnerGroupBadge lead={lead} />
      </div>
    </div>
  )
}

function DraggableCard({ lead, query, checked, onToggle, onOpen, busy }: { lead: Lead; query: string; checked: boolean; onToggle: () => void; onOpen: () => void; busy: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: lead.id })
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={onOpen}
      className={cn('cursor-grab active:cursor-grabbing touch-none', (isDragging || busy) && 'opacity-40')}
    >
      <CardView lead={lead} query={query} checked={checked} onToggle={onToggle} />
    </div>
  )
}

function Column({ status, leads, query, selected, updatingId, onToggle, onOpen }: {
  status: StatusContato; leads: Lead[]; query: string; selected: Set<string>; updatingId: string | null
  onToggle: (id: string) => void; onOpen: (lead: Lead) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  const [limit, setLimit] = useState(PAGE)
  const shown = leads.slice(0, limit)
  return (
    <div className="w-72 shrink-0 flex flex-col rounded-xl bg-surface-hover overflow-hidden">
      <span aria-hidden="true" className={cn('h-[3px] shrink-0', COLUMN_BAR[status])} />
      <div className="flex items-center gap-2 px-3 pt-3">
        <h3 className="text-[13.5px] font-bold text-fg truncate">{COLUMN_LABEL[status] ?? CONTATO_LABEL[status]}</h3>
        <span className="bg-surface border border-border rounded-full px-2 text-[11.5px] font-semibold text-fg-muted tabular-nums">{leads.length}</span>
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          'flex-1 m-1.5 mt-1 rounded-[10px] p-1.5 flex flex-col gap-2.5 min-h-[140px] max-h-[calc(100vh-320px)] overflow-y-auto transition-colors',
          isOver && 'bg-primary-soft/60 ring-2 ring-primary-500',
        )}
      >
        {shown.map((l) => (
          <DraggableCard key={l.id} lead={l} query={query} checked={selected.has(l.id)} busy={updatingId === l.id} onToggle={() => onToggle(l.id)} onOpen={() => onOpen(l)} />
        ))}
        {leads.length === 0 && <p className="text-xs text-fg-muted text-center py-6 border border-dashed border-border rounded-[10px]">Arraste leads para cá</p>}
        {leads.length > limit && (
          <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="min-h-[40px] rounded-lg text-xs italic font-semibold text-fg-muted hover:text-fg hover:bg-surface transition-colors">
            Mostrar mais ({leads.length - limit})
          </button>
        )}
      </div>
    </div>
  )
}

/** Quadro por status de contato (Não contatado, Contato 1, 2, 3, ...). Arrastar o card muda o status do lead. */
export function LeadsKanban({ leads, query, selected, updatingId, onToggle, onOpen, onMove }: {
  leads: Lead[]
  query: string
  selected: Set<string>
  updatingId: string | null
  onToggle: (id: string) => void
  onOpen: (lead: Lead, focusNotes?: boolean) => void
  onMove: (lead: Lead, status: StatusContato) => void
}) {
  const [activeId, setActiveId] = useState<string | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const { columns, byStatus } = useMemo(() => {
    const all = [...MAIN_STATUSES, ...EXTRA_STATUSES]
    const map = new Map<StatusContato, Lead[]>(all.map((st) => [st, []]))
    for (const l of leads) map.get(l.status)?.push(l)
    const columns = [...MAIN_STATUSES, ...EXTRA_STATUSES.filter((st) => (map.get(st)?.length ?? 0) > 0)]
    return { columns, byStatus: map }
  }, [leads])

  function handleDragEnd(e: DragEndEvent) {
    setActiveId(null)
    if (!e.over) return
    const lead = leads.find((l) => l.id === e.active.id)
    const target = e.over.id as StatusContato
    if (!lead || !columns.includes(target) || lead.status === target) return
    onMove(lead, target)
  }

  const activeLead = activeId ? leads.find((l) => l.id === activeId) : undefined

  return (
    <DndContext sensors={sensors} onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))} onDragEnd={handleDragEnd} onDragCancel={() => setActiveId(null)}>
      <div className="overflow-x-auto pb-4">
        <div className="flex gap-3.5 min-w-max">
          {columns.map((s) => (
            <Column key={s} status={s} leads={byStatus.get(s) ?? []} query={query} selected={selected} updatingId={updatingId} onToggle={onToggle} onOpen={(l) => onOpen(l)} />
          ))}
        </div>
      </div>
      <DragOverlay>{activeLead ? <CardView lead={activeLead} dragging /> : null}</DragOverlay>
    </DndContext>
  )
}
