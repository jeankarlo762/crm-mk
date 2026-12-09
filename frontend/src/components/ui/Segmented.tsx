import { ReactNode } from 'react'
import { cn } from '../../utils/cn'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
}

/** Seletor segmentado (ex.: 7/30/90 dias, Mês/Semana, Tabela/Kanban). Pulso: controle em pílula; a opção ativa inverte (texto sobre a cor do texto). */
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
    <div role="group" aria-label={ariaLabel} className={cn('inline-flex gap-0.5 p-1 rounded-full bg-surface border border-border', className)}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-full whitespace-nowrap transition-colors',
              size === 'sm' ? 'min-h-[30px] px-3 text-[12.5px]' : 'min-h-[34px] px-3.5 text-[13px]',
              on ? 'bg-fg text-background font-semibold' : 'text-fg font-medium hover:bg-surface-hover',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
