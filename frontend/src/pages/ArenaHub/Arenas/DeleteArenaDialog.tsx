import { useState } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import type { Tenant } from '../../../api/arenahub.api'

/** Exclusão definitiva de uma arena: pede para digitar o nome, como no painel antigo. */
export function DeleteArenaDialog({ tenant, loading, onClose, onConfirm }: { tenant: Tenant | null; loading: boolean; onClose: () => void; onConfirm: () => void }) {
  const [typed, setTyped] = useState('')

  function close() {
    setTyped('')
    onClose()
  }

  const ok = !!tenant && typed.trim() === tenant.name.trim()

  return (
    <Modal
      open={!!tenant}
      onClose={close}
      title="Excluir arena"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={loading}>Cancelar</Button>
          <Button variant="danger" onClick={() => { onConfirm(); setTyped('') }} disabled={!ok} loading={loading}>Excluir definitivamente</Button>
        </>
      }
    >
      {tenant && (
        <div className="flex flex-col gap-3 text-sm text-fg-muted">
          <p>
            Excluir <strong className="text-fg">{tenant.name}</strong>? Todos os dados da arena (quadras, agendamentos, bar, usuários) serão removidos
            permanentemente do ArenaHub. Esta ação não pode ser desfeita — para só bloquear o acesso, use “Desativar”.
          </p>
          {tenant.active && <p className="font-semibold text-tone-red-fg">Esta arena está ativa — os usuários dela perdem o acesso na hora.</p>}
          <Input
            id="delete-arena-confirm"
            label={`Digite "${tenant.name}" para confirmar`}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={tenant.name}
            autoComplete="off"
          />
        </div>
      )}
    </Modal>
  )
}
