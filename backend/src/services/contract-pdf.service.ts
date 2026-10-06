import PDFDocument from 'pdfkit'

// Dados da CONTRATADA no cabeçalho do contrato. Ajuste com os dados reais do Grupo MK.
export const CONTRATADA = {
  name: 'Grupo MK Sistemas',
  document: '00.000.000/0001-00', // TODO: substituir pelo CNPJ real
  address: 'Santa Catarina, Brasil',
}

const BRAND = '#B80000'

export interface ContractPdfInput {
  id: string
  title: string
  clientName: string
  clientDocument?: string | null
  clientEmail?: string | null
  clientAddress?: string | null
  serviceObject?: string | null
  monthlyValue: number
  setupFee?: number
  paymentDay?: number | null
  startDate?: Date | null
  durationMonths?: number | null
  bodyText?: string | null
}

function money(v: number): string {
  return `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtDate(d?: Date | null): string {
  if (!d) return '____/____/________'
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

// Cláusulas padrão: usadas quando o contrato não tem corpo personalizado.
// IMPORTANTE: texto genérico; revise juridicamente antes de usar em produção.
export function defaultContractBody(input: ContractPdfInput): string {
  const valor = money(input.monthlyValue)
  const vigencia = input.durationMonths ? `${input.durationMonths} (${input.durationMonths}) meses` : 'prazo indeterminado'
  const objeto = input.serviceObject
    || 'licenciamento e uso da plataforma ArenaHub para gestão de quadras esportivas, incluindo agendamentos, mensalistas, financeiro e link público de reservas.'
  const implantacao = input.setupFee && input.setupFee > 0
    ? ` A CONTRATANTE pagará ainda, em parcela única na assinatura, a taxa de implantação de ${money(input.setupFee)}.`
    : ''
  return [
    `CLÁUSULA 1ª — DO OBJETO. O presente contrato tem por objeto ${objeto}`,
    `CLÁUSULA 2ª — DO VALOR E PAGAMENTO. Pela prestação dos serviços, a CONTRATANTE pagará à CONTRATADA o valor mensal de ${valor}, com vencimento ${input.paymentDay ? `todo dia ${input.paymentDay}` : 'mensal'}, por meio dos canais indicados pela CONTRATADA.${implantacao}`,
    `CLÁUSULA 3ª — DA VIGÊNCIA. O contrato vigorará por ${vigencia}, a contar de ${fmtDate(input.startDate)}, renovando-se automaticamente por iguais períodos, salvo manifestação em contrário por qualquer das partes.`,
    'CLÁUSULA 4ª — DAS OBRIGAÇÕES DA CONTRATADA. Disponibilizar a plataforma em funcionamento, prestar suporte e zelar pela segurança e disponibilidade do serviço.',
    'CLÁUSULA 5ª — DAS OBRIGAÇÕES DA CONTRATANTE. Efetuar os pagamentos nas datas acordadas, utilizar a plataforma conforme os termos de uso e manter seus dados atualizados.',
    'CLÁUSULA 6ª — DA PROTEÇÃO DE DADOS (LGPD). As partes comprometem-se a tratar os dados pessoais conforme a Lei nº 13.709/2018 (LGPD).',
    'CLÁUSULA 7ª — DA RESCISÃO. O contrato poderá ser rescindido por qualquer das partes mediante aviso prévio de 30 (trinta) dias, sem prejuízo dos valores devidos até a data da rescisão.',
    'CLÁUSULA 8ª — DO FORO. Fica eleito o foro da comarca da sede da CONTRATADA para dirimir eventuais dúvidas oriundas deste contrato.',
  ].join('\n\n')
}

// Gera o PDF do contrato e retorna um Buffer.
export function generateContractPdf(input: ContractPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: input.title, Author: CONTRATADA.name } })
      const chunks: Buffer[] = []
      doc.on('data', (c: Buffer) => chunks.push(c))
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)

      doc.fillColor(BRAND).font('Helvetica-Bold').fontSize(18).text(input.title, { align: 'center' })
      doc.moveDown(0.3)
      doc.fillColor('#666').font('Helvetica').fontSize(9).text(`Contrato nº ${input.id.slice(-8).toUpperCase()}`, { align: 'center' })
      doc.moveDown(1.2)

      doc.fillColor('#111').font('Helvetica-Bold').fontSize(11).text('CONTRATADA')
      doc.font('Helvetica').fontSize(10).fillColor('#222')
        .text(`${CONTRATADA.name} — CNPJ ${CONTRATADA.document}`)
        .text(CONTRATADA.address)
      doc.moveDown(0.6)

      doc.font('Helvetica-Bold').fontSize(11).fillColor('#111').text('CONTRATANTE')
      doc.font('Helvetica').fontSize(10).fillColor('#222').text(input.clientName)
      if (input.clientDocument) doc.text(`Documento: ${input.clientDocument}`)
      if (input.clientAddress) doc.text(`Endereço: ${input.clientAddress}`)
      if (input.clientEmail) doc.text(`E-mail: ${input.clientEmail}`)
      doc.moveDown(1)

      const body = input.bodyText && input.bodyText.trim() ? input.bodyText : defaultContractBody(input)
      doc.font('Helvetica').fontSize(10).fillColor('#111')
      for (const paragraph of body.split(/\n\n+/)) {
        doc.text(paragraph.trim(), { align: 'justify' })
        doc.moveDown(0.6)
      }

      doc.moveDown(2)
      doc.fontSize(10).fillColor('#111').text(`Data: ${input.startDate ? fmtDate(input.startDate) : '_______________'}`)
      doc.moveDown(2.5)
      const y = doc.y
      doc.moveTo(70, y).lineTo(270, y).stroke('#999')
      doc.moveTo(325, y).lineTo(525, y).stroke('#999')
      doc.fontSize(9).fillColor('#444')
        .text('CONTRATADA', 70, y + 4, { width: 200, align: 'center' })
        .text('CONTRATANTE', 325, y + 4, { width: 200, align: 'center' })

      doc.end()
    } catch (err) {
      reject(err)
    }
  })
}
