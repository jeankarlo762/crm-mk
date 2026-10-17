import { Prisma } from '@prisma/client'
import { withoutSecrets } from '../utils/customer-safe'
import { prisma } from '../config/database'
import { env } from '../config/env'
import { httpError } from '../utils/errors'
import { audit } from '../utils/audit'
import { decryptSecret, encryptSecret } from '../utils/crypto'
import { ONBOARDING_STAGES, OnboardingStage } from '../schemas/onboarding.schema'
import { BriefingField } from '../schemas/briefing.schema'
import * as briefing from './briefing.service'

/**
 * Esteira de implantação do cliente (Suporte > Clientes):
 *  CADASTRO ──(briefing de cadastro respondido)──▶ CONTRATO ──(contrato assinado)──▶ BRIEFING_CONFIG
 *  ──(briefing de configuração respondido)──▶ CONFIGURACAO ──(arena provisionada)──▶ CONFIG_CONCLUIDA
 *  ──(equipe valida)──▶ ENTREGA ──(reunião de entrega concluída)──▶ ATIVO
 * As transições automáticas só avançam; a equipe pode mover à mão em qualquer direção pelo Kanban.
 */
const order = (s: string) => ONBOARDING_STAGES.indexOf(s as OnboardingStage)

async function setStage(customerId: string, stage: OnboardingStage, extra: Prisma.CustomerUpdateInput = {}) {
  return prisma.customer.update({ where: { id: customerId }, data: { onboardingStage: stage, onboardingStageChangedAt: new Date(), ...extra } })
}

/** Avança automaticamente, mas nunca volta uma etapa que a equipe já adiantou. */
async function advanceTo(customerId: string, stage: OnboardingStage) {
  const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { onboardingStage: true } })
  if (!c || order(c.onboardingStage) >= order(stage)) return false
  await setStage(customerId, stage)
  audit('onboarding.advanced', { customerId, stage })
  return true
}

// Situação do contrato exibida no card (CONTRATO): derivada do contrato mais recente do cliente.
export type ContractState = 'NONE' | 'DRAFT' | 'SENT' | 'SIGNED' | 'CANCELLED'

export async function board(scope: Prisma.CustomerWhereInput = {}) {
  const customers = await prisma.customer.findMany({
    where: { active: true, ...scope },
    orderBy: { onboardingStageChangedAt: 'asc' },
    select: {
      id: true, name: true, contactName: true, email: true, phone: true, mrrValue: true, onboardingStage: true, onboardingStageChangedAt: true,
      scheduledDeliveryAt: true, deliveryMeetLink: true, deliveredAt: true, provisionedAt: true, provisionError: true, arenahubTenantId: true,
      contracts: { select: { status: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 },
      briefingRequests: { select: { type: true, status: true, token: true, sentAt: true, submittedAt: true }, orderBy: { createdAt: 'desc' } },
      lead: { select: { owner: { select: { id: true, name: true } } } },
    },
  })
  return customers.map((c) => {
    const latest = (type: string) => c.briefingRequests.find((b) => b.type === type)
    const cad = latest('CADASTRO')
    const cfg = latest('CONFIGURACAO')
    return {
      id: c.id, name: c.name, contactName: c.contactName, email: c.email, phone: c.phone, mrrValue: Number(c.mrrValue),
      stage: c.onboardingStage, stageChangedAt: c.onboardingStageChangedAt,
      scheduledDeliveryAt: c.scheduledDeliveryAt, deliveryMeetLink: c.deliveryMeetLink, deliveredAt: c.deliveredAt,
      provisionedAt: c.provisionedAt, provisionError: c.provisionError, hasArena: !!c.arenahubTenantId,
      provisioning: provisioning.has(c.id),
      contractState: (c.contracts[0]?.status ?? 'NONE') as ContractState,
      cadastroBriefing: cad ? { status: cad.status, token: cad.token, sentAt: cad.sentAt, submittedAt: cad.submittedAt } : null,
      configBriefing: cfg ? { status: cfg.status, token: cfg.token, sentAt: cfg.sentAt, submittedAt: cfg.submittedAt } : null,
      owner: c.lead?.owner ?? null,
    }
  })
}

export async function moveStage(customerId: string, stage: OnboardingStage, userId: string) {
  const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true, onboardingStage: true } })
  if (!c) throw httpError(404, 'Cliente não encontrado')
  if (c.onboardingStage === stage) return c
  // Etapas que dependem de ação: manter a regra de negócio mesmo no arrasto manual.
  if (stage === 'CONFIGURACAO') {
    const submitted = await prisma.briefingRequest.count({ where: { customerId, type: 'CONFIGURACAO', status: 'SUBMITTED' } })
    if (!submitted) throw httpError(409, 'O briefing de configuração ainda não foi respondido')
  }
  if (stage === 'ATIVO') await prisma.customer.update({ where: { id: customerId }, data: { deliveredAt: new Date() } })
  const updated = withoutSecrets(await setStage(customerId, stage))
  audit('onboarding.moved', { customerId, from: c.onboardingStage, to: stage, userId })
  if (stage === 'BRIEFING_CONFIG') await briefing.sendBriefing(customerId, 'CONFIGURACAO', userId)
  if (stage === 'CADASTRO') await briefing.sendBriefing(customerId, 'CADASTRO', userId)
  if (stage === 'CONFIGURACAO') void runProvision(customerId).catch(() => undefined)
  return updated
}

/** Gera um novo link do briefing (com as respostas anteriores preenchidas). Se a configuração falhou, o card volta a aguardar o cliente. */
export async function resendBriefing(customerId: string, type: 'CADASTRO' | 'CONFIGURACAO', userId: string) {
  const req = await briefing.sendBriefing(customerId, type, userId, true)
  if (type === 'CONFIGURACAO') {
    const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { onboardingStage: true } })
    if (c?.onboardingStage === 'CONFIGURACAO') await setStage(customerId, 'BRIEFING_CONFIG', { provisionError: null })
  }
  return req
}

export async function scheduleDelivery(customerId: string, at: Date, meetLink: string | null) {
  const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } })
  if (!c) throw httpError(404, 'Cliente não encontrado')
  await prisma.customer.update({ where: { id: customerId }, data: { scheduledDeliveryAt: at, deliveryMeetLink: meetLink } })
  await advanceTo(customerId, 'ENTREGA')
  return withoutSecrets(await prisma.customer.findUniqueOrThrow({ where: { id: customerId } }))
}

// ── Gatilhos automáticos ─────────────────────────────────────────────────────────────────────────────

/** Chamado quando um contrato do cliente muda de situação (enviado/assinado). */
export async function onContractSigned(customerId: string | null | undefined) {
  if (!customerId) return
  const moved = await advanceTo(customerId, 'BRIEFING_CONFIG')
  if (moved) await briefing.sendBriefing(customerId, 'CONFIGURACAO')
}

/** Chamado quando o cliente responde um briefing pelo link público. */
export async function onBriefingSubmitted(requestId: string) {
  const r = await prisma.briefingRequest.findUnique({ where: { id: requestId } })
  if (!r) return
  const answers = (r.answers ?? {}) as Record<string, unknown>
  if (r.type === 'CADASTRO') {
    const snap = r.templateSnapshot as unknown as { fields: BriefingField[] }
    const field = snap.fields.find((f) => f.fieldType === 'BUSINESS_INFO')
    const info = field ? (answers[field.id] as Record<string, string> | undefined) : undefined
    if (info) {
      const extra = [info.legalName && `Razão social: ${info.legalName}`, info.ownerName && `Dono: ${info.ownerName}`, info.phone2 && `Telefone 2: ${info.phone2}`, info.address && `Endereço: ${info.address}`].filter(Boolean).join('\n')
      const cur = await prisma.customer.findUnique({ where: { id: r.customerId }, select: { notes: true } })
      await prisma.customer.update({
        where: { id: r.customerId },
        data: { contactName: info.contactName, email: info.email, phone: info.phone, document: info.document, notes: [cur?.notes, extra].filter(Boolean).join('\n') || null },
      })
    }
    await advanceTo(r.customerId, 'CONTRATO')
  } else {
    const moved = await advanceTo(r.customerId, 'CONFIGURACAO')
    if (moved) void runProvision(r.customerId).catch(() => undefined)
  }
}

// ── Visão geral do cliente (abre ao clicar no card em qualquer módulo) ──────────────────────────────

const OPEN_TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER']

/** Cadastro, situação da implantação, contrato, tickets e os briefings (último de cada tipo, com respostas). */
export async function overview(customerId: string) {
  const c = await prisma.customer.findUnique({
    where: { id: customerId },
    select: {
      id: true, name: true, contactName: true, email: true, phone: true, document: true, notes: true,
      mrrValue: true, setupFee: true, active: true, churnedAt: true, archivedAt: true, archiveReason: true, createdAt: true,
      arenahubTenantId: true, onboardingStage: true, onboardingStageChangedAt: true,
      scheduledDeliveryAt: true, deliveryMeetLink: true, deliveredAt: true, provisionedAt: true, provisionError: true,
      lead: { select: { id: true, source: true, segment: true, city: true, state: true, owner: { select: { id: true, name: true } } } },
      contracts: {
        select: { id: true, title: true, status: true, monthlyValue: true, setupFee: true, signedAt: true, createdAt: true, signUrl: true, signedPdfUrl: true },
        orderBy: { createdAt: 'desc' }, take: 5,
      },
      tickets: { select: { id: true, title: true, status: true, priority: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 5 },
    },
  })
  if (!c) throw httpError(404, 'Cliente não encontrado')
  const [openTickets, briefings] = await Promise.all([
    prisma.supportTicket.count({ where: { customerId, status: { in: OPEN_TICKET_STATUSES } } }),
    briefing.listForCustomer(customerId),
  ])
  const latest = (type: string) => {
    const b = briefings.find((x) => x.type === type)
    if (!b) return null
    const snap = b.templateSnapshot as unknown as { name: string; fields: BriefingField[] }
    return { id: b.id, type: b.type, status: b.status, token: b.token, sentAt: b.sentAt, submittedAt: b.submittedAt, name: snap.name, fields: snap.fields, answers: b.answers }
  }
  const { contracts, tickets, ...rest } = c
  return {
    ...rest,
    mrrValue: Number(c.mrrValue),
    setupFee: Number(c.setupFee),
    contracts: contracts.map((k) => ({ ...k, monthlyValue: Number(k.monthlyValue), setupFee: Number(k.setupFee) })),
    tickets,
    openTickets,
    cadastroBriefing: latest('CADASTRO'),
    configBriefing: latest('CONFIGURACAO'),
  }
}

/**
 * A equipe edita (ou preenche no lugar do cliente) as respostas de um briefing. Se ele ainda estava pendente, segue o
 * mesmo fluxo de quando o cliente responde pelo link (avança a etapa e, na configuração, dispara o provisionamento).
 */
export async function editBriefing(customerId: string, type: 'CADASTRO' | 'CONFIGURACAO', answers: Record<string, unknown>, userId: string) {
  const { request, wasPending } = await briefing.saveAnswersByTeam(customerId, type, answers, userId)
  if (wasPending) await onBriefingSubmitted(request.id)
  return request
}

// ── Provisionamento no ArenaHub ──────────────────────────────────────────────────────────────────────

// Clientes com chamada ao ArenaHub em andamento (uma réplica só). Evita duas chamadas simultâneas para o mesmo
// cliente, que criariam a arena na primeira e falhariam na segunda com "arena já existe para este e-mail".
const provisioning = new Set<string>()

/** Cria e configura a arena no ArenaHub a partir do briefing de configuração. Idempotente no lado de lá (reaproveita o tenant). */
export async function runProvision(customerId: string) {
  if (provisioning.has(customerId)) throw httpError(409, 'A criação da arena deste cliente já está em andamento')
  provisioning.add(customerId)
  try {
    return await provisionOnce(customerId)
  } finally {
    provisioning.delete(customerId)
  }
}

async function provisionOnce(customerId: string) {
  const customer = await prisma.customer.findUnique({ where: { id: customerId } })
  if (!customer) throw httpError(404, 'Cliente não encontrado')
  const fail = async (msg: string) => {
    await prisma.customer.update({ where: { id: customerId }, data: { provisionError: msg.slice(0, 1000) } })
    audit('onboarding.provision_failed', { customerId, error: msg.slice(0, 300) })
    throw httpError(502, msg)
  }
  if (!env.ARENAHUB_URL || !env.ARENAHUB_PROVISION_API_KEY) return fail('Provisionamento desligado: configure ARENAHUB_URL e ARENAHUB_PROVISION_API_KEY')
  const req = await prisma.briefingRequest.findFirst({ where: { customerId, type: 'CONFIGURACAO', status: 'SUBMITTED' }, orderBy: { submittedAt: 'desc' } })
  if (!req) return fail('Nenhum briefing de configuração respondido')
  const snap = req.templateSnapshot as unknown as { fields: BriefingField[] }

  let res: Response
  try {
    res = await fetch(`${env.ARENAHUB_URL}/api/integrations/crm/provision`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ARENAHUB_PROVISION_API_KEY },
      body: JSON.stringify({
        customer: { id: customer.id, name: customer.name, contactName: customer.contactName, email: customer.email, phone: customer.phone, document: customer.document, mrrValue: Number(customer.mrrValue), setupFee: Number(customer.setupFee), tenantId: customer.arenahubTenantId },
        fields: snap.fields.map((f) => ({ id: f.id, fieldType: f.fieldType })),
        answers: req.answers,
      }),
      signal: AbortSignal.timeout(60_000),
    })
  } catch (err) {
    return fail(`Não foi possível falar com o ArenaHub: ${(err as Error).message}`)
  }
  const body = (await res.json().catch(() => ({}))) as { tenantId?: string; generatedPasswords?: { name: string; email: string; password: string }[]; message?: string }
  if (!res.ok || !body.tenantId) {
    // Falha depois de criar a arena: guarda o id para a próxima tentativa reaproveitar a mesma arena.
    if (body.tenantId && !customer.arenahubTenantId) await prisma.customer.update({ where: { id: customerId }, data: { arenahubTenantId: body.tenantId } }).catch(() => undefined)
    return fail(body.message ?? `ArenaHub respondeu ${res.status}`)
  }

  await prisma.customer.update({
    where: { id: customerId },
    data: {
      arenahubTenantId: body.tenantId, provisionedAt: new Date(), provisionError: null,
      provisionCredentialsEnc: body.generatedPasswords?.length ? encryptSecret(JSON.stringify(body.generatedPasswords)) : null,
    },
  })
  await advanceTo(customerId, 'CONFIG_CONCLUIDA')
  audit('onboarding.provisioned', { customerId, tenantId: body.tenantId })
  return { tenantId: body.tenantId }
}

export async function getCredentials(customerId: string, userId: string) {
  const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { provisionCredentialsEnc: true } })
  if (!c) throw httpError(404, 'Cliente não encontrado')
  audit('onboarding.credentials_viewed', { customerId, userId })
  return c.provisionCredentialsEnc ? (JSON.parse(decryptSecret(c.provisionCredentialsEnc)) as { name: string; email: string; password: string }[]) : []
}
