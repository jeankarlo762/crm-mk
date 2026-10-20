import { ReactNode } from 'react'
import { cn } from '../../utils/cn'

type StatTone = 'default' | 'green' | 'red' | 'amber'

const valueTone: Record<StatTone, string> = {
  default: 'text-fg',
  green: 'text-tone-green-fg',
  red: 'text-tone-red-fg',
  amber: 'text-tone-amber-fg',
}

/**
 * Grade de indicadores no padrão do redesenho: células coladas (1px de divisória),
 * rótulo pequeno, número grande em itálico 800 e uma dica opcional. Sem ícones coloridos.
 */
export function StatGrid({ children, className, min = 170 }: { children: ReactNode; className?: string; min?: number }) {
  return (
    <div
      className={cn('grid gap-px bg-border border border-border rounded-xl overflow-hidden shadow-card dark:shadow-none', className)}
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))` }}
    >
      {children}
    </div>
  )
}

export function Stat({ label, value, hint, tone = 'default', icon }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: StatTone; icon?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 p-[18px] bg-surface min-w-0">
      <span className="flex items-center gap-1.5 text-[12.5px] text-fg-muted">
        {icon && <span className="shrink-0 opacity-80" aria-hidden="true">{icon}</span>}
        <span className="truncate">{label}</span>
      </span>
      <span className={cn('text-2xl italic font-extrabold tracking-tight truncate', valueTone[tone])}>{value}</span>
      {hint && <span className="text-xs text-fg-muted truncate">{hint}</span>}
    </div>
  )
}

/** Indicador clicável que funciona como filtro (ex.: cards de status da Prospecção/Contratos). */
export function FilterStat({ label, value, active, onClick, dotClassName }: { label: ReactNode; value: ReactNode; active: boolean; onClick: () => void; dotClassName?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        // min-w-0 + w-full: o card ocupa a coluna do grid e nunca a ultrapassa (rótulo longo quebra a linha em vez de invadir o vizinho).
        'flex flex-col items-start gap-1.5 min-w-0 w-full h-full px-4 py-3.5 rounded-xl border bg-surface text-left shadow-card dark:shadow-none transition-colors',
        active ? 'border-primary-500 ring-1 ring-primary-500' : 'border-border hover:border-orange-300',
      )}
    >
      <span className="flex items-start gap-1.5 max-w-full text-[12.5px] leading-snug font-semibold text-fg-muted">
        {dotClassName && <span className={cn('w-2 h-2 mt-[5px] rounded-full shrink-0', dotClassName)} />}
        <span className="min-w-0 break-words">{label}</span>
      </span>
      <span className="text-[26px] leading-none italic font-extrabold text-fg">{value}</span>
    </button>
  )
}
