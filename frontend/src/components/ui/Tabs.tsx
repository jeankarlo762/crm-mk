import { ReactNode } from 'react'
import { cn } from '../../utils/cn'

export interface TabItem<T extends string> {
  value: T
  label: ReactNode
  /** Contador opcional mostrado numa pílula ao lado do rótulo. */
  count?: ReactNode
}

/** Abas no padrão Pulso: controle segmentado em pílula; a aba ativa inverte (texto sobre a cor do texto). */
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
    <div role="tablist" aria-label={ariaLabel} className={cn('flex w-fit max-w-full gap-0.5 p-1 overflow-x-auto rounded-[22px] bg-surface border border-border', className)}>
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
              'flex items-center gap-2 min-h-[36px] px-3.5 rounded-full text-[13px] whitespace-nowrap transition-colors',
              on ? 'bg-fg text-background font-semibold' : 'text-fg font-medium hover:bg-surface-hover',
            )}
          >
            {t.label}
            {t.count !== undefined && (
              <span className={cn('text-[12px] font-semibold', on ? 'opacity-70' : 'text-fg-muted')}>{t.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
