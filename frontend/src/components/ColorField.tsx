import { cn } from '../utils/cn'

/** Paleta sugerida (a mesma usada como cor padrão dos usuários no servidor). */
export const COLOR_PALETTE = ['#f97316', '#0ea5e9', '#8b5cf6', '#16a34a', '#ec4899', '#eab308', '#14b8a6', '#ef4444', '#6366f1', '#84cc16']

/** Escolha de cor: bolinhas da paleta + seletor livre. */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        {COLOR_PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            aria-label={`Usar a cor ${c}`}
            aria-pressed={value.toLowerCase() === c}
            className={cn('w-7 h-7 rounded-full border-2 transition-transform hover:scale-110', value.toLowerCase() === c ? 'border-fg ring-2 ring-offset-1 ring-orange-400' : 'border-transparent')}
            style={{ backgroundColor: c }}
          />
        ))}
        <label className="inline-flex items-center gap-2 ml-1 text-xs text-fg-muted cursor-pointer">
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="w-8 h-8 p-0 border border-border rounded cursor-pointer bg-transparent" aria-label="Escolher outra cor" />
          Outra cor
        </label>
      </div>
    </div>
  )
}
