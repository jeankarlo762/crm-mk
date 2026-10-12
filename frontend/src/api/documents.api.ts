import api from './axios'
import type { Contract } from './financial.api'

export const DOCUMENT_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp'
export const MAX_DOCUMENT_MB = 10

export interface CustomerDocument {
  id: string
  kind: 'SIGNED_CONTRACT' | 'OTHER'
  fileName: string
  mimeType: string
  size: number
  contractId: string | null
  createdAt: string
  uploadedBy: { id: string; name: string } | null
}

const form = (file: File) => {
  const fd = new FormData()
  fd.append('file', file)
  return fd
}
const multipart = { headers: { 'Content-Type': undefined } }

export async function listCustomerDocuments(customerId: string): Promise<CustomerDocument[]> {
  return (await api.get<CustomerDocument[]>(`/documents/customers/${customerId}`)).data
}

export async function uploadCustomerDocument(customerId: string, file: File): Promise<CustomerDocument> {
  return (await api.post<CustomerDocument>(`/documents/customers/${customerId}`, form(file), multipart)).data
}

/** Guarda o contrato assinado no contrato e na ficha do cliente; com markSigned, dá baixa no contrato. */
export async function attachSignedContract(contractId: string, file: File, opts: { markSigned: boolean; customerId?: string }): Promise<{ document: CustomerDocument; contract: Contract }> {
  const params = { markSigned: opts.markSigned ? 'true' : 'false', ...(opts.customerId ? { customerId: opts.customerId } : {}) }
  return (await api.post(`/documents/contracts/${contractId}/signed`, form(file), { ...multipart, params })).data
}

export async function deleteDocument(id: string): Promise<void> {
  await api.delete(`/documents/${id}`)
}

async function saveBlob(url: string, fileName: string) {
  const res = await api.get(url, { responseType: 'blob' })
  const objectUrl = window.URL.createObjectURL(res.data as Blob)
  const a = document.createElement('a')
  a.href = objectUrl
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.URL.revokeObjectURL(objectUrl)
}

export const downloadDocument = (id: string, fileName: string) => saveBlob(`/documents/${id}/download`, fileName)
export const downloadSignedContract = (contractId: string, fileName: string) => saveBlob(`/documents/contracts/${contractId}/signed`, fileName)

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}
