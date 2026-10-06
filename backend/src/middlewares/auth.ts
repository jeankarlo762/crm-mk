import { FastifyRequest, FastifyReply } from 'fastify'
import { verifyAccessToken } from '../utils/token'
import { prisma } from '../config/database'

export type Role = 'ADMIN' | 'MANAGER' | 'SELLER'

declare module 'fastify' {
  interface FastifyRequest {
    user: { id: string; name: string; email: string; role: Role }
  }
}

export async function authenticate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const header = request.headers.authorization
  if (!header?.startsWith('Bearer ')) {
    reply.status(401).send({ error: true, message: 'Token não fornecido', code: 'UNAUTHORIZED' })
    return
  }

  try {
    const payload = verifyAccessToken(header.slice(7))
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, name: true, email: true, role: true, active: true },
    })
    if (!user || !user.active) {
      reply.status(401).send({ error: true, message: 'Usuário inativo ou não encontrado', code: 'UNAUTHORIZED' })
      return
    }
    request.user = { id: user.id, name: user.name, email: user.email, role: user.role as Role }
  } catch {
    reply.status(401).send({ error: true, message: 'Token inválido ou expirado', code: 'TOKEN_EXPIRED' })
  }
}

export function requireRole(...roles: Role[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!roles.includes(request.user?.role)) {
      reply.status(403).send({ error: true, message: 'Permissão insuficiente', code: 'FORBIDDEN' })
    }
  }
}

export const requireAdmin = requireRole('ADMIN')

/** Vendedor só enxerga o que é dele; ADMIN e MANAGER enxergam tudo. */
export function isRestricted(request: FastifyRequest): boolean {
  return request.user.role === 'SELLER'
}
