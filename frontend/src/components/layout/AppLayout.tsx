import { ReactNode, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { LogOut, Menu, X, ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { cn } from '../../utils/cn'
import { useAuth } from '../../hooks/useAuth'
import { ThemeToggle } from '../ui/ThemeToggle'
import { navTop, navGroups, navBottom, settingsTabs, type NavItem } from '../../config/modules'
import { ROLE_LABELS } from '../../types'
import { CustomerOverviewModal } from '../customer/CustomerOverviewModal'
import { GlobalSearch } from './GlobalSearch'

/** Marca do Grupo MK na identidade Pulso: "MK" em uma pílula vermelha. */
function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex items-center justify-center rounded-full bg-primary-500 text-white font-extrabold tracking-tight shrink-0',
        size === 'md' ? 'w-12 h-8 text-sm' : 'w-10 h-7 text-xs',
      )}
    >
      MK
    </span>
  )
}

function matches(item: NavItem, pathname: string) {
  return item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`)
}

/** Grupo do menu que contém a tela atual (o item de caminho mais longo que casa). */
function activeGroupOf(pathname: string) {
  let best: { group: string; to: string } | null = null
  for (const group of navGroups) {
    for (const item of group.items) {
      if (matches(item, pathname) && (!best || item.to.length > best.to.length)) best = { group: group.title, to: item.to }
    }
  }
  return best?.group ?? null
}

const inSettings = (pathname: string) => settingsTabs.some((t) => matches(t, pathname))

const linkBase = 'flex items-center gap-2.5 min-h-[40px] px-3 rounded-lg text-sm transition-colors'
const linkOn = 'bg-primary-500 text-white font-semibold'
const linkOff = 'text-fg font-medium hover:bg-surface-hover'

function SideLink({ item, active, onClick }: { item: NavItem; active?: boolean; onClick?: () => void }) {
  const Icon = item.icon
  return (
    <NavLink to={item.to} end={item.end} onClick={onClick} className={({ isActive }) => cn(linkBase, (active ?? isActive) ? linkOn : linkOff)}>
      <Icon size={18} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
      <span>{item.label}</span>
    </NavLink>
  )
}

function SidebarContent({ onClose }: { onClose?: () => void }) {
  const { user, hasRole, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const activeGroup = activeGroupOf(pathname)
  // Só o grupo da tela atual começa aberto; o que o usuário abrir/fechar à mão fica guardado aqui.
  const [openOverride, setOpenOverride] = useState<Record<string, boolean>>({})
  const visible = (items: NavItem[]) => items.filter((item) => !item.roles || hasRole(...item.roles))

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-2 pb-3.5 shrink-0">
        <Link to="/" onClick={onClose} className="flex items-center gap-2.5 rounded-lg" aria-label="CRM Grupo MK — início">
          <BrandMark />
          <span className="flex flex-col leading-tight">
            <span className="text-base font-bold tracking-tight text-fg">CRM</span>
            <span className="text-xs text-fg-muted">Grupo MK</span>
          </span>
        </Link>
        {onClose && (
          <button onClick={onClose} aria-label="Fechar menu" className="w-10 h-10 inline-flex items-center justify-center rounded-full text-fg hover:bg-surface-hover transition-colors lg:hidden">
            <X size={18} />
          </button>
        )}
      </div>

      <nav aria-label="Menu principal" className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1">
        {visible(navTop).map((item) => <SideLink key={item.to} item={item} onClick={onClose} />)}
        <div className="h-px bg-border my-2 mx-1 shrink-0" />
        {navGroups.map((group) => {
          const items = visible(group.items)
          if (items.length === 0) return null
          const open = openOverride[group.title] ?? group.title === activeGroup
          const GroupIcon = group.icon
          return (
            <div key={group.title} className="flex flex-col gap-0.5">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenOverride((prev) => ({ ...prev, [group.title]: !open }))}
                className={cn(linkBase, 'w-full text-left text-fg font-semibold hover:bg-surface-hover')}
              >
                <GroupIcon size={18} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                <span>{group.title}</span>
                {open ? <ChevronDown size={16} className="ml-auto" aria-hidden="true" /> : <ChevronRight size={16} className="ml-auto" aria-hidden="true" />}
              </button>
              {open && (
                <div className="flex flex-col gap-0.5 pb-1">
                  {items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={onClose}
                      className={({ isActive }) => cn('flex items-center min-h-[36px] pl-[42px] pr-3 rounded-lg text-sm transition-colors', isActive ? linkOn : 'text-fg hover:bg-surface-hover')}
                    >
                      {item.label}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </nav>

      <div className="shrink-0 flex flex-col gap-1 pt-3">
        {visible(navBottom).map((item) => (
          <SideLink key={item.to} item={item} onClick={onClose} active={item.to === '/configuracoes' ? inSettings(pathname) : undefined} />
        ))}
        <div className="flex items-center gap-1 mt-2 p-2 rounded-[14px] bg-surface-hover">
          {user && (
            <NavLink to="/minha-conta" onClick={onClose} className="flex-1 min-w-0 flex items-center gap-2.5 rounded-lg" title="Minha conta">
              <span className="w-9 h-9 rounded-full bg-border text-fg flex items-center justify-center font-bold text-[13px] shrink-0">
                {user.name.trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex flex-col leading-tight">
                <span className="text-[13px] font-semibold text-fg truncate">{user.name}</span>
                <span className="text-xs text-fg-muted truncate">{ROLE_LABELS[user.role]}</span>
              </span>
            </NavLink>
          )}
          <ThemeToggle />
          <button onClick={handleLogout} aria-label="Sair" title="Sair" className="w-9 h-9 inline-flex items-center justify-center rounded-full text-fg hover:bg-border transition-colors shrink-0">
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </>
  )
}

/** "Criar": atalho único para abrir um cadastro novo a partir de qualquer tela. */
function CreateMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const item = 'flex items-center min-h-[40px] px-3 rounded-lg text-sm font-medium text-fg hover:bg-surface-hover transition-colors'
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 min-h-[44px] px-[18px] rounded-full border border-border bg-surface text-sm font-semibold text-fg hover:bg-surface-hover transition-colors"
      >
        <Plus size={16} aria-hidden="true" /> Criar
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 z-40 w-48 rounded-2xl border border-border bg-surface shadow-xl p-2 flex flex-col">
          <Link role="menuitem" to="/leads?novo=1" onClick={() => setOpen(false)} className={item}>Novo lead</Link>
          <Link role="menuitem" to="/suporte?novo=1" onClick={() => setOpen(false)} className={item}>Novo ticket</Link>
        </div>
      )}
    </div>
  )
}

/** Abas das telas de configuração (Funil, Usuários, Financeiro, ArenaHub), no topo de cada uma delas. */
function SettingsTabs() {
  const { hasRole } = useAuth()
  const tabs = settingsTabs.filter((t) => !t.roles || hasRole(...t.roles))
  if (tabs.length < 2) return null
  return (
    <nav aria-label="Seções das configurações" className="flex w-fit max-w-full gap-0.5 p-1 mb-5 overflow-x-auto rounded-[22px] bg-surface border border-border">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) => cn('flex items-center min-h-[36px] px-3.5 rounded-full text-[13px] whitespace-nowrap transition-colors', isActive ? 'bg-fg text-background font-semibold' : 'text-fg font-medium hover:bg-surface-hover')}
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  )
}

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const { pathname } = useLocation()

  return (
    <div className="min-h-screen flex bg-background text-fg">
      {/* Menu desktop: painel flutuante, na mesma superfície dos cartões */}
      <aside className="hidden lg:flex fixed top-3 bottom-3 left-3 w-[248px] z-30 flex-col rounded-[20px] bg-surface border border-border px-3 py-4">
        <SidebarContent />
      </aside>

      {/* Gaveta mobile */}
      {mobileOpen && <div className="fixed inset-0 bg-overlay/50 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />}
      <aside
        className={cn(
          'fixed top-0 left-0 h-full w-72 max-w-[85vw] bg-surface border-r border-border px-3 py-4 flex flex-col z-50 transition-transform duration-200 lg:hidden',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {mobileOpen && <SidebarContent onClose={() => setMobileOpen(false)} />}
      </aside>

      <main className="flex-1 lg:ml-[272px] min-w-0">
        <div className="lg:hidden flex items-center gap-3 px-4 h-14 bg-surface border-b border-border sticky top-0 z-20">
          <button onClick={() => setMobileOpen(true)} aria-label="Abrir menu" className="w-10 h-10 -ml-2 inline-flex items-center justify-center rounded-full text-fg hover:bg-surface-hover transition-colors">
            <Menu size={20} />
          </button>
          <div className="flex items-center gap-2">
            <BrandMark size="sm" />
            <span className="font-bold text-sm tracking-tight">CRM Grupo MK</span>
          </div>
          <div className="ml-auto"><ThemeToggle /></div>
        </div>

        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:pl-1 lg:pr-6 py-4">
          {/* Topo: busca única + criar */}
          <div className="flex items-center gap-3 mb-5">
            <GlobalSearch />
            <div className="ml-auto"><CreateMenu /></div>
          </div>
          {inSettings(pathname) && <SettingsTabs />}
          <Outlet />
        </div>
      </main>

      {/* Visão geral do cliente: aberta ao clicar no card/linha do cliente em qualquer módulo */}
      <CustomerOverviewModal />
    </div>
  )
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-5 lg:mb-6">
      <div className="min-w-0 flex flex-col gap-1">
        <h1 className="text-2xl sm:text-[28px] leading-tight font-semibold text-fg">{title}</h1>
        {subtitle && <p className="text-sm text-fg">{subtitle}</p>}
      </div>
      {/* Sem shrink-0: com muitos botões (ex.: Prospecção) o bloco encolhe e quebra linha em vez de espremer o título/estourar a tela. */}
      {action && <div className="min-w-0 flex flex-wrap items-center gap-2 sm:justify-end">{action}</div>}
    </div>
  )
}
