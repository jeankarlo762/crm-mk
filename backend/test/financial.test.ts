import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app'
import { prisma } from '../src/config/database'
import { HAS_DB, bearer, createUser, login, resetDb, stageByKind } from './helpers'
import { encryptSecret } from '../src/utils/crypto'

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

  it('visão geral soma só clientes ativos no MRR e implantação pelo período', async () => {
    const lead2 = await prisma.lead.create({ data: { name: 'Arena Norte', stageId: (await stageByKind('WON')).id, value: 200 } })
    await prisma.customer.create({ data: { leadId: lead2.id, name: 'Arena Norte', mrrValue: 200, setupFee: 500, active: false, churnedAt: new Date() } })

    const res = await app.inject({ method: 'GET', url: '/api/financial/overview', headers: bearer(managerTok) })
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.mrr).toBe(300)
    expect(body.arr).toBe(3600)
    expect(body.activeCustomers).toBe(1)
    expect(body.totalCustomers).toBe(2)
    expect(body.setupRevenue).toBe(1500)
    expect(body.churnedInPeriod).toBe(1)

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
    expect((await app.inject({ method: 'DELETE', url: `/api/financial/contracts/${body.id}`, headers: bearer(managerTok) })).statusCode).toBe(409)
    expect((await app.inject({ method: 'POST', url: `/api/financial/contracts/${body.id}/cancel`, headers: bearer(managerTok) })).statusCode).toBe(409)

    const overview = await app.inject({ method: 'GET', url: '/api/financial/overview', headers: bearer(managerTok) })
    expect(overview.json().contractsByStatus.SIGNED).toBe(1)
    expect(overview.json().customers[0].signedContracts).toBe(1)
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
