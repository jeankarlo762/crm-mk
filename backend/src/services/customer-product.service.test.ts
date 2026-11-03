import { describe, expect, it } from 'vitest'
import { catalogIndex, resolveProductLine, type ProductInput } from './customer-product.service'

const catalog = catalogIndex([
  { name: 'ArenaHub — plataforma de gestão de quadras', group: 'MK_ARENA' },
  { name: 'MK Core — desenvolvimento de sistema sob medida', group: 'MK_CORE' },
  { name: 'Gestão de tráfego', group: 'MK_GROWTH' },
])

const base: ProductInput = { name: 'Cliente', productLine: null, arenahubTenantId: null, contracts: [], lead: null }
const item = (name: string) => ({ name, recurrence: 'MONTHLY', value: 100 })

describe('resolveProductLine', () => {
  it('produto definido à mão sempre vence', () => {
    expect(resolveProductLine({ ...base, name: 'Arena X', arenahubTenantId: 't1', productLine: 'MK_CORE' }, catalog)).toBe('MK_CORE')
  })

  it('arena criada no ArenaHub é MK Arena', () => {
    expect(resolveProductLine({ ...base, arenahubTenantId: 't1' }, catalog)).toBe('MK_ARENA')
  })

  it('usa o grupo do catálogo pelos itens do contrato', () => {
    expect(resolveProductLine({ ...base, name: 'V8 Scale', contracts: [{ status: 'SIGNED', items: [item('Gestão de tráfego')] }] }, catalog)).toBe('MK_GROWTH')
    expect(resolveProductLine({ ...base, contracts: [{ status: 'SIGNED', items: [item('Gestão de tráfego'), item('ArenaHub — plataforma de gestão de quadras')] }] }, catalog)).toBe('MK_ARENA')
  })

  it('cai no prefixo do nome quando o item não está no catálogo', () => {
    expect(resolveProductLine({ ...base, contracts: [{ status: 'DRAFT', items: [item('MK Core — app próprio')] }] }, catalog)).toBe('MK_CORE')
  })

  it('ignora contratos cancelados', () => {
    expect(resolveProductLine({ ...base, contracts: [{ status: 'CANCELLED', items: [item('ArenaHub — plataforma de gestão de quadras')] }] }, catalog)).toBeNull()
  })

  it('segmento do lead ou nome falando de arena contam como MK Arena', () => {
    expect(resolveProductLine({ ...base, lead: { segment: 'Arenas esportivas' } }, catalog)).toBe('MK_ARENA')
    expect(resolveProductLine({ ...base, name: 'Arena Tribo' }, catalog)).toBe('MK_ARENA')
  })

  it('sem nenhum sinal fica sem produto (fora do ArenaHub)', () => {
    expect(resolveProductLine({ ...base, name: 'Alluvie Clínica Veterinária' }, catalog)).toBeNull()
    expect(resolveProductLine({ ...base, name: 'V8 Scale' }, catalog)).toBeNull()
  })
})
