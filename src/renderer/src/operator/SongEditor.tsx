import { ArrangementBar } from './ArrangementBar'
import { ChordChartDialog } from './ChordChartDialog'
import { useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Copy, Film, GitMerge, ListPlus, Music2, Printer, RotateCcw, Scissors, Trash2, Maximize2, Pencil } from 'lucide-react'
import { parseLyrics, SECTION_KINDS, songToText } from '@shared/lyrics'
import { resolveFormat } from '@shared/format'
import { hasAnyChords, stripChords } from '@shared/chords'
import { resolveMedia } from '@shared/media'
import { flatten } from '@shared/songOps'
import type { DuplicateMatch } from '@shared/types'
import { creditLine, songCredit } from '@shared/ccli'
import { SlideFrame, Stage } from '../components/OutputView'
import { BackgroundPicker } from './BackgroundPicker'
import { SlideBackgroundControl } from './SlideBackground'
import { FormatControls } from './FormatControls'
import { useThemes } from './themeStore'
import { Modal } from './Panels'
import { useOperator } from './store'
import { confirmAsk } from './confirm'
import { BgColorInput } from './BgColorInput'
import { SongTags } from './SongTags'

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'
const btn = 'flex items-center justify-center gap-1.5 rounded border border-line bg-raised px-2 py-2 text-xs hover:border-muted'

export function SongBody() {
  const { song, trash, workTab, setWorkTab, editSong, duplicateSong, deleteSong, restoreSong, playlist, addSongItem, applyThemeToSong, transposeSong, convertSongChords, setDialog } = useOperator()
  const [chart, setChart] = useState(false)
  const themes = useThemes((s) => s.themes)
  const [themeId, setThemeId] = useState('')
  if (!song) {
    return <p className="text-sm text-muted">Select a song from the list, or choose New song to paste lyrics.</p>
  }
  return (
    <section aria-label="Song editor" className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs text-muted">Title
          <input value={song.title} maxLength={200} onChange={(e) => editSong({ title: e.target.value })} className={field} />
        </label>
        <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-xs text-muted">Author or songwriter
          <input value={song.author} maxLength={200} onChange={(e) => editSong({ author: e.target.value })} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Song color
          <BgColorInput value={song.background} onChange={(v) => editSong({ background: v })} />
        </label>
        {trash ? (
          <button className={btn} onClick={() => void restoreSong()}><RotateCcw size={14} /> Restore song</button>
        ) : (
          <>
            {playlist && (
              <button className={`${btn} border-preview text-preview`} onClick={() => void addSongItem(song.id)} title={`Add this song to “${playlist.name}”`}>
                <ListPlus size={14} /> Add to service
              </button>
            )}
            <button className={`${btn} border-preview text-preview`} onClick={() => setDialog('songStudio')} title="The full song editor: one slide at a time with Style, Motion (IN and OUT effects) and Notes"><Maximize2 size={14} /> Song editor</button>
            <button className={btn} onClick={() => setChart(true)} title="Print a chord chart or lyric sheet"><Printer size={14} /> Print</button>
            {chart && <ChordChartDialog kind="song" onClose={() => setChart(false)} />}
            <button className={btn} onClick={() => setDialog('chords')} title="Write chords, set the key and the key the band plays in, and choose what the stage shows"><Music2 size={14} /> Chords{song.key ? ` · ${song.key}` : song.sections.some((s) => s.slides.some((x) => hasAnyChords(x.body))) ? ' ♪' : ''}…</button>
            <button className={btn} onClick={() => void duplicateSong()}><Copy size={14} /> Duplicate</button>
            <button className={`${btn} hover:border-live`} onClick={async () => {
              if (await confirmAsk(`Move “${song.title}” to Deleted songs? You can restore it later. Anything already on the audience screen stays.`)) void deleteSong()
            }}><Trash2 size={14} /> Delete</button>
          </>
        )}
      </div>
      <details className="text-xs text-muted">
        <summary className="cursor-pointer">Copyright, license, language and tags</summary>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">Copyright<input value={song.copyright} maxLength={500} onChange={(e) => editSong({ copyright: e.target.value })} className={field} /></label>
          <label className="flex flex-col gap-1">License information<input value={song.licenseInfo} maxLength={500} onChange={(e) => editSong({ licenseInfo: e.target.value })} className={field} /></label>
          <label className="flex flex-col gap-1">CCLI song number<input value={song.ccliNumber} maxLength={40} onChange={(e) => editSong({ ccliNumber: e.target.value })} className={field} /></label>
          <label className="flex flex-col gap-1">Language<input value={song.language} maxLength={40} onChange={(e) => editSong({ language: e.target.value })} className={field} /></label>
          <div className="col-span-2"><SongTags value={song.tags} onChange={(tags) => editSong({ tags })} /></div>
          <SongCreditPreview />
        </div>
      </details>
      {!trash && <ArrangementBar song={song} />}
      <details className="text-xs text-muted">
        <summary className="cursor-pointer">Key and chords{song.key ? ` (${song.key})` : ''}</summary>
        <div className="mt-2 flex max-w-[640px] flex-col gap-3">
          <p>Type chords inside the lyrics in square brackets, like <code>[G]Amazing [C]grace</code>. The audience never sees them. The stage display shows them above the words, as letters or as Nashville numbers.</p>
          <div><button className={`${btn} border-preview text-preview`} onClick={() => setDialog('chordEditor')}>Open the Chord Editor</button></div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">Song key
              <select aria-label="Song key" value={song.key ?? ''} onChange={(e) => editSong({ key: e.target.value })} className={field}>
                <option value="">Not set</option>
                {['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'].flatMap((k) => [k, `${k}m`]).map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </label>
            <div className="flex items-center gap-1" role="group" aria-label="Transpose this song">
              <button className={btn} onClick={() => transposeSong(-1)} title="Down one half step">Transpose −1</button>
              <button className={btn} onClick={() => transposeSong(1)} title="Up one half step">Transpose +1</button>
            </div>
            <div className="flex items-center gap-1" role="group" aria-label="Write chords as">
              <button className={btn} disabled={!song.key} onClick={() => convertSongChords('numbers')} title={song.key ? 'Rewrite the chords as Nashville numbers' : 'Choose the song key first'}>Chords → numbers</button>
              <button className={btn} disabled={!song.key} onClick={() => convertSongChords('letters')} title={song.key ? 'Rewrite Nashville numbers as chord letters' : 'Choose the song key first'}>Numbers → letters</button>
            </div>
          </div>
          <p>Transposing changes this song itself (Undo brings it back). In a minor key, numbers count from the relative major: in Em, G is 1 and Em is 6m.</p>
        </div>
      </details>
      <details className="text-xs text-muted">
        <summary className="cursor-pointer">Background image or video, and theme</summary>
        <div className="mt-2 grid max-w-[640px] grid-cols-2 gap-6">
          <BackgroundPicker value={song.backgroundMedia} onChange={(m) => editSong({ backgroundMedia: m })} />
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-1">Apply a theme to this song
              <select value={themeId} onChange={(e) => setThemeId(e.target.value)} className={field}>
                <option value="">Choose a theme…</option>
                {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <button className={btn} disabled={!themeId} onClick={async () => {
              const t = themes.find((x) => String(x.id) === themeId)
              if (!t) return
              const overrides = song.sections.some((s) => s.slides.some((x) => x.background || x.media || x.format))
              if (overrides && !await confirmAsk('Some slides have their own background or text format. Applying the theme resets them. Continue?')) return
              applyThemeToSong(t.data)
            }}>Apply theme</button>
            <p>Copies the theme's color, background and text format onto every slide. You can still adjust slides afterwards, and the lyrics are never changed.</p>
          </div>
        </div>
      </details>
      <details className="text-xs text-muted">
        <summary className="cursor-pointer">Text format for every slide in this song</summary>
        <div className="mt-2 max-w-[460px]"><FormatControls value={song.format} onChange={(p) => editSong({ format: { ...song.format, ...p } })} /></div>
      </details>
      <div role="tablist" className="flex gap-1 border-b border-line">
        {(['slides', 'lyrics'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={workTab === t} onClick={() => setWorkTab(t)}
            className={`px-4 py-2 text-sm ${workTab === t ? 'border-b-2 border-preview text-ink' : 'text-muted hover:text-ink'}`}>
            {t === 'slides' ? 'Slides' : 'Lyrics text'}
          </button>
        ))}
      </div>
      {workTab === 'slides' ? <SlideSections /> : <LyricsEditor key={song.id} />}
    </section>
  )
}

function SlideSections() {
  const { song, selectedId, select, goLive, live, settings, delSlide, setDialog, trash } = useOperator()
  if (!song) return null
  const { outputWidth: w, outputHeight: h } = settings
  return (
    <div>
      {song.sections.map((sec) => (
        <div key={sec.id} className="mb-4">
          <h3 className="mb-2 text-sm font-semibold">{sec.label} <span className="text-xs font-normal text-muted">{sec.slides.length} slide{sec.slides.length === 1 ? '' : 's'}</span></h3>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
            {sec.slides.map((sl) => {
              const isLive = live.current?.id === sl.id
              return (
                <li key={sl.id} className="group relative">
                  <button onClick={() => select(sl.id)} onDoubleClick={() => { select(sl.id); goLive() }} aria-pressed={sl.id === selectedId}
                    className={`block w-full rounded border-2 text-left ${isLive ? 'border-live' : sl.id === selectedId ? 'border-preview' : 'border-line hover:border-muted'}`}>
                    <Stage w={w} h={h}><SlideFrame text={stripChords(sl.body)} background={sl.background ?? song.background} format={resolveFormat(song.format, sl.format)} media={resolveMedia(sl.media, song.backgroundMedia)} w={w} h={h} alt={settings.secondLanguage.show && sl.alt ? stripChords(sl.alt) : undefined} altStyle={settings.secondLanguage} /></Stage>
                    <div className="flex items-center justify-between bg-panel px-2 py-1 text-xs">
                      <span className="flex min-w-0 items-center gap-1 truncate text-muted">{sec.label}
                        {sl.media && sl.media !== 'none' && <span title="This slide has its own image or video" aria-label="Own image or video"><Film size={12} aria-hidden /></span>}
                        {sl.background && <span className="inline-block h-2.5 w-2.5 rounded-sm border border-line" style={{ background: sl.background }} title="This slide has its own color" />}
                      </span>
                      {isLive && <span className="font-bold text-live">LIVE</span>}
                    </div>
                  </button>
                  {!trash && (
                    <span className="absolute right-1.5 top-1.5 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <button aria-label={`Edit this ${sec.label} slide`} title="Edit this slide in the song editor" onClick={() => { select(sl.id); setDialog('songStudio') }}
                        className="grid h-7 w-7 place-items-center rounded-md bg-black/70 text-white hover:bg-black/90"><Pencil size={14} aria-hidden /></button>
                      <button aria-label={`Delete this ${sec.label} slide`} title="Delete this slide (Undo brings it back)" onClick={async () => {
                        const first = stripChords(sl.body).split('\n')[0].slice(0, 50)
                        if (await confirmAsk(`Delete this ${sec.label} slide${first ? ` (“${first}”)` : ''}? Undo (Ctrl+Z) brings it back.`)) delSlide(sl.id)
                      }} className="grid h-7 w-7 place-items-center rounded-md bg-black/70 text-white hover:bg-live"><Trash2 size={14} aria-hidden /></button>
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

function LyricsEditor() {
  const { song, settings, applyLyrics, saveSetting, setWorkTab } = useOperator()
  const current = useMemo(() => (song ? songToText(song.sections) : ''), [song])
  const [text, setText] = useState(current)
  const parsed = useMemo(() => parseLyrics(text, settings.songMaxLines), [text, settings.songMaxLines])
  if (!song) return null
  const slideCount = parsed.reduce((n, s) => n + s.slides.length, 0)
  const hasOverrides = song.sections.some((s) => s.slides.some((x) => x.background))
  const apply = async () => {
    if (hasOverrides && !await confirmAsk('Applying lyrics rebuilds the slides and resets any slide-specific background colors. Continue?')) return
    applyLyrics(text)
    setWorkTab('slides')
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">Use a blank line between slides and a line like [Verse 1] or [Chorus] to start a section. Long verses are split automatically; your own blank lines always win. For a second language, put a line of three dashes (<code>---</code>) in the slide and the translation under it.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={16} spellCheck={false} maxLength={100000}
        aria-label="Lyrics text" className={`${field} w-full resize-y font-mono leading-relaxed`} />
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <label className="flex items-center gap-2">Max lines per slide
          <input type="number" min={1} max={12} defaultValue={settings.songMaxLines} className={`${field} w-16`}
            onBlur={(e) => { const v = Number(e.target.value); if (Number.isInteger(v)) void saveSetting('songMaxLines', v) }} />
        </label>
        <span>{slideCount} slide{slideCount === 1 ? '' : 's'} in {parsed.length} section{parsed.length === 1 ? '' : 's'}</span>
        <div className="ml-auto flex gap-2">
          {song.originalImport !== null && (
            <button className={btn} onClick={() => setText(song.originalImport ?? '')}>Load original pasted text</button>
          )}
          <button className={btn} disabled={text === current} onClick={() => setText(current)}>Revert changes</button>
          <button disabled={text === current} onClick={apply} className="rounded bg-preview px-3 py-2 text-xs font-semibold text-onaccent">Apply to slides</button>
        </div>
      </div>
    </div>
  )
}

export function SongSlideProperties() {
  const { song, selectedId, workTab, live, editSlideText, applySlideFormatToSong, applySlideBackground, splitAt, mergeNext, moveSlide, dupSlide, delSlide, patchSection, moveSec, delSec } = useOperator()
  const area = useRef<HTMLTextAreaElement>(null)
  const shell = 'border-l border-line bg-panel p-4 text-sm text-muted'
  if (!song) return <aside className={shell}>Open a song to edit its slides.</aside>
  if (workTab === 'lyrics') return <aside className={shell}>You are editing the lyrics as text. Choose Apply to slides, or switch to Slides to edit one slide at a time.</aside>
  const flat = flatten(song.sections)
  const pos = flat.findIndex((f) => f.slide.id === selectedId)
  if (pos < 0) return <aside className={shell}>Select a slide to edit it.</aside>
  const { slide, sectionId, indexInSection } = flat[pos]
  const sec = song.sections.find((s) => s.id === sectionId)
  if (!sec) return null
  const shown = slide.background ?? song.background
  const dirty = live.current?.id === slide.id && (live.current.text !== stripChords(slide.body) || live.current.background !== shown || (live.current.alt ?? '') !== stripChords(slide.alt ?? '').trim())
  return (
    <aside className="flex flex-col gap-4 overflow-auto border-l border-line bg-panel p-4" aria-label="Properties">
      <h2 className="text-sm font-semibold">Slide</h2>
      {dirty && <p className="rounded border border-warn bg-warn/15 p-2 text-xs text-warn">Edits show on the audience screen only after you press Go Live.</p>}
      <textarea ref={area} value={slide.body} rows={6} maxLength={5000} aria-label="Slide text"
        onChange={(e) => editSlideText(slide.id, { body: e.target.value })} className={`${field} resize-none`} />
      <label className="flex flex-col gap-1 text-xs text-muted">Second language (shown under the words)
        <textarea value={slide.alt ?? ''} rows={3} maxLength={5000} aria-label="Slide text in a second language" placeholder="Optional: the same words in another language"
          onChange={(e) => editSlideText(slide.id, { alt: e.target.value })} className={`${field} resize-none italic`} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button className={btn} onClick={() => splitAt(slide.id, area.current?.selectionStart ?? 0)} title="Divide this slide where the text cursor is"><Scissors size={14} /> Split at cursor</button>
        <button className={btn} disabled={indexInSection >= sec.slides.length - 1} onClick={() => mergeNext(slide.id)}><GitMerge size={14} /> Merge with next</button>
        <button className={btn} disabled={pos === 0} onClick={() => moveSlide(slide.id, -1)}><ArrowUp size={14} /> Move earlier</button>
        <button className={btn} disabled={pos === flat.length - 1} onClick={() => moveSlide(slide.id, 1)}><ArrowDown size={14} /> Move later</button>
        <button className={btn} onClick={() => dupSlide(slide.id)}><Copy size={14} /> Duplicate</button>
        <button className={`${btn} hover:border-live`} onClick={() => delSlide(slide.id)}><Trash2 size={14} /> Delete</button>
      </div>
      <div className="border-t border-line pt-4">
        <SlideBackgroundControl value={{ background: slide.background, media: slide.media }} inheritedColor={song.background} parentName="song"
          onChange={(p) => editSlideText(slide.id, p)}
          onApply={[
            { label: 'Use for all slides in this section', run: async () => { if (await confirmAsk(`Give every slide in “${sec.label}” this slide’s background?`)) applySlideBackground(slide.id, 'section') } },
            { label: 'Use for every slide in the song', run: async () => { if (await confirmAsk('Give every slide in this song this slide’s background?')) applySlideBackground(slide.id, 'song') } }
          ]} />
      </div>
      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={slide.format !== null}
          onChange={(e) => editSlideText(slide.id, { format: e.target.checked ? {} : null })} /> Customize text for this slide</label>
        {slide.format !== null && (
          <>
            <FormatControls value={resolveFormat(song.format, slide.format)} onChange={(p) => editSlideText(slide.id, { format: { ...(slide.format ?? {}), ...p } })} />
            <button className={btn} onClick={() => applySlideFormatToSong(slide.id)}>Apply to the whole song</button>
          </>
        )}
      </div>
      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <h2 className="text-sm font-semibold">Section</h2>
        <input key={`${sec.id}:${sec.label}`} defaultValue={sec.label} maxLength={40} aria-label="Section name" className={field}
          onBlur={(e) => { const v = e.target.value.replace(/[[\]]/g, '').trim(); if (v && v !== sec.label) patchSection(sec.id, { label: v }) }} />
        <select value={SECTION_KINDS.includes(sec.kind as never) ? sec.kind : 'custom'} aria-label="Section type" className={field}
          onChange={(e) => patchSection(sec.id, { kind: e.target.value })}>
          {SECTION_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <div className="grid grid-cols-3 gap-2">
          <button className={btn} disabled={song.sections[0]?.id === sec.id} onClick={() => moveSec(sec.id, -1)} aria-label="Move section up"><ArrowUp size={14} /></button>
          <button className={btn} disabled={song.sections[song.sections.length - 1]?.id === sec.id} onClick={() => moveSec(sec.id, 1)} aria-label="Move section down"><ArrowDown size={14} /></button>
          <button className={`${btn} hover:border-live`} aria-label="Delete section" onClick={async () => {
            if (await confirmAsk(`Delete “${sec.label}” and its ${sec.slides.length} slide${sec.slides.length === 1 ? '' : 's'}?`)) delSec(sec.id)
          }}><Trash2 size={14} /></button>
        </div>
      </div>
    </aside>
  )
}

export function NewSongDialog() {
  const { settings, setDialog, createSong } = useOperator()
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [lyrics, setLyrics] = useState('')
  const [maxLines, setMaxLines] = useState(settings.songMaxLines)
  const [dupes, setDupes] = useState<DuplicateMatch[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const parsed = useMemo(() => parseLyrics(lyrics, maxLines), [lyrics, maxLines])
  const slideCount = parsed.reduce((n, s) => n + s.slides.length, 0)

  const submit = async (force: boolean) => {
    if (!title.trim()) { setError('Enter a title for the song.'); return }
    setBusy(true)
    setError(null)
    try {
      if (!force) {
        const d = await window.api.songs.duplicates({ title, firstSlide: parsed[0]?.slides[0] ?? '' })
        if (d.length) { setDupes(d); setBusy(false); return }
      }
      await createSong({ title, author, lyrics, maxLines })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal title="New song" width={640}>
      <div className="flex flex-col gap-3 text-xs text-muted">
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">Title<input autoFocus value={title} maxLength={200} onChange={(e) => { setTitle(e.target.value); setDupes(null) }} className={field} /></label>
          <label className="flex flex-col gap-1">Author or songwriter<input value={author} maxLength={200} onChange={(e) => setAuthor(e.target.value)} className={field} /></label>
        </div>
        <label className="flex flex-col gap-1">Lyrics (optional)
          <textarea value={lyrics} rows={10} spellCheck={false} onChange={(e) => { setLyrics(e.target.value); setDupes(null) }}
            placeholder={'Paste lyrics here.\nA blank line starts a new slide.\nStart a section with a line like [Verse 1] or [Chorus].'}
            className={`${field} resize-y font-mono`} />
        </label>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2">Max lines per slide
            <input type="number" min={1} max={12} value={maxLines} onChange={(e) => setMaxLines(Math.min(12, Math.max(1, Number(e.target.value) || 4)))} className={`${field} w-16`} />
          </label>
          {lyrics.trim() && <span>{slideCount} slide{slideCount === 1 ? '' : 's'} in {parsed.length} section{parsed.length === 1 ? '' : 's'}</span>}
        </div>
        {dupes && (
          <div role="alert" className="rounded border border-warn bg-warn/15 p-2 text-warn">
            This looks like a song you already have:
            <ul className="mt-1 list-disc pl-5">{dupes.map((d) => <li key={d.id}>{d.title} ({d.reason === 'title' ? 'same title' : 'same opening lyrics'})</li>)}</ul>
          </div>
        )}
        {error && <p role="alert" className="text-live">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className={btn} onClick={() => setDialog(null)}>Cancel</button>
          <button disabled={busy} onClick={() => void submit(dupes !== null)} className="rounded bg-preview px-4 py-2 text-xs font-semibold text-onaccent">
            {dupes ? 'Create anyway' : 'Create song'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

/** What the song credit will read on the audience screen, and whether Settings shows it. */
function SongCreditPreview() {
  const song = useOperator((s) => s.song)
  const cc = useOperator((s) => s.settings.ccli)
  const setDialog = useOperator((s) => s.setDialog)
  if (!song) return null
  const line = creditLine(songCredit(song), cc.licenseNumber)
  return (
    <div className="col-span-2 rounded border border-line bg-base/60 px-3 py-2">
      <div className="mb-0.5 font-semibold text-ink">On screen as</div>
      {line ? <div className="text-ink">{line}</div> : <div>Nothing yet. Add an author, copyright or CCLI song number.</div>}
      <div className="mt-1">{cc.creditMode === 'off' ? 'Song credits are turned off.' : 'Shown according to'} <button className="underline" onClick={() => setDialog('settings')}>Settings → Song credits &amp; CCLI</button>.</div>
    </div>
  )
}
