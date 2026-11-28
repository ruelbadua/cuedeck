import { useEffect, useLayoutEffect, useState } from 'react'
import { TOUR_STEPS } from '@shared/help'
import { BrandLockup } from '../components/Brand'
import { useOperator } from './store'

export const TOUR_SEEN_KEY = 'shepherd.tourSeen'
export const markTourSeen = (): void => { try { localStorage.setItem(TOUR_SEEN_KEY, '1') } catch { /* private mode: it just shows again */ } }
export const tourSeen = (): boolean => { try { return localStorage.getItem(TOUR_SEEN_KEY) === '1' } catch { return true } }

interface Box { top: number; left: number; width: number; height: number }

/** A short walk through the main workflow. Each step points at the part of the screen it talks about. */
export function Tour() {
  const setDialog = useOperator((s) => s.setDialog)
  const [i, setI] = useState(0)
  const [box, setBox] = useState<Box | null>(null)
  const step = TOUR_STEPS[i]
  const last = i === TOUR_STEPS.length - 1
  const close = () => { markTourSeen(); setDialog(null) }

  useLayoutEffect(() => {
    const measure = () => {
      const el = step.target ? document.querySelector(step.target) : null
      if (!el) { setBox(null); return }
      const r = el.getBoundingClientRect()
      setBox(r.width > 0 && r.height > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height } : null)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [step])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close() }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); if (last) close(); else setI((n) => n + 1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); setI((n) => Math.max(0, n - 1)) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last])

  // The card sits below the highlighted area when there is room, above it otherwise, and in the middle when nothing is highlighted.
  const W = 380
  const vw = window.innerWidth, vh = window.innerHeight
  const cardStyle = box
    ? { width: W, left: Math.min(Math.max(12, box.left + box.width / 2 - W / 2), vw - W - 12), ...(box.top + box.height + 200 < vh ? { top: box.top + box.height + 14 } : { bottom: vh - box.top + 14 }) }
    : { width: W, left: (vw - W) / 2, top: Math.max(40, vh / 2 - 120) }

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Getting started tour">
      <div className="absolute inset-0 bg-black/55" onMouseDown={close} />
      {box && <div aria-hidden className="pointer-events-none absolute rounded-md border-2 border-preview" style={{ top: box.top - 4, left: box.left - 4, width: box.width + 8, height: box.height + 8, boxShadow: '0 0 0 9999px rgba(0,0,0,0.45)' }} />}
      <div className="absolute rounded-lg border border-line bg-panel p-4 shadow-xl" style={cardStyle}>
        {i === 0 && <div className="mb-3 flex justify-center border-b border-line pb-3"><BrandLockup height={36} /></div>}
        <p className="mb-1 text-[11px] uppercase tracking-wide text-muted">Step {i + 1} of {TOUR_STEPS.length}</p>
        <h2 className="mb-1 text-[15px] font-semibold">{step.title}</h2>
        <p className="mb-4 text-sm text-muted">{step.text}</p>
        <div className="flex items-center gap-2">
          <button className="text-xs text-muted hover:text-ink" onClick={close}>{last ? 'Close' : 'Skip tour'}</button>
          <span className="ml-auto" />
          <button className="rounded border border-line bg-raised px-3 py-1.5 text-xs hover:border-muted disabled:opacity-40" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
          <button className="rounded bg-preview px-4 py-1.5 text-xs font-semibold text-onaccent" autoFocus onClick={() => (last ? close() : setI(i + 1))}>{last ? 'Finish' : 'Next'}</button>
        </div>
      </div>
    </div>
  )
}
