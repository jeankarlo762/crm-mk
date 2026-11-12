import { Prisma } from '@prisma/client'
import { withoutSecrets } from '../utils/customer-safe'
import { prisma } from '../shared/config/database'
import { env } from '../shared/config/env'
import { httpError } from '../shared/http/errors'
import { audit } from '../shared/audit'
import { decryptSecret, encryptSecret } from '../shared/security/crypto'
import { ONBOARDING_STAGES, OnboardingStage } from '../schemas/onboarding.schema'
import { BriefingField } from '../schemas/briefing.schema'
import * as briefing from './briefing.service'
import { catalogIndex, resolveProductLine } from './customer-product.service'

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
      productLine: true,
      contracts: { select: { status: true, createdAt: true, items: true }, orderBy: { createdAt: 'desc' } },
      briefingRequests: { select: { type: true, status: true, token: true, sentAt: true, submittedAt: true }, orderBy: { createdAt: 'desc' } },
      lead: { select: { segment: true, owner: { select: { id: true, name: true } } } },
    },
  })
  const catalog = catalogIndex(await prisma.serviceCatalogItem.findMany({ select: { name: true, group: true } }))
  return customers.map((c) => {
    const latest = (type: string) => c.briefingRequests.find((b) => b.type === type)
    const cad = latest('CADASTRO')
    const cfg = latest('CONFIGURACAO')
    return {
      id: c.id, name: c.name, contactName: c.contactName, email: c.email, phone: c.phone, mrrValue: Number(c.mrrValue),
      stage: c.onboardingStage, stageChangedAt: c.onboardingStageChangedAt,
      scheduledDeliveryAt: c.scheduledDeliveryAt, deliveryMeetLink: c.deliveryMeetLink, deliveredAt: c.deliveredAt,
      provisionedAt: c.provisionedAt, provisionError: c.provisionError, hasArena: !!c.arenahubTenantId,
      // Chamada ao ArenaHub em andamento agora (o CRM roda numa réplica só): sem ela, "Provisionando..." não é verdade.
      provisioning: inFlight.has(c.id),
      // Em "Provisionando..." há tempo demais, sem erro nem conclusão: a execução morreu; a tela oferece tentar de novo.
      provisionStale: c.onboardingStage === 'CONFIGURACAO' && !c.provisionedAt && !c.provisionError && Date.now() - c.onboardingStageChangedAt.getTime() > STALE_PROVISION_MS,
      contractState: (c.contracts[0]?.status ?? 'NONE') as ContractState,
      cadastroBriefing: cad ? { status: cad.status, token: cad.token, sentAt: cad.sentAt, submittedAt: cad.submittedAt } : null,
      configBriefing: cfg ? { status: cfg.status, token: cfg.token, sentAt: cfg.sentAt, submittedAt: cfg.submittedAt } : null,
      owner: c.lead?.owner ?? null,
      // Produto do cliente (MK_ARENA, MK_CORE...): ArenaHub > Clientes só mostra MK_ARENA.
      productLine: resolveProductLine(c, catalog),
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
      arenahubTenantId: true, productLine: true, onboardingStage: true, onboardingStageChangedAt: true,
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
  const [openTickets, briefings, contractItems, catalogRows] = await Promise.all([
    prisma.supportTicket.count({ where: { customerId, status: { in: OPEN_TICKET_STATUSES } } }),
    briefing.listForCustomer(customerId),
    prisma.contract.findMany({ where: { customerId }, select: { status: true, items: true } }),
    prisma.serviceCatalogItem.findMany({ select: { name: true, group: true } }),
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
    // productLine = o que a equipe definiu (nulo = automático); resolvedProductLine = o que vale de fato.
    resolvedProductLine: resolveProductLine({ ...c, contracts: contractItems }, catalogIndex(catalogRows)),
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

const PROVISION_PATH = '/api/integrations/crm/provision'
/** "Provisionando..." há mais que isso, sem erro nem conclusão, é execução que morreu (reinício do servidor, por exemplo). */
export const STALE_PROVISION_MS = 10 * 60_000

const arenahubUrl = (): string => `${(env.ARENAHUB_URL ?? '').replace(/\/+$/, '')}${PROVISION_PATH}`

/** Traduz a resposta do ArenaHub numa orientação que a equipe consegue executar (a mensagem crua quase nunca diz o que fazer). */
export function explainArenaHubError(status: number, message: string | undefined, hasTenantId: boolean): string {
  if (status === 401) return 'O ArenaHub recusou a chave da integração. Confira se ARENAHUB_PROVISION_API_KEY (no CRM) é igual a CRM_PROVISION_API_KEY (no ArenaHub).'
  if (status === 503) return 'A integração está desligada no ArenaHub: defina CRM_PROVISION_API_KEY lá.'
  if (status === 404 && !message) return 'O ArenaHub não tem a rota de provisionamento neste endereço. Confira ARENAHUB_URL (só o endereço do backend, sem /api no final) e se o ArenaHub está atualizado.'
  if (status === 409 && /e-?mail da arena/i.test(message ?? '') && !hasTenantId) {
    return 'Já existe uma arena no ArenaHub com o e-mail deste cliente, mas ela não está ligada ao cadastro. Informe o ID dela em Clientes ativos › editar › "ID no ArenaHub (tenant)" e tente de novo.'
  }
  return message ?? `ArenaHub respondeu ${status}`
}

export function networkMessage(err: unknown): string {
  const e = err as Error & { cause?: { code?: string } }
  const code = e.cause?.code
  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND') return `Não foi possível alcançar o ArenaHub (${code}). Confira ARENAHUB_URL.`
  if (e.name === 'TimeoutError' || e.name === 'AbortError') return 'O ArenaHub não respondeu a tempo.'
  return `Não foi possível falar com o ArenaHub: ${e.message}`
}

/**
 * Testa a integração SEM criar nada: o ArenaHub confere a chave antes de validar o corpo, então um corpo vazio responde
 * 400 quando o endereço, a rota e a chave estão certos (e 401/503/404 quando não estão).
 */
export async function checkArenaHubConnection(): Promise<{ ok: boolean; message: string }> {
  if (!env.ARENAHUB_URL || !env.ARENAHUB_PROVISION_API_KEY) return { ok: false, message: 'Faltam ARENAHUB_URL e/ou ARENAHUB_PROVISION_API_KEY no CRM.' }
  try {
    const res = await fetch(arenahubUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ARENAHUB_PROVISION_API_KEY },
      body: '{}',
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status === 400) return { ok: true, message: 'Conexão ok: o ArenaHub respondeu e aceitou a chave da integração.' }
    const body = (await res.json().catch(() => ({}))) as { message?: string }
    return { ok: false, message: explainArenaHubError(res.status, body.message, false) }
  } catch (err) {
    return { ok: false, message: networkMessage(err) }
  }
}

type ProvisionResult = { tenantId: string }
const inFlight = new Map<string, Promise<ProvisionResult>>()

/**
 * Cria e configura a arena no ArenaHub a partir do briefing de configuração. Idempotente no lado de lá (reaproveita o tenant).
 * Só uma execução por cliente por vez: o envio do briefing e o arrasto do card podem disparar juntos e, sem isso, duas
 * chamadas simultâneas criariam a arena em duplicidade.
 */
export function runProvision(customerId: string): Promise<ProvisionResult> {
  const running = inFlight.get(customerId)
  if (running) return running
  const p = doProvision(customerId).finally(() => inFlight.delete(customerId))
  inFlight.set(customerId, p)
  return p
}

async function doProvision(customerId: string): Promise<ProvisionResult> {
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
    res = await fetch(arenahubUrl(), {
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
    return fail(networkMessage(err))
  }
  const body = (await res.json().catch(() => ({}))) as { tenantId?: string; generatedPasswords?: { name: string; email: string; password: string }[]; alreadyProvisioned?: boolean; message?: string }
  if (!res.ok || !body.tenantId) {
    // Falha depois de criar a arena: guarda o id para a próxima tentativa reaproveitar a mesma arena.
    if (body.tenantId && !customer.arenahubTenantId) await prisma.customer.update({ where: { id: customerId }, data: { arenahubTenantId: body.tenantId } }).catch(() => undefined)
    return fail(explainArenaHubError(res.status, body.message, !!(body.tenantId ?? customer.arenahubTenantId)))
  }

  // Uma 2ª execução num tenant já configurado devolve senhas NOVAS que o ArenaHub não aplicou (pulou a criação dos usuários):
  // gravá-las apagaria os logins corretos. Com credenciais já guardadas, mantém as que existem.
  const keepCredentials = body.alreadyProvisioned === true || (!!customer.provisionedAt && !!customer.provisionCredentialsEnc)
  await prisma.customer.update({
    where: { id: customerId },
    data: {
      arenahubTenantId: body.tenantId, provisionedAt: customer.provisionedAt ?? new Date(), provisionError: null,
      ...(!keepCredentials && body.generatedPasswords?.length ? { provisionCredentialsEnc: encryptSecret(JSON.stringify(body.generatedPasswords)) } : {}),
    },
  })
  await advanceTo(customerId, 'CONFIG_CONCLUIDA')
  audit('onboarding.provisioned', { customerId, tenantId: body.tenantId, kept_credentials: keepCredentials })
  return { tenantId: body.tenantId }
}

/** Ao subir o servidor: retoma o provisionamento de quem ficou parado em "Provisionando..." (execução que morreu num reinício). */
export async function resumeStuckProvisions(): Promise<number> {
  const stuck = await prisma.customer.findMany({
    where: { active: true, onboardingStage: 'CONFIGURACAO', provisionedAt: null, provisionError: null, onboardingStageChangedAt: { lt: new Date(Date.now() - 2 * 60_000) } },
    select: { id: true },
  })
  for (const c of stuck) void runProvision(c.id).catch(() => undefined)
  return stuck.length
}

export async function getCredentials(customerId: string, userId: string) {
  const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { provisionCredentialsEnc: true } })
  if (!c) throw httpError(404, 'Cliente não encontrado')
  audit('onboarding.credentials_viewed', { customerId, userId })
  return c.provisionCredentialsEnc ? (JSON.parse(decryptSecret(c.provisionCredentialsEnc)) as { name: string; email: string; password: string }[]) : []
}
