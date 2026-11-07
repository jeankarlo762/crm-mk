import { formatCurrency } from './format'

// Condições comerciais de um negócio: mensalidade, implantação e prazo do contrato (3, 6 ou 12 meses).
// Espelha backend/src/utils/deal.ts — o servidor é quem manda; aqui é só para mostrar o total na hora.

export const TERM_OPTIONS = [3, 6, 12] as const
export type Term = (typeof TERM_OPTIONS)[number]

export function isTerm(n: unknown): n is Term {
  return typeof n === 'number' && (TERM_OPTIONS as readonly number[]).includes(n)
}

export const termLabel = (n: number) => `${n} meses`

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** Meses efetivamente cobrados: prazo menos os meses gratuitos. */
export function billedMonths(termMonths: number | null | undefined, freeMonths = 0): number {
  return Math.max(0, (termMonths ?? 0) - Math.max(0, freeMonths || 0))
}

/** Total do contrato: mensalidade x meses cobrados (prazo − meses grátis) + implantação. */
export function dealTotal(monthlyValue: number, setupValue: number, termMonths: number | null | undefined, freeMonths = 0): number {
  return round2((monthlyValue || 0) * billedMonths(termMonths, freeMonths) + (setupValue || 0))
}

interface DealLike {
  value: number
  monthlyValue: number
  setupValue: number
  termMonths: number | null
}

/**
 * Resumo curto das condições para listas e cartões. Lead antigo (só tinha o "valor estimado", sem as condições
 * novas) cai no valor que já tinha, sem detalhar.
 */
export function dealBrief(lead: DealLike): { main: string; sub?: string } {
  if (lead.monthlyValue > 0) {
    return {
      main: `${formatCurrency(lead.monthlyValue)}/mês${lead.termMonths ? ` · ${lead.termMonths} meses` : ''}`,
      sub: lead.setupValue > 0 ? `+ ${formatCurrency(lead.setupValue)} de implantação` : undefined,
    }
  }
  if (lead.setupValue > 0) return { main: `${formatCurrency(lead.setupValue)} de implantação` }
  return { main: formatCurrency(lead.value) }
}
