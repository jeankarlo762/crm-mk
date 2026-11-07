import PDFDocument from 'pdfkit'
import type { ContractSettings } from './contract-settings.service'
import { installmentValues, money } from './contract-pdf.service'
import { dealTotal } from '../utils/deal'
import type { ProposalItem } from '../schemas/proposal.schema'

// PDF da proposta comercial: apresenta, de forma enxuta, o que foi fechado com o cliente (escopo, itens incluídos,
// mensalidade, implantação, prazo de 3/6/12 meses e total do contrato) e traz o campo de aceite. Não é o contrato:
// as cláusulas jurídicas continuam no módulo Contratos.

const BRAND = '#B20000'
const MARGIN = 56
const PAGE_W = 595.28 // A4
const PAGE_H = 841.89
const CONTENT_W = PAGE_W - MARGIN * 2

export interface ProposalPdfInput {
  number: number
  title: string
  clientName: string
  clientDocument?: string | null
  clientContact?: string | null
  clientEmail?: string | null
  clientPhone?: string | null
  clientAddress?: string | null
  scope?: string | null
  items: ProposalItem[]
  monthlyValue: number
  setupValue: number
  setupInstallments: number
  termMonths: number
  freeMonths?: number
  paymentDay?: number | null
  startDate?: Date | null
  validUntil?: Date | null
  notes?: string | null
  createdAt: Date
  settings: ContractSettings
}

export function proposalCode(n: number): string {
  return `PROP-${String(n).padStart(4, '0')}`
}

function fmtDate(d?: Date | null): string {
  return d ? d.toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : ''
}

type Doc = InstanceType<typeof PDFDocument>

function ensureSpace(doc: Doc, height: number) {
  if (doc.y + height > PAGE_H - MARGIN - 28) doc.addPage()
}

function sectionTitle(doc: Doc, text: string) {
  ensureSpace(doc, 50)
  doc.moveDown(0.9)
  doc.font('Helvetica-Bold').fontSize(11).fillColor(BRAND).text(text.toUpperCase(), MARGIN, doc.y, { width: CONTENT_W })
  const y = doc.y + 2
  doc.moveTo(MARGIN, y).lineTo(MARGIN + CONTENT_W, y).lineWidth(0.8).stroke('#e1b4b4')
  doc.y = y + 7
  doc.fillColor('#111')
}

export function generateProposalPdf(input: ProposalPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const s = input.settings
      const code = proposalCode(input.number)
      const free = Math.min(input.freeMonths ?? 0, input.termMonths)
      const billed = input.termMonths - free
      const total = dealTotal(input.monthlyValue, input.setupValue, input.termMonths, free)
      const monthlySum = Math.round(input.monthlyValue * billed * 100) / 100
      const parcelas = installmentValues(input.setupValue, input.setupInstallments)

      const doc = new PDFDocument({
        size: 'A4',
        margin: MARGIN,
        bufferPages: true,
        info: { Title: `${input.title} ${code} — ${input.clientName}`, Author: s.companyName },
      })
      const chunks: Buffer[] = []
      doc.on('data', (c: Buffer) => chunks.push(c))
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)

      // Faixa de cabeçalho
      doc.rect(0, 0, PAGE_W, 96).fill(BRAND)
      doc.fillColor('#fff').font('Helvetica').fontSize(9).text(s.companyName.toUpperCase(), MARGIN, 26, { width: CONTENT_W / 2 })
      doc.font('Helvetica-Bold').fontSize(22).text(input.title.toUpperCase(), MARGIN, 42, { width: CONTENT_W * 0.68 })
      doc.font('Helvetica-Bold').fontSize(12).text(code, MARGIN, 30, { width: CONTENT_W, align: 'right' })
      doc.font('Helvetica').fontSize(9).text(`Emitida em ${fmtDate(input.createdAt)}`, MARGIN, 48, { width: CONTENT_W, align: 'right' })
      if (input.validUntil) doc.text(`Válida até ${fmtDate(input.validUntil)}`, MARGIN, 62, { width: CONTENT_W, align: 'right' })
      doc.y = 120

      // Cliente
      doc.fillColor('#111').font('Helvetica-Bold').fontSize(9).fillColor('#777').text('PROPOSTA PARA', MARGIN, doc.y)
      doc.font('Helvetica-Bold').fontSize(15).fillColor('#111').text(input.clientName, MARGIN, doc.y + 2, { width: CONTENT_W })
      doc.font('Helvetica').fontSize(10).fillColor('#444')
      if (input.clientContact) doc.text(`A/C: ${input.clientContact}`)
      if (input.clientDocument) doc.text(`CPF/CNPJ: ${input.clientDocument}`)
      if (input.clientAddress) doc.text(input.clientAddress)
      const contacts = [input.clientEmail, input.clientPhone].filter(Boolean).join('  ·  ')
      if (contacts) doc.text(contacts)

      // Objeto
      sectionTitle(doc, 'O que foi fechado')
      doc.font('Helvetica').fontSize(10.5).fillColor('#222')
        .text(input.scope?.trim() || 'Prestação dos serviços descritos nesta proposta, nas condições comerciais abaixo.', MARGIN, doc.y, { width: CONTENT_W, align: 'justify' })

      // Itens incluídos
      if (input.items.length) {
        sectionTitle(doc, 'Itens incluídos')
        for (const item of input.items) {
          ensureSpace(doc, 34)
          const y = doc.y
          doc.circle(MARGIN + 4, y + 6, 2.2).fill(BRAND)
          doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#111').text(item.name, MARGIN + 16, y, { width: CONTENT_W - 16 })
          if (item.description) doc.font('Helvetica').fontSize(9.5).fillColor('#555').text(item.description, MARGIN + 16, doc.y, { width: CONTENT_W - 16 })
          doc.moveDown(0.45)
        }
      }

      // Investimento
      sectionTitle(doc, `Investimento — plano de ${input.termMonths} meses`)
      ensureSpace(doc, 170)
      const boxes: { label: string; value: string; sub: string }[] = [
        { label: 'MENSALIDADE', value: input.monthlyValue > 0 ? money(input.monthlyValue) : '—', sub: input.monthlyValue > 0 ? (free > 0 ? `por mês, ${billed} meses cobrados + ${free} grátis` : `por mês, durante ${input.termMonths} meses`) : 'sem valor recorrente' },
        {
          label: 'IMPLANTAÇÃO',
          value: input.setupValue > 0 ? money(input.setupValue) : '—',
          sub: input.setupValue > 0 ? (parcelas.length > 1 ? `em ${parcelas.length}x de ${money(parcelas[0])}` : 'pagamento único') : 'sem taxa de implantação',
        },
        { label: 'PRAZO', value: `${input.termMonths} meses`, sub: 'vigência do contrato' },
      ]
      const gap = 10
      const boxW = (CONTENT_W - gap * 2) / 3
      const boxY = doc.y
      boxes.forEach((b, i) => {
        const x = MARGIN + i * (boxW + gap)
        doc.roundedRect(x, boxY, boxW, 66, 6).lineWidth(0.8).fillAndStroke('#faf5f5', '#e6d0d0')
        doc.fillColor('#777').font('Helvetica-Bold').fontSize(8).text(b.label, x + 10, boxY + 10, { width: boxW - 20 })
        doc.fillColor('#111').font('Helvetica-Bold').fontSize(15).text(b.value, x + 10, boxY + 24, { width: boxW - 20 })
        doc.fillColor('#666').font('Helvetica').fontSize(8.5).text(b.sub, x + 10, boxY + 47, { width: boxW - 20 })
      })
      doc.y = boxY + 66 + 12

      // Total do contrato
      const totalY = doc.y
      doc.roundedRect(MARGIN, totalY, CONTENT_W, 62, 6).fill(BRAND)
      doc.fillColor('#fff').font('Helvetica').fontSize(9).text('VALOR TOTAL DO CONTRATO', MARGIN + 16, totalY + 11, { width: CONTENT_W - 32 })
      doc.font('Helvetica-Bold').fontSize(22).text(money(total), MARGIN + 16, totalY + 25, { width: CONTENT_W - 32 })
      const formula = [
        input.monthlyValue > 0 ? `${billed} mensalidades de ${money(input.monthlyValue)} = ${money(monthlySum)}${free > 0 ? ` (${free} ${free === 1 ? 'mês grátis' : 'meses grátis'})` : ''}` : null,
        input.setupValue > 0 ? `implantação ${money(input.setupValue)}` : null,
      ].filter(Boolean).join('  +  ')
      doc.font('Helvetica').fontSize(8.5).text(formula, MARGIN + 16, totalY + 28, { width: CONTENT_W - 32, align: 'right' })
      doc.y = totalY + 62 + 6

      // Condições
      const conditions: string[] = []
      if (free > 0 && input.monthlyValue > 0) conditions.push(`Oferta: ${free} ${free === 1 ? 'mês gratuito' : 'meses gratuitos'} de mensalidade, contados do início da vigência (a cobrança começa no ${free + 1}º mês). O prazo de ${input.termMonths} meses inclui o período gratuito.`)
      if (input.paymentDay) conditions.push(`Vencimento da mensalidade: todo dia ${input.paymentDay}.`)
      if (input.setupValue > 0 && parcelas.length > 1) {
        conditions.push(`Implantação parcelada em ${parcelas.length}x mensais${parcelas[parcelas.length - 1] !== parcelas[0] ? ` (a última de ${money(parcelas[parcelas.length - 1])})` : ''}, a primeira na assinatura.`)
      }
      if (input.startDate) conditions.push(`Início previsto: ${fmtDate(input.startDate)}.`)
      if (input.validUntil) conditions.push(`Esta proposta é válida até ${fmtDate(input.validUntil)}.`)
      if (conditions.length || input.notes?.trim()) {
        sectionTitle(doc, 'Condições')
        doc.font('Helvetica').fontSize(10).fillColor('#222')
        for (const c of conditions) doc.text(`•  ${c}`, MARGIN, doc.y, { width: CONTENT_W })
        if (input.notes?.trim()) {
          if (conditions.length) doc.moveDown(0.4)
          doc.text(input.notes.trim(), MARGIN, doc.y, { width: CONTENT_W, align: 'justify' })
        }
      }

      // Aceite
      ensureSpace(doc, 108)
      doc.moveDown(0.9)
      doc.font('Helvetica').fontSize(9.5).fillColor('#444')
        .text('As partes estão de acordo com as condições acima. A formalização contratual (cláusulas, vigência e forma de pagamento) é feita no contrato de prestação de serviços.', MARGIN, doc.y, { width: CONTENT_W, align: 'justify' })
      doc.moveDown(0.6)
      doc.text(`${s.forumCity}/${s.forumState}, ____ de ______________ de ________`, MARGIN, doc.y)
      doc.moveDown(2.2)
      const sy = doc.y
      doc.moveTo(MARGIN + 10, sy).lineTo(MARGIN + 220, sy).lineWidth(0.8).stroke('#999')
      doc.moveTo(PAGE_W - MARGIN - 220, sy).lineTo(PAGE_W - MARGIN - 10, sy).stroke('#999')
      doc.fontSize(9).fillColor('#444')
        .text(`${s.companyName}${s.signatoryName ? `\n${s.signatoryName}` : ''}`, MARGIN + 10, sy + 5, { width: 210, align: 'center' })
        .text(`${input.clientName}${input.clientContact ? `\n${input.clientContact}` : ''}`, PAGE_W - MARGIN - 220, sy + 5, { width: 210, align: 'center' })

      // Rodapé com paginação em todas as páginas (margem inferior zerada para o texto não abrir página nova).
      const range = doc.bufferedPageRange()
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i)
        doc.page.margins.bottom = 0
        doc.font('Helvetica').fontSize(8).fillColor('#888')
        doc.text([s.companyName, s.companyEmail].filter(Boolean).join('  ·  '), MARGIN, PAGE_H - 36, { width: CONTENT_W / 2, lineBreak: false })
        doc.text(`${code}  ·  página ${i - range.start + 1} de ${range.count}`, MARGIN, PAGE_H - 36, { width: CONTENT_W, align: 'right', lineBreak: false })
      }

      doc.end()
    } catch (err) {
      reject(err)
    }
  })
}
