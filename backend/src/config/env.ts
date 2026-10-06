import 'dotenv/config'
import { z } from 'zod'

const envSchema = z.object({
  // NODE_ENV vazio/ausente (Railway às vezes injeta "") é tratado como production.
  NODE_ENV: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? v : undefined),
    z.enum(['development', 'production', 'test']).default('production'),
  ),
  PORT: z.coerce.number().default(3001),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  // Origens permitidas no CORS, separadas por vírgula. Obrigatório em produção.
  CORS_ORIGINS: z.string().optional(),
  // Primeiro acesso: criado no boot só se ainda não existir nenhum usuário.
  SEED_ADMIN_NAME: z.string().default('Administrador MK'),
  SEED_ADMIN_EMAIL: z.string().email().optional(),
  SEED_ADMIN_PASSWORD: z.string().min(8).optional(),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Variáveis de ambiente inválidas:', parsed.error.flatten().fieldErrors)
  process.exit(1)
}

if (parsed.data.NODE_ENV === 'production' && !parsed.data.CORS_ORIGINS) {
  console.error('Variáveis de ambiente inválidas: CORS_ORIGINS é obrigatório em produção')
  process.exit(1)
}

export const env = parsed.data
