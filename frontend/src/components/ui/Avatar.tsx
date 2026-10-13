import { cn } from '../../utils/cn'
import { initials } from '../../utils/format'

const sizes = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-7 h-7 text-[10.5px]',
  md: 'w-9 h-9 text-xs',
  lg: 'w-16 h-16 text-2xl',
}

/** Iniciais num círculo. Sem `color`, usa o vermelho suave da marca; com `color`, fundo sólido e texto branco. */
export function Avatar({ name, color, size = 'sm', className }: { name: string; color?: string | null; size?: keyof typeof sizes; className?: string }) {
  return (
    <span
      title={name}
      className={cn(
        'rounded-full flex items-center justify-center italic font-bold shrink-0',
        sizes[size],
        color ? 'text-white' : 'bg-primary-soft text-primary-soft-fg',
        className,
      )}
      style={color ? { backgroundColor: color } : undefined}
    >
      {initials(name)}
    </span>
  )
}
