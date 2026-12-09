import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { prisma } from '../src/shared/config/database'
import { HAS_DB, bearer, createUser, login, resetDb, stageByKind } from './helpers'
import { encryptSecret } from '../src/shared/security/crypto'
import { installmentValues, numWords } from '../src/services/contract-pdf.service'

describe('contrato: cálculo de parcelas e números por extenso', () => {
  it('divide a implantação em parcelas com arredondamento na última', () => {
    expect(installmentValues(550, 3)).toEqual([183.33, 183.33, 183.34])
    expect(installmentValues(1000, 10)).toEqual(Array(10).fill(100))
    expect(installmentValues(1000, 1)).toEqual([1000])
    expect(installmentValues(1000, 15)).toHaveLength(10)
  })
  it('escreve números por extenso', () => {
    expect(numWords(15)).toBe('quinze')
    expect(numWords(30)).toBe('trinta')
    expect(numWords(24)).toBe('vinte e quatro')
    expect(numWords(100)).toBe('cem')
    expect(numWords(365)).toBe('trezentos e sessenta e cinco')
    expect(numWords(1000)).toBe('1000')
  })
})

describe.skipIf(!HAS_DB)('financeiro', () => {
  let app: FastifyInstance
  let adminTok: string
  let managerTok: string
  let sellerTok: string
  let customerId: string

  beforeAll(async () => {
    app = buildApp()
    await app.ready()
  })
  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })
  beforeEach(async () => {
    await resetDb()
    const admin = await createUser('ADMIN')
    const manager = await createUser('MANAGER')
    const seller = await createUser('SELLER')
    adminTok = (await login(app, admin.email)).body.accessToken
    managerTok = (await login(app, manager.email)).body.accessToken
    sellerTok = (await login(app, seller.email)).body.accessToken
    const won = await stageByKind('WON')
    const lead = await prisma.lead.create({ data: { name: 'Arena Sul', stageId: won.id, ownerId: seller.id, value: 300 } })
    const customer = await prisma.customer.create({ data: { leadId: lead.id, name: 'Arena Sul', mrrValue: 300, setupFee: 1000 } })
    customerId = customer.id
  })

  async function createContract(tok: string, extra: Record<string, unknown> = {}) {
    const res = await app.inject({
      method: 'POST', url: '/api/financial/contracts', headers: bearer(tok),
      payload: { customerId, clientName: 'Arena Sul', clientEmail: 'dono@arenasul.com', monthlyValue: 300, durationMonths: 12, ...extra },
    })
    return { status: res.statusCode, body: res.json() as { id: string; status: string; signed: boolean; monthlyValue: number } }
  }

  async function signedContractFor(cid: string, name: string) {
    await prisma.contract.create({ data: { customerId: cid, clientName: name, status: 'SIGNED', signed: true, signedAt: new Date() } })
  }

  it('visão geral só considera quem assinou contrato: MRR, implantação, churn e tabela', async () => {
    await signedContractFor(customerId, 'Arena Sul')
    const lead2 = await prisma.lead.create({ data: { name: 'Arena Norte', stageId: (await stageByKind('WON')).id, value: 200 } })
    const norte = await prisma.customer.create({ data: { leadId: lead2.id, name: 'Arena Norte', mrrValue: 200, setupFee: 500, active: false, churnedAt: new Date() } })
    await signedContractFor(norte.id, 'Arena Norte')
    // Só ganhou no funil, nunca assinou: não é cliente de verdade.
    const lead3 = await prisma.lead.create({ data: { name: 'Arena Leste', stageId: (await stageByKind('WON')).id, value: 777 } })
    await prisma.customer.create({ data: { leadId: lead3.id, name: 'Arena Leste', mrrValue: 777, setupFee: 9000 } })

    const res = await app.inject({ method: 'GET', url: '/api/financial/overview', headers: bearer(managerTok) })
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.mrr).toBe(300)
    expect(body.arr).toBe(3600)
    expect(body.activeCustomers).toBe(1)
    expect(body.totalCustomers).toBe(2)
    expect(body.setupRevenue).toBe(1500)
    expect(body.churnedInPeriod).toBe(1)
    expect(body.customers.map((c: { name: string }) => c.name).sort()).toEqual(['Arena Norte', 'Arena Sul'])

    const old = await app.inject({ method: 'GET', url: '/api/financial/overview?startDate=2020-01-01&endDate=2020-01-31', headers: bearer(managerTok) })
    expect(old.json().setupRevenue).toBe(0)
    expect(old.json().mrr).toBe(300)
  })

  it('vendedor não acessa o financeiro; gerente e admin sim', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/financial/overview', headers: bearer(sellerTok) })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: '/api/financial/contracts', headers: bearer(managerTok) })).statusCode).toBe(200)
    expect((await app.inject({ method: 'GET', url: '/api/financial/integrations/zapsign', headers: bearer(managerTok) })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: '/api/financial/integrations/zapsign', headers: bearer(adminTok) })).statusCode).toBe(200)
  })

  it('contrato: cria em rascunho, gera PDF, só edita/exclui em rascunho, baixa manual assina', async () => {
    const { status, body } = await createContract(managerTok)
    expect(status).toBe(201)
    expect(body.status).toBe('DRAFT')
    expect(body.monthlyValue).toBe(300)

    const pdf = await app.inject({ method: 'GET', url: `/api/financial/contracts/${body.id}/pdf`, headers: bearer(managerTok) })
    expect(pdf.statusCode).toBe(200)
    expect(pdf.headers['content-type']).toContain('application/pdf')
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF')

    const edit = await app.inject({ method: 'PATCH', url: `/api/financial/contracts/${body.id}`, headers: bearer(managerTok), payload: { monthlyValue: 350 } })
    expect(edit.json().monthlyValue).toBe(350)

    const signed = await app.inject({ method: 'POST', url: `/api/financial/contracts/${body.id}/mark-signed`, headers: bearer(managerTok) })
    expect(signed.json().status).toBe('SIGNED')
    expect(signed.json().signed).toBe(true)

    expect((await app.inject({ method: 'PATCH', url: `/api/financial/contracts/${body.id}`, headers: bearer(managerTok), payload: { monthlyValue: 1 } })).statusCode).toBe(409)
    // Contrato assinado: gerente não exclui (403), só administrador.
    expect((await app.inject({ method: 'DELETE', url: `/api/financial/contracts/${body.id}`, headers: bearer(managerTok) })).statusCode).toBe(403)
    expect((await app.inject({ method: 'POST', url: `/api/financial/contracts/${body.id}/cancel`, headers: bearer(managerTok) })).statusCode).toBe(409)

    const overview = await app.inject({ method: 'GET', url: '/api/financial/overview', headers: bearer(managerTok) })
    expect(overview.json().contractsByStatus.SIGNED).toBe(1)
    expect(overview.json().customers[0].signedContracts).toBe(1)

    // Administrador exclui o contrato mesmo assinado; ele some da lista e dos totais.
    expect((await app.inject({ method: 'DELETE', url: `/api/financial/contracts/${body.id}`, headers: bearer(adminTok) })).statusCode).toBe(204)
    expect((await app.inject({ method: 'GET', url: `/api/financial/contracts/${body.id}`, headers: bearer(managerTok) })).statusCode).toBe(404)
    const after = await app.inject({ method: 'GET', url: '/api/financial/overview', headers: bearer(managerTok) })
    expect(after.json().contractsByStatus.SIGNED ?? 0).toBe(0)
  })

  it('exclusão de contrato: rascunho por gerente; enviado e cancelado só por administrador; documento assinado fica na ficha do cliente', async () => {
    const draft = await createContract(managerTok)
    expect((await app.inject({ method: 'DELETE', url: `/api/financial/contracts/${draft.body.id}`, headers: bearer(managerTok) })).statusCode).toBe(204)

    for (const status of ['SENT', 'CANCELLED'] as const) {
      const { body } = await createContract(managerTok)
      await prisma.contract.update({ where: { id: body.id }, data: { status } })
      expect((await app.inject({ method: 'DELETE', url: `/api/financial/contracts/${body.id}`, headers: bearer(managerTok) })).statusCode).toBe(403)
      expect((await app.inject({ method: 'DELETE', url: `/api/financial/contracts/${body.id}`, headers: bearer(adminTok) })).statusCode).toBe(204)
      expect(await prisma.contract.findUnique({ where: { id: body.id } })).toBeNull()
    }

    // Assinado com arquivo anexado: o contrato sai, o arquivo continua nos documentos do cliente (sem o vínculo).
    const signed = await prisma.contract.create({ data: { customerId, clientName: 'Arena Sul', status: 'SIGNED', signed: true, signedAt: new Date() } })
    const doc = await prisma.customerDocument.create({
      data: { customerId, contractId: signed.id, kind: 'SIGNED_CONTRACT', fileName: 'assinado.pdf', mimeType: 'application/pdf', size: 4, data: Buffer.from('%PDF') },
    })
    expect((await app.inject({ method: 'DELETE', url: `/api/financial/contracts/${signed.id}`, headers: bearer(adminTok) })).statusCode).toBe(204)
    const kept = await prisma.customerDocument.findUniqueOrThrow({ where: { id: doc.id }, select: { contractId: true, customerId: true } })
    expect(kept).toEqual({ contractId: null, customerId })
  })

  it('contrato com itens e parcelas: serializa itens, PDF inclui tabela; configurações e catálogo', async () => {
    const items = [
      { name: 'ArenaHub — plataforma', description: 'Gestão de quadras', recurrence: 'MONTHLY', value: 250 },
      { name: 'Implantação', recurrence: 'ONE_TIME', value: 550 },
    ]
    const { status, body } = await createContract(managerTok, { items, setupFee: 550, setupFeeInstallments: 3 })
    expect(status).toBe(201)
    const c = body as unknown as { items: unknown[]; setupFeeInstallments: number }
    expect(c.items).toHaveLength(2)
    expect(c.setupFeeInstallments).toBe(3)
    expect((await createContract(managerTok, { setupFeeInstallments: 11 })).status).toBe(400)

    const pdf = await app.inject({ method: 'GET', url: `/api/financial/contracts/${body.id}/pdf`, headers: bearer(managerTok) })
    expect(pdf.statusCode).toBe(200)
    expect(pdf.rawPayload.length).toBeGreaterThan(5000)

    // Configurações da CONTRATADA: gerente lê, só admin grava; CNPJ placeholder bloqueia o envio
    expect((await app.inject({ method: 'GET', url: '/api/financial/contract-settings', headers: bearer(managerTok) })).statusCode).toBe(200)
    expect((await app.inject({ method: 'PUT', url: '/api/financial/contract-settings', headers: bearer(managerTok), payload: { companyName: 'X' } })).statusCode).toBe(403)
    await prisma.zapSignConfig.create({ data: { id: 'default', apiTokenEnc: encryptSecret('tok') } })
    const blocked = await app.inject({ method: 'POST', url: `/api/financial/contracts/${body.id}/send`, headers: bearer(managerTok) })
    expect(blocked.statusCode).toBe(400)
    expect(blocked.json().message).toContain('CNPJ')
    const saved = await app.inject({ method: 'PUT', url: '/api/financial/contract-settings', headers: bearer(adminTok), payload: { companyDocument: '11.222.333/0001-44', forumState: 'sc', lateFeePercent: 2.5 } })
    expect(saved.statusCode).toBe(200)
    expect(saved.json().forumState).toBe('SC')
    expect(saved.json().lateFeePercent).toBe(2.5)

    // Catálogo: semeado na primeira leitura, editável só por admin
    const cat = await app.inject({ method: 'GET', url: '/api/financial/services', headers: bearer(managerTok) })
    expect(cat.statusCode).toBe(200)
    expect(cat.json().length).toBeGreaterThan(5)
    expect(cat.json().some((i: { group: string }) => i.group === 'MK_GROWTH')).toBe(true)
    expect((await app.inject({ method: 'POST', url: '/api/financial/services', headers: bearer(managerTok), payload: { group: 'MK_CORE', name: 'Novo' } })).statusCode).toBe(403)
    const created = await app.inject({ method: 'POST', url: '/api/financial/services', headers: bearer(adminTok), payload: { group: 'MK_CORE', name: 'Novo serviço', recurrence: 'ONE_TIME', defaultValue: 1500 } })
    expect(created.statusCode).toBe(201)
    const off = await app.inject({ method: 'PATCH', url: `/api/financial/services/${created.json().id}`, headers: bearer(adminTok), payload: { active: false } })
    expect(off.json().active).toBe(false)
    const visible = await app.inject({ method: 'GET', url: '/api/financial/services', headers: bearer(managerTok) })
    expect(visible.json().some((i: { id: string }) => i.id === created.json().id)).toBe(false)
  })

  it('enviar para assinatura sem ZapSign configurado devolve 400; cliente inexistente devolve 400', async () => {
    const { body } = await createContract(managerTok)
    const send = await app.inject({ method: 'POST', url: `/api/financial/contracts/${body.id}/send`, headers: bearer(managerTok) })
    expect(send.statusCode).toBe(400)
    expect((await createContract(managerTok, { customerId: 'nao-existe' })).status).toBe(400)
  })

  it('webhook do ZapSign: segredo errado é ignorado; segredo certo dá baixa no contrato', async () => {
    const { body } = await createContract(managerTok)
    await prisma.contract.update({ where: { id: body.id }, data: { status: 'SENT', zapsignToken: 'tok-123' } })
    await prisma.zapSignConfig.create({ data: { id: 'default', webhookSecretEnc: encryptSecret('segredo-webhook') } })

    const bad = await app.inject({ method: 'POST', url: '/api/public/zapsign/webhook/errado', payload: { token: 'tok-123', status: 'signed' } })
    expect(bad.statusCode).toBe(200)
    expect(bad.json().ok).toBe(false)
    expect((await prisma.contract.findUniqueOrThrow({ where: { id: body.id } })).signed).toBe(false)

    const ok = await app.inject({ method: 'POST', url: '/api/public/zapsign/webhook/segredo-webhook', payload: { token: 'tok-123', status: 'signed', signed_file: 'https://zapsign.test/doc.pdf' } })
    expect(ok.json()).toEqual({ ok: true, handled: true })
    const c = await prisma.contract.findUniqueOrThrow({ where: { id: body.id } })
    expect(c.status).toBe('SIGNED')
    expect(c.signedPdfUrl).toBe('https://zapsign.test/doc.pdf')
  })

  it('integração: token é gravado criptografado e nunca devolvido; vendedor não muda situação do cliente', async () => {
    const put = await app.inject({ method: 'PUT', url: '/api/financial/integrations/zapsign', headers: bearer(adminTok), payload: { apiToken: 'token-zapsign-abc', sandbox: true } })
    expect(put.statusCode).toBe(200)
    expect(put.json().configured).toBe(true)
    expect(JSON.stringify(put.json())).not.toContain('token-zapsign-abc')
    const row = await prisma.zapSignConfig.findUniqueOrThrow({ where: { id: 'default' } })
    expect(row.apiTokenEnc).not.toContain('token-zapsign-abc')

    expect((await app.inject({ method: 'PATCH', url: `/api/commercial/customers/${customerId}`, headers: bearer(sellerTok), payload: { active: false } })).statusCode).toBe(403)
    const off = await app.inject({ method: 'PATCH', url: `/api/commercial/customers/${customerId}`, headers: bearer(managerTok), payload: { active: false } })
    expect(off.json().active).toBe(false)
    expect(off.json().churnedAt).not.toBeNull()
  })
})
