import { ReactNode } from 'react'
import { cn } from '../../utils/cn'

export interface TabItem<T extends string> {
  value: T
  label: ReactNode
  /** Contador opcional mostrado numa pílula ao lado do rótulo. */
  count?: ReactNode
}

/** Abas com sublinhado vermelho MK de 2px (identidade Grupo MK: texto itálico, ativo em cor de texto). */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  items: TabItem<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  className?: string
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className={cn('flex gap-1 overflow-x-auto border-b border-border', className)}>
      {items.map((t) => {
        const on = t.value === value
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.value)}
            className={cn(
              'flex items-center gap-2 min-h-[44px] px-3.5 -mb-px border-b-2 text-sm italic font-semibold whitespace-nowrap transition-colors',
              on ? 'border-primary-500 text-fg' : 'border-transparent text-fg-muted hover:text-fg',
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span className="px-2 py-px rounded-full bg-surface-hover text-[11.5px] not-italic font-semibold text-fg-muted">{t.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
