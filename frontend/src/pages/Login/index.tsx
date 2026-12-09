import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import toast from 'react-hot-toast'
import { Mail, Lock, Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { Spinner } from '../../components/ui/Spinner'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import { errMsg } from '../../utils/apiError'

const schema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(1, 'Senha obrigatória'),
})

type FormData = z.infer<typeof schema>

export default function LoginPage() {
  const { login, loading, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const [showPassword, setShowPassword] = useState(false)

  const { register, handleSubmit, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
  })

  useEffect(() => {
    if (isAuthenticated) navigate('/', { replace: true })
  }, [isAuthenticated, navigate])

  async function onSubmit(data: FormData) {
    try {
      await login(data.email.trim(), data.password)
      navigate('/', { replace: true })
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status
      toast.error(status === 401 || status === 400 ? 'Email ou senha incorretos' : errMsg(err) ?? 'Não foi possível entrar. Tente novamente.')
    }
  }

  const field = (hasError: boolean) =>
    `w-full min-h-[48px] pl-10 pr-4 rounded-lg border text-base sm:text-[15px] bg-surface text-fg placeholder:text-fg-muted transition-all outline-none ${
      hasError
        ? 'border-red-500/70 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
        : 'border-border focus:border-primary-500 focus:ring-2 focus:ring-orange-400/30'
    }`

  return (
    <div className="min-h-screen flex flex-wrap gap-4 sm:gap-6 p-3 sm:p-6 bg-background text-fg">
      {/* Painel da marca (identidade Pulso: bloco arredondado na superfície dos cartões, com a linha de pulso em vermelho MK) */}
      <section className="flex-[1_1_420px] min-h-[300px] min-w-0 flex flex-col justify-between gap-10 rounded-[28px] bg-surface border border-border p-7 sm:p-12">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="inline-flex items-center justify-center w-[66px] h-11 rounded-full bg-primary-500 text-white text-[19px] font-extrabold tracking-tight">MK</span>
          <span className="text-[22px] font-bold tracking-tight">CRM</span>
        </div>
        <div className="flex flex-col gap-5">
          <h1 className="max-w-[620px] text-[34px] sm:text-[56px] leading-[1.07] font-semibold tracking-[-0.03em] [text-wrap:balance]">Comercial, suporte e financeiro em um só lugar.</h1>
          <p className="text-[17px] leading-relaxed text-fg">Gestão interna das áreas do Grupo MK.</p>
          <svg aria-hidden="true" viewBox="0 0 800 96" preserveAspectRatio="none" className="block w-full h-24 text-primary-500">
            <path d="M0 56H300l26-40 40 72 34-58 22 26H800" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
        <div className="flex flex-wrap gap-2">
          {['MK Arena', 'MK Core', 'MK Growth'].map((area) => (
            <span key={area} className="inline-flex items-center h-8 px-3.5 rounded-full border border-border text-[13px] font-medium">{area}</span>
          ))}
        </div>
      </section>

      {/* Formulário */}
      <section className="flex-[1_1_420px] min-w-0 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[400px] flex flex-col gap-6">
          <div className="flex justify-end"><ThemeToggle /></div>
          <div className="flex flex-col gap-1.5">
            <h2 className="text-[32px] leading-10 font-semibold">Entrar</h2>
            <p className="text-[15px] text-fg">Entre com a sua conta da equipe</p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className="text-[13px] font-semibold">E-mail</label>
              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted" />
                <input
                  id="email"
                  type="email"
                  placeholder="voce@grupomk.com.br"
                  autoComplete="username"
                  className={field(!!errors.email)}
                  {...register('email')}
                />
              </div>
              {errors.email && <p className="text-xs text-tone-red-solid">{errors.email.message}</p>}
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="password" className="text-[13px] font-semibold">Senha</label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-muted" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className={`${field(!!errors.password)} pr-12`}
                  {...register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 rounded-md flex items-center justify-center text-fg-muted hover:text-fg transition-colors"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {errors.password && <p className="text-xs text-tone-red-solid">{errors.password.message}</p>}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-1 w-full min-h-[48px] flex items-center justify-center gap-2 bg-primary-500 hover:bg-primary-600 active:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-full transition-colors text-[15px]"
            >
              {loading ? <Spinner size="sm" /> : 'Entrar'}
            </button>
          </form>

          <div className="flex flex-col items-center gap-2 text-[13px] text-fg">
            <p className="text-center">Esqueceu a senha? Peça a um administrador para redefinir.</p>
            <p className="flex items-center gap-2"><Lock size={14} aria-hidden="true" /> Acesso restrito à equipe</p>
          </div>
        </div>
      </section>
    </div>
  )
}
