import { describe, it, expect } from 'vitest'
import { exportLeadsQuerySchema, listLeadsQuerySchema } from './lead.schema'

describe('filtro por país na lista e na exportação de leads', () => {
  it('aceita BR e PT, é opcional e recusa país desconhecido', () => {
    expect(listLeadsQuerySchema.parse({ nichoId: 'n1', pais: 'PT' }).pais).toBe('PT')
    expect(listLeadsQuerySchema.parse({ nichoId: 'n1' }).pais).toBeUndefined()
    expect(() => listLeadsQuerySchema.parse({ nichoId: 'n1', pais: 'XX' })).toThrow()
    expect(exportLeadsQuerySchema.parse({ nichoId: 'n1', format: 'csv', pais: 'BR' }).pais).toBe('BR')
  })
})
