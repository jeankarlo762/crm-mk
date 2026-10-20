import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Check, Copy, Info, Link2, Mail, Send, Unplug } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Card, CardTitle } from '../../../components/ui/Card'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { Input } from '../../../components/ui/Input'
import { Textarea } from '../../../components/ui/Textarea'
import * as arenahubApi from '../../../api/arenahub.api'
import type { EmailConfig, UpdateEmailConfigInput } from '../../../api/arenahub.api'
import { cn } from '../../../utils/cn'
import { errMsg } from '../../../utils/apiError'
import { Callout, LoadingBlock, SectionLabel } from '../components'

const VARS_HINT = '{nome} · {arena} · {quadra} · {data} · {horario} · {total}'

/** Aba E-mail: Gmail via OAuth2 usado pelo ArenaHub para as notificações de agendamento. */
export function EmailTab() {
  const [cfg, setCfg] = useState<EmailConfig | null>(null)
  const [senderEmail, setSenderEmail] = useState('')
  const [senderName, setSenderName] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [clientSubject, setClientSubject] = useState('')
  const [clientBodyHtml, setClientBodyHtml] = useState('')
  const [ownerSubject, setOwnerSubject] = useState('')
  const [ownerBodyHtml, setOwnerBodyHtml] = useState('')

  const [saving, setSaving] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const [testTo, setTestTo] = useState('')
  const [testing, setTesting] = useState(false)

  function apply(c: EmailConfig) {
    setCfg(c)
    setSenderEmail(c.senderEmail)
    setSenderName(c.senderName)
    setClientId(c.clientId)
    setClientSubject(c.templates.clientSubject)
    setClientBodyHtml(c.templates.clientBodyHtml)
    setOwnerSubject(c.templates.ownerSubject)
    setOwnerBodyHtml(c.templates.ownerBodyHtml)
  }

  const load = useCallback(async () => {
    try {
      apply(await arenahubApi.getEmailConfig())
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar a configuração de e-mail')
    }
  }, [])

  useEffect(() => { void load() }, [load])

  function formValues(): UpdateEmailConfigInput {
    return {
      senderEmail, senderName, clientId,
      ...(clientSecret.trim() ? { clientSecret } : {}),
      clientSubject, clientBodyHtml, ownerSubject, ownerBodyHtml,
    }
  }

  async function save() {
    setSaving(true)
    try {
      apply(await arenahubApi.updateEmailConfig(formValues()))
      setClientSecret('')
      toast.success('Configuração salva')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar')
    } finally {
      setSaving(false)
    }
  }

  async function connect() {
    if (!senderEmail.trim() || !clientId.trim() || (!clientSecret.trim() && !cfg?.hasClientSecret)) {
      toast.error('Preencha e-mail remetente, Client ID e Client Secret antes de conectar')
      return
    }
    setConnecting(true)
    try {
      // Garante que o backend tem a configuração mais recente antes do fluxo OAuth.
      await arenahubApi.updateEmailConfig(formValues())
      const { url } = await arenahubApi.getGoogleAuthUrl()
      window.location.href = url
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível iniciar a conexão')
      setConnecting(false)
    }
  }

  async function disconnect() {
    setDisconnecting(true)
    try {
      await arenahubApi.disconnectEmail()
      toast.success('Google desconectado')
      setConfirmDisconnect(false)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível desconectar')
    } finally {
      setDisconnecting(false)
    }
  }

  async function sendTest() {
    if (!testTo.trim()) { toast.error('Informe um e-mail para o teste'); return }
    setTesting(true)
    try {
      await arenahubApi.sendTestEmail(testTo.trim())
      toast.success('E-mail de teste enviado')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Falha ao enviar o teste')
    } finally {
      setTesting(false)
    }
  }

  function copyRedirect() {
    if (cfg?.redirectUri) navigator.clipboard.writeText(cfg.redirectUri).then(() => toast.success('URI copiada'), () => toast.error('Não foi possível copiar'))
  }

  if (!cfg) return <LoadingBlock />

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-wrap items-center gap-4">
          <span className={cn('w-10 h-10 rounded-lg flex items-center justify-center shrink-0', cfg.connected ? 'bg-tone-green-bg text-tone-green-fg' : 'bg-tone-gray-bg text-tone-gray-fg')}>
            <Mail size={20} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-fg">{cfg.connected ? 'Google conectado — envio ativo' : 'Não conectado'}</p>
            <p className="text-xs text-fg-muted">
              {cfg.connected
                ? `Remetente: ${cfg.senderEmail}${cfg.connectedAt ? ` · desde ${new Date(cfg.connectedAt).toLocaleDateString('pt-BR')}` : ''}`
                : 'Configure as credenciais e conecte a conta Google para enviar as notificações.'}
            </p>
          </div>
          {cfg.connected ? (
            <Button variant="ghost" onClick={() => setConfirmDisconnect(true)}><Unplug size={15} className="text-tone-red-fg" /> Desconectar</Button>
          ) : (
            <Button onClick={connect} loading={connecting}><Link2 size={15} /> Conectar Google</Button>
          )}
        </div>
      </Card>

      <Callout tone="sky" icon={<Info size={18} />}>
        <p className="font-semibold mb-1">Como configurar</p>
        <ol className="list-decimal ml-4 space-y-0.5">
          <li>No Google Cloud, crie credenciais OAuth 2.0 (tipo “Aplicativo da Web”).</li>
          <li>Adicione a URI de redirecionamento abaixo nas credenciais.</li>
          <li>Cole o Client ID, o Client Secret e o e-mail remetente e salve.</li>
          <li>Clique em “Conectar Google” e autorize o acesso.</li>
        </ol>
      </Callout>

      <Card>
        <CardTitle>Credenciais OAuth</CardTitle>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-[13px] font-semibold text-fg-muted">URI de redirecionamento (registre no Google)</span>
            <div className="flex gap-2">
              <div className="flex-1 min-w-0">
                <Input aria-label="URI de redirecionamento" readOnly value={cfg.redirectUri || 'Salve a configuração para gerar'} className="text-fg-muted bg-background" />
              </div>
              <Button variant="secondary" onClick={copyRedirect} disabled={!cfg.redirectUri} aria-label="Copiar URI"><Copy size={15} /></Button>
            </div>
            <p className="text-xs text-fg-muted">Gerada a partir do domínio do backend ao salvar/conectar.</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input id="email-sender" label="E-mail remetente (Gmail)" value={senderEmail} onChange={(e) => setSenderEmail(e.target.value)} placeholder="arena@gmail.com" />
            <Input id="email-sender-name" label="Nome do remetente" value={senderName} onChange={(e) => setSenderName(e.target.value)} placeholder="ArenaHub" />
          </div>
          <Input id="email-client-id" label="Client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="xxxx.apps.googleusercontent.com" />
          <Input
            id="email-client-secret"
            label="Client Secret"
            type="password"
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
            placeholder={cfg.hasClientSecret ? '•••••••• (deixe vazio para não alterar)' : 'Cole o Client Secret'}
            autoComplete="new-password"
          />
          <div>
            <Button onClick={save} loading={saving}><Check size={15} /> Salvar credenciais</Button>
          </div>
        </div>
      </Card>

      {cfg.connected && (
        <Card>
          <CardTitle>Enviar e-mail de teste</CardTitle>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void sendTest() }}>
            <div className="flex-1 min-w-0">
              <Input aria-label="E-mail para o teste" type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="seu@email.com" />
            </div>
            <Button type="submit" loading={testing}><Send size={15} /> Enviar</Button>
          </form>
        </Card>
      )}

      <Card>
        <CardTitle aside={<>Variáveis: <span className="font-mono">{VARS_HINT}</span></>}>Templates</CardTitle>
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-3">
            <SectionLabel className="mb-0">Para o cliente</SectionLabel>
            <Input aria-label="Assunto para o cliente" value={clientSubject} onChange={(e) => setClientSubject(e.target.value)} placeholder="Assunto" />
            <Textarea aria-label="Corpo para o cliente" value={clientBodyHtml} onChange={(e) => setClientBodyHtml(e.target.value)} rows={6} placeholder="Corpo (HTML)" className="font-mono text-xs resize-y" />
          </div>
          <div className="flex flex-col gap-3">
            <SectionLabel className="mb-0">Para o dono da arena</SectionLabel>
            <Input aria-label="Assunto para o dono da arena" value={ownerSubject} onChange={(e) => setOwnerSubject(e.target.value)} placeholder="Assunto" />
            <Textarea aria-label="Corpo para o dono da arena" value={ownerBodyHtml} onChange={(e) => setOwnerBodyHtml(e.target.value)} rows={6} placeholder="Corpo (HTML)" className="font-mono text-xs resize-y" />
          </div>
          <div>
            <Button onClick={save} loading={saving}><Check size={15} /> Salvar templates</Button>
          </div>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmDisconnect}
        onClose={() => setConfirmDisconnect(false)}
        onConfirm={disconnect}
        title="Desconectar Google"
        message="Desconectar a conta Google? Os e-mails do ArenaHub deixam de ser enviados até conectar de novo."
        confirmLabel="Desconectar"
        loading={disconnecting}
      />
    </div>
  )
}
