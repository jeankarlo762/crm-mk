import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../shared/config/database', () => ({ prisma: {} }))

import { env } from '../shared/config/env'
import { invalidateGoogleConfig } from './google-config.service'
import { buildAuthUrl, buildEventBody, isGoogleConfigured, meetLinkOf, signState, verifyState, appUrl } from './google-calendar.service'
import { defaultUserColor, effectiveColor, USER_COLOR_PALETTE } from '../utils/user-color'

const ev = { id: 'm1', title: 'Apresentação', startsAt: new Date('2026-10-12T17:30:00Z'), endsAt: new Date('2026-10-12T18:30:00Z'), clientName: 'Maria', clientPhone: '48999123456', clientEmail: null, notes: 'Levar proposta' }

beforeEach(() => {
  invalidateGoogleConfig()
  Object.assign(env, { GOOGLE_OAUTH_CLIENT_ID: 'cid', GOOGLE_OAUTH_CLIENT_SECRET: 'sec', GOOGLE_OAUTH_REDIRECT_URI: 'https://api.exemplo.com/api/public/google-calendar/callback', APP_URL: undefined })
})

describe('evento do Google Calendar', () => {
  it('pede a criação do link do Meet e usa o fuso de Brasília', () => {
    const body = buildEventBody(ev, true)
    expect(body.conferenceData?.createRequest.conferenceSolutionKey.type).toBe('hangoutsMeet')
    expect(body.conferenceData?.createRequest.requestId).toBe('crm-m1')
    expect(body.start).toEqual({ dateTime: '2026-10-12T17:30:00.000Z', timeZone: 'America/Sao_Paulo' })
    expect(body.description).toContain('Cliente: Maria')
    expect(body.description).toContain('Telefone: 48999123456')
    expect(body.description).toContain('Levar proposta')
  })

  it('na atualização não recria a conferência; com e-mail do cliente, convida', () => {
    const body = buildEventBody({ ...ev, clientEmail: 'maria@x.com' }, false)
    expect(body).not.toHaveProperty('conferenceData')
    expect(body.attendees).toEqual([{ email: 'maria@x.com', displayName: 'Maria' }])
  })

  it('extrai o link do Meet do evento', () => {
    expect(meetLinkOf({ hangoutLink: 'https://meet.google.com/a' })).toBe('https://meet.google.com/a')
    expect(meetLinkOf({ conferenceData: { entryPoints: [{ entryPointType: 'phone', uri: 'tel:1' }, { entryPointType: 'video', uri: 'https://meet.google.com/b' }] } })).toBe('https://meet.google.com/b')
    expect(meetLinkOf({})).toBeNull()
  })
})

describe('conexão OAuth', () => {
  it('só está configurado com id, segredo e redirect', async () => {
    expect(await isGoogleConfigured()).toBe(true)
    Object.assign(env, { GOOGLE_OAUTH_CLIENT_SECRET: undefined })
    invalidateGoogleConfig()
    expect(await isGoogleConfigured()).toBe(false)
  })

  it('URL de autorização pede refresh token, escopo de eventos e leva o state do usuário', async () => {
    const url = new URL(await buildAuthUrl('u1'))
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(url.searchParams.get('access_type')).toBe('offline')
    expect(url.searchParams.get('prompt')).toBe('consent')
    expect(url.searchParams.get('scope')).toContain('https://www.googleapis.com/auth/calendar.events')
    expect(verifyState(url.searchParams.get('state') as string)).toBe('u1')
  })

  it('state adulterado ou de outra finalidade é recusado', () => {
    expect(() => verifyState('lixo')).toThrow()
    const state = signState('u1')
    expect(() => verifyState(state.slice(0, -2) + 'xx')).toThrow()
  })

  it('volta ao frontend: APP_URL, senão a 1ª origem do CORS', async () => {
    Object.assign(env, { APP_URL: 'https://crm.exemplo.com/', CORS_ORIGINS: 'https://outro.com' })
    invalidateGoogleConfig()
    expect(await appUrl()).toBe('https://crm.exemplo.com')
    Object.assign(env, { APP_URL: undefined })
    invalidateGoogleConfig()
    expect(await appUrl()).toBe('https://outro.com')
  })
})

describe('cor do usuário', () => {
  it('usa a escolhida (minúscula) e, sem escolha, uma cor estável da paleta', () => {
    expect(effectiveColor({ id: 'a', color: '#AABBCC' })).toBe('#aabbcc')
    expect(effectiveColor({ id: 'a', color: 'vermelho' })).toBe(defaultUserColor('a'))
    expect(effectiveColor({ id: 'a', color: null })).toBe(defaultUserColor('a'))
    expect(USER_COLOR_PALETTE).toContain(defaultUserColor('qualquer-id'))
    expect(defaultUserColor('x')).toBe(defaultUserColor('x'))
  })
})
