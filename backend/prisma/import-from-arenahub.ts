/**
 * Copia a Prospecção e as Campanhas do banco do ArenaHub para o banco do CRM MK.
 *
 *   SOURCE_DATABASE_URL=postgresql://...arenahub...  DATABASE_URL=postgresql://...crm...  npx tsx prisma/import-from-arenahub.ts
 *   npx tsx prisma/import-from-arenahub.ts --apply        (sem --apply é só simulação: conta e mostra o que faria)
 *
 * O que copia (com os mesmos ids, então rodar de novo não duplica: usa upsert):
 *   Nicho, Prospect, buscas_log, Campaign, CampaignRecipient, LeadEvidence, ApiCache, ApiQuotaConfig, ProviderState, ApiUsage,
 *   WhatsAppAuth (só a sessão "campaign-broadcast") e SystemAlert do canal WHATSAPP.
 * Responsável: no ArenaHub é texto ('Max' | 'Jean'); aqui é o id de um usuário do CRM. O mapa fica em RESPONSAVEL_MAP
 * (nome no ArenaHub → e-mail do usuário no CRM). Nome sem correspondência vira "sem responsável" e é listado no fim.
 * Nunca apaga nada no destino. Faça backup dos dois bancos antes de rodar com --apply.
 */
import 'dotenv/config'
import { PrismaClient, type Prisma } from '@prisma/client'

const RESPONSAVEL_MAP: Record<string, string> = {
  // 'Max': 'max@grupomk.com.br',
  // 'Jean': 'jean@grupomk.com.br',
}

const apply = process.argv.includes('--apply')
const sourceUrl = process.env.SOURCE_DATABASE_URL
if (!sourceUrl) {
  console.error('Defina SOURCE_DATABASE_URL (banco do ArenaHub). DATABASE_URL é o destino (CRM).')
  process.exit(1)
}
if (sourceUrl === process.env.DATABASE_URL) {
  console.error('SOURCE_DATABASE_URL e DATABASE_URL são iguais. Abortando.')
  process.exit(1)
}

// O cliente gerado é o do CRM; as tabelas de prospecção têm o mesmo formato nos dois bancos,
// então o mesmo cliente lê a origem (campos extras do ArenaHub são ignorados pelo select implícito).
const src = new PrismaClient({ datasources: { db: { url: sourceUrl } } })
const dst = new PrismaClient()

type Row = Record<string, unknown>
const strip = (r: Row, drop: string[] = []) => Object.fromEntries(Object.entries(r).filter(([k]) => !drop.includes(k)))
// As linhas lidas da origem já estão no formato de gravação (mesmo schema); campos Json vêm como JsonValue e
// o Prisma exige InputJsonValue, por isso o cast explícito por tabela.
const as = <T>(r: unknown) => r as T

async function main() {
  console.log(apply ? '>> APLICANDO' : '>> SIMULAÇÃO (use --apply para gravar)')

  // Responsáveis: nome no ArenaHub → id de usuário no CRM
  const users = await dst.user.findMany({ select: { id: true, email: true, name: true } })
  const byEmail = new Map(users.map((u) => [u.email.toLowerCase(), u.id]))
  const respId = (nome: string | null): string | null => {
    if (!nome) return null
    const email = RESPONSAVEL_MAP[nome]
    return email ? byEmail.get(email.toLowerCase()) ?? null : null
  }
  const semMapa = new Map<string, number>()

  const nichos = await src.nicho.findMany()
  const prospects = await src.prospect.findMany()
  const buscas = await src.buscaLog.findMany()
  const campaigns = await src.campaign.findMany()
  const recipients = await src.campaignRecipient.findMany()
  const evidences = await src.leadEvidence.findMany()
  const caches = await src.apiCache.findMany()
  const quotaCfg = await src.apiQuotaConfig.findMany()
  const providers = await src.providerState.findMany()
  const usage = await src.apiUsage.findMany()
  const waAuth = await src.whatsAppAuth.findMany({ where: { tenantId: 'campaign-broadcast' } })
  const alerts = await src.systemAlert.findMany({ where: { channel: 'WHATSAPP' } })

  console.table({
    nichos: nichos.length, prospects: prospects.length, buscas: buscas.length, campanhas: campaigns.length,
    destinatarios: recipients.length, evidencias: evidences.length, cache: caches.length, quotaConfig: quotaCfg.length,
    providerState: providers.length, apiUsage: usage.length, whatsappAuth: waAuth.length, alertas: alerts.length,
  })
  for (const p of prospects) {
    if (p.responsavel && !respId(p.responsavel)) semMapa.set(p.responsavel, (semMapa.get(p.responsavel) ?? 0) + 1)
  }
  if (semMapa.size) console.log('Responsáveis SEM correspondência (ficam sem responsável):', Object.fromEntries(semMapa))
  if (!apply) return

  await dst.$transaction(async (tx) => {
    for (const n of nichos) await tx.nicho.upsert({ where: { id: n.id }, update: strip(n, ['id']), create: n })
    for (const p of prospects) {
      const data = { ...strip(p, ['convertedLeadId']), responsavel: respId(p.responsavel) }
      await tx.prospect.upsert({ where: { id: p.id }, update: as<Prisma.ProspectUncheckedUpdateInput>(strip(data, ['id'])), create: as<Prisma.ProspectUncheckedCreateInput>(data) })
    }
    for (const b of buscas) await tx.buscaLog.upsert({ where: { id: b.id }, update: strip(b, ['id']), create: b })
    for (const c of campaigns) await tx.campaign.upsert({ where: { id: c.id }, update: strip(c, ['id']), create: c })
    for (const r of recipients) await tx.campaignRecipient.upsert({ where: { id: r.id }, update: strip(r, ['id']), create: r })
    for (const e of evidences) await tx.leadEvidence.upsert({ where: { id: e.id }, update: as<Prisma.LeadEvidenceUncheckedUpdateInput>(strip(e, ['id'])), create: as<Prisma.LeadEvidenceUncheckedCreateInput>(e) })
    for (const c of caches) await tx.apiCache.upsert({ where: { key: c.key }, update: as<Prisma.ApiCacheUncheckedUpdateInput>(strip(c, ['key'])), create: as<Prisma.ApiCacheUncheckedCreateInput>(c) })
    for (const q of quotaCfg) await tx.apiQuotaConfig.upsert({ where: { provider: q.provider }, update: as<Prisma.ApiQuotaConfigUncheckedUpdateInput>(strip(q, ['provider'])), create: as<Prisma.ApiQuotaConfigUncheckedCreateInput>(q) })
    for (const s of providers) await tx.providerState.upsert({ where: { provider: s.provider }, update: strip(s, ['provider']), create: s })
    for (const u of usage) await tx.apiUsage.upsert({ where: { key: u.key }, update: strip(u, ['key']), create: u })
    for (const w of waAuth) await tx.whatsAppAuth.upsert({ where: { tenantId_id: { tenantId: w.tenantId, id: w.id } }, update: { value: w.value }, create: w })
    for (const a of alerts) await tx.systemAlert.upsert({ where: { id: a.id }, update: strip(a, ['id']), create: a })
  }, { timeout: 10 * 60 * 1000 })

  // Campanhas que estavam RUNNING no ArenaHub não podem continuar enviando daqui sem revisão.
  const paused = await dst.campaign.updateMany({ where: { status: 'RUNNING' }, data: { status: 'PAUSED' } })
  console.log(`>> concluído. Campanhas RUNNING pausadas para revisão: ${paused.count}`)
}

main()
  .catch((err) => { console.error(err); process.exit(1) })
  .finally(async () => { await src.$disconnect(); await dst.$disconnect() })
