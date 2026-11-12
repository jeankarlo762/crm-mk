import { describe, it, expect, vi, beforeEach } from 'vitest'

const db = vi.hoisted(() => ({
  prospect: { groupBy: vi.fn(), findMany: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
  campaignRecipient: { updateMany: vi.fn() },
  $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
}))
const sync = vi.hoisted(() => vi.fn())
vi.mock('../shared/config/database', () => ({ prisma: db }))
vi.mock('./owner-group.service', () => ({ ownerGroupIdFor: (p: string) => `tel:${p}`, syncOwnerGroups: sync }))

import { planDuplicates, removeDuplicates, compareKeep } from './prospect-duplicates.service'

const P = '+5548999123456'
const row = (o: Record<string, unknown>) => ({
  id: 'x', arenaName: 'Arena', city: 'Floripa', state: 'SC', status: 'nao_contatado', leadScore: 0, convertedLeadId: null,
  contactName: null, instagram: null, website: null, siteUrl: null, responsavel: null, area: null, notes: null, numAvaliacoes: null,
  createdAt: new Date('2026-01-01'), phoneE164: P, _count: { campaignRecipients: 0 }, ...o,
})

beforeEach(() => {
  vi.clearAllMocks()
  db.prospect.groupBy.mockResolvedValue([{ phoneE164: P }])
})

describe('plano de duplicatas', () => {
  it('fica o mais avançado no contato; os demais saem', async () => {
    db.prospect.findMany.mockResolvedValue([row({ id: 'a' }), row({ id: 'b', status: 'negociando' }), row({ id: 'c', status: 'contato_1' })])
    const { groups, totalToRemove } = await planDuplicates()
    expect(groups).toHaveLength(1)
    expect(groups[0].keep.id).toBe('b')
    expect(groups[0].remove.map((m) => m.id).sort()).toEqual(['a', 'c'])
    expect(totalToRemove).toBe(2)
    expect(groups[0].groupId).toBe(`tel:${P}`)
  })

  it('quem já virou lead tem prioridade para ficar e outro lead convertido nunca é removido', async () => {
    db.prospect.findMany.mockResolvedValue([row({ id: 'a', status: 'fechado' }), row({ id: 'b', convertedLeadId: 'L1' }), row({ id: 'c', convertedLeadId: 'L2' })])
    const { groups } = await planDuplicates()
    expect(groups[0].keep.id).not.toBe('a')
    expect(groups[0].keep.hasLead).toBe(true)
    expect(groups[0].remove.map((m) => m.id)).toEqual(['a'])
    expect(groups[0].protectedMembers).toHaveLength(1)
  })

  it('grupo em que só sobram leads convertidos não aparece (nada a remover)', async () => {
    db.prospect.findMany.mockResolvedValue([row({ id: 'a', convertedLeadId: 'L1' }), row({ id: 'b', convertedLeadId: 'L2' })])
    expect((await planDuplicates()).groups).toHaveLength(0)
  })

  it('desempate: histórico de campanha, depois cadastro mais completo, depois o mais antigo', () => {
    const base = row({ id: 'a' }) as never
    expect(compareKeep(row({ id: 'a', _count: { campaignRecipients: 2 } }) as never, base)).toBeLessThan(0)
    expect(compareKeep(row({ id: 'a', contactName: 'João', instagram: '@x' }) as never, base)).toBeLessThan(0)
    expect(compareKeep(row({ id: 'a', createdAt: new Date('2025-01-01') }) as never, base)).toBeLessThan(0)
  })
})

describe('remoção de duplicatas', () => {
  it('apaga os demais, repassa campanhas e dados ao que fica e reagrupa o telefone', async () => {
    db.prospect.findMany.mockResolvedValue([
      row({ id: 'keep', status: 'contato_2', notes: 'obs' }),
      row({ id: 'dup', arenaName: 'Arena Dup', contactName: 'Maria', instagram: '@dup' }),
    ])
    const r = await removeDuplicates()
    expect(r).toEqual({ groups: 1, removed: 1 })
    expect(db.prospect.update).toHaveBeenCalledWith({ where: { id: 'keep' }, data: expect.objectContaining({ contactName: 'Maria', instagram: '@dup', notes: expect.stringContaining('Arena Dup') }) })
    expect(db.campaignRecipient.updateMany).toHaveBeenCalledWith({ where: { prospectId: { in: ['dup'] } }, data: { prospectId: 'keep' } })
    expect(db.prospect.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['dup'] } } })
    expect(sync).toHaveBeenCalledWith([P])
  })

  it('só aplica nos grupos pedidos', async () => {
    db.prospect.findMany.mockResolvedValue([row({ id: 'a' }), row({ id: 'b' })])
    expect(await removeDuplicates(['tel:+5500000000000'])).toEqual({ groups: 0, removed: 0 })
    expect(db.prospect.deleteMany).not.toHaveBeenCalled()
  })

  it('sem duplicatas: não faz nada', async () => {
    db.prospect.groupBy.mockResolvedValue([])
    expect(await removeDuplicates()).toEqual({ groups: 0, removed: 0 })
  })
})
