import { useEffect, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle, ClipboardList, Link2Off, WifiOff } from 'lucide-react'
import toast, { Toaster } from 'react-hot-toast'
import { getPublicBriefing, submitPublicBriefing, type PublicBriefing } from '../../api/onboarding.api'
import { DynamicForm } from './DynamicForm'
import { Button } from './ui'
import type { BriefingAnswers } from './types'

type Phase = 'loading' | 'notFound' | 'error' | 'form' | 'submitted' | 'done'

function errMsg(err: unknown): string | undefined {
  return err && typeof err === 'object' && 'response' in err
    ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
    : undefined
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <Toaster position="top-center" />
      {children}
    </div>
  )
}

function Message({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <Shell>
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-gray-300">{icon}</div>
        <h1 className="text-xl font-semibold text-gray-800">{title}</h1>
        <p className="text-sm text-gray-500 max-w-sm">{text}</p>
        {action}
      </div>
    </Shell>
  )
}

export default function BriefingPublicPage() {
  const { token } = useParams<{ token: string }>()
  const [phase, setPhase] = useState<Phase>('loading')
  const [data, setData] = useState<PublicBriefing | null>(null)
  const [submitting, setSubmitting] = useState(false)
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

  async function handleSubmit(answers: BriefingAnswers) {
    if (!token) return
    setSubmitting(true)
    try {
      await submitPublicBriefing(token, answers as Record<string, unknown>)
      setPhase('done')
      window.scrollTo({ top: 0 })
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status === 409) { setPhase('submitted'); return }
      toast.error(errMsg(err) ?? 'Erro ao enviar as respostas. Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  if (phase === 'loading') {
    return (
      <Shell>
        <div className="min-h-screen flex items-center justify-center">
          <div className="h-8 w-8 rounded-full border-4 border-orange-200 border-t-orange-500 animate-spin" />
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
    return <Message icon={<CheckCircle size={56} className="text-green-500" />} title="Briefing já enviado, obrigado" text={`Recebemos as informações de ${data.customerName}. Nossa equipe dará continuidade.`} />
  }
  if (phase === 'done') {
    return <Message icon={<CheckCircle size={56} className="text-green-500" />} title="Recebemos suas informações!" text="Obrigado por responder. Nossa equipe dará continuidade ao seu atendimento." />
  }

  return (
    <Shell>
      <header className="bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-6 text-center text-white shadow-md">
        <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center mx-auto mb-2">
          <ClipboardList size={24} />
        </div>
        <h1 className="text-xl font-bold">{data.customerName}</h1>
        <p className="text-sm text-white/80">{data.name}</p>
      </header>

      <main className="max-w-xl mx-auto px-4 py-6">
        <DynamicForm template={{ name: data.name, fields: data.fields }} submitting={submitting} onSubmit={handleSubmit} />
      </main>

      <footer className="border-t border-gray-200 py-5 text-center">
        <p className="text-xs text-gray-400">Grupo MK</p>
      </footer>
    </Shell>
  )
}
