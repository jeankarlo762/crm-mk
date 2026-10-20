import { describe, it, expect } from 'vitest'
import {
  ALL_MODULES, DEFAULT_MODULES_CONFIG, parseModulesConfig, serializeModulesConfig, toggleAdminModule, toggleOperatorModule,
} from './arenahub-modules'

describe('módulos do ArenaHub', () => {
  it('sem configuração salva usa o padrão', () => {
    expect(parseModulesConfig(null)).toEqual(DEFAULT_MODULES_CONFIG)
    expect(parseModulesConfig('')).toEqual(DEFAULT_MODULES_CONFIG)
    expect(parseModulesConfig('{json quebrado')).toEqual(DEFAULT_MODULES_CONFIG)
  })

  it('grava exatamente { admin, operator, known } com todos os módulos atuais em known', () => {
    const raw = serializeModulesConfig({ admin: ['courts'], operator: ['courts'] })
    expect(JSON.parse(raw)).toEqual({ admin: ['courts'], operator: ['courts'], known: ALL_MODULES.map((m) => m.key) })
    expect(Object.keys(JSON.parse(raw))).toEqual(['admin', 'operator', 'known'])
  })

  it('configuração antiga (sem known) ganha os módulos novos ligados para o admin', () => {
    const parsed = parseModulesConfig(JSON.stringify({ admin: ['courts'], operator: [] }))
    expect(parsed.admin).toEqual(['courts', 'marketing', 'landingpage'])
  })

  it('módulo conhecido que foi desligado continua desligado', () => {
    const raw = serializeModulesConfig({ admin: ['courts'], operator: [] })
    expect(parseModulesConfig(raw).admin).toEqual(['courts'])
  })

  it('tirar um módulo do admin tira também do operador', () => {
    const next = toggleAdminModule({ admin: ['courts', 'bar'], operator: ['courts', 'bar'] }, 'bar', false)
    expect(next).toEqual({ admin: ['courts'], operator: ['courts'] })
    expect(toggleOperatorModule(next, 'courts', false)).toEqual({ admin: ['courts'], operator: [] })
  })
})
