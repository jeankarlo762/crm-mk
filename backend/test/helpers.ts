import type { FastifyInstance } from 'fastify'
import { prisma } from '../src/shared/config/database'
import { hashPassword } from '../src/shared/security/password'

export const HAS_DB = !!process.env.TEST_DATABASE_URL

export const PASSWORD = 'Teste#2026ok'

/** Limpa todas as tabelas (ordem respeita as FKs) e recria o funil padrão. */
export async function resetDb() {
  await prisma.contract.deleteMany()
  await prisma.contractSettings.deleteMany()
  await prisma.serviceCatalogItem.deleteMany()
  await prisma.customerPaymentAccount.deleteMany()
  await prisma.zapSignConfig.deleteMany()
  await prisma.asaasConfig.deleteMany()
  await prisma.task.deleteMany()
  await prisma.activity.deleteMany()
  await prisma.customer.deleteMany()
  await prisma.lead.deleteMany()
  await prisma.refreshToken.deleteMany()
  await prisma.user.deleteMany()
  await prisma.stage.deleteMany()
  await prisma.stage.createMany({
    data: [
      { name: 'Novo', kind: 'OPEN', position: 0 },
      { name: 'Proposta', kind: 'OPEN', position: 1 },
      { name: 'Ganho', kind: 'WON', position: 2 },
      { name: 'Perdido', kind: 'LOST', position: 3 },
    ],
  })
}

export async function createUser(role: 'ADMIN' | 'MANAGER' | 'SELLER', email = `${role.toLowerCase()}@test.local`) {
  return prisma.user.create({
    data: { name: `${role} Teste`, email, role, passwordHash: await hashPassword(PASSWORD) },
  })
}

// A rota de login aceita 10 tentativas por minuto por IP. Um arquivo de teste faz dezenas de logins
// (vários usuários a cada teste), então cada login sai de um IP diferente para não esbarrar no limite.
let loginSeq = 0
export async function login(app: FastifyInstance, email: string, password = PASSWORD) {
  const n = ++loginSeq
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password }, remoteAddress: `10.99.${(n >> 8) & 255}.${n & 255}` })
  return { status: res.statusCode, body: res.json() as { accessToken: string; refreshToken: string } }
}

export function bearer(token: string) {
  return { authorization: `Bearer ${token}` }
}

export async function stageByKind(kind: 'OPEN' | 'WON' | 'LOST') {
  return prisma.stage.findFirstOrThrow({ where: { kind }, orderBy: { position: 'asc' } })
}
