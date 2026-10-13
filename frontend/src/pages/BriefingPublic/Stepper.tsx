import { Check } from 'lucide-react'
import type { SaveStatus } from './useDraftSaver'

function cn(...c: (string | false | undefined)[]) { return c.filter(Boolean).join(' ') }

export function SaveIndicator({ status }: { status: SaveStatus }) {
  let text = ''
  let cls = 'text-gray-400'
  if (status.kind === 'saving') text = 'Salvando...'
  else if (status.kind === 'saved') text = `Salvo automaticamente às ${status.at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
  else if (status.kind === 'error') { text = 'Não foi possível salvar (tentando de novo)'; cls = 'text-red-600' }
  return <p aria-live="polite" className={cn('text-xs min-h-[1rem]', cls)}>{text}</p>
}

interface StepperProps {
  titles: string[]
  current: number
  maxVisited: number
  errorSteps: Set<number>
  status: SaveStatus
  onSelect: (index: number) => void
}

export function Stepper({ titles, current, maxVisited, errorSteps, status, onSelect }: StepperProps) {
  const pct = Math.round(((current + 1) / titles.length) * 100)
  return (
    <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-gray-200">
      <div className="max-w-xl mx-auto px-4 pt-3 pb-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <p className="text-sm text-gray-700"><span className="italic font-bold text-primary-500">Etapa {current + 1} de {titles.length}</span> · <span className="font-semibold text-gray-900">{titles[current]}</span></p>
          <SaveIndicator status={status} />
        </div>
        <div
          className="mt-2.5 h-1.5 rounded-full bg-gray-200 overflow-hidden"
          role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Progresso do briefing"
        >
          <div className="h-full rounded-full bg-primary-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <nav aria-label="Etapas do briefing" className="mt-2.5 -mx-4 px-4 overflow-x-auto">
          <ol className="flex gap-1.5 w-max pb-1">
            {titles.map((title, i) => {
              const visited = i <= maxVisited
              const active = i === current
              const hasError = errorSteps.has(i)
              return (
                <li key={title}>
                  <button
                    type="button"
                    disabled={!visited}
                    onClick={() => onSelect(i)}
                    aria-current={active ? 'step' : undefined}
                    aria-label={`Etapa ${i + 1}: ${title}${hasError ? ', com pendências' : ''}`}
                    className={cn(
                      'flex items-center gap-1.5 min-h-[36px] rounded-full border pl-1.5 pr-3 text-xs italic font-semibold whitespace-nowrap transition-colors',
                      'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
                      active ? 'bg-primary-500 border-primary-500 text-white'
                        : hasError ? 'bg-red-50 border-red-300 text-red-700'
                        : visited ? 'bg-white border-gray-300 text-gray-700 hover:border-gray-400'
                        : 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed',
                    )}
                  >
                    <span className={cn(
                      'w-6 h-6 rounded-full flex items-center justify-center text-[11px] not-italic font-bold shrink-0',
                      active ? 'bg-white/20 text-white'
                        : hasError ? 'bg-red-100 text-red-700'
                        : visited && i < current ? 'bg-green-100 text-green-700'
                        : visited ? 'bg-gray-100 text-gray-700'
                        : 'bg-gray-200 text-gray-400',
                    )}>
                      {visited && !active && !hasError && i < current ? <Check size={12} strokeWidth={3} /> : i + 1}
                    </span>
                    {title}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>
      </div>
    </div>
  )
}
