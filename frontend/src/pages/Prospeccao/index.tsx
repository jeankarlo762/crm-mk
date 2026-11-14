import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Search, Sparkles, Target, Plus, X, Check, Upload, AlertTriangle, ChevronLeft, ChevronRight, MapPinned, Kanban, Table2,
} from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Spinner } from '../../components/ui/Spinner'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { SearchInput } from '../../components/ui/SearchInput'
import { Segmented } from '../../components/ui/Segmented'
import { cn } from '../../utils/cn'
import { errMsg } from '../../utils/apiError'
import * as leadApi from '../../api/lead.api'
import type { Lead, Nicho, StatusContato, StatusSite, ImportLeadRow, Responsavel, Quota, BuscaRecente, DecisionFilter, ProgressFilter } from '../../api/lead.api'
import { SITE_OPTIONS, SITE_FILTER_DEFAULT, EMPTY_FILTERS, ORDEM_LABEL, compareByOrdem, normalizeSearch, inputClass, selectClass, decisionOf, progressOf, DECISION_OPTIONS, PROGRESS_OPTIONS, type Filters, type Ordem } from './parts/shared'
import { ConsumoPanel } from './parts/ConsumoPanel'
import { ExportMenu } from './parts/ExportMenu'
import { DuplicatesButton, DuplicatesModal } from './parts/DuplicatesModal'
import { LeadsKanban } from './parts/LeadsKanban'
import { LeadsFilterBar } from './parts/LeadsFilterBar'
import { LeadsTable } from './parts/LeadsTable'
import { LeadDrawer } from './parts/LeadDrawer'
import { BulkActionBar } from './parts/BulkActionBar'

function diasLabel(d: number): string {
  return d === 0 ? 'hoje' : d === 1 ? 'há 1 dia' : `há ${d} dias`
}

type PreviewRow = ImportLeadRow & { include: boolean }

// Prévia da planilha importada — lista editável antes de confirmar. Linhas
// com problema (sem nome da arena ou WhatsApp) vêm desmarcadas por padrão,
// mas o usuário pode corrigir o campo na hora e marcar pra incluir.
function ImportPreviewModal({
  open, rows, totalRows, truncated, onClose, onConfirm, confirming,
}: {
  open: boolean
  rows: PreviewRow[]
  totalRows: number
  truncated: boolean
  onClose: () => void
  onConfirm: (rows: PreviewRow[]) => void
  confirming: boolean
}) {
  const [edited, setEdited] = useState<PreviewRow[]>(rows)

  useEffect(() => { setEdited(rows) }, [rows])

  function updateRow(idx: number, patch: Partial<PreviewRow>) {
    setEdited((prev) => prev.map((r, i) => {
      if (i !== idx) return r
      const next = { ...r, ...patch }
      const warnings: string[] = []
      if (!next.arenaName.trim()) warnings.push('Nome não encontrado')
      if (!next.whatsapp.trim()) warnings.push('WhatsApp não encontrado')
      return { ...next, warnings }
    }))
  }

  const includedCount = edited.filter((r) => r.include).length

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Importar planilha de leads"
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={confirming}>Cancelar</Button>
          <Button onClick={() => onConfirm(edited)} loading={confirming} disabled={includedCount === 0}>
            Importar {includedCount} contato(s)
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-xs text-fg-muted">
          {totalRows} linha(s) encontrada(s){truncated ? ' (limitado às primeiras 5000)' : ''}. Linhas com aviso vêm
          desmarcadas — corrija o campo ou desmarque a linha pra pular na importação. Duplicados por WhatsApp (já
          cadastrados, ou repetidos na própria planilha) são ignorados automaticamente.
        </p>

        <div className="max-h-[55vh] overflow-auto border border-border rounded-xl">
          <table className="w-full">
            <thead className="sticky top-0 bg-background">
              <tr>
                {['', 'Negócio', 'WhatsApp', 'Cidade/UF', 'Contato', ''].map((h) => (
                  <th key={h} className="text-left px-2 py-2.5 text-[11px] uppercase tracking-wider italic font-semibold text-fg-muted border-b border-border">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {edited.map((row, i) => (
                <tr key={i} className="border-t border-border hover:bg-surface-hover">
                  <td className="px-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={row.include}
                      onChange={(e) => updateRow(i, { include: e.target.checked })}
                      className="w-4 h-4 rounded accent-primary-500"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      value={row.arenaName}
                      onChange={(e) => updateRow(i, { arenaName: e.target.value })}
                      className="w-40 min-h-[32px] rounded-lg border border-border bg-surface px-2 py-1 text-xs text-fg focus:border-primary-500 outline-none"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      value={row.whatsapp}
                      onChange={(e) => updateRow(i, { whatsapp: e.target.value })}
                      className="w-32 min-h-[32px] rounded-lg border border-border bg-surface px-2 py-1 text-xs text-fg focus:border-primary-500 outline-none"
                    />
                  </td>
                  <td className="px-2 py-1.5 text-xs text-fg-muted whitespace-nowrap">
                    {[row.city, row.state].filter(Boolean).join(' - ') || '—'}
                  </td>
                  <td className="px-2 py-1.5 text-xs text-fg-muted max-w-[140px] truncate" title={row.contactName ?? ''}>
                    {row.contactName ?? '—'}
                  </td>
                  <td className="px-2 py-1.5">
                    {row.warnings.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-tone-amber-fg" title={row.warnings.join(', ')}>
                        <AlertTriangle size={11} /> {row.warnings.join(', ')}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  )
}

export default function ProspeccaoPage() {
  const navigate = useNavigate()
  const [nichos, setNichos] = useState<Nicho[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [loadingNichos, setLoadingNichos] = useState(true)
  const [leads, setLeads] = useState<Lead[]>([])
  const [loadingLeads, setLoadingLeads] = useState(false)

  const [creating, setCreating] = useState(false)
  const [newNome, setNewNome] = useState('')
  const [deletingNicho, setDeletingNicho] = useState<Nicho | null>(null)

  const [cidades, setCidades] = useState('')
  // País da busca: lembra a última escolha neste navegador (só conveniência; sem armazenamento, volta para Brasil).
  const [pais, setPaisState] = useState<leadApi.Pais>(() => {
    try { const v = localStorage.getItem('prospeccao.pais'); return v === 'PT' ? 'PT' : 'BR' } catch { return 'BR' }
  })
  const setPais = (v: leadApi.Pais) => { setPaisState(v); try { localStorage.setItem('prospeccao.pais', v) } catch { /* sem armazenamento */ } }
  const [buscando, setBuscando] = useState(false)
  const [siteFilter, setSiteFilter] = useState<StatusSite[]>(SITE_FILTER_DEFAULT)
  const [decisionFilter, setDecisionFilter] = useState<DecisionFilter[]>([]) // vazio = todas as decisões
  const [progressFilter, setProgressFilter] = useState<ProgressFilter[]>([]) // vazio = todos os andamentos
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [ordem, setOrdem] = useState<Ordem>('prioridade')
  const [enriquecendo, setEnriquecendo] = useState(false)
  const [resumoBusca, setResumoBusca] = useState<{ encontrados: number; details: leadApi.DetailsResumo } | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deletingLead, setDeletingLead] = useState<Lead | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const [quota, setQuota] = useState<Quota | null>(null)
  const [repetidas, setRepetidas] = useState<BuscaRecente[] | null>(null)
  const [applyingBulk, setApplyingBulk] = useState(false)
  const [drawer, setDrawer] = useState<{ id: string; focusNotes: boolean } | null>(null)
  const [exporting, setExporting] = useState<'csv' | 'xlsx' | null>(null)
  const [importing, setImporting] = useState(false)
  const [confirmingImport, setConfirmingImport] = useState(false)
  const [preview, setPreview] = useState<{ rows: PreviewRow[]; totalRows: number; truncated: boolean } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Layout: tabela ou quadro (kanban por status de contato). A escolha fica salva no navegador.
  const [view, setViewState] = useState<'tabela' | 'kanban'>(() => {
    try { return localStorage.getItem('prospeccao.view') === 'kanban' ? 'kanban' : 'tabela' } catch { return 'tabela' }
  })
  function setView(v: 'tabela' | 'kanban') {
    setViewState(v)
    try { localStorage.setItem('prospeccao.view', v) } catch { /* sem storage: vale só nesta sessão */ }
  }
  function loadQuota() {
    leadApi.getQuota().then(setQuota).catch(() => {})
  }

  useEffect(() => {
    loadQuota()
    leadApi.listNichos()
      .then((list) => { setNichos(list); setActiveId(list[0]?.id ?? null) })
      .catch(() => toast.error('Erro ao carregar as abas'))
      .finally(() => setLoadingNichos(false))
  }, [])

  async function loadLeads(nichoId: string) {
    setLoadingLeads(true)
    try {
      setLeads(await leadApi.listLeads(nichoId))
    } catch {
      toast.error('Erro ao carregar os leads')
    } finally {
      setLoadingLeads(false)
    }
  }

  useEffect(() => {
    setSiteFilter(SITE_FILTER_DEFAULT)
    setDecisionFilter([])
    setProgressFilter([])
    setFilters(EMPTY_FILTERS)
    setDrawer(null)
    if (activeId) loadLeads(activeId)
    else setLeads([])
  }, [activeId])

  const active = nichos.find((n) => n.id === activeId) ?? null

  async function handleCreateNicho() {
    const nome = newNome.trim()
    if (!nome) return
    try {
      const nicho = await leadApi.createNicho(nome)
      setNichos((prev) => [...prev, nicho])
      setActiveId(nicho.id)
      setNewNome('')
      setCreating(false)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao criar a aba')
    }
  }

  async function confirmDeleteNicho() {
    if (!deletingNicho) return
    try {
      await leadApi.deleteNicho(deletingNicho.id)
      const rest = nichos.filter((n) => n.id !== deletingNicho.id)
      setNichos(rest)
      if (activeId === deletingNicho.id) setActiveId(rest[0]?.id ?? null)
      toast.success('Aba apagada')
      setDeletingNicho(null)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao apagar a aba')
    }
  }

  // Antes de gastar cota, avisa se nicho+cidade já foi buscado nos últimos 7 dias.
  // Classificação/enriquecimento rodam em segundo plano: refaz o fetch a cada 5s (por ~2 min)
  // pra os cards atualizarem sozinhos, sem spinner.
  function startPolling(nichoId: string) {
    if (pollRef.current) clearInterval(pollRef.current)
    let ticks = 0
    pollRef.current = setInterval(async () => {
      ticks += 1
      try { setLeads(await leadApi.listLeads(nichoId)) } catch { /* tenta de novo no próximo ciclo */ }
      if (ticks >= 24 && pollRef.current) { clearInterval(pollRef.current); pollRef.current = null }
    }, 5000)
  }
  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current) }, [])
  useEffect(() => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null } }, [activeId])

  const [preenchendoUf, setPreenchendoUf] = useState(false)
  async function handlePreencherEstados() {
    setPreenchendoUf(true)
    try {
      const r = await leadApi.preencherEstados()
      toast.success(r.scanned === 0 ? 'Todos os prospects já têm estado' : `Estado preenchido em ${r.filled} de ${r.scanned} prospect(s)${r.unresolved ? ` · ${r.unresolved} sem resposta (cidade com nome repetido ou desconhecida)` : ''}`)
      if (activeId) await loadLeads(activeId)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao preencher os estados')
    } finally {
      setPreenchendoUf(false)
    }
  }

  async function handleEnriquecer() {
    if (!active) return
    setEnriquecendo(true)
    try {
      const r = await leadApi.enriquecerNicho(active.id)
      if (r.details) setResumoBusca((prev) => ({ encontrados: prev?.encontrados ?? 0, details: r.details as leadApi.DetailsResumo }))
      toast.success(r.buscaConfigurada
        ? `Enriquecendo ${r.enfileirados} lead(s) em segundo plano${r.details ? ` · ${r.details.selecionados} priorizado(s) para telefone/site (Google Details)${r.details.aguardando ? `, ${r.details.aguardando} aguardando` : ''}` : ''}`
        : 'Reverificando sites (busca web desligada: Tavily desativado ou sem TAVILY_API_KEY)')
      startPolling(active.id)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao enriquecer')
    } finally {
      setEnriquecendo(false)
    }
  }

  async function handleBuscar() {
    if (!active || !cidades.trim()) return
    setBuscando(true)
    try {
      const recentes = await leadApi.buscasRecentes(active.id, cidades, pais)
      if (recentes.length > 0) { setRepetidas(recentes); setBuscando(false); return }
    } catch {
      // se a checagem falhar, segue com a busca normal
    }
    await executarBusca()
  }

  async function executarBusca() {
    if (!active) return
    setRepetidas(null)
    setBuscando(true)
    try {
      const r = await leadApi.buscarLeads(active.id, cidades, pais)
      toast.success(`${r.novos} novo(s) lead(s) · ${r.duplicados} já existiam (${r.atualizados} atualizado(s) com dados do Google)`)
      setResumoBusca(r.details ? { encontrados: r.encontrados, details: r.details } : null)
      await loadLeads(active.id)
      startPolling(active.id)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro na busca')
    } finally {
      loadQuota()
      setBuscando(false)
    }
  }

  async function handleLeadUpdate(lead: Lead, data: Parameters<typeof leadApi.updateLead>[1]) {
    setUpdatingId(lead.id)
    try {
      const updated = await leadApi.updateLead(lead.id, data)
      setLeads((prev) => prev.map((l) => (l.id === updated.id ? updated : l)))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao atualizar o lead')
    } finally {
      setUpdatingId(null)
    }
  }

  async function handleReverificar(lead: Lead) {
    try {
      await leadApi.reverificarLead(lead.id)
      toast.success('Reverificando em segundo plano. Atualize a lista em instantes.')
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao reverificar')
    }
  }

  // Aplica status ou responsável nos selecionados. NÃO limpa a seleção: dá pra aplicar
  // um e depois o outro no mesmo grupo.
  async function convertLead(lead: Lead) {
    if (lead.convertedLeadId) {
      navigate(`/leads?open=${lead.convertedLeadId}`)
      return
    }
    try {
      const r = await leadApi.convertProspect(lead.id)
      toast.success(r.created ? `Lead "${r.name}" criado no funil` : 'Esse prospect já estava no funil')
      if (activeId) await loadLeads(activeId)
      navigate(`/leads?open=${r.leadId}`)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível converter em lead')
    }
  }

  // Kanban: soltar o card em outra coluna muda o status de contato. Otimista: volta se a API falhar.
  async function moveToStatus(lead: Lead, status: StatusContato) {
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, status } : l)))
    setUpdatingId(lead.id)
    try {
      const updated = await leadApi.updateLead(lead.id, { status })
      setLeads((prev) => prev.map((l) => (l.id === updated.id ? updated : l)))
    } catch (err) {
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, status: lead.status } : l)))
      toast.error(errMsg(err) ?? 'Erro ao atualizar o lead')
    } finally {
      setUpdatingId(null)
    }
  }

  async function applyBulk(kind: 'status' | 'responsavel', value: StatusContato | Responsavel | null) {
    if (selected.size === 0 || !active) return
    setApplyingBulk(true)
    try {
      const ids = [...selected]
      const r = kind === 'status'
        ? await leadApi.bulkUpdateStatus(ids, value as StatusContato)
        : await leadApi.bulkUpdateResponsavel(ids, value as Responsavel | null)
      toast.success(`${r.updated} lead(s) atualizado(s)`)
      await loadLeads(active.id)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao aplicar em massa')
    } finally {
      setApplyingBulk(false)
    }
  }

  // Leva pra Campanha os leads selecionados (até 5000), guardados no sessionStorage porque não cabem na URL.
  // Os filtros atuais seguem na URL só como contexto (nicho/estado/cidade/status).
  function openCampaign() {
    const params = new URLSearchParams()
    try { sessionStorage.setItem('campanha:leadIds', JSON.stringify([...selected].slice(0, 5000))) } catch { /* sem storage: abre sem a seleção */ }
    params.set('selecionados', String(Math.min(selected.size, 5000)))
    if (activeId) params.set('nichoId', activeId)
    if (filters.pais) params.set('pais', filters.pais)
    if (filters.estado) params.set('estado', filters.estado)
    if (filters.cidade) params.set('cidade', filters.cidade)
    if (filters.contato) params.set('status', filters.contato)
    navigate(`/campanhas?${params.toString()}`)
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setImporting(true)
    try {
      const result = await leadApi.importLeadsPreview(file)
      setPreview({
        totalRows: result.totalRows,
        truncated: result.truncated,
        rows: result.rows.map((r) => ({ ...r, include: r.warnings.length === 0 })),
      })
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao ler a planilha')
    } finally {
      setImporting(false)
    }
  }

  async function handleConfirmImport(rows: PreviewRow[]) {
    if (!active) return
    const toImport = rows.filter((r) => r.include && r.arenaName.trim() && r.whatsapp.trim())
    if (toImport.length === 0) { toast.error('Nenhuma linha válida marcada'); return }
    setConfirmingImport(true)
    try {
      const result = await leadApi.importLeads(active.id, toImport)
      toast.success(`${result.created} lead(s) importado(s)${result.skipped > 0 ? ` (${result.skipped} duplicado(s) pulado(s))` : ''}`)
      setPreview(null)
      await loadLeads(active.id)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao importar')
    } finally {
      setConfirmingImport(false)
    }
  }

  async function handleExport(format: 'csv' | 'xlsx') {
    if (!active) return
    setExporting(format)
    try {
      await leadApi.exportLeads(active.id, format, {
        statusSite: siteFilter.length < SITE_OPTIONS.length ? siteFilter : undefined,
        status: filters.contato || undefined,
        cidade: filters.cidade || undefined,
        estado: filters.estado || undefined,
        pais: filters.pais || undefined,
        avaliacaoMin: filters.notaMin !== '' ? Number(filters.notaMin) : undefined,
        numAvaliacoesMin: filters.avalMin !== '' ? Number(filters.avalMin) : undefined,
        numAvaliacoesMax: filters.avalMax !== '' ? Number(filters.avalMax) : undefined,
        responsavel: filters.responsavel || undefined,
        somenteCelular: filters.soCelular || undefined,
        decisao: decisionFilter.length ? decisionFilter : undefined,
        andamento: progressFilter.length ? progressFilter : undefined,
      })
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao exportar')
    } finally {
      setExporting(null)
    }
  }

  // Com um país escolhido, estados e cidades mostram só os dele; com um estado, as cidades só as dele.
  const doPais = useMemo(() => leads.filter((l) => !filters.pais || (l.country ?? 'BR') === filters.pais), [leads, filters.pais])
  const estadosDisponiveis = useMemo(
    () => [...new Set(doPais.map((l) => l.state).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [doPais],
  )
  const cidadesDisponiveis = useMemo(
    () => [...new Set(doPais.filter((l) => !filters.estado || l.state === filters.estado).map((l) => l.city).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [doPais, filters.estado],
  )

  // Filtros secundários (tudo menos a presença digital): base dos contadores dos chips.
  const baseFiltered = useMemo(
    () => leads.filter((l) =>
      (!filters.contato || l.status === filters.contato) && (!filters.pais || (l.country ?? 'BR') === filters.pais) &&
      (!filters.estado || l.state === filters.estado) && (!filters.cidade || l.city === filters.cidade) &&
      (!filters.responsavel || (filters.responsavel === 'nenhum' ? !l.responsavel : l.responsavel === filters.responsavel)) &&
      (!filters.soCelular || l.phoneMobile === true) &&
      (filters.notaMin === '' || (l.avaliacao != null && l.avaliacao >= Number(filters.notaMin))) &&
      (filters.avalMin === '' || (l.numAvaliacoes != null && l.numAvaliacoes >= Number(filters.avalMin))) &&
      (filters.avalMax === '' || (l.numAvaliacoes != null && l.numAvaliacoes <= Number(filters.avalMax)))),
    [leads, filters],
  )

  const counts = useMemo(() => {
    const c = Object.fromEntries(SITE_OPTIONS.map((s) => [s, 0])) as Record<StatusSite, number>
    for (const l of baseFiltered) c[l.statusSite] += 1
    return c
  }, [baseFiltered])

  // Contadores de decisão e andamento (eixos separados), cada um respeitando o outro filtro e os filtros secundários.
  const decisionCounts = useMemo(() => {
    const c = Object.fromEntries(DECISION_OPTIONS.map((d) => [d, 0])) as Record<DecisionFilter, number>
    for (const l of baseFiltered) if (siteFilter.includes(l.statusSite) && (!progressFilter.length || progressFilter.includes(progressOf(l)))) c[decisionOf(l)] += 1
    return c
  }, [baseFiltered, siteFilter, progressFilter])
  const progressCounts = useMemo(() => {
    const c = Object.fromEntries(PROGRESS_OPTIONS.map((d) => [d, 0])) as Record<ProgressFilter, number>
    for (const l of baseFiltered) if (siteFilter.includes(l.statusSite) && (!decisionFilter.length || decisionFilter.includes(decisionOf(l)))) c[progressOf(l)] += 1
    return c
  }, [baseFiltered, siteFilter, decisionFilter])

  const filtered = useMemo(
    () => baseFiltered
      .filter((l) => siteFilter.includes(l.statusSite) && (!decisionFilter.length || decisionFilter.includes(decisionOf(l))) && (!progressFilter.length || progressFilter.includes(progressOf(l))))
      .sort((a, b) => compareByOrdem(ordem, a, b)),
    [baseFiltered, siteFilter, decisionFilter, progressFilter, ordem],
  )

  // Busca por nome (client-side, sem acento/caixa). Não mexe na seleção: leads marcados e ocultos continuam marcados.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 200)
    return () => clearTimeout(t)
  }, [searchInput])
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const searchQ = normalizeSearch(search.trim())
  const visible = useMemo(
    () => (searchQ ? filtered.filter((l) => normalizeSearch(l.arenaName).includes(searchQ)) : filtered),
    [filtered, searchQ],
  )

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pageLeads = useMemo(
    () => visible.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [visible, currentPage, pageSize],
  )

  // Filtro, aba ou tamanho de página novos voltam pra primeira página.
  useEffect(() => { setPage(1) }, [siteFilter, decisionFilter, progressFilter, filters, activeId, pageSize, searchQ])

  // Seleção vale só pro conjunto filtrado atual: mudar filtro ou aba limpa, pra nunca
  // excluir um lead que o usuário não está vendo.
  useEffect(() => { setSelected(new Set()) }, [siteFilter, decisionFilter, progressFilter, filters, activeId])

  const pageAllSelected = pageLeads.length > 0 && pageLeads.every((l) => selected.has(l.id))
  const allFilteredSelected = filtered.length > 0 && filtered.every((l) => selected.has(l.id))

  function toggleLead(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function togglePage() {
    setSelected((prev) => {
      const next = new Set(prev)
      if (pageAllSelected) pageLeads.forEach((l) => next.delete(l.id))
      else pageLeads.forEach((l) => next.add(l.id))
      return next
    })
  }

  async function confirmDelete() {
    const ids = deletingLead ? [deletingLead.id] : [...selected]
    setDeleting(true)
    try {
      const count = await leadApi.deleteLeads(ids)
      const gone = new Set(ids)
      setLeads((prev) => prev.filter((l) => !gone.has(l.id)))
      setSelected((prev) => new Set([...prev].filter((id) => !gone.has(id))))
      setConfirmingDelete(false)
      setDeletingLead(null)
      if (drawer && gone.has(drawer.id)) setDrawer(null)
      toast.success(`${count} lead(s) excluído(s)`)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao excluir os leads')
    } finally {
      setDeleting(false)
    }
  }

  async function saveNotes(lead: Lead, text: string) {
    await handleLeadUpdate(lead, { notes: text })
  }

  const [dupOpen, setDupOpen] = useState(false)

  const drawerLead = drawer ? leads.find((l) => l.id === drawer.id) ?? null : null
  const quotaHigh = quota?.limite ? quota.usadas >= quota.limite * 0.9 : false

  const loadingBlock = (
    <div className="flex items-center justify-center py-16 gap-3">
      <Spinner size="md" className="text-primary-500" />
      <span className="text-sm text-fg-muted">Carregando leads...</span>
    </div>
  )

  // Barra da lista: busca por nome, ordem, contagem e o seletor Tabela/Kanban.
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2.5">
      <div className="relative flex-1 min-w-[200px] max-w-sm">
        <SearchInput
          ref={searchRef}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') setSearchInput('') }}
          placeholder="Buscar empresa..."
          aria-label="Buscar empresa pelo nome"
          className="min-h-[40px] pr-10 [&::-webkit-search-cancel-button]:hidden"
        />
        {searchInput && (
          <button type="button" onClick={() => { setSearchInput(''); setSearch(''); searchRef.current?.focus() }} aria-label="Limpar busca" className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-md text-fg-muted hover:text-fg hover:bg-surface-hover">
            <X size={14} />
          </button>
        )}
      </div>
      <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} className={selectClass} aria-label="Ordenar por">
        {(Object.keys(ORDEM_LABEL) as Ordem[]).map((o) => <option key={o} value={o}>Ordem: {ORDEM_LABEL[o]}</option>)}
      </select>
      {searchQ && <span className="text-[13px] text-fg-muted tabular-nums whitespace-nowrap"><strong className="font-semibold text-fg">{visible.length}</strong> de {filtered.length} leads</span>}
      <Segmented
        className="ml-auto"
        size="sm"
        ariaLabel="Layout"
        value={view}
        onChange={setView}
        options={[
          { value: 'tabela', label: <><Table2 size={14} />Tabela</> },
          { value: 'kanban', label: <><Kanban size={14} />Kanban</> },
        ]}
      />
    </div>
  )

  return (
    <>
    <PageHeader
      title="Prospecção"
      subtitle="Busque negócios por nicho e cidade e veja quem precisa de um site"
      action={
        <>
          <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleFileChange} />
          {quota && (
            <span className={cn('hidden sm:inline-flex items-center text-xs tabular-nums mr-1', quotaHigh ? 'text-tone-red-fg font-semibold' : 'text-fg-muted')}>
              {quota.limite != null ? `${quota.usadas.toLocaleString('pt-BR')} de ${quota.limite.toLocaleString('pt-BR')} buscas este mês` : `${quota.usadas.toLocaleString('pt-BR')} buscas este mês · orçamento não configurado`}
            </span>
          )}
          <ConsumoPanel />
          <Button variant="secondary" onClick={() => fileInputRef.current?.click()} loading={importing} disabled={!active}>
            {!importing && <Upload size={16} />} Importar
          </Button>
          <DuplicatesButton onClick={() => setDupOpen(true)} />
          <ExportMenu exporting={exporting} disabled={!active || leads.length === 0} onExport={handleExport} />
        </>
      }
    />
      <div className={cn('flex flex-col gap-5', selected.size > 0 && 'pb-56 sm:pb-36 lg:pb-24')}>
        {/* Abas por nicho: sublinhado vermelho na ativa; o X apaga a aba. */}
        <div role="tablist" aria-label="Nichos" className="flex flex-wrap items-center gap-1 border-b border-border">
          {loadingNichos ? <span className="px-3.5 min-h-[44px] flex items-center"><Spinner size="sm" className="text-primary-500" /></span> : nichos.map((n) => {
            const on = n.id === activeId
            return (
              <div
                key={n.id}
                className={cn('group inline-flex items-center -mb-px border-b-2 transition-colors',
                  on ? 'border-primary-500 text-fg' : 'border-transparent text-fg-muted hover:text-fg')}
              >
                <button type="button" role="tab" aria-selected={on} onClick={() => setActiveId(n.id)} className="min-h-[44px] pl-3.5 pr-1 text-sm italic font-semibold whitespace-nowrap">{n.nome}</button>
                <button
                  type="button"
                  onClick={() => setDeletingNicho(n)}
                  className="w-8 h-8 mr-1 inline-flex items-center justify-center rounded-md text-fg-muted opacity-50 hover:opacity-100 group-hover:opacity-100 hover:bg-surface-hover hover:text-fg focus-visible:opacity-100 transition-opacity"
                  title="Apagar aba"
                  aria-label={`Apagar aba ${n.nome}`}
                >
                  <X size={13} />
                </button>
              </div>
            )
          })}
          {creating ? (
            <form onSubmit={(e) => { e.preventDefault(); handleCreateNicho() }} className="inline-flex items-center gap-1.5 py-1">
              <input
                autoFocus
                value={newNome}
                onChange={(e) => setNewNome(e.target.value)}
                placeholder="Nome do nicho"
                maxLength={80}
                aria-label="Nome do nicho"
                className="min-h-[36px] text-sm rounded-lg border border-border bg-surface text-fg placeholder:text-fg-muted/70 px-3 outline-none focus:border-primary-500 focus:ring-2 focus:ring-orange-400/30"
              />
              <button type="submit" className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-primary-500 hover:bg-primary-600 text-white" title="Criar aba" aria-label="Criar aba"><Check size={15} /></button>
              <button type="button" onClick={() => { setCreating(false); setNewNome('') }} className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-fg-muted hover:text-fg hover:bg-surface-hover" title="Cancelar" aria-label="Cancelar"><X size={15} /></button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-sm italic font-semibold text-fg-muted hover:text-fg"
            >
              <Plus size={15} /> Nova aba
            </button>
          )}
        </div>

        {!active ? (
          !loadingNichos && (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-fg-muted bg-surface border border-border rounded-xl shadow-card dark:shadow-none">
              <Target size={40} className="opacity-40" />
              <p className="text-sm text-center px-4">Crie uma aba com o nicho que você quer prospectar, por exemplo "Clínica de Estética".</p>
            </div>
          )
        ) : (
          <>
            <form onSubmit={(e) => { e.preventDefault(); handleBuscar() }} className="flex flex-col gap-3.5 p-[18px] bg-surface border border-border rounded-xl shadow-card dark:shadow-none">
              <div className="flex flex-wrap items-end gap-2.5">
                <div className="flex flex-col gap-1.5 flex-[1_1_200px] min-w-0">
                  <span className="text-xs font-semibold text-fg-muted">Nicho</span>
                  <span className="min-h-[44px] flex items-center px-3 rounded-lg border border-border bg-background text-sm text-fg truncate">{active.nome}</span>
                </div>
                <label className="flex flex-col gap-1.5 flex-[0_1_160px] min-w-0 text-xs font-semibold text-fg-muted">
                  País
                  <select value={pais} onChange={(e) => setPais(e.target.value as leadApi.Pais)} className={cn(inputClass, 'bg-background font-normal')} aria-label="País da busca">
                    {leadApi.PAISES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 flex-[3_1_320px] min-w-0 text-xs font-semibold text-fg-muted">
                  Cidades
                  <input
                    value={cidades}
                    onChange={(e) => setCidades(e.target.value)}
                    placeholder={`Cidades separadas por vírgula. Ex: ${leadApi.PAISES.find((p) => p.value === pais)?.exemploCidades}`}
                    className={cn(inputClass, 'bg-background font-normal')}
                  />
                </label>
                <Button type="submit" className="min-h-[44px] px-5" loading={buscando} disabled={!cidades.trim()}>
                  {!buscando && <Search size={16} />}{buscando ? 'Buscando...' : 'Buscar'}
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-3.5 border-t border-border">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleEnriquecer}
                  disabled={enriquecendo || leads.length === 0}
                  title="Retoma o enriquecimento (Google Details) dos leads que ficaram aguardando por limite de orçamento"
                >
                  {enriquecendo ? <Spinner size="sm" /> : <Sparkles size={15} />} Retomar enriquecimento
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handlePreencherEstados}
                  disabled={preenchendoUf}
                  title="Descobre a UF dos prospects sem estado pelo endereço do Google ou pela cidade (tabela do IBGE)"
                >
                  {preenchendoUf ? <Spinner size="sm" /> : <MapPinned size={15} />} Preencher estados
                </Button>
              </div>
            </form>

            {resumoBusca && (() => {
              const d = resumoBusca.details
              const quando = d.motivoEspera === 'SALDO'
                ? d.retomarEm ? `Retomam quando o orçamento renovar, em ${new Date(d.retomarEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.` : 'Retomam quando o orçamento do Google Details for liberado (verifique a configuração).'
                : 'Podem ser retomados agora em "Retomar enriquecimento".'
              return (
                <div role="status" className="rounded-xl border border-border bg-surface shadow-card dark:shadow-none px-4 py-3.5 text-sm text-fg">
                  <p>
                    <strong className="font-semibold">{resumoBusca.encontrados}</strong> descoberto(s) · <strong className="font-semibold">{d.selecionados}</strong> enriquecido(s) nesta execução (telefone, site e avaliações via Google Details)
                    {d.aguardando > 0 && <> · <strong className="font-semibold">{d.aguardando}</strong> aguardando Details por limite de {d.motivoEspera === 'SALDO' ? 'orçamento' : 'lote da execução'}</>}
                  </p>
                  {d.aguardando > 0 && <p className="text-[13px] text-fg-muted mt-1">{quando} Sem Details, o lead fica "sem decisão" e não consome busca web nem Instagram.</p>}
                </div>
              )
            })()}

            <LeadsFilterBar
              siteFilter={siteFilter}
              onSiteFilter={setSiteFilter}
              decisionFilter={decisionFilter}
              onDecisionFilter={setDecisionFilter}
              progressFilter={progressFilter}
              onProgressFilter={setProgressFilter}
              decisionCounts={decisionCounts}
              progressCounts={progressCounts}
              counts={counts}
              total={leads.length}
              filters={filters}
              onFilters={setFilters}
              estados={estadosDisponiveis}
              cidades={cidadesDisponiveis}
              shown={filtered.length}
              pageSize={pageSize}
              onPageSize={setPageSize}
            />

            {view === 'kanban' ? (
              <>
                <div className="bg-surface border border-border rounded-xl shadow-card dark:shadow-none p-4">{toolbar}</div>
                {loadingLeads ? loadingBlock : (
                  <LeadsKanban
                    leads={visible}
                    query={search}
                    selected={selected}
                    updatingId={updatingId}
                    onToggle={toggleLead}
                    onOpen={(lead, focusNotes = false) => setDrawer({ id: lead.id, focusNotes })}
                    onMove={moveToStatus}
                  />
                )}
              </>
            ) : (
            <div className="bg-surface rounded-xl border border-border shadow-card dark:shadow-none overflow-hidden">
              <div className="p-4 border-b border-border">{toolbar}</div>
              {loadingLeads ? loadingBlock : visible.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3 text-fg-muted">
                  <Target size={40} className="opacity-40" />
                  <p className="text-sm text-center px-4">{searchQ && filtered.length ? `Nenhuma empresa encontrada para '${search.trim()}'` : leads.length ? 'Nenhum lead com esses filtros. Ajuste os chips ou limpe os filtros.' : 'Nenhum lead nessa aba ainda. Busque por uma ou mais cidades.'}</p>
                </div>
              ) : (
                <LeadsTable
                  leads={pageLeads}
                  query={search}
                  selected={selected}
                  pageAllSelected={pageAllSelected}
                  onToggle={toggleLead}
                  onTogglePage={togglePage}
                  updatingId={updatingId}
                  onContato={(lead, status) => handleLeadUpdate(lead, { status })}
                  onResponsavel={(lead, r) => handleLeadUpdate(lead, { responsavel: r })}
                  onOpen={(lead, focusNotes = false) => setDrawer({ id: lead.id, focusNotes })}
                  onReverificar={handleReverificar}
                  onDelete={setDeletingLead}
                />
              )}
              {!loadingLeads && visible.length > pageSize && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-border">
                  <p className="text-[13px] text-fg-muted tabular-nums">
                    Mostrando {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, visible.length)} de <strong className="font-semibold text-fg">{visible.length}</strong> · Página {currentPage} de {totalPages}
                  </p>
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1}>
                      <ChevronLeft size={14} /> Anterior
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setPage(currentPage + 1)} disabled={currentPage >= totalPages}>
                      Próxima <ChevronRight size={14} />
                    </Button>
                  </div>
                </div>
              )}
            </div>
            )}
          </>
        )}
      </div>

      <BulkActionBar
        count={selected.size}
        total={filtered.length}
        allSelected={allFilteredSelected}
        busy={applyingBulk}
        onSelectAll={() => setSelected(new Set(filtered.map((l) => l.id)))}
        onClear={() => setSelected(new Set())}
        onCampaign={openCampaign}
        onStatus={(s) => applyBulk('status', s)}
        onResponsavel={(r) => applyBulk('responsavel', r)}
        onDelete={() => setConfirmingDelete(true)}
      />

      <LeadDrawer
        lead={drawerLead}
        focusNotes={drawer?.focusNotes ?? false}
        saving={!!drawerLead && updatingId === drawerLead.id}
        onClose={() => setDrawer(null)}
        onSaveNotes={saveNotes}
        onContato={(lead, status) => handleLeadUpdate(lead, { status })}
        onArea={(lead, area) => handleLeadUpdate(lead, { area })}
        onSaveLinks={(lead, data) => handleLeadUpdate(lead, data)}
        onConvert={convertLead}
      />

      <ConfirmDialog
        open={!!deletingNicho}
        title="Apagar aba"
        message={deletingNicho ? `Apagar a aba "${deletingNicho.nome}" e todos os leads dela?` : ''}
        confirmLabel="Apagar"
        onConfirm={confirmDeleteNicho}
        onClose={() => setDeletingNicho(null)}
      />

      <ConfirmDialog
        open={!!repetidas}
        title="Busca repetida"
        message={repetidas && active
          ? `Você já buscou "${active.nome}" em ${repetidas.map((r) => `"${r.cidade}" ${diasLabel(r.diasAtras)}`).join(', ')}. Buscar de novo mesmo assim?`
          : ''}
        confirmLabel="Buscar de novo"
        onConfirm={executarBusca}
        onClose={() => setRepetidas(null)}
      />

      <ConfirmDialog
        open={confirmingDelete || !!deletingLead}
        title="Excluir leads"
        message={deletingLead
          ? `1 lead será excluído: "${deletingLead.arenaName}". Essa ação não pode ser desfeita.`
          : `${selected.size} ${selected.size === 1 ? 'lead será excluído' : 'leads serão excluídos'}. Essa ação não pode ser desfeita.`}
        confirmLabel={deletingLead ? 'Excluir 1 lead' : `Excluir ${selected.size} ${selected.size === 1 ? 'lead' : 'leads'}`}
        loading={deleting}
        onConfirm={confirmDelete}
        onClose={() => { setConfirmingDelete(false); setDeletingLead(null) }}
      />

      <DuplicatesModal open={dupOpen} onClose={() => setDupOpen(false)} onDone={() => { if (activeId) void loadLeads(activeId) }} />

      <ImportPreviewModal
        open={!!preview}
        rows={preview?.rows ?? []}
        totalRows={preview?.totalRows ?? 0}
        truncated={preview?.truncated ?? false}
        onClose={() => setPreview(null)}
        onConfirm={handleConfirmImport}
        confirming={confirmingImport}
      />
    </>
  )
}
