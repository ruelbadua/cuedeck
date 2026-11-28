import { create } from 'zustand'
import { DEFAULT_FORMAT } from '@shared/format'
import type { Theme, ThemeData } from '@shared/types'
import { useOperator } from './store'

export interface ThemeDraft { name: string; category: string; data: ThemeData }

interface ThemeStore {
  themes: Theme[]
  selectedId: number | null
  draft: ThemeDraft | null
  dirty: boolean
  error: string | null
  load: () => Promise<void>
  select: (id: number) => void
  edit: (patch: { name?: string; category?: string; data?: Partial<ThemeData> }) => void
  create: () => Promise<void>
  save: () => Promise<void>
  duplicate: () => Promise<void>
  remove: () => Promise<void>
}

const draftOf = (t: Theme): ThemeDraft => ({ name: t.name, category: t.category, data: { ...t.data, format: { ...t.data.format } } })

export const useThemes = create<ThemeStore>((set, get) => {
  const fail = (e: unknown) => set({ error: (e as Error).message })
  const adopt = (t: Theme) => set({ selectedId: t.id, draft: draftOf(t), dirty: false, error: null })

  return {
    themes: [], selectedId: null, draft: null, dirty: false, error: null,

    load: async () => {
      try {
        const themes = await window.api.themes.list()
        set({ themes })
        const sel = get().selectedId
        const cur = themes.find((t) => t.id === sel) ?? themes[0]
        if (cur && (!get().dirty || cur.id !== sel)) adopt(cur)
      } catch (e) { fail(e) }
    },
    select: (id) => {
      const t = get().themes.find((x) => x.id === id)
      if (t) adopt(t)
    },
    edit: (patch) => {
      const d = get().draft
      if (!d) return
      set({ draft: { name: patch.name ?? d.name, category: patch.category ?? d.category, data: { ...d.data, ...patch.data } }, dirty: true, error: null })
    },
    create: async () => {
      const names = new Set(get().themes.map((t) => t.name))
      let name = 'New theme'
      for (let i = 2; names.has(name); i++) name = `New theme ${i}`
      try {
        const t = await window.api.themes.create(name, 'Custom', { background: '#0b1f3a', media: null, format: { ...DEFAULT_FORMAT } })
        await get().load()
        adopt(t)
      } catch (e) { fail(e) }
    },
    save: async () => {
      const { selectedId, draft } = get()
      if (selectedId === null || !draft) return
      try {
        const t = await window.api.themes.update(selectedId, draft.name, draft.category, draft.data)
        await get().load()
        adopt(t)
        useOperator.getState().showInfo(`Saved theme “${t.name}”`)
      } catch (e) { fail(e) }
    },
    duplicate: async () => {
      const id = get().selectedId
      if (id === null) return
      try {
        const t = await window.api.themes.duplicate(id)
        await get().load()
        adopt(t)
      } catch (e) { fail(e) }
    },
    remove: async () => {
      const id = get().selectedId
      if (id === null) return
      try {
        await window.api.themes.remove(id)
        const s = useOperator.getState().settings
        if (s.defaultThemeId === id) await useOperator.getState().saveSetting('defaultThemeId', null)
        set({ selectedId: null, draft: null, dirty: false })
        await get().load()
      } catch (e) { fail(e) }
    }
  }
})
