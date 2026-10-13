import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Copy } from 'lucide-react'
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
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1 flex-1 min-w-[220px]">
          <h2 className="text-base font-bold text-fg">Google Calendar e Google Meet</h2>
          <p className="text-[13px] text-fg-muted">
            Credenciais para o Calendário criar eventos na agenda de cada usuário, com link do Meet. Depois de salvar, cada pessoa conecta a própria conta em <strong className="font-semibold text-fg">Minha conta</strong>.
          </p>
        </div>
        {cfg && <Badge label={SOURCE[cfg.source]} variant={cfg.configured ? 'green' : 'yellow'} className="shrink-0" />}
      </div>

      {!cfg ? (
        <div className="flex justify-center py-10"><Spinner className="text-primary-500" /></div>
      ) : (
        <>
          <ol className="flex flex-col gap-2.5 rounded-[10px] bg-surface-hover p-3.5 text-[13px] leading-relaxed text-fg-muted">
            {[
              <>Acesse o <a className="font-semibold text-primary-soft-fg hover:underline" href="https://console.cloud.google.com/" target="_blank" rel="noreferrer">Google Cloud Console</a> e crie um projeto (ou escolha um existente).</>,
              <>Em <em>APIs e serviços › Biblioteca</em>, ative a <strong className="font-semibold text-fg">Google Calendar API</strong>.</>,
              <>Em <em>Tela de permissão OAuth</em>, configure o app (nome “CRM Grupo MK”). Se o app ficar em modo de teste, adicione os e-mails dos usuários como “usuários de teste”.</>,
              <>Em <em>Credenciais › Criar credenciais › ID do cliente OAuth</em>, escolha <strong className="font-semibold text-fg">Aplicativo da Web</strong> e, em “URIs de redirecionamento autorizados”, cole o endereço do campo <em>URI de redirecionamento</em> abaixo.</>,
              <>Copie o <strong className="font-semibold text-fg">ID do cliente</strong> e a <strong className="font-semibold text-fg">chave secreta</strong> para os campos abaixo e salve.</>,
            ].map((step, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="w-5 h-5 mt-px shrink-0 rounded-full bg-surface border border-border flex items-center justify-center text-[11px] italic font-bold text-fg">{i + 1}</span>
                <span className="min-w-0">{step}</span>
              </li>
            ))}
          </ol>

          <div className="flex flex-col gap-3.5">
            <Input label="ID do cliente (Client ID)" placeholder="123456789-abc.apps.googleusercontent.com" value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" />
            <div>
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
            <div>
              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0"><Input label="URI de redirecionamento (cadastre exatamente este no Google)" value={redirectUri} onChange={(e) => setRedirectUri(e.target.value)} /></div>
                <button type="button" onClick={() => void copy(redirectUri)} disabled={!redirectUri} aria-label="Copiar URI de redirecionamento" className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg border border-border bg-surface text-fg hover:bg-surface-hover disabled:opacity-50 disabled:cursor-not-allowed"><Copy size={15} /></button>
              </div>
              {!cfg.redirectUri && cfg.suggestedRedirectUri && <p className="text-xs text-fg-muted mt-1">Preenchido com o endereço que este servidor detectou. Confira antes de salvar.</p>}
            </div>
            <Input label="Endereço do CRM (para onde o Google devolve o usuário)" placeholder="https://crm.seudominio.com" value={appUrl} onChange={(e) => setAppUrl(e.target.value)} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {cfg.source === 'db' ? (
              <button type="button" onClick={() => setConfirmClear(true)} className="min-h-[40px] px-3.5 rounded-lg text-sm italic font-semibold text-tone-red-fg hover:bg-tone-red-bg transition-colors">Remover configuração</button>
            ) : <span />}
            <Button onClick={() => void save()} loading={saving} disabled={!canSave}>Salvar</Button>
          </div>
        </>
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
