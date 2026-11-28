import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { fitBox, liveSlideOf } from '@shared/slideElements'
import { resolveFormat } from '@shared/format'
import { InlineTextEditor } from './InlineTextEditor'
import type { PresentationFull, PresSlide, SlideElement } from '@shared/types'
import { SlideFrame, Stage } from '../components/OutputView'
import { useOperator } from './store'

const SNAP = 1.2
const GUIDE = '#d946ef'
interface Guides { x: number[]; y: number[] }
/** Pull a value onto the nearest target within SNAP percent; returns the snapped delta and the target hit. */
function snapAxis(points: number[], targets: number[]): { delta: number; hit: number | null } {
  let best: { delta: number; hit: number } | null = null
  for (const p of points) for (const t of targets) { const d = t - p; if (Math.abs(d) <= SNAP && (!best || Math.abs(d) < Math.abs(best.delta))) best = { delta: d, hit: t } }
  return best ?? { delta: 0, hit: null }
}

interface Drag { id: string; mode: 'move' | 'resize'; startX: number; startY: number; ex: number; ey: number; ew: number; eh: number }

/**
 * The slide as the audience will see it, with a box over each element. Drag a box to move it; drag its corner square to resize.
 * Positions snap to the centre, the edges and other boxes (violet guides) and boxes can never leave the slide.
 */
export function SlideCanvas({ pres, slide, selectedElementId, readOnly, onSelect, onPatch, onDelete, onDuplicate }: {
  pres: PresentationFull
  slide: PresSlide
  selectedElementId: string | null
  readOnly: boolean
  onSelect: (id: string | null) => void
  onPatch: (elId: string, patch: Partial<Pick<SlideElement, 'x' | 'y' | 'w' | 'h' | 'text'>>) => void
  onDelete?: (elId: string) => void
  onDuplicate?: (elId: string) => void
}) {
  const { outputWidth: w, outputHeight: h } = useOperator((s) => s.settings)
  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const live = liveSlideOf(pres, slide)
  const [guides, setGuides] = useState<Guides | null>(null)
  // Double-click a text box to type in it right on the slide.
  const [editing, setEditing] = useState<string | null>(null)
  const [scale, setScale] = useState(0.3)
  useLayoutEffect(() => {
    const a = area.current
    if (!a) return
    const ro = new ResizeObserver(() => setScale(a.clientWidth / w))
    ro.observe(a); setScale(a.clientWidth / w)
    return () => ro.disconnect()
  }, [w])
  const editEl = editing ? slide.elements.find((x) => x.id === editing && x.kind === 'text') : undefined
  const stopEditing = useCallback(() => setEditing(null), [])
  // While a box is being typed in, the slide underneath leaves that box's words out (the editor draws them).
  const shown = editEl && live.elements ? live.elements.map((x) => (x.id === editEl.id ? { ...x, text: '' } : x)) : live.elements

  const start = (e: { pointerId: number; clientX: number; clientY: number; stopPropagation: () => void; currentTarget: unknown }, el: SlideElement, mode: Drag['mode']) => {
    e.stopPropagation()
    onSelect(el.id)
    if (readOnly) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { id: el.id, mode, startX: e.clientX, startY: e.clientY, ex: el.x, ey: el.y, ew: el.w, eh: el.h }
  }
  const move = (e: { clientX: number; clientY: number }) => {
    const d = drag.current
    const box = area.current
    if (!d || !box) return
    const r = box.getBoundingClientRect()
    const dx = ((e.clientX - d.startX) / r.width) * 100
    const dy = ((e.clientY - d.startY) / r.height) * 100
    const others = slide.elements.filter((x) => x.id !== d.id)
    const tx = [0, 50, 100, ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])]
    const ty = [0, 50, 100, ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])]
    if (d.mode === 'move') {
      let x = d.ex + dx, y = d.ey + dy
      const sx = snapAxis([x, x + d.ew / 2, x + d.ew], tx), sy = snapAxis([y, y + d.eh / 2, y + d.eh], ty)
      x += sx.delta; y += sy.delta
      setGuides({ x: sx.hit === null ? [] : [sx.hit], y: sy.hit === null ? [] : [sy.hit] })
      onPatch(d.id, fitBox({ x, y, w: d.ew, h: d.eh }))
    } else {
      let nw = d.ew + dx, nh = d.eh + dy
      const sx = snapAxis([d.ex + nw], tx), sy = snapAxis([d.ey + nh], ty)
      nw += sx.delta; nh += sy.delta
      setGuides({ x: sx.hit === null ? [] : [sx.hit], y: sy.hit === null ? [] : [sy.hit] })
      onPatch(d.id, fitBox({ x: d.ex, y: d.ey, w: nw, h: nh }))
    }
  }
  const end = () => { drag.current = null; setGuides(null) }

  return (
    <div className="relative w-full select-none rounded border-2 border-line">
      <Stage w={w} h={h}>
        <SlideFrame text={live.text} background={live.background} format={live.format} media={live.media} elements={shown} w={w} h={h} />
      </Stage>
      <div ref={area} className="absolute inset-0" onPointerDown={() => onSelect(null)}>
        {slide.elements.map((el) => {
          const sel = el.id === selectedElementId
          return (
            <div key={el.id} role="button" tabIndex={0} aria-label={`${el.kind === 'image' ? 'Picture' : el.kind === 'web' ? 'Web page' : el.kind === 'shape' ? 'Shape' : el.kind === 'camera' ? 'Camera' : 'Text box'}: ${el.text.slice(0, 40)}`} aria-pressed={sel}
              onPointerDown={(e) => start(e, el, 'move')} onPointerMove={move} onPointerUp={end}
              onDoubleClick={() => { if (!readOnly && el.kind === 'text') { drag.current = null; onSelect(el.id); setEditing(el.id) } }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { onSelect(el.id); if (!readOnly && el.kind === 'text' && sel) { e.preventDefault(); setEditing(el.id) } }
                if (readOnly) return
                // Arrow keys nudge the box (Shift: 5% at a time); with Alt they change its size. Delete removes it; Ctrl+D copies it.
                const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]
                if (d) {
                  e.preventDefault()
                  onSelect(el.id)
                  const st = e.shiftKey ? 5 : 0.5
                  onPatch(el.id, fitBox(e.altKey ? { x: el.x, y: el.y, w: el.w + d[0] * st, h: el.h + d[1] * st } : { x: el.x + d[0] * st, y: el.y + d[1] * st, w: el.w, h: el.h }))
                } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel && onDelete) { e.preventDefault(); onDelete(el.id) }
                else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && sel && onDuplicate) { e.preventDefault(); onDuplicate(el.id) }
              }}
              title={!readOnly ? `Drag to move${el.kind === 'text' ? ' · double-click to type and format the words' : ''} · arrow keys nudge (Shift: further, Alt: resize) · Delete removes · Ctrl+D copies` : undefined}
              style={{ position: 'absolute', left: `${el.x}%`, top: `${el.y}%`, width: `${el.w}%`, height: `${el.h}%`, cursor: readOnly ? 'default' : 'move', outline: sel ? '2px solid #3aa6ff' : '1px dashed rgba(255,255,255,0.3)' }}>
              {sel && !readOnly && (
                <div aria-label="Resize" onPointerDown={(e) => start(e, el, 'resize')} onPointerMove={move} onPointerUp={end}
                  style={{ position: 'absolute', right: -6, bottom: -6, width: 12, height: 12, background: '#3aa6ff', cursor: 'nwse-resize', borderRadius: 2 }} />
              )}
            </div>
          )
        })}
        {editEl && (
          <InlineTextEditor key={editEl.id} el={editEl} f={resolveFormat(live.format, editEl.format)} w={w} h={h} scale={scale}
            onChange={(t) => onPatch(editEl.id, { text: t })} onDone={stopEditing} />
        )}
        {guides && (
          <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: `${GUIDE}55` }} />
            <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 1, background: `${GUIDE}55` }} />
            {guides.x.map((g) => <div key={`x${g}`} style={{ position: 'absolute', left: `${g}%`, top: 0, bottom: 0, width: 1, background: GUIDE }} />)}
            {guides.y.map((g) => <div key={`y${g}`} style={{ position: 'absolute', top: `${g}%`, left: 0, right: 0, height: 1, background: GUIDE }} />)}
          </div>
        )}
        {slide.elements.length === 0 && (
          <div className="absolute inset-0 grid place-items-center text-sm text-white/70" style={{ pointerEvents: 'none' }}>
            {slide.playback ? `This slide plays “${slide.playback.title}” when it goes live.` : 'Empty slide. Add a text box or picture below.'}
          </div>
        )}
      </div>
    </div>
  )
}
