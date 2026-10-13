import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { FileUp, X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import * as documentsApi from '../../api/documents.api'
import { DOCUMENT_ACCEPT, MAX_DOCUMENT_MB, formatBytes } from '../../api/documents.api'
import type { Contract } from '../../api/financial.api'
import type { Customer } from '../../types'
import { errMsg } from '../../utils/apiError'

interface Props {
  contract: Contract | null
  customers: Customer[]
  onClose: () => void
  onDone: () => void
}

/** Anexa o contrato assinado (PDF ou foto/scan): fica no contrato e na ficha do cliente; opcionalmente dá baixa no contrato. */
export function SignedContractModal({ contract, customers, onClose, onDone }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [markSigned, setMarkSigned] = useState(true)
  const [customerId, setCustomerId] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setFile(null)
    setMarkSigned(true)
    setCustomerId('')
  }, [contract?.id])

  if (!contract) return null
  const alreadySigned = contract.status === 'SIGNED'
  // Contrato sem cliente vinculado (e sem lead que já virou cliente): escolhe de quem é o documento.
  const needsCustomer = !contract.customerId && !contract.leadId
  const tooBig = !!file && file.size > MAX_DOCUMENT_MB * 1024 * 1024
  const canSend = !!file && !tooBig && (!needsCustomer || !!customerId)

  async function send() {
    if (!file || !contract) return
    setSaving(true)
    try {
      await documentsApi.attachSignedContract(contract.id, file, { markSigned: !alreadySigned && markSigned, customerId: customerId || undefined })
      toast.success(alreadySigned || !markSigned ? 'Contrato assinado guardado na ficha do cliente' : 'Contrato assinado guardado e contrato marcado como assinado')
      onDone()
      onClose()
    } catch (err) {
      toast.error(errMsg(err) ?? 'Não foi possível enviar o documento')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Anexar contrato assinado"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={() => void send()} loading={saving} disabled={!canSend}>Guardar documento</Button>
        </>
      }
    >
      <p className="text-sm text-fg-muted mb-4">
        O arquivo fica guardado no contrato de <strong className="text-fg">{contract.clientName}</strong> e na ficha do cliente (aba Documentos), para consultar e baixar quando precisar.
      </p>

      <input
        ref={inputRef}
        type="file"
        accept={DOCUMENT_ACCEPT}
        className="hidden"
        onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = '' }}
      />
      {file ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background pl-3.5 pr-1.5 py-1.5 text-sm">
          <div className="min-w-0">
            <p className="font-semibold text-fg truncate">{file.name}</p>
            <p className={tooBig ? 'text-xs text-tone-red-fg' : 'text-xs text-fg-muted'}>{formatBytes(file.size)}{tooBig ? ` — acima do limite de ${MAX_DOCUMENT_MB} MB` : ''}</p>
          </div>
          <button type="button" onClick={() => setFile(null)} aria-label="Remover arquivo" className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg"><X size={16} /></button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full flex flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-border bg-background px-4 py-8 text-sm italic font-semibold text-fg-muted transition-colors hover:border-primary-500 hover:text-fg focus:outline-none focus-visible:border-primary-500"
        >
          <FileUp size={22} aria-hidden="true" />
          Escolher o PDF ou a foto do contrato assinado
          <span className="text-xs not-italic font-normal">PDF, PNG, JPG ou WEBP · até {MAX_DOCUMENT_MB} MB</span>
        </button>
      )}

      {needsCustomer && (
        <div className="mt-4">
          <Select
            label="Cliente deste contrato *"
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            options={[{ value: '', label: 'Escolha o cliente' }, ...customers.map((c) => ({ value: c.id, label: c.name }))]}
          />
          <p className="text-xs text-fg-muted mt-1">Este contrato ainda não está ligado a um cliente. Ao guardar, ele passa a ficar ligado ao cliente escolhido.</p>
        </div>
      )}

      {!alreadySigned && (
        <label className="mt-4 flex items-start gap-2 text-sm text-fg cursor-pointer select-none">
          <input type="checkbox" checked={markSigned} onChange={(e) => setMarkSigned(e.target.checked)} className="w-4 h-4 mt-0.5 rounded accent-primary-500" />
          <span>
            Marcar o contrato como <strong>assinado</strong>
            <span className="block text-xs text-fg-muted">O cliente passa a contar como cliente ativo (contrato assinado) e o onboarding avança.</span>
          </span>
        </label>
      )}
    </Modal>
  )
}
