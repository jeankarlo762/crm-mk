import { env } from './config/env'
import { prisma } from './config/database'
import { buildApp } from './app'
import { initSeedIfNeeded } from './seed'
import { startInvestigationWorker, stopInvestigationWorker } from './services/site-classify-queue.service'

const app = buildApp()

async function start() {
  try {
    await initSeedIfNeeded(prisma)
    await app.listen({ port: env.PORT, host: '0.0.0.0' })
    app.log.info(`CRM MK rodando na porta ${env.PORT} (${env.NODE_ENV})`)
    startInvestigationWorker() // fila persistente da investigação de site da Prospecção
  } catch (err) {
    app.log.error(err)
    await prisma.$disconnect()
    process.exit(1)
  }
}

async function shutdown() {
  stopInvestigationWorker()
  await app.close()
  await prisma.$disconnect()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

start()
