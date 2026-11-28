import { useState } from 'react'
import { Layers, Play, Repeat } from 'lucide-react'
import { DEFAULT_MOTION_FX, MOTION_TYPES, MOTIONS, SPEEDS, type MotionEasing, type MotionFx, type MotionSpeed, type TextMotion } from '@shared/textMotion'

const chip = (on: boolean) => `rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${on ? 'border-preview bg-preview text-onaccent' : 'border-line bg-raised text-ink hover:border-muted'}`
const field = 'rounded-lg border border-line bg-base px-2 py-1.5 text-sm text-ink'

/**
 * The Motion tab: how the slide's words arrive (IN) and leave (OUT). Point at an effect to preview it on the slide, click to use it.
 * Speed presets or a custom length, a delay, the easing, and Play once or Loop (IN). Used by the song editor and the slide designer.
 */
export function MotionPanel({ value, onChange, onPreview, onApplyAll, applyLabel = 'Animation' }: {
  value: TextMotion | undefined
  onChange: (m: TextMotion | undefined) => void
  /** Shows an effect on the slide preview (pointing at a chip, or pressing Preview). */
  onPreview?: (fx: MotionFx, phase: 'in' | 'out') => void
  onApplyAll?: () => void
  applyLabel?: string
}) {
  const [phase, setPhase] = useState<'in' | 'out'>('in')
  const cur: MotionFx = value?.[phase] ?? { ...DEFAULT_MOTION_FX, type: 'none' }
  const set = (p: Partial<MotionFx>) => {
    const fx = { ...cur, ...p }
    const next: TextMotion = { ...(value ?? {}), [phase]: fx }
    if (next.in?.type === 'none') delete next.in
    if (next.out?.type === 'none') delete next.out
    onChange(next.in || next.out ? next : undefined)
  }
  const pick = (type: MotionFx['type']) => set(type === 'none' ? { type } : { type, ...(cur.type === 'none' ? { durationMs: SPEEDS.medium, speed: 'medium' as const } : {}) })
  const seconds = (cur.durationMs / 1000).toFixed(cur.durationMs % 100 ? 2 : 1)
  return (
    <div className="flex flex-col gap-4 text-xs text-muted">
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-ink">Animation</h3>
        <p>Point at an effect to preview it on the slide, click to use it.</p>
        <div role="tablist" aria-label="In or out" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-base p-1">
          {(['in', 'out'] as const).map((p) => (
            <button key={p} role="tab" aria-selected={phase === p} onClick={() => setPhase(p)}
              className={`rounded-lg py-2 text-sm font-semibold ${phase === p ? 'bg-preview text-onaccent' : 'text-muted hover:text-ink'}`}>
              {p === 'in' ? 'In' : 'Out'}{value?.[p] ? ' •' : ''}
            </button>
          ))}
        </div>
        <div role="radiogroup" aria-label={`${phase === 'in' ? 'In' : 'Out'} effect`} className="flex flex-wrap gap-1.5">
          {MOTION_TYPES.map((t) => (
            <button key={t} role="radio" aria-checked={cur.type === t} className={chip(cur.type === t)}
              onMouseEnter={() => { if (t !== 'none') onPreview?.({ ...cur, type: t, loop: false }, phase) }}
              onFocus={() => { if (t !== 'none') onPreview?.({ ...cur, type: t, loop: false }, phase) }}
              onClick={() => pick(t)}>{MOTIONS[t].label}</button>
          ))}
        </div>
      </section>
      <section className="flex flex-col gap-2 border-t border-line pt-3">
        <h3 className="text-sm font-semibold text-ink">Timing</h3>
        <fieldset disabled={cur.type === 'none'} className="flex flex-col gap-2 disabled:opacity-50">
          <label className="grid grid-cols-[70px_1fr] items-center gap-2">Speed
            <select className={field} value={cur.speed} onChange={(e) => {
              const sp = e.target.value as MotionSpeed
              set(sp === 'custom' ? { speed: sp } : { speed: sp, durationMs: SPEEDS[sp] })
            }}>
              <option value="slow">Slow (1.2 s)</option><option value="medium">Medium (0.6 s)</option><option value="fast">Fast (0.3 s)</option><option value="custom">Custom</option>
            </select>
          </label>
          <label className="grid grid-cols-[70px_1fr] items-center gap-2">Length
            <span className="flex items-center gap-2">
              <input type="number" aria-label="Length in seconds" min={0.1} max={10} step={0.1} value={seconds} className={`${field} w-24`}
                onChange={(e) => { const v = Math.round(Number(e.target.value) * 1000); if (Number.isFinite(v)) set({ durationMs: Math.max(100, Math.min(10000, v)), speed: 'custom' }) }} />
              <span>seconds{MOTIONS[cur.type].unit !== 'block' ? ` (all ${MOTIONS[cur.type].unit === 'char' ? 'letters' : MOTIONS[cur.type].unit === 'word' ? 'words' : 'lines'})` : ''}</span>
            </span>
          </label>
          <label className="grid grid-cols-[70px_1fr] items-center gap-2">Delay
            <span className="flex items-center gap-2">
              <input type="number" aria-label="Delay in seconds" min={0} max={10} step={0.1} value={(cur.delayMs / 1000).toFixed(1)} className={`${field} w-24`}
                onChange={(e) => { const v = Math.round(Number(e.target.value) * 1000); if (Number.isFinite(v)) set({ delayMs: Math.max(0, Math.min(10000, v)) }) }} />
              <span>seconds {phase === 'in' ? 'after the slide arrives' : 'before the words go'}</span>
            </span>
          </label>
          <label className="grid grid-cols-[70px_1fr] items-center gap-2">Easing
            <select className={field} value={cur.easing} onChange={(e) => set({ easing: e.target.value as MotionEasing })}>
              <option value="smooth">Smooth</option><option value="ease-out">Gentle stop</option><option value="ease-in">Gentle start</option><option value="spring">Springy</option><option value="linear">Even</option>
            </select>
          </label>
          {phase === 'in' && (
            <div className="grid grid-cols-[70px_1fr] items-center gap-2">Playback
              <div role="radiogroup" aria-label="Playback" className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-base p-1">
                <button role="radio" aria-checked={!cur.loop} onClick={() => set({ loop: false })} className={`flex items-center justify-center gap-1 rounded-md py-1.5 ${!cur.loop ? 'bg-raised font-semibold text-ink' : 'hover:text-ink'}`}><Play size={12} /> Play once</button>
                <button role="radio" aria-checked={cur.loop} onClick={() => set({ loop: true })} className={`flex items-center justify-center gap-1 rounded-md py-1.5 ${cur.loop ? 'bg-raised font-semibold text-ink' : 'hover:text-ink'}`}><Repeat size={12} /> Loop</button>
              </div>
            </div>
          )}
          {onPreview && <button className="self-start rounded-lg border border-line bg-raised px-3 py-1.5 text-ink hover:border-muted" onClick={() => onPreview(cur, phase)}><Play size={12} className="mr-1 inline" />Preview {phase === 'in' ? 'In' : 'Out'}</button>}
        </fieldset>
      </section>
      {onApplyAll && (
        <section className="flex flex-col gap-2 border-t border-line pt-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wider">Apply to all slides</h3>
          <button className="flex items-center justify-center gap-2 rounded-lg border border-line bg-raised py-2 text-sm font-semibold text-ink hover:border-muted" onClick={onApplyAll}><Layers size={15} /> {applyLabel}</button>
        </section>
      )}
    </div>
  )
}
