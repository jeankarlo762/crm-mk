import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Download, FileText, Image as ImageIcon, Trash2, Upload } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { Spinner } from '../ui/Spinner'
import * as documentsApi from '../../api/documents.api'
import { DOCUMENT_ACCEPT, MAX_DOCUMENT_MB, formatBytes, type CustomerDocument } from '../../api/documents.api'
import { errMsg } from '../../utils/apiError'
import { formatDateTime } from '../../utils/format'

/** Documentos guardados na ficha do cliente: contrato assinado e outros arquivos (PDF ou imagem, até 10 MB). */
export function CustomerDocumentsTab({ customerId }: { customerId: string }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [docs, setDocs] = useState<CustomerDocument[] | null>(null)
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<CustomerDocument | null>(null)

  const load = useCallback(async () => {
    try {
      setDocs(await documentsApi.listCustomerDocuments(customerId))
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível carregar os documentos')
      setDocs([])
    }
  }, [customerId])

  useEffect(() => { void load() }, [load])

  async function upload(file: File) {
    if (file.size > MAX_DOCUMENT_MB * 1024 * 1024) { toast.error(`Arquivo acima de ${MAX_DOCUMENT_MB} MB`); return }
    setUploading(true)
    try {
      await documentsApi.uploadCustomerDocument(customerId, file)
      toast.success('Documento guardado')
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível enviar o documento')
    } finally {
      setUploading(false)
    }
  }

  async function download(d: CustomerDocument) {
    setBusyId(d.id)
    try {
      await documentsApi.downloadDocument(d.id, d.fileName)
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível baixar o documento')
    } finally {
      setBusyId(null)
    }
  }

  async function remove() {
    if (!deleting) return
    setBusyId(deleting.id)
    try {
      await documentsApi.deleteDocument(deleting.id)
      toast.success('Documento excluído')
      setDeleting(null)
      await load()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível excluir')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-fg-muted flex-1 min-w-[220px]">Contrato assinado e outros documentos do cliente. PDF ou imagem, até {MAX_DOCUMENT_MB} MB.</p>
        <input ref={inputRef} type="file" accept={DOCUMENT_ACCEPT} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f) }} />
        <Button size="sm" onClick={() => inputRef.current?.click()} loading={uploading}><Upload size={14} />Enviar documento</Button>
      </div>

      {docs === null ? (
        <div className="flex justify-center py-10"><Spinner className="text-primary-500" /></div>
      ) : docs.length === 0 ? (
        <p className="text-sm text-fg-muted text-center px-4 py-10 rounded-[10px] border border-dashed border-border bg-background">
          Nenhum documento ainda. O contrato assinado anexado em <strong className="font-semibold text-fg">Contratos</strong> aparece aqui.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-[10px] border border-border">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5 hover:bg-surface-hover transition-colors">
              <span className="w-9 h-9 rounded-lg bg-surface-hover flex items-center justify-center text-fg-muted shrink-0">{d.mimeType === 'application/pdf' ? <FileText size={18} /> : <ImageIcon size={18} />}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-fg flex flex-wrap items-center gap-2 break-all">
                  {d.fileName}
                  {d.kind === 'SIGNED_CONTRACT' && <Badge label="Contrato assinado" variant="green" />}
                </p>
                <p className="text-xs text-fg-muted">{formatBytes(d.size)} · {formatDateTime(d.createdAt)}{d.uploadedBy ? ` · ${d.uploadedBy.name}` : ''}</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => void download(d)} loading={busyId === d.id && !deleting}><Download size={14} />Baixar</Button>
              <button type="button" onClick={() => setDeleting(d)} aria-label={`Excluir ${d.fileName}`} className="w-10 h-10 flex items-center justify-center rounded-lg text-fg-muted hover:bg-tone-red-bg hover:text-tone-red-fg"><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!deleting}
        title="Excluir documento"
        message={`Excluir "${deleting?.fileName ?? ''}"? Essa ação não pode ser desfeita.${deleting?.kind === 'SIGNED_CONTRACT' ? ' O contrato continua marcado como assinado.' : ''}`}
        confirmLabel="Excluir"
        loading={!!deleting && busyId === deleting.id}
        onClose={() => setDeleting(null)}
        onConfirm={() => void remove()}
      />
    </div>
  )
}
