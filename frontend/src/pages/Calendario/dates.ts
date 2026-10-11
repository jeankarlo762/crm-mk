// Datas do calendário: tudo é "AAAA-MM-DD" no fuso de Brasília (UTC-3 fixo, como no resto do CRM).
export const TZ = 'America/Sao_Paulo'

const utcNoon = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12))
}
const toKey = (d: Date): string => d.toISOString().slice(0, 10)

export const dayKey = (d: Date | string): string => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ })
export const todayKey = (): string => dayKey(new Date())
export const addDays = (key: string, n: number): string => toKey(new Date(utcNoon(key).getTime() + n * 86_400_000))
/** 0 = domingo. */
export const weekdayOf = (key: string): number => utcNoon(key).getUTCDay()
export const startOfDay = (key: string): Date => new Date(`${key}T00:00:00-03:00`)
export const endOfDay = (key: string): Date => new Date(`${key}T23:59:59.999-03:00`)
export const monthStart = (key: string): string => `${key.slice(0, 7)}-01`

export function addMonths(key: string, n: number): string {
  const [y, m] = key.split('-').map(Number)
  const total = y * 12 + (m - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`
}

/** 6 semanas (42 dias) começando no domingo, cobrindo o mês de `key`. */
export function monthGrid(key: string): string[] {
  const first = monthStart(key)
  const start = addDays(first, -weekdayOf(first))
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

/** Domingo a sábado da semana de `key`. */
export function weekDays(key: string): string[] {
  const start = addDays(key, -weekdayOf(key))
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export const timeOf = (d: Date | string): string =>
  new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ })

export function minutesOfDay(d: Date | string): number {
  const [h, m] = timeOf(d).split(':').map(Number)
  return h * 60 + m
}

/** "AAAA-MM-DD" + "HH:mm" (Brasília) → ISO em UTC para a API. */
export const toIso = (key: string, time: string): string => new Date(`${key}T${time}:00-03:00`).toISOString()

export const monthLabel = (key: string): string =>
  utcNoon(key).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export const dayLabel = (key: string): string =>
  utcNoon(key).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' })

export const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
