import { describe, it, expect, vi, beforeEach } from 'vitest'

const db = vi.hoisted(() => ({
  meeting: { findMany: vi.fn(), findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  user: { findUnique: vi.fn(), findMany: vi.fn() },
  lead: { findUnique: vi.fn() },
}))
const g = vi.hoisted(() => ({
  configured: true,
  connected: new Set<string>(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
}))
vi.mock('../shared/config/database', () => ({ prisma: db }))
vi.mock('./google-calendar.service', () => ({
  MEETING_TZ: 'America/Sao_Paulo',
  isGoogleConfigured: async () => g.configured,
  getConnection: async (id: string) => (g.connected.has(id) ? { googleEmail: 'x@y.com' } : null),
  connectedUserIds: async (ids: string[]) => new Set(ids.filter((i) => g.connected.has(i))),
  createEvent: g.createEvent,
  updateEvent: g.updateEvent,
  deleteEvent: g.deleteEvent,
}))

import { buildClientMessage, createMeeting, updateMeeting, deleteMeeting, syncMeeting, listMeetings } from './meeting.service'

const START = new Date('2026-10-12T17:30:00.000Z') // 14:30 em Brasília
const base = { title: 'Apresentação', startsAt: START, endsAt: new Date(START.getTime() + 3_600_000), clientName: 'Maria Souza', clientPhone: '48999123456', clientEmail: null }
const row = (o: Record<string, unknown> = {}) => ({
  id: 'm1', title: 'Apresentação', startsAt: START, endsAt: new Date(START.getTime() + 3_600_000), ownerId: 'u1', createdById: 'u1', leadId: null,
  clientName: 'Maria Souza', clientPhone: null, clientEmail: null, notes: null, status: 'SCHEDULED', meetLink: null, googleEventId: null,
  googleSyncError: null, createdAt: new Date(), updatedAt: new Date(), owner: { id: 'u1', name: 'Ana Lima', color: null }, lead: null, ...o,
})
const manager = { id: 'u9', role: 'MANAGER' }
const seller = { id: 'u1', role: 'SELLER' }

beforeEach(() => {
  vi.clearAllMocks()
  g.configured = true
  g.connected = new Set(['u1'])
  db.user.findUnique.mockResolvedValue({ active: true })
  db.meeting.create.mockResolvedValue({ id: 'm1' })
  db.meeting.findUniqueOrThrow.mockImplementation(async () => row())
  db.meeting.update.mockResolvedValue({})
  db.meeting.findUnique.mockResolvedValue(row())
  g.deleteEvent.mockResolvedValue(undefined)
})

describe('mensagem padrão para o cliente', () => {
  it('traz primeiro nome, data, hora de Brasília, link e assinatura', () => {
    const msg = buildClientMessage({ clientName: 'Maria Souza', startsAt: START, meetLink: 'https://meet.google.com/abc-defg-hij', ownerName: 'Ana Lima' })
    expect(msg).toContain('Olá, Maria!')
    expect(msg).toContain('12/10/2026')
    expect(msg).toContain('14:30')
    expect(msg).toContain('https://meet.google.com/abc-defg-hij')
    expect(msg).toContain('— Ana Lima, Grupo MK')
  })
  it('sem link ainda: avisa que será enviado', () => {
    expect(buildClientMessage({ clientName: 'João', startsAt: START })).toContain('O link da reunião será enviado em breve.')
  })
})

describe('criar reunião', () => {
  it('conectado ao Google: cria o evento e grava o link do Meet', async () => {
    g.createEvent.mockResolvedValue({ eventId: 'ev1', meetLink: 'https://meet.google.com/aaa' })
    await createMeeting({ ...base, ownerId: 'u1' }, manager)
    expect(g.createEvent).toHaveBeenCalledWith('u1', expect.objectContaining({ id: 'm1' }))
    expect(db.meeting.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { googleEventId: 'ev1', meetLink: 'https://meet.google.com/aaa', googleSyncError: null } })
  })

  it('responsável sem Google conectado: salva a reunião sem chamar o Google', async () => {
    g.connected = new Set()
    await createMeeting({ ...base, ownerId: 'u1' }, manager)
    expect(g.createEvent).not.toHaveBeenCalled()
    expect(db.meeting.create).toHaveBeenCalled()
  })

  it('Google falhou: a reunião fica salva e o erro vai para a própria reunião', async () => {
    g.createEvent.mockRejectedValue(new Error('Google Calendar (403): sem permissão'))
    await createMeeting({ ...base, ownerId: 'u1' }, manager)
    expect(db.meeting.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { googleSyncError: 'Google Calendar (403): sem permissão' } })
  })

  it('integração não configurada no servidor: nem tenta', async () => {
    g.configured = false
    await createMeeting({ ...base, ownerId: 'u1' }, manager)
    expect(g.createEvent).not.toHaveBeenCalled()
    expect(db.meeting.update).not.toHaveBeenCalled()
  })

  it('vendedor sempre agenda para si mesmo, mesmo pedindo outro responsável', async () => {
    g.configured = false
    await createMeeting({ ...base, ownerId: 'outro' }, seller)
    expect(db.meeting.create.mock.calls[0][0].data.ownerId).toBe('u1')
  })

  it('responsável inativo é recusado', async () => {
    db.user.findUnique.mockResolvedValue({ active: false })
    await expect(createMeeting({ ...base, ownerId: 'u2' }, manager)).rejects.toMatchObject({ statusCode: 400 })
  })

  it('vendedor não vincula lead de outra pessoa', async () => {
    db.lead.findUnique.mockResolvedValue({ ownerId: 'outro' })
    await expect(createMeeting({ ...base, leadId: 'L1' }, seller)).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('editar, cancelar e apagar', () => {
  it('vendedor não edita reunião de outro', async () => {
    db.meeting.findUnique.mockResolvedValue(row({ ownerId: 'outro' }))
    await expect(updateMeeting('m1', { title: 'x' }, seller)).rejects.toMatchObject({ statusCode: 403 })
  })

  it('fim antes do início é recusado', async () => {
    await expect(updateMeeting('m1', { endsAt: new Date(START.getTime() - 1000) }, manager)).rejects.toMatchObject({ statusCode: 400 })
  })

  it('com evento já criado: atualiza no Google (não cria outro)', async () => {
    db.meeting.findUnique.mockResolvedValue(row({ googleEventId: 'ev1' }))
    g.updateEvent.mockResolvedValue({ meetLink: 'https://meet.google.com/aaa' })
    await updateMeeting('m1', { title: 'Novo título' }, manager)
    expect(g.updateEvent).toHaveBeenCalledWith('u1', 'ev1', expect.anything())
    expect(g.createEvent).not.toHaveBeenCalled()
  })

  it('trocar o responsável move o evento: apaga no antigo e cria no novo', async () => {
    g.connected = new Set(['u1', 'u2'])
    // 1ª leitura (loadEditable) = antes; 2ª (syncMeeting) = depois da troca
    db.meeting.findUnique.mockResolvedValueOnce(row({ ownerId: 'u1', googleEventId: 'ev1' })).mockResolvedValue(row({ ownerId: 'u2', googleEventId: 'ev1' }))
    g.createEvent.mockResolvedValue({ eventId: 'ev2', meetLink: 'https://meet.google.com/bbb' })
    await updateMeeting('m1', { ownerId: 'u2' }, manager)
    expect(g.deleteEvent).toHaveBeenCalledWith('u1', 'ev1')
    expect(g.createEvent).toHaveBeenCalledWith('u2', expect.anything())
  })

  it('cancelada: remove o evento do Google e limpa o link', async () => {
    db.meeting.findUnique.mockResolvedValue(row({ status: 'CANCELLED', googleEventId: 'ev1', meetLink: 'https://meet.google.com/aaa' }))
    await syncMeeting('m1')
    expect(g.deleteEvent).toHaveBeenCalledWith('u1', 'ev1')
    expect(db.meeting.update).toHaveBeenCalledWith({ where: { id: 'm1' }, data: { googleEventId: null, meetLink: null, googleSyncError: null } })
  })

  it('apagar remove o evento no Google e a reunião', async () => {
    db.meeting.findUnique.mockResolvedValue(row({ googleEventId: 'ev1' }))
    await deleteMeeting('m1', manager)
    expect(g.deleteEvent).toHaveBeenCalledWith('u1', 'ev1')
    expect(db.meeting.delete).toHaveBeenCalledWith({ where: { id: 'm1' } })
  })
})

describe('listar', () => {
  it('vendedor só enxerga as próprias reuniões; gerente pode filtrar por usuários', async () => {
    db.meeting.findMany.mockResolvedValue([])
    await listMeetings({ ownerIds: ['u5'] }, seller)
    expect(db.meeting.findMany.mock.calls[0][0].where).toEqual({ ownerId: 'u1' })
    await listMeetings({ ownerIds: ['u5', 'u6'] }, manager)
    expect(db.meeting.findMany.mock.calls[1][0].where).toEqual({ ownerId: { in: ['u5', 'u6'] } })
  })

  it('devolve a cor do usuário (a padrão quando ele não escolheu) e a mensagem pronta', async () => {
    db.meeting.findMany.mockResolvedValue([row({ meetLink: 'https://meet.google.com/aaa' })])
    const [m] = await listMeetings({}, manager)
    expect(m.owner?.color).toMatch(/^#[0-9a-f]{6}$/)
    expect(m.clientMessage).toContain('https://meet.google.com/aaa')
    expect(m.ownerGoogleConnected).toBe(true)
  })
})
