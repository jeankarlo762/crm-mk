import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Mail, MessageCircle } from 'lucide-react'
import { Tabs } from '../../../components/ui/Tabs'
import { ArenaHubPage } from '../components'
import { EmailTab } from './EmailTab'
import { WhatsAppCloudTab } from './WhatsAppCloudTab'

type TabKey = 'email' | 'whatsapp'

function IntegracoesContent() {
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<TabKey>(() => (params.get('aba') === 'whatsapp' && !params.has('email_connected') && !params.has('email_error') ? 'whatsapp' : 'email'))

  // Retorno do OAuth do Gmail: o backend redireciona para
  // /arenahub/integracoes?email_connected=1 ou ?email_error=<mensagem>.
  useEffect(() => {
    const connected = params.get('email_connected')
    const error = params.get('email_error')
    if (!connected && !error) return
    if (connected) toast.success('Conta Google conectada com sucesso!', { id: 'arenahub-email-oauth' })
    else toast.error(`Falha ao conectar o Google: ${error}`, { id: 'arenahub-email-oauth' })
    setTab('email')
    const next = new URLSearchParams(params)
    next.delete('email_connected')
    next.delete('email_error')
    setParams(next, { replace: true })
  }, [params, setParams])

  return (
    <div className="flex flex-col gap-6">
      <Tabs
        ariaLabel="Integrações do ArenaHub"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'email', label: <span className="inline-flex items-center gap-1.5"><Mail size={15} /> E-mail</span> },
          { value: 'whatsapp', label: <span className="inline-flex items-center gap-1.5"><MessageCircle size={15} /> WhatsApp Cloud</span> },
        ]}
      />
      <div className="max-w-2xl">
        {tab === 'email' && <EmailTab />}
        {tab === 'whatsapp' && <WhatsAppCloudTab />}
      </div>
    </div>
  )
}

export default function ArenaHubIntegracoesPage() {
  return (
    <ArenaHubPage title="Integrações" subtitle="Serviços usados por todas as arenas do ArenaHub (e-mail e WhatsApp)">
      <IntegracoesContent />
    </ArenaHubPage>
  )
}
