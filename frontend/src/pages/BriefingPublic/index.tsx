import { useEffect, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle, Link2Off, WifiOff } from 'lucide-react'
import { Toaster } from 'react-hot-toast'
import { getPublicBriefing, type PublicBriefing } from '../../api/onboarding.api'
import { Wizard } from './Wizard'
import { Button } from './ui'

type Phase = 'loading' | 'notFound' | 'error' | 'form' | 'submitted' | 'done'

/** Marca do Grupo MK (mesmo desenho do menu do CRM). */
function MkLogo() {
  return (
    <span className="w-10 h-10 rounded-[10px] bg-white border border-gray-200 shadow-sm flex items-center justify-center shrink-0">
      <svg viewBox="0 0 1300 560" width="28" height="13" role="img" aria-label="Grupo MK">
        <g fill="#B80000">
          <path d="M110 30 L250 30 L345 325 L580 30 L720 30 L615 530 L478 530 L530 280 L330 510 L265 510 L185 290 L135 530 L0 530 Z" />
          <path d="M760 30 L895 30 L850 245 L1095 30 L1300 30 L1010 285 L1215 530 L1050 530 L915 350 L855 400 L825 530 L690 530 Z" />
        </g>
      </svg>
    </span>
  )
}

// Página pública: tema claro fixo (independe do tema do CRM), com a identidade MK.
function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 font-sans">
      <Toaster position="top-center" />
      {children}
    </div>
  )
}

function Message({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <Shell>
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-6 text-center">
        <MkLogo />
        <div className="mt-4 text-gray-300">{icon}</div>
        <h1 className="text-2xl font-extrabold text-gray-900">{title}</h1>
        <p className="text-sm text-gray-600 max-w-sm leading-relaxed">{text}</p>
        {action}
      </div>
    </Shell>
  )
}

export default function BriefingPublicPage() {
  const { token } = useParams<{ token: string }>()
  const [phase, setPhase] = useState<Phase>('loading')
  const [data, setData] = useState<PublicBriefing | null>(null)
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    if (!token) { setPhase('notFound'); return }
    setPhase('loading')
    getPublicBriefing(token)
      .then((res) => {
        setData(res)
        setPhase(res.status === 'SUBMITTED' ? 'submitted' : 'form')
      })
      .catch((err) => setPhase(err?.response?.status === 404 ? 'notFound' : 'error'))
  }, [token, retryKey])

  if (phase === 'loading') {
    return (
      <Shell>
        <div className="min-h-screen flex items-center justify-center">
          <div className="h-8 w-8 rounded-full border-4 border-primary-100 border-t-primary-500 animate-spin" role="status" aria-label="Carregando" />
        </div>
      </Shell>
    )
  }
  if (phase === 'notFound') {
    return <Message icon={<Link2Off size={48} />} title="Link não encontrado" text="Este link de briefing não existe ou foi desativado. Entre em contato com a equipe MK." />
  }
  if (phase === 'error' || !data) {
    return (
      <Message
        icon={<WifiOff size={48} />}
        title="Erro de conexão"
        text="Não foi possível carregar o briefing. Tente novamente em instantes."
        action={<Button onClick={() => setRetryKey((k) => k + 1)} className="mt-2">Tentar novamente</Button>}
      />
    )
  }
  if (phase === 'submitted') {
    return <Message icon={<CheckCircle size={56} className="text-green-600" />} title="Briefing já enviado, obrigado" text={`Recebemos as informações de ${data.customerName}. Nossa equipe dará continuidade.`} />
  }
  if (phase === 'done') {
    return <Message icon={<CheckCircle size={56} className="text-green-600" />} title="Recebemos suas informações!" text="Obrigado por responder. Nossa equipe dará continuidade ao seu atendimento." />
  }

  return (
    <Shell>
      <header className="bg-white border-b border-gray-200 border-t-4 border-t-primary-500">
        <div className="max-w-xl mx-auto px-4 py-5 flex items-center gap-3.5">
          <MkLogo />
          <div className="min-w-0 flex flex-col gap-0.5">
            <span className="text-xs italic font-semibold text-gray-500 truncate">{data.name}</span>
            <h1 className="text-xl sm:text-2xl leading-tight font-extrabold text-gray-900 break-words">{data.customerName}</h1>
          </div>
        </div>
      </header>

      {token && (
        <Wizard
          key={`${token}-${retryKey}`}
          token={token}
          data={data}
          onDone={() => { setPhase('done'); window.scrollTo({ top: 0 }) }}
          onAlreadySubmitted={() => setPhase('submitted')}
        />
      )}

      <footer className="border-t border-gray-200 py-5 text-center">
        <p className="text-xs italic font-semibold text-gray-400">Grupo MK</p>
      </footer>
    </Shell>
  )
}
