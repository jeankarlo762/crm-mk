import { prisma } from '../shared/config/database'
import { httpError } from '../shared/http/errors'
import { audit } from '../shared/audit'
import { getContract, markSigned, serialize } from './contract.service'

/**
 * Documentos na ficha do cliente (contrato assinado e outros). O arquivo fica no banco (bytea), validado pelo CONTEÚDO
 * (não pela extensão/tipo que o navegador diz) e limitado em tamanho. Listagens nunca carregam o arquivo.
 */

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
export const DOCUMENT_KINDS = ['SIGNED_CONTRACT', 'OTHER'] as const
export type DocumentKind = (typeof DOCUMENT_KINDS)[number]

export const meta = { id: true, kind: true, fileName: true, mimeType: true, size: true, contractId: true, createdAt: true, uploadedBy: { select: { id: true, name: true } } } as const

/** Tipo real do arquivo pelos primeiros bytes. Aceita PDF e imagens (foto/scan do contrato assinado). */
export function detectFileType(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' }
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' }
  if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' }
  return null
}

/** Nome de arquivo seguro para guardar e devolver no download (sem caminho, sem caracteres de controle, extensão do tipo real). */
export function safeFileName(original: string | undefined, ext: string): string {
  const base = (original ?? '').split(/[\\/]/).pop() ?? ''
  const noExt = base.replace(/\.[^.]*$/, '')
  // eslint-disable-next-line no-control-regex
  const clean = noExt.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120)
  return `${clean || 'documento'}.${ext}`
}

interface UploadedFile { filename?: string; buffer: Buffer }

function validate(file: UploadedFile) {
  if (file.buffer.length === 0) throw httpError(400, 'O arquivo está vazio')
  if (file.buffer.length > MAX_DOCUMENT_BYTES) throw httpError(413, 'Arquivo grande demais (máximo de 10 MB)')
  const type = detectFileType(file.buffer)
  if (!type) throw httpError(400, 'Formato não aceito. Envie um PDF ou uma imagem (PNG, JPG ou WEBP)')
  return type
}

export async function storeDocument(input: { customerId: string; contractId?: string | null; kind: DocumentKind; file: UploadedFile; userId: string }) {
  const type = validate(input.file)
  const doc = await prisma.customerDocument.create({
    data: {
      customerId: input.customerId,
      contractId: input.contractId ?? null,
      kind: input.kind,
      fileName: safeFileName(input.file.filename, type.ext),
      mimeType: type.mime,
      size: input.file.buffer.length,
      data: input.file.buffer,
      uploadedById: input.userId,
    },
    select: meta,
  })
  audit('customer_document.uploaded', { documentId: doc.id, customerId: input.customerId, kind: input.kind, by: input.userId })
  return doc
}

/** Documento avulso na ficha do cliente. */
export async function uploadCustomerDocument(customerId: string, file: UploadedFile, userId: string) {
  const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } })
  if (!c) throw httpError(404, 'Cliente não encontrado')
  return storeDocument({ customerId, kind: 'OTHER', file, userId })
}

/**
 * Anexa o contrato assinado ao contrato E à ficha do cliente. O cliente vem do próprio contrato, do lead dele ou do
 * `customerId` informado (e então fica vinculado ao contrato). Com `markAsSigned`, dá baixa no contrato (conta como assinado).
 */
export async function attachSignedContract(contractId: string, file: UploadedFile, userId: string, opts: { markAsSigned: boolean; customerId?: string }) {
  const contract = await getContract(contractId)
  if (contract.status === 'CANCELLED') throw httpError(409, 'Contrato cancelado não recebe documento assinado')

  let customerId = contract.customerId ?? opts.customerId ?? null
  if (!customerId && contract.leadId) {
    customerId = (await prisma.customer.findFirst({ where: { leadId: contract.leadId }, select: { id: true } }))?.id ?? null
  }
  if (!customerId) throw httpError(400, 'Escolha o cliente deste contrato para guardar o documento na ficha dele')
  if (customerId !== contract.customerId) {
    const exists = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } })
    if (!exists) throw httpError(400, 'Cliente não encontrado')
  }

  const doc = await storeDocument({ customerId, contractId: contractId, kind: 'SIGNED_CONTRACT', file, userId })
  if (!contract.customerId) await prisma.contract.update({ where: { id: contractId }, data: { customerId } })
  // Dá baixa por último: se o arquivo for recusado acima, o contrato não muda.
  if (opts.markAsSigned && contract.status !== 'SIGNED') await markSigned(contractId, userId)
  return { document: doc, contract: serialize(await getContract(contractId)) }
}

export function listCustomerDocuments(customerId: string) {
  return prisma.customerDocument.findMany({ where: { customerId }, orderBy: { createdAt: 'desc' }, select: meta })
}

/** Documento com o arquivo, para download. */
export async function getDocumentFile(id: string) {
  const doc = await prisma.customerDocument.findUnique({ where: { id }, select: { fileName: true, mimeType: true, data: true } })
  if (!doc) throw httpError(404, 'Documento não encontrado')
  return doc
}

/** Último contrato assinado anexado a um contrato. */
export async function getSignedContractFile(contractId: string) {
  const doc = await prisma.customerDocument.findFirst({
    where: { contractId, kind: 'SIGNED_CONTRACT' }, orderBy: { createdAt: 'desc' }, select: { fileName: true, mimeType: true, data: true },
  })
  if (!doc) throw httpError(404, 'Este contrato não tem documento assinado anexado')
  return doc
}

export async function removeDocument(id: string, userId: string) {
  const doc = await prisma.customerDocument.findUnique({ where: { id }, select: { id: true, customerId: true, kind: true } })
  if (!doc) throw httpError(404, 'Documento não encontrado')
  await prisma.customerDocument.delete({ where: { id } })
  audit('customer_document.deleted', { documentId: id, customerId: doc.customerId, kind: doc.kind, by: userId })
}
