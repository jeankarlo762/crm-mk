import { InputHTMLAttributes, forwardRef } from 'react'
import { Search } from 'lucide-react'
import { cn } from '../../utils/cn'

interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Classe do contêiner (largura). O `className` vai para o próprio input. */
  wrapperClassName?: string
}

/** Campo de busca padrão (Pulso: em pílula): ícone de lupa, 44px de altura, foco vermelho MK. Sempre passe `aria-label` ou `placeholder`. */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(({ wrapperClassName, className, ...props }, ref) => (
  <div className={cn('relative', wrapperClassName)}>
    <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-fg-muted pointer-events-none" aria-hidden="true" />
    <input
      ref={ref}
      type="search"
      aria-label={props['aria-label'] ?? props.placeholder}
      className={cn(
        'w-full min-h-[44px] rounded-full border border-border bg-surface pl-10 pr-4 py-2 text-base sm:text-sm text-fg',
        'placeholder:text-fg-muted/70 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-orange-400/30',
        className,
      )}
      {...props}
    />
  </div>
))

SearchInput.displayName = 'SearchInput'
