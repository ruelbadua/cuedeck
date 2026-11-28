import { ImageIcon } from 'lucide-react'
import type { BackgroundMedia } from '@shared/types'
import { useState } from 'react'
import { BackgroundPicker, MotionLoopDialog } from './BackgroundPicker'
import { useMedia } from './mediaStore'
import { BgColorInput } from './BgColorInput'

const btn = 'rounded border px-2.5 py-1.5 text-xs'

export interface BackgroundValue { background: string | null; media: BackgroundMedia | 'none' | null }

/**
 * The background controls for ONE slide: its own color, and an image or video of its own, none, or the parent's
 * (the song's or presentation's). Used for songs and presentation slides so every slide can look different.
 */
export function SlideBackgroundControl({ value, inheritedColor, parentName, onChange, onApply }: {
  value: BackgroundValue
  inheritedColor: string
  parentName: string // "song" or "presentation"
  onChange: (patch: Partial<BackgroundValue>) => void
  onApply?: { label: string; run: () => void }[]
}) {
  const openPicker = useMedia((s) => s.openPicker)
  const custom = value.media !== null && value.media !== 'none'
  const [motion, setMotion] = useState(false)
  const choose = () => openPicker({
    title: 'Choose a background for this slide', types: ['image', 'video'],
    onPick: (a) => onChange({ media: { assetId: a.id, kind: a.type === 'video' ? 'video' : 'image', dim: 30, fit: 'cover' } })
  })
  const on = 'border-preview text-preview'
  const off = 'border-line bg-raised text-ink hover:border-muted'
  return (
    <div className="flex flex-col gap-2 text-xs text-muted">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink"><ImageIcon size={14} aria-hidden /> Background for this slide</h3>
      <div className="flex items-center justify-between">
        <label htmlFor="slide-bg-color">Color</label>
        <div className="flex items-center gap-2">
          {value.background && <button className="underline" onClick={() => onChange({ background: null })}>Use the {parentName}’s color</button>}
          <BgColorInput id="slide-bg-color" value={value.background ?? inheritedColor} onChange={(v) => onChange({ background: v })} />
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Image or video on this slide">
        <button aria-pressed={value.media === null} className={`${btn} ${value.media === null ? on : off}`} onClick={() => onChange({ media: null })}>Same as {parentName}</button>
        <button aria-pressed={value.media === 'none'} className={`${btn} ${value.media === 'none' ? on : off}`} onClick={() => onChange({ media: 'none' })}>No image or video</button>
        <button aria-pressed={custom} className={`${btn} ${custom ? on : off}`} onClick={() => (custom ? undefined : choose())}>{custom ? 'Own background' : 'Choose image or video…'}</button>
        {!custom && <button className={`${btn} ${off}`} onClick={() => setMotion(true)} title="Built-in moving backgrounds">Motion loop…</button>}
      </div>
      {motion && <MotionLoopDialog current={null} onClose={() => setMotion(false)} onPick={(id) => onChange({ media: { assetId: 0, kind: 'motion', motion: id, dim: 20, fit: 'cover' } })} />}
      {custom && <BackgroundPicker value={value.media as BackgroundMedia} onChange={(m) => onChange({ media: m ?? null })} />}
      {onApply && (
        <div className="flex flex-wrap gap-1.5">
          {onApply.map((a) => <button key={a.label} className={`${btn} ${off}`} onClick={a.run}>{a.label}</button>)}
        </div>
      )}
    </div>
  )
}
