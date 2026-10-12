import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { CalendarCheck } from 'lucide-react'
import { Button } from './ui/Button'
import { Card } from './ui/Card'
import * as calendarApi from '../api/calendar.api'
import { errMsg } from '../utils/apiError'

/** Conexão do usuário com o Google Calendar: reuniões viram eventos na agenda dele, com link do Google Meet. */
export function GoogleCalendarCard() {
  const [status, setStatus] = useState<calendarApi.GoogleStatus | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    calendarApi.googleStatus().then(setStatus).catch(() => setStatus(null))
  }, [])
  useEffect(load, [load])

  async function connect() {
    setBusy(true)
    try {
      window.location.href = await calendarApi.googleConnectUrl()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível iniciar a conexão com o Google')
      setBusy(false)
    }
  }

  async function disconnect() {
    setBusy(true)
    try {
      await calendarApi.googleDisconnect()
      toast.success('Google Calendar desconectado')
      load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível desconectar')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <h2 className="text-base font-semibold text-fg mb-1 flex items-center gap-2"><CalendarCheck size={18} /> Google Calendar</h2>
      <p className="text-sm text-fg-muted mb-4">
        Conecte sua conta Google para que cada reunião agendada no CRM vire um evento na sua agenda, com o link do Google Meet criado automaticamente.
      </p>
      {!status ? (
        <p className="text-sm text-fg-muted">Carregando...</p>
      ) : !status.configured ? (
        <p className="text-sm text-tone-amber-fg bg-tone-amber-bg rounded-lg px-3 py-2">
          A integração ainda não foi configurada no servidor. Peça ao administrador para configurar as credenciais do Google em Configurações › Google Calendar.
        </p>
      ) : status.connected ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-fg">
            <span className="inline-block w-2 h-2 rounded-full bg-tone-green-solid mr-2" />
            Conectado{status.email ? ` como ${status.email}` : ''}
          </p>
          <Button variant="secondary" onClick={() => void disconnect()} loading={busy}>Desconectar</Button>
        </div>
      ) : (
        <Button onClick={() => void connect()} loading={busy}>Conectar com o Google</Button>
      )}
    </Card>
  )
}
