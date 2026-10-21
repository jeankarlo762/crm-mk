import { ReactNode, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { LogOut, Menu, X, ChevronDown } from 'lucide-react'
import { cn } from '../../utils/cn'
import { useAuth } from '../../hooks/useAuth'
import { ThemeToggle } from '../ui/ThemeToggle'
import { navGroups } from '../../config/modules'
import { ROLE_LABELS } from '../../types'
import { CustomerOverviewModal } from '../customer/CustomerOverviewModal'

/** Marca do Grupo MK (public/logo.png) sobre um quadro branco, para ler bem na barra escura. */
function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <div className={cn('bg-white flex items-center justify-center shrink-0', size === 'md' ? 'w-9 h-9 p-1.5 rounded-[9px]' : 'w-7 h-7 p-1 rounded-md')}>
      <img src="/logo.png" alt="Grupo MK" className="w-full h-full object-contain" draggable={false} />
    </div>
  )
}

/** Item de menu que corresponde à rota atual (o de caminho mais longo que casa). */
function matchNav(pathname: string) {
  let best: { group: string; label: string; to: string } | null = null
  for (const group of navGroups) {
    for (const item of group.items) {
      const hit = item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`)
      if (hit && (!best || item.to.length > best.to.length)) best = { group: group.title, label: item.label, to: item.to }
    }
  }
  return best
}

function SidebarContent({ onClose }: { onClose?: () => void }) {
  const { user, hasRole, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const activeGroup = matchNav(pathname)?.group
  // Só o grupo da tela atual começa aberto; o que o usuário abrir/fechar à mão fica guardado aqui.
  const [openOverride, setOpenOverride] = useState<Record<string, boolean>>({})

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <>
      <div className="flex items-center justify-between px-5 h-[72px] border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3">
          <BrandMark />
          <div className="flex flex-col gap-0.5">
            <span className="italic font-extrabold text-[15px] tracking-tight leading-none">CRM Grupo MK</span>
            <span className="italic text-[11px] font-medium text-gray-400">Gestão interna</span>
          </div>
        </div>
        {onClose && (
          <button onClick={onClose} aria-label="Fechar menu" className="p-2 rounded-lg hover:bg-white/10 transition-colors lg:hidden">
            <X size={18} />
          </button>
        )}
      </div>

      <nav aria-label="Menu principal" className="flex-1 px-3 py-4 overflow-y-auto">
        {navGroups.map((group, index) => {
          const items = group.items.filter((item) => !item.roles || hasRole(...item.roles))
          if (items.length === 0) return null
          const open = openOverride[group.title] ?? group.title === activeGroup
          return (
            // Divisória entre os grupos (o primeiro não tem linha acima).
            <div key={group.title} className={cn('py-1', index > 0 && 'border-t border-white/[0.08]')}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenOverride((prev) => ({ ...prev, [group.title]: !open }))}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 text-[11px] italic font-semibold uppercase tracking-[0.06em] transition-colors',
                  group.accent ? 'text-[#DD4B4B] hover:text-[#F08A8A]' : 'text-gray-400 hover:text-gray-200',
                )}
              >
                {group.title}
                <ChevronDown size={14} className={cn('transition-transform', !open && '-rotate-90')} />
              </button>
              {open && (
                <div className="flex flex-col gap-0.5 pb-1">
                  {items.map(({ to, icon: Icon, label, end }) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      onClick={onClose}
                      className={({ isActive }) =>
                        cn(
                          'relative flex items-center gap-3 min-h-[40px] px-3 rounded-lg text-[13.5px] italic transition-colors',
                          isActive ? 'bg-white/[0.08] text-white font-semibold' : 'text-gray-300 font-medium hover:bg-white/[0.06] hover:text-white',
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span className={cn('absolute -left-3 top-2.5 w-[3px] h-5 rounded-r', isActive ? 'bg-[#DD4B4B]' : 'bg-transparent')} />
                          <Icon size={18} strokeWidth={1.75} className={cn('shrink-0', isActive ? 'text-[#F08A8A]' : 'text-gray-400')} />
                          <span>{label}</span>
                        </>
                      )}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </nav>

      <div className="border-t border-white/10 p-4 shrink-0 flex items-center gap-2">
        {user && (
          <NavLink
            to="/minha-conta"
            onClick={onClose}
            className={({ isActive }) => cn('flex-1 min-w-0 flex items-center gap-2.5 rounded-lg p-1 -m-1 transition-colors', isActive ? 'bg-white/[0.08]' : 'hover:bg-white/[0.06]')}
          >
            <span className="w-9 h-9 rounded-full bg-primary-500 text-white flex items-center justify-center italic font-bold text-[13px] shrink-0">
              {user.name.trim().charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 flex flex-col">
              <span className="text-[13px] font-semibold text-white truncate">{user.name}</span>
              <span className="text-[11.5px] text-gray-400 truncate">{ROLE_LABELS[user.role]}</span>
            </span>
          </NavLink>
        )}
        <ThemeToggle onDark />
        <button
          onClick={handleLogout}
          aria-label="Sair"
          title="Sair"
          className="p-3 -m-1 lg:p-2 lg:m-0 rounded-lg text-gray-300 hover:bg-white/10 hover:text-white transition-colors"
        >
          <LogOut size={18} />
        </button>
      </div>
    </>
  )
}

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="min-h-screen flex bg-background text-fg">
      {/* Sidebar desktop */}
      <aside className="hidden lg:flex w-64 bg-gray-900 text-white flex-col fixed h-full z-30">
        <SidebarContent />
      </aside>

      {/* Drawer mobile */}
      {mobileOpen && <div className="fixed inset-0 bg-black/40 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />}
      <aside
        className={cn(
          'fixed top-0 left-0 h-full w-72 max-w-[85vw] bg-gray-900 text-white flex flex-col z-50 transition-transform duration-200 lg:hidden',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {mobileOpen && <SidebarContent onClose={() => setMobileOpen(false)} />}
      </aside>

      <main className="flex-1 lg:ml-64 min-w-0">
        <div className="lg:hidden flex items-center gap-3 px-4 h-14 bg-gray-900 text-white sticky top-0 z-20">
          <button onClick={() => setMobileOpen(true)} aria-label="Abrir menu" className="p-2 rounded-lg hover:bg-white/10 transition-colors">
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2">
            <BrandMark size="sm" />
            <span className="italic font-extrabold text-sm">CRM Grupo MK</span>
          </div>
          <div className="ml-auto"><ThemeToggle onDark /></div>
        </div>

        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-8">
          <Outlet />
        </div>
      </main>

      {/* Visão geral do cliente: aberta ao clicar no card/linha do cliente em qualquer módulo */}
      <CustomerOverviewModal />
    </div>
  )
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  const { pathname } = useLocation()
  const crumb = matchNav(pathname)
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6 lg:mb-8">
      <div className="min-w-0 flex flex-col gap-1.5">
        {crumb && (
          <span className="text-xs italic font-semibold text-fg-muted">
            {crumb.group}
            <span className="mx-1.5 opacity-60">/</span>
            {crumb.label}
          </span>
        )}
        <h1 className="text-2xl sm:text-[28px] leading-tight font-extrabold text-fg">{title}</h1>
        {subtitle && <p className="text-sm text-fg-muted">{subtitle}</p>}
      </div>
      {/* Sem shrink-0: com muitos botões (ex.: Prospecção) o bloco encolhe e quebra linha em vez de espremer o título/estourar a tela. */}
      {action && <div className="min-w-0 flex flex-wrap items-center gap-2 sm:justify-end">{action}</div>}
    </div>
  )
}
