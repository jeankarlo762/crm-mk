import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { CalendarCheck, ChevronLeft, ChevronRight, Plus, Video } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Segmented } from '../../components/ui/Segmented'
import { Spinner } from '../../components/ui/Spinner'
import * as calendarApi from '../../api/calendar.api'
import type { CalendarUser, GoogleStatus, Meeting } from '../../api/calendar.api'
import { useAuthStore } from '../../store/auth.store'
import { errMsg } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { safeHref } from '../../utils/safeUrl'
import {
  addDays, addMonths, dayKey, dayLabel, endOfDay, monthGrid, monthLabel, monthStart, startOfDay, timeOf, todayKey, weekDays,
} from './dates'
import { MeetingModal } from './MeetingModal'
import { MonthView, WeekView, colorOf } from './Views'

type View = 'mes' | 'semana'

function nextHalfHour(): string {
  const d = new Date(Date.now() + 30 * 60_000)
  const hhmm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' })
  const [h, m] = hhmm.split(':').map(Number)
  return `${String(Math.min(Math.max(h, 8), 20)).padStart(2, '0')}:${m < 30 ? '00' : '30'}`
}

export default function CalendarioPage() {
  const me = useAuthStore((s) => s.user)
  const canAssign = useAuthStore((s) => s.hasRole('ADMIN', 'MANAGER'))
  const [params, setParams] = useSearchParams()

  const [view, setView] = useState<View>('mes')
  const [cursor, setCursor] = useState(todayKey())
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [users, setUsers] = useState<CalendarUser[]>([])
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [google, setGoogle] = useState<GoogleStatus | null>(null)

  const [modal, setModal] = useState<{ meeting: Meeting | null; date: string; start: string } | null>(null)

  const today = todayKey()
  const days = useMemo(() => (view === 'mes' ? monthGrid(cursor) : weekDays(cursor)), [view, cursor])

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      setMeetings(await calendarApi.listMeetings({ from: startOfDay(days[0]).toISOString(), to: endOfDay(days[days.length - 1]).toISOString() }))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível carregar o calendário')
    } finally {
      setLoading(false)
    }
  }, [days])

  useEffect(() => { void load() }, [load])
  useEffect(() => { calendarApi.listCalendarUsers().then(setUsers).catch(() => undefined) }, [])
  useEffect(() => { calendarApi.googleStatus().then(setGoogle).catch(() => setGoogle(null)) }, [])

  // Retorno da autorização do Google (o backend redireciona para /calendario?google=conectado|erro).
  useEffect(() => {
    const g = params.get('google')
    if (!g) return
    if (g === 'conectado') {
      toast.success('Google Calendar conectado!')
      calendarApi.googleStatus().then(setGoogle).catch(() => undefined)
      calendarApi.listCalendarUsers().then(setUsers).catch(() => undefined)
    } else {
      toast.error(`Não foi possível conectar o Google Calendar${params.get('motivo') ? `: ${params.get('motivo')}` : ''}`)
    }
    setParams({}, { replace: true })
  }, [params, setParams])

  const visible = useMemo(() => meetings.filter((m) => !m.owner || !hidden.has(m.owner.id)), [meetings, hidden])
  const byDay = useMemo(() => {
    const map = new Map<string, Meeting[]>()
    for (const m of visible) {
      const k = dayKey(m.startsAt)
      map.set(k, [...(map.get(k) ?? []), m])
    }
    return map
  }, [visible])

  function move(dir: -1 | 1) {
    setCursor((c) => (view === 'mes' ? addMonths(c, dir) : addDays(c, dir * 7)))
  }

  function toggleUser(id: string) {
    setHidden((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  async function connectGoogle() {
    try {
      window.location.href = await calendarApi.googleConnectUrl()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível iniciar a conexão com o Google')
    }
  }

  const title = view === 'mes' ? monthLabel(cursor) : `${weekDays(cursor)[0].split('-').reverse().slice(0, 2).join('/')} a ${weekDays(cursor)[6].split('-').reverse().join('/')}`
  const month = monthStart(cursor).slice(0, 7)
  const count = visible.filter((m) => m.status !== 'CANCELLED').length
  // Painel "Hoje": só quando o dia de hoje está no intervalo já carregado.
  const todayList = days.includes(today) ? [...(byDay.get(today) ?? [])].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt)) : null

  return (
    <>
      <PageHeader
        title="Calendário"
        subtitle={
          <span className="inline-flex items-center gap-2">
            {google?.connected && <span className="w-2 h-2 rounded-full bg-tone-green-solid shrink-0" aria-hidden="true" />}
            Reuniões da equipe, sincronizadas com o Google Calendar e com link do Meet
          </span>
        }
        action={<Button onClick={() => setModal({ meeting: null, date: today, start: nextHalfHour() })}><Plus size={16} /> Nova reunião</Button>}
      />

      {google?.configured && !google.connected && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 shadow-card dark:shadow-none">
          <p className="text-sm text-fg flex items-center gap-2">
            <CalendarCheck size={16} className="text-primary-500 shrink-0" />
            Conecte o seu Google Calendar para criar o link do Meet automaticamente nas suas reuniões.
          </p>
          <Button size="sm" onClick={() => void connectGoogle()}>Conectar com o Google</Button>
        </div>
      )}
      {google && !google.configured && canAssign && (
        <p className="mb-4 text-xs text-tone-amber-fg bg-tone-amber-bg rounded-lg px-3 py-2">
          Integração com o Google ainda não configurada. As reuniões funcionam, mas sem link do Meet automático. Configure em Configurações › Google Calendar.
        </p>
      )}

      <div className="flex flex-wrap items-start gap-4">
        <Card padding={false} className="flex-[3_1_640px] min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center gap-2.5 px-4 py-3.5 border-b border-border">
            <Button variant="secondary" onClick={() => setCursor(today)}>Hoje</Button>
            <div className="flex gap-0.5">
              <button onClick={() => move(-1)} aria-label="Anterior" className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-fg hover:bg-surface-hover"><ChevronLeft size={18} /></button>
              <button onClick={() => move(1)} aria-label="Próximo" className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-fg hover:bg-surface-hover"><ChevronRight size={18} /></button>
            </div>
            <h2 className="text-xl font-extrabold text-fg capitalize">{title}</h2>
            <span className="text-[13px] text-fg-muted"><strong className="font-semibold text-fg">{count}</strong> reunião(ões)</span>
            <div className="ml-auto flex flex-wrap items-center gap-2.5">
              {users.length > 1 && (
                <div role="group" aria-label="Usuários" className="flex flex-wrap gap-1.5">
                  {users.map((u) => {
                    const off = hidden.has(u.id)
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleUser(u.id)}
                        aria-pressed={!off}
                        title={off ? 'Mostrar reuniões deste usuário' : 'Ocultar reuniões deste usuário'}
                        className={cn(
                          'inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-full border border-border bg-surface text-[12.5px] font-semibold transition-opacity',
                          off ? 'text-fg-muted opacity-50' : 'text-fg',
                        )}
                      >
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: u.color }} />
                        {u.name}
                      </button>
                    )
                  })}
                </div>
              )}
              <Segmented<View>
                ariaLabel="Visão"
                size="sm"
                value={view}
                onChange={setView}
                options={[{ value: 'mes', label: 'Mês' }, { value: 'semana', label: 'Semana' }]}
              />
            </div>
          </div>

          {loading && meetings.length === 0 ? (
            <div className="flex justify-center py-20"><Spinner size="lg" className="text-primary-500" /></div>
          ) : view === 'mes' ? (
            <MonthView
              days={days}
              month={month}
              today={today}
              byDay={byDay}
              onDay={(key) => setModal({ meeting: null, date: key, start: '09:00' })}
              onMeeting={(m) => setModal({ meeting: m, date: dayKey(m.startsAt), start: '09:00' })}
              onMore={(key) => { setCursor(key); setView('semana') }}
            />
          ) : (
            <WeekView
              days={days}
              today={today}
              byDay={byDay}
              onSlot={(key, time) => setModal({ meeting: null, date: key, start: time })}
              onMeeting={(m) => setModal({ meeting: m, date: dayKey(m.startsAt), start: '09:00' })}
            />
          )}
        </Card>

        {todayList && (
          <Card className="flex-[1_1_280px] min-w-0 flex flex-col gap-3 !p-5" >
            <div className="flex flex-col gap-0.5">
              <span className="text-xs italic font-semibold text-fg-muted capitalize">Hoje · {dayLabel(today)}</span>
              <h2 className="text-lg font-extrabold text-fg">
                {todayList.length} reunião(ões)
              </h2>
            </div>
            {todayList.length === 0 ? (
              <p className="text-sm text-fg-muted">Nenhuma reunião para hoje.</p>
            ) : (
              todayList.map((m) => (
                <article key={m.id} className={cn('flex flex-col gap-2 p-3.5 rounded-[10px] border border-border', (m.status === 'CANCELLED' || m.status === 'NO_SHOW') && 'opacity-60')}>
                  <button
                    type="button"
                    onClick={() => setModal({ meeting: m, date: dayKey(m.startsAt), start: '09:00' })}
                    className="flex flex-col gap-1.5 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/40"
                  >
                    <span className="w-full flex items-center justify-between gap-2">
                      <span className="text-[15px] italic font-extrabold text-fg tabular-nums">{timeOf(m.startsAt)}</span>
                      {m.owner && (
                        <span className="flex items-center gap-1.5 min-w-0 text-xs text-fg-muted">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: colorOf(m) }} />
                          <span className="truncate">{m.owner.name}</span>
                        </span>
                      )}
                    </span>
                    <span className={cn('text-[13.5px] font-semibold text-fg', m.status === 'CANCELLED' && 'line-through')}>{m.title}</span>
                    <span className="text-[12.5px] text-fg-muted">{m.clientName}</span>
                  </button>
                  {m.meetLink && (
                    <a
                      href={safeHref(m.meetLink)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg border border-border text-[13px] italic font-semibold text-fg hover:bg-surface-hover"
                    >
                      <Video size={15} /> Entrar no Meet
                    </a>
                  )}
                </article>
              ))
            )}
          </Card>
        )}
      </div>

      <MeetingModal
        open={!!modal}
        meeting={modal?.meeting ?? null}
        defaultDate={modal?.date ?? today}
        defaultStart={modal?.start ?? '09:00'}
        users={users}
        canAssign={canAssign}
        currentUserId={me?.id ?? ''}
        onClose={() => setModal(null)}
        onSaved={(m) => {
          // A reunião salva (nova ou editada) continua aberta, já com a mensagem pronta para copiar e enviar ao cliente.
          setModal({ meeting: m, date: dayKey(m.startsAt), start: '09:00' })
          void load(true)
        }}
        onDeleted={() => { setModal(null); void load(true) }}
      />
    </>
  )
}
