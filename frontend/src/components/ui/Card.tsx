import { ReactNode } from 'react'
import { cn } from '../../utils/cn'

interface CardProps {
  children: ReactNode
  className?: string
  padding?: boolean
}

export function Card({ children, className, padding = true }: CardProps) {
  return (
    <div
      className={cn(
        'bg-surface rounded-xl border border-border shadow-card dark:shadow-none',
        padding && 'p-6',
        className,
      )}
    >
      {children}
    </div>
  )
}

/** Título de seção dentro de um card (itálico 700, 16px). */
export function CardTitle({ children, className, aside }: { children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 mb-4', className)}>
      <h2 className="text-base font-bold text-fg">{children}</h2>
      {aside && <span className="text-xs text-fg-muted">{aside}</span>}
    </div>
  )
}
