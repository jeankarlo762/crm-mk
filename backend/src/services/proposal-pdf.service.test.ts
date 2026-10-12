import { describe, it, expect } from 'vitest'
import { inflateSync } from 'node:zlib'
import { generateProposalPdf, proposalCode, type ProposalPdfInput } from './proposal-pdf.service'
import type { ContractSettings } from './contract-settings.service'

const settings = {
  companyName: 'Grupo MK Sistemas',
  companyDocument: '12.345.678/0001-90',
  companyAddress: 'Florianópolis/SC',
  companyEmail: 'contato@grupomk.com.br',
  signatoryName: 'Jean Karlo',
  forumCity: 'Florianópolis',
  forumState: 'SC',
} as unknown as ContractSettings

const base: ProposalPdfInput = {
  number: 7,
  title: 'Proposta Comercial',
  clientName: 'Arena Tubarão Esportes',
  clientDocument: '11.222.333/0001-44',
  clientContact: 'Maria Souza',
  clientEmail: 'maria@arena.com',
  clientPhone: '(48) 99999-0000',
  clientAddress: 'Rua das Quadras, 100 — Tubarão/SC',
  scope: 'Plataforma ArenaHub com implantação completa e treinamento da equipe.',
  items: [
    { name: 'ArenaHub — plataforma de gestão', description: 'Agendamentos online, mensalistas, financeiro e bar.' },
    { name: 'Implantação e treinamento', description: null },
  ],
  monthlyValue: 500,
  setupValue: 1000,
  setupInstallments: 2,
  termMonths: 12,
  paymentDay: 10,
  startDate: new Date('2026-11-01T00:00:00Z'),
  validUntil: new Date('2026-10-30T00:00:00Z'),
  notes: 'Valores já incluem suporte em horário comercial.',
  createdAt: new Date('2026-10-14T12:00:00Z'),
  settings,
}

// Fontes padrão do PDF usam WinAnsi (windows-1252): é nela que o travessão (0x97) e os acentos são decodificados.
const WIN_ANSI = new TextDecoder('windows-1252')

/** Texto visível do PDF: infla os streams e junta as strings hexadecimais dos operadores Tj/TJ (fontes padrão do pdfkit). */
function pdfText(buf: Buffer): string {
  const raw = buf.toString('latin1')
  const parts: string[] = []
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content: string
    try { content = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1') } catch { continue }
    for (const op of content.matchAll(/(\[[^\]]*\]|<[0-9a-fA-F]*>)\s*(TJ|Tj)/g)) {
      const hex = [...op[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => WIN_ANSI.decode(Buffer.from(h[1], 'hex'))).join('')
      parts.push(hex)
    }
  }
  return parts.join('\n')
}

const pageCount = (buf: Buffer) => (buf.toString('latin1').match(/\/Type \/Page\b(?!s)/g) ?? []).length

describe('proposalCode', () => {
  it('numeração legível com zeros à esquerda', () => {
    expect(proposalCode(1)).toBe('PROP-0001')
    expect(proposalCode(42)).toBe('PROP-0042')
    expect(proposalCode(12345)).toBe('PROP-12345')
  })
})

describe('generateProposalPdf', () => {
  it('gera um PDF válido de uma página para o cenário fechado', async () => {
    const buf = await generateProposalPdf(base)
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(buf.length).toBeGreaterThan(2000)
    expect(pageCount(buf)).toBe(1)
  })

  it('mostra cliente, itens, prazo e o total do contrato (mensal x meses + implantação)', async () => {
    const text = pdfText(await generateProposalPdf(base))
    expect(text).toContain('PROP-0007')
    expect(text).toContain('Arena Tubarão Esportes')
    expect(text).toContain('Maria Souza')
    expect(text).toContain('ArenaHub — plataforma de gestão')
    expect(text).toContain('PLANO DE 12 MESES')
    expect(text).toContain('R$ 500,00')
    expect(text).toContain('R$ 1.000,00')
    expect(text).toContain('R$ 7.000,00') // 12 x 500 + 1.000
    expect(text).toContain('12 mensalidades de R$ 500,00 = R$ 6.000,00')
    expect(text).toContain('em 2x de R$ 500,00')
    expect(text).toContain('Implantação parcelada em 2x mensais')
    expect(text).toContain('todo dia 10')
    expect(text).toContain('30/10/2026')
    expect(text).toContain('Grupo MK Sistemas')
  })

  it('cada cenário (3, 6, 12 meses) produz o seu total', async () => {
    for (const [term, total] of [[3, 'R$ 2.500,00'], [6, 'R$ 4.000,00'], [12, 'R$ 7.000,00']] as const) {
      const text = pdfText(await generateProposalPdf({ ...base, termMonths: term }))
      expect(text).toContain(`PLANO DE ${term} MESES`)
      expect(text).toContain(total)
    }
  })

  it('só implantação: sem mensalidade, o total é a própria implantação', async () => {
    const text = pdfText(await generateProposalPdf({ ...base, monthlyValue: 0, setupValue: 1500, setupInstallments: 1, termMonths: 6 }))
    expect(text).toContain('R$ 1.500,00')
    expect(text).toContain('pagamento único')
    expect(text).toContain('sem valor recorrente')
    expect(text).not.toContain('mensalidades de')
  })

  it('só mensalidade: sem implantação', async () => {
    const text = pdfText(await generateProposalPdf({ ...base, setupValue: 0, termMonths: 3 }))
    expect(text).toContain('R$ 1.500,00') // 3 x 500
    expect(text).toContain('sem taxa de implantação')
  })

  it('campos opcionais ausentes não quebram nem imprimem "null/undefined"', async () => {
    const text = pdfText(await generateProposalPdf({
      ...base, clientDocument: null, clientContact: null, clientEmail: null, clientPhone: null, clientAddress: null,
      scope: null, items: [], paymentDay: null, startDate: null, validUntil: null, notes: null,
    }))
    expect(text).not.toMatch(/null|undefined/)
    expect(text).toContain('Prestação dos serviços descritos nesta proposta')
  })

  it('muitos itens e texto longo quebram em mais páginas, com rodapé "página x de y" em todas', async () => {
    const items = Array.from({ length: 28 }, (_, i) => ({ name: `Item ${i + 1}`, description: 'Descrição detalhada do que está incluído neste item da proposta fechada com o cliente.' }))
    const buf = await generateProposalPdf({ ...base, items })
    const pages = pageCount(buf)
    expect(pages).toBeGreaterThan(1)
    const text = pdfText(buf)
    for (let i = 1; i <= pages; i++) expect(text).toContain(`página ${i} de ${pages}`)
  })
})
