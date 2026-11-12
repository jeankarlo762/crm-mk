import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('../shared/config/env', () => ({
  env: {
    EVOLUTION_API_URL: 'http://evolution.test:8080',
    EVOLUTION_API_KEY: 'key-123',
    EVOLUTION_INSTANCE: 'crm',
    WHATSAPP_WEBHOOK_BASE_URL: 'https://crm.example',
    JWT_SECRET: 'x'.repeat(32),
  },
}))
vi.mock('./system-alert.service', () => ({ createSystemAlert: vi.fn() }))

import * as wa from './evolution.service'

type Reply = { status?: number; body: unknown }
function mockFetch(routes: Record<string, Reply | ((body: unknown) => Reply)>) {
  const calls: Array<{ method: string; path: string; body: unknown; apikey: string }> = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method: String(init.method), path, body, apikey: (init.headers as Record<string, string>).apikey })
    const r = routes[`${init.method} ${path}`]
    const rep = typeof r === 'function' ? r(body) : r ?? { status: 404, body: { status: 404, error: 'Not Found', response: { message: ['not found'] } } }
    return new Response(JSON.stringify(rep.body), { status: rep.status ?? 200 })
  }))
  return calls
}

describe('evolution.service', () => {
  beforeEach(() => vi.unstubAllGlobals())
  afterEach(() => vi.unstubAllGlobals())

  it('connect: cria a instância se não existir, cadastra o webhook e expõe o QR', async () => {
    let created = false
    const calls = mockFetch({
      'GET /instance/connectionState/crm': () => (created ? { body: { instance: { instanceName: 'crm', state: 'connecting' } } } : { status: 404, body: { response: { message: ['The "crm" instance does not exist'] } } }),
      'POST /instance/create': () => { created = true; return { status: 201, body: { instance: { instanceName: 'crm' }, hash: 'h', qrcode: { base64: 'data:image/png;base64,AAA' } } } },
      'POST /webhook/set/crm': { status: 201, body: {} },
      'GET /instance/connect/crm': { body: { base64: 'data:image/png;base64,BBB', code: 'x', count: 1 } },
    })
    await wa.connect('campaign-broadcast')
    expect(calls.every((c) => c.apikey === 'key-123')).toBe(true)
    expect(calls.find((c) => c.path === '/instance/create')!.body).toMatchObject({ instanceName: 'crm', qrcode: true, integration: 'WHATSAPP-BAILEYS' })
    expect(calls.find((c) => c.path === '/webhook/set/crm')!.body).toEqual({
      webhook: { enabled: true, url: `https://crm.example/api/public/whatsapp/webhook/${wa.webhookSecret()}`, byEvents: false, base64: false, events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE', 'QRCODE_UPDATED'] },
    })
    expect(wa.getInfo()).toMatchObject({ status: 'connecting', qr: 'data:image/png;base64,BBB' })
  })

  it('sendMessage: escolhe a variação do número que existe no WhatsApp (9º dígito)', async () => {
    const calls = mockFetch({
      'GET /instance/connectionState/crm': { body: { instance: { state: 'open' } } },
      'POST /chat/whatsappNumbers/crm': (b) => ({ body: (b as { numbers: string[] }).numbers.map((n) => ({ number: n, exists: n === '554899123456', jid: `${n}@s.whatsapp.net` })) }),
      'POST /message/sendText/crm': { status: 201, body: { key: { id: 'abc' } } },
    })
    await wa.refreshInfo()
    expect(await wa.sendMessage('campaign-broadcast', '+5548999123456', 'Oi')).toEqual({ ok: true })
    expect(calls.find((c) => c.path === '/chat/whatsappNumbers/crm')!.body).toEqual({ numbers: ['5548999123456', '554899123456'] })
    expect(calls.find((c) => c.path === '/message/sendText/crm')!.body).toEqual({ number: '554899123456@s.whatsapp.net', text: 'Oi' })
  })

  it('sendMessage: número fora do WhatsApp falha sem enviar', async () => {
    const calls = mockFetch({
      'GET /instance/connectionState/crm': { body: { instance: { state: 'open' } } },
      'POST /chat/whatsappNumbers/crm': { body: [{ number: '5548999123456', exists: false, jid: '5548999123456@s.whatsapp.net' }] },
    })
    await wa.refreshInfo()
    expect(await wa.sendMessage('k', '48999123456', 'Oi')).toEqual({ ok: false, error: 'Número não encontrado no WhatsApp' })
    expect(calls.some((c) => c.path === '/message/sendText/crm')).toBe(false)
  })

  it('sendMessage: sessão caiu no envio → erro que pausa a campanha', async () => {
    let open = true
    mockFetch({
      'GET /instance/connectionState/crm': () => ({ body: { instance: { state: open ? 'open' : 'close' } } }),
      'POST /chat/whatsappNumbers/crm': { body: [{ number: '5548999123456', exists: true, jid: '5548999123456@s.whatsapp.net' }] },
      'POST /message/sendText/crm': () => { open = false; return { status: 400, body: { response: { message: ['Connection Closed'] } } } },
    })
    await wa.refreshInfo()
    const r = await wa.sendMessage('k', '48999123456', 'Oi')
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/^WhatsApp não conectado/)
  })

  it('webhook: repassa o telefone de quem respondeu e ignora o resto', async () => {
    const seen: string[] = []
    wa.onIncomingMessage((_k, phone) => { seen.push(phone) })
    const up = (key: object) => wa.handleWebhook({ event: 'messages.upsert', instance: 'crm', data: { key, message: { conversation: 'oi' } } })
    await up({ remoteJid: '5548999123456@s.whatsapp.net', fromMe: false })
    await up({ remoteJid: '123@lid', remoteJidAlt: '5511988887777@s.whatsapp.net', fromMe: false })
    await up({ remoteJid: '5548999000000@s.whatsapp.net', fromMe: true })
    await up({ remoteJid: '1203@g.us', fromMe: false })
    await wa.handleWebhook({ event: 'messages.upsert', instance: 'outra', data: { key: { remoteJid: '5548999000001@s.whatsapp.net' } } })
    expect(seen).toEqual(['5548999123456', '5511988887777'])
  })

  it('webhook: connection.update atualiza o status', async () => {
    await wa.handleWebhook({ event: 'connection.update', instance: 'crm', data: { instance: 'crm', state: 'open' } })
    expect(wa.getInfo().status).toBe('connected')
  })
})
