import crypto from 'node:crypto'
import { env } from '../config/env'

// Criptografia simétrica para segredos em repouso (token do ZapSign, API key do Asaas).
// AES-256-GCM com chave derivada de ENCRYPTION_KEY (cai no JWT_SECRET quando ausente).
// Formato do ciphertext: base64(iv).base64(authTag).base64(cipher)

const KEY = crypto.createHash('sha256').update(env.ENCRYPTION_KEY ?? env.JWT_SECRET).digest()
const IV_BYTES = 12

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(IV_BYTES)
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv)
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64')}.${tag.toString('base64')}.${enc.toString('base64')}`
}

export function decryptSecret(payload: string): string {
  const [ivB64, tagB64, dataB64] = payload.split('.')
  if (!ivB64 || !tagB64 || !dataB64) throw new Error('Ciphertext inválido')
  const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(ivB64, 'base64'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
  const dec = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()])
  return dec.toString('utf8')
}

/** Compara dois segredos em tempo constante (evita vazar o tamanho/conteúdo pelo tempo de resposta). */
export function secretsMatch(provided: string, expected: string | null | undefined): boolean {
  if (!expected) return false
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
