// Utilitários do módulo ArenaHub (sem componentes, para o fast-refresh do Vite).

/** "expira em 3d" / "expirado há 2h" para o login temporário de uma arena. */
export function formatExpiryLabel(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now()
  const past = diffMs <= 0
  const diffMin = Math.round(Math.abs(diffMs) / 60000)
  const unit = diffMin < 60
    ? `${diffMin} min`
    : diffMin < 60 * 24
      ? `${Math.round(diffMin / 60)}h`
      : `${Math.round(diffMin / (60 * 24))}d`
  return past ? `expirado há ${unit}` : `expira em ${unit}`
}

/** Valor numérico → "1.234,56" para o campo de moeda com máscara. */
export function formatBRLInput(value: number | string | undefined | null): string {
  const n = Number(value ?? 0)
  return (isNaN(n) ? 0 : n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** Texto digitado no campo de moeda → número (os dígitos são centavos). */
export function parseBRLInput(str: string): number {
  const digits = str.replace(/\D/g, '')
  return digits ? Number(digits) / 100 : 0
}

// Duração oferecida ao criar/estender um acesso temporário. Ao expirar, o
// agendador do ArenaHub desativa a arena (bloqueia o acesso) — não apaga nada;
// pode ser reativada depois pelo botão "Ativar" ou tornada permanente.
export const TEMP_DURATION_OPTIONS = [
  { label: '1 hora', hours: 1 },
  { label: '6 horas', hours: 6 },
  { label: '12 horas', hours: 12 },
  { label: '1 dia', hours: 24 },
  { label: '3 dias', hours: 72 },
  { label: '7 dias', hours: 168 },
  { label: '15 dias', hours: 360 },
  { label: '30 dias', hours: 720 },
]

export function hoursFromNowIso(hours: number): string {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()
}

/** Mesma normalização que o ArenaHub aplica ao slug do link público de agendamento. */
export function normalizeSlug(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-')
}

/**
 * Link público de agendamento da arena. O endereço do app ArenaHub vem de
 * VITE_ARENAHUB_URL; sem ele, mostramos só o caminho (/agendamento/<slug>).
 */
export function bookingUrl(slug: string): string {
  const base = (import.meta.env.VITE_ARENAHUB_URL as string | undefined)?.replace(/\/+$/, '') ?? ''
  return `${base}/agendamento/${slug}`
}

export function hasArenaHubAppUrl(): boolean {
  return !!import.meta.env.VITE_ARENAHUB_URL
}

export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR')
}
