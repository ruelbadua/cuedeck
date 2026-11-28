import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, Strikethrough, Underline } from 'lucide-react'
import { FontPicker } from './FontPicker'
import type { TextFormat } from '@shared/types'
import { RangeInput } from './RangeInput'

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'

/** Text formatting controls shared by the whole-song and per-slide editors. Changes apply to the preview immediately. */
export function FormatControls({ value, onChange }: { value: TextFormat; onChange: (patch: Partial<TextFormat>) => void }) {
  const aligns = [['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const
  return (
    <div className="grid grid-cols-2 gap-3 text-xs text-muted">
      <div className="col-span-2 flex flex-col gap-1">Font
        <FontPicker value={value.fontFamily} onChange={(f) => onChange({ fontFamily: f })} />
      </div>
      <label className="flex flex-col gap-1">Size {value.fontScale}%
        <RangeInput min={50} max={200} step={5} value={value.fontScale} onChange={(e) => onChange({ fontScale: Number(e.target.value) })} />
      </label>
      <label className="flex flex-col gap-1">Line spacing {value.lineHeight.toFixed(2)}
        <RangeInput min={1} max={2} step={0.05} value={value.lineHeight} onChange={(e) => onChange({ lineHeight: Number(e.target.value) })} />
      </label>
      <label className="flex flex-col gap-1">Safe margin {value.margin}%
        <RangeInput min={0} max={20} step={1} value={value.margin} onChange={(e) => onChange({ margin: Number(e.target.value) })} />
      </label>
      <label className="flex flex-col gap-1">Text position
        <select value={value.vAlign} onChange={(e) => onChange({ vAlign: e.target.value as TextFormat['vAlign'] })} className={field}>
          <option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option>
        </select>
      </label>
      <div className="flex items-center gap-1" role="group" aria-label="Text alignment">
        {aligns.map(([a, Icon]) => (
          <button key={a} aria-pressed={value.align === a} aria-label={`Align ${a}`} onClick={() => onChange({ align: a })}
            className={`rounded border p-2 ${value.align === a ? 'border-preview text-preview' : 'border-line text-muted hover:text-ink'}`}><Icon size={14} /></button>
        ))}
      </div>
      <label className="flex items-center justify-between">Text color
        <input type="color" value={value.color} onChange={(e) => onChange({ color: e.target.value })} className="h-8 w-14 cursor-pointer rounded border border-line bg-base" />
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={value.shadow} onChange={(e) => onChange({ shadow: e.target.checked })} /> Text shadow</label>
      <div className="col-span-2 flex flex-wrap items-center gap-1" role="group" aria-label="Text style">
        {([['bold', Bold, 'Bold'], ['italic', Italic, 'Italic'], ['underline', Underline, 'Underline'], ['strike', Strikethrough, 'Strike through']] as const).map(([k, Icon, label]) => {
          const on = k === 'bold' ? (value.weight ?? (value.bold ? 700 : 400)) >= 600 : !!value[k]
          return <button key={k} type="button" aria-pressed={on} aria-label={label} title={label} onClick={() => onChange(k === 'bold' ? { bold: !on, weight: on ? 400 : 700 } : { [k]: !on })}
            className={`rounded border p-2 ${on ? 'border-preview bg-preview/15 text-preview' : 'border-line text-muted hover:text-ink'}`}><Icon size={14} /></button>
        })}
        <select aria-label="Weight" title="How heavy the letters are" value={value.weight ?? (value.bold ? 700 : 400)} onChange={(e) => onChange({ weight: Number(e.target.value), bold: Number(e.target.value) >= 600 })} className={`${field} ml-auto`}>
          {[[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold'], [900, 'Black']].map(([n, l]) => <option key={n} value={n}>{l}</option>)}
        </select>
      </div>
      <label className="flex flex-col gap-1">Letter spacing {((value.letterSpacing ?? 0) / 100).toFixed(2)} em
        <RangeInput min={-10} max={50} step={1} value={value.letterSpacing ?? 0} onChange={(e) => onChange({ letterSpacing: Number(e.target.value) })} />
      </label>
      <label className="flex flex-col gap-1">Capitals
        <select value={value.caps ?? 'none'} onChange={(e) => onChange({ caps: e.target.value as NonNullable<TextFormat['caps']> })} className={field}>
          <option value="none">As typed</option><option value="upper">ALL CAPITALS</option><option value="lower">all small letters</option><option value="title">Each Word Capital</option>
        </select>
      </label>
      <fieldset className="col-span-2 flex flex-col gap-2 rounded-lg border border-line p-2.5">
        <legend className="px-1">Text background</legend>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2"><input type="checkbox" checked={!!value.boxColor} onChange={(e) => onChange({ boxColor: e.target.checked ? '#000000' : '' })} /> Colour behind the words</label>
          {value.boxColor ? <input type="color" aria-label="Text background colour" value={value.boxColor} onChange={(e) => onChange({ boxColor: e.target.value })} className="ml-auto h-8 w-14 cursor-pointer rounded border border-line bg-base" /> : null}
        </div>
        {value.boxColor ? (
          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2 flex items-center justify-between">Shape
              <select value={value.boxStyle ?? 'block'} onChange={(e) => onChange({ boxStyle: e.target.value as 'block' | 'lines' })} className={field}>
                <option value="block">One panel behind all the text</option><option value="lines">A highlight behind each line</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">See-through {100 - (value.boxOpacity ?? 70)}%
              <RangeInput min={0} max={100} step={5} value={100 - (value.boxOpacity ?? 70)} onChange={(e) => onChange({ boxOpacity: 100 - Number(e.target.value) })} />
            </label>
            <label className="flex flex-col gap-1">Rounded corners
              <RangeInput min={0} max={100} step={5} value={value.boxRadius ?? 20} onChange={(e) => onChange({ boxRadius: Number(e.target.value) })} />
            </label>
            <label className="col-span-2 flex flex-col gap-1">Space around the words
              <RangeInput min={0} max={100} step={5} value={value.boxPad ?? 30} onChange={(e) => onChange({ boxPad: Number(e.target.value) })} />
            </label>
          </div>
        ) : null}
      </fieldset>
    </div>
  )
}
