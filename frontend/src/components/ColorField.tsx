import { cn } from '../utils/cn'

/** Paleta sugerida (a mesma usada como cor padrão dos usuários no servidor). */
export const COLOR_PALETTE = ['#f97316', '#0ea5e9', '#8b5cf6', '#16a34a', '#ec4899', '#eab308', '#14b8a6', '#ef4444', '#6366f1', '#84cc16']

/** Escolha de cor: bolinhas da paleta + seletor livre. */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const custom = !COLOR_PALETTE.includes(value.toLowerCase())
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold text-fg-muted">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        {COLOR_PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            aria-label={`Usar a cor ${c}`}
            aria-pressed={value.toLowerCase() === c}
            className={cn(
              'w-10 h-10 rounded-full border-[3px] shadow-[inset_0_0_0_3px_rgb(var(--surface))] transition-transform hover:scale-105',
              value.toLowerCase() === c ? 'border-fg' : 'border-transparent',
            )}
            style={{ backgroundColor: c }}
          />
        ))}
        <label className="inline-flex items-center gap-2 ml-1 min-h-[40px] text-xs italic font-semibold text-fg-muted hover:text-fg cursor-pointer">
          <span
            className={cn(
              'relative w-10 h-10 rounded-full border-[3px] shadow-[inset_0_0_0_3px_rgb(var(--surface))] flex items-center justify-center',
              custom ? 'border-fg' : 'border-dashed border-border',
            )}
            style={custom ? { backgroundColor: value } : undefined}
          >
            <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" aria-label="Escolher outra cor" />
          </span>
          Outra cor
        </label>
      </div>
    </div>
  )
}
