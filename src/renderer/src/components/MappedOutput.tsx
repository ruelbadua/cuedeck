import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { blendShare, isPlain, maskLayers, sliceStart, type EdgeBlend, type Part, type ScreenMapping } from '@shared/outputMap'

/**
 * Draws a screen's picture where and how its mapping says: inside its area of the signal (an LED wall), in its shape (rounded,
 * oval, or a picture mask), with soft edges, mirrored for rear projection, and (edge blending) only its slice of one wide picture,
 * fading across the overlap. `aspect` is the whole picture's width / height; `children` draws the whole picture at any width.
 */
export function MappedOutput({ map, part, blend, aspect, children, maskUrl }: { map: ScreenMapping; part: Part; blend: EdgeBlend; aspect: number; children: ReactNode; maskUrl: string | null }) {
  const outer = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = outer.current
    if (!el) return
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const s = part === 'whole' ? 1 : blendShare(blend.overlap)
  const sliceAspect = aspect * s
  // The slice as large as fits in the area, centred.
  const fw = box.h ? Math.min(box.w, box.h * sliceAspect) : box.w
  const fh = fw / sliceAspect
  const layers = maskLayers(map, part, blend, maskUrl)
  const frame: CSSProperties = {
    position: 'relative', width: fw, height: fh, overflow: 'hidden',
    borderRadius: map.mask === 'ellipse' ? '50%' : map.mask === 'rounded' ? `${(map.radius / 100) * Math.min(fw, fh)}px` : undefined,
    transform: map.flipH || map.flipV ? `scale(${map.flipH ? -1 : 1}, ${map.flipV ? -1 : 1})` : undefined,
    ...(layers.length ? {
      maskImage: layers.join(', '), WebkitMaskImage: layers.join(', '),
      maskMode: layers.map((l) => (l.startsWith('url(') ? 'luminance' : 'alpha')).join(', '),
      maskSize: layers.map(() => '100% 100%').join(', '), WebkitMaskSize: layers.map(() => '100% 100%').join(', '),
      maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat',
      maskComposite: layers.map(() => 'intersect').join(', '), WebkitMaskComposite: layers.map(() => 'source-in').join(', ')
    } : {})
  }
  const innerW = fw / s
  return (
    <div style={{ position: 'absolute', left: `${map.area.x}%`, top: `${map.area.y}%`, width: `${map.area.w}%`, height: `${map.area.h}%` }}>
      <div ref={outer} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {fw > 0 && (
          <div style={frame} data-mapped>
            <div style={{ position: 'absolute', top: 0, left: -sliceStart(part, blend.overlap) * innerW, width: innerW, height: fh }}>{children}</div>
          </div>
        )}
      </div>
    </div>
  )
}

/** True when the screen needs the mapping wrapper (something is set, or edge blending is on). */
export const needsMapping = (map: ScreenMapping, part: Part): boolean => part !== 'whole' || !isPlain(map)
