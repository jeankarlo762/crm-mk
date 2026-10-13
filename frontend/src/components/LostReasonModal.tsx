import { useEffect, useState } from 'react'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { Textarea } from './ui/Textarea'
import { cn } from '../utils/cn'

const SUGGESTIONS = ['Sem orçamento', 'Escolheu concorrente', 'Sem retorno', 'Não tem interesse', 'Fora do perfil']

interface Props {
  open: boolean
  leadName: string
  loading?: boolean
  onClose: () => void
  onConfirm: (reason: string) => void
}

export function LostReasonModal({ open, leadName, loading, onClose, onConfirm }: Props) {
  const [reason, setReason] = useState('')

  useEffect(() => {
    if (open) setReason('')
  }, [open])

  const trimmed = reason.trim()

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Marcar como perdido"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>Cancelar</Button>
          <Button variant="danger" onClick={() => onConfirm(trimmed)} disabled={!trimmed} loading={loading}>
            Confirmar perda
          </Button>
        </>
      }
    >
      <p className="text-sm text-fg-muted mb-4">
        Por que <strong className="text-fg">{leadName}</strong> foi perdido? Esse motivo fica registrado no histórico do lead.
      </p>
      <div className="flex flex-wrap gap-2 mb-4">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setReason(s)}
            aria-pressed={trimmed === s}
            className={cn(
              'min-h-[36px] px-3 rounded-full border text-xs italic font-semibold transition-colors',
              trimmed === s ? 'border-primary-500 bg-primary-soft text-primary-soft-fg' : 'border-border text-fg-muted hover:bg-surface-hover hover:text-fg',
            )}
          >
            {s}
          </button>
        ))}
      </div>
      <Textarea
        label="Motivo"
        rows={3}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Descreva o motivo da perda"
        autoFocus
      />
    </Modal>
  )
}
