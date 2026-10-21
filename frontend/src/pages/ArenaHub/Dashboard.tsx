import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowRight } from 'lucide-react'
import { Card, CardTitle } from '../../components/ui/Card'
import { Stat, StatGrid } from '../../components/ui/Stat'
import { Table } from '../../components/ui/Table'
import * as arenahubApi from '../../api/arenahub.api'
import type { GlobalUser, Tenant } from '../../api/arenahub.api'
import { formatCurrency } from '../../utils/format'
import { errMsg } from '../../utils/apiError'
import { ActiveBadge, ArenaHubPage, LoadingBlock } from './components'
import { fmtDate } from './utils'

const MONTH_LABELS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const tooltipStyle = {
  background: 'rgb(var(--surface))',
  border: '1px solid rgb(var(--border))',
  borderRadius: 8,
  fontSize: 13,
  color: 'rgb(var(--fg))',
}

function DashboardContent() {
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [users, setUsers] = useState<GlobalUser[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([arenahubApi.listTenants(), arenahubApi.listAllUsers()])
      .then(([t, u]) => { setTenants(t); setUsers(u) })
      .catch((err) => toast.error(errMsg(err) ?? 'Erro ao carregar o painel do ArenaHub'))
      .finally(() => setLoading(false))
  }, [])

  const metrics = useMemo(() => {
    const active = tenants.filter((t) => t.active)
    const admins = users.filter((u) => u.role === 'ADMIN').length
    return {
      total: tenants.length,
      active: active.length,
      inactive: tenants.length - active.length,
      mrr: active.reduce((sum, t) => sum + (t.mrrValue ?? 0), 0),
      users: users.length,
      admins,
      operators: users.length - admins,
      temporary: tenants.filter((t) => t.active && t.trialExpiresAt).length,
    }
  }, [tenants, users])

  // Novas arenas por mês (últimos 6 meses)
  const monthly = useMemo(() => {
    const now = new Date()
    const buckets: { key: string; label: string; count: number }[] = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      buckets.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: MONTH_LABELS[d.getMonth()], count: 0 })
    }
    const index = new Map(buckets.map((b, i) => [b.key, i]))
    for (const t of tenants) {
      const d = new Date(t.createdAt)
      const i = index.get(`${d.getFullYear()}-${d.getMonth()}`)
      if (i !== undefined) buckets[i].count += 1
    }
    return buckets
  }, [tenants])

  const recent = useMemo(
    () => [...tenants].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 6),
    [tenants],
  )

  if (loading) return <LoadingBlock />

  const activePct = metrics.total ? (metrics.active / metrics.total) * 100 : 0

  return (
    <div className="flex flex-col gap-6">
      <StatGrid>
        <Stat label="Total de arenas" value={metrics.total} />
        <Stat label="Arenas ativas" value={metrics.active} tone="green" hint={metrics.temporary ? `${metrics.temporary} com login temporário` : undefined} />
        <Stat label="Arenas inativas" value={metrics.inactive} tone={metrics.inactive ? 'red' : 'default'} />
        <Stat label="Mensalidade (ativas)" value={formatCurrency(metrics.mrr)} />
        <Stat label="Usuários" value={metrics.users} hint={`${metrics.admins} admin(s) · ${metrics.operators} operador(es)`} />
      </StatGrid>

      <Card>
        <CardTitle aside="Últimos 6 meses">Novas arenas por mês</CardTitle>
        {tenants.length === 0 ? (
          <p className="text-sm text-fg-muted text-center py-12">Sem dados ainda</p>
        ) : (
          <div className="text-fg-muted">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={monthly} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.15} />
                <XAxis dataKey="label" tick={{ fill: 'currentColor', fontSize: 12 }} stroke="currentColor" strokeOpacity={0.3} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: 'currentColor', fontSize: 12 }} stroke="currentColor" strokeOpacity={0} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'currentColor', fillOpacity: 0.08 }} formatter={(v) => [`${v} arena(s)`, 'Novas']} />
                <Bar dataKey="count" fill="#B80000" radius={[6, 6, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-fg">Arenas recentes</h2>
            <Link to="/arenahub/arenas" className="inline-flex items-center gap-1 text-[13px] italic font-semibold text-primary-soft-fg hover:underline">
              Ver todas <ArrowRight size={14} />
            </Link>
          </div>
          <Table
            data={recent}
            keyExtractor={(t) => t.id}
            emptyMessage="Nenhuma arena cadastrada"
            columns={[
              { key: 'name', header: 'Arena', cell: (t) => <span className="font-semibold">{t.name}</span> },
              { key: 'created', header: 'Cadastro', cell: (t) => <span className="text-fg-muted">{fmtDate(t.createdAt)}</span> },
              { key: 'users', header: 'Usuários', cell: (t) => t._count?.users ?? 0 },
              { key: 'status', header: 'Status', cell: (t) => <ActiveBadge active={t.active} /> },
            ]}
          />
        </div>

        <Card className="flex flex-col gap-5">
          <div>
            <CardTitle className="mb-3">Status das arenas</CardTitle>
            <div className="h-3 w-full rounded-full overflow-hidden bg-surface-hover flex">
              <div className="h-full bg-tone-green-solid" style={{ width: `${activePct}%` }} />
              <div className="h-full bg-tone-red-solid" style={{ width: `${metrics.total ? 100 - activePct : 0}%` }} />
            </div>
            <div className="flex items-center justify-between text-xs text-fg-muted mt-2">
              <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-tone-green-solid" /> {metrics.active} ativas</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-tone-red-solid" /> {metrics.inactive} inativas</span>
            </div>
          </div>
          <div className="border-t border-border pt-4">
            <CardTitle className="mb-3">Usuários por função</CardTitle>
            <div className="flex items-center justify-between text-sm">
              <span className="text-fg-muted">Administradores</span>
              <span className="font-bold text-fg">{metrics.admins}</span>
            </div>
            <div className="flex items-center justify-between text-sm mt-1.5">
              <span className="text-fg-muted">Operadores</span>
              <span className="font-bold text-fg">{metrics.operators}</span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}

export default function ArenaHubDashboardPage() {
  return (
    <ArenaHubPage title="Painel do ArenaHub" subtitle="Visão geral da plataforma e das arenas">
      <DashboardContent />
    </ArenaHubPage>
  )
}
