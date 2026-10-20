import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Check, MessageCircle } from 'lucide-react'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Input } from '../../../components/ui/Input'
import * as arenahubApi from '../../../api/arenahub.api'
import type { WhatsAppCloudGlobalConfig } from '../../../api/arenahub.api'
import { cn } from '../../../utils/cn'
import { errMsg } from '../../../utils/apiError'
import { LoadingBlock } from '../components'

/** Aba WhatsApp Cloud: App oficial da MK na Meta, usado pelo método Coexistência das arenas. */
export function WhatsAppCloudTab() {
  const [config, setConfig] = useState<WhatsAppCloudGlobalConfig | null>(null)
  const [appId, setAppId] = useState('')
  const [appSecret, setAppSecret] = useState('')
  const [configId, setConfigId] = useState('')
  const [verifyToken, setVerifyToken] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    arenahubApi.getWhatsAppCloudConfig()
      .then((c) => { setConfig(c); setAppId(c.appId ?? ''); setConfigId(c.embeddedSignupConfigId ?? '') })
      .catch((err) => toast.error(errMsg(err) ?? 'Erro ao carregar a integração'))
  }, [])

  async function save() {
    setSaving(true)
    try {
      const c = await arenahubApi.setWhatsAppCloudConfig({
        appId: appId.trim(),
        ...(appSecret.trim() ? { appSecret: appSecret.trim() } : {}),
        embeddedSignupConfigId: configId.trim(),
        ...(verifyToken.trim() ? { webhookVerifyToken: verifyToken.trim() } : {}),
      })
      setConfig(c)
      setAppSecret('')
      setVerifyToken('')
      toast.success('WhatsApp Cloud salvo')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar')
    } finally {
      setSaving(false)
    }
  }

  if (!config) return <LoadingBlock />

  return (
    <Card>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <div className="flex flex-wrap items-center gap-3">
          <span className={cn('w-10 h-10 rounded-lg flex items-center justify-center shrink-0', config.configured ? 'bg-tone-green-bg text-tone-green-fg' : 'bg-tone-gray-bg text-tone-gray-fg')}>
            <MessageCircle size={20} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-fg">WhatsApp — App oficial (Meta)</p>
            <p className="text-xs text-fg-muted">Necessário só para a Coexistência — cada arena conecta o próprio número por Embedded Signup usando este App.</p>
          </div>
          {config.configured && <Badge label="Configurado" variant="green" className="gap-1" />}
        </div>

        <Input id="wa-app-id" label="App ID" value={appId} onChange={(e) => setAppId(e.target.value)} placeholder="Meta for Developers → seu App → Configurações básicas" />
        <Input
          id="wa-app-secret"
          label="App Secret"
          type="password"
          value={appSecret}
          onChange={(e) => setAppSecret(e.target.value)}
          placeholder={config.configured ? '•••••••• (deixe vazio para não alterar)' : 'Cole o App Secret'}
          autoComplete="new-password"
        />
        <div className="flex flex-col gap-1">
          <Input id="wa-config-id" label="Embedded Signup Configuration ID" value={configId} onChange={(e) => setConfigId(e.target.value)} placeholder="Meta App → WhatsApp → Embedded Signup" />
          <p className="text-xs text-fg-muted">Precisa ter o modo Coexistência habilitado nessa configuração.</p>
        </div>
        <div className="flex flex-col gap-1">
          <Input id="wa-verify-token" label="Webhook Verify Token" value={verifyToken} onChange={(e) => setVerifyToken(e.target.value)} placeholder="Um valor qualquer — o mesmo cadastrado no App Dashboard" />
          <p className="text-xs text-fg-muted">
            Cadastre este mesmo valor como Verify Token na URL de webhook do App: &lt;domínio da API do ArenaHub&gt;/api/public/whatsapp-cloud-webhook.
          </p>
        </div>
        <div>
          <Button type="submit" loading={saving}><Check size={15} /> Salvar</Button>
        </div>
      </form>
    </Card>
  )
}
