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
        'bg-surface rounded-[20px] border border-border',
        padding && 'p-6',
        className,
      )}
    >
      {children}
    </div>
  )
}

/** Título de seção dentro de um card (600, 16px). */
export function CardTitle({ children, className, aside }: { children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 mb-4', className)}>
      <h2 className="text-base font-semibold text-fg">{children}</h2>
      {aside && <span className="text-[13px] text-fg">{aside}</span>}
    </div>
  )
}
