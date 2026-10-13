import { ButtonHTMLAttributes, forwardRef } from 'react'
import { cn } from '../../utils/cn'
import { Spinner } from './Spinner'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
type Size = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
}

// Identidade Grupo MK: texto do botão em Montserrat itálico 600; primário em vermelho MK.
const variants: Record<Variant, string> = {
  primary: 'bg-primary-500 text-white hover:bg-primary-600 active:bg-primary-700 focus-visible:ring-orange-400',
  secondary: 'bg-surface text-fg border border-border hover:bg-surface-hover focus-visible:ring-border',
  danger: 'bg-tone-red-solid text-white hover:brightness-110 focus-visible:ring-tone-red-solid',
  ghost: 'text-fg-muted hover:bg-surface-hover hover:text-fg focus-visible:ring-border',
}

const sizes: Record<Size, string> = {
  sm: 'min-h-[36px] px-3 text-[13px]',
  md: 'min-h-[40px] px-4 text-sm',
  lg: 'min-h-[48px] px-6 text-base',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, disabled, className, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-lg italic font-semibold transition-colors',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-background',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      >
        {loading && <Spinner size="sm" />}
        {children}
      </button>
    )
  },
)

Button.displayName = 'Button'
