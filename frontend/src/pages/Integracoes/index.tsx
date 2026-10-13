import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { CheckCircle2, Copy, Info, Wifi, Plus, AlertTriangle, Clock } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import * as financialApi from '../../api/financial.api'
import type { AsaasConfig, PaymentAccountRow, SubaccountInput, ZapSignConfig } from '../../api/financial.api'
import { errMsg, getFieldErrors } from '../../utils/apiError'
import { CheckField, ConfigHeader, ContractSettingsCard, LoadingCard, ServiceCatalogCard } from './ContractConfig'

/** Status da integração em pílula: conectado (verde), desligado (cinza) ou ainda sem chave (âmbar). */
function IntegrationStatus({ configured, active }: { configured: boolean; active: boolean }) {
  if (!configured) return <Badge label="Não configurado" variant="yellow" />
  return <Badge label={active ? 'Conectado' : 'Desligado'} variant={active ? 'green' : 'gray'} />
}

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(/\/$/, '')

// ── ZapSign ──────────────────────────────────────────────────────────────────

function ZapSignCard() {
  const [cfg, setCfg] = useState<ZapSignConfig | null>(null)
  const [apiToken, setApiToken] = useState('')
  const [sandbox, setSandbox] = useState(false)
  const [active, setActive] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    financialApi.getZapSignConfig()
      .then((z) => { setCfg(z); setSandbox(z.sandbox); setActive(z.active) })
      .catch((err) => toast.error(errMsg(err) ?? 'Erro ao carregar a integração ZapSign'))
  }, [])

  async function save() {
    setSaving(true)
    try {
      const z = await financialApi.setZapSignConfig({ ...(apiToken.trim() ? { apiToken: apiToken.trim() } : {}), sandbox, active })
      setCfg(z)
      setApiToken('')
      toast.success('ZapSign salvo')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar')
    } finally {
      setSaving(false)
    }
  }

  const webhookUrl = cfg ? `${API_BASE}/api/public/zapsign/webhook/${cfg.webhookSecret}` : ''

  if (!cfg) return <LoadingCard />

  return (
    <Card className="flex flex-col gap-4">
      <ConfigHeader
        title="ZapSign — assinatura eletrônica"
        description="Envia o contrato e coleta a assinatura por e-mail/WhatsApp."
        aside={<IntegrationStatus configured={cfg.configured} active={cfg.active} />}
      />
      <div className="flex flex-col gap-1.5">
        <Input
          label="Token da API"
          type="password"
          value={apiToken}
          onChange={(e) => setApiToken(e.target.value)}
          placeholder={cfg.configured ? '•••••••• (deixe vazio para manter)' : 'Cole o token da API do ZapSign'}
          autoComplete="off"
        />
        <p className="text-xs text-fg-muted">ZapSign → Configurações → Integrações → Token da API. O token fica criptografado no banco e não é exibido de novo.</p>
      </div>
      <div className="flex flex-wrap gap-x-5">
        <CheckField checked={sandbox} onChange={setSandbox}>Ambiente de teste (sandbox)</CheckField>
        <CheckField checked={active} onChange={setActive}>Integração ligada</CheckField>
      </div>

      <div className="rounded-xl bg-tone-sky-bg text-tone-sky-fg p-4 flex items-start gap-3">
        <Info size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
        <div className="text-[13px] flex-1 min-w-0">
          <p className="font-bold mb-1">Cadastre o webhook no ZapSign</p>
          <p className="mb-2.5">Em <strong>Configurações → Webhooks</strong>, adicione a URL abaixo para o evento "documento assinado". É ela que dá baixa automática no contrato. A URL contém um segredo: não compartilhe.</p>
          <div className="flex gap-2">
            <input readOnly aria-label="URL do webhook" value={webhookUrl} className="w-full min-h-[40px] rounded-lg border border-border bg-surface px-3 py-2 text-xs text-fg-muted font-mono" />
            <Button variant="secondary" onClick={() => navigator.clipboard.writeText(webhookUrl).then(() => toast.success('URL copiada'))} aria-label="Copiar"><Copy size={15} /></Button>
          </div>
        </div>
      </div>
      <div className="flex justify-end"><Button onClick={save} loading={saving}>Salvar</Button></div>
    </Card>
  )
}

// ── Asaas ────────────────────────────────────────────────────────────────────

function AsaasCard({ onSaved }: { onSaved: () => void }) {
  const [cfg, setCfg] = useState<AsaasConfig | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [sandbox, setSandbox] = useState(true)
  const [active, setActive] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    financialApi.getAsaasConfig()
      .then((a) => { setCfg(a); setSandbox(a.sandbox); setActive(a.active) })
      .catch((err) => toast.error(errMsg(err) ?? 'Erro ao carregar a integração Asaas'))
  }, [])

  async function save() {
    setSaving(true)
    try {
      const a = await financialApi.setAsaasConfig({ ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}), sandbox, active })
      setCfg(a)
      setApiKey('')
      toast.success('Asaas salvo')
      onSaved()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível salvar')
    } finally {
      setSaving(false)
    }
  }

  async function test() {
    setTesting(true)
    try {
      await financialApi.testAsaas()
      toast.success('Conexão com o Asaas OK')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Falha na conexão (verifique a API key)')
    } finally {
      setTesting(false)
    }
  }

  if (!cfg) return <LoadingCard />

  return (
    <Card className="flex flex-col gap-4">
      <ConfigHeader
        title="Asaas — pagamentos (PIX, boleto, cartão)"
        description="Conta raiz da MK: cria a subconta de cada cliente, base para cobranças online."
        aside={<IntegrationStatus configured={cfg.configured} active={cfg.active} />}
      />
      <div className="flex flex-col gap-1.5">
        <Input
          label="API key (conta raiz da MK)"
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={cfg.configured ? '•••••••• (deixe vazio para manter)' : 'Cole a API key do Asaas'}
          autoComplete="off"
        />
        <p className="text-xs text-fg-muted">Asaas → Configurações → Integrações → Chave de API. Fica criptografada no banco.</p>
      </div>
      <div className="flex flex-wrap gap-x-5">
        <CheckField checked={sandbox} onChange={setSandbox}>Ambiente de teste (sandbox)</CheckField>
        <CheckField checked={active} onChange={setActive}>Integração ligada</CheckField>
      </div>
      <div className="flex flex-wrap justify-end gap-2 mt-auto">
        {cfg.configured && <Button variant="secondary" onClick={test} loading={testing}><Wifi size={15} /> Testar conexão</Button>}
        <Button onClick={save} loading={saving}>Salvar</Button>
      </div>
    </Card>
  )
}

// ── Subcontas Asaas por cliente ──────────────────────────────────────────────

const ACCOUNT_STATUS: Record<PaymentAccountRow['payment']['status'], { label: string; variant: 'green' | 'yellow' | 'red' | 'gray'; icon: typeof CheckCircle2 }> = {
  ACTIVE: { label: 'Ativa', variant: 'green', icon: CheckCircle2 },
  PENDING: { label: 'Pendente', variant: 'yellow', icon: Clock },
  ERROR: { label: 'Erro', variant: 'red', icon: AlertTriangle },
  NONE: { label: 'Sem conta', variant: 'gray', icon: Clock },
}

const EMPTY_SUB: SubaccountInput = { name: '', email: '', cpfCnpj: '', mobilePhone: '', incomeValue: 0, address: '', addressNumber: '', province: '', postalCode: '', birthDate: '' }

function PaymentAccounts({ reloadKey }: { reloadKey: number }) {
  const [rows, setRows] = useState<PaymentAccountRow[] | null>(null)
  const [formFor, setFormFor] = useState<PaymentAccountRow | null>(null)
  const [form, setForm] = useState<SubaccountInput>(EMPTY_SUB)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      setRows(await financialApi.listPaymentAccounts())
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar as contas de pagamento')
    }
  }, [])

  useEffect(() => { void load() }, [load, reloadKey])

  function openForm(r: PaymentAccountRow) {
    setFormFor(r)
    setErrors({})
    setForm({ ...EMPTY_SUB, name: r.name, email: r.email ?? '', cpfCnpj: r.document ?? '', mobilePhone: r.phone ?? '' })
  }
  function set<K extends keyof SubaccountInput>(k: K, v: SubaccountInput[K]) {
    setForm((f) => ({ ...f, [k]: v }))
  }
  const isCnpj = form.cpfCnpj.replace(/\D/g, '').length === 14

  async function create() {
    if (!formFor) return
    if (!isCnpj && !form.birthDate) { setErrors({ birthDate: 'Obrigatória para CPF' }); return }
    setSaving(true)
    setErrors({})
    try {
      await financialApi.createSubaccount(formFor.customerId, { ...form, birthDate: form.birthDate || undefined, companyType: isCnpj ? form.companyType ?? 'LIMITED' : undefined })
      toast.success('Conta de pagamento criada')
      setFormFor(null)
      await load()
    } catch (err) {
      setErrors(getFieldErrors(err) ?? {})
      toast.error(errMsg(err) ?? 'Erro ao criar a conta (verifique a API key do Asaas)')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Card padding={false} className="overflow-hidden">
        <ConfigHeader
          className="px-6 pt-5 pb-4 border-b border-border"
          title="Subcontas Asaas por cliente"
          description="Cada cliente ganha uma subconta criada pela conta raiz da MK. O dinheiro das cobranças cai direto na conta dele."
          aside={rows && rows.length > 0 ? <span className="text-[13px] text-fg-muted"><strong className="font-semibold text-fg">{rows.length}</strong> cliente(s)</span> : undefined}
        />
        {!rows ? (
          <div className="flex justify-center py-8"><Spinner size="md" className="text-primary-500" /></div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-fg-muted text-center py-8">Nenhum cliente cadastrado.</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => {
              const st = ACCOUNT_STATUS[r.payment.status as PaymentAccountRow['payment']['status']] ?? ACCOUNT_STATUS.NONE
              return (
                <li key={r.customerId} className="px-6 py-3 flex flex-wrap items-center gap-3 hover:bg-surface-hover transition-colors">
                  <div className="flex-1 min-w-[200px]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-fg truncate">{r.name}</p>
                      <Badge label={st.label} variant={st.variant} />
                      {!r.active && <Badge label="Cliente cancelado" variant="gray" />}
                    </div>
                    <p className="text-xs text-fg-muted mt-0.5 truncate">
                      {r.email ?? 'sem e-mail'}
                      {r.payment.walletId && ` · wallet ${r.payment.walletId.slice(0, 8)}…`}
                      {r.payment.lastError && <span className="text-tone-red-fg"> · {r.payment.lastError}</span>}
                    </p>
                  </div>
                  {!r.payment.configured && <Button size="sm" variant="secondary" onClick={() => openForm(r)}><Plus size={14} /> Criar conta</Button>}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Modal
        open={!!formFor}
        onClose={() => setFormFor(null)}
        title={`Conta de pagamento — ${formFor?.name ?? ''}`}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormFor(null)} disabled={saving}>Cancelar</Button>
            <Button onClick={create} loading={saving}>Criar conta no Asaas</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input label="Nome / Razão social *" value={form.name} error={errors.name} onChange={(e) => set('name', e.target.value)} />
          <Input label="E-mail *" type="email" value={form.email} error={errors.email} onChange={(e) => set('email', e.target.value)} />
          <Input label="CPF / CNPJ *" value={form.cpfCnpj} error={errors.cpfCnpj} onChange={(e) => set('cpfCnpj', e.target.value)} placeholder="só números" />
          <Input label="Celular *" value={form.mobilePhone} error={errors.mobilePhone} onChange={(e) => set('mobilePhone', e.target.value)} placeholder="48991221256" />
          {isCnpj ? (
            <Select
              label="Tipo de empresa"
              value={form.companyType ?? 'LIMITED'}
              onChange={(e) => set('companyType', e.target.value as SubaccountInput['companyType'])}
              options={[{ value: 'MEI', label: 'MEI' }, { value: 'LIMITED', label: 'LTDA' }, { value: 'INDIVIDUAL', label: 'Individual / EI' }, { value: 'ASSOCIATION', label: 'Associação' }]}
            />
          ) : (
            <Input label="Data de nascimento *" type="date" value={form.birthDate ?? ''} error={errors.birthDate} onChange={(e) => set('birthDate', e.target.value)} />
          )}
          <Input label="Faturamento / renda mensal (R$) *" type="number" min={0} value={form.incomeValue || ''} error={errors.incomeValue} onChange={(e) => set('incomeValue', Number(e.target.value))} />
          <Input label="CEP *" value={form.postalCode} error={errors.postalCode} onChange={(e) => set('postalCode', e.target.value)} placeholder="88010000" />
          <Input label="Endereço *" value={form.address} error={errors.address} onChange={(e) => set('address', e.target.value)} />
          <Input label="Número *" value={form.addressNumber} error={errors.addressNumber} onChange={(e) => set('addressNumber', e.target.value)} />
          <Input label="Bairro *" value={form.province} error={errors.province} onChange={(e) => set('province', e.target.value)} />
        </div>
      </Modal>
    </>
  )
}

export default function IntegracoesPage() {
  const [reloadKey, setReloadKey] = useState(0)
  return (
    <>
      <PageHeader title="Configurações do Financeiro" subtitle="Dados do contrato, catálogo de serviços, assinatura eletrônica e pagamentos" />
      <div className="flex flex-col gap-4 mb-4">
        <ContractSettingsCard />
        <ServiceCatalogCard />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-4">
        <ZapSignCard />
        <AsaasCard onSaved={() => setReloadKey((k) => k + 1)} />
      </div>
      <PaymentAccounts reloadKey={reloadKey} />
    </>
  )
}
