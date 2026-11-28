import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { AlertTriangle, HelpCircle } from 'lucide-react'
import { confirmParts } from '@shared/confirmText'

interface Ask { title: string; detail: string; ok: string; cancel: string; danger: boolean; resolve: (ok: boolean) => void }
const useConfirm = create<{ ask: Ask | null }>(() => ({ ask: null }))

/**
 * Asks before doing something that cannot be taken back, in the app's own dialog (not the system's): the question as the title,
 * what will happen underneath, and buttons named for the action. Resolves true when the operator confirms. A destructive action is
 * shown in red, and Cancel has the focus, so pressing Enter by habit never deletes anything.
 */
export function confirmAsk(message: string, o: { title?: string; ok?: string; cancel?: string; danger?: boolean } = {}): Promise<boolean> {
  const p = confirmParts(message)
  return new Promise((resolve) => {
    useConfirm.getState().ask?.resolve(false) // a second question replaces the first
    useConfirm.setState({ ask: { title: o.title ?? p.title, detail: o.title ? message : p.detail, ok: o.ok ?? p.ok, cancel: o.cancel ?? 'Cancel', danger: o.danger ?? p.danger, resolve } })
  })
}

export function ConfirmHost() {
  const ask = useConfirm((s) => s.ask)
  const box = useRef<HTMLDivElement>(null)
  const cancelBtn = useRef<HTMLButtonElement>(null)
  const okBtn = useRef<HTMLButtonElement>(null)
  const done = (v: boolean) => { const a = useConfirm.getState().ask; useConfirm.setState({ ask: null }); a?.resolve(v) }
  useEffect(() => {
    if (!ask) return
    const back = document.activeElement as HTMLElement | null
    setTimeout(() => (ask.danger ? cancelBtn : okBtn).current?.focus(), 0)
    // Capture phase, and stop it there: Escape answers this question only, never also closes the dialog underneath.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); done(false) }
      else if (e.key === 'Tab') {
        const f = [cancelBtn.current, okBtn.current].filter(Boolean) as HTMLElement[]
        const i = f.indexOf(document.activeElement as HTMLElement)
        e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length]?.focus()
      } else e.stopImmediatePropagation() // no live shortcuts while asking; Enter and Space still press the focused button
    }
    window.addEventListener('keydown', onKey, true)
    return () => { window.removeEventListener('keydown', onKey, true); back?.focus?.() }
  }, [ask])
  if (!ask) return null
  const Icon = ask.danger ? AlertTriangle : HelpCircle
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/55 p-4 backdrop-blur-sm" style={{ animation: 'backdrop-in .15s ease both' }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) done(false) }}>
      <div ref={box} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-detail"
        style={{ animation: 'dialog-in .18s cubic-bezier(.2,.8,.3,1) both' }}
        className="w-[440px] max-w-full overflow-hidden rounded-2xl border border-line bg-panel shadow-pop">
        <div className="flex gap-4 px-6 pb-5 pt-6">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${ask.danger ? 'bg-live/15 text-live' : 'bg-preview/15 text-preview'}`}><Icon size={20} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <h2 id="confirm-title" className="text-[15px] font-semibold leading-snug tracking-tight text-ink">{ask.title}</h2>
            {ask.detail && <p id="confirm-detail" className="mt-1.5 max-h-60 overflow-y-auto whitespace-pre-line break-words text-sm leading-relaxed text-muted">{ask.detail}</p>}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-line bg-raised/40 px-6 py-3.5">
          <button ref={cancelBtn} onClick={() => done(false)} className="rounded-lg border border-line bg-panel px-4 py-2 text-sm text-ink hover:border-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-preview">{ask.cancel}</button>
          <button ref={okBtn} onClick={() => done(true)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${ask.danger ? 'bg-live text-white hover:brightness-110 focus-visible:outline-live' : 'bg-preview text-onaccent hover:brightness-110 focus-visible:outline-preview'}`}>{ask.ok}</button>
        </div>
      </div>
    </div>
  )
}
