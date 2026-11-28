import { create } from 'zustand'
import { resolveFormat } from '@shared/format'
import { attachParallel, buildScriptureSlides } from '@shared/scripture'
import { bookName } from '@shared/bibleBooks'
import { referenceForVerses } from '@shared/bibleRef'
import { chapterSlides, clickVerse, NO_SELECTION, selectionSlides, type VerseMods, type VerseSelection } from '@shared/verseSelect'
import type { BibleVerse } from '@shared/types'
import type { BibleHit, BibleImportMeta, BibleImportPreview, BibleOptions, BiblePassage, BibleTranslation, PlaylistSlide, PresSlide } from '@shared/types'
import { useOperator } from './store'

interface BibleStore {
  translations: BibleTranslation[]
  referenceText: string
  passage: BiblePassage | null
  slides: PlaylistSlide[]
  error: string | null
  books: number[]
  chapters: { chapter: number; verses: number }[]
  hits: BibleHit[]
  importPreview: BibleImportPreview | null
  busy: string | null
  message: string | null
  current: () => string | null
  load: () => Promise<void>
  selectTranslation: (abbr: string) => Promise<void>
  show: (text: string) => Promise<void>
  loadChapters: (book: number) => Promise<void>
  search: (q: string) => Promise<void>
  setOptions: (patch: Partial<BibleOptions>) => void
  importFile: () => Promise<void>
  confirmImport: (meta: BibleImportMeta, confirmed: boolean) => Promise<string | null>
  cancelImport: () => Promise<void>
  addSample: () => Promise<void>
  removeTranslation: (t: BibleTranslation) => Promise<void>
  // ---- the Scripture browser ----
  view: 'browser' | 'standard'
  setView: (v: 'browser' | 'standard') => void
  nav: { book: number; chapter: number } | null
  chapterVerses: BibleVerse[]
  selection: VerseSelection
  /** Which verses each Scripture slide shows, to mark the live verse in the list. */
  verseOf: Record<string, number[]>
  verseNav: { book: number; chapter: number } | null // the chapter `verseOf` belongs to
  openBook: (book: number) => Promise<void>
  openChapter: (book: number, chapter: number, select?: number[]) => Promise<void>
  stepChapter: (dir: 1 | -1) => Promise<void>
  click: (verse: number, mods: VerseMods) => void
  clearSelection: () => void
  /** Puts the picked verses on the audience screen. One verse: the chapter is loaded verse by verse, so Next continues from it. */
  sendSelection: () => void
  selectedVerses: () => BibleVerse[]
  selectionReference: () => string
  /** The picked verses as editable presentation slides, with the Scripture look. */
  selectionAsPresSlides: () => PresSlide[]
}

const viewKey = 'scriptureView'
const savedView = (): 'browser' | 'standard' => { try { return localStorage.getItem(viewKey) === 'standard' ? 'standard' : 'browser' } catch { return 'browser' } }

let seq = 0
const settingsBible = () => useOperator.getState().settings.bible

// The second translation shown with the first, read a chapter at a time and kept while the window is open.
const parallelCache = new Map<string, BibleVerse[]>()
async function withParallel(verses: BibleVerse[], main: string): Promise<BibleVerse[]> {
  const second = settingsBible().options.parallel
  if (!second || second === main || !verses.length) return verses
  const found: BibleVerse[] = []
  for (const k of [...new Set(verses.map((v) => `${v.book}:${v.chapter}`))]) {
    let vs = parallelCache.get(`${second}|${k}`)
    if (!vs) {
      const [b, c] = k.split(':').map(Number)
      try { const r = await window.api.bible.passage(second, `${bookName(b)} ${c}`); vs = r.ok ? r.passage.verses : [] } catch { vs = [] }
      parallelCache.set(`${second}|${k}`, vs)
    }
    found.push(...vs)
  }
  return attachParallel(verses, found)
}
const setExtra = (s: PlaylistSlide[]) => useOperator.getState().setExtraSlides(s)

/** Presentation slides that carry a Bible passage's look, so they can be edited like any other slide. */
export function scriptureToPresSlides(slides: PlaylistSlide[], opts: BibleOptions, newId: () => string): PresSlide[] {
  return slides.map((s) => ({
    id: newId(), name: s.label, background: opts.background, media: opts.media ?? null, playback: null, notes: '',
    elements: (s.elements ?? []).map((e) => ({ ...e, id: newId(), format: e.kind === 'text' ? resolveFormat(s.format ?? opts.format, e.format) : e.format }))
  }))
}

export const useBible = create<BibleStore>((set, get) => {
  const saveBible = (patch: Partial<ReturnType<typeof settingsBible>>) => useOperator.getState().saveSetting('bible', { ...settingsBible(), ...patch })

  return {
    translations: [], referenceText: '', passage: null, slides: [], error: null, books: [], chapters: [], hits: [], importPreview: null, busy: null, message: null,
    view: savedView(), nav: null, chapterVerses: [], selection: NO_SELECTION, verseOf: {}, verseNav: null,

    setView: (view) => { set({ view }); try { localStorage.setItem(viewKey, view) } catch { /* a convenience only */ } },

    openBook: async (book) => {
      await get().loadChapters(book)
      const first = get().chapters[0]?.chapter
      if (first) await get().openChapter(book, first)
    },

    openChapter: async (book, chapter, select) => {
      const abbr = get().current()
      if (!abbr) return
      const mine = ++seq
      if (get().nav?.book !== book || !get().chapters.length) await get().loadChapters(book)
      try {
        const r = await window.api.bible.passage(abbr, `${bookName(book)} ${chapter}`)
        if (mine !== seq) return
        if (!r.ok) { set({ error: r.error }); return }
        const pick = select?.filter((v) => r.passage.verses.some((x) => x.verse === v)) ?? []
        const verses = await withParallel(r.passage.verses, abbr)
        if (mine !== seq) return
        set({ nav: { book, chapter }, chapterVerses: verses, error: null, selection: pick.length ? { verses: pick, anchor: pick[0] } : NO_SELECTION })
      } catch (e) { set({ error: (e as Error).message }) }
    },

    stepChapter: async (dir) => {
      const n = get().nav
      if (!n) return
      const list = get().chapters.map((c) => c.chapter)
      const i = list.indexOf(n.chapter) + dir
      if (i >= 0 && i < list.length) await get().openChapter(n.book, list[i])
    },

    click: (verse, mods) => {
      const next = clickVerse(get().selection, verse, mods)
      set({ selection: { verses: next.verses, anchor: next.anchor } })
      if (next.send) get().sendSelection()
    },
    clearSelection: () => set({ selection: NO_SELECTION }),

    selectedVerses: () => {
      const pick = new Set(get().selection.verses)
      return get().chapterVerses.filter((v) => pick.has(v.verse))
    },
    selectionReference: () => referenceForVerses(get().selectedVerses(), 'full'),

    sendSelection: () => {
      const verses = get().selectedVerses()
      const abbr = get().current()
      const translation = get().translations.find((t) => t.abbreviation === abbr)
      if (!verses.length || !abbr || !translation) return
      const opts = settingsBible().options
      const reference = referenceForVerses(verses, 'full')
      const op = useOperator.getState()
      let slides: PlaylistSlide[]
      let verseOf: Record<string, number[]>
      let start: string
      if (verses.length === 1) {
        const chapterRef = referenceForVerses(get().chapterVerses, 'full')
        const c = chapterSlides(get().chapterVerses, translation.abbreviation, opts, chapterRef)
        slides = c.slides; verseOf = c.verseOf; start = c.first[verses[0].verse]
      } else {
        const sel = selectionSlides(verses, translation.abbreviation, opts, reference)
        slides = sel.slides; verseOf = sel.verseOf; start = sel.slides[0]?.id
      }
      if (!start) return
      set({ slides, verseOf, verseNav: get().nav, passage: { translation, reference, verses, missing: [] }, referenceText: reference })
      setExtra(slides)
      const first = slides.find((x) => x.id === start)
      if (first) {
        op.goLiveSlide(first)
        op.select(first.id)
      }
      const recents = [{ translation: abbr, reference }, ...settingsBible().recents.filter((x) => !(x.translation === abbr && x.reference === reference))].slice(0, 12)
      void saveBible({ recents })
    },

    selectionAsPresSlides: () => {
      const verses = get().selectedVerses()
      const abbr = get().current()
      if (!verses.length || !abbr) return []
      const opts = settingsBible().options
      const { slides } = selectionSlides(verses, abbr, opts, referenceForVerses(verses, 'full'))
      let n = 0
      return scriptureToPresSlides(slides, opts, () => `b${Date.now().toString(36)}-${++n}`)
    },

    current: () => {
      const want = settingsBible().translation
      const t = get().translations
      return t.find((x) => x.abbreviation === want)?.abbreviation ?? t[0]?.abbreviation ?? null
    },

    load: async () => {
      try {
        const translations = await window.api.bible.translations()
        set({ translations })
        const abbr = get().current()
        set({ books: abbr ? await window.api.bible.books(abbr) : [] })
        if (get().referenceText) await get().show(get().referenceText)
        else setExtra(get().slides)
      } catch (e) { set({ error: (e as Error).message }) }
    },

    selectTranslation: async (abbr) => {
      await saveBible({ translation: abbr })
      set({ books: await window.api.bible.books(abbr), chapters: [] })
      // Keep the place in the browser: the same chapter and picked verses, in the new translation.
      const nav = get().nav
      if (nav) await get().openChapter(nav.book, nav.chapter, get().selection.verses)
      if (get().referenceText) await get().show(get().referenceText)
    },

    show: async (text) => {
      const mine = ++seq
      set({ referenceText: text, error: null, message: null })
      const abbr = get().current()
      if (!abbr || !text.trim()) { set({ passage: null, slides: [], error: null }); setExtra([]); return }
      try {
        const r = await window.api.bible.passage(abbr, text)
        if (mine !== seq) return
        if (!r.ok) { set({ passage: null, slides: [], error: r.error }); setExtra([]); return }
        if (r.passage.verses.length === 0) {
          set({ passage: null, slides: [], error: `“${r.passage.reference}” is not in ${abbr}.${r.passage.translation.verseCount < 5000 ? ' This translation only has some verses; import a complete one for full coverage.' : ''}` })
          setExtra([])
          return
        }
        const passage = { ...r.passage, verses: await withParallel(r.passage.verses, abbr) }
        if (mine !== seq) return
        const slides = buildScriptureSlides(passage.verses, passage.translation.abbreviation, settingsBible().options, 'bible').map((s) => ({ ...s, group: passage.reference }))
        set({ passage, slides })
        setExtra(slides)
        const recents = [{ translation: abbr, reference: r.passage.reference }, ...settingsBible().recents.filter((x) => !(x.translation === abbr && x.reference === r.passage.reference))].slice(0, 12)
        void saveBible({ recents })
      } catch (e) { if (mine === seq) { set({ passage: null, slides: [], error: (e as Error).message }); setExtra([]) } }
    },

    loadChapters: async (book) => {
      const abbr = get().current()
      set({ chapters: abbr ? await window.api.bible.chapters(abbr, book) : [] })
    },

    search: async (q) => {
      const abbr = get().current()
      if (!abbr || !q.trim()) { set({ hits: [] }); return }
      try { set({ hits: await window.api.bible.search(abbr, q) }) } catch (e) { set({ error: (e as Error).message }) }
    },

    setOptions: (patch) => {
      const options = { ...settingsBible().options, ...patch }
      if ('parallel' in patch) {
        // A different second translation: read the verses again for what is open.
        if (!options.parallel) delete options.parallel
        void saveBible({ options }).then(async () => {
          const nav = get().nav
          if (nav) await get().openChapter(nav.book, nav.chapter, get().selection.verses)
          if (get().referenceText) await get().show(get().referenceText)
        })
        return
      }
      void saveBible({ options })
      const p = get().passage
      if (p) {
        const slides = buildScriptureSlides(p.verses, p.translation.abbreviation, options, 'bible').map((s) => ({ ...s, group: p.reference }))
        set({ slides })
        setExtra(slides)
      }
    },

    importFile: async () => {
      set({ busy: 'Reading the file…', error: null })
      try {
        const preview = await window.api.bible.preview()
        if (preview) set({ importPreview: preview })
      } catch (e) { set({ error: (e as Error).message }) }
      set({ busy: null })
    },
    confirmImport: async (meta, confirmed) => {
      const prev = get().importPreview
      if (!prev) return 'That import is no longer available.'
      set({ busy: 'Importing…' })
      try {
        const t = await window.api.bible.commit(prev.token, meta, confirmed)
        set({ importPreview: null, message: `Installed ${t.name} (${t.verseCount.toLocaleString()} verses).` })
        await saveBible({ translation: t.abbreviation })
        await get().load()
        set({ busy: null })
        return null
      } catch (e) { set({ busy: null }); return (e as Error).message }
    },
    cancelImport: async () => { set({ importPreview: null }); await window.api.bible.cancel() },

    addSample: async () => {
      set({ busy: 'Adding the sample…' })
      try {
        const t = await window.api.bible.sample()
        await saveBible({ translation: t.abbreviation })
        await get().load()
        set({ message: `Added ${t.name}. It contains only a few dozen verses, for testing.` })
      } catch (e) { set({ error: (e as Error).message }) }
      set({ busy: null })
    },

    removeTranslation: async (t) => {
      try {
        await window.api.bible.remove(t.id)
        set({ passage: null, slides: [] })
        setExtra([])
        await get().load()
      } catch (e) { set({ error: (e as Error).message }) }
    }
  }
})
