import { InputHTMLAttributes, forwardRef, ReactNode, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { cn } from '../../utils/cn'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  icon?: ReactNode
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, icon, className, id, type, ...props }, ref) => {
    const inputId = id ?? label?.toLowerCase().replace(/\s/g, '-')
    const isPassword = type === 'password'
    const [showPassword, setShowPassword] = useState(false)

    return (
      <div className="flex flex-col gap-1">
        {label && (
          <label htmlFor={inputId} className="text-[13px] font-semibold text-fg-muted">
            {label}
          </label>
        )}
        <div className="relative">
          {icon && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted">{icon}</div>
          )}
          <input
            ref={ref}
            id={inputId}
            type={isPassword ? (showPassword ? 'text' : 'password') : type}
            className={cn(
              'w-full min-h-[44px] rounded-lg border border-border bg-surface px-3 py-2 text-base sm:text-sm text-fg',
              'placeholder:text-fg-muted/70 transition-colors',
              'focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-orange-400/30',
              'disabled:bg-surface-hover disabled:cursor-not-allowed',
              icon ? 'pl-10' : undefined,
              isPassword ? 'pr-10' : undefined,
              error ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : undefined,
              className,
            )}
            {...props}
          />
          {isPassword && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-fg-muted hover:text-fg transition-colors"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          )}
        </div>
        {error && <p className="text-xs text-tone-red-solid">{error}</p>}
      </div>
    )
  },
)

Input.displayName = 'Input'
