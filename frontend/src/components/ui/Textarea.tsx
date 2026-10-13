import { TextareaHTMLAttributes, forwardRef } from 'react'
import { cn } from '../../utils/cn'

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  error?: string
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, className, id, ...props }, ref) => {
    const textareaId = id ?? label?.toLowerCase().replace(/\s/g, '-')

    return (
      <div className="flex flex-col gap-1">
        {label && (
          <label htmlFor={textareaId} className="text-[13px] font-semibold text-fg-muted">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          rows={3}
          className={cn(
            'w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg',
            'placeholder:text-fg-muted/70 resize-none transition-colors',
            'focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-orange-400/30',
            'disabled:bg-surface-hover disabled:cursor-not-allowed',
            error && 'border-red-500 focus:border-red-500 focus:ring-red-500',
            className,
          )}
          {...props}
        />
        {error && <p className="text-xs text-tone-red-solid">{error}</p>}
      </div>
    )
  },
)

Textarea.displayName = 'Textarea'
