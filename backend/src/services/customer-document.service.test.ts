import { describe, it, expect, vi, beforeEach } from 'vitest'

const db = vi.hoisted(() => ({
  customer: { findUnique: vi.fn(), findFirst: vi.fn() },
  customerDocument: { create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
  contract: { update: vi.fn() },
}))
const contracts = vi.hoisted(() => ({ getContract: vi.fn(), markSigned: vi.fn(), serialize: vi.fn((c: unknown) => c) }))
vi.mock('../shared/config/database', () => ({ prisma: db }))
vi.mock('./contract.service', () => contracts)

import { MAX_DOCUMENT_BYTES, attachSignedContract, detectFileType, getSignedContractFile, safeFileName, storeDocument, uploadCustomerDocument } from './customer-document.service'

const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(100, 1)])
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)])
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])
const exe = Buffer.from('MZ\x90\x00 não é documento')

const contract = (o: Record<string, unknown> = {}) => ({ id: 'k1', customerId: 'c1', leadId: null, status: 'SENT', ...o })

beforeEach(() => {
  vi.clearAllMocks()
  db.customerDocument.create.mockImplementation(async ({ data }) => ({ id: 'd1', ...data, data: undefined }))
  db.customer.findUnique.mockResolvedValue({ id: 'c1' })
  contracts.getContract.mockResolvedValue(contract())
})

describe('tipo do arquivo pelo conteúdo', () => {
  it('reconhece PDF e imagens e recusa o resto, mesmo com extensão enganosa', () => {
    expect(detectFileType(pdf)?.mime).toBe('application/pdf')
    expect(detectFileType(png)?.ext).toBe('png')
    expect(detectFileType(jpg)?.ext).toBe('jpg')
    expect(detectFileType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(4)]))?.ext).toBe('webp')
    expect(detectFileType(exe)).toBeNull()
    expect(detectFileType(Buffer.from('<script>alert(1)</script>'))).toBeNull()
    expect(detectFileType(Buffer.alloc(0))).toBeNull()
  })

  it('nome seguro: sem caminho nem caracteres perigosos, extensão do tipo real', () => {
    expect(safeFileName('../../etc/passwd.exe', 'pdf')).toBe('passwd.pdf')
    expect(safeFileName('C:\\Users\\x\\Contrato "final" <1>.docx', 'pdf')).toBe('Contrato final 1.pdf')
    expect(safeFileName('', 'png')).toBe('documento.png')
    expect(safeFileName(undefined, 'jpg')).toBe('documento.jpg')
    expect(safeFileName('a'.repeat(300) + '.pdf', 'pdf').length).toBeLessThanOrEqual(124)
  })
})

describe('guardar documento', () => {
  it('guarda com o tipo detectado (não o informado), tamanho e quem enviou', async () => {
    const doc = await storeDocument({ customerId: 'c1', kind: 'OTHER', file: { filename: 'foto.exe', buffer: png }, userId: 'u1' })
    expect(db.customerDocument.create.mock.calls[0][0].data).toMatchObject({ customerId: 'c1', mimeType: 'image/png', fileName: 'foto.png', size: png.length, uploadedById: 'u1', kind: 'OTHER' })
    expect(doc.id).toBe('d1')
  })

  it('recusa arquivo vazio, de formato não aceito e acima de 10 MB', async () => {
    await expect(storeDocument({ customerId: 'c1', kind: 'OTHER', file: { buffer: Buffer.alloc(0) }, userId: 'u' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(storeDocument({ customerId: 'c1', kind: 'OTHER', file: { filename: 'x.pdf', buffer: exe }, userId: 'u' })).rejects.toMatchObject({ statusCode: 400 })
    const big = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(MAX_DOCUMENT_BYTES)])
    await expect(storeDocument({ customerId: 'c1', kind: 'OTHER', file: { filename: 'x.pdf', buffer: big }, userId: 'u' })).rejects.toMatchObject({ statusCode: 413 })
    expect(db.customerDocument.create).not.toHaveBeenCalled()
  })

  it('documento avulso exige cliente existente', async () => {
    db.customer.findUnique.mockResolvedValue(null)
    await expect(uploadCustomerDocument('x', { buffer: pdf }, 'u1')).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('anexar contrato assinado', () => {
  it('guarda no cliente do contrato, liga ao contrato e dá baixa', async () => {
    const out = await attachSignedContract('k1', { filename: 'assinado.pdf', buffer: pdf }, 'u1', { markAsSigned: true })
    expect(db.customerDocument.create.mock.calls[0][0].data).toMatchObject({ customerId: 'c1', contractId: 'k1', kind: 'SIGNED_CONTRACT' })
    expect(contracts.markSigned).toHaveBeenCalledWith('k1', 'u1')
    expect(out.document.id).toBe('d1')
  })

  it('sem dar baixa (markAsSigned=false) ou se já está assinado: não mexe no status', async () => {
    await attachSignedContract('k1', { buffer: pdf }, 'u1', { markAsSigned: false })
    expect(contracts.markSigned).not.toHaveBeenCalled()
    contracts.getContract.mockResolvedValue(contract({ status: 'SIGNED' }))
    await attachSignedContract('k1', { buffer: pdf }, 'u1', { markAsSigned: true })
    expect(contracts.markSigned).not.toHaveBeenCalled()
  })

  it('contrato sem cliente: usa o cliente do lead; sem nenhum, pede para escolher', async () => {
    contracts.getContract.mockResolvedValue(contract({ customerId: null, leadId: 'L1' }))
    db.customer.findFirst.mockResolvedValue({ id: 'c9' })
    await attachSignedContract('k1', { buffer: pdf }, 'u1', { markAsSigned: false })
    expect(db.customerDocument.create.mock.calls[0][0].data.customerId).toBe('c9')
    expect(db.contract.update).toHaveBeenCalledWith({ where: { id: 'k1' }, data: { customerId: 'c9' } })

    db.customer.findFirst.mockResolvedValue(null)
    await expect(attachSignedContract('k1', { buffer: pdf }, 'u1', { markAsSigned: false })).rejects.toMatchObject({ statusCode: 400 })
    // escolhido na tela:
    await attachSignedContract('k1', { buffer: pdf }, 'u1', { markAsSigned: false, customerId: 'c1' })
    expect(db.customerDocument.create.mock.calls.at(-1)?.[0].data.customerId).toBe('c1')
  })

  it('contrato cancelado não recebe documento; arquivo inválido não altera o contrato', async () => {
    contracts.getContract.mockResolvedValue(contract({ status: 'CANCELLED' }))
    await expect(attachSignedContract('k1', { buffer: pdf }, 'u1', { markAsSigned: true })).rejects.toMatchObject({ statusCode: 409 })
    contracts.getContract.mockResolvedValue(contract())
    await expect(attachSignedContract('k1', { buffer: exe }, 'u1', { markAsSigned: true })).rejects.toMatchObject({ statusCode: 400 })
    expect(contracts.markSigned).not.toHaveBeenCalled()
  })

  it('download do assinado: 404 quando não há documento', async () => {
    db.customerDocument.findFirst.mockResolvedValue(null)
    await expect(getSignedContractFile('k1')).rejects.toMatchObject({ statusCode: 404 })
  })
})
