import { useMemo } from 'react'
import { cn } from '../../utils/cn'
import type { Meeting } from '../../api/calendar.api'
import { WEEKDAY_SHORT, dayKey, dayLabel, minutesOfDay, timeOf } from './dates'

const NO_OWNER_COLOR = '#64748b'
export const colorOf = (m: Meeting): string => m.owner?.color ?? NO_OWNER_COLOR
const inactive = (m: Meeting) => m.status === 'CANCELLED' || m.status === 'NO_SHOW'

// ── Mês ──────────────────────────────────────────────────────────────────────

export function MonthView({ days, month, today, byDay, onDay, onMeeting, onMore }: {
  days: string[]
  month: string // "AAAA-MM"
  today: string
  byDay: Map<string, Meeting[]>
  onDay: (key: string) => void
  onMeeting: (m: Meeting) => void
  onMore: (key: string) => void
}) {
  return (
    <div className="scroll-x overflow-x-auto">
      <div className="min-w-[700px]">
        <div className="grid grid-cols-7 bg-background border-b border-border">
          {WEEKDAY_SHORT.map((d) => <div key={d} className="px-3 py-2.5 text-[11px] italic font-semibold uppercase tracking-wider text-fg-muted">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {days.map((key) => {
            const list = byDay.get(key) ?? []
            const inMonth = key.startsWith(month)
            const isToday = key === today
            return (
              <div
                key={key}
                onClick={() => onDay(key)}
                className={cn(
                  'min-h-[124px] flex flex-col gap-1 p-2 border-b border-r border-border cursor-pointer hover:bg-surface-hover/60 [&:nth-child(7n)]:border-r-0',
                  !inMonth && 'bg-background',
                )}
              >
                <span
                  aria-current={isToday ? 'date' : undefined}
                  className={cn(
                    'self-start min-w-[26px] h-[26px] px-1.5 flex items-center justify-center rounded-full text-[12.5px] italic font-bold tabular-nums',
                    isToday ? 'bg-primary-500 text-white' : inMonth ? 'text-fg' : 'text-fg-muted/60',
                  )}
                >
                  {Number(key.slice(8))}
                </span>
                {list.slice(0, 3).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onMeeting(m) }}
                    title={`${timeOf(m.startsAt)} · ${m.title} · ${m.clientName}${m.owner ? ` · ${m.owner.name}` : ''}`}
                    className={cn(
                      'w-full flex items-stretch gap-1.5 rounded-md bg-surface-hover hover:bg-border/60 px-1.5 py-1 text-left text-[11.5px] leading-snug text-fg overflow-hidden',
                      inactive(m) && 'opacity-50',
                    )}
                  >
                    <span className="w-[3px] rounded-sm shrink-0" style={{ backgroundColor: colorOf(m) }} aria-hidden="true" />
                    <span className={cn('truncate', inactive(m) && 'line-through')}>
                      <strong className="font-bold tabular-nums">{timeOf(m.startsAt)}</strong> {m.clientName}
                    </span>
                  </button>
                ))}
                {list.length > 3 && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); onMore(key) }} className="text-[11.5px] italic font-semibold text-fg-muted hover:text-fg text-left px-1.5">
                    +{list.length - 3} mais
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ── Semana ───────────────────────────────────────────────────────────────────

const FIRST_HOUR = 7
const LAST_HOUR = 21 // exclusivo: a grade vai até 21:00
const HOUR_PX = 52
const HOURS = Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => FIRST_HOUR + i)

interface Placed { m: Meeting; col: number; cols: number }

/** Reuniões que se sobrepõem ficam lado a lado (colunas dentro do mesmo grupo de sobreposição). */
export function layoutDay(list: Meeting[]): Placed[] {
  const sorted = [...list].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt))
  const out: Placed[] = []
  let cluster: Placed[] = []
  let clusterEnd = 0
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1))
    cluster.forEach((p) => { p.cols = cols })
    out.push(...cluster)
    cluster = []
  }
  for (const m of sorted) {
    const s = +new Date(m.startsAt)
    const e = +new Date(m.endsAt)
    if (cluster.length && s >= clusterEnd) flush()
    const used = new Set(cluster.filter((p) => +new Date(p.m.endsAt) > s).map((p) => p.col))
    let col = 0
    while (used.has(col)) col++
    cluster.push({ m, col, cols: 1 })
    clusterEnd = Math.max(clusterEnd, e)
  }
  flush()
  return out
}

export function WeekView({ days, today, byDay, onSlot, onMeeting }: {
  days: string[]
  today: string
  byDay: Map<string, Meeting[]>
  onSlot: (key: string, time: string) => void
  onMeeting: (m: Meeting) => void
}) {
  const placed = useMemo(() => new Map(days.map((d) => [d, layoutDay(byDay.get(d) ?? [])])), [days, byDay])
  return (
    <div className="scroll-x overflow-auto max-h-[calc(100vh-300px)]">
      <div className="min-w-[760px]">
        <div className="grid grid-cols-[56px_repeat(7,1fr)] sticky top-0 z-10 bg-background border-b border-border text-[11.5px] italic font-semibold text-fg-muted">
          <div />
          {days.map((d) => (
            <div key={d} className="px-2 py-2 flex justify-center">
              <span
                aria-current={d === today ? 'date' : undefined}
                className={cn('capitalize rounded-full px-2.5 py-0.5', d === today && 'bg-primary-500 text-white')}
              >
                {dayLabel(d)}
              </span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-[56px_repeat(7,1fr)]">
          <div>
            {HOURS.map((h) => (
              <div key={h} style={{ height: HOUR_PX }} className="text-[11px] text-fg-muted text-right pr-2 -mt-2 pt-0">{String(h).padStart(2, '0')}:00</div>
            ))}
          </div>
          {days.map((d) => (
            <div
              key={d}
              className={cn('relative border-l border-border', d === today && 'bg-primary-soft/30')}
              style={{ height: HOURS.length * HOUR_PX }}
              onClick={(e) => {
                const y = e.clientY - e.currentTarget.getBoundingClientRect().top
                const mins = Math.floor((y / HOUR_PX) * 60 / 30) * 30 + FIRST_HOUR * 60
                onSlot(d, `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`)
              }}
            >
              {HOURS.map((h, i) => <div key={h} className="absolute left-0 right-0 border-t border-border/60" style={{ top: i * HOUR_PX }} />)}
              {(placed.get(d) ?? []).map(({ m, col, cols }) => {
                const startMin = Math.max(minutesOfDay(m.startsAt), FIRST_HOUR * 60)
                const endMin = Math.min(Math.max(minutesOfDay(m.endsAt), startMin + 20), LAST_HOUR * 60)
                if (dayKey(m.startsAt) !== d) return null
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onMeeting(m) }}
                    title={`${timeOf(m.startsAt)}–${timeOf(m.endsAt)} · ${m.title} · ${m.clientName}${m.owner ? ` · ${m.owner.name}` : ''}`}
                    className={cn('absolute rounded-md border border-border bg-surface pl-2 pr-1.5 py-1 text-left text-fg text-[11px] leading-tight overflow-hidden shadow-card dark:shadow-none hover:bg-surface-hover', inactive(m) && 'opacity-50')}
                    style={{
                      top: ((startMin - FIRST_HOUR * 60) / 60) * HOUR_PX,
                      height: Math.max(((endMin - startMin) / 60) * HOUR_PX - 2, 22),
                      left: `calc(${(col / cols) * 100}% + 2px)`,
                      width: `calc(${100 / cols}% - 4px)`,
                      borderLeft: `3px solid ${colorOf(m)}`,
                    }}
                  >
                    <p className={cn('font-semibold truncate', inactive(m) && 'line-through')}>{timeOf(m.startsAt)} {m.clientName}</p>
                    <p className="truncate text-fg-muted">{m.title}</p>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
