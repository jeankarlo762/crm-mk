import { dealBrief } from '../utils/deal'
import { cn } from '../utils/cn'

/** Condições do negócio em duas linhas: "R$ 500,00/mês · 12 meses" e "+ R$ 1.000,00 de implantação". */
export function DealBrief({ lead, className }: { lead: Parameters<typeof dealBrief>[0]; className?: string }) {
  const d = dealBrief(lead)
  return (
    <div className={cn('min-w-0', className)}>
      <p className="text-sm font-medium text-fg">{d.main}</p>
      {d.sub && <p className="text-xs text-fg-muted">{d.sub}</p>}
    </div>
  )
}
