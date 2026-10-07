/**
 * Migra o Pipeline comercial do ArenaHub (PipelineLead) para o CRM MK: cada lead do pipeline é um negócio já fechado,
 * então vira Lead (na etapa de Ganho) + Cliente na esteira de implantação (Suporte > Clientes), e os briefings vão junto.
 *
 *   SOURCE_DATABASE_URL=postgresql://...arenahub...  npx tsx prisma/import-pipeline-from-arenahub.ts            (simulação)
 *   SOURCE_DATABASE_URL=postgresql://...arenahub...  npx tsx prisma/import-pipeline-from-arenahub.ts --apply    (grava)
 *
 * RODE ESTE ANTES de import-support-from-arenahub e import-financial-from-arenahub: os dois ligam tickets e contratos
 * ao Cliente pelo `arenahubTenantId`, criado aqui. Depois do financeiro, rode este de novo para vincular os contratos.
 *
 * - Idempotente: o id do PipelineLead vira o id do Lead e do Cliente existente é reaproveitado; lead já importado é pulado
 *   (não sobrescreve o que a equipe ajustou no CRM).
 * - Etapa de implantação (ONBOARDING_MAP): CADASTRO→CADASTRO, CONTRATO→CONTRATO, FICHA_TECNICA→BRIEFING_CONFIG,
 *   CONFIGURACAO→CONFIGURACAO, VALIDACAO→CONFIG_CONCLUIDA, PRONTO_ENTREGA→ENTREGA, ENTREGA_RECENTE→ATIVO. Etapas customizadas
 *   do ArenaHub (CUSTOM_*) caem em CADASTRO e são listadas no fim. Leads arquivados no ArenaHub entram como cliente inativo.
 * - Briefings: os modelos ATIVOS do ArenaHub (CADASTRO / TECNICO→CONFIGURACAO) viram modelos do CRM (se ainda não houver um
 *   ativo do tipo) e cada resposta vira um briefing SUBMITTED com o formulário congelado no snapshot.
 * - Nunca apaga nada no destino.
 */
import 'dotenv/config'
import { PrismaClient, type Prisma } from '@prisma/client'

const ONBOARDING_MAP: Record<string, string> = {
  CADASTRO: 'CADASTRO', CONTRATO: 'CONTRATO', FICHA_TECNICA: 'BRIEFING_CONFIG', CONFIGURACAO: 'CONFIGURACAO',
  VALIDACAO: 'CONFIG_CONCLUIDA', PRONTO_ENTREGA: 'ENTREGA', ENTREGA_RECENTE: 'ATIVO',
}
const TYPE_MAP: Record<string, string> = { CADASTRO: 'CADASTRO', TECNICO: 'CONFIGURACAO' }

const apply = process.argv.includes('--apply')
const sourceUrl = process.env.SOURCE_DATABASE_URL
if (!sourceUrl || sourceUrl === process.env.DATABASE_URL) {
  console.error('Defina SOURCE_DATABASE_URL (banco do ArenaHub), diferente de DATABASE_URL (CRM).')
  process.exit(1)
}

const src = new PrismaClient({ datasources: { db: { url: sourceUrl } } })
const dst = new PrismaClient()

interface SrcLead {
  id: string; stage: string; stageChangedAt: Date; archived: boolean; arenaName: string; contactName: string; email: string
  phone: string; phone2: string | null; document: string | null; legalName: string | null; ownerName: string | null
  address: string | null; mrrValue: string; setupFee: string; notes: string | null; contractId: string | null
  tenantId: string | null; briefingToken: string | null; scheduledDeliveryAt: Date | null; deliveredAt: Date | null
  deliveryMeetLink: string | null; createdAt: Date; updatedAt: Date
}
interface SrcTemplate { id: string; type: string; name: string; active: boolean }
interface SrcField { id: string; templateId: string; position: number; label: string; helpText: string | null; fieldType: string; options: string | null; required: boolean }
interface SrcResponse { id: string; leadId: string; templateId: string; type: string; answers: string; submittedAt: Date }

async function main() {
  console.log(apply ? '>> APLICANDO' : '>> SIMULAÇÃO (use --apply para gravar)')
  const leads = await src.$queryRawUnsafe<SrcLead[]>('SELECT * FROM "PipelineLead" ORDER BY "createdAt"')
  const templates = await src.$queryRawUnsafe<SrcTemplate[]>('SELECT id, type, name, active FROM "BriefingTemplate"')
  const fields = await src.$queryRawUnsafe<SrcField[]>('SELECT * FROM "BriefingField" ORDER BY position')
  const responses = await src.$queryRawUnsafe<SrcResponse[]>('SELECT * FROM "BriefingResponse" ORDER BY "submittedAt"')

  const won = await dst.stage.findFirst({ where: { kind: 'WON' }, orderBy: { position: 'asc' } })
  if (!won) { console.error('O CRM precisa ter uma etapa de Ganho (Comercial > Funil) antes da importação.'); process.exit(1) }

  const existing = new Set((await dst.lead.findMany({ where: { id: { in: leads.map((l) => l.id) } }, select: { id: true } })).map((l) => l.id))
  const semMapa = new Map<string, number>()
  const onboardingOf = (stage: string) => {
    const s = ONBOARDING_MAP[stage]
    if (!s) semMapa.set(stage, (semMapa.get(stage) ?? 0) + 1)
    return s ?? 'CADASTRO'
  }
  const porEtapa: Record<string, number> = {}
  for (const l of leads) { const s = ONBOARDING_MAP[l.stage] ?? 'CADASTRO'; porEtapa[s] = (porEtapa[s] ?? 0) + 1 }
  console.table({
    leadsNoArenaHub: leads.length, jaNoCRM: existing.size, comArena: leads.filter((l) => l.tenantId).length,
    arquivados: leads.filter((l) => l.archived).length, modelosBriefing: templates.length, respostasBriefing: responses.length,
  })
  console.log('Clientes por etapa de implantação:', porEtapa)
  if (!apply) { for (const l of leads) onboardingOf(l.stage); if (semMapa.size) console.log('Etapas SEM correspondência (vão para CADASTRO):', Object.fromEntries(semMapa)); return }

  // ── Modelos de briefing ──
  const snapshotOf = (templateId: string) => {
    const t = templates.find((x) => x.id === templateId)
    const fs = fields.filter((f) => f.templateId === templateId).map((f) => ({
      id: f.id, label: f.label, helpText: f.helpText ?? undefined, fieldType: f.fieldType,
      options: f.options ? (JSON.parse(f.options) as string[]) : undefined, required: f.required,
    }))
    return { name: t?.name ?? 'Briefing', fields: fs }
  }
  let tplCreated = 0
  for (const t of templates.filter((x) => x.active)) {
    const type = TYPE_MAP[t.type]
    if (!type) continue
    const hasActive = await dst.briefingTemplate.findFirst({ where: { type, active: true, name: { not: { startsWith: '__' } } } })
    // Só traz o modelo do ArenaHub se o CRM ainda não tem um modelo próprio ativo desse tipo OU se o ativo é o padrão recém-criado sem uso.
    if (hasActive && (await dst.briefingRequest.count({ where: { templateId: hasActive.id } })) > 0) continue
    const snap = snapshotOf(t.id)
    if (hasActive) await dst.briefingTemplate.update({ where: { id: hasActive.id }, data: { name: snap.name, fields: snap.fields as Prisma.InputJsonValue } })
    else await dst.briefingTemplate.create({ data: { type, name: snap.name, active: true, fields: snap.fields as Prisma.InputJsonValue } })
    tplCreated++
  }

  // ── Leads, clientes e briefings ──
  let created = 0, customers = 0, briefings = 0, linked = 0
  for (const l of leads) {
    if (existing.has(l.id)) continue
    const notes = [l.notes, l.legalName && `Razão social: ${l.legalName}`, l.ownerName && `Dono: ${l.ownerName}`, l.phone2 && `Telefone 2: ${l.phone2}`, l.address && `Endereço: ${l.address}`]
      .filter(Boolean).join('\n') || null
    await dst.$transaction(async (tx) => {
      await tx.lead.create({
        data: {
          id: l.id, name: l.arenaName, contactName: l.contactName, email: l.email || null, phone: l.phone, document: l.document,
          source: 'ArenaHub', value: l.mrrValue, notes, archived: l.archived, stageId: won.id, stageChangedAt: l.stageChangedAt,
          createdAt: l.createdAt, updatedAt: l.updatedAt,
        },
      })
      const tenantTaken = l.tenantId ? await tx.customer.findUnique({ where: { arenahubTenantId: l.tenantId }, select: { id: true } }) : null
      const customer = await tx.customer.create({
        data: {
          leadId: l.id, name: l.arenaName, contactName: l.contactName, email: l.email || null, phone: l.phone, document: l.document,
          mrrValue: l.mrrValue, setupFee: l.setupFee, active: !l.archived, churnedAt: l.archived ? new Date() : null, notes,
          arenahubTenantId: tenantTaken ? null : l.tenantId, onboardingStage: onboardingOf(l.stage), onboardingStageChangedAt: l.stageChangedAt,
          scheduledDeliveryAt: l.scheduledDeliveryAt, deliveryMeetLink: l.deliveryMeetLink, deliveredAt: l.deliveredAt,
          provisionedAt: l.tenantId ? l.updatedAt : null, createdAt: l.createdAt,
        },
        select: { id: true },
      })
      customers++
      for (const r of responses.filter((x) => x.leadId === l.id)) {
        const type = TYPE_MAP[r.type]
        if (!type) continue
        await tx.briefingRequest.create({
          data: {
            id: r.id, customerId: customer.id, type, token: `${r.id}-imp`, templateSnapshot: snapshotOf(r.templateId) as Prisma.InputJsonValue,
            answers: JSON.parse(r.answers) as Prisma.InputJsonValue, status: 'SUBMITTED', sentAt: r.submittedAt, submittedAt: r.submittedAt,
          },
        })
        briefings++
      }
    }, { timeout: 60_000 })
    created++
  }

  // Liga contratos (já importados pelo script financeiro) ao lead e ao cliente de origem.
  for (const l of leads) {
    if (!l.contractId) continue
    const cust = await dst.customer.findUnique({ where: { leadId: l.id }, select: { id: true } })
    const r = await dst.contract.updateMany({ where: { id: l.contractId, leadId: null }, data: { leadId: l.id, ...(cust ? { customerId: cust.id } : {}) } })
    linked += r.count
  }
  if (semMapa.size) console.log('Etapas SEM correspondência (foram para CADASTRO):', Object.fromEntries(semMapa))
  console.log(`>> modelos de briefing trazidos: ${tplCreated}, leads: ${created}, clientes: ${customers}, briefings: ${briefings}, contratos vinculados: ${linked}`)
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1 })
  .finally(async () => { await src.$disconnect(); await dst.$disconnect() })
