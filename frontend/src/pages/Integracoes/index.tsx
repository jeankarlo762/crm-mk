import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Plug, CreditCard, CheckCircle2, Copy, Info, Wifi, Wallet, Plus, AlertTriangle, Clock } from 'lucide-react'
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
import { cn } from '../../utils/cn'
import { ContractSettingsCard, ServiceCatalogCard } from './ContractConfig'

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

  if (!cfg) return <Card><div className="flex justify-center py-6"><Spinner size="md" className="text-orange-500" /></div></Card>

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <div className={cn('w-10 h-10 rounded-lg flex items-center justify-center', cfg.configured ? 'bg-green-50 dark:bg-green-900/20 text-green-600' : 'bg-surface-hover text-fg-muted')}><Plug size={20} /></div>
        <div className="flex-1">
          <p className="text-sm font-semibold text-fg">ZapSign — assinatura eletrônica</p>
          <p className="text-xs text-fg-muted">Envia o contrato e coleta a assinatura por e-mail/WhatsApp.</p>
        </div>
        {cfg.configured && <Badge label={cfg.active ? 'Conectado' : 'Desligado'} variant={cfg.active ? 'green' : 'gray'} />}
      </div>
      <Input
        label="Token da API"
        type="password"
        value={apiToken}
        onChange={(e) => setApiToken(e.target.value)}
        placeholder={cfg.configured ? '•••••••• (deixe vazio para manter)' : 'Cole o token da API do ZapSign'}
        autoComplete="off"
      />
      <p className="text-xs text-fg-muted -mt-2">ZapSign → Configurações → Integrações → Token da API. O token fica criptografado no banco e não é exibido de novo.</p>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm text-fg cursor-pointer select-none"><input type="checkbox" checked={sandbox} onChange={(e) => setSandbox(e.target.checked)} className="w-4 h-4 rounded accent-orange-500" /> Ambiente de teste (sandbox)</label>
        <label className="flex items-center gap-2 text-sm text-fg cursor-pointer select-none"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="w-4 h-4 rounded accent-orange-500" /> Integração ligada</label>
      </div>
      <div><Button onClick={save} loading={saving}>Salvar</Button></div>

      <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-900/10 p-4 flex items-start gap-3">
        <Info size={18} className="text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
        <div className="text-sm text-sky-900 dark:text-sky-200 flex-1 min-w-0">
          <p className="font-semibold mb-1">Cadastre o webhook no ZapSign</p>
          <p className="text-sky-800 dark:text-sky-300 mb-2">Em <strong>Configurações → Webhooks</strong>, adicione a URL abaixo para o evento "documento assinado". É ela que dá baixa automática no contrato. A URL contém um segredo: não compartilhe.</p>
          <div className="flex gap-2">
            <input readOnly value={webhookUrl} className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-fg-muted font-mono" />
            <Button variant="secondary" onClick={() => navigator.clipboard.writeText(webhookUrl).then(() => toast.success('URL copiada'))} aria-label="Copiar"><Copy size={15} /></Button>
          </div>
        </div>
      </div>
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

  if (!cfg) return <Card><div className="flex justify-center py-6"><Spinner size="md" className="text-orange-500" /></div></Card>

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <div className={cn('w-10 h-10 rounded-lg flex items-center justify-center', cfg.configured ? 'bg-green-50 dark:bg-green-900/20 text-green-600' : 'bg-surface-hover text-fg-muted')}><CreditCard size={20} /></div>
        <div className="flex-1">
          <p className="text-sm font-semibold text-fg">Asaas — pagamentos (PIX, boleto, cartão)</p>
          <p className="text-xs text-fg-muted">Conta raiz da MK: cria a subconta de cada cliente, base para cobranças online.</p>
        </div>
        {cfg.configured && <Badge label={cfg.active ? 'Conectado' : 'Desligado'} variant={cfg.active ? 'green' : 'gray'} />}
      </div>
      <Input
        label="API key (conta raiz da MK)"
        type="password"
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
        placeholder={cfg.configured ? '•••••••• (deixe vazio para manter)' : 'Cole a API key do Asaas'}
        autoComplete="off"
      />
      <p className="text-xs text-fg-muted -mt-2">Asaas → Configurações → Integrações → Chave de API. Fica criptografada no banco.</p>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm text-fg cursor-pointer select-none"><input type="checkbox" checked={sandbox} onChange={(e) => setSandbox(e.target.checked)} className="w-4 h-4 rounded accent-orange-500" /> Ambiente de teste (sandbox)</label>
        <label className="flex items-center gap-2 text-sm text-fg cursor-pointer select-none"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="w-4 h-4 rounded accent-orange-500" /> Integração ligada</label>
      </div>
      <div className="flex gap-2">
        <Button onClick={save} loading={saving}>Salvar</Button>
        {cfg.configured && <Button variant="secondary" onClick={test} loading={testing}><Wifi size={15} /> Testar conexão</Button>}
      </div>
    </Card>
  )
}

// ── Subcontas Asaas por cliente ──────────────────────────────────────────────

const ACCOUNT_STATUS: Record<PaymentAccountRow['payment']['status'], { label: string; variant: 'green' | 'sky' | 'red' | 'gray'; icon: typeof CheckCircle2 }> = {
  ACTIVE: { label: 'Ativa', variant: 'green', icon: CheckCircle2 },
  PENDING: { label: 'Pendente', variant: 'sky', icon: Clock },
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
      <Card padding={false}>
        <div className="px-5 py-4 border-b border-border flex items-center gap-3">
          <Wallet size={18} className="text-fg-muted" />
          <div>
            <p className="text-sm font-semibold text-fg">Subcontas Asaas por cliente</p>
            <p className="text-xs text-fg-muted">Cada cliente ganha uma subconta criada pela conta raiz da MK. O dinheiro das cobranças cai direto na conta dele.</p>
          </div>
        </div>
        {!rows ? (
          <div className="flex justify-center py-8"><Spinner size="md" className="text-orange-500" /></div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-fg-muted text-center py-8">Nenhum cliente cadastrado.</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => {
              const st = ACCOUNT_STATUS[r.payment.status] ?? ACCOUNT_STATUS.NONE
              return (
                <li key={r.customerId} className="px-5 py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium text-fg truncate">{r.name}</p>
                      <Badge label={st.label} variant={st.variant} />
                      {!r.active && <Badge label="Cliente cancelado" variant="gray" />}
                    </div>
                    <p className="text-xs text-fg-muted mt-0.5 truncate">
                      {r.email ?? 'sem e-mail'}
                      {r.payment.walletId && ` · wallet ${r.payment.walletId.slice(0, 8)}…`}
                      {r.payment.lastError && <span className="text-red-500"> · {r.payment.lastError}</span>}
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
      <div className="flex flex-col gap-5 mb-5">
        <ContractSettingsCard />
        <ServiceCatalogCard />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 mb-5">
        <ZapSignCard />
        <AsaasCard onSaved={() => setReloadKey((k) => k + 1)} />
      </div>
      <PaymentAccounts reloadKey={reloadKey} />
    </>
  )
}
