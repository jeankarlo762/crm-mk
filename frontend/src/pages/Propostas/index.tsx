import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { Download, FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '../../components/layout/AppLayout'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { SearchInput } from '../../components/ui/SearchInput'
import { ScrollX } from '../../components/ui/ScrollX'
import { Spinner } from '../../components/ui/Spinner'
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

  const iconBtn = 'inline-flex items-center justify-center w-9 h-9 rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-50'
  const th = 'px-3 py-3 text-left text-[11px] uppercase tracking-wider italic font-semibold text-fg-muted whitespace-nowrap'
  const td = 'px-3 py-3.5 text-[13.5px] text-fg'

  return (
    <>
      <PageHeader
        title="Propostas"
        subtitle="Documento em PDF com o que foi fechado com o cliente"
        action={<Button onClick={() => { setEditing(null); setFormOpen(true) }}><Plus size={16} /> Nova proposta</Button>}
      />

      <Card padding={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2.5 p-4 border-b border-border">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente ou número (PROP-0001)"
            aria-label="Buscar proposta"
            wrapperClassName="flex-1 min-w-[220px] max-w-sm"
          />
          <span className="text-[13px] text-fg-muted ml-auto">
            <strong className="font-semibold text-fg">{items.length}</strong> proposta(s)
          </span>
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Spinner className="text-primary-500" /></div>
        ) : items.length === 0 ? (
          <p className="px-6 py-12 text-center text-sm text-fg-muted">
            {debounced ? 'Nenhuma proposta encontrada' : 'Nenhuma proposta ainda. Crie a primeira em "Nova proposta" ou pelo perfil de um lead.'}
          </p>
        ) : (
          <ScrollX>
            <table className="min-w-full">
              <thead className="bg-background border-b border-border">
                <tr>
                  <th className={`${th} pl-5`}>Nº</th>
                  <th className={th}>Cliente</th>
                  <th className={th}>Plano</th>
                  <th className={`${th} text-right`}>Mensal</th>
                  <th className={`${th} text-right`}>Implantação</th>
                  <th className={`${th} text-right`}>Total do contrato</th>
                  <th className={th}>Criada em</th>
                  <th className={`${th} pr-5`}><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => { setEditing(p); setFormOpen(true) }}
                    className="hover:bg-surface-hover transition-colors cursor-pointer"
                  >
                    <td className={`${td} pl-5 italic font-bold text-fg-muted whitespace-nowrap`}>{p.code}</td>
                    <td className={td}>
                      <div className="min-w-[180px]">
                        <p className="font-semibold text-fg">{p.clientName}</p>
                        {p.clientContact && <p className="text-xs text-fg-muted">{p.clientContact}</p>}
                      </div>
                    </td>
                    <td className={`${td} text-fg-muted whitespace-nowrap`}>{p.termMonths} meses</td>
                    <td className={`${td} text-right whitespace-nowrap`}>{p.monthlyValue > 0 ? formatCurrency(p.monthlyValue) : '—'}</td>
                    <td className={`${td} text-right whitespace-nowrap`}>{p.setupValue > 0 ? formatCurrency(p.setupValue) : '—'}</td>
                    <td className={`${td} text-right whitespace-nowrap font-bold`}>{formatCurrency(p.total)}</td>
                    <td className={`${td} text-fg-muted whitespace-nowrap`}>{formatDateOnly(p.createdAt)}</td>
                    <td className="px-3 pr-5 py-2.5">
                      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="secondary"
                          size="sm"
                          title="Baixar PDF"
                          aria-label={`Baixar PDF da proposta ${p.code}`}
                          disabled={downloadingId === p.id}
                          onClick={() => void download(p)}
                        >
                          {downloadingId === p.id ? <FileText size={14} className="animate-pulse" /> : <Download size={14} />}
                          PDF
                        </Button>
                        <button className={iconBtn} title="Editar" aria-label={`Editar proposta ${p.code}`} onClick={() => { setEditing(p); setFormOpen(true) }}>
                          <Pencil size={16} />
                        </button>
                        <button className={`${iconBtn} hover:!bg-tone-red-bg hover:!text-tone-red-fg`} title="Excluir" aria-label={`Excluir proposta ${p.code}`} onClick={() => setDeleting(p)}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollX>
        )}
      </Card>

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
