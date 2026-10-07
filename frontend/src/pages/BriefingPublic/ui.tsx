// Componentes simples e autocontidos da página pública (tema claro fixo,
// independente do tema escuro do CRM).
import { ReactNode, ButtonHTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { Loader2 } from 'lucide-react'

const CONTROL =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base sm:text-sm text-gray-900 placeholder:text-gray-400 ' +
  'transition-colors focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-400 disabled:bg-gray-50'

function join(...c: (string | undefined | false)[]) { return c.filter(Boolean).join(' ') }

export function ErrorText({ children }: { children: ReactNode }) {
  return <p role="alert" data-field-error="true" className="text-xs text-red-600">{children}</p>
}

export function WarnText({ children }: { children: ReactNode }) {
  return <p className="text-xs text-amber-700">{children}</p>
}

export function Input({ label, error, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }) {
  return (
    <div className="flex flex-col gap-1 min-w-0">
      {label && <label className="text-sm font-medium text-gray-700">{label}</label>}
      <input className={join(CONTROL, error && 'border-red-500', className)} aria-invalid={error ? true : undefined} {...props} />
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  )
}

export function Textarea({ label, className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  return (
    <div className="flex flex-col gap-1">
      {label && <label className="text-sm font-medium text-gray-700">{label}</label>}
      <textarea className={join(CONTROL, 'resize-none', className)} {...props} />
    </div>
  )
}

export function Select({ label, options, placeholder, className, error, ...props }:
  SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string; options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <div className="flex flex-col gap-1 min-w-0">
      {label && <label className="text-sm font-medium text-gray-700">{label}</label>}
      <select className={join(CONTROL, error && 'border-red-500', className)} aria-invalid={error ? true : undefined} {...props}>
        {placeholder && <option value="" disabled>{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  )
}

export function Button({ variant = 'primary', size = 'md', loading, disabled, className, children, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary'; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
      disabled={disabled || loading}
      className={join(
        'inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors',
        size === 'sm' ? 'px-3 py-1.5' : 'px-4 py-2.5',
        'focus:outline-none focus:ring-2 focus:ring-orange-400 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed',
        variant === 'primary' ? 'bg-orange-500 text-white hover:bg-orange-600' : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50',
        className,
      )}
      {...props}
    >
      {loading && <Loader2 size={16} className="animate-spin" />}
      {children}
    </button>
  )
}
