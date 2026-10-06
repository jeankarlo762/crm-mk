import Fastify from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import { env } from './config/env'
import { prisma } from './config/database'
import { registerRoutes } from './routes'
import { errorHandler } from './middlewares/errorHandler'
import { initSeedIfNeeded } from './seed'

// trustProxy: 1 — confia só no primeiro proxy (borda do Railway) para obter o IP real
// do cliente, sem aceitar X-Forwarded-For forjado (evita burlar o rate limit por IP).
const app = Fastify({ logger: env.NODE_ENV === 'development', trustProxy: 1 })

app.register(helmet, { contentSecurityPolicy: false })
app.register(rateLimit, { global: true, max: 300, timeWindow: '1 minute' })

const allowedOrigins = env.CORS_ORIGINS ? env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean) : null
app.register(cors, { origin: allowedOrigins ?? true })

registerRoutes(app)
app.setErrorHandler(errorHandler)

app.get('/health', async () => ({ status: 'ok', timestamp: new Date().toISOString() }))

async function start() {
  try {
    await initSeedIfNeeded(prisma)
    await app.listen({ port: env.PORT, host: '0.0.0.0' })
    console.log(`CRM MK rodando em http://localhost:${env.PORT}`)
  } catch (err) {
    app.log.error(err)
    await prisma.$disconnect()
    process.exit(1)
  }
}

async function shutdown() {
  await app.close()
  await prisma.$disconnect()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

start()
