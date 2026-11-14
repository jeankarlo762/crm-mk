import PDFDocument from 'pdfkit'
import type { ContractItem } from '../schemas/financial.schema'
import type { ContractSettings } from './contract-settings.service'

// Geração do PDF do contrato: cabeçalho com as partes, tabela de serviços (Anexo I inline), cláusulas e
// campos de assinatura. As cláusulas padrão são um modelo genérico de prestação de serviços de software e
// marketing: devem ser revisadas juridicamente antes do uso.

const BRAND = '#B20000'
const MARGIN = 56
const PAGE_W = 595.28 // A4
const CONTENT_W = PAGE_W - MARGIN * 2

export interface ContractPdfInput {
  id: string
  title: string
  clientName: string
  clientDocument?: string | null
  clientEmail?: string | null
  clientPhone?: string | null
  clientAddress?: string | null
  serviceObject?: string | null
  items: ContractItem[]
  monthlyValue: number
  setupFee: number
  setupFeeInstallments: number
  paymentDay?: number | null
  startDate?: Date | null
  durationMonths?: number | null
  bodyText?: string | null
  settings: ContractSettings
}

export function money(v: number): string {
  return `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtDate(d?: Date | null): string {
  if (!d) return '____/____/________'
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

function pct(v: number): string {
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
}

const UNITS = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
const TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const HUNDREDS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']

/** Número inteiro por extenso (0 a 999), para "30 (trinta) dias". Fora da faixa devolve o próprio número. */
export function numWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999) return String(n)
  if (n === 100) return 'cem'
  const h = Math.floor(n / 100)
  const r = n % 100
  const rest = r < 20 ? UNITS[r] : TENS[Math.floor(r / 10)] + (r % 10 ? ` e ${UNITS[r % 10]}` : '')
  if (h === 0) return rest
  return r === 0 ? HUNDREDS[h] : `${HUNDREDS[h]} e ${rest}`
}

/** Valor de cada parcela da implantação (última parcela absorve o arredondamento). */
export function installmentValues(total: number, n: number): number[] {
  const count = Math.max(1, Math.min(10, Math.floor(n || 1)))
  const cents = Math.round(total * 100)
  const base = Math.floor(cents / count)
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? cents - base * (count - 1) : base) / 100)
}

function recurrenceLabel(r: ContractItem['recurrence']): string {
  return r === 'MONTHLY' ? 'Mensal' : 'Único'
}

// ─── Cláusulas padrão ──────────────────────────────────────────────────────────────────────────

export function defaultContractBody(input: ContractPdfInput): string {
  const s = input.settings
  const monthly = input.items.filter((i) => i.recurrence === 'MONTHLY')
  const oneTime = input.items.filter((i) => i.recurrence === 'ONE_TIME')
  const hasMonthly = input.monthlyValue > 0
  const hasSetup = input.setupFee > 0
  const parcelas = installmentValues(input.setupFee, input.setupFeeInstallments)
  const n = parcelas.length

  const objeto = input.serviceObject?.trim()
    || (input.items.length
      ? `a prestação, pela CONTRATADA à CONTRATANTE, dos serviços descritos na Tabela de Serviços deste instrumento (${input.items.map((i) => i.name).join('; ')}).`
      : 'a prestação, pela CONTRATADA à CONTRATANTE, de serviços de tecnologia e marketing descritos na Tabela de Serviços deste instrumento.')

  const pagamentoMensal = hasMonthly
    ? `Pelos serviços de natureza recorrente${monthly.length ? ` (${monthly.map((i) => i.name).join('; ')})` : ''}, a CONTRATANTE pagará à CONTRATADA a mensalidade de ${money(input.monthlyValue)}, com vencimento ${input.paymentDay ? `todo dia ${input.paymentDay} de cada mês` : 'mensal, na data indicada na cobrança'}, a partir do mês de início da vigência.`
    : 'Não há valores recorrentes neste contrato.'

  const pagamentoUnico = hasSetup
    ? (n === 1
      ? `Pelos serviços de natureza única${oneTime.length ? ` (${oneTime.map((i) => i.name).join('; ')})` : ' (implantação)'}, a CONTRATANTE pagará ${money(input.setupFee)} em parcela única, com vencimento na assinatura deste contrato.`
      : `Pelos serviços de natureza única${oneTime.length ? ` (${oneTime.map((i) => i.name).join('; ')})` : ' (implantação)'}, a CONTRATANTE pagará ${money(input.setupFee)}, divididos em ${n} (${numWords(n)}) parcelas mensais e consecutivas de ${money(parcelas[0])}${parcelas[n - 1] !== parcelas[0] ? ` (última parcela de ${money(parcelas[n - 1])})` : ''}, vencendo a primeira na assinatura deste contrato e as demais a cada 30 (trinta) dias.`)
    : 'Não há valores de implantação ou serviços únicos neste contrato.'

  const vigencia = input.durationMonths && input.durationMonths > 0
    ? `O presente contrato vigorará pelo prazo mínimo de ${input.durationMonths} (${numWords(input.durationMonths)}) meses, contados de ${fmtDate(input.startDate)}, renovando-se automaticamente por períodos iguais e sucessivos, salvo manifestação escrita em contrário de qualquer das partes com antecedência mínima de ${s.noticeDays} (${numWords(s.noticeDays)}) dias do término do período em curso.`
    : `O presente contrato vigorará por prazo indeterminado, a contar de ${fmtDate(input.startDate)}, podendo ser encerrado por qualquer das partes mediante aviso prévio de ${s.noticeDays} (${numWords(s.noticeDays)}) dias.`

  const multaRescisao = input.durationMonths && input.durationMonths > 0 && hasMonthly
    ? ` Caso a CONTRATANTE rescinda o contrato antes do término do prazo mínimo, pagará multa compensatória equivalente a ${pct(s.earlyTerminationPercent)} do somatório das mensalidades vincendas até o fim do período mínimo.`
    : ''

  return [
    `CLÁUSULA 1ª — DO OBJETO. O presente contrato tem por objeto ${objeto} Os serviços serão prestados de forma remota, salvo quando expressamente previsto de outra forma na descrição do serviço.`,

    'CLÁUSULA 2ª — DOS SERVIÇOS CONTRATADOS. 2.1. Os serviços, suas descrições, natureza (mensal ou única) e valores constam da Tabela de Serviços, que integra este contrato para todos os fins. 2.2. Serviços não listados na tabela não estão incluídos e, se solicitados, serão objeto de proposta e aditivo próprios. 2.3. Quando o serviço envolver software fornecido pela CONTRATADA, o que se contrata é a licença de uso, não exclusiva e intransferível, pelo prazo de vigência, incluindo as atualizações disponibilizadas a todos os clientes. 2.4. Quando o serviço envolver mídia paga, taxas de plataformas de terceiros (anúncios, domínios, hospedagens de terceiros, licenças) são pagas diretamente pela CONTRATANTE e não integram os valores deste contrato, salvo indicação expressa na tabela.',

    `CLÁUSULA 3ª — DA IMPLANTAÇÃO E DO INÍCIO DOS SERVIÇOS. 3.1. A implantação compreende a configuração inicial, o cadastro de dados fornecidos pela CONTRATANTE e o treinamento da equipe indicada, quando previstos na Tabela de Serviços. 3.2. A CONTRATANTE fornecerá, em até 10 (dez) dias da assinatura, as informações, acessos e materiais necessários; atrasos no fornecimento prorrogam os prazos da CONTRATADA na mesma proporção. 3.3. Os serviços recorrentes consideram-se iniciados na data de início da vigência indicada na Cláusula 7ª, independentemente da conclusão da implantação quando esta depender de ação da CONTRATANTE.`,

    `CLÁUSULA 4ª — DO PREÇO E DAS CONDIÇÕES DE PAGAMENTO. 4.1. ${pagamentoMensal} 4.2. ${pagamentoUnico} 4.3. Os pagamentos serão feitos por boleto, PIX, cartão ou outro meio disponibilizado pela CONTRATADA, conforme indicado na cobrança. 4.4. Os valores são líquidos; eventuais tributos incidentes sobre a CONTRATANTE serão de sua responsabilidade. 4.5. A mensalidade é devida integralmente ainda que a CONTRATANTE não utilize os serviços no período.`,

    `CLÁUSULA 5ª — DO REAJUSTE. Os valores serão reajustados anualmente, a cada 12 (doze) meses contados do início da vigência, pela variação acumulada do ${s.adjustmentIndex} no período ou, na sua extinção, pelo índice oficial que o substituir. Alterações relevantes de escopo, volume ou custo de serviços de terceiros poderão ensejar renegociação, formalizada por aditivo.`,

    `CLÁUSULA 6ª — DA INADIMPLÊNCIA. 6.1. O atraso no pagamento sujeita a CONTRATANTE a multa de ${pct(s.lateFeePercent)} sobre o valor em atraso, juros de mora de ${pct(s.monthlyInterestPercent)} ao mês, calculados pro rata die, e atualização monetária pelo ${s.adjustmentIndex}. 6.2. Decorridos ${s.suspensionAfterDays} (${numWords(s.suspensionAfterDays)}) dias de atraso, a CONTRATADA poderá suspender a prestação dos serviços e o acesso aos sistemas, mediante comunicação, sem prejuízo da cobrança dos valores devidos, retomando-os em até 2 (dois) dias úteis após a regularização. 6.3. A inadimplência superior a 60 (sessenta) dias autoriza a rescisão por culpa da CONTRATANTE e a inscrição do débito nos cadastros de proteção ao crédito.`,

    `CLÁUSULA 7ª — DA VIGÊNCIA E DA RENOVAÇÃO. ${vigencia}`,

    `CLÁUSULA 8ª — DAS OBRIGAÇÕES DA CONTRATADA. 8.1. Prestar os serviços com diligência e qualidade técnica, por meio de profissionais habilitados. 8.2. Para os sistemas que fornecer, manter disponibilidade mensal mínima de ${pct(s.slaPercent)}, excluídas manutenções programadas comunicadas com antecedência, falhas de provedores de internet, de hospedagem de terceiros ou da própria CONTRATANTE e eventos de força maior. 8.3. Prestar suporte ${s.supportHours}, pelos canais oficiais informados, com primeira resposta em até ${s.supportResponseHours} (${numWords(s.supportResponseHours)}) horas úteis. 8.4. Manter rotinas de backup dos dados hospedados sob sua responsabilidade e adotar medidas técnicas e administrativas de segurança compatíveis com o mercado. 8.5. Informar previamente alterações relevantes nos serviços. 8.6. Entregar os materiais e relatórios previstos na descrição de cada serviço.`,

    'CLÁUSULA 9ª — DAS OBRIGAÇÕES DA CONTRATANTE. 9.1. Pagar pontualmente os valores contratados. 9.2. Fornecer informações verdadeiras, completas e atualizadas, bem como os acessos, materiais, aprovações e conteúdos necessários nos prazos combinados. 9.3. Designar um responsável para o relacionamento com a CONTRATADA e para aprovar entregas. 9.4. Utilizar os serviços e sistemas conforme a lei, os termos de uso e as orientações da CONTRATADA. 9.5. Manter sigilo de suas senhas e credenciais, respondendo pelos atos praticados com elas. 9.6. Responsabilizar-se pela licitude, exatidão e titularidade dos conteúdos, marcas, imagens e dados que fornecer para uso nos serviços.',

    'CLÁUSULA 10ª — DO USO ACEITÁVEL. É vedado à CONTRATANTE: ceder, sublicenciar, revender ou compartilhar o acesso aos sistemas com terceiros não autorizados; realizar engenharia reversa, cópia ou extração indevida de código, banco de dados ou funcionalidades; utilizar os serviços para fins ilícitos, envio de mensagens não solicitadas em massa ou violação de direitos de terceiros; e praticar atos que comprometam a segurança ou o desempenho da infraestrutura. A violação autoriza a suspensão imediata e a rescisão por justa causa.',

    'CLÁUSULA 11ª — DA PROPRIEDADE INTELECTUAL. 11.1. Os sistemas, códigos-fonte, marcas, metodologias, layouts e demais materiais desenvolvidos ou fornecidos pela CONTRATADA permanecem de sua propriedade exclusiva, salvo disposição expressa em contrário na Tabela de Serviços ou em aditivo (por exemplo, sistemas sob medida com cessão de código). 11.2. Os dados inseridos pela CONTRATANTE, suas marcas e conteúdos permanecem de sua propriedade; a CONTRATANTE autoriza seu uso pela CONTRATADA exclusivamente para a execução dos serviços. 11.3. Peças de comunicação, campanhas e materiais criados especificamente para a CONTRATANTE são a ela cedidos após a quitação dos valores correspondentes, resguardados os direitos de terceiros (bancos de imagens, fontes, músicas) conforme as respectivas licenças. 11.4. A CONTRATADA poderá mencionar a CONTRATANTE em seu portfólio, salvo recusa expressa por escrito.',

    'CLÁUSULA 12ª — DA CONFIDENCIALIDADE. As partes manterão em sigilo todas as informações técnicas, comerciais e financeiras a que tiverem acesso em razão deste contrato, não as divulgando a terceiros sem autorização prévia e escrita, exceto por determinação legal ou judicial. A obrigação subsiste por 2 (dois) anos após o término do contrato.',

    `CLÁUSULA 13ª — DA PROTEÇÃO DE DADOS PESSOAIS (LGPD). 13.1. As partes cumprirão a Lei nº 13.709/2018. 13.2. Nos sistemas em que a CONTRATANTE insere dados de seus clientes, a CONTRATANTE atua como controladora e a CONTRATADA como operadora, tratando os dados somente conforme as instruções da CONTRATANTE e as finalidades deste contrato. 13.3. A CONTRATADA adotará medidas de segurança adequadas, comunicará à CONTRATANTE incidentes de segurança que possam acarretar risco relevante aos titulares e colaborará no atendimento a requisições dos titulares e da ANPD. 13.4. Encerrado o contrato, os dados ficarão disponíveis para exportação pela CONTRATANTE por ${s.dataRetentionDays} (${numWords(s.dataRetentionDays)}) dias, sendo então eliminados, salvo obrigação legal de retenção.`,

    'CLÁUSULA 14ª — DA LIMITAÇÃO DE RESPONSABILIDADE. 14.1. A CONTRATADA não responde por lucros cessantes, perda de receita ou danos indiretos, nem por falhas decorrentes de serviços de terceiros (operadoras, plataformas de anúncios, meios de pagamento, provedores de hospedagem contratados pela CONTRATANTE), de uso indevido ou de informações incorretas fornecidas pela CONTRATANTE. 14.2. Em serviços de marketing, a CONTRATADA emprega os melhores esforços, não garantindo resultados comerciais específicos (vendas, seguidores, posicionamento). 14.3. A responsabilidade total da CONTRATADA fica limitada ao somatório dos valores efetivamente pagos pela CONTRATANTE nos 12 (doze) meses anteriores ao evento.',

    `CLÁUSULA 15ª — DA RESCISÃO. 15.1. Qualquer das partes poderá rescindir este contrato, sem ônus, mediante aviso prévio escrito de ${s.noticeDays} (${numWords(s.noticeDays)}) dias, permanecendo devidos os valores até o término do aviso.${multaRescisao} 15.2. O contrato poderá ser rescindido de imediato, por justa causa, em caso de descumprimento de obrigação não sanado em 15 (quinze) dias após notificação, inadimplência conforme a Cláusula 6ª, violação da Cláusula 10ª, falência ou recuperação judicial. 15.3. Valores de serviços únicos já executados ou em execução não são restituíveis; parcelas vincendas de implantação já concluída permanecem devidas.`,

    'CLÁUSULA 16ª — DAS ALTERAÇÕES E SERVIÇOS ADICIONAIS. Inclusão, exclusão ou alteração de serviços, escopo, volumes ou valores serão formalizadas por aditivo ou por aceite escrito (inclusive por e-mail ou assinatura eletrônica) de proposta da CONTRATADA, passando a integrar este contrato.',

    `CLÁUSULA 17ª — DAS COMUNICAÇÕES. As comunicações entre as partes serão feitas por escrito, preferencialmente por e-mail${s.companyEmail ? ` (CONTRATADA: ${s.companyEmail}` : ''}${s.companyEmail && input.clientEmail ? `; CONTRATANTE: ${input.clientEmail})` : s.companyEmail ? ')' : input.clientEmail ? ` (CONTRATANTE: ${input.clientEmail})` : ''}, cabendo a cada parte manter seus dados de contato atualizados.`,

    'CLÁUSULA 18ª — DAS DISPOSIÇÕES GERAIS. 18.1. Este contrato não cria vínculo societário, trabalhista ou de representação entre as partes. 18.2. A tolerância quanto ao descumprimento de qualquer cláusula não implica renúncia ou novação. 18.3. Nenhuma das partes cederá este contrato sem anuência da outra, salvo a CONTRATADA para empresa do mesmo grupo econômico. 18.4. A nulidade de qualquer cláusula não prejudica as demais. 18.5. Este instrumento substitui propostas e entendimentos anteriores sobre o mesmo objeto.',

    'CLÁUSULA 19ª — DA ASSINATURA ELETRÔNICA. As partes reconhecem a validade jurídica deste contrato quando assinado eletronicamente por plataforma de assinatura, nos termos da Lei nº 14.063/2020 e da MP nº 2.200-2/2001, bem como a validade de aceites manifestados por e-mail ou outros meios eletrônicos rastreáveis.',

    `CLÁUSULA 20ª — DO FORO. Fica eleito o foro da comarca de ${s.forumCity}/${s.forumState} para dirimir quaisquer controvérsias oriundas deste contrato, com renúncia a qualquer outro, por mais privilegiado que seja. E, por estarem justas e contratadas, as partes assinam o presente instrumento.`,
  ].join('\n\n')
}

/** Modelo atual do contrato: cláusulas padrão com os dados vigentes da CONTRATADA e valores de exemplo do cliente. */
function templateSample(settings: ContractSettings): ContractPdfInput {
  return {
    id: 'MODELO000',
    title: 'Contrato de Prestação de Serviço',
    clientName: '[Nome / Razão social do cliente]',
    clientDocument: '[CPF / CNPJ]',
    clientEmail: '[e-mail do cliente]',
    items: [],
    monthlyValue: 1500,
    setupFee: 3000,
    setupFeeInstallments: 3,
    paymentDay: 10,
    startDate: null,
    durationMonths: 12,
    settings,
  }
}

/** PDF do modelo atual (mesmo gerador dos contratos, com dados de exemplo do cliente). */
export function generateContractTemplatePdf(settings: ContractSettings): Promise<Buffer> {
  return generateContractPdf(templateSample(settings))
}

export function contractTemplatePreview(settings: ContractSettings) {
  const sample = templateSample(settings)
  return {
    title: sample.title,
    body: defaultContractBody(sample),
    company: {
      name: settings.companyName,
      document: settings.companyDocument,
      address: settings.companyAddress,
      email: settings.companyEmail,
      signatoryName: settings.signatoryName,
      forum: `${settings.forumCity}/${settings.forumState}`,
    },
  }
}

// ─── Renderização ──────────────────────────────────────────────────────────────────────────────

type Doc = InstanceType<typeof PDFDocument>

function ensureSpace(doc: Doc, height: number) {
  if (doc.y + height > doc.page.height - MARGIN) doc.addPage()
}

function drawServicesTable(doc: Doc, input: ContractPdfInput) {
  const cols = [
    { label: 'Serviço', w: 150 },
    { label: 'Descrição', w: 193 },
    { label: 'Natureza', w: 55 },
    { label: 'Valor', w: CONTENT_W - 150 - 193 - 55 },
  ]
  const rows: string[][] = input.items.length
    ? input.items.map((i) => [i.name, i.description ?? '', recurrenceLabel(i.recurrence), money(i.value)])
    : [
      ...(input.monthlyValue > 0 ? [[input.title, input.serviceObject ?? 'Serviços recorrentes conforme as cláusulas', 'Mensal', money(input.monthlyValue)]] : []),
      ...(input.setupFee > 0 ? [['Implantação', 'Configuração inicial e treinamento', 'Único', money(input.setupFee)]] : []),
    ]
  if (!rows.length) rows.push(['—', 'Nenhum serviço informado', '—', money(0)])

  const padX = 5
  const padY = 4
  const fontSize = 8.5

  const rowHeight = (cells: string[], bold: boolean) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize)
    return Math.max(...cells.map((c, i) => doc.heightOfString(c || ' ', { width: cols[i].w - padX * 2 }))) + padY * 2
  }

  const drawRow = (cells: string[], opts: { header?: boolean; fill?: string }) => {
    const h = rowHeight(cells, !!opts.header)
    ensureSpace(doc, h)
    const y = doc.y
    let x = MARGIN
    if (opts.fill) doc.rect(MARGIN, y, CONTENT_W, h).fill(opts.fill)
    doc.fillColor(opts.header ? '#fff' : '#111').font(opts.header ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize)
    cells.forEach((c, i) => {
      doc.text(c || ' ', x + padX, y + padY, { width: cols[i].w - padX * 2, align: i === 3 ? 'right' : 'left' })
      x += cols[i].w
    })
    doc.rect(MARGIN, y, CONTENT_W, h).stroke('#bbb')
    doc.y = y + h
  }

  doc.font('Helvetica-Bold').fontSize(11).fillColor('#111').text('TABELA DE SERVIÇOS', MARGIN)
  doc.moveDown(0.4)
  drawRow(cols.map((c) => c.label), { header: true, fill: BRAND })
  rows.forEach((r, i) => drawRow(r, { fill: i % 2 ? '#f6f6f6' : undefined }))

  // Totais
  const parcelas = installmentValues(input.setupFee, input.setupFeeInstallments)
  const totals: string[] = []
  if (input.monthlyValue > 0) totals.push(`Total mensal: ${money(input.monthlyValue)}${input.paymentDay ? ` (vencimento todo dia ${input.paymentDay})` : ''}`)
  if (input.setupFee > 0) {
    totals.push(parcelas.length > 1
      ? `Implantação / serviços únicos: ${money(input.setupFee)} em ${parcelas.length}x de ${money(parcelas[0])}${parcelas[parcelas.length - 1] !== parcelas[0] ? ` (última de ${money(parcelas[parcelas.length - 1])})` : ''}`
      : `Implantação / serviços únicos: ${money(input.setupFee)} à vista na assinatura`)
  }
  doc.moveDown(0.4)
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#111')
  for (const t of totals) doc.text(t, MARGIN, doc.y, { width: CONTENT_W, align: 'right' })
  doc.moveDown(1)
}

export function generateContractPdf(input: ContractPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const s = input.settings
      const doc = new PDFDocument({ size: 'A4', margin: MARGIN, info: { Title: input.title, Author: s.companyName } })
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
        .text(`${s.companyName} — CNPJ ${s.companyDocument}`)
        .text(s.companyAddress)
      if (s.companyEmail) doc.text(`E-mail: ${s.companyEmail}`)
      doc.moveDown(0.6)

      doc.font('Helvetica-Bold').fontSize(11).fillColor('#111').text('CONTRATANTE')
      doc.font('Helvetica').fontSize(10).fillColor('#222').text(input.clientName)
      if (input.clientDocument) doc.text(`CPF/CNPJ: ${input.clientDocument}`)
      if (input.clientAddress) doc.text(`Endereço: ${input.clientAddress}`)
      if (input.clientEmail) doc.text(`E-mail: ${input.clientEmail}`)
      if (input.clientPhone) doc.text(`Telefone: ${input.clientPhone}`)
      doc.moveDown(1)

      drawServicesTable(doc, input)

      const body = input.bodyText && input.bodyText.trim() ? input.bodyText : defaultContractBody(input)
      doc.font('Helvetica').fontSize(10).fillColor('#111')
      for (const paragraph of body.split(/\n\n+/)) {
        const p = paragraph.trim()
        if (!p) continue
        const m = p.match(/^(CLÁUSULA\s+\d+ª\s+—\s+[^.]+\.)(.*)$/s)
        if (m) {
          ensureSpace(doc, 40)
          doc.font('Helvetica-Bold').text(`${m[1]} `, MARGIN, doc.y, { width: CONTENT_W, continued: true })
          doc.font('Helvetica').text(m[2].trimStart(), { width: CONTENT_W, align: 'justify' })
        } else {
          doc.font('Helvetica').text(p, MARGIN, doc.y, { width: CONTENT_W, align: 'justify' })
        }
        doc.moveDown(0.6)
      }

      doc.moveDown(1.5)
      ensureSpace(doc, 120)
      doc.fontSize(10).fillColor('#111').text(`${s.forumCity}/${s.forumState}, ${input.startDate ? fmtDate(input.startDate) : '____/____/________'}`, MARGIN)
      doc.moveDown(3)
      const y = doc.y
      doc.moveTo(70, y).lineTo(270, y).stroke('#999')
      doc.moveTo(325, y).lineTo(525, y).stroke('#999')
      doc.fontSize(9).fillColor('#444')
        .text(`CONTRATADA\n${s.companyName}${s.signatoryName ? `\n${s.signatoryName}` : ''}`, 70, y + 4, { width: 200, align: 'center' })
        .text(`CONTRATANTE\n${input.clientName}`, 325, y + 4, { width: 200, align: 'center' })

      doc.end()
    } catch (err) {
      reject(err)
    }
  })
}
