import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Download, FileText, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Button } from '../../components/ui/Button'
import { Table } from '../../components/ui/Table'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { ProposalFormModal } from '../../components/ProposalFormModal'
import * as api from '../../api/proposals.api'
import { errMsg } from '../../utils/apiError'
import { formatCurrency, formatDateOnly } from '../../utils/format'

export default function PropostasPage() {
  const [items, setItems] = useState<api.Proposal[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<api.Proposal | null>(null)
  const [deleting, setDeleting] = useState<api.Proposal | null>(null)
  const [removing, setRemoving] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      setItems(await api.listProposals({ q: debounced }))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Erro ao carregar as propostas')
    } finally {
      setLoading(false)
    }
  }, [debounced])

  useEffect(() => { void load() }, [load])

  async function download(p: api.Proposal) {
    setDownloadingId(p.id)
    try {
      await api.downloadProposalPdf(p)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível gerar o PDF')
    } finally {
      setDownloadingId(null)
    }
  }

  async function confirmDelete() {
    if (!deleting) return
    setRemoving(true)
    try {
      await api.deleteProposal(deleting.id)
      toast.success(`Proposta ${deleting.code} excluída`)
      setDeleting(null)
      void load(true)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir a proposta')
    } finally {
      setRemoving(false)
    }
  }

  const iconBtn = 'p-2 rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-50'

  return (
    <>
      <PageHeader
        title="Propostas"
        subtitle={`${items.length} proposta(s) · documento em PDF com o que foi fechado com o cliente`}
        action={<Button onClick={() => { setEditing(null); setFormOpen(true) }}><Plus size={16} /> Nova proposta</Button>}
      />

      <div className="relative max-w-md mb-5">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar cliente ou número (PROP-0001)"
          aria-label="Buscar proposta"
          className="w-full rounded-lg border border-border bg-surface pl-9 pr-3 py-2 text-sm text-fg placeholder:text-fg-muted focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-400"
        />
      </div>

      <Table
        loading={loading}
        data={items}
        keyExtractor={(p) => p.id}
        onRowClick={(p) => { setEditing(p); setFormOpen(true) }}
        emptyMessage={debounced ? 'Nenhuma proposta encontrada' : 'Nenhuma proposta ainda. Crie a primeira em "Nova proposta" ou pelo perfil de um lead.'}
        columns={[
          { key: 'code', header: 'Nº', cell: (p) => <span className="font-mono text-xs text-fg whitespace-nowrap">{p.code}</span> },
          {
            key: 'client',
            header: 'Cliente',
            cell: (p) => (
              <div className="min-w-[180px]">
                <p className="font-medium text-fg">{p.clientName}</p>
                {p.clientContact && <p className="text-xs text-fg-muted">{p.clientContact}</p>}
              </div>
            ),
          },
          {
            key: 'term',
            header: 'Plano',
            cell: (p) => <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-tone-blue-bg text-tone-blue-fg whitespace-nowrap">{p.termMonths} meses</span>,
          },
          { key: 'monthly', header: 'Mensal', cell: (p) => <span className="whitespace-nowrap">{p.monthlyValue > 0 ? formatCurrency(p.monthlyValue) : '—'}</span> },
          { key: 'setup', header: 'Implantação', cell: (p) => <span className="whitespace-nowrap">{p.setupValue > 0 ? formatCurrency(p.setupValue) : '—'}</span> },
          { key: 'total', header: 'Total do contrato', cell: (p) => <span className="whitespace-nowrap font-semibold text-fg">{formatCurrency(p.total)}</span> },
          { key: 'created', header: 'Criada em', cell: (p) => <span className="whitespace-nowrap text-fg-muted">{formatDateOnly(p.createdAt)}</span> },
          {
            key: 'actions',
            header: '',
            cell: (p) => (
              <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                <button className={iconBtn} title="Baixar PDF" aria-label={`Baixar PDF da proposta ${p.code}`} disabled={downloadingId === p.id} onClick={() => void download(p)}>
                  {downloadingId === p.id ? <FileText size={16} className="animate-pulse" /> : <Download size={16} />}
                </button>
                <button className={iconBtn} title="Editar" aria-label={`Editar proposta ${p.code}`} onClick={() => { setEditing(p); setFormOpen(true) }}>
                  <Pencil size={16} />
                </button>
                <button className={`${iconBtn} hover:!bg-tone-red-bg hover:!text-tone-red-fg`} title="Excluir" aria-label={`Excluir proposta ${p.code}`} onClick={() => setDeleting(p)}>
                  <Trash2 size={16} />
                </button>
              </div>
            ),
          },
        ]}
      />

      <ProposalFormModal
        open={formOpen}
        proposal={editing}
        onClose={() => setFormOpen(false)}
        onSaved={(p, { download: dl }) => {
          void load(true)
          if (dl) void download(p)
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title="Excluir proposta"
        message={deleting ? `Excluir a proposta ${deleting.code} de ${deleting.clientName}? Essa ação não pode ser desfeita.` : ''}
        confirmLabel="Excluir"
        loading={removing}
      />
    </>
  )
}
