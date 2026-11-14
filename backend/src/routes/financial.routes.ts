import { FastifyInstance } from 'fastify'
import { authenticate, requireAdmin, requireRole } from '../shared/http/auth'
import { idParam } from '../shared/http/validation'
import { audit } from '../shared/audit'
import * as contractService from '../services/contract.service'
import * as financialService from '../services/financial.service'
import * as billingService from '../services/billing.service'
import * as zapsignService from '../services/zapsign.service'
import * as asaasService from '../services/asaas.service'
import { contractTemplatePreview, generateContractTemplatePdf } from '../services/contract-pdf.service'
import * as settingsService from '../services/contract-settings.service'
import {
  asaasConfigSchema, catalogItemSchema, catalogItemUpdateSchema, contractSchema, contractSettingsSchema, contractUpdateSchema,
  listContractsQuerySchema, overviewQuerySchema, subaccountSchema, zapsignConfigSchema,
} from '../schemas/financial.schema'

const requireFinance = requireRole('ADMIN', 'MANAGER')

/** Visão financeira e contratos: ADMIN e MANAGER. */
export async function financialRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)
  app.addHook('preHandler', requireFinance)

  app.get('/overview', async (request, reply) => {
    const q = overviewQuerySchema.parse(request.query)
    return reply.send(await financialService.getOverview(q))
  })

  // Aba Financeiro do cliente: dia de pagamento, valores e próximos vencimentos (previstos pelo contrato).
  app.get('/customers/:id/billing', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await billingService.customerBilling(id))
  })

  // Dados da CONTRATADA/condições (leitura) e catálogo de serviços ativos: quem monta contrato precisa ver.
  app.get('/contract-settings', async (_request, reply) => reply.send(await settingsService.getSettings()))
  app.get('/contract-template', async (_request, reply) => reply.send(contractTemplatePreview(await settingsService.getSettings())))
  app.get('/contract-template/pdf', async (_request, reply) => {
    const buffer = await generateContractTemplatePdf(await settingsService.getSettings())
    return reply.header('Content-Type', 'application/pdf').header('Content-Disposition', 'inline; filename="modelo-contrato.pdf"').send(buffer)
  })
  app.get('/services', async (_request, reply) => reply.send(await settingsService.listCatalog(false)))

  // ── Contratos ──
  app.get('/contracts', async (request, reply) => {
    const q = listContractsQuerySchema.parse(request.query)
    return reply.send(await contractService.listContracts({ ...q, status: q.status || undefined }))
  })

  app.get('/contracts/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(contractService.serialize(await contractService.getContract(id)))
  })

  app.post('/contracts', async (request, reply) => {
    const input = contractSchema.parse(request.body)
    return reply.status(201).send(await contractService.createContract(input, request.user.id))
  })

  app.patch('/contracts/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = contractUpdateSchema.parse(request.body)
    return reply.send(await contractService.updateContract(id, input))
  })

  app.delete('/contracts/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    await contractService.deleteContract(id)
    audit('contract.deleted', { contractId: id, userId: request.user.id })
    return reply.status(204).send()
  })

  // PDF gerado (rascunho/preview ou cópia do documento enviado)
  app.get('/contracts/:id/pdf', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const { buffer, filename } = await contractService.generatePdf(id)
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .send(buffer)
  })

  app.post('/contracts/:id/send', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await contractService.sendForSignature(id, request.user.id))
  })

  app.post('/contracts/:id/mark-signed', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await contractService.markSigned(id, request.user.id))
  })

  app.post('/contracts/:id/cancel', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await contractService.cancelContract(id, request.user.id))
  })
}

/** Integrações (ZapSign, Asaas) e subcontas de pagamento: só ADMIN. */
export async function financialAdminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)
  app.addHook('preHandler', requireAdmin)

  app.put('/contract-settings', async (request, reply) => {
    const input = contractSettingsSchema.parse(request.body)
    const saved = await settingsService.updateSettings(input)
    audit('contract.settings.updated', { userId: request.user.id })
    return reply.send(saved)
  })

  // Catálogo de serviços (inclui inativos para gestão)
  app.get('/services/all', async (_request, reply) => reply.send(await settingsService.listCatalog(true)))
  app.post('/services', async (request, reply) => {
    const input = catalogItemSchema.parse(request.body)
    return reply.status(201).send(await settingsService.createCatalogItem(input))
  })
  app.patch('/services/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = catalogItemUpdateSchema.parse(request.body)
    return reply.send(await settingsService.updateCatalogItem(id, input))
  })
  app.delete('/services/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    await settingsService.deleteCatalogItem(id)
    return reply.status(204).send()
  })

  app.get('/integrations/zapsign', async (_request, reply) => reply.send(await zapsignService.getConfig()))
  app.put('/integrations/zapsign', async (request, reply) => {
    const input = zapsignConfigSchema.parse(request.body)
    const cfg = await zapsignService.setConfig(input)
    audit('integration.zapsign.updated', { userId: request.user.id, tokenChanged: !!input.apiToken })
    return reply.send(cfg)
  })

  app.get('/integrations/asaas', async (_request, reply) => reply.send(await asaasService.getConfig()))
  app.put('/integrations/asaas', async (request, reply) => {
    const input = asaasConfigSchema.parse(request.body)
    const cfg = await asaasService.setConfig(input)
    audit('integration.asaas.updated', { userId: request.user.id, keyChanged: !!input.apiKey })
    return reply.send(cfg)
  })
  app.post('/integrations/asaas/test', async (_request, reply) => reply.send(await asaasService.testConnection()))

  // Subcontas Asaas por cliente
  app.get('/payments/accounts', async (_request, reply) => reply.send(await asaasService.listCustomerAccounts()))
  app.get('/payments/accounts/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    return reply.send(await asaasService.getCustomerPayment(id))
  })
  app.post('/payments/accounts/:id', async (request, reply) => {
    const { id } = idParam.parse(request.params)
    const input = subaccountSchema.parse(request.body)
    const result = await asaasService.createSubaccount(id, { ...input, birthDate: input.birthDate || undefined })
    audit('payment.subaccount.created', { customerId: id, userId: request.user.id })
    return reply.status(201).send(result)
  })
}
