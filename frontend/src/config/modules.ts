import {
  LayoutDashboard, Kanban, Users, ListTodo, UserCheck, UsersRound, Settings, Target, Megaphone, Trophy, LifeBuoy, ClipboardList, Wallet, FileSignature, FileText, Plug, BarChart3, CalendarDays, Gauge, ScrollText, BellRing, KeyRound, Volleyball, type LucideIcon,
} from 'lucide-react'
import type { Role } from '../types'

export interface NavItem {
  to: string
  icon: LucideIcon
  label: string
  end?: boolean
  /** Sem `roles`, todo usuário autenticado enxerga o item. */
  roles?: Role[]
}

export interface NavGroup {
  title: string
  items: NavItem[]
  /** Título do grupo em vermelho, para destacar (ex.: ArenaHub, a administração das arenas). */
  accent?: boolean
}

// Registro dos módulos do CRM. Para adicionar um novo segmento (Financeiro,
// Suporte, ...): crie um grupo aqui, as páginas em src/pages/<modulo>/ e as rotas
// em App.tsx — a sidebar e o controle de acesso por perfil já funcionam sozinhos.
export const navGroups: NavGroup[] = [
  {
    title: 'Comercial',
    items: [
      { to: '/', icon: LayoutDashboard, label: 'Dashboard', end: true },
      { to: '/funil', icon: Kanban, label: 'Funil' },
      { to: '/leads', icon: Users, label: 'Leads' },
      { to: '/propostas', icon: FileText, label: 'Propostas' },
      { to: '/quadro', icon: ListTodo, label: 'Quadro de tarefas' },
      { to: '/clientes', icon: UserCheck, label: 'Clientes ativos', end: true },
      { to: '/prospeccao', icon: Target, label: 'Prospecção', roles: ['ADMIN', 'MANAGER'] },
      { to: '/campanhas', icon: Megaphone, label: 'Campanhas', roles: ['ADMIN', 'MANAGER'] },
      { to: '/metas', icon: Trophy, label: 'Metas' },
      { to: '/calendario', icon: CalendarDays, label: 'Calendário' },
    ],
  },
  {
    title: 'Relatórios',
    items: [
      { to: '/relatorios', icon: BarChart3, label: 'Relatórios', roles: ['ADMIN', 'MANAGER'] },
    ],
  },
  {
    title: 'Financeiro',
    items: [
      { to: '/financeiro', icon: Wallet, label: 'Visão geral', roles: ['ADMIN', 'MANAGER'] },
      { to: '/contratos', icon: FileSignature, label: 'Contratos', roles: ['ADMIN', 'MANAGER'] },
      { to: '/financeiro/configuracoes', icon: Plug, label: 'Configurações', roles: ['ADMIN'] },
    ],
  },
  {
    title: 'ArenaHub',
    accent: true,
    items: [
      { to: '/arenahub', icon: Gauge, label: 'Painel', end: true, roles: ['ADMIN'] },
      { to: '/arenahub/arenas', icon: Volleyball, label: 'Arenas', roles: ['ADMIN'] },
      { to: '/arenahub/usuarios', icon: UsersRound, label: 'Usuários das arenas', roles: ['ADMIN'] },
      // Suporte e implantação das arenas (antigo grupo Suporte): visíveis também para gerente/vendedor, conforme cada item.
      { to: '/suporte', icon: LifeBuoy, label: 'Tickets de suporte', end: true },
      { to: '/suporte/clientes', icon: Kanban, label: 'Onboarding' },
      { to: '/suporte/base', icon: UserCheck, label: 'Clientes' },
      { to: '/suporte/briefings', icon: ClipboardList, label: 'Briefings', roles: ['ADMIN', 'MANAGER'] },
      { to: '/arenahub/auditoria', icon: ScrollText, label: 'Auditoria', roles: ['ADMIN'] },
      { to: '/arenahub/alertas', icon: BellRing, label: 'Alertas', roles: ['ADMIN'] },
      { to: '/arenahub/seguranca', icon: KeyRound, label: 'Segurança', roles: ['ADMIN'] },
      { to: '/arenahub/integracoes', icon: Plug, label: 'Integrações', roles: ['ADMIN'] },
    ],
  },
  {
    title: 'Administração',
    items: [
      { to: '/usuarios', icon: UsersRound, label: 'Usuários', roles: ['ADMIN'] },
      { to: '/configuracoes', icon: Settings, label: 'Configurações', roles: ['ADMIN'] },
    ],
  },
]
