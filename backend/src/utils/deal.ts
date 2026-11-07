import { httpError } from './errors'

// Condições comerciais de um negócio (lead/proposta): mensalidade, implantação e prazo do contrato.
// O prazo é sempre um dos cenários oferecidos: 3, 6 ou 12 meses.

export const TERM_OPTIONS = [3, 6, 12] as const
export type Term = (typeof TERM_OPTIONS)[number]

export function isTerm(n: unknown): n is Term {
  return typeof n === 'number' && (TERM_OPTIONS as readonly number[]).includes(n)
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** Meses efetivamente cobrados: prazo menos os meses gratuitos (nunca negativo). */
export function billedMonths(termMonths: number | null | undefined, freeMonths = 0): number {
  return Math.max(0, (termMonths ?? 0) - Math.max(0, freeMonths))
}

/** Total do contrato: mensalidade x meses cobrados (prazo − meses grátis) + implantação. Sem prazo, só conta a implantação. */
export function dealTotal(monthlyValue: number, setupValue: number, termMonths: number | null | undefined, freeMonths = 0): number {
  return round2(monthlyValue * billedMonths(termMonths, freeMonths) + setupValue)
}

/** Mensalidade sem prazo não tem horizonte: o total do contrato ficaria indefinido. */
export function assertDealTerms(monthlyValue: number, termMonths: number | null | undefined): void {
  if (monthlyValue > 0 && !isTerm(termMonths)) {
    throw httpError(400, 'Informe o prazo do contrato (3, 6 ou 12 meses) quando houver valor mensal')
  }
}
