import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Clock, Copy, ExternalLink, Link2, UserCheck, X } from 'lucide-react'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { Tabs } from '../../../components/ui/Tabs'
import * as arenahubApi from '../../../api/arenahub.api'
import type { Tenant } from '../../../api/arenahub.api'
import { parseModulesConfig, serializeModulesConfig, type ModulesConfig } from '../../../config/arenahub-modules'
import { openCustomerOverview } from '../../../store/customerOverview.store'
import { errMsg } from '../../../utils/apiError'
import { ActiveBadge, Callout, SectionLabel } from '../components'
import { bookingUrl, formatExpiryLabel, hasArenaHubAppUrl, normalizeSlug } from '../utils'
import { ModulePicker } from './ModulePicker'
import { DetailSummaryTab } from './DetailSummaryTab'
import { DetailUsersTab } from './DetailUsersTab'

type TabKey = 'resumo' | 'usuarios' | 'modulos' | 'link'

/** Painel lateral "Detalhe da arena": resumo, quadras, usuários, módulos e link público de agendamento. */
export function ArenaDetailDrawer({ tenant, onClose, onTenantChange }: { tenant: Tenant; onClose: () => void; onTenantChange: (patch: Partial<Tenant> & { id: string }) => void }) {
  const [tab, setTab] = useState<TabKey>('resumo')

  useEffect(() => { setTab('resumo') }, [tenant.id])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const onCountChange = useCallback(
    (n: number) => onTenantChange({ id: tenant.id, _count: { users: n } }),
    [tenant.id, onTenantChange],
  )

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Detalhe da arena ${tenant.name}`}>
      <div className="absolute inset-0 bg-overlay/40" onClick={onClose} />
      <aside className="relative w-full max-w-2xl h-full bg-surface border-l border-border shadow-2xl flex flex-col">
        <header className="flex items-start gap-3 px-5 pt-5 pb-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold text-fg truncate">{tenant.name}</h2>
            <p className="text-sm text-fg-muted truncate">{tenant.email}{tenant.phone ? ` · ${tenant.phone}` : ''}</p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <ActiveBadge active={tenant.active} on="Ativa" off="Inativa" />
              {tenant.trialExpiresAt && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold italic bg-tone-amber-bg text-tone-amber-fg">
                  <Clock size={12} /> Login temporário — {formatExpiryLabel(tenant.trialExpiresAt)}
                </span>
              )}
              {tenant.crmCustomer ? (
                <button
                  type="button"
                  onClick={() => openCustomerOverview(tenant.crmCustomer!.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold italic bg-tone-sky-bg text-tone-sky-fg hover:brightness-95"
                >
                  <UserCheck size={12} /> Cliente no CRM: {tenant.crmCustomer.name}
                </button>
              ) : (
                <Badge label="Sem cliente no CRM" variant="gray" />
              )}
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="w-10 h-10 flex items-center justify-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg shrink-0">
            <X size={18} />
          </button>
        </header>

        <Tabs
          ariaLabel="Seções da arena"
          className="px-3"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'resumo', label: 'Resumo' },
            { value: 'usuarios', label: 'Usuários', count: tenant._count?.users ?? undefined },
            { value: 'modulos', label: 'Módulos' },
            { value: 'link', label: 'Link público' },
          ]}
        />

        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'resumo' && <DetailSummaryTab tenant={tenant} />}
          {tab === 'usuarios' && <DetailUsersTab tenant={tenant} onCountChange={onCountChange} />}
          {tab === 'modulos' && <ModulesTab tenant={tenant} onSaved={(modulesConfig) => onTenantChange({ id: tenant.id, modulesConfig })} />}
          {tab === 'link' && <BookingLinkTab tenant={tenant} onSaved={(bookingSlug) => onTenantChange({ id: tenant.id, bookingSlug })} />}
        </div>
      </aside>
    </div>
  )
}

function ModulesTab({ tenant, onSaved }: { tenant: Tenant; onSaved: (modulesConfig: string | null) => void }) {
  const [modules, setModules] = useState<ModulesConfig>(() => parseModulesConfig(tenant.modulesConfig))
  const [saving, setSaving] = useState(false)
  const original = parseModulesConfig(tenant.modulesConfig)
  const dirty = JSON.stringify(modules) !== JSON.stringify(original)

  async function save() {
    setSaving(true)
    try {
      const updated = await arenahubApi.updateTenant(tenant.id, { modulesConfig: serializeModulesConfig(modules) })
      onSaved(updated.modulesConfig ?? null)
      toast.success('Permissões atualizadas')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar as permissões')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ModulePicker value={modules} onChange={setModules} />
      <div className="flex justify-end gap-2">
        {dirty && <Button variant="secondary" onClick={() => setModules(original)} disabled={saving}>Descartar</Button>}
        <Button onClick={save} loading={saving} disabled={!dirty}>Salvar permissões</Button>
      </div>
    </div>
  )
}

function BookingLinkTab({ tenant, onSaved }: { tenant: Tenant; onSaved: (slug: string | null) => void }) {
  const [slug, setSlug] = useState(tenant.bookingSlug ?? '')
  const [saving, setSaving] = useState(false)
  const current = tenant.bookingSlug ?? null
  const preview = normalizeSlug(slug)

  async function save(value: string) {
    setSaving(true)
    try {
      const updated = await arenahubApi.setBookingSlug(tenant.id, value)
      const saved = updated.bookingSlug ?? null
      onSaved(saved)
      setSlug(saved ?? '')
      toast.success(saved ? 'Link público atualizado' : 'Link público removido')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar o link')
    } finally {
      setSaving(false)
    }
  }

  function copy(url: string) {
    navigator.clipboard.writeText(url).then(() => toast.success('Link copiado'), () => toast.error('Não foi possível copiar'))
  }

  const fullUrl = current ? bookingUrl(current) : null

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-fg-muted">
        Endereço público em que os clientes da arena fazem agendamentos sozinhos. Use só letras minúsculas, números e hífen.
      </p>

      <div>
        <SectionLabel>Link atual</SectionLabel>
        {fullUrl ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-4 py-3">
            <Link2 size={16} className="text-fg-muted shrink-0" />
            <span className="text-sm font-semibold text-fg break-all flex-1 min-w-0">{fullUrl}</span>
            <Button size="sm" variant="secondary" onClick={() => copy(fullUrl)}><Copy size={14} /> Copiar</Button>
            {hasArenaHubAppUrl() && (
              <a href={fullUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-border text-[13px] italic font-semibold text-fg hover:bg-surface-hover">
                <ExternalLink size={14} /> Abrir
              </a>
            )}
          </div>
        ) : (
          <p className="text-sm text-fg-muted">Esta arena ainda não tem link público.</p>
        )}
        {fullUrl && !hasArenaHubAppUrl() && (
          <p className="text-xs text-fg-muted mt-1.5">Configure VITE_ARENAHUB_URL no frontend do CRM para mostrar o endereço completo.</p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <Input id="booking-slug" label="Slug do link" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="arena-xyz" autoComplete="off" />
        {slug.trim() && preview !== slug.trim() && (
          <Callout tone="sky">Vai ser gravado como <strong>{preview}</strong>.</Callout>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {current && <Button variant="ghost" onClick={() => save('')} disabled={saving}>Remover link</Button>}
          <Button onClick={() => save(slug)} loading={saving} disabled={!preview || preview === current}>Salvar link</Button>
        </div>
      </div>
    </div>
  )
}
