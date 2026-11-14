import { useCallback, useEffect, useState } from 'react'
import { safeHref } from '../../utils/safeUrl'
import toast from 'react-hot-toast'
import { useSearchParams } from 'react-router-dom'
import { FileSignature, Plus, Download, Send, Copy, Pencil, Trash2, CheckCircle2, Clock, Ban, ExternalLink, X, Calculator, Paperclip, FileCheck2 } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { SearchInput } from '../../components/ui/SearchInput'
import { Segmented } from '../../components/ui/Segmented'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import { FilterStat } from '../../components/ui/Stat'
import { Table } from '../../components/ui/Table'
import { Tabs } from '../../components/ui/Tabs'
import { Textarea } from '../../components/ui/Textarea'
import * as financialApi from '../../api/financial.api'
import * as commercialApi from '../../api/commercial.api'
import * as documentsApi from '../../api/documents.api'
import { SignedContractModal } from './SignedContractModal'
import {
  CONTRACT_STATUS, CONTRACT_STATUS_LABEL, RECURRENCE_LABEL, SERVICE_GROUP_LABEL,
  type Contract, type ContractInput, type ContractItem, type ContractStatus, type ServiceCatalogItem,
} from '../../api/financial.api'
import { errMsg, getFieldErrors } from '../../utils/apiError'
import { cn } from '../../utils/cn'
import { formatCurrency, formatDateOnly, formatDateTime } from '../../utils/format'
import type { Customer } from '../../types'
import { openCustomerOverview } from '../../store/customerOverview.store'

// Tons de status: rascunho cinza, aguardando assinatura âmbar, assinado verde, cancelado vermelho.
const STATUS_VARIANT: Record<ContractStatus, 'gray' | 'yellow' | 'green' | 'red'> = { DRAFT: 'gray', SENT: 'yellow', SIGNED: 'green', CANCELLED: 'red' }
const STATUS_DOT: Record<ContractStatus, string> = { DRAFT: 'bg-tone-gray-fg', SENT: 'bg-tone-amber-solid', SIGNED: 'bg-tone-green-solid', CANCELLED: 'bg-tone-red-solid' }
const iconBtn = 'w-10 h-10 inline-flex items-center justify-center rounded-lg transition-colors'

type ItemRow = { name: string; description: string; recurrence: ContractItem['recurrence']; value: string }

type Form = {
  customerId: string
  clientName: string; clientDocument: string; clientEmail: string; clientPhone: string; clientAddress: string
  title: string; serviceObject: string; monthlyValue: string; setupFee: string; setupFeeInstallments: string; paymentDay: string; startDate: string; durationMonths: string
  bodyText: string; notes: string
  items: ItemRow[]
}

const EMPTY: Form = {
  customerId: '', clientName: '', clientDocument: '', clientEmail: '', clientPhone: '', clientAddress: '',
  title: 'Contrato de Prestação de Serviço', serviceObject: '', monthlyValue: '0', setupFee: '0', setupFeeInstallments: '1', paymentDay: '', startDate: '', durationMonths: '12',
  bodyText: '', notes: '', items: [],
}

const INSTALLMENT_OPTIONS = Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? 'À vista (1x)' : `${i + 1}x` }))

function sumItems(items: ItemRow[], recurrence: ContractItem['recurrence']): number {
  return items.filter((i) => i.recurrence === recurrence).reduce((s, i) => s + (Number(i.value) || 0), 0)
}

function installmentLabel(total: number, n: number): string {
  if (n <= 1 || total <= 0) return ''
  const cents = Math.round(total * 100)
  const base = Math.floor(cents / n) / 100
  return `${n}x de ${formatCurrency(base)}`
}

function isValidStatus(s: string | null): s is ContractStatus {
  return !!s && (CONTRACT_STATUS as string[]).includes(s)
}

function ContractTemplateView() {
  const [tpl, setTpl] = useState<financialApi.ContractTemplate | null>(null)
  const [view, setView] = useState<'pdf' | 'texto'>('pdf')
  useEffect(() => {
    financialApi.getContractTemplate().then(setTpl).catch((err) => toast.error(errMsg(err) ?? 'Erro ao carregar o modelo do contrato'))
  }, [])
  if (!tpl) return <div className="flex justify-center py-20"><Spinner size="lg" className="text-primary-500" /></div>
  const c = tpl.company
  return (
    <div className="flex flex-col gap-4">
      <Segmented
        ariaLabel="Formato do modelo"
        value={view}
        onChange={setView}
        options={[{ value: 'pdf', label: 'Pré-visualização em PDF' }, { value: 'texto', label: 'Texto' }]}
      />
      {view === 'pdf' ? <TemplatePdfPreview /> : (
    <Card className="flex flex-col gap-4 max-w-4xl">
      <p className="rounded-lg bg-surface-hover px-3.5 py-2.5 text-[13px] text-fg-muted">
        Modelo vigente das cláusulas padrão, com os dados da CONTRATADA e as condições configuradas em Integrações. Dados e valores do cliente são exemplos; um contrato com "Cláusulas" próprias substitui este texto.
      </p>
      <h2 className="text-lg font-bold text-fg text-center">{tpl.title}</h2>
      <div className="text-sm text-fg">
        <p className="font-bold">CONTRATADA</p>
        <p>{c.name} — CNPJ {c.document}</p>
        <p>{c.address}</p>
        {c.email && <p>E-mail: {c.email}</p>}
      </div>
      <div className="flex flex-col gap-3 text-sm text-fg leading-relaxed">
        {tpl.body.split(/\n\n+/).map((p, i) => {
          const m = p.match(/^(CLÁUSULA\s+\d+ª\s+—\s+[^.]+\.)(.*)$/s)
          return m
            ? <p key={i}><strong>{m[1]}</strong> {m[2].trimStart()}</p>
            : <p key={i}>{p}</p>
        })}
      </div>
      <p className="text-[13px] text-fg-muted">Foro: {c.forum}{c.signatoryName ? ` · Assina pela CONTRATADA: ${c.signatoryName}` : ''}</p>
    </Card>
      )}
    </div>
  )
}

function TemplatePdfPreview() {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let objectUrl: string | null = null
    let cancelled = false
    financialApi.getContractTemplatePdf()
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch((err) => { setFailed(true); toast.error(errMsg(err) ?? 'Erro ao gerar o PDF do modelo') })
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [])
  if (failed) return <Card><p className="text-sm text-fg-muted text-center py-8">Não foi possível gerar o PDF do modelo.</p></Card>
  if (!url) return <div className="flex justify-center py-20"><Spinner size="lg" className="text-primary-500" /></div>
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <p className="text-[13px] text-fg-muted flex-1 min-w-[220px]">PDF gerado com os dados atuais da CONTRATADA; dados e valores do cliente são exemplos.</p>
        <a href={url} download="modelo-contrato.pdf" className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-border text-[13px] font-semibold text-fg hover:bg-surface-hover"><Download size={14} /> Baixar PDF</a>
      </div>
      <iframe src={url} title="Pré-visualização do modelo de contrato em PDF" className="w-full rounded-xl border border-border bg-surface h-[80vh] min-h-[480px]" />
    </div>
  )
}

export default function ContratosPage() {
  const [tab, setTab] = useState<'lista' | 'modelo'>('lista')
  const [searchParams, setSearchParams] = useSearchParams()
  const [contracts, setContracts] = useState<Contract[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [catalog, setCatalog] = useState<ServiceCatalogItem[]>([])
  const [catalogPick, setCatalogPick] = useState('')
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<ContractStatus | ''>(() => (isValidStatus(searchParams.get('status')) ? (searchParams.get('status') as ContractStatus) : ''))
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [attaching, setAttaching] = useState<Contract | null>(null)
  const [confirm, setConfirm] = useState<{ kind: 'delete' | 'send' | 'sign' | 'cancel'; contract: Contract } | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setContracts(await financialApi.listContracts({ status, q }))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar os contratos')
    } finally {
      setLoading(false)
    }
  }, [status, q])

  useEffect(() => { void load() }, [load])

  // Contadores dos indicadores de status. Só dá para contar por status quando a lista não está filtrada por status;
  // com um status escolhido, os outros mostram a última contagem conhecida para a mesma busca.
  const [statusCounts, setStatusCounts] = useState<{ q: string; byStatus: Record<ContractStatus, number> } | null>(null)
  useEffect(() => {
    if (loading || status !== '') return
    const byStatus: Record<ContractStatus, number> = { DRAFT: 0, SENT: 0, SIGNED: 0, CANCELLED: 0 }
    for (const c of contracts as Contract[]) byStatus[c.status] += 1
    setStatusCounts({ q, byStatus })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contracts])
  const knownCounts: Record<ContractStatus, number> | null = statusCounts && statusCounts.q === q ? statusCounts.byStatus : null
  const countFor = (s: ContractStatus) => (status === s ? contracts.length : knownCounts ? knownCounts[s] : '—')
  const countAll = status === '' ? contracts.length : knownCounts ? CONTRACT_STATUS.reduce((sum: number, s: ContractStatus) => sum + knownCounts[s], 0) : '—'

  useEffect(() => {
    commercialApi.listCustomers().then(setCustomers).catch(() => undefined)
    financialApi.listCatalog().then(setCatalog).catch(() => undefined)
  }, [])

  function changeStatus(s: ContractStatus | '') {
    setStatus(s)
    setSearchParams(s ? { status: s } : {}, { replace: true })
  }

  function openNew() {
    setEditingId(null); setForm(EMPTY); setErrors({}); setFormOpen(true)
  }

  function openEdit(c: Contract) {
    setEditingId(c.id)
    setErrors({})
    setForm({
      customerId: c.customerId ?? '',
      clientName: c.clientName, clientDocument: c.clientDocument ?? '', clientEmail: c.clientEmail ?? '', clientPhone: c.clientPhone ?? '',
      clientAddress: c.clientAddress ?? '', title: c.title, serviceObject: c.serviceObject ?? '',
      monthlyValue: String(c.monthlyValue), setupFee: String(c.setupFee), setupFeeInstallments: String(c.setupFeeInstallments || 1), paymentDay: c.paymentDay ? String(c.paymentDay) : '',
      startDate: c.startDate ? c.startDate.slice(0, 10) : '', durationMonths: c.durationMonths != null ? String(c.durationMonths) : '',
      bodyText: c.bodyText ?? '', notes: c.notes ?? '',
      items: (c.items ?? []).map((i) => ({ name: i.name, description: i.description ?? '', recurrence: i.recurrence, value: String(i.value) })),
    })
    setFormOpen(true)
  }

  function set<K extends keyof Form>(k: K, v: Form[K]) {
    setForm((f) => ({ ...f, [k]: v }))
  }

  function addItem(from?: ServiceCatalogItem) {
    const row: ItemRow = from
      ? { name: from.name, description: from.description ?? '', recurrence: from.recurrence, value: String(from.defaultValue) }
      : { name: '', description: '', recurrence: 'MONTHLY', value: '0' }
    setForm((f) => ({ ...f, items: [...f.items, row] }))
    setCatalogPick('')
  }
  function setItem(index: number, patch: Partial<ItemRow>) {
    setForm((f) => ({ ...f, items: f.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) }))
  }
  function removeItem(index: number) {
    setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== index) }))
  }
  // Preenche mensalidade e implantação com a soma dos itens (continuam editáveis).
  function applyTotals() {
    setForm((f) => ({ ...f, monthlyValue: String(sumItems(f.items, 'MONTHLY')), setupFee: String(sumItems(f.items, 'ONE_TIME')) }))
  }
  const itemsMonthly = sumItems(form.items, 'MONTHLY')
  const itemsOneTime = sumItems(form.items, 'ONE_TIME')
  const totalsDiffer = form.items.length > 0 && (itemsMonthly !== Number(form.monthlyValue) || itemsOneTime !== Number(form.setupFee))

  // Escolher um cliente preenche os dados dele no contrato (continuam editáveis: o contrato é um retrato).
  function pickCustomer(id: string) {
    const c = customers.find((x) => x.id === id)
    setForm((f) => ({
      ...f,
      customerId: id,
      ...(c && {
        clientName: c.name,
        clientDocument: c.document ?? f.clientDocument,
        clientEmail: c.email ?? f.clientEmail,
        clientPhone: c.phone ?? f.clientPhone,
        monthlyValue: c.mrrValue ? String(c.mrrValue) : f.monthlyValue,
        setupFee: c.setupFee ? String(c.setupFee) : f.setupFee,
      }),
    }))
  }

  function toInput(): ContractInput | null {
    const monthlyValue = Number(form.monthlyValue)
    const setupFee = Number(form.setupFee)
    if (!form.clientName.trim()) { setErrors({ clientName: 'Informe o nome do cliente' }); return null }
    if (!Number.isFinite(monthlyValue) || monthlyValue < 0) { setErrors({ monthlyValue: 'Valor inválido' }); return null }
    if (!Number.isFinite(setupFee) || setupFee < 0) { setErrors({ setupFee: 'Valor inválido' }); return null }
    for (const [i, it] of form.items.entries()) {
      if (!it.name.trim()) { setErrors({ items: `Informe o nome do serviço na linha ${i + 1}` }); return null }
      const v = Number(it.value)
      if (!Number.isFinite(v) || v < 0) { setErrors({ items: `Valor inválido na linha ${i + 1}` }); return null }
    }
    return {
      customerId: form.customerId || null,
      clientName: form.clientName.trim(),
      clientDocument: form.clientDocument.trim() || null,
      clientEmail: form.clientEmail.trim() || null,
      clientPhone: form.clientPhone.trim() || null,
      clientAddress: form.clientAddress.trim() || null,
      title: form.title.trim() || null,
      serviceObject: form.serviceObject.trim() || null,
      monthlyValue,
      setupFee,
      setupFeeInstallments: Number(form.setupFeeInstallments) || 1,
      items: form.items.map((it) => ({ name: it.name.trim(), description: it.description.trim() || null, recurrence: it.recurrence, value: Number(it.value) || 0 })),
      paymentDay: form.paymentDay ? Number(form.paymentDay) : null,
      startDate: form.startDate || null,
      durationMonths: form.durationMonths ? Number(form.durationMonths) : null,
      bodyText: form.bodyText.trim() || null,
      notes: form.notes.trim() || null,
    }
  }

  async function save() {
    const input = toInput()
    if (!input) return
    setSaving(true)
    setErrors({})
    try {
      if (editingId) {
        await financialApi.updateContract(editingId, input)
        toast.success('Contrato atualizado')
      } else {
        await financialApi.createContract(input)
        toast.success('Contrato criado em rascunho')
      }
      setFormOpen(false)
      await load()
    } catch (err) {
      setErrors(getFieldErrors(err) ?? {})
      toast.error(errMsg(err) ?? 'Não foi possível salvar')
    } finally {
      setSaving(false)
    }
  }

  async function run(c: Contract, action: () => Promise<unknown>, ok: string) {
    setBusyId(c.id)
    try {
      await action()
      toast.success(ok)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível concluir')
    } finally {
      setBusyId(null)
      setConfirm(null)
    }
  }

  function pdf(c: Contract) {
    void run(c, () => financialApi.downloadContractPdf(c.id, `contrato-${c.clientName}.pdf`), 'PDF gerado')
  }

  function signedDoc(c: Contract) {
    if (!c.signedDocument) return
    void run(c, () => documentsApi.downloadSignedContract(c.id, c.signedDocument!.fileName), 'Download iniciado')
  }

  function copyLink(url: string) {
    navigator.clipboard.writeText(url).then(() => toast.success('Link de assinatura copiado'))
  }

  function doConfirm() {
    if (!confirm) return
    const { kind, contract } = confirm
    if (kind === 'delete') void run(contract, () => financialApi.deleteContract(contract.id), 'Contrato excluído')
    if (kind === 'send') void run(contract, () => financialApi.sendContract(contract.id), 'Contrato enviado para assinatura')
    if (kind === 'sign') void run(contract, () => financialApi.markContractSigned(contract.id), 'Contrato marcado como assinado')
    if (kind === 'cancel') void run(contract, () => financialApi.cancelContract(contract.id), 'Contrato cancelado')
  }

  const confirmText: Record<NonNullable<typeof confirm>['kind'], { title: string; message: string; label: string }> = {
    delete: { title: 'Excluir contrato', message: 'O rascunho será apagado. Isso não pode ser desfeito.', label: 'Excluir' },
    send: { title: 'Enviar para assinatura', message: 'O PDF será gerado e o ZapSign enviará o link de assinatura por e-mail/WhatsApp. Depois disso os termos não podem mais ser editados.', label: 'Enviar' },
    sign: { title: 'Marcar como assinado', message: 'Use quando a assinatura aconteceu fora do ZapSign (papel, outro sistema). O contrato passa a contar como assinado.', label: 'Marcar assinado' },
    cancel: { title: 'Cancelar contrato', message: 'O contrato fica registrado como cancelado e deixa de valer. O link de assinatura, se enviado, não deve mais ser usado.', label: 'Cancelar contrato' },
  }

  return (
    <>
      <PageHeader
        title="Contratos"
        subtitle="Gere o contrato do cliente, colete a assinatura pelo ZapSign ou anexe o contrato assinado"
        action={<Button onClick={openNew}><Plus size={16} /> Novo contrato</Button>}
      />

      <Tabs
        ariaLabel="Seções de contratos"
        className="mb-5"
        value={tab}
        onChange={setTab}
        items={[{ value: 'lista', label: 'Contratos' }, { value: 'modelo', label: 'Modelo atual' }]}
      />

      {tab === 'modelo' ? <ContractTemplateView /> : (<>
      <div role="group" aria-label="Filtrar por status" className="grid gap-2.5 mb-5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(170px, 100%), 1fr))' }}>
        <FilterStat label="Todos" value={countAll} active={status === ''} onClick={() => changeStatus('')} />
        {CONTRACT_STATUS.map((s) => (
          <div key={s} className="grid">
            <FilterStat
              label={CONTRACT_STATUS_LABEL[s]}
              value={countFor(s)}
              active={status === s}
              onClick={() => changeStatus(status === s ? '' : s)}
              dotClassName={STATUS_DOT[s]}
            />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <SearchInput
          wrapperClassName="flex-1 min-w-[220px] max-w-md"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por cliente, documento ou e-mail"
        />
        {!loading && contracts.length > 0 && (
          <span className="text-[13px] text-fg-muted ml-auto"><strong className="font-semibold text-fg">{contracts.length}</strong> contrato(s)</span>
        )}
      </div>

      {loading && contracts.length === 0 ? (
        <div className="flex justify-center py-20"><Spinner size="lg" className="text-primary-500" /></div>
      ) : contracts.length === 0 ? (
        <Card>
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <FileSignature size={32} className="text-fg-muted" />
            <p className="text-sm font-semibold text-fg">Nenhum contrato{status || q ? ' com esses filtros' : ' ainda'}</p>
            <p className="text-[13px] text-fg-muted">Clique em "Novo contrato" para gerar o primeiro.</p>
          </div>
        </Card>
      ) : (
        <div className={cn('transition-opacity', loading && 'opacity-60')}>
          <Table<Contract>
            data={contracts}
            keyExtractor={(c) => c.id}
            columns={[
              {
                key: 'client',
                header: 'Cliente',
                cell: (c) => (
                  <div className="flex flex-col gap-0.5 min-w-[180px]">
                    <span className="font-semibold">{c.clientName}</span>
                    {c.clientEmail && <span className="text-xs text-fg-muted">{c.clientEmail}</span>}
                    {c.customer && (
                      <span className="text-xs text-fg-muted">
                        {'cliente: '}
                        <button type="button" onClick={() => openCustomerOverview(c.customer!.id)} className="font-semibold text-primary-soft-fg hover:underline" title="Abrir visão geral do cliente">
                          {c.customer.name}
                        </button>
                      </span>
                    )}
                  </div>
                ),
              },
              {
                key: 'contract',
                header: 'Contrato',
                cell: (c) => {
                  const term = [
                    c.durationMonths ? `${c.durationMonths} meses` : '',
                    c.items.length > 0 ? `${c.items.length} serviço(s)` : '',
                    c.startDate ? `início ${formatDateOnly(c.startDate)}` : '',
                  ].filter(Boolean).join(' · ')
                  return (
                    <div className="flex flex-col gap-0.5 min-w-[160px]">
                      <span>{c.title}</span>
                      {term && <span className="text-xs text-fg-muted">{term}</span>}
                    </div>
                  )
                },
              },
              { key: 'monthly', header: 'Mensal', className: 'text-right', cell: (c) => <span className="whitespace-nowrap font-bold tabular-nums">{formatCurrency(c.monthlyValue)}<span className="font-normal text-fg-muted">/mês</span></span> },
              {
                key: 'setup',
                header: 'Implantação',
                className: 'text-right',
                cell: (c) => (c.setupFee > 0
                  ? <span className="whitespace-nowrap tabular-nums text-fg-muted">{formatCurrency(c.setupFee)}{c.setupFeeInstallments > 1 ? ` (${c.setupFeeInstallments}x)` : ''}</span>
                  : <span className="text-fg-muted">—</span>),
              },
              {
                key: 'status',
                header: 'Status',
                cell: (c) => (
                  <div className="flex flex-col items-start gap-1">
                    <Badge label={CONTRACT_STATUS_LABEL[c.status]} variant={STATUS_VARIANT[c.status]} />
                    <span className={cn('text-xs inline-flex items-center gap-1 whitespace-nowrap', c.signed ? 'text-tone-green-fg font-semibold' : 'text-fg-muted')}>
                      {c.signed ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                      {c.signed && c.signedAt ? `Assinado em ${formatDateTime(c.signedAt)}` : 'Não assinado'}
                    </span>
                  </div>
                ),
              },
              {
                key: 'actions',
                header: 'Ações',
                className: 'text-right',
                cell: (c) => {
                  const busy = busyId === c.id
                  return (
                    <div className="flex items-center justify-end gap-1.5 flex-wrap min-w-[220px]">
                      <Button size="sm" variant="secondary" onClick={() => pdf(c)} loading={busy}><Download size={14} /> PDF</Button>
                      {c.status === 'SENT' && c.signUrl && (
                        <Button size="sm" variant="secondary" onClick={() => copyLink(c.signUrl as string)}><Copy size={14} /> Link</Button>
                      )}
                      {c.signedPdfUrl && (
                        <a href={safeHref(c.signedPdfUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 min-h-[36px] px-2 text-[13px] italic font-semibold text-primary-soft-fg hover:underline"><ExternalLink size={14} /> Assinado</a>
                      )}
                      {c.signedDocument && (
                        <Button size="sm" variant="secondary" onClick={() => signedDoc(c)} loading={busy} title={`${c.signedDocument.fileName} · guardado na ficha do cliente`}><FileCheck2 size={14} /> Baixar assinado</Button>
                      )}
                      {c.status !== 'CANCELLED' && (
                        <Button size="sm" variant="secondary" onClick={() => setAttaching(c)} disabled={busy}>
                          <Paperclip size={14} /> {c.signedDocument ? 'Substituir assinado' : 'Anexar assinado'}
                        </Button>
                      )}
                      {c.status === 'DRAFT' && (
                        <Button size="sm" onClick={() => setConfirm({ kind: 'send', contract: c })} loading={busy}><Send size={14} /> Enviar p/ assinar</Button>
                      )}
                      {(c.status === 'DRAFT' || c.status === 'SENT') && (
                        <Button size="sm" variant="secondary" onClick={() => setConfirm({ kind: 'sign', contract: c })} loading={busy}><CheckCircle2 size={14} /> Baixa manual</Button>
                      )}
                      {c.status === 'DRAFT' && (
                        <button type="button" onClick={() => openEdit(c)} className={cn(iconBtn, 'text-fg-muted hover:bg-surface-hover hover:text-fg')} aria-label="Editar" title="Editar"><Pencil size={15} /></button>
                      )}
                      {c.status === 'DRAFT' && (
                        <button type="button" onClick={() => setConfirm({ kind: 'delete', contract: c })} className={cn(iconBtn, 'text-tone-red-fg hover:bg-tone-red-bg')} aria-label="Excluir" title="Excluir"><Trash2 size={15} /></button>
                      )}
                      {c.status === 'SENT' && (
                        <button type="button" onClick={() => setConfirm({ kind: 'cancel', contract: c })} className={cn(iconBtn, 'text-tone-red-fg hover:bg-tone-red-bg')} aria-label="Cancelar" title="Cancelar contrato"><Ban size={15} /></button>
                      )}
                    </div>
                  )
                },
              },
            ]}
          />
        </div>
      )}

      </>)}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Editar contrato' : 'Novo contrato'}
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>Cancelar</Button>
            <Button onClick={save} loading={saving}>{editingId ? 'Salvar' : 'Criar rascunho'}</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Select
              label="Cliente do CRM (opcional)"
              value={form.customerId}
              onChange={(e) => pickCustomer(e.target.value)}
              options={[{ value: '', label: 'Sem vínculo (preencher à mão)' }, ...customers.map((c) => ({ value: c.id, label: c.name }))]}
            />
          </div>
          <div className="sm:col-span-2"><Input label="Nome / Razão social *" value={form.clientName} error={errors.clientName} onChange={(e) => set('clientName', e.target.value)} /></div>
          <Input label="CPF / CNPJ" value={form.clientDocument} error={errors.clientDocument} onChange={(e) => set('clientDocument', e.target.value)} />
          <Input label="E-mail (recebe o link de assinatura)" type="email" value={form.clientEmail} error={errors.clientEmail} onChange={(e) => set('clientEmail', e.target.value)} />
          <Input label="Telefone / WhatsApp" value={form.clientPhone} error={errors.clientPhone} onChange={(e) => set('clientPhone', e.target.value)} placeholder="(48) 99999-9999" />
          <Input label="Endereço" value={form.clientAddress} error={errors.clientAddress} onChange={(e) => set('clientAddress', e.target.value)} />
          <div className="sm:col-span-2"><Input label="Título do contrato" value={form.title} error={errors.title} onChange={(e) => set('title', e.target.value)} /></div>

          {/* Tabela de serviços */}
          <div className="sm:col-span-2 rounded-xl border border-border bg-background p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-fg flex-1 min-w-[180px]">Serviços contratados (tabela do contrato)</p>
              <Select
                aria-label="Adicionar do catálogo"
                value={catalogPick}
                onChange={(e) => { const it = catalog.find((c) => c.id === e.target.value); if (it) addItem(it) }}
                options={[{ value: '', label: '+ Adicionar do catálogo' }, ...catalog.map((c) => ({ value: c.id, label: `${SERVICE_GROUP_LABEL[c.group]} · ${c.name}` }))]}
              />
              <Button size="sm" variant="secondary" onClick={() => addItem()}><Plus size={14} /> Linha livre</Button>
            </div>
            {form.items.length === 0 ? (
              <p className="text-xs text-fg-muted">Sem itens: o PDF mostra uma linha com a mensalidade e outra com a implantação. Adicione os serviços (MK Arena, MK Core, MK Growth) para detalhar o que está sendo contratado.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {form.items.map((it, i) => (
                  <div key={i} className="grid grid-cols-12 gap-2 items-start">
                    <div className="col-span-12 sm:col-span-3"><Input aria-label="Serviço" placeholder="Serviço" value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} /></div>
                    <div className="col-span-12 sm:col-span-3"><Input aria-label="Descrição" placeholder="Descrição (opcional)" value={it.description} onChange={(e) => setItem(i, { description: e.target.value })} /></div>
                    <div className="col-span-12 sm:col-span-2"><Select aria-label="Natureza" value={it.recurrence} onChange={(e) => setItem(i, { recurrence: e.target.value as ContractItem['recurrence'] })} options={[{ value: 'MONTHLY', label: RECURRENCE_LABEL.MONTHLY }, { value: 'ONE_TIME', label: RECURRENCE_LABEL.ONE_TIME }]} /></div>
                    <div className="col-span-10 sm:col-span-3"><Input aria-label="Valor (R$)" icon={<span className="text-sm">R$</span>} type="number" inputMode="decimal" step="0.01" min="0" placeholder="0,00" className="text-right tabular-nums" value={it.value} onChange={(e) => setItem(i, { value: e.target.value })} /></div>
                    <div className="col-span-2 sm:col-span-1 flex justify-end"><button type="button" onClick={() => removeItem(i)} className={cn(iconBtn, 'text-tone-red-fg hover:bg-tone-red-bg')} aria-label="Remover"><X size={15} /></button></div>
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-3 text-xs text-fg-muted">
                  <span>Itens mensais: <strong className="text-fg">{formatCurrency(itemsMonthly)}</strong></span>
                  <span>Itens únicos: <strong className="text-fg">{formatCurrency(itemsOneTime)}</strong></span>
                  {totalsDiffer && <Button size="sm" variant="secondary" onClick={applyTotals}><Calculator size={14} /> Usar estes totais abaixo</Button>}
                </div>
              </div>
            )}
            {errors.items && <p className="text-xs text-tone-red-fg">{errors.items}</p>}
          </div>

          <Input label="Valor mensal (R$)" type="number" step="0.01" min="0" value={form.monthlyValue} error={errors.monthlyValue} onChange={(e) => set('monthlyValue', e.target.value)} />
          <Input label="Implantação / serviços únicos (R$)" type="number" step="0.01" min="0" value={form.setupFee} error={errors.setupFee} onChange={(e) => set('setupFee', e.target.value)} />
          <div>
            <Select label="Parcelamento da implantação" value={form.setupFeeInstallments} onChange={(e) => set('setupFeeInstallments', e.target.value)} options={INSTALLMENT_OPTIONS} />
            {installmentLabel(Number(form.setupFee) || 0, Number(form.setupFeeInstallments) || 1) && <p className="text-xs text-fg-muted mt-1">{installmentLabel(Number(form.setupFee) || 0, Number(form.setupFeeInstallments) || 1)}, a primeira na assinatura</p>}
          </div>
          <Input label="Dia de pagamento" type="number" min={1} max={31} value={form.paymentDay} error={errors.paymentDay} onChange={(e) => set('paymentDay', e.target.value)} placeholder="Ex.: 10" />
          <Input label="Vigência (meses)" type="number" min={0} value={form.durationMonths} error={errors.durationMonths} onChange={(e) => set('durationMonths', e.target.value)} />
          <Input label="Início" type="date" value={form.startDate} error={errors.startDate} onChange={(e) => set('startDate', e.target.value)} />
          <div className="sm:col-span-2"><Textarea label="Objeto do contrato" rows={2} value={form.serviceObject} error={errors.serviceObject} onChange={(e) => set('serviceObject', e.target.value)} placeholder="Deixe vazio para usar o texto padrão (plataforma ArenaHub)" /></div>
          <div className="sm:col-span-2"><Textarea label="Cláusulas (opcional, substitui o modelo padrão)" rows={6} className="font-mono text-xs" value={form.bodyText} error={errors.bodyText} onChange={(e) => set('bodyText', e.target.value)} placeholder="Separe as cláusulas com uma linha em branco. Vazio = cláusulas padrão." /></div>
          <div className="sm:col-span-2"><Textarea label="Observações internas (não vão para o PDF)" rows={2} value={form.notes} error={errors.notes} onChange={(e) => set('notes', e.target.value)} /></div>
        </div>
      </Modal>

      <SignedContractModal contract={attaching} customers={customers} onClose={() => setAttaching(null)} onDone={() => void load()} />

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={doConfirm}
        loading={!!confirm && busyId === confirm.contract.id}
        title={confirm ? confirmText[confirm.kind].title : ''}
        message={confirm ? confirmText[confirm.kind].message : ''}
        confirmLabel={confirm ? confirmText[confirm.kind].label : ''}
      />
    </>
  )
}
