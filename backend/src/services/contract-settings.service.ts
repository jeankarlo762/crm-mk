import { Prisma } from '@prisma/client'
import { prisma } from '../shared/config/database'
import { httpError } from '../shared/http/errors'
import type { ContractSettingsInput } from '../schemas/financial.schema'

// Dados da CONTRATADA e condições padrão das cláusulas (uma linha, id "default") + catálogo de serviços.

const ID = 'default'

export type ContractSettings = Awaited<ReturnType<typeof getSettings>>

export async function getSettings() {
  const row = await prisma.contractSettings.upsert({ where: { id: ID }, create: { id: ID }, update: {} })
  return serializeSettings(row)
}

function serializeSettings(row: Prisma.ContractSettingsGetPayload<object>) {
  return {
    ...row,
    lateFeePercent: Number(row.lateFeePercent),
    monthlyInterestPercent: Number(row.monthlyInterestPercent),
    slaPercent: Number(row.slaPercent),
    earlyTerminationPercent: Number(row.earlyTerminationPercent),
  }
}

export async function updateSettings(input: ContractSettingsInput) {
  const data: Prisma.ContractSettingsUpdateInput = {}
  for (const [k, v] of Object.entries(input)) if (v !== undefined) (data as Record<string, unknown>)[k] = v
  const row = await prisma.contractSettings.upsert({ where: { id: ID }, create: { id: ID, ...(data as Prisma.ContractSettingsCreateInput) }, update: data })
  return serializeSettings(row)
}

/** Verdadeiro quando o CNPJ ainda é o placeholder: o contrato não deve ser enviado assim. */
export function isPlaceholderDocument(doc: string): boolean {
  return /^0{2}\.0{3}\.0{3}\/0{4}-0{2}$/.test(doc.trim()) || doc.replace(/\D/g, '') === '00000000000100'
}

// ─── Catálogo de serviços ────────────────────────────────────────────────────────────────────────

// Catálogo inicial: criado na primeira consulta, quando a tabela está vazia. Tudo editável depois.
const DEFAULT_CATALOG: { group: string; name: string; description: string; recurrence: 'MONTHLY' | 'ONE_TIME'; defaultValue: number }[] = [
  { group: 'MK_ARENA', name: 'ArenaHub — plataforma de gestão de quadras', description: 'Agendamentos online, mensalistas, financeiro, bar/comandas e link público de reservas', recurrence: 'MONTHLY', defaultValue: 0 },
  { group: 'MK_ARENA', name: 'ArenaHub — implantação e treinamento', description: 'Configuração da arena, cadastro inicial, importação de mensalistas e treinamento da equipe', recurrence: 'ONE_TIME', defaultValue: 0 },
  { group: 'MK_ARENA', name: 'ArenaHub — site institucional da arena', description: 'Página pública personalizada com domínio próprio integrada às reservas', recurrence: 'ONE_TIME', defaultValue: 0 },
  { group: 'MK_CORE', name: 'MK Core — desenvolvimento de sistema sob medida', description: 'Análise, desenvolvimento e entrega de sistema web/mobile conforme escopo em anexo', recurrence: 'ONE_TIME', defaultValue: 0 },
  { group: 'MK_CORE', name: 'MK Core — hospedagem, manutenção e suporte', description: 'Infraestrutura em nuvem, monitoramento, backups, correções e evolução contínua', recurrence: 'MONTHLY', defaultValue: 0 },
  { group: 'MK_CORE', name: 'MK Core — integrações e automações', description: 'Integração com APIs de terceiros (pagamentos, WhatsApp, ERPs) e automações de processos', recurrence: 'ONE_TIME', defaultValue: 0 },
  { group: 'MK_GROWTH', name: 'MK Growth — gestão de tráfego pago', description: 'Planejamento, criação e otimização de campanhas (Meta Ads, Google Ads); mídia paga pelo cliente', recurrence: 'MONTHLY', defaultValue: 0 },
  { group: 'MK_GROWTH', name: 'MK Growth — gestão de redes sociais', description: 'Planejamento editorial, criação de conteúdo e publicação nas redes do cliente', recurrence: 'MONTHLY', defaultValue: 0 },
  { group: 'MK_GROWTH', name: 'MK Growth — identidade visual e materiais', description: 'Logotipo, identidade visual e peças gráficas conforme briefing', recurrence: 'ONE_TIME', defaultValue: 0 },
  { group: 'MK_GROWTH', name: 'MK Growth — consultoria comercial e de marketing', description: 'Diagnóstico, plano de ação e acompanhamento mensal de resultados', recurrence: 'MONTHLY', defaultValue: 0 },
]

async function seedCatalogIfEmpty() {
  if ((await prisma.serviceCatalogItem.count()) > 0) return
  await prisma.serviceCatalogItem.createMany({ data: DEFAULT_CATALOG.map((d, i) => ({ ...d, position: i })) })
}

export async function listCatalog(includeInactive = false) {
  await seedCatalogIfEmpty()
  const rows = await prisma.serviceCatalogItem.findMany({
    where: includeInactive ? {} : { active: true },
    orderBy: [{ group: 'asc' }, { position: 'asc' }, { name: 'asc' }],
  })
  return rows.map((r) => ({ ...r, defaultValue: Number(r.defaultValue) }))
}

export async function createCatalogItem(input: Prisma.ServiceCatalogItemUncheckedCreateInput) {
  const position = input.position ?? (await prisma.serviceCatalogItem.count({ where: { group: input.group } }))
  const r = await prisma.serviceCatalogItem.create({ data: { ...input, position } })
  return { ...r, defaultValue: Number(r.defaultValue) }
}

export async function updateCatalogItem(id: string, input: Prisma.ServiceCatalogItemUncheckedUpdateInput) {
  const exists = await prisma.serviceCatalogItem.findUnique({ where: { id }, select: { id: true } })
  if (!exists) throw httpError(404, 'Serviço não encontrado')
  const r = await prisma.serviceCatalogItem.update({ where: { id }, data: input })
  return { ...r, defaultValue: Number(r.defaultValue) }
}

export async function deleteCatalogItem(id: string) {
  const exists = await prisma.serviceCatalogItem.findUnique({ where: { id }, select: { id: true } })
  if (!exists) throw httpError(404, 'Serviço não encontrado')
  await prisma.serviceCatalogItem.delete({ where: { id } })
}
