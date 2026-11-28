import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** The interface scale (Settings > Appearance > Size) is a CSS zoom on the page: positions measured on screen are divided by it. */
export const pageZoom = (): number => {
  const z = parseFloat((document.documentElement.style as CSSStyleDeclaration & { zoom: string }).zoom || '1')
  return Number.isFinite(z) && z > 0 ? z : 1
}

/** Where a menu belongs: next to a button (its on-screen box), or at the pointer (a right-click). */
export type MenuAnchor = { rect: DOMRect } | { x: number; y: number }

/**
 * A pop-up menu drawn over everything (in its own layer, so no panel can clip it or cover it), placed next to the button that opened
 * it: to its right when there is room, otherwise to its left; below a pointer, or above it near the bottom of the window. It closes
 * on a click elsewhere, Escape, scrolling or resizing, and the arrow keys move between its items.
 */
export function FloatingMenu({ anchor, onClose, children, label, width = 240, below = false }: { anchor: MenuAnchor; onClose: () => void; children: ReactNode; label?: string; width?: number; /** under the button (toolbars) instead of beside it (lists) */ below?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; origin: string } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const z = pageZoom()
    const vw = window.innerWidth, vh = window.innerHeight
    const mw = el.offsetWidth * z, mh = el.offsetHeight * z // on-screen size of the menu
    const gap = 6 * z, edge = 8
    let left: number, top: number, origin: string
    if ('rect' in anchor && below) {
      const r = anchor.rect
      left = Math.max(edge, Math.min(r.left, vw - mw - edge))
      top = r.bottom + gap + mh <= vh - edge ? r.bottom + gap : Math.max(edge, r.top - gap - mh)
      origin = `left ${top >= r.bottom ? 'top' : 'bottom'}`
    } else if ('rect' in anchor) {
      const r = anchor.rect
      const right = r.right + gap
      left = right + mw <= vw - edge ? right : r.left - gap - mw >= edge ? r.left - gap - mw : Math.max(edge, Math.min(r.left, vw - mw - edge))
      top = r.top
      if (top + mh > vh - edge) top = Math.max(edge, r.bottom - mh) // near the bottom: line its bottom up with the button
      origin = `${left >= r.right ? 'left' : 'right'} top`
    } else {
      left = anchor.x + mw <= vw - edge ? anchor.x : Math.max(edge, anchor.x - mw)
      top = anchor.y + mh <= vh - edge ? anchor.y : Math.max(edge, anchor.y - mh)
      origin = `${left < anchor.x ? 'right' : 'left'} ${top < anchor.y ? 'bottom' : 'top'}`
    }
    setPos({ left: left / z, top: top / z, origin })
  }, [anchor, below])
  useEffect(() => {
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose() }
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    const gone = () => onClose()
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc, true)
    window.addEventListener('blur', gone); window.addEventListener('resize', gone); document.addEventListener('scroll', gone, true)
    return () => {
      document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc, true)
      window.removeEventListener('blur', gone); window.removeEventListener('resize', gone); document.removeEventListener('scroll', gone, true)
    }
  }, [onClose])
  useEffect(() => { if (pos) ref.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus({ preventScroll: true }) }, [pos !== null]) // eslint-disable-line react-hooks/exhaustive-deps
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    items[n]?.focus()
  }
  return createPortal(
    <div ref={ref} role="menu" aria-label={label} onKeyDown={keys} onContextMenu={(e) => e.preventDefault()}
      style={{ position: 'fixed', left: pos?.left ?? 0, top: pos?.top ?? 0, width, zIndex: 80, visibility: pos ? 'visible' : 'hidden', transformOrigin: pos?.origin }}
      className="menu-in flex flex-col gap-0.5 rounded-2xl border border-line bg-panel/95 p-1.5 shadow-pop backdrop-blur">
      {children}
    </div>,
    document.body
  )
}

/** One line of a menu: an icon in a soft round badge, the words, and an optional hint on the right. */
export const menuItem = 'group/mi flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm text-ink outline-none transition-colors hover:bg-raised focus-visible:bg-raised disabled:opacity-40 disabled:hover:bg-transparent'
export const menuDanger = 'text-live hover:bg-live/10 focus-visible:bg-live/10'
export function MenuIcon({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'danger' }) {
  return <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${tone === 'danger' ? 'bg-live/10 text-live' : 'bg-raised text-muted group-hover/mi:bg-base group-hover/mi:text-ink group-focus-visible/mi:bg-base'}`}>{children}</span>
}
export const MenuDivider = () => <div role="separator" className="mx-2 my-1 h-px bg-line" />
export const MenuLabel = ({ children }: { children: ReactNode }) => <div className="truncate px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">{children}</div>
