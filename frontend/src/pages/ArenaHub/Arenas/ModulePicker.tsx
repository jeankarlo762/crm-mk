import { ALL_MODULES, toggleAdminModule, toggleOperatorModule, type ModulesConfig } from '../../../config/arenahub-modules'
import { SectionLabel } from '../components'

/** Grade de módulos do ArenaHub liberados para o admin e o operador da arena. */
export function ModulePicker({ value, onChange }: { value: ModulesConfig; onChange: (v: ModulesConfig) => void }) {
  return (
    <div>
      <SectionLabel>Módulos disponíveis</SectionLabel>
      <div className="border border-border rounded-xl overflow-hidden">
        <div className="grid grid-cols-[1fr_80px_80px] bg-background border-b border-border px-4 py-2">
          <p className="text-[11px] uppercase tracking-wider italic font-semibold text-fg-muted">Seção</p>
          <p className="text-[11px] uppercase tracking-wider italic font-semibold text-fg-muted text-center">Admin</p>
          <p className="text-[11px] uppercase tracking-wider italic font-semibold text-fg-muted text-center">Operador</p>
        </div>
        {ALL_MODULES.map((mod) => {
          const adminOn = value.admin.includes(mod.key)
          const opOn = value.operator.includes(mod.key)
          return (
            <div key={mod.key} className="grid grid-cols-[1fr_80px_80px] items-center px-4 py-2 border-b last:border-0 border-border hover:bg-surface-hover transition-colors">
              <p className="text-sm text-fg">{mod.label}</p>
              <label className="flex justify-center min-h-[32px] items-center cursor-pointer">
                <span className="sr-only">{mod.label} para o admin</span>
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-primary-500 cursor-pointer"
                  checked={adminOn}
                  onChange={(e) => onChange(toggleAdminModule(value, mod.key, e.target.checked))}
                />
              </label>
              <label className="flex justify-center min-h-[32px] items-center cursor-pointer">
                <span className="sr-only">{mod.label} para o operador</span>
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-primary-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  checked={opOn}
                  disabled={!adminOn}
                  onChange={(e) => onChange(toggleOperatorModule(value, mod.key, e.target.checked))}
                />
              </label>
            </div>
          )
        })}
      </div>
      <p className="text-xs text-fg-muted mt-1.5">O operador só pode ter acesso a módulos também liberados para o admin.</p>
    </div>
  )
}
