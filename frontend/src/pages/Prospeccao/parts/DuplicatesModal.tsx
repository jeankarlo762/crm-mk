import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { CopyMinus } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Spinner } from '../../../components/ui/Spinner'
import * as leadApi from '../../../api/lead.api'
import type { DuplicatePlan, DuplicateMember } from '../../../api/lead.api'
import { errMsg } from '../../../utils/apiError'
import { formatPhone } from '../../../utils/format'
import { CONTATO_LABEL } from './shared'

function MemberLine({ m, tone }: { m: DuplicateMember; tone: 'keep' | 'remove' | 'protected' }) {
  const label = { keep: 'Fica', remove: 'Sai', protected: 'Fica (virou lead)' }[tone]
  const cls = {
    keep: 'bg-tone-green-bg text-tone-green-fg',
    remove: 'bg-tone-red-bg text-tone-red-fg',
    protected: 'bg-tone-amber-bg text-tone-amber-fg',
  }[tone]
  return (
    <div className="flex items-center gap-2 text-sm py-1">
      <span className={`shrink-0 w-24 text-center text-[11px] italic font-semibold rounded-full px-2 py-0.5 ${cls}`}>{label}</span>
      <span className={`font-semibold truncate ${tone === 'remove' ? 'text-fg-muted line-through' : 'text-fg'}`}>{m.arenaName}</span>
      <span className="text-xs text-fg-muted truncate">
        {[m.city, m.state].filter(Boolean).join(' / ')} · {CONTATO_LABEL[m.status as keyof typeof CONTATO_LABEL] ?? m.status}
        {m.campaigns > 0 ? ` · ${m.campaigns} envio(s) de campanha` : ''}
      </span>
    </div>
  )
}

/** Prévia das duplicatas (mesmo celular) e remoção dos grupos marcados. Nada é apagado antes de confirmar. */
export function DuplicatesModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [plan, setPlan] = useState<DuplicatePlan | null>(null)
  const [loading, setLoading] = useState(false)
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [removing, setRemoving] = useState(false)

  useEffect(() => {
    if (!open) return
    setPlan(null)
    setSkipped(new Set())
    setLoading(true)
    leadApi.getDuplicates()
      .then(setPlan)
      .catch((e) => { toast.error(errMsg(e) ?? 'Não foi possível buscar as duplicatas'); onClose() })
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const chosen = useMemo(() => (plan?.groups ?? []).filter((g) => !skipped.has(g.groupId)), [plan, skipped])
  const toRemove = chosen.reduce((n, g) => n + g.remove.length, 0)

  function toggle(id: string) {
    setSkipped((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })
  }

  async function confirm() {
    setRemoving(true)
    try {
      const r = await leadApi.removeDuplicates(chosen.map((g) => g.groupId))
      toast.success(`${r.removed} duplicata(s) removida(s) em ${r.groups} grupo(s)`)
      onDone()
      onClose()
    } catch (e) {
      toast.error(errMsg(e) ?? 'Não foi possível remover as duplicatas')
    } finally {
      setRemoving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Remover duplicatas"
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={removing}>Cancelar</Button>
          <Button variant="danger" onClick={() => void confirm()} loading={removing} disabled={toRemove === 0}>
            Remover {toRemove} duplicata(s)
          </Button>
        </>
      }
    >
      {loading || !plan ? (
        <div className="flex justify-center py-10"><Spinner className="text-primary-500" /></div>
      ) : plan.groups.length === 0 ? (
        <p className="text-sm text-fg-muted py-6 text-center">Nenhuma duplicata encontrada. Não há leads com o mesmo celular.</p>
      ) : (
        <>
          <p className="text-sm text-fg-muted mb-3">
            Duplicata = leads com o <strong className="text-fg">mesmo celular</strong> (em todas as abas). Em cada grupo fica o mais avançado:
            já virou lead, depois o contato mais adiantado, depois o com mais histórico de campanha e o cadastro mais completo.
            O que falta nele é completado com os dados dos removidos, e o histórico de campanha passa para ele.
            Leads que já viraram lead do funil nunca são removidos. Desmarque um grupo para mantê-lo como está.
          </p>
          <div className="max-h-[50vh] overflow-y-auto space-y-2 pr-1">
            {plan.groups.map((g) => (
              <label key={g.groupId} className={`block rounded-xl border border-border bg-surface p-3.5 cursor-pointer hover:bg-surface-hover transition-colors ${skipped.has(g.groupId) ? 'opacity-50' : ''}`}>
                <div className="flex items-center gap-2 mb-1">
                  <input type="checkbox" className="w-4 h-4 rounded accent-primary-500" checked={!skipped.has(g.groupId)} onChange={() => toggle(g.groupId)} />
                  <span className="text-xs font-semibold text-fg-muted tabular-nums">{formatPhone(g.phone.replace(/^\+55/, ''))}</span>
                </div>
                <MemberLine m={g.keep} tone={g.keep.hasLead ? 'protected' : 'keep'} />
                {g.protectedMembers.map((m) => <MemberLine key={m.id} m={m} tone="protected" />)}
                {g.remove.map((m) => <MemberLine key={m.id} m={m} tone="remove" />)}
              </label>
            ))}
          </div>
        </>
      )}
    </Modal>
  )
}

export function DuplicatesButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="secondary" onClick={onClick}>
      <CopyMinus size={15} /> Remover duplicatas
    </Button>
  )
}
