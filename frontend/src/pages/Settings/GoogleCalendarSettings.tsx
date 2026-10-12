import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { CalendarCheck, Copy } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import * as calendarApi from '../../api/calendar.api'
import type { GoogleConfigView } from '../../api/calendar.api'
import { errMsg } from '../../utils/apiError'

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Copiado')
  } catch {
    toast.error('Não foi possível copiar. Selecione o texto e copie.')
  }
}

/** Credenciais OAuth do Google Calendar (só ADMIN). Cada usuário conecta a própria conta em Minha conta. */
export function GoogleCalendarSettings() {
  const [cfg, setCfg] = useState<GoogleConfigView | null>(null)
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [redirectUri, setRedirectUri] = useState('')
  const [appUrl, setAppUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearing, setClearing] = useState(false)

  const apply = useCallback((c: GoogleConfigView) => {
    setCfg(c)
    setClientId(c.clientId)
    setClientSecret('')
    // Sem valor salvo, já vem preenchido com o que o servidor detectou (basta conferir e salvar).
    setRedirectUri(c.redirectUri || c.suggestedRedirectUri)
    setAppUrl(c.appUrl || c.suggestedAppUrl)
  }, [])

  useEffect(() => {
    calendarApi.getGoogleConfig().then(apply).catch((err) => toast.error(errMsg(err) ?? 'Não foi possível carregar a integração com o Google'))
  }, [apply])

  async function save() {
    setSaving(true)
    try {
      apply(await calendarApi.saveGoogleConfig({ clientId, clientSecret, redirectUri, appUrl }))
      toast.success('Integração com o Google salva')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar')
    } finally {
      setSaving(false)
    }
  }

  async function clear() {
    setClearing(true)
    try {
      apply(await calendarApi.clearGoogleConfig())
      toast.success('Configuração removida')
      setConfirmClear(false)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível remover')
    } finally {
      setClearing(false)
    }
  }

  const SOURCE = { db: 'Configurado nesta tela', env: 'Configurado por variáveis do servidor', none: 'Não configurado' } as const
  const missingSecret = !cfg?.hasSecret && !clientSecret.trim()
  const canSave = !!clientId.trim() && !missingSecret && !!redirectUri.trim()

  return (
    <Card padding={false} className="max-w-4xl mt-6">
      <div className="px-4 py-4 border-b border-border flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-fg flex items-center gap-2"><CalendarCheck size={18} /> Google Calendar e Google Meet</h2>
          <p className="text-sm text-fg-muted mt-1">
            Credenciais para o Calendário criar eventos na agenda de cada usuário, com link do Meet. Depois de salvar, cada pessoa conecta a própria conta em <strong>Minha conta</strong>.
          </p>
        </div>
        {cfg && <Badge label={SOURCE[cfg.source]} variant={cfg.configured ? 'green' : 'yellow'} />}
      </div>

      {!cfg ? (
        <div className="flex justify-center py-10"><Spinner className="text-orange-500" /></div>
      ) : (
        <div className="px-4 py-4 flex flex-col gap-5">
          <details className="rounded-lg border border-border bg-surface-hover/50 px-4 py-3 text-sm text-fg">
            <summary className="cursor-pointer font-medium">Como obter as credenciais no Google (passo a passo)</summary>
            <ol className="list-decimal pl-5 mt-3 space-y-1.5 text-fg-muted">
              <li>Acesse o <a className="text-orange-600 hover:underline" href="https://console.cloud.google.com/" target="_blank" rel="noreferrer">Google Cloud Console</a> e crie um projeto (ou escolha um existente).</li>
              <li>Em <em>APIs e serviços › Biblioteca</em>, ative a <strong>Google Calendar API</strong>.</li>
              <li>Em <em>Tela de permissão OAuth</em>, configure o app (nome “CRM Grupo MK”). Se o app ficar em modo de teste, adicione os e-mails dos usuários como “usuários de teste”.</li>
              <li>Em <em>Credenciais › Criar credenciais › ID do cliente OAuth</em>, escolha <strong>Aplicativo da Web</strong> e, em “URIs de redirecionamento autorizados”, cole o endereço do campo <em>URI de redirecionamento</em> abaixo.</li>
              <li>Copie o <strong>ID do cliente</strong> e a <strong>chave secreta</strong> para os campos abaixo e salve.</li>
            </ol>
          </details>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2"><Input label="ID do cliente (Client ID)" placeholder="123456789-abc.apps.googleusercontent.com" value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" /></div>
            <div className="sm:col-span-2">
              <Input
                label="Chave secreta do cliente (Client Secret)"
                type="password"
                placeholder={cfg.hasSecret ? '•••••••• já salva — deixe em branco para manter' : 'GOCSPX-...'}
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                autoComplete="new-password"
              />
              <p className="text-xs text-fg-muted mt-1">A chave é guardada criptografada e nunca volta para esta tela.</p>
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-end gap-2">
                <div className="flex-1"><Input label="URI de redirecionamento (cadastre exatamente este no Google)" value={redirectUri} onChange={(e) => setRedirectUri(e.target.value)} /></div>
                <Button variant="secondary" onClick={() => void copy(redirectUri)} disabled={!redirectUri} aria-label="Copiar URI de redirecionamento"><Copy size={15} /></Button>
              </div>
              {!cfg.redirectUri && cfg.suggestedRedirectUri && <p className="text-xs text-fg-muted mt-1">Preenchido com o endereço que este servidor detectou. Confira antes de salvar.</p>}
            </div>
            <div className="sm:col-span-2">
              <Input label="Endereço do CRM (para onde o Google devolve o usuário)" placeholder="https://crm.seudominio.com" value={appUrl} onChange={(e) => setAppUrl(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {cfg.source === 'db' ? (
              <Button variant="secondary" onClick={() => setConfirmClear(true)}>Remover configuração</Button>
            ) : <span />}
            <Button onClick={() => void save()} loading={saving} disabled={!canSave}>Salvar</Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmClear}
        title="Remover configuração do Google"
        message="Remove as credenciais salvas nesta tela. As reuniões novas deixam de criar eventos e links do Meet (se não houver variáveis do servidor). As conexões já feitas pelos usuários ficam guardadas."
        confirmLabel="Remover"
        loading={clearing}
        onClose={() => setConfirmClear(false)}
        onConfirm={() => void clear()}
      />
    </Card>
  )
}
