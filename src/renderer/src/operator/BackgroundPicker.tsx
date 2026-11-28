import { useState } from 'react'
import { MOTION_LOOPS, motionLoop } from '@shared/motionLoops'
import { MotionLoopView } from '../components/OutputView'
import { Modal } from './Panels'
import { Film, ImageIcon, Music } from 'lucide-react'
import type { BackgroundMedia, MediaAsset } from '@shared/types'
import { mediaUrl } from '../components/OutputView'
import { useMedia } from './mediaStore'
import { StockDialog } from './StockView'
import { RangeInput } from './RangeInput'

const btn = 'rounded border border-line bg-raised px-2.5 py-1.5 text-xs hover:border-muted'

/** A small preview of a library file: its thumbnail, or an icon when it has none (audio, or not measured yet). */
export function MediaThumb({ asset, className = '' }: { asset: MediaAsset; className?: string }) {
  const Icon = asset.type === 'audio' ? Music : asset.type === 'video' ? Film : ImageIcon
  return asset.hasThumbnail || asset.type === 'image' ? (
    <img src={mediaUrl(asset.hasThumbnail ? 'thumb' : 'asset', asset.id)} alt="" draggable={false} className={`object-cover ${className}`} />
  ) : (
    <div className={`grid place-items-center bg-base text-muted ${className}`}><Icon size={22} aria-hidden /></div>
  )
}

/** A loop drawn small. Moving while `animate` (the picker), still otherwise (lists), so a page of them stays light. */
export function MotionThumb({ id, className = '', animate = false }: { id: string; className?: string; animate?: boolean }) {
  return <div className={`relative overflow-hidden ${className}`}><MotionLoopView id={id} still={!animate} /></div>
}

/** The built-in motion loops, playing, to pick one as a background. */
export function MotionLoopDialog({ current, onPick, onClose }: { current: string | null; onPick: (id: string) => void; onClose: () => void }) {
  return (
    <Modal title="Motion loops" width={860} onClose={onClose}>
      <p className="mb-3 text-xs text-muted">Moving backgrounds built into the app: no files to import, sharp on any screen, and they loop without a seam. Use Darken to keep the words easy to read.</p>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
        {MOTION_LOOPS.map((m) => (
          <li key={m.id}>
            <button onClick={() => { onPick(m.id); onClose() }} aria-pressed={current === m.id}
              className={`block w-full overflow-hidden rounded-lg border-2 text-left ${current === m.id ? 'border-preview' : 'border-line hover:border-muted'}`}>
              <MotionThumb id={m.id} animate className="aspect-video w-full" />
              <span className="flex items-center justify-between bg-raised px-2 py-1.5 text-xs"><span className="font-semibold text-ink">{m.name}</span><span className="text-muted">{m.mood}</span></span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

/** Choose an image or video from the media library, with how much to darken it and how it fills the screen. */
export function BackgroundPicker({ value, onChange }: { value: BackgroundMedia | null; onChange: (m: BackgroundMedia | null) => void }) {
  const library = useMedia((s) => s.library)
  const [stock, setStock] = useState(false)
  const [motion, setMotion] = useState(false)
  const loop = value?.kind === 'motion' && value.motion ? motionLoop(value.motion) : undefined
  const openPicker = useMedia((s) => s.openPicker)
  const asset = value && value.kind !== 'motion' ? library.find((a) => a.id === value.assetId) : undefined
  const choose = () => openPicker({
    title: 'Choose a background', types: ['image', 'video'],
    onPick: (a) => onChange({ assetId: a.id, kind: a.type === 'video' ? 'video' : 'image', dim: value?.dim ?? 30, fit: value?.fit ?? 'cover' })
  })
  return (
    <div className="flex flex-col gap-2 text-xs text-muted">
      {motion && <MotionLoopDialog current={loop?.id ?? null} onClose={() => setMotion(false)}
        onPick={(id) => onChange({ assetId: 0, kind: 'motion', motion: id, dim: value?.dim ?? 20, fit: 'cover' })} />}
      {stock && <StockDialog onClose={() => setStock(false)} onUse={(a) => onChange({ assetId: a.id, kind: a.type === 'video' ? 'video' : 'image', dim: value?.dim ?? 30, fit: value?.fit ?? 'cover' })} />}
      {/* The buttons wrap under the name when the panel is narrow, so nothing is pushed out of sight. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-[180px] flex-1 items-center gap-3">
          {loop ? <MotionThumb id={loop.id} className="h-12 w-20 shrink-0 rounded border border-line" /> : asset ? <MediaThumb asset={asset} className="h-12 w-20 shrink-0 rounded border border-line" /> : <div className="grid h-12 w-20 shrink-0 place-items-center rounded border border-dashed border-line">None</div>}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm text-ink" title={loop ? loop.name : asset?.name}>{loop ? `${loop.name} (motion loop)` : value ? asset?.name ?? 'File removed from the library' : 'No image or video'}</div>
            {value && !asset && !loop && <div className="text-warn">The file is gone, so only the color shows.</div>}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button className={btn} onClick={choose}>{value ? 'Change…' : 'Choose…'}</button>
          <button className={btn} onClick={() => setMotion(true)} title="Built-in moving backgrounds">Motion…</button>
          <button className={btn} onClick={() => setStock(true)} title="Search free photos and videos from Pexels">Stock…</button>
          {value && <button className={btn} onClick={() => onChange(null)}>Remove</button>}
        </div>
      </div>
      {value && (
        <>
          <label className="flex flex-col gap-1">Darken {value.dim}% (keeps lyrics readable)
            <RangeInput min={0} max={80} step={5} value={value.dim} onChange={(e) => onChange({ ...value, dim: Number(e.target.value) })} />
          </label>
          {value.kind !== 'motion' && <label className="flex items-center justify-between">Fit
            <select value={value.fit} onChange={(e) => onChange({ ...value, fit: e.target.value as BackgroundMedia['fit'] })} className="rounded border border-line bg-base px-2 py-1.5 text-sm text-ink">
              <option value="cover">Fill the screen (crop edges)</option><option value="contain">Show the whole picture</option>
            </select>
          </label>}
          {value.kind === 'motion' && <p>Motion loops are drawn by the app and keep moving when only the words change.</p>}
          {value.kind === 'video' && <p>Videos play silently and loop behind the text.</p>}
        </>
      )}
    </div>
  )
}
