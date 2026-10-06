/**
 * Copia os tickets de suporte do ArenaHub (SupportTicket / SupportTicketMessage) para o CRM MK.
 *
 *   SOURCE_DATABASE_URL=postgresql://...arenahub...  npx tsx prisma/import-support-from-arenahub.ts            (simulação)
 *   SOURCE_DATABASE_URL=postgresql://...arenahub...  npx tsx prisma/import-support-from-arenahub.ts --apply    (grava)
 *
 * - Idempotente: o id do ticket/mensagem no ArenaHub vira `externalId` aqui; rodar de novo não duplica.
 * - O tenant da arena vira `externalTenantId`; se um Cliente do CRM tiver `arenahubTenantId` igual, o ticket é vinculado.
 *   Clientes sem esse id ficam só com o nome da arena (customerName) e podem ser vinculados depois na tela.
 * - authorType: TENANT → CUSTOMER, SUPPORT → STAFF. A resposta antiga em `replyText` (formato pré-chat) vira mensagem STAFF.
 * - Nunca apaga nada no destino.
 */
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'

const apply = process.argv.includes('--apply')
const sourceUrl = process.env.SOURCE_DATABASE_URL
if (!sourceUrl || sourceUrl === process.env.DATABASE_URL) {
  console.error('Defina SOURCE_DATABASE_URL (banco do ArenaHub), diferente de DATABASE_URL (CRM).')
  process.exit(1)
}

// O schema do ArenaHub é diferente: lê por SQL cru, com os nomes de coluna de lá.
const src = new PrismaClient({ datasources: { db: { url: sourceUrl } } })
const dst = new PrismaClient()

interface SrcTicket {
  id: string; tenantId: string | null; tenantName: string | null; userId: string | null; userName: string | null; userEmail: string | null
  title: string; description: string; attachmentBase64: string | null; attachmentName: string | null; status: string
  replyText: string | null; repliedAt: Date | null; createdAt: Date; updatedAt: Date
}
interface SrcMessage {
  id: string; ticketId: string; authorType: string; authorName: string | null; body: string
  attachmentBase64: string | null; attachmentName: string | null; createdAt: Date
}

async function main() {
  console.log(apply ? '>> APLICANDO' : '>> SIMULAÇÃO (use --apply para gravar)')
  const tickets = await src.$queryRawUnsafe<SrcTicket[]>('SELECT * FROM "SupportTicket" ORDER BY "createdAt"')
  const messages = await src.$queryRawUnsafe<SrcMessage[]>('SELECT * FROM "SupportTicketMessage" ORDER BY "createdAt"')
  const customers = await dst.customer.findMany({ where: { arenahubTenantId: { not: null } }, select: { id: true, name: true, arenahubTenantId: true } })
  const byTenant = new Map(customers.map((c) => [c.arenahubTenantId as string, c]))

  const tenants = new Set(tickets.map((t) => t.tenantId).filter(Boolean))
  const linked = [...tenants].filter((t) => byTenant.has(t as string)).length
  console.table({ tickets: tickets.length, mensagens: messages.length, arenasDistintas: tenants.size, arenasComClienteVinculado: linked, respostasLegadas: tickets.filter((t) => t.replyText).length })
  if (!apply) return

  let created = 0, skipped = 0, msgs = 0
  for (const t of tickets) {
    const exists = await dst.supportTicket.findUnique({ where: { externalId: t.id }, select: { id: true } })
    if (exists) { skipped++; continue }
    const customer = t.tenantId ? byTenant.get(t.tenantId) : undefined
    const status = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].includes(t.status) ? t.status : 'OPEN'
    const ticket = await dst.supportTicket.create({
      data: {
        externalId: t.id, externalTenantId: t.tenantId, customerId: customer?.id ?? null, customerName: customer?.name ?? t.tenantName,
        contactName: t.userName, contactEmail: t.userEmail, title: t.title, description: t.description,
        attachmentBase64: t.attachmentBase64, attachmentName: t.attachmentName, status, source: 'IMPORT',
        resolvedAt: status === 'RESOLVED' ? t.updatedAt : null, closedAt: status === 'CLOSED' ? t.updatedAt : null,
        createdAt: t.createdAt, updatedAt: t.updatedAt,
      },
      select: { id: true },
    })
    created++
    const own = messages.filter((m) => m.ticketId === t.id)
    const hasSupportMsg = own.some((m) => m.authorType === 'SUPPORT')
    if (t.replyText && !hasSupportMsg) {
      await dst.supportTicketMessage.create({ data: { ticketId: ticket.id, authorType: 'STAFF', authorName: 'Equipe MK', body: t.replyText, createdAt: t.repliedAt ?? t.updatedAt, externalId: `${t.id}:reply` } })
      msgs++
    }
    for (const m of own) {
      await dst.supportTicketMessage.create({
        data: {
          ticketId: ticket.id, externalId: m.id, authorType: m.authorType === 'SUPPORT' ? 'STAFF' : 'CUSTOMER', authorName: m.authorName,
          body: m.body, attachmentBase64: m.attachmentBase64, attachmentName: m.attachmentName, createdAt: m.createdAt,
        },
      })
      msgs++
    }
    const firstStaff = own.find((m) => m.authorType === 'SUPPORT')?.createdAt ?? (t.replyText ? t.repliedAt : null)
    if (firstStaff) await dst.supportTicket.update({ where: { id: ticket.id }, data: { firstReplyAt: firstStaff } })
  }
  console.log(`>> tickets criados: ${created}, já existentes: ${skipped}, mensagens: ${msgs}`)
}

main()
  .catch((err) => { console.error(err); process.exit(1) })
  .finally(async () => { await src.$disconnect(); await dst.$disconnect() })
