import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import * as api from '../../api/commercial.api'
import * as supportApi from '../../api/support.api'
import { openCustomerOverview } from '../../store/customerOverview.store'
import { Spinner } from '../ui/Spinner'

type HitKind = 'Leads' | 'Clientes' | 'Tickets'

interface Hit {
  key: string
  kind: HitKind
  title: string
  sub: string | null
  go: () => void
}

const KINDS: HitKind[] = ['Leads', 'Clientes', 'Tickets']
const PER_KIND = 5

/**
 * Busca única do topo: procura o termo em leads, clientes e tickets (as mesmas buscas das telas)
 * e abre o item escolhido direto no painel dele. Cada fonte falha sozinha: se uma busca der erro
 * ou o perfil não tiver acesso, as outras continuam aparecendo.
 */
export function GlobalSearch() {
  const navigate = useNavigate()
  const boxRef = useRef<HTMLDivElement>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState<{ term: string; hits: Hit[] } | null>(null)

  const term = q.trim()
  const searching = term.length >= 2
  const hits = searching && result?.term === term ? result.hits : null

  useEffect(() => {
    if (term.length < 2) return
    let cancelled = false
    const timer = setTimeout(async () => {
      const [leads, customers, tickets] = await Promise.allSettled([
        api.listLeads({ q: term }),
        api.listCustomers(term),
        supportApi.listTickets({ q: term, page: 1, pageSize: PER_KIND }),
      ])
      if (cancelled) return
      const found: Hit[] = []
      if (leads.status === 'fulfilled') {
        for (const l of leads.value.slice(0, PER_KIND)) {
          found.push({ key: `l-${l.id}`, kind: 'Leads', title: l.name, sub: l.contactName, go: () => navigate(`/leads?open=${l.id}`) })
        }
      }
      if (customers.status === 'fulfilled') {
        for (const c of customers.value.slice(0, PER_KIND)) {
          found.push({ key: `c-${c.id}`, kind: 'Clientes', title: c.name, sub: c.contactName, go: () => openCustomerOverview(c.id) })
        }
      }
      if (tickets.status === 'fulfilled') {
        for (const t of tickets.value.tickets.slice(0, PER_KIND)) {
          found.push({ key: `t-${t.id}`, kind: 'Tickets', title: t.title, sub: t.customer?.name ?? t.customerName, go: () => navigate(`/suporte?open=${t.id}`) })
        }
      }
      setResult({ term, hits: found })
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [term, navigate])

  // Fecha a lista ao clicar fora.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  function pick(hit: Hit) {
    setOpen(false)
    setQ('')
    hit.go()
  }

  return (
    <div ref={boxRef} className="relative flex-1 min-w-0 max-w-[520px]">
      <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-fg pointer-events-none" aria-hidden="true" />
      <input
        type="search"
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false) }}
        aria-label="Buscar em todo o CRM"
        placeholder="Buscar lead, cliente ou ticket"
        className="w-full min-h-[44px] rounded-full border border-border bg-surface pl-11 pr-4 text-base sm:text-sm text-fg placeholder:text-fg-muted focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-orange-400/30"
      />
      {open && searching && (
        <div className="absolute left-0 right-0 top-full mt-2 z-40 max-h-[70vh] overflow-y-auto rounded-2xl border border-border bg-surface shadow-xl p-2">
          {hits === null ? (
            <div className="flex items-center gap-2.5 px-3 py-3 text-sm text-fg"><Spinner size="sm" className="text-primary-500" /> Buscando...</div>
          ) : hits.length === 0 ? (
            <p className="px-3 py-3 text-sm text-fg">Nada encontrado para “{term}”.</p>
          ) : (
            KINDS.map((kind) => {
              const group = hits.filter((h) => h.kind === kind)
              if (group.length === 0) return null
              return (
                <div key={kind} className="flex flex-col">
                  <span className="px-3 pt-2 pb-1 text-[12px] font-semibold uppercase tracking-wider text-fg">{kind}</span>
                  {group.map((h) => (
                    <button
                      key={h.key}
                      type="button"
                      onClick={() => pick(h)}
                      className="flex flex-col items-start gap-0.5 w-full min-h-[44px] px-3 py-2 rounded-lg text-left hover:bg-surface-hover transition-colors"
                    >
                      <span className="text-sm font-semibold text-fg break-words">{h.title}</span>
                      {h.sub && <span className="text-[13px] text-fg-muted break-words">{h.sub}</span>}
                    </button>
                  ))}
                </div>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
