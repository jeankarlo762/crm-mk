import { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../config/database'
import { authenticate, requireAdmin, requireRole } from '../middlewares/auth'
import { hashPassword } from '../utils/password'
import { httpError } from '../utils/errors'

const roleEnum = z.enum(['ADMIN', 'MANAGER', 'SELLER'])

const createSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório'),
  email: z.string().email('Email inválido').transform((v) => v.toLowerCase().trim()),
  phone: z.string().trim().optional().nullable(),
  password: z.string().min(8, 'A senha deve ter no mínimo 8 caracteres'),
  role: roleEnum.default('SELLER'),
})

const updateSchema = z.object({
  name: z.string().trim().min(1, 'Nome obrigatório').optional(),
  phone: z.string().trim().optional().nullable(),
  role: roleEnum.optional(),
  active: z.boolean().optional(),
})

const resetPasswordSchema = z.object({
  password: z.string().min(8, 'A senha deve ter no mínimo 8 caracteres'),
})

const publicSelect = { id: true, name: true, email: true, phone: true, role: true, active: true, createdAt: true } as const

export async function userRoutes(app: FastifyInstance) {
  app.addHook('preHandler', authenticate)

  // ADMIN vê todos; MANAGER só precisa dos ativos (para atribuir leads).
  app.get('/', { preHandler: [requireRole('ADMIN', 'MANAGER')] }, async (request, reply) => {
    const where = request.user.role === 'ADMIN' ? {} : { active: true }
    const users = await prisma.user.findMany({ where, select: publicSelect, orderBy: { name: 'asc' } })
    return reply.send(users)
  })

  app.post('/', { preHandler: [requireAdmin] }, async (request, reply) => {
    const input = createSchema.parse(request.body)
    const user = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        phone: input.phone || null,
        role: input.role,
        passwordHash: await hashPassword(input.password),
      },
      select: publicSelect,
    })
    return reply.status(201).send(user)
  })

  app.patch('/:id', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: z.string() }).parse(request.params)
    const input = updateSchema.parse(request.body)

    // Evita o admin se trancar para fora do sistema.
    if (id === request.user.id && (input.active === false || (input.role && input.role !== 'ADMIN'))) {
      throw httpError(400, 'Você não pode desativar nem rebaixar a própria conta')
    }

    const user = await prisma.user.update({
      where: { id },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.phone !== undefined && { phone: input.phone || null }),
        ...(input.role !== undefined && { role: input.role }),
        ...(input.active !== undefined && { active: input.active }),
      },
      select: publicSelect,
    })
    if (input.active === false) await prisma.refreshToken.deleteMany({ where: { userId: id } })
    return reply.send(user)
  })

  app.post('/:id/password', { preHandler: [requireAdmin] }, async (request, reply) => {
    const { id } = z.object({ id: z.string() }).parse(request.params)
    const { password } = resetPasswordSchema.parse(request.body)
    await prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(password) } })
    await prisma.refreshToken.deleteMany({ where: { userId: id } })
    return reply.send({ success: true })
  })
}
