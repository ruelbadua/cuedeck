import { ChordChartDialog } from './ChordChartDialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, ChevronLeft, ChevronRight, Copy, Image as ImageIcon, Layers, Music, Music2, Plus, Printer, Redo2, Trash2, Undo2, Wand2 } from 'lucide-react'
import { stripChords } from '@shared/chords'
import { resolveFormat } from '@shared/format'
import { resolveMedia } from '@shared/media'
import { SECTION_KINDS } from '@shared/lyrics'
import { colorVar, isSlideColor, sectionColor, type SlideColor } from '@shared/slideColors'
import { flatten } from '@shared/songOps'
import { TEXT_MOTION_CSS, type MotionFx, type TextMotion } from '@shared/textMotion'
import type { TextFormat } from '@shared/types'
import { Backdrop, SlideText, Stage, type MotionPlay } from '../components/OutputView'
import { EditorShell, ed } from './EditorShell'
import { FormatControls } from './FormatControls'
import { MotionPanel } from './MotionPanel'
import { SlideBackgroundControl } from './SlideBackground'
import { ColorSwatches } from './SlideEditor'
import { SongTags } from './SongTags'
import { confirmAsk } from './confirm'
import { useOperator } from './store'
import { useThemes } from './themeStore'

type Tab = 'style' | 'motion' | 'notes'

/**
 * The song editor: one slide at a time, large, with everything about it around it. Style, Motion (IN and OUT effects) and Notes on
 * the left; the slide with its section, words and background in the middle; every slide of the song on the right. Each change is
 * saved as it is made, Undo takes it back, and "Applies to" chooses between this slide and the whole song.
 */
export function SongStudio() {
  const { song, editSong, editSlideText, patchAllSongSlides, addSongSlide, dupSlide, delSlide, undoSong, redoSong, canUndo, canRedo, settings, setDialog, applyThemeToSong, selectedId, select } = useOperator()
  const [chart, setChart] = useState(false)
  const themes = useThemes((s) => s.themes)
  useEffect(() => { void useThemes.getState().load() }, [])
  const flat = useMemo(() => (song ? flatten(song.sections) : []), [song])
  const [current, setCurrent] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('style')
  const [scope, setScope] = useState<'slide' | 'song'>('slide')
  const [preview, setPreview] = useState<MotionPlay | undefined>(undefined)
  const [bgOpen, setBgOpen] = useState(false)
  const [colorFor, setColorFor] = useState<string | null>(null)
  const replay = useRef(0)
  useEffect(() => {
    if (!flat.length) { setCurrent(null); return }
    if (!current || !flat.some((f) => f.slide.id === current)) setCurrent(flat.find((f) => f.slide.id === selectedId)?.slide.id ?? flat[0].slide.id)
  }, [flat, current, selectedId])
  if (!song) {
    return <EditorShell title="Song editor" icon={<Music size={17} />} onClose={() => setDialog(null)}><p className="m-auto text-sm text-muted">Open a song first.</p></EditorShell>
  }
  const idx = Math.max(0, flat.findIndex((f) => f.slide.id === current))
  const cur = flat[idx]
  const slide = cur?.slide
  const sec = cur ? song.sections.find((s) => s.id === cur.sectionId) : undefined
  const go = (i: number) => { const f = flat[Math.max(0, Math.min(flat.length - 1, i))]; if (f) { setCurrent(f.slide.id); select(f.slide.id) } }
  const label = (i: number) => { const f = flat[i]; const s = song.sections.find((x) => x.id === f.sectionId); return s && s.slides.length > 1 ? `${f.sectionLabel} (${f.indexInSection + 1})` : f.sectionLabel }
  const colorOf = (i: number): SlideColor | null => { const f = flat[i]; const s = song.sections.find((x) => x.id === f.sectionId); return isSlideColor(f.slide.color) ? f.slide.color : sectionColor(s?.kind ?? '', s?.label) }
  const { outputWidth: w, outputHeight: h } = settings
  const format: TextFormat = resolveFormat(song.format, slide?.format)
  const media = slide ? resolveMedia(slide.media, song.backgroundMedia) : null
  const setFormat = (p: Partial<TextFormat>) => {
    if (!slide) return
    if (scope === 'song') editSong({ format: { ...song.format, ...p } })
    else editSlideText(slide.id, { format: { ...(slide.format ?? {}), ...p } })
  }
  const setMotion = (m: TextMotion | undefined) => {
    if (!slide) return
    if (scope === 'song') patchAllSongSlides({ motion: m })
    else editSlideText(slide.id, { motion: m })
  }
  const playPreview = (fx: MotionFx, phase: 'in' | 'out') => { replay.current += 1; setPreview({ fx, phase, key: replay.current }) }
  const words = slide ? stripChords(slide.body) : ''
  const tool = 'grid h-9 w-9 place-items-center rounded-lg border border-line bg-raised text-ink hover:border-muted disabled:opacity-40'
  const aligns = [['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const
  const valigns = [['top', AlignVerticalJustifyStart], ['middle', AlignVerticalJustifyCenter], ['bottom', AlignVerticalJustifyEnd]] as const
  return (
    <EditorShell title={song.title || 'Song editor'} icon={<Music size={17} />} onClose={() => setDialog(null)}
      footer={<><span className="text-xs text-muted">{flat.length} slide{flat.length === 1 ? '' : 's'} · {song.sections.length} section{song.sections.length === 1 ? '' : 's'}</span><button className={`${ed.primary} ml-auto`} onClick={() => setDialog(null)}>Done</button></>}>
      <style>{TEXT_MOTION_CSS}</style>
      <div className="flex min-h-0 w-full flex-col">
        {/* Song details and tags */}
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-4 py-2.5">
          <input aria-label="Title" value={song.title} maxLength={200} onChange={(e) => editSong({ title: e.target.value })} className={`${ed.field} min-w-[220px] flex-1 text-base font-semibold`} />
          <input aria-label="Author" placeholder="Author" value={song.author} maxLength={200} onChange={(e) => editSong({ author: e.target.value })} className={`${ed.field} w-56`} />
          <input aria-label="CCLI song number" placeholder="CCLI #" value={song.ccliNumber} maxLength={40} onChange={(e) => editSong({ ccliNumber: e.target.value })} className={`${ed.field} w-32`} />
          <button className={`${ed.btn} border-preview/60 text-preview`} onClick={() => setDialog('chordEditor')}><Music2 size={14} /> Chords</button>
          <button className={ed.btn} title="Print a chord chart or lyric sheet" onClick={() => setChart(true)}><Printer size={14} /> Print</button>
          {chart && <ChordChartDialog kind="song" onClose={() => setChart(false)} />}
        </div>
        <div className="border-b border-line bg-panel px-4 py-2"><SongTags value={song.tags} onChange={(tags) => editSong({ tags })} /></div>
        <div className="flex min-h-0 flex-1">
          {/* Left: Style, Motion, Notes */}
          <aside aria-label="Slide settings" className="flex w-[320px] shrink-0 flex-col border-r border-line bg-panel">
            <div role="tablist" className="m-3 grid grid-cols-3 gap-1 rounded-xl border border-line bg-base p-1">
              {(['style', 'motion', 'notes'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-lg py-1.5 text-sm font-semibold capitalize ${tab === t ? 'bg-ink text-base' : 'text-muted hover:text-ink'}`}>{t}</button>)}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
              {!slide ? <p className="text-xs text-muted">Add a slide on the right.</p> : tab === 'style' ? (
                <div className="flex flex-col gap-3">
                  <div className="flex justify-between">
                    <span className="flex gap-1" role="group" aria-label="Alignment">{aligns.map(([a, I]) => <button key={a} aria-pressed={format.align === a} aria-label={`Align ${a}`} onClick={() => setFormat({ align: a })} className={`grid h-8 w-8 place-items-center rounded-lg ${format.align === a ? 'bg-preview text-onaccent' : 'text-muted hover:bg-raised'}`}><I size={15} /></button>)}</span>
                    <span className="flex gap-1" role="group" aria-label="Position">{valigns.map(([a, I]) => <button key={a} aria-pressed={format.vAlign === a} aria-label={`Text at the ${a}`} onClick={() => setFormat({ vAlign: a })} className={`grid h-8 w-8 place-items-center rounded-lg ${format.vAlign === a ? 'bg-preview text-onaccent' : 'text-muted hover:bg-raised'}`}><I size={15} /></button>)}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-ink">Text styling</h3>
                  <FormatControls value={format} onChange={setFormat} />
                  {scope === 'slide' && slide.format && <button className={ed.btn} onClick={() => editSlideText(slide.id, { format: null })}>Use the song’s style on this slide</button>}
                </div>
              ) : tab === 'motion' ? (
                <MotionPanel value={slide.motion} onChange={setMotion} onPreview={playPreview} />
              ) : (
                <div className="flex flex-col gap-3 text-xs text-muted">
                  <label className="flex flex-col gap-1"><span className="text-sm font-semibold text-ink">Notes</span>Only the stage display shows them, never the audience.
                    <textarea value={slide.notes ?? ''} rows={6} maxLength={2000} onChange={(e) => editSlideText(slide.id, { notes: e.target.value })} className={`${ed.field} resize-y`} placeholder="Band: keys only on this line…" /></label>
                  <label className="flex flex-col gap-1"><span className="text-sm font-semibold text-ink">Second language</span>The same words in another language, shown smaller under the lyrics.
                    <textarea value={slide.alt ?? ''} rows={4} maxLength={5000} onChange={(e) => editSlideText(slide.id, { alt: e.target.value })} className={`${ed.field} resize-y`} /></label>
                </div>
              )}
            </div>
            {slide && tab !== 'notes' && (
              <div className="flex flex-col gap-2 border-t border-line p-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Apply to all slides</span>
                {tab === 'style' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button className={ed.btn} title="Give every slide this slide’s look (and make it the song’s)" onClick={() => { editSong({ format }); patchAllSongSlides({ format: null }) }}><Layers size={14} /> Style</button>
                    <button className={ed.btn} title="Every slide gets this alignment and position" onClick={() => editSong({ format: { ...song.format, align: format.align, vAlign: format.vAlign } })}><AlignCenter size={14} /> Alignment</button>
                  </div>
                ) : <button className={ed.btn} title="Every slide of the song gets these IN and OUT effects" onClick={() => patchAllSongSlides({ motion: slide.motion })}><Layers size={14} /> Animation</button>}
              </div>
            )}
          </aside>

          {/* Middle: the slide */}
          <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            <div className="flex flex-wrap items-center gap-2">
              {slide && <button aria-label="Colour label" title="Colour label" onClick={() => setColorFor(colorFor ? null : slide.id)} className="h-5 w-5 rounded" style={{ background: colorOf(idx) ? colorVar(colorOf(idx)!) : 'transparent', border: '1px solid rgb(var(--c-line))' }} />}
              <select aria-label="Slide" value={current ?? ''} onChange={(e) => go(flat.findIndex((f) => f.slide.id === e.target.value))} className={`${ed.field} w-56 font-semibold`}>
                {flat.map((f, i) => <option key={f.slide.id} value={f.slide.id}>{label(i)}</option>)}
              </select>
              {sec && (
                <select aria-label="Section kind" value={sec.kind} onChange={(e) => useOperator.getState().patchSection(sec.id, { kind: e.target.value })} className={ed.field}>
                  {SECTION_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              )}
              {sec && <input aria-label="Section name" value={sec.label} maxLength={40} onChange={(e) => useOperator.getState().patchSection(sec.id, { label: e.target.value })} className={`${ed.field} w-36`} />}
              <span className="ml-auto flex items-center gap-1.5">
                <button className={tool} aria-label="Undo" disabled={!canUndo} onClick={undoSong}><Undo2 size={15} /></button>
                <button className={tool} aria-label="Redo" disabled={!canRedo} onClick={redoSong}><Redo2 size={15} /></button>
                <span className="mx-2 text-sm tabular-nums text-muted">{flat.length ? idx + 1 : 0} of {flat.length}</span>
                <button className={tool} aria-label="Previous slide" disabled={idx <= 0} onClick={() => go(idx - 1)}><ChevronLeft size={16} /></button>
                <button className={tool} aria-label="Next slide" disabled={idx >= flat.length - 1} onClick={() => go(idx + 1)}><ChevronRight size={16} /></button>
              </span>
            </div>
            {colorFor && slide && colorFor === slide.id && (
              <div className="rounded-xl border border-line bg-panel p-3"><ColorSwatches value={isSlideColor(slide.color) ? slide.color : null} auto={sectionColor(sec?.kind ?? '', sec?.label)} onChange={(c) => { editSlideText(slide.id, { color: c ?? undefined }); setColorFor(null) }} /></div>
            )}
            <div className="mx-auto w-full max-w-[1100px] overflow-hidden rounded-xl border border-line" onMouseLeave={() => setPreview(undefined)}>
              <Stage w={w} h={h}>
                {slide && <Backdrop color={slide.background ?? song.background} media={media} w={w} h={h} motion />}
                {slide && <SlideText key={preview?.key ?? 0} text={words} format={format} w={w} h={h} motion={preview} still={false} />}
              </Stage>
            </div>
            {slide && (
              <>
                <label className="flex flex-col gap-1 text-xs text-muted">Words on this slide (chords in square brackets, like [G]Amazing; the audience never sees them)
                  <textarea aria-label="Slide words" value={slide.body} rows={5} maxLength={5000} onChange={(e) => editSlideText(slide.id, { body: e.target.value })} className={`${ed.field} resize-y font-medium`} />
                </label>
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel px-3 py-2 text-xs text-muted">
                  <button className={ed.btn} aria-expanded={bgOpen} onClick={() => setBgOpen(!bgOpen)}><ImageIcon size={14} /> Background{slide.media && slide.media !== 'none' ? ': own' : slide.media === 'none' ? ': none' : ': song’s'}</button>
                  <span className="flex items-center gap-1.5">Applies to
                    <span role="radiogroup" aria-label="Applies to" className="flex rounded-lg border border-line bg-base p-0.5">
                      {(['slide', 'song'] as const).map((sc) => <button key={sc} role="radio" aria-checked={scope === sc} onClick={() => setScope(sc)} className={`rounded-md px-2.5 py-1 ${scope === sc ? 'bg-raised font-semibold text-ink' : 'hover:text-ink'}`}>{sc === 'slide' ? 'This slide' : 'All slides'}</button>)}
                    </span>
                  </span>
                  <span className="ml-auto flex items-center gap-1.5"><Wand2 size={14} aria-hidden /> Template
                    <select aria-label="Apply a theme" value="" className={ed.field} onChange={async (e) => {
                      const t = themes.find((x) => String(x.id) === e.target.value)
                      if (t && (await confirmAsk(`Apply the theme “${t.name}” to this song? Slides with their own look are reset to it.`))) applyThemeToSong(t.data)
                    }}>
                      <option value="">Choose a theme…</option>{themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </span>
                </div>
                {bgOpen && (
                  <div className="rounded-xl border border-line bg-panel p-3">
                    <SlideBackgroundControl value={{ background: slide.background, media: slide.media }} inheritedColor={song.background} parentName="song"
                      onChange={(p) => editSlideText(slide.id, p as never)} />
                  </div>
                )}
              </>
            )}
          </main>

          {/* Right: the slides */}
          <aside aria-label="Slides" className="flex w-[290px] shrink-0 flex-col border-l border-line bg-panel">
            <div className="flex items-center gap-1.5 p-3">
              <span className="flex-1 text-[11px] font-bold uppercase tracking-wider text-muted">Slides</span>
              <button className={`${ed.primary} px-3 py-1.5`} title="A new slide after this one" onClick={() => { const id = addSongSlide(slide?.id ?? null); if (id) setCurrent(id) }}><Plus size={14} /> New</button>
              <select aria-label="Add a section" value="" className={`${ed.field} w-24 text-xs`} onChange={(e) => { if (e.target.value) { const id = addSongSlide(null, e.target.value); if (id) setCurrent(id) } }}>
                <option value="">+ Section</option>{SECTION_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
              <button className={`${tool} hover:border-live hover:text-live`} aria-label="Delete this slide" disabled={!slide} onClick={async () => { if (slide && (await confirmAsk(`Delete this slide (${label(idx)})?`))) delSlide(slide.id) }}><Trash2 size={15} /></button>
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
              {flat.map((f, i) => {
                const on = f.slide.id === current
                const c = colorOf(i)
                return (
                  <li key={f.slide.id} className={`group mb-1 flex items-center gap-2 rounded-lg border px-2.5 py-2 ${on ? 'border-preview bg-preview/10' : 'border-transparent hover:bg-raised'}`}>
                    <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm" style={{ background: c ? colorVar(c) : 'rgb(var(--c-line))' }} />
                    <button className="min-w-0 flex-1 text-left" onClick={() => go(i)}>
                      <span className="block truncate text-sm font-semibold text-ink">{label(i)}</span>
                      <span className="block truncate text-[11px] text-muted">{stripChords(f.slide.body).split('\n')[0] || '(empty)'}{f.slide.motion ? ' · ✦' : ''}</span>
                    </button>
                    <button className="grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-base hover:text-ink" aria-label={`Duplicate ${label(i)}`} title="Duplicate" onClick={() => dupSlide(f.slide.id)}><Copy size={13} /></button>
                    <button className="grid h-7 w-7 place-items-center rounded-full text-ok hover:bg-ok/15" aria-label={`New slide after ${label(i)}`} title="New slide after this one" onClick={() => { const id = addSongSlide(f.slide.id); if (id) setCurrent(id) }}><Plus size={14} /></button>
                  </li>
                )
              })}
            </ul>
          </aside>
        </div>
      </div>
    </EditorShell>
  )
}
