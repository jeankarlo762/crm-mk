import { useEffect, useState, type ReactNode } from 'react'
import { PlugZap } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Card } from '../../components/ui/Card'
import { Spinner } from '../../components/ui/Spinner'
import { Badge } from '../../components/ui/Badge'
import { cn } from '../../utils/cn'
import * as arenahubApi from '../../api/arenahub.api'
import { errMsg } from '../../utils/apiError'
import { formatBRLInput, parseBRLInput } from './utils'

// Status da integração: depois que deu "configurado" uma vez, não precisa
// perguntar de novo a cada troca de tela.
let configuredCache = false

type GateState = { kind: 'loading' } | { kind: 'ok' } | { kind: 'off'; message: string } | { kind: 'error'; message: string }

/**
 * Casca de toda tela do módulo ArenaHub: cabeçalho padrão do CRM e, antes de
 * montar o conteúdo, confere se a integração com o ArenaHub está configurada
 * no backend. Sem integração, mostra o aviso no lugar da tela.
 */
export function ArenaHubPage({ title, subtitle, action, children }: { title: string; subtitle?: ReactNode; action?: ReactNode; children: ReactNode }) {
  const [state, setState] = useState<GateState>(configuredCache ? { kind: 'ok' } : { kind: 'loading' })

  useEffect(() => {
    if (configuredCache) return
    let cancelled = false
    arenahubApi
      .getStatus()
      .then((s) => {
        if (cancelled) return
        if (s.configured) {
          configuredCache = true
          setState({ kind: 'ok' })
        } else {
          setState({ kind: 'off', message: s.message })
        }
      })
      .catch((err) => {
        if (!cancelled) setState({ kind: 'error', message: errMsg(err) ?? 'Não foi possível verificar a integração com o ArenaHub.' })
      })
    return () => { cancelled = true }
  }, [])

  return (
    <>
      <PageHeader title={title} subtitle={subtitle} action={state.kind === 'ok' ? action : undefined} />
      {state.kind === 'loading' && <LoadingBlock />}
      {(state.kind === 'off' || state.kind === 'error') && (
        <Card className="max-w-2xl">
          <div className="flex items-start gap-4">
            <span className="w-10 h-10 rounded-lg bg-tone-amber-bg text-tone-amber-fg flex items-center justify-center shrink-0">
              <PlugZap size={20} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-fg">
                {state.kind === 'off' ? 'Integração com o ArenaHub não configurada' : 'ArenaHub indisponível'}
              </h2>
              <p className="text-sm text-fg-muted mt-1">{state.message}</p>
            </div>
          </div>
        </Card>
      )}
      {state.kind === 'ok' && children}
    </>
  )
}

export function LoadingBlock({ label = 'Carregando...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16">
      <Spinner className="text-primary-500" />
      <span className="text-sm text-fg-muted">{label}</span>
    </div>
  )
}

export function ActiveBadge({ active, on = 'Ativo', off = 'Inativo' }: { active: boolean; on?: string; off?: string }) {
  return <Badge label={active ? on : off} variant={active ? 'green' : 'red'} />
}

/** Rótulo de seção dentro de modais/painéis (caixa alta, pequeno). */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-[11px] uppercase tracking-wider italic font-semibold text-fg-muted mb-3', className)}>{children}</p>
}

/** Caixa de aviso colorida (âmbar = atenção, azul = informação). */
export function Callout({ tone = 'amber', icon, children }: { tone?: 'amber' | 'sky' | 'red'; icon?: ReactNode; children: ReactNode }) {
  const tones = {
    amber: 'bg-tone-amber-bg text-tone-amber-fg',
    sky: 'bg-tone-sky-bg text-tone-sky-fg',
    red: 'bg-tone-red-bg text-tone-red-fg',
  }
  return (
    <div className={cn('rounded-xl px-4 py-3 flex items-start gap-3 text-sm', tones[tone])}>
      {icon && <span className="shrink-0 mt-0.5">{icon}</span>}
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/** Campo de moeda com máscara (R$ 1.234,56). */
export function MoneyInput({ label, value, onChange, error, id }: { label: string; value: number; onChange: (v: number) => void; error?: string; id: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[13px] font-semibold text-fg-muted">{label}</label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">R$</span>
        <input
          id={id}
          inputMode="numeric"
          value={formatBRLInput(value)}
          onChange={(e) => onChange(parseBRLInput(e.target.value))}
          className={cn(
            'w-full min-h-[44px] rounded-lg border border-border bg-surface pl-9 pr-3 py-2 text-base sm:text-sm text-fg',
            'focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-orange-400/30',
            error && 'border-red-500',
          )}
          placeholder="0,00"
        />
      </div>
      {error && <p className="text-xs text-tone-red-solid">{error}</p>}
    </div>
  )
}

/** Botão compacto de ação em linha de tabela/cartão. */
export function RowAction({ children, onClick, tone = 'default', disabled, title }: { children: ReactNode; onClick: () => void; tone?: 'default' | 'danger' | 'success'; disabled?: boolean; title?: string }) {
  const tones = {
    default: 'text-fg-muted hover:text-fg hover:bg-surface-hover',
    danger: 'text-tone-red-fg hover:bg-tone-red-bg',
    success: 'text-tone-green-fg hover:bg-tone-green-bg',
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={cn('inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] px-2.5 rounded-lg text-[13px] italic font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed', tones[tone])}
    >
      {children}
    </button>
  )
}
