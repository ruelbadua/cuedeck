import { createContext, useContext, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { PanelLeftClose } from 'lucide-react'

/** Inside the left column: the function that folds it away. Lists put the fold button in their own heading row with it. */
export const SidebarFoldContext = createContext<(() => void) | null>(null)

/** The fold button, in line with a list's heading (Service order, Services, Presentations…). Nothing outside the left column. */
export function FoldButton({ className = '' }: { className?: string }) {
  const fold = useContext(SidebarFoldContext)
  if (!fold) return null
  return (
    <button onClick={fold} aria-label="Hide the list" title="Hide the list to give the slides more room"
      className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink ${className}`}><PanelLeftClose size={16} aria-hidden /></button>
  )
}

/**
 * A thin handle on the edge of a column: drag it to make the column wider or narrower, double-click to go back to the usual width,
 * or focus it and use the arrow keys. While dragging, the width follows the pointer through a CSS variable (no re-render per
 * movement); the final width is saved when the button is let go.
 */
export function ResizeHandle({ side, cssVar, width, min, max, onDone, onReset, label }: {
  side: 'left' | 'right'; cssVar: string; width: number; min: number; max: number; onDone: (w: number) => void; onReset: () => void; label: string
}) {
  const live = useRef(width)
  const root = () => document.querySelector<HTMLElement>('[data-shell]')
  const set = (w: number) => { live.current = Math.round(Math.min(max, Math.max(min, w))); root()?.style.setProperty(cssVar, `${live.current}px`) }
  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const startX = e.clientX, start = width
    const r = root(); r?.setAttribute('data-resizing', '')
    document.body.style.cursor = 'col-resize'
    const move = (m: globalThis.PointerEvent) => set(start + (side === 'right' ? m.clientX - startX : startX - m.clientX))
    const up = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up)
      document.body.style.cursor = ''
      r?.removeAttribute('data-resizing')
      onDone(live.current)
    }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up)
  }
  const key = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0
    if (!d) return
    e.preventDefault()
    set(width + (side === 'right' ? d : -d) * (e.shiftKey ? 3 : 1)); onDone(live.current)
  }
  return (
    <div role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={width} aria-valuemin={min} aria-valuemax={max} tabIndex={0}
      title={`${label}: drag to resize, double-click for the usual width`} onPointerDown={down} onDoubleClick={onReset} onKeyDown={key}
      className={`group absolute top-0 z-20 h-full w-2 cursor-col-resize touch-none outline-none ${side === 'right' ? '-right-1' : '-left-1'}`}>
      <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-preview opacity-0 transition-opacity group-hover:opacity-70 group-focus-visible:opacity-100 group-active:opacity-100" />
    </div>
  )
}
