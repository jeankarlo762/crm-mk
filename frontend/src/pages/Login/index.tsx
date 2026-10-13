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
    `w-full min-h-[48px] pl-10 pr-4 rounded-lg border text-base sm:text-sm bg-surface text-fg placeholder:text-fg-muted/70 transition-all outline-none ${
      hasError
        ? 'border-red-500/70 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
        : 'border-border focus:border-primary-500 focus:ring-2 focus:ring-orange-400/30'
    }`

  return (
    <div className="min-h-screen flex flex-wrap bg-background text-fg">
      {/* Painel da marca */}
      <section className="relative overflow-hidden flex-[1_1_420px] min-h-[300px] flex flex-col justify-between gap-10 bg-gray-900 text-white p-7 sm:p-12 lg:p-16">
        <img src="/logo.svg" alt="" aria-hidden="true" className="pointer-events-none select-none absolute -right-24 -bottom-10 w-[640px] max-w-none opacity-[0.06] brightness-0 invert" draggable={false} />
        <div className="relative flex items-center gap-3.5">
          <div className="w-[52px] h-[52px] bg-white rounded-xl flex items-center justify-center p-2">
            <img src="/logo.png" alt="Grupo MK" className="w-full h-full object-contain" draggable={false} />
          </div>
          <span className="italic font-extrabold text-lg">CRM Grupo MK</span>
        </div>
        <div className="relative flex flex-col gap-5 max-w-lg">
          <h1 className="text-[34px] sm:text-5xl leading-[1.05] font-extrabold">Comercial, suporte e financeiro em um só lugar.</h1>
          <p className="text-[15px] leading-relaxed text-gray-300">Gestão interna das áreas do Grupo MK.</p>
          <div className="flex flex-wrap gap-2">
            {['MK Arena', 'MK Core', 'MK Growth'].map((area) => (
              <span key={area} className="px-3 py-1.5 rounded-full border border-white/20 italic font-semibold text-[12.5px]">{area}</span>
            ))}
          </div>
        </div>
        <span className="relative text-xs text-gray-400">Acesso restrito à equipe</span>
      </section>

      {/* Formulário */}
      <section className="flex-[1_1_420px] flex items-center justify-center p-6 sm:p-12 lg:p-16">
        <div className="w-full max-w-[400px] flex flex-col gap-6">
          <div className="flex justify-end"><ThemeToggle /></div>
          <div className="flex flex-col gap-1.5">
            <h2 className="text-[28px] font-extrabold tracking-tight">Entrar</h2>
            <p className="text-sm text-fg-muted">Entre com a sua conta da equipe</p>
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
              className="mt-1 w-full min-h-[48px] flex items-center justify-center gap-2 bg-primary-500 hover:bg-primary-600 active:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed text-white italic font-bold rounded-lg transition-colors text-[15px]"
            >
              {loading ? <Spinner size="sm" /> : 'Entrar'}
            </button>
          </form>

          <p className="text-center text-[12.5px] text-fg-muted">
            Esqueceu a senha? Peça a um administrador para redefinir.
          </p>
        </div>
      </section>
    </div>
  )
}
