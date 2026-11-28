import { useEffect, useMemo, useRef, useState } from 'react'
import { Copyright, ImageIcon, Layers, Monitor, RotateCcw, Type } from 'lucide-react'
import { clampBox, DEFAULT_CREDIT_AREA, TEXT_AREA_PRESETS, type AudienceLayout, type Box } from '@shared/audienceLayout'
import { DEFAULT_FORMAT } from '@shared/format'
import { CREDIT_MODES, type CreditMode } from '@shared/ccli'
import type { PropDef, WatermarkSettings } from '@shared/types'
import { AudienceLayoutContext, Backdrop, CreditLine, SlideText, Stage, Watermark } from '../components/OutputView'
import { OverlayLayer, useNow } from '../components/OverlayLayer'
import { initialOverlay } from '@shared/overlays'
import { ed, EditorShell, Slider } from './EditorShell'
import { useMedia } from './mediaStore'
import { ScreenPanel } from './ScreenPanel'
import { useOperator } from './store'
import { confirmAsk } from './confirm'

type Key = 'text' | 'credit' | 'logo' | `prop:${string}`
interface Drag { key: Key; mode: 'move' | 'resize'; sx: number; sy: number; box: Box }

const SAMPLE = 'Amazing grace, how sweet the sound\nThat saved a wretch like me'
const SAMPLE_CREDIT = '“Amazing Grace” John Newton · © Public Domain · CCLI Song #22025'
const CORNERS = [['top-left', 'Top left'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']] as const
const CREDIT_LABEL: Record<CreditMode, string> = { off: 'Never', first: 'First slide', last: 'Last slide', firstLast: 'First and last', all: 'Every slide' }

/** Where a corner-placed logo sits, as a box (the same 2% / 2.5% inset the audience screen uses). */
function logoBox(wm: WatermarkSettings, aspect: number, screen: number): Box {
  const w = wm.sizePct
  const h = Math.min(40, (w * screen) / aspect) // height in % of the screen height
  if (typeof wm.x === 'number' && typeof wm.y === 'number') return { x: wm.x, y: wm.y, w, h }
  const [v, hz] = wm.corner.split('-')
  return { x: hz === 'left' ? 2 : 100 - 2 - w, y: v === 'top' ? 2.5 : 100 - 2.5 - h, w, h }
}

/**
 * The audience display designer: arrange where the lyrics go, where the song credit goes, the logo and the props, on a preview of the
 * audience screen. Like the stage editor: drag a box to move it, drag its blue corner to resize, fine-tune on the right. Saved for
 * every song, Scripture text slide and service, on the audience screen, the second screen and the OBS / vMix page.
 */
export function AudienceEditor() {
  const { settings, saveSetting, setDialog } = useOperator()
  const library = useMedia((s) => s.library)
  const openPicker = useMedia((s) => s.openPicker)
  const now = useNow(500)
  const { outputWidth: W, outputHeight: H } = settings
  const [sel, setSel] = useState<Key>('text')
  // Working copies: the preview follows the pointer at once; settings are saved when a drag ends or a field changes.
  const [lay, setLay] = useState<AudienceLayout>(settings.audienceLayout)
  const [wm, setWm] = useState<WatermarkSettings>(settings.watermark)
  const [props, setProps] = useState<PropDef[]>(settings.props)
  const dragging = useRef<Drag | null>(null)
  const area = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!dragging.current) { setLay(settings.audienceLayout); setWm(settings.watermark); setProps(settings.props) } }, [settings.audienceLayout, settings.watermark, settings.props])

  const logo = library.find((a) => a.id === wm.assetId)
  const logoAspect = logo?.width && logo?.height ? logo.width / logo.height : 1
  const screenAspect = W / H

  const boxOf = (k: Key): Box | null => {
    if (k === 'text') return lay.textArea
    if (k === 'credit') return lay.creditArea
    if (k === 'logo') return wm.enabled && wm.assetId ? logoBox(wm, logoAspect, screenAspect) : null
    const p = props.find((x) => `prop:${x.id}` === k)
    return p ? { x: p.x, y: p.y, w: p.w, h: p.h } : null
  }
  /** Applies a box to the working copy (and, with `save`, to the settings). */
  const setBox = (k: Key, b: Box, save: boolean) => {
    if (k === 'text' || k === 'credit') {
      const next = { ...lay, [k === 'text' ? 'textArea' : 'creditArea']: clampBox(b) }
      setLay(next); if (save) void saveSetting('audienceLayout', next)
    } else if (k === 'logo') {
      const size = Math.min(40, Math.max(3, Math.round(b.w)))
      const next = { ...wm, sizePct: size, x: Math.round(Math.min(100 - size, Math.max(0, b.x)) * 2) / 2, y: Math.round(Math.min(98, Math.max(0, b.y)) * 2) / 2 }
      setWm(next); if (save) void saveSetting('watermark', next)
    } else {
      const c = clampBox(b, { w: 2, h: 2 })
      const next = props.map((p) => (`prop:${p.id}` === k ? { ...p, ...c } : p))
      setProps(next); if (save) void saveSetting('props', next)
    }
  }
  const start = (e: React.PointerEvent, k: Key, mode: Drag['mode']) => {
    e.stopPropagation(); setSel(k)
    const b = boxOf(k)
    if (!b) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    dragging.current = { key: k, mode, sx: e.clientX, sy: e.clientY, box: b }
  }
  const move = (e: React.PointerEvent) => {
    const d = dragging.current, el = area.current
    if (!d || !el) return
    const r = el.getBoundingClientRect()
    const dx = ((e.clientX - d.sx) / r.width) * 100, dy = ((e.clientY - d.sy) / r.height) * 100
    const b = d.box
    setBox(d.key, d.mode === 'move' ? { ...b, x: b.x + dx, y: b.y + dy } : { ...b, w: b.w + dx, h: b.h + dy }, false)
  }
  const end = () => {
    const d = dragging.current
    dragging.current = null
    if (!d) return
    const b = boxOf(d.key)
    if (b) setBox(d.key, b, true)
  }

  const layers: { key: Key; label: string; icon: typeof Type; note: string }[] = useMemo(() => [
    { key: 'text', label: 'Lyrics and text', icon: Type, note: lay.textArea ? 'Own area' : 'Whole screen' },
    { key: 'credit', label: 'Song credit (CCLI)', icon: Copyright, note: lay.creditArea ? 'Own area' : 'Along the bottom' },
    { key: 'logo', label: 'Logo', icon: ImageIcon, note: wm.enabled && wm.assetId ? (typeof wm.x === 'number' ? 'Placed freely' : 'In a corner') : 'Off' },
    ...props.map((p) => ({ key: `prop:${p.id}` as Key, label: p.name || 'Prop', icon: Layers, note: p.kind === 'image' ? 'Picture prop' : p.kind === 'text' ? 'Text prop' : p.kind === 'timer' ? 'Timer prop' : 'Clock prop' }))
  ], [lay, wm, props])

  const selBox = boxOf(sel)
  const selProp = sel.startsWith('prop:') ? props.find((p) => `prop:${p.id}` === sel) : undefined
  const numbers = (b: Box) => (
    <div className="grid grid-cols-4 gap-2">
      {(['x', 'y', 'w', 'h'] as const).map((k) => (
        <label key={k} className={ed.label}>{k === 'x' ? 'Left' : k === 'y' ? 'Top' : k === 'w' ? 'Wide' : 'High'}
          <input type="number" aria-label={k} min={0} max={100} step={0.5} value={Math.round(b[k] * 2) / 2} disabled={sel === 'logo' && k === 'h'}
            onChange={(e) => setBox(sel, { ...b, [k]: Number(e.target.value) }, true)} className={ed.field} />
        </label>
      ))}
    </div>
  )

  return (
    <EditorShell title="Audience display" icon={<Monitor size={17} />} onClose={() => setDialog(null)}
      footer={<><span className="text-xs text-muted">Applies to lyrics and text slides on the audience screen, Screen 2 and the OBS / vMix page. Presentation and Scripture slides keep their own boxes.</span><button className={`${ed.primary} ml-auto`} onClick={() => setDialog(null)}>Done</button></>}>
      {/* left: what is on the screen */}
      <aside aria-label="On the audience screen" className="flex w-[280px] shrink-0 flex-col gap-3 overflow-auto border-r border-line bg-panel p-4">
        <h3 className={ed.section}>On the screen</h3>
        <ul className="flex flex-col gap-1">
          {layers.map((l) => (
            <li key={l.key}>
              <button aria-current={sel === l.key} onClick={() => setSel(l.key)}
                className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left ${sel === l.key ? 'border-preview bg-preview/10' : 'border-line bg-raised hover:border-muted'}`}>
                <l.icon size={15} aria-hidden className="shrink-0 text-preview" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm text-ink">{l.label}</span><span className="block text-[11px] text-muted">{l.note}</span></span>
              </button>
            </li>
          ))}
        </ul>
        {props.length === 0 && <p className="text-xs text-muted">Props (logos, text, timers and clocks over the slides) are made in Audience display → Props, and can be placed here.</p>}
        <p className="text-xs text-muted">Messages keep their own position (lower third, top or centre), set in Audience display → Messages.</p>
      </aside>

      {/* centre: the screen */}
      <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto p-4">
        <div ref={area} aria-label="Audience screen preview" className="relative w-full select-none overflow-hidden rounded-xl border border-line" style={{ aspectRatio: `${W} / ${H}` }} onPointerDown={() => setSel(sel)}>
          <AudienceLayoutContext.Provider value={lay}>
            <Stage w={W} h={H}>
              <div style={{ position: 'relative', width: W, height: H }}>
                <Backdrop color="#14233f" media={{ assetId: 0, kind: 'motion', motion: 'sunset-horizon', dim: 25, fit: 'cover' }} w={W} h={H} />
                <SlideText text={SAMPLE} format={{ ...DEFAULT_FORMAT, bold: true, shadow: true }} w={W} h={H} />
                {settings.ccli.creditMode !== 'off' || lay.creditArea ? <CreditLine text={SAMPLE_CREDIT} w={W} h={H} scale={settings.ccli.creditScale} /> : null}
                <Watermark cfg={wm} />
                <OverlayLayer overlay={initialOverlay} settings={{ ...settings, props }} w={W} h={H} now={now} previewProps={props.map((p) => p.id)} />
              </div>
            </Stage>
          </AudienceLayoutContext.Provider>
          {/* handles */}
          {layers.map((l) => {
            const b = boxOf(l.key)
            if (!b) return null
            const on = sel === l.key
            return (
              <div key={l.key} role="button" tabIndex={0} aria-label={`${l.label} box`} aria-pressed={on} onPointerDown={(e) => start(e, l.key, 'move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
                onKeyDown={(e) => {
                  const step = e.shiftKey ? 5 : 0.5
                  const d = e.key === 'ArrowLeft' ? [-step, 0] : e.key === 'ArrowRight' ? [step, 0] : e.key === 'ArrowUp' ? [0, -step] : e.key === 'ArrowDown' ? [0, step] : null
                  if (d) { e.preventDefault(); setBox(l.key, { ...b, x: b.x + d[0], y: b.y + d[1] }, true) }
                }}
                style={{ position: 'absolute', left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%`, cursor: 'move', touchAction: 'none', outline: on ? '2px solid #3aa6ff' : '1px dashed rgba(255,255,255,0.45)', background: on ? 'rgb(58 166 255 / .08)' : undefined }}>
                {on && <span className="pointer-events-none absolute -top-5 left-0 whitespace-nowrap rounded bg-[#3aa6ff] px-1.5 py-0.5 text-[10px] font-semibold text-black">{l.label}</span>}
                {on && <div aria-label="Resize" onPointerDown={(e) => start(e, l.key, 'resize')} onPointerMove={move} onPointerUp={end} style={{ position: 'absolute', right: -6, bottom: -6, width: 12, height: 12, background: '#3aa6ff', cursor: 'nwse-resize', borderRadius: 2 }} />}
              </div>
            )
          })}
        </div>
        <p className="text-xs text-muted">Sample words over a motion loop. Drag a box to move it and its blue corner to resize; arrow keys nudge the selected box (Shift for bigger steps).</p>
        <ScreenPanel kind="audience" />
      </main>

      {/* right: details */}
      <aside aria-label="Inspector" className="flex w-[300px] shrink-0 flex-col gap-4 overflow-auto border-l border-line bg-panel p-4">
        {sel === 'text' && (
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-ink">Lyrics and text</h3>
            <p className="text-xs text-muted">Where the words of songs and text slides go. The words are still aligned and sized by each song or theme, inside this area.</p>
            <div className="grid grid-cols-2 gap-1.5">
              {TEXT_AREA_PRESETS.map((p) => {
                const on = JSON.stringify(p.box) === JSON.stringify(lay.textArea)
                return <button key={p.id} aria-pressed={on} onClick={() => { const next = { ...lay, textArea: p.box }; setLay(next); void saveSetting('audienceLayout', next) }}
                  className={`rounded-lg border px-2 py-1.5 text-xs ${on ? 'border-preview bg-preview/15 text-ink' : 'border-line bg-raised text-muted hover:text-ink'}`}>{p.label}</button>
              })}
            </div>
            {selBox ? numbers(selBox) : <p className="text-xs text-muted">Whole screen: each slide uses its own safe margin. Pick an area above to place the words yourself.</p>}
          </div>
        )}
        {sel === 'credit' && (
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-ink">Song credit (CCLI)</h3>
            <label className={ed.label}>Show it on
              <select className={ed.field} value={settings.ccli.creditMode} onChange={(e) => void saveSetting('ccli', { ...settings.ccli, creditMode: e.target.value })}>{CREDIT_MODES.map((m) => <option key={m} value={m}>{CREDIT_LABEL[m]}</option>)}</select>
            </label>
            <Slider label="Text size" value={settings.ccli.creditScale} min={50} max={200} step={10} unit="%" onChange={(v) => void saveSetting('ccli', { ...settings.ccli, creditScale: v })} />
            <div className="flex gap-1.5">
              <button aria-pressed={!lay.creditArea} className={`${ed.btn} flex-1`} onClick={() => { const next = { ...lay, creditArea: null }; setLay(next); void saveSetting('audienceLayout', next) }}>Along the bottom</button>
              <button aria-pressed={!!lay.creditArea} className={`${ed.btn} flex-1`} onClick={() => { const next = { ...lay, creditArea: lay.creditArea ?? DEFAULT_CREDIT_AREA }; setLay(next); void saveSetting('audienceLayout', next) }}>Place it myself</button>
            </div>
            {selBox && numbers(selBox)}
          </div>
        )}
        {sel === 'logo' && (
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-ink">Logo</h3>
            <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={wm.enabled} disabled={!wm.assetId} onChange={(e) => { const next = { ...wm, enabled: e.target.checked }; setWm(next); void saveSetting('watermark', next) }} /> Show the logo on the audience screen</label>
            <button className={ed.btn} onClick={() => openPicker({ title: 'Choose your logo', types: ['image'], onPick: (a) => { const next = { ...wm, assetId: a.id, enabled: true }; setWm(next); void saveSetting('watermark', next) } })}><ImageIcon size={13} /> {wm.assetId ? `Change (${logo?.name ?? 'image'})…` : 'Choose an image…'}</button>
            {wm.assetId && (
              <>
                <Slider label="Size (of the screen width)" value={wm.sizePct} min={3} max={40} step={1} unit="%" onChange={(v) => { const next = { ...wm, sizePct: v }; setWm(next); void saveSetting('watermark', next) }} />
                <Slider label="Opacity" value={wm.opacity} min={10} max={100} step={5} unit="%" onChange={(v) => { const next = { ...wm, opacity: v }; setWm(next); void saveSetting('watermark', next) }} />
                <label className={ed.label}>Snap to a corner
                  <select className={ed.field} value={typeof wm.x === 'number' ? '' : wm.corner} onChange={(e) => { if (!e.target.value) return; const { x: _x, y: _y, ...rest } = wm; const next = { ...rest, corner: e.target.value as WatermarkSettings['corner'] }; setWm(next); void saveSetting('watermark', next) }}>
                    <option value="" disabled>Placed freely</option>{CORNERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                {selBox && numbers(selBox)}
                <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={wm.showOnStage} onChange={(e) => { const next = { ...wm, showOnStage: e.target.checked }; setWm(next); void saveSetting('watermark', next) }} /> Also on the stage display</label>
              </>
            )}
          </div>
        )}
        {selProp && selBox && (
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-ink">{selProp.name || 'Prop'}</h3>
            <p className="text-xs text-muted">Props show over the slides when you switch them on (strip above the controls, a macro or a look). They are all shown here so you can place them.</p>
            <Slider label="Opacity" value={selProp.opacity} min={10} max={100} step={5} unit="%" onChange={(v) => { const next = props.map((p) => (p.id === selProp.id ? { ...p, opacity: v } : p)); setProps(next); void saveSetting('props', next) }} />
            {selProp.kind !== 'image' && <Slider label="Text size" value={selProp.fontScale} min={40} max={400} step={10} unit="%" onChange={(v) => { const next = props.map((p) => (p.id === selProp.id ? { ...p, fontScale: v } : p)); setProps(next); void saveSetting('props', next) }} />}
            {numbers(selBox)}
          </div>
        )}
        <div className="mt-auto border-t border-line pt-3">
          <button className={`${ed.btn} w-full`} onClick={async () => {
            if (!await confirmAsk('Put the lyrics, the song credit and the logo back where they started? Props keep their places.')) return
            const next = { textArea: null, creditArea: null }; setLay(next); void saveSetting('audienceLayout', next)
            const { x: _x, y: _y, ...rest } = wm; setWm(rest); void saveSetting('watermark', rest)
          }}><RotateCcw size={13} /> Reset the layout</button>
        </div>
      </aside>
    </EditorShell>
  )
}
