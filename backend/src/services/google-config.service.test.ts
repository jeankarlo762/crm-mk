import { describe, it, expect, vi, beforeEach } from 'vitest'

const store = vi.hoisted(() => ({ row: null as null | Record<string, string | null> }))
const db = vi.hoisted(() => ({
  googleCalendarSettings: {
    findUnique: vi.fn(async () => store.row),
    upsert: vi.fn(async ({ create, update }: { create: Record<string, string | null>; update: Record<string, string | null> }) => { store.row = { ...(store.row ?? create), ...update }; return store.row }),
    deleteMany: vi.fn(async () => { store.row = null }),
  },
}))
vi.mock('../shared/config/database', () => ({ prisma: db }))

import { env } from '../shared/config/env'
import { clearConfig, getAdminView, getEffectiveConfig, invalidateGoogleConfig, saveConfig } from './google-config.service'
import { decryptSecret } from '../shared/security/crypto'

beforeEach(() => {
  store.row = null
  invalidateGoogleConfig()
  Object.assign(env, { GOOGLE_OAUTH_CLIENT_ID: undefined, GOOGLE_OAUTH_CLIENT_SECRET: undefined, GOOGLE_OAUTH_REDIRECT_URI: undefined, APP_URL: undefined, CORS_ORIGINS: 'https://crm.exemplo.com' })
})

describe('credenciais do Google Calendar (tela de Configurações)', () => {
  it('sem nada configurado: não está configurado', async () => {
    expect(await getEffectiveConfig()).toBeNull()
    expect(await getAdminView()).toMatchObject({ configured: false, source: 'none', hasSecret: false })
  })

  it('salva pela tela: o segredo vai criptografado e nunca volta para a tela', async () => {
    await saveConfig({ clientId: ' abc.apps.googleusercontent.com ', clientSecret: 'GOCSPX-segredo', redirectUri: 'https://api.exemplo.com/api/public/google-calendar/callback', appUrl: 'https://crm.exemplo.com/' })
    const saved = store.row as Record<string, string>
    expect(saved.clientSecretEnc).not.toContain('GOCSPX')
    expect(decryptSecret(saved.clientSecretEnc)).toBe('GOCSPX-segredo')
    const cfg = await getEffectiveConfig()
    expect(cfg).toEqual({ clientId: 'abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-segredo', redirectUri: 'https://api.exemplo.com/api/public/google-calendar/callback', appUrl: 'https://crm.exemplo.com' })
    const view = await getAdminView()
    expect(view).toMatchObject({ configured: true, source: 'db', hasSecret: true })
    expect(JSON.stringify(view)).not.toContain('GOCSPX')
  })

  it('segredo em branco ao editar mantém o atual', async () => {
    await saveConfig({ clientId: 'id1', clientSecret: 'segredo-1', redirectUri: 'https://a.com/cb' })
    await saveConfig({ clientId: 'id2', clientSecret: '' })
    const cfg = await getEffectiveConfig()
    expect(cfg).toMatchObject({ clientId: 'id2', clientSecret: 'segredo-1' })
  })

  it('o que está no banco tem prioridade sobre as variáveis de ambiente; campo vazio cai nelas', async () => {
    Object.assign(env, { GOOGLE_OAUTH_CLIENT_ID: 'env-id', GOOGLE_OAUTH_CLIENT_SECRET: 'env-secret', GOOGLE_OAUTH_REDIRECT_URI: 'https://env.com/cb' })
    expect(await getAdminView()).toMatchObject({ configured: true, source: 'env', clientId: 'env-id' })
    await saveConfig({ clientId: 'db-id' })
    expect(await getEffectiveConfig()).toMatchObject({ clientId: 'db-id', clientSecret: 'env-secret', redirectUri: 'https://env.com/cb' })
  })

  it('limpar apaga o que foi salvo e volta às variáveis de ambiente', async () => {
    await saveConfig({ clientId: 'db-id', clientSecret: 's', redirectUri: 'https://a.com/cb' })
    expect(await getEffectiveConfig()).not.toBeNull()
    await clearConfig()
    expect(await getEffectiveConfig()).toBeNull()
  })

  it('banco indisponível/não migrado: usa só as variáveis de ambiente', async () => {
    db.googleCalendarSettings.findUnique.mockRejectedValueOnce(new Error('relation does not exist'))
    Object.assign(env, { GOOGLE_OAUTH_CLIENT_ID: 'e', GOOGLE_OAUTH_CLIENT_SECRET: 's', GOOGLE_OAUTH_REDIRECT_URI: 'https://env.com/cb' })
    expect(await getEffectiveConfig()).toMatchObject({ clientId: 'e', appUrl: 'https://crm.exemplo.com' })
  })
})
