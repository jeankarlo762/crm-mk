import { ReactNode } from 'react'
import { cn } from '../../utils/cn'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
}

/** Seletor segmentado (ex.: 7/30/90 dias, Mês/Semana, Tabela/Kanban). A opção ativa vira um "chip" de superfície. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className,
}: {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  size?: 'sm' | 'md'
  className?: string
}) {
  return (
    <div role="group" aria-label={ariaLabel} className={cn('inline-flex gap-0.5 p-[3px] rounded-[10px] bg-surface-hover border border-border', className)}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg italic font-semibold whitespace-nowrap transition-colors',
              size === 'sm' ? 'min-h-[32px] px-3 text-[12.5px]' : 'min-h-[36px] px-3.5 text-[13px]',
              on ? 'bg-surface text-fg shadow-card dark:shadow-none dark:ring-1 dark:ring-border' : 'text-fg-muted hover:text-fg',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
