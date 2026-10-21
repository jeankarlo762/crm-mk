import { useCallback, useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { BellOff, Check, RefreshCw } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import * as arenahubApi from '../../api/arenahub.api'
import type { SystemAlert } from '../../api/arenahub.api'
import { errMsg } from '../../utils/apiError'
import { ArenaHubPage, LoadingBlock } from './components'
import { fmtDateTime } from './utils'

const CHANNEL_LABEL: Record<SystemAlert['channel'], string> = { WHATSAPP: 'WhatsApp', EMAIL: 'E-mail' }
const CHANNEL_VARIANT: Record<SystemAlert['channel'], 'green' | 'sky'> = { WHATSAPP: 'green', EMAIL: 'sky' }

function AlertCard({ alert, arenaName, onResolved }: { alert: SystemAlert; arenaName: string; onResolved: (id: string) => void }) {
  const [resolving, setResolving] = useState(false)

  async function resolve() {
    setResolving(true)
    try {
      await arenahubApi.resolveAlert(alert.id)
      toast.success('Alerta marcado como resolvido')
      onResolved(alert.id)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível resolver o alerta')
      setResolving(false)
    }
  }

  return (
    <Card className="flex flex-col gap-2.5" padding={false}>
      <div className="p-4 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge label={CHANNEL_LABEL[alert.channel] ?? alert.channel} variant={CHANNEL_VARIANT[alert.channel] ?? 'gray'} />
            <span className="text-sm font-semibold text-fg">{arenaName}</span>
            <span className="text-xs text-fg-muted">{alert.context}</span>
          </div>
          <span className="text-xs text-fg-muted whitespace-nowrap">{fmtDateTime(alert.createdAt)}</span>
        </div>
        {alert.recipient && (
          <p className="text-sm text-fg"><span className="text-fg-muted">Destinatário:</span> {alert.recipient}</p>
        )}
        {alert.message && <p className="text-sm text-fg-muted whitespace-pre-line line-clamp-3">{alert.message}</p>}
        {alert.error && <p className="text-sm rounded-lg px-3 py-2 bg-tone-red-bg text-tone-red-fg break-words">{alert.error}</p>}
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={resolve} loading={resolving}><Check size={14} /> Marcar como resolvido</Button>
        </div>
      </div>
    </Card>
  )
}

function AlertasContent() {
  const [alerts, setAlerts] = useState<SystemAlert[]>([])
  const [arenaNames, setArenaNames] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      setAlerts(await arenahubApi.listAlerts())
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar os alertas')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    arenahubApi.listTenants()
      .then((ts) => setArenaNames(Object.fromEntries(ts.map((t) => [t.id, t.name]))))
      .catch(() => {})
  }, [])

  const byChannel = useMemo(() => ({
    WHATSAPP: alerts.filter((a) => a.channel === 'WHATSAPP').length,
    EMAIL: alerts.filter((a) => a.channel === 'EMAIL').length,
  }), [alerts])

  if (loading) return <LoadingBlock />

  return (
    <div className="flex flex-col gap-4 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-fg-muted">
          {alerts.length === 0 ? 'Nenhum alerta pendente.' : `${alerts.length} alerta(s) pendente(s) · ${byChannel.WHATSAPP} WhatsApp · ${byChannel.EMAIL} e-mail`}
        </p>
        <Button variant="secondary" size="sm" onClick={() => { setRefreshing(true); void load() }} loading={refreshing}>
          <RefreshCw size={14} /> Atualizar
        </Button>
      </div>

      {alerts.length === 0 ? (
        <Card>
          <div className="flex flex-col items-center py-10 text-center text-fg-muted">
            <BellOff size={36} className="opacity-40 mb-3" />
            <p className="text-sm">Tudo certo — nenhuma falha de envio pendente.</p>
          </div>
        </Card>
      ) : (
        alerts.map((a) => (
          <AlertCard
            key={a.id}
            alert={a}
            arenaName={a.tenantId ? arenaNames[a.tenantId] ?? 'Arena' : 'Plataforma'}
            onResolved={(id) => setAlerts((prev) => prev.filter((x) => x.id !== id))}
          />
        ))
      )}
    </div>
  )
}

export default function ArenaHubAlertasPage() {
  return (
    <ArenaHubPage title="Alertas" subtitle="Falhas de envio de WhatsApp e e-mail em todas as arenas">
      <AlertasContent />
    </ArenaHubPage>
  )
}
