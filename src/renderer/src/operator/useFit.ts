import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'

/**
 * Whether any child laid out in the row runs past the element's right edge. Pop-ups (absolutely positioned) are ignored, so an
 * open menu or search result list never counts as the bar not fitting.
 */
export function rowOverflows(el: HTMLElement): boolean {
  const box = el.getBoundingClientRect()
  // Padding is read in the same units as the box (CSS zoom scales the box but not getComputedStyle).
  const scale = el.offsetWidth > 0 ? box.width / el.offsetWidth : 1
  const right = box.right - parseFloat(getComputedStyle(el).paddingRight || '0') * scale + 1
  for (const c of Array.from(el.children) as HTMLElement[]) {
    const pos = getComputedStyle(c).position
    if (pos === 'absolute' || pos === 'fixed') continue
    if (c.getBoundingClientRect().right > right) return true
  }
  return false
}

/**
 * How compact a bar must be to fit: 0 = everything with its label, up to `max` = icons only. It measures the bar itself, so it works
 * at any window size, interface scale (CSS zoom, which window-width breakpoints ignore), language and church name.
 *
 * Every time the bar's width or content changes (and once the fonts have loaded) it starts again from 0 and steps up only while the
 * row does not fit. The steps run synchronously before the screen is painted, so nothing flickers, and the level never "sticks"
 * at icons-only after a moment when space was short (a window that opens small and is then maximized, a long song title that ends).
 * `refit` is anything else that changes what is in the bar (a track title, a church name): a new value starts again from 0.
 */
export function useFit(ref: RefObject<HTMLElement>, max: number, overflowing: (el: HTMLElement) => boolean = rowOverflows, refit: unknown = null): number {
  const [level, setLevel] = useState(0)
  const [pass, setPass] = useState(0)
  const levelRef = useRef(0)
  levelRef.current = level
  const quietUntil = useRef(0) // DOM changes we cause ourselves are not "new content"

  // After each render: one step more compact while the row does not fit.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (level < max && overflowing(el)) { quietUntil.current = performance.now() + 100; setLevel(level + 1) }
  }, [ref, max, overflowing, level, pass])

  // Start again from 0 whenever something in the bar changes.
  useLayoutEffect(() => {
    quietUntil.current = performance.now() + 100
    setLevel(0); setPass((p) => p + 1)
  }, [refit])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const restart = () => {
      quietUntil.current = performance.now() + 100
      flushSync(() => { setLevel(0); setPass((p) => p + 1) })
    }
    let width = el.clientWidth
    const ro = new ResizeObserver(() => { const w = el.clientWidth; if (Math.abs(w - width) >= 1) { width = w; restart() } })
    ro.observe(el)
    // Text inside can change width (a song title on the Music button, a translated label).
    const mo = new MutationObserver(() => { if (performance.now() > quietUntil.current) restart() })
    mo.observe(el, { childList: true, subtree: true, characterData: true })
    void document.fonts?.ready.then(() => { if (ref.current) restart() })
    return () => { ro.disconnect(); mo.disconnect() }
  }, [ref])
  return level
}
