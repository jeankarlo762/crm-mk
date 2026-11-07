import api from './axios'

const base = '/commercial/proposals'

export interface ProposalItem {
  name: string
  description: string | null
}

export interface Proposal {
  id: string
  number: number
  /** PROP-0001 */
  code: string
  leadId: string | null
  lead: { id: string; name: string } | null
  title: string
  clientName: string
  clientDocument: string | null
  clientContact: string | null
  clientEmail: string | null
  clientPhone: string | null
  clientAddress: string | null
  scope: string | null
  items: ProposalItem[]
  monthlyValue: number
  setupValue: number
  setupInstallments: number
  /** 3 | 6 | 12 */
  termMonths: number
  /** Meses grátis oferecidos (carência): não são cobrados, mas contam no prazo */
  freeMonths: number
  paymentDay: number | null
  startDate: string | null
  validUntil: string | null
  notes: string | null
  /** mensal x (meses − meses grátis) + implantação */
  total: number
  createdBy: { id: string; name: string } | null
  createdAt: string
  updatedAt: string
}

export interface ProposalInput {
  leadId?: string | null
  title?: string | null
  clientName: string
  clientDocument?: string | null
  clientContact?: string | null
  clientEmail?: string | null
  clientPhone?: string | null
  clientAddress?: string | null
  scope?: string | null
  items: { name: string; description?: string | null }[]
  monthlyValue: number
  setupValue: number
  setupInstallments: number
  termMonths: number
  freeMonths: number
  paymentDay?: number | null
  startDate?: string | null
  validUntil?: string | null
  notes?: string | null
}

export async function listProposals(params: { q?: string; leadId?: string } = {}): Promise<Proposal[]> {
  const { data } = await api.get<Proposal[]>(base, { params: { ...(params.q && { q: params.q }), ...(params.leadId && { leadId: params.leadId }) } })
  return data
}

export async function createProposal(input: ProposalInput): Promise<Proposal> {
  return (await api.post<Proposal>(base, input)).data
}

export async function updateProposal(id: string, input: Partial<ProposalInput>): Promise<Proposal> {
  return (await api.patch<Proposal>(`${base}/${id}`, input)).data
}

export async function deleteProposal(id: string): Promise<void> {
  await api.delete(`${base}/${id}`)
}

/** Baixa o PDF da proposta (gerado na hora no servidor). */
export async function downloadProposalPdf(p: Pick<Proposal, 'id' | 'code'>): Promise<void> {
  const res = await api.get(`${base}/${p.id}/pdf`, { responseType: 'blob' })
  const url = window.URL.createObjectURL(res.data as Blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `proposta-${p.code.toLowerCase()}.pdf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.URL.revokeObjectURL(url)
}
