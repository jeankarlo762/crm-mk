import { describe, it, expect } from 'vitest'
import { addDays, addMonths, dayKey, minutesOfDay, monthGrid, monthStart, timeOf, toIso, weekDays, weekdayOf } from './dates'

describe('datas do calendário (Brasília)', () => {
  it('soma dias e meses atravessando virada de mês/ano', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-01')
    expect(addMonths('2026-01-10', -1)).toBe('2025-12-01')
    expect(monthStart('2026-10-17')).toBe('2026-10-01')
  })

  it('grade do mês: 42 dias começando no domingo e cobrindo o mês inteiro', () => {
    const g = monthGrid('2026-10-17') // 1º de outubro de 2026 é quinta-feira
    expect(g).toHaveLength(42)
    expect(weekdayOf(g[0])).toBe(0)
    expect(g[0]).toBe('2026-09-27')
    expect(g).toContain('2026-10-31')
  })

  it('semana: domingo a sábado', () => {
    const w = weekDays('2026-10-14') // quarta
    expect(w[0]).toBe('2026-10-11')
    expect(w[6]).toBe('2026-10-17')
  })

  it('converte data+hora de Brasília para UTC e volta, inclusive perto da meia-noite', () => {
    expect(toIso('2026-10-12', '14:30')).toBe('2026-10-12T17:30:00.000Z')
    expect(timeOf('2026-10-12T17:30:00.000Z')).toBe('14:30')
    expect(minutesOfDay('2026-10-12T17:30:00.000Z')).toBe(14 * 60 + 30)
    // 23:30 em Brasília já é 02:30 UTC do dia seguinte, mas o dia do evento continua o de Brasília.
    expect(dayKey(toIso('2026-10-12', '23:30'))).toBe('2026-10-12')
  })
})
