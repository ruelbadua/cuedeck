import { useEffect, useRef, useState } from 'react'
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowDown, ArrowUp, Camera, Circle, Copy, Diamond, FolderOpen, ImageIcon, Layers, Plus, RectangleHorizontal, Redo2, Square, Trash2, Triangle, Type, Undo2 } from 'lucide-react'
import { resolveFormat } from '@shared/format'
import { liveSlideOf } from '@shared/slideElements'
import type { ShapeKind } from '@shared/design'
import type { SlideElement } from '@shared/types'
import { Backdrop, SlideFrame, SlideText, Stage, type MotionPlay } from '../components/OutputView'
import { TEXT_MOTION_CSS } from '@shared/textMotion'
import { MotionPanel } from './MotionPanel'
import { BackgroundPicker } from './BackgroundPicker'
import { ed, EditorShell } from './EditorShell'
import { FormatControls } from './FormatControls'
import { ArtGenerator, FillControls, FxControls, ShapePicker } from './ObjectControls'
import { SlideCanvas } from './SlideCanvas'
import { useMedia } from './mediaStore'
import { usePresentations } from './presentationStore'
import { useOperator } from './store'
import { useThemes } from './themeStore'
import { confirmAsk } from './confirm'
import { BgColorInput } from './BgColorInput'

type Tab = 'object' | 'slide' | 'motion' | 'themes' | 'generate'
const TABS: { id: Tab; label: string }[] = [{ id: 'object', label: 'Object' }, { id: 'slide', label: 'Slide' }, { id: 'motion', label: 'Motion' }, { id: 'themes', label: 'Themes' }, { id: 'generate', label: 'Generate' }]
const kindName = (e: SlideElement): string => e.kind === 'shape' ? 'Shape' : e.kind === 'camera' ? 'Camera (video input)' : e.kind === 'image' ? 'Picture' : e.kind === 'web' ? 'Web page' : 'Text'

const ALIGN: { label: string; icon: typeof Type; to: (e: SlideElement) => Partial<SlideElement> }[] = [
  { label: 'Align left', icon: AlignStartVertical, to: () => ({ x: 0 }) },
  { label: 'Center horizontally', icon: AlignCenterVertical, to: (e) => ({ x: Math.round((100 - e.w) / 2 * 2) / 2 }) },
  { label: 'Align right', icon: AlignEndVertical, to: (e) => ({ x: 100 - e.w }) },
  { label: 'Align top', icon: AlignStartHorizontal, to: () => ({ y: 0 }) },
  { label: 'Center vertically', icon: AlignCenterHorizontal, to: (e) => ({ y: Math.round((100 - e.h) / 2 * 2) / 2 }) },
  { label: 'Align bottom', icon: AlignEndHorizontal, to: (e) => ({ y: 100 - e.h }) }
]

const ADD: { label: string; icon: typeof Type; kind: 'text' | 'image' | 'shape' | 'camera'; shape?: ShapeKind }[] = [
  { label: 'Text', icon: Type, kind: 'text' }, { label: 'Rectangle', icon: Square, kind: 'shape', shape: 'rect' }, { label: 'Rounded box', icon: RectangleHorizontal, kind: 'shape', shape: 'rounded' },
  { label: 'Ellipse', icon: Circle, kind: 'shape', shape: 'ellipse' }, { label: 'Triangle', icon: Triangle, kind: 'shape', shape: 'triangle' }, { label: 'Diamond', icon: Diamond, kind: 'shape', shape: 'diamond' },
  { label: 'Picture', icon: ImageIcon, kind: 'image' }, { label: 'Camera input', icon: Camera, kind: 'camera' }
]

/**
 * The audience display designer: build a slide out of text, shapes, pictures and the live camera; fill and style each one;
 * set a background (picked or generated here); and apply a theme across every slide with one click.
 */
export function SlideDesigner() {
  const setDialog = useOperator((s) => s.setDialog)
  const { selectedId, select } = useOperator()
  const P = usePresentations()
  const { pres, selectedElementId } = P
  const themes = useThemes((s) => s.themes)
  const openPicker = useMedia((s) => s.openPicker)
  const [tab, setTab] = useState<Tab>('object')
  const [notice, setNotice] = useState('')
  const [dragging, setDragging] = useState<string | null>(null)
  const [motionPreview, setMotionPreview] = useState<MotionPlay | undefined>(undefined)
  const previewKey = useRef(0)
  const [dropAt, setDropAt] = useState<number | null>(null)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => { if (themes.length === 0) void useThemes.getState().load() }, [themes.length])
  const slide = pres?.slides.find((s) => s.id === selectedId) ?? pres?.slides[0] ?? null
  useEffect(() => { if (pres && slide && selectedId !== slide.id) select(slide.id) }, [pres, slide, selectedId, select])
  const el = slide?.elements.find((e) => e.id === selectedElementId) ?? null
  useEffect(() => { if (el) setTab('object') }, [selectedElementId]) // eslint-disable-line react-hooks/exhaustive-deps
  const { outputWidth: w, outputHeight: h } = useOperator((s) => s.settings)

  if (!pres || !slide) {
    return (
      <EditorShell title="Audience display designer" icon={<Layers size={17} />} onClose={() => setDialog(null)}>
        <p className="m-auto text-sm text-muted">Open a presentation first (Presentations in the top bar), then open the designer again.</p>
      </EditorShell>
    )
  }
  const ro = pres.builtin
  const addLocal = async (f: File) => {
    try {
      let bytes: Uint8Array
      if (f.type === 'image/png' || f.type === 'image/jpeg') bytes = new Uint8Array(await f.arrayBuffer())
      else { // webp, gif, bmp...: redraw as PNG, which is what the library stores
        const bmp = await createImageBitmap(f)
        const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height
        c.getContext('2d')?.drawImage(bmp, 0, 0)
        const blob: Blob | null = await new Promise((res) => c.toBlob(res, 'image/png'))
        if (!blob) throw new Error('That picture could not be read.')
        bytes = new Uint8Array(await blob.arrayBuffer())
      }
      const r = await window.api.slides.savePicture(f.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Picture', bytes)
      await useMedia.getState().load()
      P.addPicture(slide.id, r.asset.id)
      setNotice('Picture added to the slide and your media library.')
    } catch (e) { setNotice((e as Error).message || 'That picture could not be added.') }
  }
  const patch = (p: Partial<SlideElement>) => el && P.patchElement(slide.id, el.id, p)
  return (
    <EditorShell title={`Audience display designer — ${pres.title}`} icon={<Layers size={17} />} onClose={() => setDialog(null)}
      footer={<><span className="text-xs text-muted">{pres.slides.length} slide{pres.slides.length === 1 ? '' : 's'}</span>{notice && <span role="status" className="text-xs text-ok">{notice}</span>}<button className={`${ed.primary} ml-auto`} onClick={() => setDialog(null)}>Done</button></>}>
      {/* left: slide list */}
      <aside aria-label="Slides" className="flex w-[240px] shrink-0 flex-col gap-2 overflow-auto border-r border-line bg-panel p-3">
        <div className="flex items-center gap-1.5">
          <h3 className={`${ed.section} flex-1`}>Slides</h3>
          <button className={ed.btn} disabled={ro} aria-label="New slide" onClick={() => P.addSlide('blank')}><Plus size={14} /></button>
          <button className={ed.btn} disabled={ro} aria-label="Duplicate slide" onClick={() => P.duplicateSlide(slide.id)}><Copy size={14} /></button>
          <button className={`${ed.btn} hover:border-live`} disabled={ro || pres.slides.length < 2} aria-label="Delete slide" onClick={async () => { if (await confirmAsk(`Delete the slide “${slide.name}”?`)) P.deleteSlide(slide.id) }}><Trash2 size={14} /></button>
        </div>
        <p className="text-[11px] leading-snug text-muted">Drag a slide to move it. Each slide has its own Duplicate and Delete.</p>
        {pres.slides.map((s, i) => {
          const live = liveSlideOf(pres, s)
          const on = s.id === slide.id
          return (
            <div key={s.id} draggable={!ro} role="group" aria-label={`Slide ${i + 1}: ${s.name}`}
              onDragStart={(e) => { e.dataTransfer.setData('application/x-shepherd-slide', s.id); e.dataTransfer.effectAllowed = 'move'; setDragging(s.id) }}
              onDragEnd={() => { setDragging(null); setDropAt(null) }}
              onDragOver={(e) => { if (!dragging) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); setDropAt(e.clientY < r.top + r.height / 2 ? i : i + 1) }}
              onDrop={(e) => {
                e.preventDefault()
                const id = e.dataTransfer.getData('application/x-shepherd-slide')
                const from = pres.slides.findIndex((x) => x.id === id)
                if (from >= 0 && dropAt !== null) { const to = dropAt > from ? dropAt - 1 : dropAt; if (to !== from) P.moveSlideTo(id, to) }
                setDragging(null); setDropAt(null)
              }}
              className={`group relative rounded-lg ${dragging === s.id ? 'opacity-40' : ''}`}>
              {dropAt === i && dragging && <span aria-hidden className="absolute -top-1.5 left-0 right-0 h-0.5 rounded bg-preview" />}
              {dropAt === i + 1 && i === pres.slides.length - 1 && dragging && <span aria-hidden className="absolute -bottom-1.5 left-0 right-0 h-0.5 rounded bg-preview" />}
              <button aria-current={on} onClick={() => select(s.id)} title={ro ? undefined : 'Click to edit · drag to move'}
                className={`flex w-full cursor-grab flex-col gap-1 rounded-lg border p-1.5 text-left active:cursor-grabbing ${on ? 'border-preview bg-preview/10' : 'border-line bg-raised hover:border-muted'}`}>
                <Stage w={w} h={h}><SlideFrame text={live.text} background={live.background} format={live.format} media={live.media} elements={live.elements} w={w} h={h} /></Stage>
                <span className="truncate pr-14 text-xs text-ink">{i + 1}. {s.name}</span>
              </button>
              {!ro && (
                <span className={`absolute bottom-1.5 right-1.5 flex gap-1 ${on ? '' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'}`}>
                  <button className="grid h-6 w-6 place-items-center rounded-md border border-line bg-panel text-muted hover:text-ink" aria-label={`Duplicate slide ${i + 1}`} title="Duplicate this slide" onClick={() => P.duplicateSlide(s.id)}><Copy size={12} /></button>
                  <button className="grid h-6 w-6 place-items-center rounded-md border border-line bg-panel text-muted hover:border-live hover:text-live disabled:opacity-40" aria-label={`Delete slide ${i + 1}`} title="Delete this slide" disabled={pres.slides.length < 2}
                    onClick={async () => { if (await confirmAsk(`Delete the slide “${s.name}”?`)) P.deleteSlide(s.id) }}><Trash2 size={12} /></button>
                </span>
              )}
            </div>
          )
        })}
      </aside>
      {/* centre: the slide */}
      <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto p-4">
        <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Add to the slide">
          <button disabled={ro} className={`${ed.primary} px-4 py-2 text-sm`} onClick={() => P.addElement(slide.id, 'text')}><Type size={16} aria-hidden /> Textbox</button>
          <button disabled={ro} className={ed.btn} title="Add image from the media library" onClick={() => openPicker({ title: 'Choose a picture', types: ['image'], onPick: (a) => P.addPicture(slide.id, a.id) })}><ImageIcon size={15} aria-hidden /> Add image</button>
          <button disabled={ro} className={ed.btn} title="Add a picture from this computer" onClick={() => file.current?.click()}><FolderOpen size={15} aria-hidden /> Add local image</button>
          <input ref={file} type="file" accept="image/*" hidden aria-label="Local image file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void addLocal(f) }} />
          <button disabled={ro || !el} className={ed.btn} title="Duplicate the selected object" onClick={() => el && P.duplicateElement(slide.id, el.id)}><Copy size={15} aria-hidden /> Duplicate</button>
          {ADD.filter((a) => a.kind !== 'text' && a.kind !== 'image').map((a) => (
            <button key={a.label} disabled={ro} className={ed.btn} title={a.label} aria-label={a.label} onClick={() => P.addElement(slide.id, a.kind, a.shape)}><a.icon size={15} aria-hidden /></button>
          ))}
          <span className="mx-1 h-5 w-px bg-line" />
          {ALIGN.map((a) => (
            <button key={a.label} disabled={ro || !el} className={ed.btn} title={a.label} aria-label={a.label} onClick={() => el && patch(a.to(el))}><a.icon size={15} aria-hidden /></button>
          ))}
          <span className="mx-1 h-5 w-px bg-line" />
          <button className={ed.btn} disabled={ro || !el} title="Bring forward" aria-label="Bring forward" onClick={() => el && P.moveElement(slide.id, el.id, 1)}><ArrowUp size={15} /></button>
          <button className={ed.btn} disabled={ro || !el} title="Send backward" aria-label="Send backward" onClick={() => el && P.moveElement(slide.id, el.id, -1)}><ArrowDown size={15} /></button>
          <button className={`${ed.btn} hover:border-live`} disabled={ro || !el} title="Delete object" aria-label="Delete object" onClick={() => el && P.deleteElement(slide.id, el.id)}><Trash2 size={15} /></button>
          <span className="mx-1 h-5 w-px bg-line" />
          <button className={ed.btn} onClick={P.undo} aria-label="Undo"><Undo2 size={15} /></button>
          <button className={ed.btn} onClick={P.redo} aria-label="Redo"><Redo2 size={15} /></button>
        </div>
        <SlideCanvas pres={pres} slide={slide} selectedElementId={selectedElementId} readOnly={ro} onSelect={P.selectElement} onPatch={(id, p) => P.patchElement(slide.id, id, p)}
          onDelete={(id) => P.deleteElement(slide.id, id)} onDuplicate={(id) => P.duplicateElement(slide.id, id)} />
        <p className="text-xs text-muted">Drag an object to move it, or pick it and use the arrow keys (Shift: further, Alt: resize). Drag its blue corner to resize. Delete removes it, Ctrl+D copies it. Objects at the bottom of the list are in front.</p>
      </main>

      {/* right: inspector */}
      <aside aria-label="Inspector" className="flex w-[320px] shrink-0 flex-col border-l border-line bg-panel">
        <div role="tablist" className="flex border-b border-line">
          {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`flex-1 px-2 py-2.5 text-xs ${tab === t.id ? 'border-b-2 border-preview font-semibold text-ink' : 'text-muted hover:text-ink'}`}>{t.label}</button>)}
        </div>
        <fieldset disabled={ro} className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
          {ro && <p className="rounded border border-line bg-base p-2 text-xs text-muted">Built-in template (read only). Duplicate it to edit a copy.</p>}
          {tab === 'object' && !el && <p className="text-xs text-muted">Click an object on the slide to style it, or add one with the buttons above the slide.</p>}
          {tab === 'object' && el && (
            <>
              <h3 className="text-sm font-semibold text-ink">{kindName(el)}</h3>
              {el.kind === 'text' && (
                <>
                  <textarea value={el.text} rows={4} maxLength={5000} aria-label="Text" onChange={(e) => patch({ text: e.target.value })} className={`${ed.field} h-24 shrink-0 resize-none`} />
                  <p className="text-[11px] leading-snug text-muted">Tip: double-click the box on the slide to type there and make single words bold, italic, coloured or highlighted.</p>
                  <FormatControls value={resolveFormat(pres.format, el.format)} onChange={(p) => patch({ format: { ...(el.format ?? {}), ...p } })} />
                </>
              )}
              {(el.kind === 'shape' || el.kind === 'camera') && <ShapePicker value={el.shape ?? 'rect'} onChange={(s) => patch({ shape: s })} />}
              {el.kind === 'shape' && <FillControls fill={el.fill} onChange={(f) => patch({ fill: f })} />}
              {el.kind === 'image' && (
                <div className="flex items-center gap-2 text-xs text-muted">
                  <span className="min-w-0 flex-1 truncate text-ink">{el.assetId ? 'Picture chosen' : 'No picture chosen'}</span>
                  <button className={ed.btn} onClick={() => openPicker({ title: 'Choose a picture', types: ['image'], onPick: (a) => patch({ assetId: a.id }) })}>{el.assetId ? 'Change…' : 'Choose…'}</button>
                </div>
              )}
              {el.kind === 'image' && (
                <label className={ed.label}>Fit<select className={ed.field} value={el.fit} onChange={(e) => patch({ fit: e.target.value as 'cover' | 'contain' })}><option value="contain">Show the whole picture</option><option value="cover">Fill the box</option></select></label>
              )}
              <h4 className={ed.section}>Effects</h4>
              <FxControls el={el} onChange={(fx) => patch({ fx })} />
              <h4 className={ed.section}>Position and size</h4>
              <div className="grid grid-cols-4 gap-2">
                {(['x', 'y', 'w', 'h'] as const).map((k) => (
                  <label key={k} className={ed.label}>{k === 'x' ? 'Left' : k === 'y' ? 'Top' : k === 'w' ? 'Width' : 'Height'}
                    <input type="number" aria-label={k} min={0} max={100} step={0.5} value={el[k]} onChange={(e) => patch({ [k]: Number(e.target.value) })} className={ed.field} />
                  </label>
                ))}
              </div>
              <div className="flex gap-2">
                <button className={ed.btn} onClick={() => P.moveElement(slide.id, el.id, 1)} title="Bring forward"><ArrowUp size={14} /> Forward</button>
                <button className={ed.btn} onClick={() => P.moveElement(slide.id, el.id, -1)} title="Send backward"><ArrowDown size={14} /> Back</button>
                <button className={`${ed.btn} hover:border-live`} onClick={() => P.deleteElement(slide.id, el.id)}><Trash2 size={14} /> Delete</button>
              </div>
            </>
          )}
          {tab === 'motion' && (
            <>
              <p className="text-xs text-muted">How this slide’s words arrive and leave on the screens. Text boxes move together; a box with its own build animation (Object tab) also plays that.</p>
              <div className="overflow-hidden rounded-lg border border-line" onMouseLeave={() => setMotionPreview(undefined)}>
                <style>{TEXT_MOTION_CSS}</style>
                <Stage w={w} h={h}>
                  <Backdrop color={liveSlideOf(pres, slide).background} media={liveSlideOf(pres, slide).media ?? null} w={w} h={h} motion />
                  <SlideText key={motionPreview?.key ?? 0} text={liveSlideOf(pres, slide).text} elements={slide.elements} format={pres.format} w={w} h={h} motion={motionPreview} still={false} />
                </Stage>
              </div>
              <MotionPanel value={slide.motion} onChange={(m) => P.patchSlide(slide.id, { motion: m })}
                onPreview={(fx, phase) => { previewKey.current += 1; setMotionPreview({ fx, phase, key: previewKey.current }) }}
                onApplyAll={ro ? undefined : () => P.setAllMotion(slide.motion)} />
            </>
          )}
          {tab === 'slide' && (
            <>
              <label className={ed.label}>Slide name<input className={ed.field} value={slide.name} maxLength={80} onChange={(e) => P.patchSlide(slide.id, { name: e.target.value })} /></label>
              <h4 className={ed.section}>Background</h4>
              <label className="flex items-center justify-between text-xs text-muted">Color
                <BgColorInput label="Slide color" value={slide.background ?? pres.background} onChange={(v) => P.patchSlide(slide.id, { background: v })} />
              </label>
              <BackgroundPicker value={slide.media && slide.media !== 'none' ? slide.media : null} onChange={(m) => P.patchSlide(slide.id, { media: m })} />
              <div className="flex gap-2">
                <button className={ed.btn} onClick={() => P.patchSlide(slide.id, { background: null, media: null })}>Use the presentation’s background</button>
                <button className={ed.btn} onClick={() => { P.applyBackgroundToAll(slide.id); setNotice('Background applied to every slide.') }}>Apply to all slides</button>
              </div>
            </>
          )}
          {tab === 'themes' && (
            <>
              <p className="text-xs text-muted">One click sets the background and text look of every slide in this presentation.</p>
              <ul className="flex flex-col gap-1.5">
                {themes.map((t) => (
                  <li key={t.id}>
                    <button onClick={() => { P.applyThemeData(t.data); setNotice(`Theme “${t.name}” applied to all slides.`) }} className="flex w-full items-center gap-3 rounded-lg border border-line bg-raised p-2 text-left hover:border-muted">
                      <span className="grid h-9 w-14 shrink-0 place-items-center rounded border border-line text-xs font-bold" style={{ background: t.data.background, color: t.data.format.color }}>Aa</span>
                      <span className="min-w-0 flex-1 truncate text-sm text-ink">{t.name}</span>
                      <span className="text-xs text-preview">Apply</span>
                    </button>
                  </li>
                ))}
                {themes.length === 0 && <li className="text-xs text-muted">No themes yet. Make one under More → Themes and templates.</li>}
              </ul>
            </>
          )}
          {tab === 'generate' && (
            <>
              <p className="text-xs text-muted">Make a background picture right here. It is saved to your media library and used as this slide’s background.</p>
              <ArtGenerator aspect={w / h} onUse={(id) => { P.patchSlide(slide.id, { media: { assetId: id, kind: 'image', dim: 0, fit: 'cover' } }); setNotice('Generated background applied to this slide.') }} />
            </>
          )}
        </fieldset>
      </aside>

    </EditorShell>
  )
}
