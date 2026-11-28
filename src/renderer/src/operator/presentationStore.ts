import { cleanGroup, moveId } from '@shared/organize'
import type { ShapeKind } from '@shared/design'
import { create } from 'zustand'
import { DEFAULT_FORMAT } from '@shared/format'
import { History } from '@shared/history'
import { applyBackgroundToAll, fitBox, liveSlideOf, moveElementOrder, newElement, newPresSlide, type SlideKind } from '@shared/slideElements'
import type { PresCategory, PresentationFull, PresentationInput, PresentationSummary, PresSlide, SlideElement, ThemeData } from '@shared/types'
import { registerOpenPresentation, useOperator } from './store'

const uid = () => crypto.randomUUID()
const history = new History<PresentationFull>(100, 1200)
let saveTimer: ReturnType<typeof setTimeout> | null = null
let queryTimer: ReturnType<typeof setTimeout> | null = null
let dirty = false
let loadSeq = 0

type Meta = Partial<Pick<PresentationFull, 'title' | 'category' | 'background' | 'backgroundMedia' | 'format'>>

export type ViewMode = 'tile' | 'grid' | 'group' | 'list'
const VIEW_KEY = 'shepherd.presView'
const loadView = (): ViewMode => { try { const v = localStorage.getItem(VIEW_KEY); return v === 'tile' || v === 'grid' || v === 'group' || v === 'list' ? v : 'grid' } catch { return 'grid' } }

interface PresStore {
  list: PresentationSummary[]
  templates: PresentationSummary[]
  query: string
  trash: boolean
  category: PresCategory | null
  setCategory: (c: PresCategory | null) => void
  pres: PresentationFull | null
  selectedElementId: string | null
  canUndo: boolean
  canRedo: boolean
  message: string | null
  load: () => Promise<void>
  setQuery: (q: string) => void
  setTrash: (t: boolean) => void
  open: (id: number) => Promise<void>
  createNew: (v: { title: string; category: PresCategory; templateId: number | null }) => Promise<void>
  saveNow: () => Promise<void>
  resync: () => void
  setMeta: (patch: Meta) => void
  applyThemeData: (data: ThemeData) => void
  addSlide: (kind: SlideKind) => void
  addSlides: (slides: PresSlide[]) => void
  duplicateSlide: (id: string) => void
  deleteSlide: (id: string) => void
  moveSlide: (id: string, dir: 1 | -1) => void
  moveSlideTo: (id: string, toIndex: number) => void
  groupSlides: (ids: string[], group: string) => void
  /** A drag in the slide groups: the new slide order and each slide's group, as one undoable step. */
  arrangeSlides: (order: string[], groups: Map<string, string>) => void
  /** A drag in the presentation list: the new order and the groups that changed, saved together. */
  arrangeList: (order: number[], changed: Map<string, number[]>) => Promise<void>
  setGroupOf: (ids: number[], group: string) => Promise<void> // sidebar groups of presentations
  reorderList: (ids: number[]) => Promise<void>
  renameById: (id: number, title: string) => Promise<void>
  duplicateById: (id: number) => Promise<void>
  removeById: (id: number) => Promise<void>
  viewMode: ViewMode
  setViewMode: (m: ViewMode) => void
  cardsPerRow: number // 0 = as many as fit; 3..6 in Grid and Group view
  /** Reorder mode (the lock): slides can be dragged only while it is on, so nothing moves by accident during a service. */
  reorderMode: boolean
  setReorderMode: (on: boolean) => void
  setCardsPerRow: (n: number) => void
  patchSlide: (id: string, patch: Partial<Omit<PresSlide, 'id' | 'elements'>>) => void
  /** One background for several slides, as one step to undo. null goes back to the presentation's own background. */
  setSlidesMedia: (ids: string[], media: PresSlide['media']) => void
  clearTransitions: () => void
  /** The same IN / OUT text motion on every slide, as one step to undo. */
  setAllMotion: (motion: PresSlide['motion']) => void
  setSlideElements: (slideId: string, elements: SlideElement[]) => void // replaces all boxes at once (build-in-order)
  addElement: (slideId: string, kind: 'text' | 'image' | 'shape' | 'camera', shape?: ShapeKind) => void
  patchElement: (slideId: string, elId: string, patch: Partial<Omit<SlideElement, 'id' | 'kind'>>) => void
  deleteElement: (slideId: string, elId: string) => void
  duplicateElement: (slideId: string, elId: string) => void
  addPicture: (slideId: string, assetId: number) => void
  moveElement: (slideId: string, elId: string, dir: 1 | -1) => void
  selectElement: (id: string | null) => void
  applyBackgroundToAll: (slideId: string) => void
  duplicate: (o?: { title?: string; asTemplate?: boolean }) => Promise<void>
  remove: () => Promise<void>
  restore: () => Promise<void>
  undo: () => void
  redo: () => void
}

export const usePresentations = create<PresStore>((set, get) => {
  registerOpenPresentation(() => get().pres?.id ?? null)
  const say = (message: string) => set({ message })
  const fail = (e: unknown) => say((e as Error).message)

  /** Keeps the operator's slide list (preview, Go Live, Next/Previous) in step with the open presentation. */
  const sync = (select?: string) => {
    const p = get().pres
    useOperator.getState().setExtraSlides(p ? p.slides.map((s) => ({ ...liveSlideOf(p, s), group: p.title })) : [])
    if (select) useOperator.setState({ selectedId: select })
  }

  const flush = async (): Promise<void> => {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
    const p = get().pres
    if (!p || !dirty || p.builtin) return
    if (!p.title.trim()) { useOperator.setState({ saveStatus: 'error', notice: 'Give this presentation a title so it can be saved.' }); return }
    dirty = false
    useOperator.setState({ saveStatus: 'saving' })
    const { id, builtin: _b, createdAt: _c, updatedAt: _u, ...input } = p
    try {
      await window.api.presentations.save(id, input as PresentationInput)
      if (!dirty) useOperator.setState({ saveStatus: 'saved' })
      void get().load()
    } catch (e) {
      dirty = true
      useOperator.setState({ saveStatus: 'error', notice: `Could not save “${p.title}”: ${(e as Error).message}` })
    }
  }
  const schedule = () => {
    dirty = true
    useOperator.setState({ saveStatus: 'unsaved' })
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void flush(), 600)
  }

  const mutate = (fn: (p: PresentationFull) => PresentationFull, key: string | null = null, select?: string): void => {
    const cur = get().pres
    if (!cur) return
    if (cur.builtin) { say('Built-in templates are read only. Choose Duplicate to make your own copy.'); return }
    const next = fn(cur)
    if (next === cur) return
    history.record(cur, key)
    set({ pres: next, canUndo: history.canUndo, canRedo: history.canRedo, message: null })
    schedule()
    sync(select)
    // If the selected slide no longer exists, move to a neighbour.
    const sel = useOperator.getState().selectedId
    if (!select && sel && !next.slides.some((s) => s.id === sel)) useOperator.setState({ selectedId: next.slides[0]?.id ?? null })
  }

  const restoreSnapshot = (snap: PresentationFull | null) => {
    if (!snap) return
    set({ pres: snap, canUndo: history.canUndo, canRedo: history.canRedo })
    schedule()
    sync()
  }

  const mapSlide = (p: PresentationFull, id: string, fn: (s: PresSlide) => PresSlide): PresentationFull => ({ ...p, slides: p.slides.map((s) => (s.id === id ? fn(s) : s)) })

  return {
    list: [], templates: [], query: '', trash: false, category: null, setCategory: (category) => set({ category }), pres: null, selectedElementId: null, canUndo: false, canRedo: false, message: null,

    load: async () => {
      const mine = ++loadSeq
      const { query, trash } = get()
      try {
        const [list, templates] = await Promise.all([
          window.api.presentations.list({ query, templates: false, trashed: trash }),
          window.api.presentations.list({ query, templates: true, trashed: trash })
        ])
        if (mine === loadSeq) set({ list, templates })
      } catch (e) { fail(e) }
    },
    setQuery: (query) => {
      set({ query })
      if (queryTimer) clearTimeout(queryTimer)
      queryTimer = setTimeout(() => void get().load(), 150)
    },
    setTrash: (trash) => { set({ trash }); void get().load() },

    open: async (id) => {
      await flush()
      try {
        const p = await window.api.presentations.get(id)
        if (!p) { say('That presentation no longer exists.'); void get().load(); return }
        history.clear()
        set({ pres: p, selectedElementId: null, canUndo: false, canRedo: false, message: p.builtin ? 'Built-in template (read only). Choose Duplicate to make your own copy.' : null })
        useOperator.setState({ mode: 'presentations' })
        sync(p.slides[0]?.id)
      } catch (e) { fail(e) }
    },

    createNew: async ({ title, category, templateId }) => {
      await flush()
      try {
        let created: PresentationFull
        if (templateId !== null) created = await window.api.presentations.duplicate(templateId, { title, asTemplate: false })
        else {
          const slide = newPresSlide('title', uid)
          slide.elements[0].text = title
          created = await window.api.presentations.create({ title, category, isTemplate: false, background: 'transparent', backgroundMedia: null, format: { ...DEFAULT_FORMAT }, slides: [slide] })
        }
        if (templateId !== null && created.category !== category) {
          const { id, builtin: _b, createdAt: _c, updatedAt: _u, ...input } = created
          await window.api.presentations.save(id, { ...(input as PresentationInput), category })
        }
        useOperator.setState({ dialog: null })
        await get().load()
        await get().open(created.id)
        useOperator.setState({ dialog: 'designSlide' }) // a new presentation opens straight in the designer
      } catch (e) { fail(e) }
    },

    saveNow: flush,
    resync: () => sync(),

    setMeta: (patch) => mutate((p) => ({ ...p, ...patch }), `meta:${Object.keys(patch).join(',')}`),
    applyThemeData: (d) => mutate((p) => ({
      ...p, background: d.background, backgroundMedia: d.media, format: { ...d.format },
      slides: p.slides.map((s) => ({ ...s, background: null, media: null, elements: s.elements.map((e) => ({ ...e, format: null })) }))
    })),

    addSlide: (kind) => {
      const slide = newPresSlide(kind, uid)
      const after = useOperator.getState().selectedId
      mutate((p) => {
        const i = p.slides.findIndex((s) => s.id === after)
        const slides = [...p.slides]
        slides.splice(i < 0 ? slides.length : i + 1, 0, slide)
        return { ...p, slides }
      }, null, slide.id)
      set({ selectedElementId: null })
    },
    addSlides: (slides) => {
      if (!slides.length) return
      const after = useOperator.getState().selectedId
      mutate((p) => {
        const i = p.slides.findIndex((s) => s.id === after)
        const next = [...p.slides]
        next.splice(i < 0 ? next.length : i + 1, 0, ...slides)
        return { ...p, slides: next }
      }, null, slides[0].id)
      say(`Added ${slides.length} slide${slides.length === 1 ? '' : 's'} to “${get().pres?.title ?? ''}”.`)
    },
    duplicateSlide: (id) => {
      let copyId = ''
      mutate((p) => {
        const i = p.slides.findIndex((s) => s.id === id)
        if (i < 0) return p
        copyId = uid()
        const copy: PresSlide = { ...p.slides[i], id: copyId, name: `${p.slides[i].name} (copy)`, elements: p.slides[i].elements.map((e) => ({ ...e, id: uid() })) }
        return { ...p, slides: [...p.slides.slice(0, i + 1), copy, ...p.slides.slice(i + 1)] }
      }, null)
      if (copyId) { useOperator.setState({ selectedId: copyId }); set({ selectedElementId: null }) }
    },
    deleteSlide: (id) => {
      const p = get().pres
      const i = p?.slides.findIndex((s) => s.id === id) ?? -1
      mutate((q) => ({ ...q, slides: q.slides.filter((s) => s.id !== id) }), null)
      const q = get().pres
      if (q && i >= 0) useOperator.setState({ selectedId: q.slides[Math.min(i, q.slides.length - 1)]?.id ?? null })
      set({ selectedElementId: null })
    },
    moveSlide: (id, dir) => mutate((p) => {
      const i = p.slides.findIndex((s) => s.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= p.slides.length) return p
      const slides = [...p.slides]
      ;[slides[i], slides[j]] = [slides[j], slides[i]]
      return { ...p, slides }
    }),
    moveSlideTo: (id, toIndex) => mutate((p) => {
      const ids = moveId(p.slides.map((s) => s.id), id, toIndex)
      if (ids.every((x, i) => x === p.slides[i].id)) return p
      const by = new Map(p.slides.map((s) => [s.id, s]))
      return { ...p, slides: ids.map((x) => by.get(x)!) }
    }),
    groupSlides: (ids, group) => mutate((p) => {
      const g = cleanGroup(group)
      const set = new Set(ids)
      return { ...p, slides: p.slides.map((s) => (set.has(s.id) ? (g ? { ...s, group: g } : { ...s, group: undefined }) : s)) }
    }, null),
    arrangeSlides: (order, groups) => mutate((p) => {
      const byId = new Map(p.slides.map((s) => [s.id, s]))
      const slides = order.map((id) => byId.get(id)).filter((s): s is NonNullable<typeof s> => !!s).map((s) => {
        const g = cleanGroup(groups.get(s.id) ?? s.group ?? '')
        return g ? { ...s, group: g } : { ...s, group: undefined }
      })
      return slides.length === p.slides.length ? { ...p, slides } : p
    }, null),
    arrangeList: async (order, changed) => {
      try {
        for (const [group, ids] of changed) for (const id of ids) await window.api.presentations.setGroup(id, group)
        await window.api.presentations.reorder(order)
        await get().load()
      } catch (e) { fail(e) }
    },
    setGroupOf: async (ids, group) => {
      try { for (const id of ids) await window.api.presentations.setGroup(id, group); await get().load() } catch (e) { fail(e) }
    },
    reorderList: async (ids) => {
      try { await window.api.presentations.reorder(ids); await get().load() } catch (e) { fail(e) }
    },
    renameById: async (id, title) => {
      const clean = title.trim()
      if (!clean) return
      try {
        await flush()
        const full = await window.api.presentations.get(id)
        if (!full || full.builtin || full.title === clean) return
        const { id: _i, builtin: _b, createdAt: _c, updatedAt: _u, ...input } = full
        await window.api.presentations.save(id, { ...(input as PresentationInput), title: clean })
        const cur = get().pres
        if (cur?.id === id) set({ pres: { ...cur, title: clean } })
        await get().load()
      } catch (e) { fail(e) }
    },
    duplicateById: async (id) => { if (get().pres?.id !== id) await get().open(id); await get().duplicate() },
    removeById: async (id) => { if (get().pres?.id !== id) await get().open(id); await get().remove() },
    viewMode: loadView(),
    reorderMode: false,
    setReorderMode: (reorderMode) => set({ reorderMode }),
    cardsPerRow: (() => { try { const n = Number(localStorage.getItem('shepherd.cardsPerRow')); return [3, 4, 5, 6].includes(n) ? n : 0 } catch { return 0 } })(),
    setCardsPerRow: (n) => { try { localStorage.setItem('shepherd.cardsPerRow', String(n)) } catch { /* not remembered */ } set({ cardsPerRow: n }) },
    setViewMode: (viewMode) => { try { localStorage.setItem(VIEW_KEY, viewMode) } catch { /* the choice just is not remembered */ } set({ viewMode }) },
    setAllMotion: (motion) => mutate((p) => ({ ...p, slides: p.slides.map((s) => ({ ...s, motion })) }), 'motion:all'),
    setSlidesMedia: (ids, media) => mutate((p) => ({ ...p, slides: p.slides.map((s) => (ids.includes(s.id) ? { ...s, media } : s)) }), `media:${ids.join(',')}`),
    clearTransitions: () => mutate((p) => ({ ...p, slides: p.slides.map((s) => (s.transition ? { ...s, transition: null } : s)) }), 'transitions:clear'),
    patchSlide: (id, patch) => mutate((p) => mapSlide(p, id, (s) => ({ ...s, ...patch })), `slide:${id}:${Object.keys(patch).join(',')}`),

    addElement: (slideId, kind, shape) => {
      const el = newElement(kind, uid, shape)
      mutate((p) => mapSlide(p, slideId, (s) => ({ ...s, elements: [...s.elements, el] })), null)
      set({ selectedElementId: el.id })
    },
    duplicateElement: (slideId, elId) => {
      const src = get().pres?.slides.find((x) => x.id === slideId)?.elements.find((e) => e.id === elId)
      if (!src) return
      const copy = { ...src, id: uid(), x: Math.min(src.x + 3, 100 - src.w), y: Math.min(src.y + 3, 100 - src.h) }
      mutate((p) => mapSlide(p, slideId, (s) => ({ ...s, elements: [...s.elements, copy] })), null)
      set({ selectedElementId: copy.id })
    },
    addPicture: (slideId, assetId) => {
      const el = { ...newElement('image', uid), assetId }
      mutate((p) => mapSlide(p, slideId, (s) => ({ ...s, elements: [...s.elements, el] })), null)
      set({ selectedElementId: el.id })
    },
    setSlideElements: (slideId, elements) => mutate((p) => mapSlide(p, slideId, (s) => ({ ...s, elements })), `slide:${slideId}:animations`),
    patchElement: (slideId, elId, patch) => mutate((p) => mapSlide(p, slideId, (s) => ({
      ...s, elements: s.elements.map((e) => (e.id === elId ? { ...e, ...patch, ...('x' in patch || 'y' in patch || 'w' in patch || 'h' in patch ? fitBox({ x: patch.x ?? e.x, y: patch.y ?? e.y, w: patch.w ?? e.w, h: patch.h ?? e.h }) : {}) } : e))
    })), `el:${elId}:${Object.keys(patch).join(',')}`),
    deleteElement: (slideId, elId) => {
      mutate((p) => mapSlide(p, slideId, (s) => ({ ...s, elements: s.elements.filter((e) => e.id !== elId) })), null)
      set({ selectedElementId: null })
    },
    moveElement: (slideId, elId, dir) => mutate((p) => mapSlide(p, slideId, (s) => ({ ...s, elements: moveElementOrder(s.elements, elId, dir) })), null),
    selectElement: (selectedElementId) => set({ selectedElementId }),
    applyBackgroundToAll: (slideId) => mutate((p) => ({ ...p, slides: applyBackgroundToAll(p.slides, slideId) }), null),

    duplicate: async (o) => {
      const p = get().pres
      if (!p) return
      await flush()
      try {
        const copy = await window.api.presentations.duplicate(p.id, o)
        await get().load()
        await get().open(copy.id)
        say(o?.asTemplate ? `Saved “${copy.title}” as a template.` : `Created “${copy.title}”.`)
      } catch (e) { fail(e) }
    },
    remove: async () => {
      const p = get().pres
      if (!p) return
      dirty = false
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
      try {
        await window.api.presentations.remove(p.id)
        set({ pres: null, selectedElementId: null })
        sync()
        await get().load()
      } catch (e) { fail(e) }
    },
    restore: async () => {
      const p = get().pres
      if (!p) return
      try {
        await window.api.presentations.restore(p.id)
        set({ trash: false, pres: null })
        sync()
        await get().load()
      } catch (e) { fail(e) }
    },
    undo: () => { const c = get().pres; if (c) restoreSnapshot(history.undo(c)) },
    redo: () => { const c = get().pres; if (c) restoreSnapshot(history.redo(c)) }
  }
})
