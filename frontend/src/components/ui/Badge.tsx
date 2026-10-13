import { cn } from '../../utils/cn'

type Variant = 'green' | 'red' | 'sky' | 'yellow' | 'gray' | 'purple' | 'orange' | 'teal'

// Badges em pílula: fundo claro do tom + texto escuro do mesmo tom (tokens, então funcionam no tema escuro).
const variants: Record<Variant, string> = {
  green: 'bg-tone-green-bg text-tone-green-fg',
  red: 'bg-tone-red-bg text-tone-red-fg',
  sky: 'bg-tone-sky-bg text-tone-sky-fg',
  yellow: 'bg-tone-amber-bg text-tone-amber-fg',
  gray: 'bg-tone-gray-bg text-tone-gray-fg',
  purple: 'bg-tone-purple-bg text-tone-purple-fg',
  orange: 'bg-tone-orange-bg text-tone-orange-fg',
  teal: 'bg-tone-sky-bg text-tone-sky-fg',
}

const STATUS_VARIANTS: Record<string, Variant> = {
  CONFIRMED:   'green',
  CANCELLED:   'red',
  COMPLETED:   'sky',
  NO_SHOW:     'gray',
  PENDING:     'yellow',
  PAID:        'green',
  REFUNDED:    'purple',
  DRAFT:       'gray',
  OPEN:        'sky',
  IN_PROGRESS: 'orange',
  FINISHED:    'green',
  active:      'green',
  inactive:    'gray',
}

interface BadgeProps {
  label: string
  status?: string
  variant?: Variant
  className?: string
}

export function Badge({ label, status, variant, className }: BadgeProps) {
  const resolvedVariant = variant ?? (status ? STATUS_VARIANTS[status] ?? 'gray' : 'gray')
  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold italic whitespace-nowrap',
        variants[resolvedVariant],
        className,
      )}
    >
      {label}
    </span>
  )
}
