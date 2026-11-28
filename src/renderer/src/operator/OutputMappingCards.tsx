import { useEffect, useState } from 'react'
import { FlipHorizontal2, FlipVertical2 } from 'lucide-react'
import { AREA_PRESETS, DEFAULT_OUTPUT_MAPPING, blendedAspect, isArea, isPlain, type Area, type MaskShape, type OutputMapping, type ScreenMapping } from '@shared/outputMap'
import { DEFAULT_KEY_STYLE, type KeyStyle } from '@shared/output2'
import type { Settings } from '@shared/types'
import { Card, Row, Toggle } from './settingsUi'
import { RangeInput } from './RangeInput'
import { useMedia } from './mediaStore'

const field = 'rounded-lg border border-line bg-base p-2 text-sm text-ink'
const secondary = 'rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink hover:border-muted'
type Save = <K extends keyof Settings>(key: K, value: Settings[K]) => Promise<unknown>

/** Fill and key: where the words sit, the band behind them, their size, and whether lower thirds and messages come too. */
export function KeyStyleRows({ settings, saveSetting }: { settings: Settings; saveSetting: Save }) {
  const ks = settings.output2.key ?? DEFAULT_KEY_STYLE
  const set = (p: Partial<KeyStyle>) => void saveSetting('output2', { ...settings.output2, key: { ...ks, ...p } })
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-raised/40 p-3" aria-label="Fill and key style">
      <Row label="Where the words go">
        <select aria-label="Key layout" className={field} value={ks.layout} onChange={(e) => set({ layout: e.target.value as KeyStyle['layout'] })}>
          <option value="lower">Lower third (across the bottom)</option>
          <option value="full">Middle of the picture</option>
        </select>
      </Row>
      <Row label="Band behind the words" hint="A dark strip so the words read over any camera shot. The key makes it see-through by the same amount.">
        <Toggle on={ks.band} label="Band behind the words" onChange={(v) => set({ band: v })} />
      </Row>
      {ks.band && <Row label={`Band strength (${ks.bandOpacity}%)`}><RangeInput min={0} max={100} step={5} value={ks.bandOpacity} aria-label="Band strength" onChange={(e) => set({ bandOpacity: Number(e.target.value) })} /></Row>}
      <Row label={`Text size (${ks.size}%)`}><RangeInput min={50} max={200} step={10} value={ks.size} aria-label="Key text size" onChange={(e) => set({ size: Number(e.target.value) })} /></Row>
      <Row label="Lower thirds, messages and props too" hint="What you show from Timers, messages and props also goes to the mixer.">
        <Toggle on={ks.props} label="Include lower thirds and messages" onChange={(v) => set({ props: v })} />
      </Row>
      <span>
        Connect this screen to the mixer's key input (a <b>luma key</b> needs only the fill; a <b>linear key</b> needs fill and key on two inputs, or one wide output
        with <b>Fill and key side by side</b> split by the mixer or a splitter). For side by side, set a custom output size twice as wide, e.g. 3840 × 1080.
      </span>
    </div>
  )
}

/** A custom output size, for an LED wall's own pixel size (e.g. 1152 × 576) or a wide fill-and-key canvas. */
export function CustomSize({ settings, saveSetting }: { settings: Settings; saveSetting: Save }) {
  const [w, setW] = useState(String(settings.outputWidth)), [h, setH] = useState(String(settings.outputHeight))
  useEffect(() => { setW(String(settings.outputWidth)); setH(String(settings.outputHeight)) }, [settings.outputWidth, settings.outputHeight])
  const nw = Math.round(Number(w)), nh = Math.round(Number(h))
  const ok = Number.isFinite(nw) && Number.isFinite(nh) && nw >= 640 && nw <= 7680 && nh >= 360 && nh <= 4320
  const changed = nw !== settings.outputWidth || nh !== settings.outputHeight
  const apply = () => { if (ok && changed) void saveSetting('outputWidth', nw).then(() => saveSetting('outputHeight', nh)) }
  return (
    <Row label="Custom size" hint="Any size from 640 × 360 to 7680 × 4320: use your LED wall's own pixel size, so every LED shows one pixel.">
      <div className="flex items-center gap-1.5">
        <input aria-label="Custom width" inputMode="numeric" className={`${field} w-20`} value={w} onChange={(e) => setW(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && apply()} />
        <span>×</span>
        <input aria-label="Custom height" inputMode="numeric" className={`${field} w-20`} value={h} onChange={(e) => setH(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && apply()} />
        <button className={secondary} disabled={!ok || !changed} onClick={apply}>Set</button>
      </div>
    </Row>
  )
}

const SHAPES: { id: MaskShape; label: string }[] = [
  { id: 'none', label: 'Rectangle' }, { id: 'rounded', label: 'Rounded corners' }, { id: 'ellipse', label: 'Oval or circle' }, { id: 'image', label: 'From a picture' }
]

/** A small drawing of the screen with the picture's area and shape on it. */
function MapPreview({ m }: { m: ScreenMapping }) {
  return (
    <div className="relative aspect-video w-48 shrink-0 overflow-hidden rounded-md border border-line bg-black" aria-hidden>
      <div data-map-preview style={{
        position: 'absolute', left: `${m.area.x}%`, top: `${m.area.y}%`, width: `${m.area.w}%`, height: `${m.area.h}%`,
        borderRadius: m.mask === 'ellipse' ? '50%' : m.mask === 'rounded' ? `${m.radius}%` : 2,
        background: 'linear-gradient(135deg, var(--c-preview, #5b8cff), #9b6bff)',
        boxShadow: m.feather ? `inset 0 0 ${m.feather}px ${m.feather / 2}px #000` : undefined,
        transform: `scale(${m.flipH ? -1 : 1}, ${m.flipV ? -1 : 1})`, display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: '#fff', fontSize: 11, fontWeight: 700
      }}>{m.mask === 'image' ? 'picture mask' : 'Aa'}</div>
    </div>
  )
}

/**
 * Output mapping for one screen: the part of the signal the picture goes in (an LED wall that uses only part of a processor's input),
 * its shape, soft edges, and mirroring for rear projection.
 */
export function MappingCard({ settings, saveSetting }: { settings: Settings; saveSetting: Save }) {
  const mapping = settings.outputMapping ?? DEFAULT_OUTPUT_MAPPING
  const [which, setWhich] = useState<'audience' | 'screen2'>('audience')
  const m = mapping[which]
  const openPicker = useMedia((s) => s.openPicker)
  const maskAsset = useMedia((s) => s.assets.find((a) => a.id === m.maskAssetId))
  const set = (p: Partial<ScreenMapping>) => void saveSetting('outputMapping', { ...mapping, [which]: { ...m, ...p } })
  const setArea = (p: Partial<Area>) => {
    const a = { ...m.area, ...p }
    a.w = Math.min(a.w, 100 - a.x); a.h = Math.min(a.h, 100 - a.y)
    if (isArea(a)) set({ area: a })
  }
  const preset = AREA_PRESETS.findIndex((p) => p.area.x === m.area.x && p.area.y === m.area.y && p.area.w === m.area.w && p.area.h === m.area.h)
  const num = (k: keyof Area, label: string, min: number) => (
    <label className="flex items-center gap-1.5"><span className="w-12">{label}</span>
      <input type="number" aria-label={`Picture ${label.toLowerCase()}`} className={`${field} w-20`} min={min} max={100} step={0.5} value={m.area[k]}
        onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) setArea({ [k]: Math.max(min, Math.min(100, v)) }) }} /> %
    </label>
  )
  return (
    <Card title="Output mapping: LED walls and shaped screens">
      <p>Put the picture in part of the signal, give it a shape, soften its edges, or mirror it for rear projection. The previews in this window stay normal; only the screen changes.</p>
      <div role="tablist" aria-label="Which screen" className="flex gap-1 self-start rounded-lg border border-line bg-raised/40 p-1">
        {(['audience', 'screen2'] as const).map((k) => (
          <button key={k} role="tab" aria-selected={which === k} onClick={() => setWhich(k)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${which === k ? 'bg-preview text-onaccent' : 'text-ink hover:bg-raised'}`}>
            {k === 'audience' ? 'Audience screen' : 'Screen 2'}{!isPlain(mapping[k]) && ' •'}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <MapPreview m={m} />
        <div className="flex min-w-[260px] flex-1 flex-col gap-2">
          <Row label="Picture area">
            <select aria-label="Picture area" className={field} value={preset} onChange={(e) => { const p = AREA_PRESETS[Number(e.target.value)]; if (p) set({ area: p.area }) }}>
              {preset < 0 && <option value={-1}>Custom</option>}
              {AREA_PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
            </select>
          </Row>
          <div className="grid grid-cols-2 gap-2">{num('x', 'Left', 0)}{num('y', 'Top', 0)}{num('w', 'Width', 1)}{num('h', 'Height', 1)}</div>
        </div>
      </div>
      <Row label="Shape">
        <select aria-label="Picture shape" className={field} value={m.mask} onChange={(e) => set({ mask: e.target.value as MaskShape })}>
          {SHAPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Row>
      {m.mask === 'rounded' && <Row label={`Corner size (${m.radius}%)`}><RangeInput min={0} max={50} step={1} value={m.radius} aria-label="Corner size" onChange={(e) => set({ radius: Number(e.target.value) })} /></Row>}
      {m.mask === 'image' && (
        <Row label="Mask picture" hint="White shows the slides, black hides them, grey is in between. Draw it at the screen's shape (e.g. a cross, an arch, a stage set).">
          <div className="flex items-center gap-2">
            <span className="max-w-[160px] truncate">{m.maskAssetId ? (maskAsset ? maskAsset.name : 'Picture chosen') : 'None yet'}</span>
            <button className={secondary} onClick={() => openPicker({ title: 'Choose a mask picture', types: ['image'], onPick: (a) => set({ maskAssetId: a.id }) })}>{m.maskAssetId ? 'Change…' : 'Choose…'}</button>
          </div>
        </Row>
      )}
      <Row label={`Soft edges (${m.feather}%)`} hint="Fades the picture out towards its edges, e.g. onto a stage set."><RangeInput min={0} max={25} step={1} value={m.feather} aria-label="Soft edges" onChange={(e) => set({ feather: Number(e.target.value) })} /></Row>
      <Row label="Mirror" hint="For a projector behind the screen (rear projection) or hung upside down.">
        <div className="flex gap-1.5">
          <button aria-pressed={m.flipH} onClick={() => set({ flipH: !m.flipH })} className={`${secondary} flex items-center gap-1.5 ${m.flipH ? 'border-preview bg-preview/15' : ''}`}><FlipHorizontal2 size={14} aria-hidden /> Left–right</button>
          <button aria-pressed={m.flipV} onClick={() => set({ flipV: !m.flipV })} className={`${secondary} flex items-center gap-1.5 ${m.flipV ? 'border-preview bg-preview/15' : ''}`}><FlipVertical2 size={14} aria-hidden /> Upside down</button>
        </div>
      </Row>
      {!isPlain(m) && <div><button className={secondary} onClick={() => void saveSetting('outputMapping', { ...mapping, [which]: DEFAULT_OUTPUT_MAPPING.audience })}>Reset this screen</button></div>}
    </Card>
  )
}

/**
 * Edge blending: one wide picture across two projectors side by side, overlapped a little and faded so the join cannot be seen. The
 * audience screen is the left projector and Screen 2 the right one; the output size becomes the whole picture.
 */
export function EdgeBlendCard({ settings, saveSetting }: { settings: Settings; saveSetting: Save }) {
  const mapping: OutputMapping = settings.outputMapping ?? DEFAULT_OUTPUT_MAPPING
  const b = mapping.blend
  const even = (n: number) => Math.max(640, Math.min(7680, Math.round(n / 2) * 2))
  // The projector's own width, worked out from the whole picture's width.
  const projectorW = b.on ? settings.outputWidth / (2 - b.overlap / 100) : settings.outputWidth
  const save = (blend: OutputMapping['blend'], width: number) =>
    void saveSetting('outputMapping', { ...mapping, blend }).then(() => (width !== settings.outputWidth ? saveSetting('outputWidth', width) : undefined))
  return (
    <Card title="Edge blending: two projectors, one picture">
      <p>For a wide screen lit by two projectors side by side. The <b>audience screen</b> is the left projector and <b>Screen 2</b> the right one; they overlap and fade into each other so the join disappears.</p>
      <Row label="Blend two projectors" hint={b.on ? `The whole picture is ${settings.outputWidth} × ${settings.outputHeight} (shape ${blendedAspect(projectorW / settings.outputHeight, b.overlap).toFixed(2)} : 1).` : 'Turns the output size into the whole wide picture.'}>
        <Toggle on={b.on} label="Blend two projectors" onChange={(v) => save({ ...b, on: v }, v ? even(projectorW * (2 - b.overlap / 100)) : even(projectorW))} />
      </Row>
      {b.on && (
        <>
          <Row label={`Overlap (${b.overlap}% of one projector)`} hint="Line the projectors up so this much of each lands on the other, then match it here.">
            <RangeInput min={5} max={40} step={1} value={b.overlap} aria-label="Blend overlap" onChange={(e) => { const o = Number(e.target.value); save({ ...b, overlap: o }, even(projectorW * (2 - o / 100))) }} />
          </Row>
          <Row label={`Fade curve (gamma ${b.gamma.toFixed(1)})`} hint="Raise it if the join looks dark, lower it if it looks bright. 2.2 suits most projectors.">
            <RangeInput min={1} max={3} step={0.1} value={b.gamma} aria-label="Blend gamma" onChange={(e) => save({ ...b, gamma: Number(e.target.value) }, settings.outputWidth)} />
          </Row>
          <span>Open both screens, then show the <b>test pattern</b> to line them up. While blending, Screen 2 shows the right half of the audience picture whatever look is chosen above.</span>
        </>
      )}
    </Card>
  )
}
