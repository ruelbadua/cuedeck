import { create } from 'zustand'
import { initialMedia } from '@shared/mediaReducer'
import type { MediaAsset, MediaCategory, MediaCommand, MediaImportResult, MediaState, MediaType } from '@shared/types'
import { probeAsset } from './probe'
import { useOperator } from './store'
import { NO_PICKS, type Picks } from '@shared/multiSelect'
import { confirmAsk } from './confirm'

export interface PickerRequest { title: string; types: MediaType[]; onPick: (asset: MediaAsset) => void }

interface MediaStore {
  library: MediaAsset[] // every file that is not deleted (lookups and pickers)
  assets: MediaAsset[] // the list shown in the library view (filtered)
  query: string
  type: MediaType | null
  category: MediaCategory | null
  trash: boolean
  selectedId: number | null
  /** Several files picked at once (Ctrl+click, Shift+click, tick boxes, Select all), to delete or restore together. */
  picks: Picks
  setPicks: (p: Picks) => void
  trashMany: (ids: number[]) => Promise<void>
  restoreMany: (ids: number[]) => Promise<void>
  purgeMany: (ids: number[]) => Promise<void>
  missing: number[]
  busy: string | null
  message: { ok: boolean; text: string } | null
  playback: MediaState
  picker: PickerRequest | null
  init: () => Promise<void>
  load: () => Promise<void>
  setFilter: (f: { type: MediaType | null; category: MediaCategory | null }) => void
  setQuery: (q: string) => void
  setTrash: (t: boolean) => void
  select: (id: number | null) => void
  importDialog: () => Promise<void>
  importPaths: (paths: string[]) => Promise<void>
  update: (id: number, patch: { name?: string; category?: MediaCategory }) => Promise<void>
  trashAsset: (id: number) => Promise<void>
  restoreAsset: (id: number) => Promise<void>
  replace: (id: number) => Promise<void>
  reprobe: (id: number) => Promise<void>
  checkMissing: (announce?: boolean) => Promise<void>
  removeUnused: () => Promise<void>
  openPicker: (req: PickerRequest) => void
  closePicker: () => void
  command: (c: MediaCommand) => Promise<void>
  playAsset: (a: MediaAsset) => Promise<void>
  /** Downloads one Pexels result into the library. Returns the file, or null after saying what went wrong. */
  savePexels: (req: { kind: 'photo' | 'video'; id: number }) => Promise<MediaAsset | null>
}

let queryTimer: ReturnType<typeof setTimeout> | null = null
let loadSeq = 0

export const useMedia = create<MediaStore>((set, get) => {
  const say = (ok: boolean, text: string) => set({ message: { ok, text } })
  const fail = (e: unknown) => say(false, (e as Error).message)

  /** Measures new files and makes thumbnails, one at a time so the window stays responsive. */
  const prepare = async (list: MediaAsset[]): Promise<void> => {
    for (let i = 0; i < list.length; i++) {
      set({ busy: `Preparing previews (${i + 1} of ${list.length})…` })
      try { await window.api.media.setMeta(list[i].id, await probeAsset(list[i])) } catch (e) { fail(e) }
    }
    set({ busy: null })
    await get().load()
  }

  const report = (r: MediaImportResult): string => {
    const parts = [`Added ${r.added.length} file${r.added.length === 1 ? '' : 's'}.`]
    if (r.duplicates.length) parts.push(`${r.duplicates.length} already in the library (${r.duplicates.map((d) => d.existing).join(', ')}).`)
    if (r.errors.length) parts.push(r.errors.join(' '))
    return parts.join(' ')
  }

  const afterImport = async (r: MediaImportResult | null): Promise<void> => {
    if (!r) return
    say(r.errors.length === 0, report(r))
    await get().load()
    await prepare(r.added)
    await get().checkMissing(false)
  }

  return {
    library: [], assets: [], query: '', type: null, category: null, trash: false, selectedId: null, picks: NO_PICKS, missing: [],
    busy: null, message: null, playback: initialMedia, picker: null,

    savePexels: async (req) => {
      const r = await window.api.pexels.save(req)
      if (!r.ok) { say(false, r.error); return null }
      await get().load()
      if (!r.value.duplicate) await prepare([r.value.asset]) // measure it and make its thumbnail, like any imported file
      const fresh = get().library.find((a) => a.id === r.value.asset.id) ?? r.value.asset
      say(true, r.value.duplicate ? `“${fresh.name}” is already in the library.` : `Saved “${fresh.name}” to the library.`)
      return fresh
    },

    init: async () => {
      // Converting a MOV / MKV / WMA… to MP4 can take a while: say how far it is.
      window.api.media.onConvertProgress?.((p) => set({ busy: p ? `Converting “${p.name}” so every screen can play it… ${p.pct}%` : null }))
      window.api.media.onState((s) => {
        const prev = get().playback
        set({ playback: s })
        // Optional: move on to the next slide when a video or audio file finishes by itself.
        const op = useOperator.getState()
        if (prev.status !== 'ended' && s.status === 'ended' && !s.loop && op.settings.advanceAfterMedia) op.step(1)
      })
      set({ playback: await window.api.media.state() })
      await get().load()
    },

    load: async () => {
      const seq = ++loadSeq
      const { query, type, category, trash } = get()
      try {
        const [assets, library] = await Promise.all([
          window.api.media.list({ query, type, category, trashed: trash }),
          window.api.media.list({ query: '', type: null, category: null, trashed: false })
        ])
        if (seq !== loadSeq) return
        set({ assets, library })
        // Files that were never opened by the player (for example copied in by hand) get measured now.
        const pending = library.filter((a) => a.durationMs === null && a.width === null && a.probeError === null && !a.hasThumbnail).slice(0, 25)
        if (pending.length && get().busy === null) void prepare(pending)
      } catch (e) { fail(e) }
    },

    setFilter: (f) => { set({ type: f.type, category: f.category, trash: false }); void get().load() },
    setQuery: (query) => {
      set({ query })
      if (queryTimer) clearTimeout(queryTimer)
      queryTimer = setTimeout(() => void get().load(), 150)
    },
    setTrash: (trash) => { set({ trash, selectedId: null, picks: NO_PICKS }); void get().load() },
    setPicks: (picks) => set({ picks }),
    trashMany: async (ids) => {
      let done = 0
      try { for (const id of ids) { await window.api.media.trash(id); done++ } } catch (e) { fail(e) }
      set({ selectedId: null, picks: NO_PICKS })
      await get().load()
      if (done) say(true, `Moved ${done} file${done === 1 ? '' : 's'} to Deleted. Anything that uses them keeps working until you remove them for good.`)
    },
    restoreMany: async (ids) => {
      let done = 0
      try { for (const id of ids) { await window.api.media.restore(id); done++ } } catch (e) { fail(e) }
      set({ selectedId: null, picks: NO_PICKS })
      await get().load()
      if (done) say(true, `Restored ${done} file${done === 1 ? '' : 's'}.`)
    },
    purgeMany: async (ids) => {
      try {
        // Only files that nothing uses any more can go for good; the rest stay in Deleted, so no song, slide or service breaks.
        const n = await window.api.media.purge(ids)
        set({ selectedId: null, picks: NO_PICKS })
        await get().load()
        const kept = ids.length - n
        say(kept === 0, `Removed ${n} file${n === 1 ? '' : 's'} for good.` + (kept ? ` ${kept} ${kept === 1 ? 'is' : 'are'} still used by a song, slide, theme or service, so ${kept === 1 ? 'it stays' : 'they stay'} in Deleted.` : ''))
      } catch (e) { fail(e) }
    },
    select: (selectedId) => set({ selectedId }),

    importDialog: async () => {
      set({ busy: 'Importing…' })
      try { await afterImport(await window.api.media.importDialog()) } catch (e) { fail(e) }
      set({ busy: null })
    },
    importPaths: async (paths) => {
      if (!paths.length) return
      set({ busy: 'Importing…' })
      try { await afterImport(await window.api.media.importPaths(paths)) } catch (e) { fail(e) }
      set({ busy: null })
    },

    update: async (id, patch) => {
      try { await window.api.media.update(id, patch); await get().load() } catch (e) { fail(e) }
    },
    trashAsset: async (id) => {
      try { await window.api.media.trash(id); set({ selectedId: null }); await get().load(); say(true, 'Moved to Deleted. Anything that uses it keeps working until you remove the file for good.') } catch (e) { fail(e) }
    },
    restoreAsset: async (id) => {
      try { await window.api.media.restore(id); set({ selectedId: null, trash: false }); await get().load() } catch (e) { fail(e) }
    },
    replace: async (id) => {
      try {
        const a = await window.api.media.replace(id)
        if (!a) return
        say(true, `Replaced the file for “${a.name}”. Everything that uses it now uses the new file.`)
        await get().load()
        await prepare([a])
        await get().checkMissing(false)
      } catch (e) { fail(e) }
    },
    reprobe: async (id) => {
      const a = get().library.find((x) => x.id === id) ?? get().assets.find((x) => x.id === id)
      if (a) await prepare([a])
    },
    checkMissing: async (announce = true) => {
      try {
        const missing = await window.api.media.checkMissing()
        set({ missing })
        if (announce) say(missing.length === 0, missing.length === 0 ? 'All media files are in place.' : `${missing.length} file${missing.length === 1 ? ' is' : 's are'} missing from disk. Select one and choose Replace file.`)
      } catch (e) { fail(e) }
    },
    removeUnused: async () => {
      try {
        const unused = await window.api.media.unused()
        if (unused.length === 0) { say(true, 'Every file in the library is in use.'); return }
        const names = unused.slice(0, 8).map((a) => `• ${a.name}`).join('\n') + (unused.length > 8 ? `\n…and ${unused.length - 8} more` : '')
        if (!await confirmAsk(`Permanently delete ${unused.length} file${unused.length === 1 ? '' : 's'} that no song, theme or playlist uses?\n\n${names}\n\nThis cannot be undone.`)) return
        const n = await window.api.media.purge(unused.map((a) => a.id))
        set({ selectedId: null })
        say(true, `Removed ${n} unused file${n === 1 ? '' : 's'}.`)
        await get().load()
      } catch (e) { fail(e) }
    },

    openPicker: (picker) => set({ picker }),
    closePicker: () => set({ picker: null }),

    command: async (c) => {
      try { await window.api.media.command(c) } catch (e) { useOperator.getState().setNotice((e as Error).message) }
    },
    playAsset: async (a) => {
      if (a.type === 'image') return
      await get().command({ type: 'load', asset: { id: a.id, kind: a.type, title: a.name }, autoplay: useOperator.getState().settings.videoAutoplay })
    }
  }
})
