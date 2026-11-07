import { describe, it, expect } from 'vitest'
import { assertDealTerms, dealTotal, isTerm, TERM_OPTIONS } from './deal'

describe('prazos do contrato', () => {
  it('só 3, 6 ou 12 meses são cenários válidos', () => {
    expect([...TERM_OPTIONS]).toEqual([3, 6, 12])
    for (const ok of [3, 6, 12]) expect(isTerm(ok)).toBe(true)
    for (const bad of [0, 1, 2, 4, 9, 24, -3, 3.5, '3', null, undefined, NaN]) expect(isTerm(bad)).toBe(false)
  })
})

describe('dealTotal — mensalidade x meses + implantação', () => {
  it('calcula cada cenário', () => {
    expect(dealTotal(500, 1000, 3)).toBe(2500)
    expect(dealTotal(500, 1000, 6)).toBe(4000)
    expect(dealTotal(500, 1000, 12)).toBe(7000)
  })
  it('só implantação (sem mensalidade) não depende do prazo', () => {
    expect(dealTotal(0, 1500, null)).toBe(1500)
    expect(dealTotal(0, 1500, 12)).toBe(1500)
  })
  it('sem prazo, a mensalidade não entra no total (não há horizonte)', () => {
    expect(dealTotal(500, 1000, null)).toBe(1000)
    expect(dealTotal(500, 1000, undefined)).toBe(1000)
  })
  it('arredonda em centavos, sem erro de ponto flutuante', () => {
    expect(dealTotal(0.1, 0.2, 3)).toBe(0.5)
    expect(dealTotal(99.99, 0, 12)).toBe(1199.88)
    expect(dealTotal(33.33, 0.01, 3)).toBe(100)
  })
})

describe('assertDealTerms', () => {
  it('mensalidade exige prazo válido', () => {
    expect(() => assertDealTerms(100, null)).toThrowError(/prazo/i)
    expect(() => assertDealTerms(100, undefined)).toThrowError(/prazo/i)
    expect(() => assertDealTerms(100, 5)).toThrowError(/prazo/i)
    try { assertDealTerms(100, null) } catch (e) { expect((e as { statusCode: number }).statusCode).toBe(400) }
  })
  it('sem mensalidade o prazo é opcional; com prazo válido passa', () => {
    expect(() => assertDealTerms(0, null)).not.toThrow()
    expect(() => assertDealTerms(0, 12)).not.toThrow()
    expect(() => assertDealTerms(100, 6)).not.toThrow()
  })
})

describe('dealTotal — meses grátis', () => {
  it('desconta os meses grátis das mensalidades cobradas, mantendo a implantação', () => {
    expect(dealTotal(500, 1000, 12, 2)).toBe(6000)
    expect(dealTotal(500, 1000, 3, 1)).toBe(2000)
  })
  it('meses grátis acima do prazo nunca deixam o total negativo', () => {
    expect(dealTotal(500, 1000, 3, 9)).toBe(1000)
  })
})
