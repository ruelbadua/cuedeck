import { BibleCatalogDialog } from './BibleCatalog'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, Columns2, History, Image as ImageIcon, ListPlus, Monitor, Palette, Plus, Search, X } from 'lucide-react'
import { BOOKS, bookName } from '@shared/bibleBooks'
import { parseReference } from '@shared/bibleRef'
import { bookTag, filterBooks, testamentCounts, verseList, type Testament } from '@shared/verseSelect'
import { BibleLookOptions, BibleSidebar, BibleSlideOptions, BibleStandardView } from './BibleViews'
import { useBible } from './bibleStore'
import { appendToPresentation } from './contentSlides'
import { Modal } from './Panels'
import { useOperator } from './store'
import { askBackground } from './bulkBackground'

const panel = 'flex min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-panel'
const head = 'flex h-11 shrink-0 items-center justify-between border-b border-line px-3.5 text-[13px] font-bold uppercase tracking-wide text-ink'
const count = 'text-[11px] font-semibold text-muted'
const iconBtn = (on: boolean) => `grid h-10 w-10 shrink-0 place-items-center rounded-lg border ${on ? 'border-preview bg-preview text-onaccent' : 'border-line bg-raised text-muted hover:border-muted hover:text-ink'}`

/** A small panel that drops down under a toolbar button and closes when you click elsewhere or press Esc. */
function Popover({ open, onClose, children, width = 340, align = 'right' }: { open: boolean; onClose: () => void; children: ReactNode; width?: number; align?: 'left' | 'right' }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) onClose() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', away)
    window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc) }
  }, [open, onClose])
  if (!open) return null
  return (
    <div ref={ref} role="dialog" style={{ width }} className={`absolute top-full z-40 mt-2 max-h-[70vh] overflow-auto rounded-xl border border-line bg-panel p-4 shadow-pop ${align === 'right' ? 'right-0' : 'left-0'}`}>
      {children}
    </div>
  )
}

/** Translation, search (a reference or words), slide options, look, and Standard / Browser. */
function Toolbar() {
  const b = useBible()
  const abbr = b.current()
  const [manage, setManage] = useState(false)
  const [catalog, setCatalog] = useState(false)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<'search' | 'slides' | 'look' | null>(null)
  const query = q.trim()
  const ref = useMemo(() => {
    if (!/\d/.test(query)) return null
    const r = parseReference(query)
    return r.ok ? r.ref : null
  }, [query])
  useEffect(() => {
    const t = setTimeout(() => { if (!ref && query.length >= 3) void b.search(query); else useBible.setState({ hits: [] }) }, 200)
    return () => clearTimeout(t)
  }, [query, ref, abbr]) // eslint-disable-line react-hooks/exhaustive-deps
  const goRef = () => {
    if (!ref) return
    const g = ref.ranges[0]
    const verses = g.v2 >= 999 ? [] : Array.from({ length: Math.max(0, (g.c1 === g.c2 ? g.v2 : g.v1) - g.v1) + 1 }, (_, i) => g.v1 + i)
    if (b.view !== 'browser') b.setView('browser')
    void b.openChapter(ref.book, g.c1, verses.filter((v) => v > 0))
    setOpen(null)
  }
  return (
    <div className="flex shrink-0 items-center gap-2.5 border-b border-line px-4 py-3">
      <div className="relative">
        <select aria-label="Translation" className="h-10 w-[240px] appearance-none rounded-lg border border-line bg-raised pl-3 pr-8 text-sm font-semibold text-ink" value={abbr ?? ''}
          onChange={(e) => { if (e.target.value === '__manage') setManage(true); else if (e.target.value === '__download') setCatalog(true); else void b.selectTranslation(e.target.value) }}>
          {b.translations.map((t) => <option key={t.id} value={t.abbreviation}>{t.name} ({t.abbreviation})</option>)}
          <option value="__download">Download a Bible…</option>
          <option value="__manage">Manage translations…</option>
        </select>
        <ChevronDown size={16} aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted" />
      </div>
      <div className="relative min-w-0 flex-1">
        <Search size={18} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input type="search" aria-label="Search by reference or verse text" placeholder="Search by reference or verse text…" value={q}
          onChange={(e) => { setQ(e.target.value); setOpen('search') }} onFocus={() => setOpen('search')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && ref) { e.preventDefault(); goRef() }
            if (e.key === 'Escape') { setOpen(null); (e.target as HTMLElement).blur() }
          }}
          className="h-10 w-full rounded-lg border border-line bg-raised pl-10 pr-3 text-sm text-ink placeholder:text-muted" />
        <Popover open={open === 'search' && (!!ref || b.hits.length > 0 || query.length >= 3)} onClose={() => setOpen(null)} width={560} align="left">
          {ref && (
            <button className="mb-2 flex w-full items-center gap-2 rounded-lg bg-preview/15 px-3 py-2 text-left text-sm text-ink hover:bg-preview/25" onClick={goRef}>
              <BookOpen size={15} className="text-preview" aria-hidden /> Go to <b>{query}</b> <span className="ml-auto text-xs text-muted">Enter</span>
            </button>
          )}
          {!ref && b.hits.length === 0 && <p className="text-sm text-muted">No verse in {abbr} contains “{query}”.</p>}
          <ul className="flex flex-col">
            {b.hits.slice(0, 40).map((h) => (
              <li key={`${h.book}:${h.chapter}:${h.verse}`}>
                <button className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-raised" onClick={() => { if (b.view !== 'browser') b.setView('browser'); void b.openChapter(h.book, h.chapter, [h.verse]); setOpen(null) }}>
                  <span className="font-semibold text-preview">{h.reference}</span> <span className="text-muted">{h.text.length > 120 ? `${h.text.slice(0, 120)}…` : h.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </Popover>
      </div>
      <div className="relative">
        <button aria-label="Slide options" title="Slide options: verses per slide, length, verse numbers, reference" aria-expanded={open === 'slides'} className={iconBtn(open === 'slides')} onClick={() => setOpen(open === 'slides' ? null : 'slides')}><Columns2 size={19} /></button>
        <Popover open={open === 'slides'} onClose={() => setOpen(null)}><h3 className="mb-3 text-sm font-semibold">Slide options</h3><BibleSlideOptions /></Popover>
      </div>
      <div className="relative">
        <button aria-label="Look" title="Look: theme, background and text" aria-expanded={open === 'look'} className={iconBtn(open === 'look')} onClick={() => setOpen(open === 'look' ? null : 'look')}><Palette size={19} /></button>
        <Popover open={open === 'look'} onClose={() => setOpen(null)} width={380}><h3 className="mb-3 text-sm font-semibold">Look</h3><BibleLookOptions /></Popover>
      </div>
      <div role="radiogroup" aria-label="View" className="flex h-10 shrink-0 items-center gap-1 rounded-lg border border-line bg-raised p-1">
        {(['standard', 'browser'] as const).map((v) => (
          <button key={v} role="radio" aria-checked={b.view === v} onClick={() => b.setView(v)}
            title={v === 'browser' ? 'Books, chapters and verses side by side' : 'Type a passage and see its slides'}
            className={`h-full rounded-md px-3 text-sm font-semibold ${b.view === v ? 'bg-preview text-onaccent' : 'text-muted hover:text-ink'}`}>{v === 'browser' ? 'Browser' : 'Standard'}</button>
        ))}
      </div>
      {catalog && <BibleCatalogDialog onClose={() => setCatalog(false)} />}
      {manage && <Modal title="Bible translations" width={480} onClose={() => setManage(false)}><div className="-mx-5 -my-4 flex min-h-[320px] flex-col"><BibleSidebar /></div></Modal>}
    </div>
  )
}

/** Books › John › Chapter 3, and the recent passages. */
function Breadcrumb() {
  const b = useBible()
  const recents = useOperator((s) => s.settings.bible.recents)
  const [open, setOpen] = useState(false)
  const crumb = 'rounded px-1 text-[15px] hover:text-preview'
  return (
    <div className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-5">
      <BookOpen size={20} aria-hidden className="mr-1.5 text-ink" />
      <button className={`${crumb} font-semibold`} onClick={() => useBible.setState({ nav: null, chapterVerses: [] })}>Books</button>
      {b.nav && <>
        <ChevronRight size={14} aria-hidden className="mx-1 text-muted" />
        <button className={crumb} onClick={() => void b.openBook(b.nav!.book)}>{bookName(b.nav.book)}</button>
        <ChevronRight size={14} aria-hidden className="mx-1 text-muted" />
        <span className="px-1 text-[15px] font-semibold text-preview">Chapter {b.nav.chapter}</span>
      </>}
      <div className="relative ml-auto">
        <button aria-label={`Recent passages (${recents.length})`} title="Recent passages" className="flex items-center gap-1.5 rounded-lg p-1.5 text-ink hover:bg-raised" onClick={() => setOpen(!open)}>
          <History size={20} />{recents.length > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-raised px-1.5 text-[11px] font-bold">{recents.length}</span>}
        </button>
        <Popover open={open} onClose={() => setOpen(false)} width={300}>
          <h3 className="mb-2 text-sm font-semibold">Recent passages</h3>
          {recents.length === 0 && <p className="text-sm text-muted">Passages you send appear here.</p>}
          <ul>
            {recents.map((r) => (
              <li key={`${r.translation}:${r.reference}`}>
                <button className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-raised" onClick={async () => {
                  setOpen(false)
                  if (b.current() !== r.translation && b.translations.some((t) => t.abbreviation === r.translation)) await b.selectTranslation(r.translation)
                  const p = parseReference(r.reference)
                  if (!p.ok) return
                  const g = p.ref.ranges[0]
                  const vs = p.ref.ranges.filter((x) => x.c1 === g.c1 && x.c2 === g.c1 && x.v2 < 999).flatMap((x) => Array.from({ length: x.v2 - x.v1 + 1 }, (_, i) => x.v1 + i))
                  void b.openChapter(p.ref.book, g.c1, vs)
                }}>{r.reference}<span className="text-xs text-muted">{r.translation}</span></button>
              </li>
            ))}
          </ul>
        </Popover>
      </div>
    </div>
  )
}

function BooksPanel() {
  const b = useBible()
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<Testament>('all')
  const counts = testamentCounts(b.books)
  const list = filterBooks(b.books, tab, q)
  const tabs: [Testament, string][] = [['all', 'All'], ['old', 'Old Testament'], ['new', 'New Testament']]
  return (
    <section aria-label="Books" className={panel}>
      <div className={head}>Books <span className={count}>{list.length}</span></div>
      <div className="flex flex-col gap-2.5 p-2.5">
        <div className="relative">
          <Search size={18} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" aria-label="Find a book" value={q} placeholder="Find a book" onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && list[0]) void b.openBook(list[0]) }}
            className="h-10 w-full rounded-lg border border-line bg-raised pl-10 pr-3 text-sm text-ink placeholder:text-muted" />
        </div>
        <div role="tablist" aria-label="Testament" className="flex gap-1">
          {tabs.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={`flex min-w-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] ${tab === id ? 'bg-preview font-semibold text-onaccent' : 'text-ink hover:bg-raised'}`}>
              {label}<span className={`text-[11px] ${tab === id ? 'opacity-80' : 'text-muted'}`}>{counts[id]}</span>
            </button>
          ))}
        </div>
      </div>
      <ul className="min-h-0 flex-1 overflow-auto px-2.5 pb-2.5">
        {list.map((n) => {
          const on = b.nav?.book === n
          return (
            <li key={n}>
              <button onClick={() => void b.openBook(n)} aria-current={on}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left ${on ? 'bg-preview text-onaccent' : 'hover:bg-raised'}`}>
                <span className={`w-6 text-xs ${on ? 'opacity-80' : 'text-muted'}`}>{n}</span>
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{BOOKS[n - 1]?.name}</span>
                <span className={`text-[10px] font-bold tracking-wide ${on ? 'opacity-80' : 'text-muted'}`}>{bookTag(n)}</span>
              </button>
            </li>
          )
        })}
        {list.length === 0 && <li className="px-3 py-4 text-sm text-muted">No book matches “{q}”.</li>}
      </ul>
    </section>
  )
}

function ChaptersPanel() {
  const b = useBible()
  const book = b.nav?.book
  return (
    <section aria-label="Chapters" className={panel}>
      <div className={head}>{book ? bookName(book) : 'Chapters'} <span className={count}>{book ? b.chapters.length : ''}</span></div>
      {!book ? <p className="p-4 text-sm text-muted">Choose a book.</p> : (
        <div className="grid min-h-0 flex-1 auto-rows-[44px] grid-cols-3 content-start gap-1.5 overflow-auto p-2.5">
          {b.chapters.map((c) => {
            const on = b.nav?.chapter === c.chapter
            return (
              <button key={c.chapter} aria-current={on} onClick={() => void b.openChapter(book, c.chapter)} title={`${c.verses} verses`}
                className={`rounded-lg text-sm font-bold ${on ? 'bg-preview text-onaccent' : 'bg-raised text-ink hover:bg-raised/60 hover:ring-1 hover:ring-muted'}`}>{c.chapter}</button>
            )
          })}
        </div>
      )}
    </section>
  )
}

function VersesPanel() {
  const b = useBible()
  const live = useOperator((s) => s.live)
  const playlist = useOperator((s) => s.playlist)
  const addBibleItem = useOperator((s) => s.addBibleItem)
  const bibleOptions = useOperator((s) => s.settings.bible.options)
  const listRef = useRef<HTMLDivElement>(null)
  const nav = b.nav
  const picked = new Set(b.selection.verses)
  const sameChapter = !!nav && b.verseNav?.book === nav.book && b.verseNav.chapter === nav.chapter
  const onAir = new Set(live.current && sameChapter ? b.verseOf[live.current.id] ?? [] : [])
  const index = nav ? b.chapters.findIndex((c) => c.chapter === nav.chapter) : -1
  // Bring a verse chosen from search, history or a typed reference into view.
  useEffect(() => {
    const a = b.selection.anchor
    const list = listRef.current
    const row = a && list ? list.querySelector<HTMLElement>(`[data-verse="${a}"]`) : null
    if (!list || !row) return
    // Scroll the verse list only (scrollIntoView would also move the panels around it).
    const top = row.offsetTop - list.offsetTop
    if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = Math.max(0, top - 8)
  }, [b.chapterVerses, b.selection.anchor])
  const title = nav ? `${bookName(nav.book)} ${nav.chapter}` : 'Verses'
  const n = b.selection.verses.length
  const abbr = b.current()
  return (
    <section aria-label="Verses" className={panel}>
      <div className={head}>
        <span>{title}</span>
        <span className="text-[11px] font-semibold normal-case tracking-normal text-muted">Click = send, Ctrl+Click = multi, Shift+Click = range</span>
      </div>
      {!nav ? (
        <div className="grid flex-1 place-items-center p-6 text-center text-sm text-muted">
          <div><BookOpen size={36} className="mx-auto mb-3 opacity-60" aria-hidden />Choose a book and a chapter, or type a reference like <b className="text-ink">John 3:16</b> in the search box.</div>
        </div>
      ) : (
        <>
          <div className="flex h-14 shrink-0 items-center gap-4 border-b border-line px-4">
            <button aria-label="Previous chapter" disabled={index <= 0} onClick={() => void b.stepChapter(-1)} className="rounded-lg p-1.5 text-ink hover:bg-raised disabled:opacity-30"><ChevronLeft size={22} /></button>
            <span className="min-w-[110px] text-center text-lg font-semibold text-preview">{title}</span>
            <button aria-label="Next chapter" disabled={index < 0 || index >= b.chapters.length - 1} onClick={() => void b.stepChapter(1)} className="rounded-lg p-1.5 text-ink hover:bg-raised disabled:opacity-30"><ChevronRight size={22} /></button>
          </div>
          <div ref={listRef} role="listbox" aria-multiselectable="true" aria-label={`Verses of ${title}`} className="min-h-0 flex-1 overflow-auto px-3 py-2">
            {b.chapterVerses.map((v) => {
              const on = picked.has(v.verse)
              const isLive = onAir.has(v.verse)
              return (
                <div key={v.verse} data-verse={v.verse} role="option" aria-selected={on} tabIndex={0}
                  onMouseDown={(e) => { if (e.shiftKey) e.preventDefault() }} // Shift+Click picks a range instead of selecting text
                  onClick={(e) => b.click(v.verse, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(v.verse, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }) } }}
                  className={`my-1 flex cursor-pointer gap-4 rounded-lg border px-3 py-3 outline-none focus-visible:ring-2 focus-visible:ring-preview ${isLive ? 'border-live/70 bg-live/10' : on ? 'border-preview/60 bg-preview/10' : 'border-transparent hover:bg-raised/60'}`}>
                  <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${isLive ? 'bg-live text-white' : on ? 'bg-preview text-onaccent' : 'bg-raised text-preview'}`}>{v.verse}</span>
                  <span className="text-[15px] leading-relaxed text-ink">{v.text}</span>
                  {isLive && <span className="ml-auto shrink-0 self-start rounded bg-live px-1.5 py-0.5 text-[10px] font-bold text-white">LIVE</span>}
                </div>
              )
            })}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-3 py-2.5">
            <span className={`flex items-center gap-1.5 text-sm ${n ? 'text-preview' : 'text-muted'}`}>
              {n > 0 && <Check size={16} aria-hidden />}{n ? `${n} verse${n === 1 ? '' : 's'} selected` : 'No verses selected'}
              {n > 0 && nav && <span className="text-muted">({bookName(nav.book)} {nav.chapter}:{verseList(b.selection.verses)})</span>}
            </span>
            <span className="ml-auto" />
            <button className="rounded-lg px-3 py-2 text-sm text-ink hover:bg-raised disabled:opacity-40" disabled={!n} onClick={b.clearSelection}>Clear</button>
            <button className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-ink hover:bg-raised" title="The background (picture, video or motion loop) for the verses you send, add to a service or to a presentation"
              onClick={async () => {
                const m = await askBackground({ title: n ? `Background for ${n} verse${n === 1 ? '' : 's'}` : 'Background for Scripture', what: 'Verses you send to the screen, add to a service or add to a presentation from now on show this background. Scripture already in a service keeps its own; pick those items in the service order and use Background… there.', initial: bibleOptions.media })
                if (m === undefined) return
                b.setOptions({ media: m })
                useOperator.getState().showInfo(m ? 'Scripture background set' : 'Scripture background removed')
              }}><ImageIcon size={16} aria-hidden /> Background…</button>
            <button className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-ink hover:bg-raised disabled:opacity-40" disabled={!n || !playlist}
              title={playlist ? `Add to the service “${playlist.name}”` : 'Open a playlist first'}
              onClick={() => { const ref = b.selectionReference(); if (abbr && ref) void addBibleItem(abbr, ref, bibleOptions) }}><ListPlus size={16} aria-hidden /> Add to service</button>
            <button className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-ink hover:bg-raised disabled:opacity-40" disabled={!n}
              onClick={() => { if (appendToPresentation(b.selectionAsPresSlides())) useOperator.getState().showInfo(`Added ${b.selectionReference()} to the presentation`) }}><Plus size={16} aria-hidden /> Add to presentation</button>
            <button className="flex items-center gap-2 rounded-lg bg-preview px-4 py-2 text-sm font-semibold text-onaccent disabled:opacity-40" disabled={!n} onClick={b.sendSelection}><Monitor size={17} aria-hidden /> Send to Output</button>
          </div>
        </>
      )}
    </section>
  )
}

/** The Scripture workspace: toolbar, then the Browser (books, chapters, verses) or the Standard view. */
export function BibleBody() {
  const b = useBible()
  if (b.translations.length === 0) return <BibleStandardView />
  return (
    <section aria-label="Scripture" className="flex min-h-0 flex-1 flex-col">
      <Toolbar />
      {b.error && <div role="alert" className="flex items-center gap-2 border-b border-live bg-live/10 px-4 py-2 text-sm text-live">{b.error}<button aria-label="Dismiss" className="ml-auto" onClick={() => useBible.setState({ error: null })}><X size={14} /></button></div>}
      {b.view === 'browser' ? (
        <>
          <Breadcrumb />
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(240px,24%)_minmax(180px,17%)_minmax(0,1fr)] gap-3 p-3">
            <BooksPanel />
            <ChaptersPanel />
            <VersesPanel />
          </div>
        </>
      ) : <BibleStandardView />}
    </section>
  )
}
