import { describe, it, expect } from 'vitest'
import { dealBrief, dealTotal, isTerm, termLabel, TERM_OPTIONS } from './deal'

// Intl pode usar espaço sem quebra (U+00A0) entre "R$" e o valor: normaliza para comparar.
const plain = (s: string | undefined) => s?.replace(/ /g, ' ')

describe('prazos', () => {
  it('só 3, 6 e 12 meses', () => {
    expect([...TERM_OPTIONS]).toEqual([3, 6, 12])
    expect([3, 6, 12].every(isTerm)).toBe(true)
    expect([0, 1, 4, 9, 24, '6', null].some(isTerm)).toBe(false)
    expect(termLabel(6)).toBe('6 meses')
  })
})

describe('dealTotal', () => {
  it('mensal x meses + implantação, nos três cenários', () => {
    expect(dealTotal(500, 1000, 3)).toBe(2500)
    expect(dealTotal(500, 1000, 6)).toBe(4000)
    expect(dealTotal(500, 1000, 12)).toBe(7000)
  })
  it('sem prazo conta só a implantação; campos vazios (NaN/0) não quebram', () => {
    expect(dealTotal(500, 1000, null)).toBe(1000)
    expect(dealTotal(NaN, 800, 12)).toBe(800)
    expect(dealTotal(0, 0, 12)).toBe(0)
  })
  it('sem erro de ponto flutuante', () => {
    expect(dealTotal(0.1, 0.2, 3)).toBe(0.5)
    expect(dealTotal(99.99, 0, 12)).toBe(1199.88)
  })
})

describe('dealBrief', () => {
  const lead = { value: 7000, monthlyValue: 500, setupValue: 1000, termMonths: 12 }
  it('mensal + prazo e implantação', () => {
    const b = dealBrief(lead)
    expect(plain(b.main)).toBe('R$ 500,00/mês · 12 meses')
    expect(plain(b.sub)).toBe('+ R$ 1.000,00 de implantação')
  })
  it('só mensal: sem linha de implantação', () => {
    expect(dealBrief({ ...lead, setupValue: 0 }).sub).toBeUndefined()
  })
  it('só implantação', () => {
    expect(plain(dealBrief({ value: 900, monthlyValue: 0, setupValue: 900, termMonths: null }).main)).toBe('R$ 900,00 de implantação')
  })
  it('lead antigo (só o valor estimado) mostra o valor que já tinha', () => {
    expect(plain(dealBrief({ value: 800, monthlyValue: 0, setupValue: 0, termMonths: null }).main)).toBe('R$ 800,00')
  })
})
