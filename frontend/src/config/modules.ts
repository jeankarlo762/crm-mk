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
  /** Ícone do grupo (os itens de dentro aparecem só com o texto, recuados). */
  icon: LucideIcon
  items: NavItem[]
}

// Menu do CRM, organizado pelo tipo de trabalho (identidade Pulso):
//   navTop      atalhos do dia a dia, sempre visíveis
//   navGroups   grupos que abrem e fecham; só o grupo da tela atual começa aberto
//   navBottom   rodapé do menu
//   settingsTabs  telas de configuração, reunidas sob "Configurações" como abas no topo da página
// Para adicionar uma tela: crie a página em src/pages/<modulo>/, a rota em App.tsx e um item
// no grupo certo aqui — o menu e o controle de acesso por perfil já funcionam sozinhos.
export const navTop: NavItem[] = [
  { to: '/', icon: LayoutDashboard, label: 'Início', end: true },
  { to: '/quadro', icon: ListTodo, label: 'Tarefas' },
  { to: '/calendario', icon: CalendarDays, label: 'Agenda' },
]

export const navGroups: NavGroup[] = [
  {
    title: 'Vendas',
    icon: Kanban,
    items: [
      { to: '/funil', icon: Kanban, label: 'Funil' },
      { to: '/leads', icon: Users, label: 'Leads' },
      { to: '/propostas', icon: FileText, label: 'Propostas' },
      { to: '/prospeccao', icon: Target, label: 'Prospecção', roles: ['ADMIN', 'MANAGER'] },
      { to: '/campanhas', icon: Megaphone, label: 'Campanhas', roles: ['ADMIN', 'MANAGER'] },
      { to: '/metas', icon: Trophy, label: 'Metas' },
    ],
  },
  {
    title: 'Clientes',
    icon: UserCheck,
    items: [
      { to: '/clientes', icon: UserCheck, label: 'Clientes ativos' },
      { to: '/suporte/clientes', icon: Kanban, label: 'Onboarding' },
      { to: '/suporte/base', icon: UserCheck, label: 'Clientes entregues' },
      { to: '/suporte/briefings', icon: ClipboardList, label: 'Briefings', roles: ['ADMIN', 'MANAGER'] },
      { to: '/suporte', icon: LifeBuoy, label: 'Tickets', end: true },
    ],
  },
  {
    title: 'Financeiro',
    icon: Wallet,
    items: [
      { to: '/financeiro', icon: Wallet, label: 'Visão geral', end: true, roles: ['ADMIN', 'MANAGER'] },
      { to: '/contratos', icon: FileSignature, label: 'Contratos', roles: ['ADMIN', 'MANAGER'] },
    ],
  },
  {
    title: 'ArenaHub',
    icon: Volleyball,
    items: [
      { to: '/arenahub', icon: Gauge, label: 'Painel', end: true, roles: ['ADMIN'] },
      { to: '/arenahub/arenas', icon: Volleyball, label: 'Arenas', roles: ['ADMIN'] },
      { to: '/arenahub/usuarios', icon: UsersRound, label: 'Usuários das arenas', roles: ['ADMIN'] },
      { to: '/arenahub/alertas', icon: BellRing, label: 'Alertas', roles: ['ADMIN'] },
      { to: '/arenahub/auditoria', icon: ScrollText, label: 'Auditoria', roles: ['ADMIN'] },
    ],
  },
]

export const navBottom: NavItem[] = [
  { to: '/relatorios', icon: BarChart3, label: 'Relatórios', roles: ['ADMIN', 'MANAGER'] },
  { to: '/configuracoes', icon: Settings, label: 'Configurações', roles: ['ADMIN'] },
]

/** Telas de configuração (antes espalhadas em três grupos do menu): viram abas sob "Configurações". */
export const settingsTabs: NavItem[] = [
  { to: '/configuracoes', icon: Settings, label: 'Funil e integrações', end: true, roles: ['ADMIN'] },
  { to: '/usuarios', icon: UsersRound, label: 'Usuários', roles: ['ADMIN'] },
  { to: '/financeiro/configuracoes', icon: Plug, label: 'Financeiro', roles: ['ADMIN'] },
  { to: '/arenahub/integracoes', icon: Plug, label: 'Integrações do ArenaHub', roles: ['ADMIN'] },
  { to: '/arenahub/seguranca', icon: KeyRound, label: 'Segurança do ArenaHub', roles: ['ADMIN'] },
]
