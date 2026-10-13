import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'
import { Card } from './ui/Card'
import { Spinner } from './ui/Spinner'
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
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1 flex-1 min-w-[220px]">
          <h2 className="text-base font-bold text-fg">Google Calendar</h2>
          <p className="text-[13px] text-fg-muted">
            Conecte sua conta Google para que cada reunião agendada no CRM vire um evento na sua agenda, com o link do Google Meet criado automaticamente.
          </p>
        </div>
        {status && (
          !status.configured ? <Badge label="Não configurado" variant="yellow" className="shrink-0" />
            : status.connected ? <Badge label="Conectado" variant="green" className="shrink-0" />
              : <Badge label="Não conectado" variant="gray" className="shrink-0" />
        )}
      </div>
      {!status ? (
        <div className="flex justify-center py-4"><Spinner className="text-primary-500" /></div>
      ) : !status.configured ? (
        <p className="text-[13px] text-tone-amber-fg bg-tone-amber-bg rounded-lg px-3.5 py-2.5">
          A integração ainda não foi configurada no servidor. Peça ao administrador para configurar as credenciais do Google em Configurações › Google Calendar.
        </p>
      ) : status.connected ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="inline-flex items-center gap-2 text-sm text-fg min-w-0">
            <span className="w-2 h-2 rounded-full bg-tone-green-solid shrink-0" />
            <span className="truncate">Conectado{status.email ? ` como ${status.email}` : ''}</span>
          </p>
          <Button variant="secondary" onClick={() => void disconnect()} loading={busy}>Desconectar</Button>
        </div>
      ) : (
        <div className="flex justify-end">
          <Button onClick={() => void connect()} loading={busy}>Conectar com o Google</Button>
        </div>
      )}
    </Card>
  )
}
