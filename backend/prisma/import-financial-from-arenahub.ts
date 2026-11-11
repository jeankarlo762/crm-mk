/**
 * Copia o módulo Financeiro do ArenaHub (Super Admin) para o CRM MK: contratos, configurações do
 * ZapSign/Asaas e subcontas Asaas, além da mensalidade/implantação/situação de cada arena.
 *
 *   SOURCE_DATABASE_URL=postgresql://...arenahub...  npx tsx prisma/import-financial-from-arenahub.ts            (simulação)
 *   SOURCE_DATABASE_URL=postgresql://...arenahub...  npx tsx prisma/import-financial-from-arenahub.ts --apply    (grava)
 *
 * - Contratos: o id do ArenaHub é mantido como id aqui (rodar de novo não duplica). Vinculados ao Cliente do CRM
 *   quando o lead do pipeline do ArenaHub apontava para um tenant e existe um Cliente com esse `arenahubTenantId`.
 * - Tenants: para cada Cliente com `arenahubTenantId`, copia mrrValue, setupFee e active (só se o CRM ainda estiver
 *   com os valores padrão: 0 / 0 / ativo), para não sobrescrever o que já foi ajustado aqui.
 * - Segredos (token ZapSign, API key Asaas, apiKey das subcontas) estão criptografados com a chave do ArenaHub.
 *   Defina SOURCE_ENCRYPTION_KEY (a ENCRYPTION_KEY de lá, ou o JWT_SECRET de lá se nunca houve ENCRYPTION_KEY)
 *   para descriptografar e regravar com a chave do CRM. Sem ela, as integrações são puladas e você cola as
 *   chaves de novo na tela Financeiro → Integrações.
 * - Nunca apaga nada no destino.
 */
import 'dotenv/config'
import crypto from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { encryptSecret } from '../src/shared/security/crypto'

const apply = process.argv.includes('--apply')
const sourceUrl = process.env.SOURCE_DATABASE_URL
if (!sourceUrl || sourceUrl === process.env.DATABASE_URL) {
  console.error('Defina SOURCE_DATABASE_URL (banco do ArenaHub), diferente de DATABASE_URL (CRM).')
  process.exit(1)
}
const sourceKey = process.env.SOURCE_ENCRYPTION_KEY

const src = new PrismaClient({ datasources: { db: { url: sourceUrl } } })
const dst = new PrismaClient()

function decryptWithSourceKey(payload: string): string {
  if (!sourceKey) throw new Error('SOURCE_ENCRYPTION_KEY ausente')
  const key = crypto.createHash('sha256').update(sourceKey).digest()
  const [ivB64, tagB64, dataB64] = payload.split('.')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8')
}
function reencrypt(enc: string | null): string | null {
  return enc ? encryptSecret(decryptWithSourceKey(enc)) : null
}

interface SrcContract {
  id: string; clientName: string; clientDocument: string | null; clientEmail: string | null; clientPhone: string | null
  clientAddress: string | null; title: string; serviceObject: string | null; monthlyValue: string; paymentDay: number | null
  startDate: Date | null; durationMonths: number | null; bodyText: string | null; notes: string | null; status: string
  signed: boolean; signedAt: Date | null; zapsignToken: string | null; signUrl: string | null; signedPdfUrl: string | null
  createdAt: Date; updatedAt: Date; tenantId: string | null
}
interface SrcTenant { id: string; mrrValue: string; setupFee: string; active: boolean }
interface SrcAccount { tenantId: string; asaasAccountId: string | null; asaasApiKeyEnc: string | null; asaasWalletId: string | null; status: string; lastError: string | null }
interface SrcZap { apiTokenEnc: string | null; webhookSecretEnc: string | null; sandbox: boolean; active: boolean }
interface SrcAsaas { apiKeyEnc: string | null; sandbox: boolean; active: boolean }

async function main() {
  console.log(apply ? '>> APLICANDO' : '>> SIMULAÇÃO (use --apply para gravar)')
  const contracts = await src.$queryRawUnsafe<SrcContract[]>(
    'SELECT c.*, p."tenantId" FROM "Contract" c LEFT JOIN "PipelineLead" p ON p."contractId" = c.id ORDER BY c."createdAt"',
  )
  const tenants = await src.$queryRawUnsafe<SrcTenant[]>('SELECT id, "mrrValue", "setupFee", active FROM "Tenant"')
  const accounts = await src.$queryRawUnsafe<SrcAccount[]>('SELECT * FROM "TenantPaymentAccount"')
  const zap = (await src.$queryRawUnsafe<SrcZap[]>('SELECT * FROM "ZapSignConfig" WHERE id = \'default\''))[0]
  const asaas = (await src.$queryRawUnsafe<SrcAsaas[]>('SELECT * FROM "AsaasConfig" WHERE id = \'default\''))[0]

  const customers = await dst.customer.findMany({
    where: { arenahubTenantId: { not: null } },
    select: { id: true, arenahubTenantId: true, mrrValue: true, setupFee: true, active: true },
  })
  const byTenant = new Map(customers.map((c) => [c.arenahubTenantId as string, c]))

  console.table({
    contratos: contracts.length,
    contratosComCliente: contracts.filter((c) => c.tenantId && byTenant.has(c.tenantId)).length,
    arenasComClienteNoCRM: customers.length,
    subcontasAsaas: accounts.length,
    subcontasComCliente: accounts.filter((a) => byTenant.has(a.tenantId)).length,
    zapSignConfigurado: !!zap?.apiTokenEnc,
    asaasConfigurado: !!asaas?.apiKeyEnc,
    chaveDeOrigemInformada: !!sourceKey,
  })
  if (!apply) return

  let created = 0, skipped = 0
  for (const c of contracts) {
    if (await dst.contract.findUnique({ where: { id: c.id }, select: { id: true } })) { skipped++; continue }
    const customer = c.tenantId ? byTenant.get(c.tenantId) : undefined
    await dst.contract.create({
      data: {
        id: c.id, customerId: customer?.id ?? null, clientName: c.clientName, clientDocument: c.clientDocument,
        clientEmail: c.clientEmail || null, clientPhone: c.clientPhone, clientAddress: c.clientAddress, title: c.title,
        serviceObject: c.serviceObject, monthlyValue: c.monthlyValue, paymentDay: c.paymentDay, startDate: c.startDate,
        durationMonths: c.durationMonths, bodyText: c.bodyText, notes: c.notes,
        status: ['DRAFT', 'SENT', 'SIGNED', 'CANCELLED'].includes(c.status) ? c.status : 'DRAFT',
        signed: c.signed, signedAt: c.signedAt, zapsignToken: c.zapsignToken, signUrl: c.signUrl, signedPdfUrl: c.signedPdfUrl,
        createdAt: c.createdAt, updatedAt: c.updatedAt,
      },
    })
    created++
  }
  console.log(`Contratos: ${created} criados, ${skipped} já existiam`)

  let billing = 0
  for (const t of tenants) {
    const c = byTenant.get(t.id)
    if (!c) continue
    const untouched = Number(c.mrrValue) === 0 && Number(c.setupFee) === 0 && c.active
    if (!untouched) continue
    await dst.customer.update({
      where: { id: c.id },
      data: { mrrValue: t.mrrValue, setupFee: t.setupFee, active: t.active, churnedAt: t.active ? null : new Date() },
    })
    billing++
  }
  console.log(`Clientes com mensalidade/implantação copiadas: ${billing}`)

  if (!sourceKey) {
    console.log('SOURCE_ENCRYPTION_KEY não informada: integrações e subcontas puladas (cole as chaves na tela Integrações).')
    return
  }
  if (zap) {
    await dst.zapSignConfig.upsert({
      where: { id: 'default' },
      create: { id: 'default', apiTokenEnc: reencrypt(zap.apiTokenEnc), webhookSecretEnc: reencrypt(zap.webhookSecretEnc), sandbox: zap.sandbox, active: zap.active },
      update: { apiTokenEnc: reencrypt(zap.apiTokenEnc), sandbox: zap.sandbox, active: zap.active },
    })
    console.log('ZapSign: configuração copiada (o segredo do webhook continua o mesmo: atualize só a URL no painel do ZapSign).')
  }
  if (asaas) {
    await dst.asaasConfig.upsert({
      where: { id: 'default' },
      create: { id: 'default', apiKeyEnc: reencrypt(asaas.apiKeyEnc), sandbox: asaas.sandbox, active: asaas.active },
      update: { apiKeyEnc: reencrypt(asaas.apiKeyEnc), sandbox: asaas.sandbox, active: asaas.active },
    })
    console.log('Asaas: configuração copiada.')
  }
  let subs = 0
  for (const a of accounts) {
    const c = byTenant.get(a.tenantId)
    if (!c) continue
    await dst.customerPaymentAccount.upsert({
      where: { customerId: c.id },
      create: { customerId: c.id, asaasAccountId: a.asaasAccountId, asaasApiKeyEnc: reencrypt(a.asaasApiKeyEnc), asaasWalletId: a.asaasWalletId, status: a.status, lastError: a.lastError },
      update: { asaasAccountId: a.asaasAccountId, asaasApiKeyEnc: reencrypt(a.asaasApiKeyEnc), asaasWalletId: a.asaasWalletId, status: a.status, lastError: a.lastError },
    })
    subs++
  }
  console.log(`Subcontas Asaas copiadas: ${subs}`)
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1 })
  .finally(async () => { await src.$disconnect(); await dst.$disconnect() })
