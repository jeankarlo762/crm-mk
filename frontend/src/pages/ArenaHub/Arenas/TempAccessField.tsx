import { useState } from 'react'
import { Clock, Timer } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Select } from '../../../components/ui/Select'
import { Callout, SectionLabel } from '../components'
import { TEMP_DURATION_OPTIONS, formatExpiryLabel, hoursFromNowIso } from '../utils'

const DURATION_OPTIONS = TEMP_DURATION_OPTIONS.map((o) => ({ value: String(o.hours), label: o.label }))

/** Criação: liga/desliga o login temporário e escolhe a duração. */
export function TempAccessCreate({ enabled, hours, onEnabled, onHours }: { enabled: boolean; hours: number; onEnabled: (v: boolean) => void; onHours: (v: number) => void }) {
  return (
    <div>
      <label className="flex items-center gap-2 text-sm font-semibold text-fg cursor-pointer min-h-[36px]">
        <input type="checkbox" className="w-4 h-4 accent-primary-500" checked={enabled} onChange={(e) => onEnabled(e.target.checked)} />
        <Timer size={15} className="text-primary-500" />
        Login temporário
      </label>
      <p className="text-xs text-fg-muted mt-1 mb-3">
        Ao expirar, a arena é desativada automaticamente (o acesso é bloqueado, os dados ficam). Dá para reativar depois.
      </p>
      {enabled && (
        <div className="max-w-xs">
          <Select id="temp-create-duration" label="Duração do acesso" value={String(hours)} onChange={(e) => onHours(Number(e.target.value))} options={DURATION_OPTIONS} />
        </div>
      )}
    </div>
  )
}

/**
 * Edição: mostra a expiração atual e permite estender a partir de agora ou
 * tornar permanente. `value`: undefined = não alterar, null = permanente,
 * string ISO = nova expiração.
 */
export function TempAccessEdit({ current, value, onChange }: { current: string | null; value: string | null | undefined; onChange: (v: string | null | undefined) => void }) {
  const [hours, setHours] = useState(24)
  const effective = value === undefined ? current : value

  return (
    <div>
      <SectionLabel className="flex items-center gap-1.5"><Timer size={13} /> Login temporário</SectionLabel>
      {effective ? (
        <div className="flex flex-col gap-3">
          <Callout tone="amber" icon={<Clock size={15} />}>
            Acesso expira em <strong>{new Date(effective).toLocaleString('pt-BR')}</strong> ({formatExpiryLabel(effective)}) — a arena será desativada automaticamente (pode ser reativada depois).
          </Callout>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-40">
              <Select id="temp-edit-extend" label="Estender por" value={String(hours)} onChange={(e) => setHours(Number(e.target.value))} options={DURATION_OPTIONS} />
            </div>
            <Button type="button" variant="secondary" onClick={() => onChange(hoursFromNowIso(hours))}>Estender a partir de agora</Button>
            <Button type="button" variant="ghost" onClick={() => onChange(null)}>Tornar permanente</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-48">
            <Select id="temp-edit-set" label="Definir acesso temporário" value={String(hours)} onChange={(e) => setHours(Number(e.target.value))} options={DURATION_OPTIONS} />
          </div>
          <Button type="button" variant="secondary" onClick={() => onChange(hoursFromNowIso(hours))}>Aplicar</Button>
          {value === null && current && (
            <Button type="button" variant="ghost" onClick={() => onChange(undefined)}>Desfazer</Button>
          )}
        </div>
      )}
      {value !== undefined && <p className="text-xs text-fg-muted mt-2">A alteração vale ao salvar.</p>}
    </div>
  )
}
