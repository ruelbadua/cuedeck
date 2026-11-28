import { useEffect } from 'react'
import { create } from 'zustand'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { useOperator } from './store'

export type ToastKind = 'ok' | 'info' | 'warn'
interface Toast { id: number; kind: ToastKind; text: string; key?: string; leaving: boolean; until: number }

const LIFE: Record<ToastKind, number> = { ok: 3200, info: 4000, warn: 7000 }
const MAX = 4
let next = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()

const useToastStore = create<{ toasts: Toast[] }>(() => ({ toasts: [] }))

function leave(id: number): void {
  clearTimeout(timers.get(id)); timers.delete(id)
  useToastStore.setState((s) => ({ toasts: s.toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t)) }))
  setTimeout(() => useToastStore.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 200)
}
function arm(id: number, ms: number): void {
  clearTimeout(timers.get(id))
  timers.set(id, setTimeout(() => leave(id), ms))
}

/**
 * Shows a short message in the bottom-right corner that fades away by itself after a few seconds (longer for a problem).
 * A message with a `key` replaces the one with the same key that is still showing (so "Saved" after every keystroke stays one toast).
 */
export function toast(text: string, kind: ToastKind = 'ok', o: { key?: string; ms?: number } = {}): void {
  const ms = o.ms ?? LIFE[kind]
  const cur = useToastStore.getState().toasts
  const same = cur.find((t) => !t.leaving && ((o.key && t.key === o.key) || (t.text === text && t.kind === kind)))
  if (same) {
    useToastStore.setState({ toasts: cur.map((t) => (t.id === same.id ? { ...t, text, until: Date.now() + ms } : t)) })
    arm(same.id, ms)
    return
  }
  const t: Toast = { id: next++, kind, text, key: o.key, leaving: false, until: Date.now() + ms }
  const kept = cur.filter((x) => !x.leaving)
  if (kept.length >= MAX) leave(kept[0].id)
  useToastStore.setState((s) => ({ toasts: [...s.toasts, t] }))
  arm(t.id, ms)
}

/** Feeds the app's messages into toasts: done (info), problems (notice) and every save of the open song, presentation or service. */
function useFeeds(): void {
  useEffect(() => {
    let lastSaved = 0
    return useOperator.subscribe((s, prev) => {
      if (s.info && s.info !== prev.info) toast(s.info, 'ok')
      if (s.notice && s.notice !== prev.notice) {
        toast(s.notice, 'warn', { key: 'notice' })
        const shown = s.notice
        // Problems clear themselves too, after a few seconds longer than a done message.
        setTimeout(() => { if (useOperator.getState().notice === shown) useOperator.getState().setNotice(null) }, LIFE.warn)
      }
      if (s.saveStatus === 'saved' && prev.saveStatus === 'saving') {
        const now = Date.now()
        toast('All changes saved', 'ok', { key: 'saved', ms: now - lastSaved < 4000 ? 2000 : LIFE.ok })
        lastSaved = now
      }
      if (s.saveStatus === 'error' && prev.saveStatus !== 'error') toast('Could not save. Check the disk and try again.', 'warn', { key: 'saved' })
    })
  }, [])
}

const STYLE: Record<ToastKind, { strip: string; icon: typeof CheckCircle2; color: string; tint: string; bar: string }> = {
  // Done and info messages wear the theme's own accent colour; only warnings keep theirs, because the colour is the message.
  ok: { strip: 'bg-preview', icon: CheckCircle2, color: 'text-preview', tint: 'bg-preview/15', bar: 'bg-preview/70' },
  info: { strip: 'bg-preview', icon: Info, color: 'text-preview', tint: 'bg-preview/15', bar: 'bg-preview/70' },
  warn: { strip: 'bg-warn', icon: AlertTriangle, color: 'text-warn', tint: 'bg-warn/15', bar: 'bg-warn/70' }
}

/**
 * The toasts: stacked in the bottom-right corner above the control bar, newest at the bottom, each with a thin bar that shows how long
 * it stays. They never push the workspace around; × closes one at once.
 */
export function Toasts() {
  useFeeds()
  const toasts = useToastStore((s) => s.toasts)
  const setNotice = useOperator((s) => s.setNotice)
  if (!toasts.length) return null
  return (
    <div className="pointer-events-none fixed bottom-[92px] right-4 z-[65] flex flex-col items-end gap-2" aria-live="polite">
      {toasts.map((t) => {
        const st = STYLE[t.kind]
        const Icon = st.icon
        const ms = Math.max(0, t.until - Date.now())
        return (
          <div key={t.id} role={t.kind === 'warn' ? 'alert' : 'status'} data-anim
            className="toast pointer-events-auto relative flex w-[380px] max-w-[calc(100vw-32px)] items-start gap-3 overflow-hidden rounded-xl py-3 pl-5 pr-3 text-sm backdrop-blur"
            style={{ animation: `${t.leaving ? 'toast-out' : 'toast-in'} .2s cubic-bezier(.2,.8,.3,1) both` }}>
            <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${st.strip}`} />
            <span aria-hidden className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${st.tint}`}><Icon size={16} className={st.color} /></span>
            <p className="min-w-0 flex-1 self-center break-words leading-snug text-ink">{t.text}</p>
            <button aria-label="Dismiss" title="Dismiss" onClick={() => { leave(t.id); if (t.key === 'notice') setNotice(null) }} className="-mr-1 grid h-6 w-6 shrink-0 place-items-center rounded-md text-muted hover:bg-raised hover:text-ink"><X size={14} /></button>
            {!t.leaving && <span key={t.until} aria-hidden className={`absolute bottom-0 left-0 h-0.5 ${st.bar}`} style={{ animation: `toast-life ${ms}ms linear both` }} />}
          </div>
        )
      })}
    </div>
  )
}
