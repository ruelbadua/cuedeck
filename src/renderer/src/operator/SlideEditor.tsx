import { baseSlideId } from '@shared/arrangements'
import { useEffect, useState } from 'react'
import { Check, Layers, Loader2 } from 'lucide-react'
import { create } from 'zustand'
import { resolveFormat } from '@shared/format'
import { resolveMedia } from '@shared/media'
import { parseReference } from '@shared/bibleRef'
import { colorVar, SLIDE_COLORS, sectionColor, type SlideColor } from '@shared/slideColors'
import { stripChords } from '@shared/chords'
import type { PlaylistItem, PresentationFull, SongFull, SongSlide } from '@shared/types'
import { SlideFrame, Stage } from '../components/OutputView'
import { BackgroundPicker } from './BackgroundPicker'
import { FormatControls } from './FormatControls'
import { SlideBackgroundControl } from './SlideBackground'
import { Modal } from './Panels'
import { useMedia } from './mediaStore'
import { openMode } from './navigation'
import { usePresentations } from './presentationStore'
import { useOperator } from './store'
import { BgColorInput } from './BgColorInput'

/**
 * Edit Content for one slide, from a slide card (pencil, picture button or right-click) or a service item's menu.
 * - A song slide: its words, chords, second language, colour, background and text format, saved to the song in the library.
 * - A text slide in a service: its title, words, colour and background.
 * - A Scripture item: another passage or translation (same look). A media item: another file from the library.
 * - A presentation slide: opens the slide designer on that slide, then comes back to the service.
 */
export type EditTarget =
  | { itemId: number; slideId: string; focus?: 'content' | 'background' } // a slide of a service item (slide ids are `${itemId}:${slideId}`)
  | { presSlideId: string; focus?: 'content' | 'background' } // a slide of the open presentation

interface EditState { target: EditTarget | null; returnTo: { playlistId: number; itemId: number; slideId: string } | null }
export const useSlideEditor = create<EditState>(() => ({ target: null, returnTo: null }))

export function openEditor(t: EditTarget): void {
  if ('presSlideId' in t) { // presentation slides already have a full editor: the designer
    useOperator.getState().select(t.presSlideId)
    useOperator.getState().setDialog('designSlide')
    return
  }
  useSlideEditor.setState({ target: t })
}

/** After the designer closes, go back to the service and the slide that was being edited. Mounted once in the operator window. */
export function useReturnAfterDesign(): void {
  const dialog = useOperator((s) => s.dialog)
  useEffect(() => {
    const back = useSlideEditor.getState().returnTo
    if (dialog !== null || !back) return
    useSlideEditor.setState({ returnTo: null })
    void (async () => {
      await usePresentations.getState().saveNow()
      await openMode('playlists')
      const s = useOperator.getState()
      if (s.playlist?.id !== back.playlistId) await s.openPlaylist(back.playlistId)
      s.selectItem(back.itemId)
      s.select(back.slideId)
    })()
  }, [dialog])
}

const field = 'rounded-lg border border-line bg-base px-2.5 py-2 text-sm text-ink'
const secondary = 'rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink hover:border-muted disabled:opacity-50'
const primary = 'flex items-center gap-1.5 rounded-lg bg-preview px-4 py-2 text-sm font-semibold text-onaccent disabled:opacity-50'

/** The seven colour labels, plus "Automatic" (the section's colour, or none). */
export function ColorSwatches({ value, auto, onChange }: { value: SlideColor | null; auto: SlideColor | null; onChange: (c: SlideColor | null) => void }) {
  return (
    <div role="radiogroup" aria-label="Colour label" className="flex flex-wrap items-center gap-1.5">
      <button role="radio" aria-checked={value === null} onClick={() => onChange(null)} title={auto ? `Automatic (${auto}, from the section)` : 'No colour'}
        className={`flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs ${value === null ? 'border-preview text-ink' : 'border-line text-muted hover:text-ink'}`}>
        {auto ? <span className="h-3 w-3 rounded-full" style={{ background: colorVar(auto) }} /> : <span className="h-3 w-3 rounded-full border border-dashed border-muted" />} Auto
      </button>
      {SLIDE_COLORS.map((c) => (
        <button key={c.id} role="radio" aria-checked={value === c.id} aria-label={c.label} title={c.label} onClick={() => onChange(c.id)}
          className={`grid h-7 w-7 place-items-center rounded-full ring-offset-2 ring-offset-panel ${value === c.id ? 'ring-2 ring-ink' : 'hover:ring-1 hover:ring-muted'}`} style={{ background: colorVar(c.id) }}>
          {value === c.id && <Check size={14} className="text-white" strokeWidth={3} aria-hidden />}
        </button>
      ))}
    </div>
  )
}

/** Saves a changed song and refreshes what shows it (the open service, and the song editor if the same song is open there). */
async function saveSong(song: SongFull): Promise<void> {
  const { id, createdAt: _c, updatedAt: _u, ...input } = song
  await window.api.songs.save(id, input)
  const s = useOperator.getState()
  if (s.song?.id === id) useOperator.setState({ song: { ...song } })
  await s.reloadPlaylist()
}

function SongSlideEditor({ item, slideKey, focus, onDone }: { item: PlaylistItem; slideKey: string; focus: 'content' | 'background'; onDone: () => void }) {
  const settings = useOperator((s) => s.settings)
  const [song, setSong] = useState<SongFull | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { void window.api.songs.get(item.refId as number).then((s) => (s ? setSong(s) : setError('This song is no longer in the library.'))).catch((e: Error) => setError(e.message)) }, [item.refId])
  if (error) return <p role="alert" className="text-live">{error}</p>
  if (!song) return <p className="flex items-center gap-2 text-muted"><Loader2 size={16} className="animate-spin" /> Opening the song…</p>
  const sec = song.sections.find((x) => x.slides.some((sl) => sl.id === slideKey))
  const slide = sec?.slides.find((sl) => sl.id === slideKey)
  if (!sec || !slide) return <p role="alert" className="text-live">This slide is no longer in the song. The song may have been changed elsewhere.</p>
  const patch = (p: Partial<SongSlide>) => setSong({ ...song, sections: song.sections.map((x) => ({ ...x, slides: x.slides.map((sl) => (sl.id === slideKey ? { ...sl, ...p } : sl)) })) })
  const { outputWidth: w, outputHeight: h } = settings
  const format = resolveFormat(song.format, slide.format)
  const save = async () => {
    setBusy(true)
    try { await saveSong(song); onDone() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(260px,320px)] gap-5">
      <div className="flex min-w-0 flex-col gap-3">
        <p className="text-xs text-muted"><b className="text-ink">{song.title}</b> · {sec.label}. Changes are saved to the song in your library, so every service that uses it shows them.</p>
        <label className="flex flex-col gap-1 text-xs text-muted">Words <span>(chords in brackets, like [G]Amazing, are only shown to the band)</span>
          <textarea autoFocus={focus === 'content'} value={slide.body} rows={6} maxLength={5000} onChange={(e) => patch({ body: e.target.value })} className={`${field} resize-y font-mono`} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Second language (shown under the words)
          <textarea value={slide.alt ?? ''} rows={3} maxLength={5000} onChange={(e) => patch({ alt: e.target.value })} className={`${field} resize-y italic`} />
        </label>
        <div className="flex flex-col gap-1.5 text-xs text-muted">Colour label<ColorSwatches value={(slide.color as SlideColor) ?? null} auto={sectionColor(sec.kind, sec.label)} onChange={(c) => patch({ color: c ?? undefined })} /></div>
        <details open={focus === 'background' || !!slide.background || !!slide.media} className="rounded-lg border border-line p-3">
          <summary className="cursor-pointer text-sm font-semibold text-ink">Background</summary>
          <div className="mt-2"><SlideBackgroundControl value={{ background: slide.background, media: slide.media }} inheritedColor={song.background} parentName="song" onChange={(p) => patch(p)} /></div>
        </details>
        <details open={!!slide.format} className="rounded-lg border border-line p-3">
          <summary className="cursor-pointer text-sm font-semibold text-ink">Text format for this slide</summary>
          <label className="mt-2 flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={!!slide.format} onChange={(e) => patch({ format: e.target.checked ? {} : null })} /> Customize text for this slide only</label>
          {slide.format && <div className="mt-2"><FormatControls value={format} onChange={(p) => patch({ format: { ...(slide.format ?? {}), ...p } })} /></div>}
        </details>
      </div>
      <div className="flex flex-col gap-3">
        <div className="overflow-hidden rounded-lg border border-line"><Stage w={w} h={h}><SlideFrame text={stripChords(slide.body)} background={slide.background ?? song.background} format={format} media={resolveMedia(slide.media, song.backgroundMedia)} w={w} h={h} alt={settings.secondLanguage.show && slide.alt ? stripChords(slide.alt) : undefined} altStyle={settings.secondLanguage} /></Stage></div>
        <p className="text-xs text-muted">What is on the audience screen changes when you next send this slide.</p>
        <div className="mt-auto flex justify-end gap-2"><button className={secondary} onClick={onDone}>Cancel</button><button className={primary} disabled={busy} onClick={() => void save()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Save</button></div>
      </div>
    </div>
  )
}

function TextSlideEditor({ item, focus, onDone }: { item: PlaylistItem; focus: 'content' | 'background'; onDone: () => void }) {
  const settings = useOperator((s) => s.settings)
  const updateItemNow = useOperator((s) => s.updateItemNow)
  const [c, setC] = useState(item.custom!)
  const { outputWidth: w, outputHeight: h } = settings
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(260px,320px)] gap-5">
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted">Title<input value={c.title} maxLength={120} onChange={(e) => setC({ ...c, title: e.target.value })} className={field} /></label>
        <label className="flex flex-col gap-1 text-xs text-muted">Words<textarea autoFocus={focus === 'content'} value={c.text} rows={6} maxLength={5000} onChange={(e) => setC({ ...c, text: e.target.value })} className={`${field} resize-y`} /></label>
        <div className="flex flex-col gap-1.5 text-xs text-muted">Colour label<ColorSwatches value={(c.color as SlideColor) ?? null} auto={null} onChange={(col) => setC({ ...c, color: col ?? undefined })} /></div>
        <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
          <label className="flex items-center justify-between text-xs text-muted">Background colour<BgColorInput value={c.background} onChange={(v) => setC({ ...c, background: v })} /></label>
          <BackgroundPicker value={c.media} onChange={(m) => setC({ ...c, media: m })} />
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <div className="overflow-hidden rounded-lg border border-line"><Stage w={w} h={h}><SlideFrame text={c.text} background={c.background} media={c.media} w={w} h={h} /></Stage></div>
        <div className="mt-auto flex justify-end gap-2"><button className={secondary} onClick={onDone}>Cancel</button>
          <button className={primary} onClick={() => void updateItemNow(item.id, { slide: { title: c.title, text: c.text, background: c.background, media: c.media, ...(c.color ? { color: c.color } : {}) } }).then(onDone)}><Check size={15} /> Save</button></div>
      </div>
    </div>
  )
}

function BibleItemEditor({ item, onDone }: { item: PlaylistItem; onDone: () => void }) {
  const updateItemNow = useOperator((s) => s.updateItemNow)
  const [translations, setTranslations] = useState<{ abbreviation: string; name: string }[]>([])
  const [abbr, setAbbr] = useState(item.subtitle.split(' ')[0] ?? '')
  const [ref, setRef] = useState(item.title)
  useEffect(() => { void window.api.bible.translations().then((t) => { setTranslations(t); if (!t.some((x) => x.abbreviation === abbr) && t[0]) setAbbr(t[0].abbreviation) }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const ok = parseReference(ref).ok
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">Change the passage or the translation. The look (verses per slide, background, text) stays as it is.</p>
      <div className="flex gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted">Translation
          <select value={abbr} onChange={(e) => setAbbr(e.target.value)} className={field}>{translations.map((t) => <option key={t.abbreviation} value={t.abbreviation}>{t.name} ({t.abbreviation})</option>)}</select>
        </label>
        <label className="flex flex-1 flex-col gap-1 text-xs text-muted">Passage<input autoFocus value={ref} onChange={(e) => setRef(e.target.value)} className={`${field} ${ok ? '' : 'border-live'}`} placeholder="John 3:16-18" /></label>
      </div>
      {!ok && <p className="text-xs text-live">{(parseReference(ref) as { error?: string }).error}</p>}
      <div className="flex justify-end gap-2"><button className={secondary} onClick={onDone}>Cancel</button><button className={primary} disabled={!ok || !abbr} onClick={() => void updateItemNow(item.id, { bible: { translation: abbr, reference: ref.trim() } }).then(onDone)}><Check size={15} /> Save</button></div>
    </div>
  )
}

function MediaItemEditor({ item, onDone }: { item: PlaylistItem; onDone: () => void }) {
  const updateItemNow = useOperator((s) => s.updateItemNow)
  const openPicker = useMedia((s) => s.openPicker)
  const kind = item.slides[0]?.action ? item.slides[0].action.asset.kind : 'image'
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">This item shows <b>{item.title}</b>. Choose another {kind === 'image' ? 'picture' : kind} from the media library to use instead; its place in the service, its notes and its group stay.</p>
      <div className="flex justify-end gap-2">
        <button className={secondary} onClick={onDone}>Cancel</button>
        <button className={primary} onClick={() => openPicker({ title: 'Choose a different file', types: kind === 'image' ? ['image'] : kind === 'video' ? ['video'] : ['audio'], onPick: (a) => void updateItemNow(item.id, { assetId: a.id }).then(onDone) })}>Choose a file…</button>
      </div>
    </div>
  )
}

/** A presentation slide in a service: set its colour here, or open the designer for everything else. */
function PresentationSlideEditor({ item, slideKey, onDone }: { item: PlaylistItem; slideKey: string; onDone: () => void }) {
  const [pres, setPres] = useState<PresentationFull | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { void window.api.presentations.get(item.refId as number).then((p) => (p ? setPres(p) : setError('This presentation no longer exists.'))) }, [item.refId])
  if (error) return <p role="alert" className="text-live">{error}</p>
  if (!pres) return <p className="flex items-center gap-2 text-muted"><Loader2 size={16} className="animate-spin" /> Opening the presentation…</p>
  const slide = pres.slides.find((s) => s.id === slideKey)
  if (!slide) return <p role="alert" className="text-live">This slide is no longer in the presentation.</p>
  const setColor = async (c: SlideColor | null) => {
    if (pres.builtin) return
    const next = { ...pres, slides: pres.slides.map((s) => (s.id === slideKey ? (c ? { ...s, color: c } : (({ color: _c, ...rest }) => rest)(s)) : s)) }
    setPres(next)
    const { id, builtin: _b, createdAt: _cr, updatedAt: _u, ...input } = next
    await window.api.presentations.save(id, input)
    await useOperator.getState().reloadPlaylist()
  }
  const design = async () => {
    const op = useOperator.getState()
    useSlideEditor.setState({ target: null, returnTo: op.playlist ? { playlistId: op.playlist.id, itemId: item.id, slideId: `${item.id}:${slideKey}` } : null })
    await usePresentations.getState().open(pres.id)
    useOperator.getState().select(slideKey)
    useOperator.getState().setDialog('designSlide')
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">Slide <b>{slide.name}</b> of the presentation <b>{pres.title}</b>. Its text boxes, pictures, shapes and effects are edited in the slide designer; you come back here when you press Done.</p>
      <div className="flex flex-col gap-1.5 text-xs text-muted">Colour label{pres.builtin ? <span>Built-in templates are read only.</span> : <ColorSwatches value={(slide.color as SlideColor) ?? null} auto={null} onChange={(c) => void setColor(c)} />}</div>
      <div className="flex justify-end gap-2">
        <button className={secondary} onClick={onDone}>Close</button>
        <button className={primary} disabled={pres.builtin} onClick={() => void design()}><Layers size={15} /> Open in the slide designer</button>
      </div>
    </div>
  )
}

export function SlideEditorDialog() {
  const target = useSlideEditor((s) => s.target)
  const playlist = useOperator((s) => s.playlist)
  if (!target || 'presSlideId' in target) return null
  const close = () => useSlideEditor.setState({ target: null })
  const item = playlist?.items.find((i) => i.id === target.itemId)
  const slideKey = baseSlideId(target.slideId.slice(target.slideId.indexOf(':') + 1)) // a section repeated by an arrangement edits the song's own slide
  const focus = target.focus ?? 'content'
  const title = !item ? 'Edit content' : item.type === 'song' ? `Edit slide — ${item.title}` : item.type === 'bible' ? 'Edit Scripture' : item.type === 'media' ? 'Change the file' : item.type === 'presentation' ? 'Edit presentation slide' : 'Edit text slide'
  return (
    <Modal title={title} width={item?.type === 'song' || item?.type === 'slide' ? 1000 : 600} onClose={close}>
      {!item ? <p className="text-sm text-muted">That item is no longer in the service.</p>
        : item.missing ? <p className="text-sm text-warn">This item’s content is missing from the library, so there is nothing to edit.</p>
        : item.type === 'song' ? <SongSlideEditor item={item} slideKey={slideKey} focus={focus} onDone={close} />
        : item.type === 'slide' && item.custom ? <TextSlideEditor item={item} focus={focus} onDone={close} />
        : item.type === 'bible' ? <BibleItemEditor item={item} onDone={close} />
        : item.type === 'media' ? <MediaItemEditor item={item} onDone={close} />
        : item.type === 'presentation' ? <PresentationSlideEditor item={item} slideKey={slideKey} onDone={close} />
        : null}
    </Modal>
  )
}

/** Whether a service slide's colour can be changed (songs, presentations and text slides have their own slides; Scripture and media do not). */
export function canColor(item: PlaylistItem | undefined): boolean {
  return !!item && !item.missing && (item.type === 'song' || item.type === 'presentation' || (item.type === 'slide' && !!item.custom))
}

/** Sets the colour label of one slide of a service item, saved where the slide really lives (the song, the presentation or the item). */
export async function setServiceSlideColor(item: PlaylistItem, slideId: string, color: SlideColor | null): Promise<void> {
  const key = baseSlideId(slideId.slice(slideId.indexOf(':') + 1))
  const op = useOperator.getState()
  try {
    if (item.type === 'song' && item.refId !== null) {
      const song = await window.api.songs.get(item.refId)
      if (!song) throw new Error('This song is no longer in the library.')
      await saveSong({ ...song, sections: song.sections.map((sec) => ({ ...sec, slides: sec.slides.map((sl) => (sl.id === key ? withColor(sl, color) : sl)) })) })
    } else if (item.type === 'presentation' && item.refId !== null) {
      const pres = await window.api.presentations.get(item.refId)
      if (!pres) throw new Error('This presentation no longer exists.')
      if (pres.builtin) throw new Error('Built-in templates are read only. Duplicate it first.')
      const { id, builtin: _b, createdAt: _c, updatedAt: _u, ...input } = pres
      await window.api.presentations.save(id, { ...input, slides: input.slides.map((s) => (s.id === key ? withColor(s, color) : s)) })
      await op.reloadPlaylist()
    } else if (item.type === 'slide' && item.custom) {
      const { color: _old, ...c } = item.custom
      await op.updateItemNow(item.id, { slide: { ...c, ...(color ? { color } : {}) } })
    }
  } catch (e) { op.setNotice((e as Error).message) }
}

function withColor<T extends { color?: string }>(x: T, color: SlideColor | null): T {
  if (color) return { ...x, color }
  const { color: _c, ...rest } = x
  return rest as T
}
