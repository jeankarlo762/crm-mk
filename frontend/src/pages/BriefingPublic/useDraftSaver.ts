import { useCallback, useEffect, useRef, useState } from 'react'
import { saveBriefingDraft, saveBriefingDraftKeepalive } from '../../api/onboarding.api'

export type SaveStatus = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; at: Date } | { kind: 'error' }

const DEBOUNCE_MS = 1500
const RETRY_MS = 5000

export interface LocalDraft { answers: Record<string, unknown>; step: number; savedAt: number }
const lsKey = (token: string) => `briefing-draft:${token}`

export function readLocalDraft(token: string): LocalDraft | null {
  try {
    const raw = localStorage.getItem(lsKey(token))
    if (!raw) return null
    const d = JSON.parse(raw) as LocalDraft
    return d && typeof d === 'object' && d.answers && typeof d.answers === 'object' ? d : null
  } catch { return null }
}
export function clearLocalDraft(token: string) {
  try { localStorage.removeItem(lsKey(token)) } catch { /* ignore */ }
}
function writeLocalDraft(token: string, answers: Record<string, unknown>, step: number) {
  try { localStorage.setItem(lsKey(token), JSON.stringify({ answers, step, savedAt: Date.now() })) } catch { /* ignore */ }
}

/** Salvamento automático: debounce 1,5 s, flush imediato, retry em erro e envio ao sair da página. */
export function useDraftSaver(token: string) {
  const [status, setStatus] = useState<SaveStatus>({ kind: 'idle' })
  const latest = useRef<{ answers: Record<string, unknown>; step: number } | null>(null)
  const dirty = useRef(false)
  const inflight = useRef(false)
  const stopped = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const alive = useRef(true)

  const queue = useCallback((delay: number, run: () => void) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { timer.current = null; run() }, delay)
  }, [])

  const send = useCallback(async function sendNow(): Promise<void> {
    if (stopped.current || inflight.current || !dirty.current || !latest.current) return
    const payload = latest.current
    dirty.current = false
    inflight.current = true
    if (alive.current) setStatus({ kind: 'saving' })
    let failed = false
    try {
      await saveBriefingDraft(token, payload.answers, payload.step)
      if (alive.current) setStatus({ kind: 'saved', at: new Date() })
    } catch (err) {
      const code = (err as { response?: { status?: number } })?.response?.status
      if (code === 404 || code === 409 || code === 410) { stopped.current = true; return } // link removido / já enviado
      failed = true
      dirty.current = true
      if (alive.current) setStatus({ kind: 'error' })
    } finally {
      inflight.current = false
    }
    if (failed) queue(RETRY_MS, () => void sendNow())
    else if (dirty.current) queue(0, () => void sendNow())
  }, [token, queue])

  /** Registra uma mudança (copia p/ localStorage na hora e agenda o envio). */
  const update = useCallback((answers: Record<string, unknown>, step: number) => {
    if (stopped.current) return
    latest.current = { answers, step }
    dirty.current = true
    writeLocalDraft(token, answers, step)
    queue(DEBOUNCE_MS, () => void send())
  }, [token, queue, send])

  const flush = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    void send()
  }, [send])

  /** Pausa tudo (durante o envio final). */
  const pause = useCallback(() => {
    stopped.current = true
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
  }, [])
  const resume = useCallback(() => { stopped.current = false }, [])

  useEffect(() => {
    alive.current = true
    function leave() {
      if (stopped.current || !dirty.current || !latest.current) return
      if (saveBriefingDraftKeepalive(token, latest.current.answers, latest.current.step)) dirty.current = false
    }
    function onVisibility() { if (document.visibilityState === 'hidden') leave() }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', leave)
    window.addEventListener('beforeunload', leave)
    return () => {
      leave()
      alive.current = false
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('beforeunload', leave)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [token])

  return { status, update, flush, pause, resume }
}
