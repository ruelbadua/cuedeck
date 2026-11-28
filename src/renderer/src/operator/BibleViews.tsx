import { BibleCatalogDialog } from './BibleCatalog'
import { useEffect, useMemo, useState } from 'react'
import { Download, Trash2 } from 'lucide-react'
import { BOOKS, bookName } from '@shared/bibleBooks'
import { THEME_PRESETS } from '@shared/themes'
import type { BibleImportMeta } from '@shared/types'
import { SlideFrame, Stage } from '../components/OutputView'
import { BackgroundPicker } from './BackgroundPicker'
import { useBible } from './bibleStore'
import { FormatControls } from './FormatControls'
import { Modal } from './Panels'
import { usePresentations } from './presentationStore'
import { useThemes } from './themeStore'
import { useOperator } from './store'
import { scriptureToPresSlides } from './bibleStore'
import { RangeInput } from './RangeInput'
import { confirmAsk } from './confirm'

const field = 'rounded border border-line bg-base px-2 py-1.5 text-sm text-ink'
const btn = 'rounded border border-line bg-raised px-3 py-2 text-xs hover:border-muted disabled:opacity-45'

export function BibleSidebar() {
  const { translations, selectTranslation, show, importFile, addSample, removeTranslation, busy } = useBible()
  const bible = useOperator((s) => s.settings.bible)
  const current = useBible((s) => s.current)()
  const [catalog, setCatalog] = useState(false)
  void addSample
  return (
    <section aria-label="Bible translations" className="flex min-h-0 flex-1 flex-col border-t border-line">
      <div className="flex flex-col gap-2 p-2">
        <button className="flex items-center justify-center gap-1.5 rounded bg-preview px-2 py-1.5 text-xs font-semibold text-onaccent disabled:opacity-45" disabled={busy !== null} onClick={() => setCatalog(true)}><Download size={13} aria-hidden /> Download a Bible…</button>
        <button className={btn} disabled={busy !== null} onClick={() => void importFile()}>Import translation…</button>
        {catalog && <BibleCatalogDialog onClose={() => setCatalog(false)} />}
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
        <h3 className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Translations</h3>
        <ul>
          {translations.map((t) => (
            <li key={t.id} className="flex items-center gap-1">
              <button onClick={() => void selectTranslation(t.abbreviation)} aria-current={current === t.abbreviation} title={`${t.copyright}${t.license ? ` — ${t.license}` : ''}`}
                className={`min-w-0 flex-1 rounded px-2 py-1.5 text-left ${current === t.abbreviation ? 'bg-raised' : 'hover:bg-raised/60'}`}>
                <span className="block truncate text-sm">{t.abbreviation} — {t.name}</span>
                <span className="block truncate text-xs text-muted">{t.verseCount.toLocaleString()} verses</span>
              </button>
              <button aria-label={`Remove ${t.abbreviation}`} title="Remove this translation" className="rounded p-1.5 text-muted hover:text-live"
                onClick={async () => { if (await confirmAsk(`Remove ${t.name} from this computer? Playlist items that use it will show as missing until you import it again.`)) void removeTranslation(t) }}><Trash2 size={14} /></button>
            </li>
          ))}
          {translations.length === 0 && <li className="px-2 py-2 text-xs text-muted">No translation installed yet.</li>}
        </ul>
        {bible.recents.length > 0 && (
          <>
            <h3 className="px-2 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wide text-muted">Recent passages</h3>
            <ul>
              {bible.recents.map((r) => (
                <li key={`${r.translation}:${r.reference}`}>
                  <button className="w-full truncate rounded px-2 py-1 text-left text-sm hover:bg-raised/60" onClick={async () => { await selectTranslation(r.translation); void show(r.reference) }}>
                    {r.reference} <span className="text-xs text-muted">{r.translation}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  )
}

export function BibleStandardView() {
  const [catalog, setCatalog] = useState(false)
  const b = useBible()
  const abbr = b.current()
  const { selectedId, select, goLive, live, settings, playlist, addBibleItem } = useOperator()
  const pres = usePresentations((s) => s.pres)
  const [book, setBook] = useState(0)
  const [chapter, setChapter] = useState(0)
  const [from, setFrom] = useState(0)
  const [to, setTo] = useState(0)
  const [text, setText] = useState(b.referenceText)
  const [query, setQuery] = useState('')
  const { outputWidth: w, outputHeight: h } = settings
  useEffect(() => setText(b.referenceText), [b.referenceText])
  useEffect(() => { const t = setTimeout(() => void b.search(query), 200); return () => clearTimeout(t) }, [query, abbr]) // eslint-disable-line react-hooks/exhaustive-deps
  const verses = b.chapters.find((c) => c.chapter === chapter)?.verses ?? 0
  const build = (bk: number, ch: number, f: number, t: number) => {
    if (!bk || !ch) return
    const ref = f ? `${bookName(bk)} ${ch}:${f}${t && t > f ? `-${t}` : ''}` : `${bookName(bk)} ${ch}`
    void b.show(ref)
  }
  const bookList = useMemo(() => BOOKS.filter((x) => b.books.length === 0 || b.books.includes(x.n)), [b.books])

  if (b.translations.length === 0) {
    return (
      <section className="flex flex-col gap-3 p-4 text-sm">
        <h2 className="text-[15px] font-semibold">Bible</h2>
        <p className="text-muted">No Bible translation is installed. Download a free public-domain one (King James, Reina-Valera 1909, Louis Segond, Luther 1912 and more), or import one you are licensed to use (a .json file; an .xml file in Zefania, OSIS, USFX, OpenSong or Holy Bible XML format, which is how NIV, NKJV, ESV and other translations are usually shared; USFM book files (.usfm, choose all the books together); or a one-verse-per-line .txt file), or add the small King James sample to try everything out.</p>
        {b.message && <p className="text-ok">{b.message}</p>}
        {b.error && <p role="alert" className="text-live">{b.error}</p>}
        <div className="flex gap-2">
          <button className={`${btn} border-preview bg-preview text-onaccent`} disabled={b.busy !== null} onClick={() => setCatalog(true)}><Download size={14} aria-hidden /> Download a Bible…</button>
          <button className={btn} disabled={b.busy !== null} onClick={() => void b.importFile()}>Import translation…</button>
          <button className={btn} disabled={b.busy !== null} onClick={() => void b.addSample()}>Add the King James sample</button>
        </div>
        {b.busy && <p role="status" className="text-preview">{b.busy}</p>}
        {catalog && <BibleCatalogDialog onClose={() => setCatalog(false)} />}
      </section>
    )
  }
  return (
    <section aria-label="Bible" className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs text-muted">Passage ({abbr})
          <input value={text} placeholder="John 3:16-18, Ps 23, 1 Cor 13:4-7" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void b.show(text) }} className={field} />
        </label>
        <button className={`${btn} border-preview text-preview`} onClick={() => void b.show(text)}>Show passage</button>
      </div>
      <div className="flex flex-wrap gap-2 text-xs text-muted">
        <label className="flex flex-col gap-1">Book
          <select value={book} className={field} onChange={(e) => { const n = Number(e.target.value); setBook(n); setChapter(0); setFrom(0); setTo(0); if (n) void b.loadChapters(n) }}>
            <option value={0}>Choose…</option>
            {bookList.map((x) => <option key={x.n} value={x.n}>{x.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">Chapter
          <select value={chapter} className={field} disabled={!book} onChange={(e) => { const n = Number(e.target.value); setChapter(n); setFrom(0); setTo(0); build(book, n, 0, 0) }}>
            <option value={0}>—</option>
            {b.chapters.map((c) => <option key={c.chapter} value={c.chapter}>{c.chapter}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">From verse
          <select value={from} className={field} disabled={!chapter} onChange={(e) => { const n = Number(e.target.value); setFrom(n); setTo(0); build(book, chapter, n, 0) }}>
            <option value={0}>Whole chapter</option>
            {Array.from({ length: verses }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">To verse
          <select value={to} className={field} disabled={!from} onChange={(e) => { const n = Number(e.target.value); setTo(n); build(book, chapter, from, n) }}>
            <option value={0}>Just {from || 'one'}</option>
            {Array.from({ length: Math.max(0, verses - from) }, (_, i) => <option key={from + i + 1} value={from + i + 1}>{from + i + 1}</option>)}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-xs text-muted">Search for words in {abbr}
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="for example: shepherd, or loved world" className={field} />
      </label>
      {b.hits.length > 0 && (
        <ul className="max-h-40 overflow-auto rounded border border-line text-sm">
          {b.hits.map((h) => (
            <li key={`${h.book}:${h.chapter}:${h.verse}`}>
              <button className="block w-full border-b border-line px-3 py-1.5 text-left last:border-b-0 hover:bg-raised/60" onClick={() => void b.show(h.reference)}>
                <span className="font-semibold">{h.reference}</span> <span className="text-muted">{h.text.length > 110 ? `${h.text.slice(0, 110)}…` : h.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {b.error && <p role="alert" className="text-sm text-live">{b.error}</p>}
      {b.message && <p role="status" className="text-sm text-ok">{b.message}</p>}
      {b.passage && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold">{b.passage.reference} <span className="text-sm font-normal text-muted">({b.passage.translation.abbreviation}) · {b.slides.length} slide{b.slides.length === 1 ? '' : 's'}</span></h2>
            <button className={`${btn} ml-auto`} disabled={!playlist} title={playlist ? '' : 'Open a playlist first'} onClick={() => void addBibleItem(b.passage!.translation.abbreviation, b.passage!.reference, settings.bible.options)}>Add to service</button>
            <button className={btn} disabled={!pres || pres.builtin} title={pres ? '' : 'Open a presentation first'} onClick={() => {
              let n = 0
              usePresentations.getState().addSlides(scriptureToPresSlides(b.slides, settings.bible.options, () => `b${Date.now()}-${++n}`))
            }}>Add to presentation</button>
          </div>
          {b.passage.missing.length > 0 && <p className="text-xs text-warn">Not in this translation: {b.passage.missing.join('; ')}.</p>}
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
            {b.slides.map((s) => (
              <li key={s.id}>
                <button onClick={() => select(s.id)} onDoubleClick={() => { select(s.id); goLive() }} aria-pressed={s.id === selectedId}
                  className={`block w-full rounded border-2 text-left ${live.current?.id === s.id ? 'border-live' : s.id === selectedId ? 'border-preview' : 'border-line hover:border-muted'}`}>
                  <Stage w={w} h={h}><SlideFrame text={s.text} background={s.background} format={s.format} media={s.media} elements={s.elements} w={w} h={h} /></Stage>
                  <div className="flex items-center justify-between bg-panel px-2 py-1 text-xs"><span className="truncate text-muted">{s.label}</span>{live.current?.id === s.id && <span className="font-bold text-live">LIVE</span>}</div>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {!b.passage && !b.error && <p className="text-sm text-muted">Type a passage, or choose a book, chapter and verses. Click a slide to preview it; double-click or press Enter to put it on the audience screen.</p>}
    </section>
  )
}

/** How passages are split into slides: verses per slide, length, verse numbers and the reference line. */
export function BibleSlideOptions() {
  const opts = useOperator((s) => s.settings.bible.options)
  const setOptions = useBible((s) => s.setOptions)
  const translations = useBible((s) => s.translations)
  const main = useBible((s) => s.current())
  const others = translations.filter((t) => t.abbreviation !== main)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 text-xs text-muted">
        <label className="flex flex-col gap-1">Second translation
          <select aria-label="Second translation" className={field} value={opts.parallel && opts.parallel !== main ? opts.parallel : ''} disabled={!others.length} onChange={(e) => setOptions({ parallel: e.target.value || undefined })}>
            <option value="">None (one translation)</option>
            {others.map((t) => <option key={t.id} value={t.abbreviation}>{t.abbreviation} – {t.name}</option>)}
          </select>
        </label>
        {opts.parallel && opts.parallel !== main && (
          <div role="radiogroup" aria-label="Second translation layout" className="flex rounded-lg border border-line bg-base p-0.5">
            {([['side', 'Side by side'], ['stacked', 'One above the other']] as const).map(([v, l]) => (
              <button key={v} role="radio" aria-checked={(opts.parallelLayout ?? 'side') === v} onClick={() => setOptions({ parallelLayout: v })}
                className={`flex-1 rounded-md px-2 py-1 ${(opts.parallelLayout ?? 'side') === v ? 'bg-raised font-semibold text-ink' : 'hover:text-ink'}`}>{l}</button>
            ))}
          </div>
        )}
        <span>{others.length ? 'The same verses in both translations on every slide, each sized to fit. A long verse is kept whole.' : 'Import a second translation to show two together.'}</span>
      </div>
      <label className="flex items-start gap-2 text-xs text-muted"><input type="checkbox" className="mt-0.5" checked={opts.combinePicked !== false} onChange={(e) => setOptions({ combinePicked: e.target.checked })} />
        <span><span className="text-sm text-ink">Put picked verses together on one slide</span><span className="block">Ctrl+Click or Shift+Click several verses, then Send: they show as one passage and the text shrinks to fit.</span></span></label>
      <label className="flex flex-col gap-1 text-xs text-muted">Verses per slide: {opts.versesPerSlide}
        <RangeInput min={1} max={6} step={1} value={opts.versesPerSlide} onChange={(e) => setOptions({ versesPerSlide: Number(e.target.value) })} />
        <span>Used when picked verses are not put together, and in Standard view. A single click always shows one verse at a time.</span>
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">Most characters on a slide: {opts.maxChars}
        <RangeInput min={80} max={600} step={20} value={opts.maxChars} onChange={(e) => setOptions({ maxChars: Number(e.target.value) })} />
        <span>Longer verses are split across slides. Nothing is cut off.</span>
      </label>
      <div className="flex flex-col gap-2 text-xs text-muted">
        <label className="flex items-center gap-2"><input type="checkbox" checked={opts.showVerseNumbers} onChange={(e) => setOptions({ showVerseNumbers: e.target.checked })} /> Show verse numbers</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={opts.showReference} onChange={(e) => setOptions({ showReference: e.target.checked })} /> Show the reference on each slide</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={opts.showTranslation} disabled={!opts.showReference} onChange={(e) => setOptions({ showTranslation: e.target.checked })} /> Add the translation (KJV)</label>
        <label className="flex flex-col gap-1">Reference style
          <select className={field} value={opts.referenceStyle} disabled={!opts.showReference} onChange={(e) => setOptions({ referenceStyle: e.target.value as 'full' | 'short' })}>
            <option value="full">John 3:16–18</option><option value="short">Jn 3:16–18</option>
          </select>
        </label>
      </div>
    </div>
  )
}

/** The look of Scripture slides: a theme to start from, background and text format. */
export function BibleLookOptions() {
  const opts = useOperator((s) => s.settings.bible.options)
  const setOptions = useBible((s) => s.setOptions)
  const themes = useThemes((s) => s.themes)
  const [themeId, setThemeId] = useState('')
  return (
    <div className="flex flex-col gap-2 text-xs text-muted">
      <label className="flex flex-col gap-1">Start from a theme
        <select className={field} value={themeId} onChange={(e) => {
          setThemeId(e.target.value)
          const t = themes.find((x) => String(x.id) === e.target.value) ?? THEME_PRESETS.map((p, i) => ({ id: -i, name: p.name, data: p.data })).find((x) => String(x.id) === e.target.value)
          if (t) setOptions({ background: t.data.background, media: t.data.media, format: t.data.format })
        }}>
          <option value="">Choose a theme…</option>
          {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      <label className="flex items-center justify-between">Background color
        <input type="color" value={opts.background} className="h-8 w-14 cursor-pointer rounded border border-line bg-base" onChange={(e) => setOptions({ background: e.target.value })} />
      </label>
      <BackgroundPicker value={opts.media} onChange={(media) => setOptions({ media })} />
      <FormatControls value={opts.format} onChange={(p) => setOptions({ format: { ...opts.format, ...p } })} />
      <p>To give individual slides their own background, choose Add to presentation, then edit each slide there.</p>
    </div>
  )
}

export function BibleProperties() {
  return (
    <aside className="flex flex-col gap-4 overflow-auto border-l border-line bg-panel p-4" aria-label="Properties">
      <h2 className="text-sm font-semibold">How passages are shown</h2>
      <BibleSlideOptions />
      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <h3 className="text-sm font-semibold text-ink">Look</h3>
        <BibleLookOptions />
      </div>
    </aside>
  )
}

export function BibleImportDialog() {
  const { importPreview: p, confirmImport, cancelImport } = useBible()
  const [meta, setMeta] = useState<BibleImportMeta | null>(null)
  const [ok, setOk] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setMeta(p ? { ...p.meta } : null); setOk(false); setError(null) }, [p?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!p || !meta) return null
  const set = (patch: Partial<BibleImportMeta>) => setMeta({ ...meta, ...patch })
  return (
    <Modal title="Import a Bible translation" width={600} onClose={() => void cancelImport()}>
      <div className="flex flex-col gap-3 text-xs text-muted">
        <p className="text-sm text-ink">{p.verseCount.toLocaleString()} verses in {p.bookCount} book{p.bookCount === 1 ? '' : 's'}.{p.needsMeta ? ' This kind of file has no details, so please fill them in.' : ' Check the details below.'}</p>
        {p.warnings.length > 0 && <ul className="rounded border border-warn bg-warn/15 p-2 text-warn">{p.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        <div className="grid grid-cols-3 gap-3">
          <label className="flex flex-col gap-1">Short name<input value={meta.abbreviation} maxLength={12} onChange={(e) => set({ abbreviation: e.target.value })} className={field} placeholder="KJV" /></label>
          <label className="col-span-2 flex flex-col gap-1">Full name<input value={meta.name} maxLength={100} onChange={(e) => set({ name: e.target.value })} className={field} /></label>
          <label className="flex flex-col gap-1">Language<input value={meta.language} maxLength={20} onChange={(e) => set({ language: e.target.value })} className={field} placeholder="en" /></label>
          <label className="col-span-2 flex flex-col gap-1">Copyright notice<input value={meta.copyright} maxLength={300} onChange={(e) => set({ copyright: e.target.value })} className={field} /></label>
          <label className="col-span-3 flex flex-col gap-1">License or permission (optional)<input value={meta.license} maxLength={500} onChange={(e) => set({ license: e.target.value })} className={field} /></label>
        </div>
        <label className="flex items-start gap-2 text-ink">
          <input type="checkbox" className="mt-0.5" checked={ok} onChange={(e) => setOk(e.target.checked)} />
          <span>I have the right to use this translation (it is in the public domain, or I have a license or permission). The text stays on this computer and is never uploaded.</span>
        </label>
        {error && <p role="alert" className="text-live">{error}</p>}
        <div className="flex justify-end gap-2">
          <button className={btn} onClick={() => void cancelImport()}>Cancel</button>
          <button disabled={!ok || busy} className="rounded bg-preview px-4 py-2 text-xs font-semibold text-onaccent disabled:opacity-45" onClick={async () => {
            setBusy(true)
            const err = await confirmImport(meta, ok)
            setBusy(false)
            if (err) setError(err)
          }}>Import</button>
        </div>
      </div>
    </Modal>
  )
}
