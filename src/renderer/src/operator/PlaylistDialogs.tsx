import { useEffect, useMemo, useState } from 'react'
import type { BackgroundMedia, BibleTranslation, PresentationSummary, PlaylistSummary, SongSummary } from '@shared/types'
import { buildScriptureSlides } from '@shared/scripture'
import { BackgroundPicker } from './BackgroundPicker'
import { Modal } from './Panels'
import { useOperator } from './store'
import { useAddTarget } from './addTarget'
import { appendToPresentation, passageSlides, presentationSlides, songSlides, textSlide } from './contentSlides'
import { usePresentations } from './presentationStore'
import { BgColorInput } from './BgColorInput'

/** Where the open dialog puts what you choose, and the name of that place for its title. */
function useDestination(): { target: 'service' | 'presentation'; place: string } {
  const target = useAddTarget((t) => t.target)
  const playlist = useOperator((s) => s.playlist)
  const pres = usePresentations((s) => s.pres)
  return { target, place: target === 'service' ? `service “${playlist?.name ?? ''}”` : `presentation “${pres?.title ?? ''}”` }
}

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'
const btn = 'rounded border border-line bg-raised px-3 py-2 text-xs hover:border-muted'
const primary = 'rounded bg-preview px-4 py-2 text-xs font-semibold text-onaccent'
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function NewPlaylistDialog() {
  const { setDialog, createPlaylist } = useOperator()
  const [name, setName] = useState('Sunday service')
  const [eventName, setEventName] = useState('')
  const [date, setDate] = useState(today())
  const [isTemplate, setIsTemplate] = useState(false)
  const [templateId, setTemplateId] = useState<number | null>(null)
  const [templates, setTemplates] = useState<PlaylistSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void window.api.playlists.list(false).then((l) => setTemplates(l.filter((p) => p.isTemplate))).catch(() => undefined)
  }, [])

  const submit = async () => {
    if (!name.trim()) { setError('Enter a name for the playlist.'); return }
    setBusy(true)
    try {
      await createPlaylist({ name: name.trim(), eventName, serviceDate: isTemplate ? null : date || null, isTemplate, templateId })
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }

  return (
    <Modal title="New playlist" width={500}>
      <div className="flex flex-col gap-3 text-xs text-muted">
        <label className="flex flex-col gap-1">Name<input autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} className={field} /></label>
        <label className="flex flex-col gap-1">Event (optional)<input value={eventName} maxLength={120} onChange={(e) => setEventName(e.target.value)} className={field} /></label>
        {!isTemplate && <label className="flex flex-col gap-1">Service date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} /></label>}
        <label className="flex flex-col gap-1">Start from
          <select value={templateId ?? ''} onChange={(e) => { setTemplateId(e.target.value ? Number(e.target.value) : null); if (e.target.value) setIsTemplate(false) }} className={field}>
            <option value="">Empty playlist</option>
            {templates.map((t) => <option key={t.id} value={t.id}>Template: {t.name} ({t.itemCount} items)</option>)}
          </select>
        </label>
        {templateId === null && (
          <label className="flex items-center gap-2"><input type="checkbox" checked={isTemplate} onChange={(e) => setIsTemplate(e.target.checked)} /> Create as a reusable template</label>
        )}
        {error && <p role="alert" className="text-live">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className={btn} onClick={() => setDialog(null)}>Cancel</button>
          <button className={primary} disabled={busy} onClick={() => void submit()}>Create playlist</button>
        </div>
      </div>
    </Modal>
  )
}

export function AddSongDialog() {
  const { setDialog, addSongItem } = useOperator()
  const { target, place } = useDestination()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SongSummary[]>([])
  const [added, setAdded] = useState<Record<number, number>>({})

  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      void window.api.songs.list({ query, trashed: false }).then((r) => { if (live) setResults(r) }).catch(() => undefined)
    }, 120)
    return () => { live = false; clearTimeout(t) }
  }, [query])

  return (
    <Modal title={`Add songs to the ${place}`} width={520}>
      <div className="flex flex-col gap-3 text-xs text-muted">
        <input autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search titles, authors, lyrics"
          aria-label="Search songs" className={field} />
        <ul className="max-h-[320px] overflow-auto rounded border border-line">
          {results.map((s) => (
            <li key={s.id} className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-ink">{s.title}</span>
                <span className="block truncate">{s.author || 'No author'} · {s.slideCount} slides</span>
              </span>
              {added[s.id] ? <span className="text-ok">Added{added[s.id] > 1 ? ` ×${added[s.id]}` : ''}</span> : null}
              <button className={btn} onClick={() => { void (target === 'service' ? addSongItem(s.id) : songSlides(s.id).then(appendToPresentation)).catch((e: Error) => useOperator.getState().setNotice(e.message)); setAdded((a) => ({ ...a, [s.id]: (a[s.id] ?? 0) + 1 })) }}>Add</button>
            </li>
          ))}
          {results.length === 0 && <li className="px-3 py-4">{query ? 'No songs match.' : 'Your library is empty. Create songs in the Songs view first.'}</li>}
        </ul>
        <div className="flex justify-end"><button className={primary} onClick={() => setDialog(null)}>Done</button></div>
      </div>
    </Modal>
  )
}

const PRESETS = ['Welcome', 'Opening prayer', 'Bible reading', 'Sermon title', 'Offering', 'Announcements', 'Closing prayer']

export function AddSlideDialog() {
  const { setDialog, addSlideItem } = useOperator()
  const { target } = useDestination()
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [bg, setBg] = useState('transparent') // new slides are transparent: black on a projector, see-through in OBS
  const [media, setMedia] = useState<BackgroundMedia | null>(null)
  const [error, setError] = useState<string | null>(null)
  const chips = useMemo(() => PRESETS, [])
  const submit = async () => {
    if (!title.trim()) { setError('Give the slide a title so you can find it in the service order.'); return }
    if (target === 'service') await addSlideItem({ title: title.trim(), text, background: bg, media })
    else appendToPresentation([textSlide(title.trim(), text, { background: bg, media })])
    setDialog(null)
  }
  return (
    <Modal title="Add text slide" width={500}>
      <div className="flex flex-col gap-3 text-xs text-muted">
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => <button key={c} className={btn} onClick={() => { setTitle(c); if (!text) setText(c) }}>{c}</button>)}
        </div>
        <label className="flex flex-col gap-1">Title (shown to you only)<input autoFocus value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={field} /></label>
        <label className="flex flex-col gap-1">Slide text<textarea value={text} rows={5} maxLength={5000} onChange={(e) => setText(e.target.value)} className={`${field} resize-none`} /></label>
        <label className="flex items-center justify-between">Background color
          <BgColorInput value={bg} onChange={setBg} />
        </label>
        <BackgroundPicker value={media} onChange={setMedia} />
        {error && <p role="alert" className="text-live">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className={btn} onClick={() => setDialog(null)}>Cancel</button>
          <button className={primary} onClick={() => void submit()}>{target === 'service' ? 'Add to service' : 'Add slide'}</button>
        </div>
      </div>
    </Modal>
  )
}

export function AddPresentationDialog() {
  const { setDialog, addPresentationItem } = useOperator()
  const { target, place } = useDestination()
  const [list, setList] = useState<PresentationSummary[]>([])
  const [query, setQuery] = useState('')
  const [added, setAdded] = useState<Record<number, number>>({})
  useEffect(() => {
    let live = true
    const t = setTimeout(() => { void window.api.presentations.list({ query, templates: false, trashed: false }).then((r) => { if (live) setList(r) }).catch(() => undefined) }, 120)
    return () => { live = false; clearTimeout(t) }
  }, [query])
  return (
    <Modal title={target === 'service' ? `Add a presentation to the ${place}` : `Add the slides of a presentation to the ${place}`} width={520}>
      <div className="flex flex-col gap-3 text-xs text-muted">
        <input autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search presentations" aria-label="Search presentations" className={field} />
        <ul className="max-h-[320px] overflow-auto rounded border border-line">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0">
              <span className="min-w-0 flex-1"><span className="block truncate text-sm text-ink">{p.title}</span><span className="block truncate">{p.slideCount} slide{p.slideCount === 1 ? '' : 's'}</span></span>
              {added[p.id] ? <span className="text-ok">Added{added[p.id] > 1 ? ` ×${added[p.id]}` : ''}</span> : null}
              <button className={btn} onClick={() => { void (target === 'service' ? addPresentationItem(p.id) : presentationSlides(p.id).then(appendToPresentation)).catch((e: Error) => useOperator.getState().setNotice(e.message)); setAdded((a) => ({ ...a, [p.id]: (a[p.id] ?? 0) + 1 })) }}>Add</button>
            </li>
          ))}
          {list.length === 0 && <li className="px-3 py-4">{query ? 'No presentations match.' : 'No presentations yet. Create one in the Presentations view.'}</li>}
        </ul>
        <div className="flex justify-end"><button className={primary} onClick={() => setDialog(null)}>Done</button></div>
      </div>
    </Modal>
  )
}

export function AddBibleDialog() {
  const { setDialog, addBibleItem, settings } = useOperator()
  const { target, place } = useDestination()
  const [translations, setTranslations] = useState<BibleTranslation[]>([])
  const [abbr, setAbbr] = useState(settings.bible.translation ?? '')
  const [text, setText] = useState('')
  const [check, setCheck] = useState<{ ok: boolean; message: string; reference: string; verses?: import('@shared/types').BibleVerse[] } | null>(null)
  useEffect(() => { void window.api.bible.translations().then((t) => { setTranslations(t); setAbbr((a) => (t.some((x) => x.abbreviation === a) ? a : t[0]?.abbreviation ?? '')) }).catch(() => undefined) }, [])
  useEffect(() => {
    let live = true
    if (!abbr || !text.trim()) { setCheck(null); return }
    const t = setTimeout(() => {
      void window.api.bible.passage(abbr, text).then((r) => {
        if (!live) return
        if (!r.ok) { setCheck({ ok: false, message: r.error, reference: '' }); return }
        if (r.passage.verses.length === 0) { setCheck({ ok: false, message: `“${r.passage.reference}” is not in ${abbr}.`, reference: '' }); return }
        const n = buildScriptureSlides(r.passage.verses, abbr, settings.bible.options).length
        setCheck({ ok: true, reference: r.passage.reference, verses: r.passage.verses, message: `${r.passage.reference}: ${r.passage.verses.length} verse${r.passage.verses.length === 1 ? '' : 's'}, ${n} slide${n === 1 ? '' : 's'}${r.passage.missing.length ? ` (not in this translation: ${r.passage.missing.join('; ')})` : ''}` })
      }).catch((e: Error) => { if (live) setCheck({ ok: false, message: e.message, reference: '' }) })
    }, 250)
    return () => { live = false; clearTimeout(t) }
  }, [abbr, text, settings.bible.options])
  return (
    <Modal title={`Add a Bible passage to the ${place}`} width={520}>
      <div className="flex flex-col gap-3 text-xs text-muted">
        {translations.length === 0 ? <p>No Bible translation is installed. Open the Bible view to import one.</p> : (
          <>
            <label className="flex flex-col gap-1">Translation
              <select value={abbr} onChange={(e) => setAbbr(e.target.value)} className={field}>{translations.map((t) => <option key={t.id} value={t.abbreviation}>{t.abbreviation} — {t.name}</option>)}</select>
            </label>
            <label className="flex flex-col gap-1">Passage<input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="John 3:16-18, Ps 23, 1 Cor 13:4-7" className={field} /></label>
            {check && <p role={check.ok ? 'status' : 'alert'} className={check.ok ? 'text-ok' : 'text-live'}>{check.message}</p>}
            <p>It is shown with the look set in the Bible view (verses per slide, theme, background).</p>
          </>
        )}
        <div className="flex justify-end gap-2">
          <button className={btn} onClick={() => setDialog(null)}>Cancel</button>
          <button className={primary} disabled={!check?.ok} onClick={async () => { if (check?.ok) { if (target === 'service') await addBibleItem(abbr, check.reference, settings.bible.options); else appendToPresentation(passageSlides(check.verses ?? [], abbr, settings.bible.options, check.reference)); setDialog(null) } }}>{target === 'service' ? 'Add to service' : 'Add slides'}</button>
        </div>
      </div>
    </Modal>
  )
}
