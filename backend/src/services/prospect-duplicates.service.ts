import { prisma } from '../shared/config/database'
import { STATUS_CONTATO } from '../schemas/lead.schema'
import { ownerGroupIdFor, syncOwnerGroups } from './owner-group.service'

/**
 * Duplicatas na Prospecção = leads com o MESMO CELULAR (mesmo critério do selo "mesmo dono"; telefone fixo compartilhado
 * por recepção/PBX não conta). Em cada grupo fica um lead e os demais saem. Nada é apagado sem prévia: o plano é calculado
 * aqui, mostrado ao usuário e recalculado no servidor na hora de aplicar.
 */

export interface DupMember {
  id: string
  arenaName: string
  city: string | null
  state: string | null
  status: string
  leadScore: number
  campaigns: number
  hasLead: boolean
}
export interface DupGroup {
  groupId: string
  phone: string
  keep: DupMember
  remove: DupMember[]
  /** Duplicatas que viraram lead no funil: não são apagadas (o lead depende delas). */
  protectedMembers: DupMember[]
}

type Row = {
  id: string; arenaName: string; city: string | null; state: string | null; status: string; leadScore: number
  convertedLeadId: string | null; contactName: string | null; instagram: string | null; website: string | null
  siteUrl: string | null; responsavel: string | null; area: string | null; notes: string | null
  numAvaliacoes: number | null; createdAt: Date; phoneE164: string | null; _count: { campaignRecipients: number }
}

const filled = (r: Row) => [r.contactName, r.instagram, r.website, r.siteUrl, r.responsavel, r.area, r.notes].filter(Boolean).length
const progress = (s: string) => Math.max(0, (STATUS_CONTATO as readonly string[]).indexOf(s))

/** Quem fica: já virou lead > mais avançado no contato > mais histórico de campanha > mais completo > melhor score > mais antigo. */
export function compareKeep(a: Row, b: Row): number {
  return (
    Number(!!b.convertedLeadId) - Number(!!a.convertedLeadId) ||
    progress(b.status) - progress(a.status) ||
    b._count.campaignRecipients - a._count.campaignRecipients ||
    filled(b) - filled(a) ||
    b.leadScore - a.leadScore ||
    (b.numAvaliacoes ?? 0) - (a.numAvaliacoes ?? 0) ||
    a.createdAt.getTime() - b.createdAt.getTime() ||
    a.id.localeCompare(b.id)
  )
}

const member = (r: Row): DupMember => ({
  id: r.id, arenaName: r.arenaName, city: r.city, state: r.state, status: r.status, leadScore: r.leadScore,
  campaigns: r._count.campaignRecipients, hasLead: !!r.convertedLeadId,
})

const SELECT = {
  id: true, arenaName: true, city: true, state: true, status: true, leadScore: true, convertedLeadId: true, contactName: true,
  instagram: true, website: true, siteUrl: true, responsavel: true, area: true, notes: true, numAvaliacoes: true, createdAt: true,
  phoneE164: true, _count: { select: { campaignRecipients: true } },
} as const

async function loadGroups(): Promise<Map<string, Row[]>> {
  const dupPhones = await prisma.prospect.groupBy({
    by: ['phoneE164'],
    where: { phoneMobile: true, phoneE164: { not: null } },
    having: { phoneE164: { _count: { gt: 1 } } },
  })
  const phones = dupPhones.map((d) => d.phoneE164).filter((p): p is string => !!p)
  const groups = new Map<string, Row[]>()
  if (phones.length === 0) return groups
  const rows = await prisma.prospect.findMany({ where: { phoneMobile: true, phoneE164: { in: phones } }, select: SELECT })
  for (const r of rows) {
    const list = groups.get(r.phoneE164 as string) ?? []
    list.push(r)
    groups.set(r.phoneE164 as string, list)
  }
  return groups
}

export async function planDuplicates(): Promise<{ groups: DupGroup[]; totalToRemove: number }> {
  const groups: DupGroup[] = []
  for (const [phone, rows] of await loadGroups()) {
    const sorted = [...rows].sort(compareKeep)
    const [keep, ...others] = sorted
    const protectedMembers = others.filter((r) => r.convertedLeadId).map(member)
    const remove = others.filter((r) => !r.convertedLeadId).map(member)
    if (remove.length === 0) continue
    groups.push({ groupId: ownerGroupIdFor(phone), phone, keep: member(keep), remove, protectedMembers })
  }
  groups.sort((a, b) => b.remove.length - a.remove.length || a.keep.arenaName.localeCompare(b.keep.arenaName))
  return { groups, totalToRemove: groups.reduce((n, g) => n + g.remove.length, 0) }
}

/**
 * Aplica a remoção nos grupos informados (ou em todos). Antes de apagar, o lead que fica herda o que faltava nele
 * (contato, Instagram, site, responsável, área) e o histórico de campanha dos removidos, para os relatórios não perderem o vínculo.
 */
export async function removeDuplicates(groupIds?: string[]): Promise<{ groups: number; removed: number }> {
  const wanted = groupIds?.length ? new Set(groupIds) : null
  const all = await loadGroups()
  let groups = 0
  let removed = 0
  for (const [phone, rows] of all) {
    if (wanted && !wanted.has(ownerGroupIdFor(phone))) continue
    const [keep, ...others] = [...rows].sort(compareKeep)
    const doomed = others.filter((r) => !r.convertedLeadId)
    if (doomed.length === 0) continue

    const pick = <K extends keyof Row>(k: K) => (keep[k] ? undefined : doomed.find((d) => d[k])?.[k])
    const dropped = doomed.map((d) => `${d.arenaName}${d.city ? ` (${d.city})` : ''}`).join('; ')
    const data = {
      contactName: pick('contactName'), instagram: pick('instagram'), website: pick('website'), siteUrl: pick('siteUrl'),
      responsavel: pick('responsavel'), area: pick('area'),
      notes: [keep.notes, `Duplicata removida: ${dropped}`].filter(Boolean).join('\n'),
    }
    const ids = doomed.map((d) => d.id)
    await prisma.$transaction([
      prisma.prospect.update({ where: { id: keep.id }, data }),
      prisma.campaignRecipient.updateMany({ where: { prospectId: { in: ids } }, data: { prospectId: keep.id } }),
      prisma.prospect.deleteMany({ where: { id: { in: ids } } }),
    ])
    await syncOwnerGroups([phone])
    groups++
    removed += ids.length
  }
  return { groups, removed }
}
