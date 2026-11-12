import { describe, it, expect, vi, beforeEach } from 'vitest'
import Fastify from 'fastify'

const svc = vi.hoisted(() => ({
  MAX_DOCUMENT_BYTES: 10 * 1024 * 1024,
  attachSignedContract: vi.fn(),
  getSignedContractFile: vi.fn(),
  listCustomerDocuments: vi.fn(),
  uploadCustomerDocument: vi.fn(),
  getDocumentFile: vi.fn(),
  removeDocument: vi.fn(),
}))
vi.mock('../services/customer-document.service', () => svc)
vi.mock('../shared/http/auth', () => ({
  authenticate: async (req: { user?: unknown }) => { req.user = { id: 'u1', role: 'MANAGER' } },
  requireRole: () => async () => undefined,
}))

import { documentRoutes } from './documents.routes'

async function app() {
  const a = Fastify()
  await a.register(documentRoutes, { prefix: '/api/documents' })
  return a
}

function multipartBody(filename: string, content: Buffer) {
  const boundary = '----testboundary'
  const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/pdf\r\n\r\n`)
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`)
  return { payload: Buffer.concat([head, content, tail]), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } }
}

const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(50, 7)])

beforeEach(() => { vi.clearAllMocks() })

describe('rotas de documentos', () => {
  it('anexa o contrato assinado: lê o arquivo, repassa nome/conteúdo e as opções da query', async () => {
    svc.attachSignedContract.mockResolvedValue({ document: { id: 'd1' }, contract: { id: 'k1' } })
    const a = await app()
    const { payload, headers } = multipartBody('assinado.pdf', pdf)
    const res = await a.inject({ method: 'POST', url: '/api/documents/contracts/k1/signed?markSigned=false&customerId=c7', payload, headers })
    expect(res.statusCode).toBe(201)
    const [id, file, userId, opts] = svc.attachSignedContract.mock.calls[0]
    expect(id).toBe('k1')
    expect(file.filename).toBe('assinado.pdf')
    expect(Buffer.compare(file.buffer, pdf)).toBe(0)
    expect(userId).toBe('u1')
    expect(opts).toEqual({ markAsSigned: false, customerId: 'c7' })
  })

  it('por padrão dá baixa no contrato (markSigned=true)', async () => {
    svc.attachSignedContract.mockResolvedValue({})
    const a = await app()
    const { payload, headers } = multipartBody('x.pdf', pdf)
    await a.inject({ method: 'POST', url: '/api/documents/contracts/k1/signed', payload, headers })
    expect(svc.attachSignedContract.mock.calls[0][3]).toEqual({ markAsSigned: true, customerId: undefined })
  })

  it('sem arquivo: 400', async () => {
    const a = await app()
    const res = await a.inject({ method: 'POST', url: '/api/documents/contracts/k1/signed', payload: '{}', headers: { 'content-type': 'application/json' } })
    expect(res.statusCode).toBeGreaterThanOrEqual(400)
    expect(svc.attachSignedContract).not.toHaveBeenCalled()
  })

  it('download: tipo fixo, anexo, nosniff, sem cache e nome codificado', async () => {
    svc.getSignedContractFile.mockResolvedValue({ fileName: 'Contrato João.pdf', mimeType: 'application/pdf', data: pdf })
    const a = await app()
    const res = await a.inject({ method: 'GET', url: '/api/documents/contracts/k1/signed' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('application/pdf')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['cache-control']).toBe('private, no-store')
    expect(res.headers['content-disposition']).toContain('attachment;')
    expect(res.headers['content-disposition']).toContain(encodeURIComponent('Contrato João.pdf'))
    expect(Buffer.compare(res.rawPayload, pdf)).toBe(0)
  })

  it('lista, envia e apaga documentos do cliente', async () => {
    svc.listCustomerDocuments.mockResolvedValue([{ id: 'd1' }])
    svc.uploadCustomerDocument.mockResolvedValue({ id: 'd2' })
    svc.removeDocument.mockResolvedValue(undefined)
    const a = await app()
    expect((await a.inject({ method: 'GET', url: '/api/documents/customers/c1' })).json()).toEqual([{ id: 'd1' }])
    const { payload, headers } = multipartBody('rg.pdf', pdf)
    expect((await a.inject({ method: 'POST', url: '/api/documents/customers/c1', payload, headers })).statusCode).toBe(201)
    expect(svc.uploadCustomerDocument.mock.calls[0][0]).toBe('c1')
    expect((await a.inject({ method: 'DELETE', url: '/api/documents/d1' })).statusCode).toBe(200)
    expect(svc.removeDocument).toHaveBeenCalledWith('d1', 'u1')
  })
})
