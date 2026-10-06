import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import * as authService from '../services/auth.service'
import { authenticate } from '../middlewares/auth'
import { prisma } from '../config/database'

// Limite rígido contra força bruta no login/refresh.
const strictLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }

const loginSchema = z.object({
  email: z.string().email('Email inválido').transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1, 'Senha obrigatória'),
})
const tokenSchema = z.object({ refreshToken: z.string().min(1, 'Refresh token obrigatório') })
const updateMeSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório'),
  phone: z.string().trim().optional().nullable(),
})
const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Senha atual obrigatória'),
  newPassword: z.string().min(8, 'A nova senha deve ter no mínimo 8 caracteres'),
})

export async function authRoutes(app: FastifyInstance) {
  app.post('/login', strictLimit, async (request, reply) => {
    const { email, password } = loginSchema.parse(request.body)
    return reply.send(await authService.login(email, password))
  })

  app.post('/refresh', strictLimit, async (request, reply) => {
    const { refreshToken } = tokenSchema.parse(request.body)
    return reply.send(await authService.refresh(refreshToken))
  })

  app.post('/logout', async (request, reply) => {
    const { refreshToken } = tokenSchema.parse(request.body)
    await authService.logout(refreshToken)
    return reply.send({ success: true })
  })

  app.get('/me', { preHandler: [authenticate] }, async (request, reply) => {
    return reply.send(await authService.getMe(request.user.id))
  })

  app.patch('/me', { preHandler: [authenticate] }, async (request, reply) => {
    const input = updateMeSchema.parse(request.body)
    const user = await prisma.user.update({
      where: { id: request.user.id },
      data: { name: input.name, phone: input.phone || null },
      select: { id: true, name: true, email: true, phone: true, role: true, active: true, createdAt: true },
    })
    return reply.send(user)
  })

  app.post('/me/password', { ...strictLimit, preHandler: [authenticate] }, async (request, reply) => {
    const { currentPassword, newPassword } = passwordSchema.parse(request.body)
    await authService.changePassword(request.user.id, currentPassword, newPassword)
    return reply.send({ success: true })
  })
}
