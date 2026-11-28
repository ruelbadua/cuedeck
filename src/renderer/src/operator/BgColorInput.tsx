import { TRANSPARENT } from '@shared/format'

const CHECKER = 'repeating-conic-gradient(#8a8f99 0% 25%, #d7dbe2 0% 50%) 50% / 10px 10px'

/**
 * A slide background colour with a Transparent choice. A transparent slide is black on a projector or TV, and see-through in OBS,
 * vMix and other video switchers (the browser source's transparent mode), so words and graphics can sit over a camera.
 */
export function BgColorInput({ value, onChange, label = 'Background colour', id }: { value: string; onChange: (v: string) => void; label?: string; id?: string }) {
  const clear = value === TRANSPARENT
  return (
    <span className="flex items-center gap-2">
      <button type="button" aria-pressed={clear} title="Transparent: black on a projector, see-through in OBS and vMix"
        onClick={() => onChange(clear ? '#14233f' : TRANSPARENT)}
        className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs ${clear ? 'border-preview bg-preview/15 text-preview' : 'border-line text-muted hover:text-ink'}`}>
        <span aria-hidden className="h-3.5 w-3.5 rounded-sm border border-line" style={{ background: CHECKER }} /> Transparent
      </button>
      <input id={id} type="color" aria-label={label} value={clear ? '#000000' : value} onChange={(e) => onChange(e.target.value)}
        className={`h-8 w-14 cursor-pointer rounded border border-line bg-base ${clear ? 'opacity-40' : ''}`} />
    </span>
  )
}
