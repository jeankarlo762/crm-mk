import { useLayoutEffect, useRef, useState } from 'react'
import { MessageCircle, UserPlus, ListChecks, Trash2, X, ChevronUp } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import type { StatusContato, Responsavel } from '../../../api/lead.api'
import { CONTATO_LABEL, CONTATO_OPTIONS, ResponsavelMenuItems, menuClass, menuItemClass, useClickOutside } from './shared'

// Ações sobre a barra escura (bg-fg / text-surface): botões transparentes que herdam a cor.
const barBtn = 'inline-flex items-center gap-1.5 min-h-[40px] text-[13px] italic font-semibold rounded-lg text-surface hover:bg-surface/10 px-3 transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-surface/40'

function UpMenu({ label, icon, disabled, children }: { label: string; icon: React.ReactNode; disabled: boolean; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  // No celular os botões quebram linha e o menu (ancorado à esquerda) pode passar
  // da borda direita: se não couber, alinha pela direita do botão.
  const [alignRight, setAlignRight] = useState(false)
  useClickOutside(ref, () => setOpen(false), open)
  useLayoutEffect(() => {
    if (!open) { setAlignRight(false); return }
    const anchor = ref.current?.getBoundingClientRect()
    const menu = menuRef.current
    if (!anchor || !menu) return
    setAlignRight(anchor.left + menu.offsetWidth > window.innerWidth - 16)
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button type="button" className={barBtn} disabled={disabled} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {icon} {label} <ChevronUp size={13} />
      </button>
      {open && <div ref={menuRef} role="menu" className={`${menuClass} bottom-full mb-1.5 mt-0 max-w-[calc(100vw-2rem)] ${alignRight ? 'right-0' : 'left-0'}`}>{children(() => setOpen(false))}</div>}
    </div>
  )
}

export function BulkActionBar({
  count, total, allSelected, busy, onSelectAll, onClear, onCampaign, onStatus, onResponsavel, onDelete,
}: {
  count: number
  total: number
  allSelected: boolean
  busy: boolean
  onSelectAll: () => void
  onClear: () => void
  onCampaign: () => void
  onStatus: (s: StatusContato) => void
  onResponsavel: (r: Responsavel | null) => void
  onDelete: () => void
}) {
  if (count === 0) return null
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-4xl">
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-fg text-surface shadow-xl pl-4 pr-2 py-2">
        <span className="text-[13px] italic font-bold tabular-nums mr-1">{count} selecionado(s)</span>
        {!allSelected && (
          <button type="button" onClick={onSelectAll} className="min-h-[40px] px-2 text-[13px] italic font-semibold text-surface/80 underline underline-offset-2 hover:text-surface">
            Selecionar os {total} filtrados
          </button>
        )}
        <span className="hidden sm:block h-6 w-px bg-surface/20 mx-1" />
        <Button size="sm" onClick={onCampaign} disabled={busy} className="min-h-[40px]"><MessageCircle size={15} /> Enviar campanha WhatsApp</Button>
        <UpMenu label="Atribuir responsável" icon={<UserPlus size={15} />} disabled={busy}>
          {(close) => (
            <>
              <ResponsavelMenuItems onSelect={(r) => { close(); onResponsavel(r) }} />
              <button role="menuitem" className={menuItemClass} onClick={() => { close(); onResponsavel(null) }}>Sem responsável</button>
            </>
          )}
        </UpMenu>
        <UpMenu label="Mudar status" icon={<ListChecks size={15} />} disabled={busy}>
          {(close) => CONTATO_OPTIONS.map((s) => <button key={s} role="menuitem" className={menuItemClass} onClick={() => { close(); onStatus(s) }}>{CONTATO_LABEL[s]}</button>)}
        </UpMenu>
        <button type="button" className={barBtn} onClick={onDelete} disabled={busy}><Trash2 size={15} /> Excluir</button>
        <button type="button" onClick={onClear} className="ml-auto w-10 h-10 inline-flex items-center justify-center rounded-lg text-surface/70 hover:text-surface hover:bg-surface/10" aria-label="Limpar seleção" title="Limpar seleção"><X size={16} /></button>
      </div>
    </div>
  )
}
