import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const db = vi.hoisted(() => ({
  customer: { findUnique: vi.fn(), update: vi.fn(), findMany: vi.fn() },
  briefingRequest: { findFirst: vi.fn() },
  serviceCatalogItem: { findMany: vi.fn().mockResolvedValue([]) },
}))
vi.mock('../shared/config/database', () => ({ prisma: db }))
vi.mock('./briefing.service', () => ({ sendBriefing: vi.fn() }))

import { env } from '../shared/config/env'
import { decryptSecret, encryptSecret } from '../shared/security/crypto'
import { board, checkArenaHubConnection, explainArenaHubError, resumeStuckProvisions, runProvision, STALE_PROVISION_MS } from './onboarding.service'

const fields = [{ id: 'quadras', fieldType: 'COURTS_LIST', label: 'Quadras', required: true }]
const briefing = { answers: { quadras: [{ name: 'Q1', type: 'Beach' }] }, templateSnapshot: { fields } }
const customer = (o: Record<string, unknown> = {}) => ({
  id: 'c1', name: 'Arena', contactName: 'Maria', email: 'maria@arena.com', phone: '48999123456', document: '11222333000181',
  mrrValue: 199, setupFee: 500, arenahubTenantId: null, provisionedAt: null, provisionCredentialsEnc: null, onboardingStage: 'CONFIGURACAO', ...o,
})
const pw = [{ name: 'Maria', email: 'maria@arena.com', password: 'abc123' }]
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

let fetchMock: ReturnType<typeof vi.fn>
const updates = () => db.customer.update.mock.calls.map((c) => c[0].data as Record<string, unknown>)

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(env, { ARENAHUB_URL: 'https://arenahub.exemplo.com', ARENAHUB_PROVISION_API_KEY: 'k'.repeat(40) })
  db.customer.findUnique.mockResolvedValue(customer())
  db.customer.update.mockResolvedValue({})
  db.briefingRequest.findFirst.mockResolvedValue(briefing)
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('provisionamento do tenant no ArenaHub', () => {
  it('envia cliente, campos e respostas do briefing com a chave e grava tenant, conclusão e logins (criptografados)', async () => {
    fetchMock.mockResolvedValue(reply(200, { tenantId: 't1', generatedPasswords: pw }))
    expect(await runProvision('c1')).toEqual({ tenantId: 't1' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://arenahub.exemplo.com/api/integrations/crm/provision')
    expect(init.headers['x-api-key']).toBe('k'.repeat(40))
    const sent = JSON.parse(init.body)
    expect(sent.customer).toMatchObject({ id: 'c1', email: 'maria@arena.com', mrrValue: 199, tenantId: null })
    expect(sent.fields).toEqual([{ id: 'quadras', fieldType: 'COURTS_LIST' }])
    expect(sent.answers).toEqual(briefing.answers)
    const saved = updates().find((d) => d.arenahubTenantId === 't1')!
    expect(saved).toMatchObject({ provisionError: null })
    expect(saved.provisionedAt).toBeInstanceOf(Date)
    expect(JSON.parse(decryptSecret(saved.provisionCredentialsEnc as string))).toEqual(pw)
  })

  it('ARENAHUB_URL com barra no final não gera "//api" (rota inexistente)', async () => {
    Object.assign(env, { ARENAHUB_URL: 'https://arenahub.exemplo.com//' })
    fetchMock.mockResolvedValue(reply(200, { tenantId: 't1', generatedPasswords: [] }))
    await runProvision('c1')
    expect(fetchMock.mock.calls[0][0]).toBe('https://arenahub.exemplo.com/api/integrations/crm/provision')
  })

  it('segunda execução num tenant já configurado NÃO troca os logins corretos por senhas que o ArenaHub não aplicou', async () => {
    const original = encryptSecret(JSON.stringify(pw))
    db.customer.findUnique.mockResolvedValue(customer({ arenahubTenantId: 't1', provisionedAt: new Date('2026-10-01'), provisionCredentialsEnc: original }))
    fetchMock.mockResolvedValue(reply(200, { tenantId: 't1', generatedPasswords: [{ name: 'Maria', email: 'maria@arena.com', password: 'NOVA-nao-aplicada' }] }))
    await runProvision('c1')
    const data = updates().find((d) => d.provisionError === null)!
    expect(data).not.toHaveProperty('provisionCredentialsEnc')
    expect(data.provisionedAt).toEqual(new Date('2026-10-01')) // mantém a data original
  })

  it('quando o ArenaHub avisa alreadyProvisioned, não grava senhas', async () => {
    fetchMock.mockResolvedValue(reply(200, { tenantId: 't1', generatedPasswords: pw, alreadyProvisioned: true }))
    await runProvision('c1')
    expect(updates().find((d) => d.arenahubTenantId === 't1')).not.toHaveProperty('provisionCredentialsEnc')
  })

  it('duas chamadas ao mesmo tempo para o mesmo cliente viram UMA só ida ao ArenaHub', async () => {
    let release!: (r: Response) => void
    fetchMock.mockReturnValue(new Promise<Response>((res) => { release = res }))
    const a = runProvision('c1')
    const b = runProvision('c1')
    expect(a).toBe(b)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    release(reply(200, { tenantId: 't1', generatedPasswords: [] }))
    await Promise.all([a, b])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    // liberada a trava, uma nova execução volta a funcionar
    fetchMock.mockResolvedValue(reply(200, { tenantId: 't1', generatedPasswords: [] }))
    await runProvision('c1')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('falha do ArenaHub: guarda o erro explicado e o tenantId devolvido, para a nova tentativa reaproveitar a arena', async () => {
    fetchMock.mockResolvedValue(reply(500, { message: 'Erro interno ao configurar a arena', tenantId: 't9' }))
    await expect(runProvision('c1')).rejects.toMatchObject({ statusCode: 502 })
    const d = updates()
    expect(d.some((x) => x.arenahubTenantId === 't9')).toBe(true)
    expect(d.some((x) => String(x.provisionError).includes('Erro interno'))).toBe(true)
  })

  it('erros comuns de configuração viram orientação clara na tela', async () => {
    for (const [status, body, expected] of [
      [401, { message: 'Chave de API inválida' }, /ARENAHUB_PROVISION_API_KEY/],
      [503, { message: 'Integração com o CRM não configurada' }, /CRM_PROVISION_API_KEY/],
      [409, { message: 'Email da arena já cadastrado' }, /ID no ArenaHub/],
    ] as const) {
      db.customer.update.mockClear()
      fetchMock.mockResolvedValue(reply(status, body))
      await expect(runProvision('c1')).rejects.toBeDefined()
      expect(updates().some((x) => expected.test(String(x.provisionError)))).toBe(true)
    }
  })

  it('409 de e-mail com a arena já ligada ao cliente mantém a mensagem original (não sugere vincular de novo)', () => {
    expect(explainArenaHubError(409, 'Email da arena já cadastrado', true)).toBe('Email da arena já cadastrado')
    expect(explainArenaHubError(400, 'Link público já está em uso', false)).toBe('Link público já está em uso')
    expect(explainArenaHubError(502, undefined, false)).toBe('ArenaHub respondeu 502')
  })

  it('ArenaHub fora do ar vira mensagem de rede, e sem configuração nem chega a chamar', async () => {
    fetchMock.mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }))
    await expect(runProvision('c1')).rejects.toBeDefined()
    expect(updates().some((x) => String(x.provisionError).includes('ECONNREFUSED'))).toBe(true)

    fetchMock.mockClear()
    Object.assign(env, { ARENAHUB_URL: undefined })
    await expect(runProvision('c1')).rejects.toMatchObject({ statusCode: 502 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sem briefing de configuração respondido: erro claro, sem chamar o ArenaHub', async () => {
    db.briefingRequest.findFirst.mockResolvedValue(null)
    await expect(runProvision('c1')).rejects.toMatchObject({ statusCode: 502 })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('teste de conexão com o ArenaHub (sem criar nada)', () => {
  it('400 com corpo vazio = endereço, rota e chave certos', async () => {
    fetchMock.mockResolvedValue(reply(400, { message: 'customer: Required', code: 'BAD_REQUEST' }))
    const r = await checkArenaHubConnection()
    expect(r.ok).toBe(true)
    expect(fetchMock.mock.calls[0][1].body).toBe('{}')
  })

  it('chave errada, integração desligada, rota inexistente e rede caída explicam o que fazer', async () => {
    fetchMock.mockResolvedValueOnce(reply(401, { message: 'Chave de API inválida' }))
    expect((await checkArenaHubConnection())).toMatchObject({ ok: false, message: expect.stringContaining('CRM_PROVISION_API_KEY') })
    fetchMock.mockResolvedValueOnce(reply(503, { message: 'x' }))
    expect((await checkArenaHubConnection()).message).toContain('desligada')
    fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }))
    expect((await checkArenaHubConnection()).message).toContain('ARENAHUB_URL')
    fetchMock.mockRejectedValueOnce(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }))
    expect((await checkArenaHubConnection()).message).toContain('ENOTFOUND')
  })

  it('sem variáveis configuradas, avisa antes de qualquer chamada', async () => {
    Object.assign(env, { ARENAHUB_PROVISION_API_KEY: undefined })
    expect(await checkArenaHubConnection()).toMatchObject({ ok: false })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('provisionamento travado', () => {
  it('ao subir o servidor, retoma só quem está há mais de 2 min em "Provisionando..." sem erro nem conclusão', async () => {
    db.customer.findMany.mockResolvedValue([{ id: 'c1' }])
    fetchMock.mockResolvedValue(reply(200, { tenantId: 't1', generatedPasswords: [] }))
    expect(await resumeStuckProvisions()).toBe(1)
    const where = db.customer.findMany.mock.calls[0][0].where
    expect(where).toMatchObject({ active: true, onboardingStage: 'CONFIGURACAO', provisionedAt: null, provisionError: null })
    expect(where.onboardingStageChangedAt.lt).toBeInstanceOf(Date)
    expect(STALE_PROVISION_MS).toBe(10 * 60_000)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  })

  it('o quadro só mostra "provisionando" enquanto a chamada ao ArenaHub está de fato em andamento', async () => {
    const card = { ...customer(), onboardingStageChangedAt: new Date(), scheduledDeliveryAt: null, deliveryMeetLink: null, deliveredAt: null, provisionError: null, contracts: [], briefingRequests: [], lead: null }
    db.customer.findMany.mockResolvedValue([card])
    let finish: (r: Response) => void = () => undefined
    fetchMock.mockReturnValue(new Promise<Response>((r) => { finish = r }))

    expect((await board())[0].provisioning).toBe(false) // nada rodando: a tela oferece "Criar arena"
    const running = runProvision('c1')
    expect((await board())[0].provisioning).toBe(true)
    finish(reply(200, { tenantId: 't1', generatedPasswords: [] }))
    await running
    expect((await board())[0].provisioning).toBe(false)
  })
})
