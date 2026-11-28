import { create } from 'zustand'
import { sermonPages, stageText } from '@shared/sermonNotes'
import { useOperator } from './store'

interface SermonState {
  playlistId: number | null
  title: string
  body: string
  page: number
  onStage: boolean // the stage display shows the current page
  saving: boolean
  open: (playlistId: number) => Promise<void>
  edit: (patch: { title?: string; body?: string }) => void
  step: (d: 1 | -1) => void
  goTo: (page: number) => void
  show: (on: boolean) => void
  flush: () => Promise<void>
}

let timer: ReturnType<typeof setTimeout> | null = null
let dirty = false

/** The sermon notes of the open service, saved as they are typed, and which page the stage display shows. */
export const useSermon = create<SermonState>((set, get) => ({
  playlistId: null, title: '', body: '', page: 0, onStage: false, saving: false,
  open: async (playlistId) => {
    if (get().playlistId === playlistId) return
    await get().flush()
    const n = await window.api.sermon.get(playlistId)
    set({ playlistId, title: n?.title ?? '', body: n?.body ?? '', page: 0, onStage: get().onStage && get().playlistId === playlistId })
  },
  edit: (patch) => {
    set(patch)
    const pages = sermonPages(get().body).length
    if (get().page >= pages) set({ page: pages - 1 })
    dirty = true
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void get().flush(), 700)
  },
  flush: async () => {
    if (timer) { clearTimeout(timer); timer = null }
    const { playlistId, title, body } = get()
    if (!dirty || playlistId === null) return
    dirty = false
    set({ saving: true })
    try { await window.api.sermon.save(playlistId, { title, body }) } catch (e) { dirty = true; useOperator.getState().setNotice(`The sermon notes could not be saved: ${(e as Error).message}`) } finally { set({ saving: false }) }
  },
  step: (d) => { const n = sermonPages(get().body).length; set({ page: Math.max(0, Math.min(n - 1, get().page + d)) }) },
  goTo: (page) => { const n = sermonPages(get().body).length; set({ page: Math.max(0, Math.min(n - 1, page)) }) },
  show: (on) => set({ onStage: on })
}))

/** What the stage display gets: the page's text and "Title · 2 / 5", only while the notes are showing. */
export function sermonFeed(s: Pick<SermonState, 'title' | 'body' | 'page' | 'onStage'>): { sermon?: string; sermonPage?: string } {
  if (!s.onStage) return {}
  const pages = sermonPages(s.body)
  const i = Math.min(s.page, pages.length - 1)
  return { sermon: stageText(pages[i]).slice(0, 12000), sermonPage: `${s.title ? `${s.title.slice(0, 120)} · ` : ''}${i + 1} / ${pages.length}` }
}
