import { create } from 'zustand'

import { readUi, updateUi, useUi } from './uiPrefs'

interface Fold { collapsed: boolean; toggle: () => void }
// Older versions kept these two in the window's own storage; they are carried over once into the saved layout.
const legacy = (key: string): boolean => { try { return localStorage.getItem(key) === '1' } catch { return false } }
let migrated = false
/** Run once the saved settings have loaded. */
export function migrateLegacyLayout(): void {
  if (migrated) return
  migrated = true
  try {
    const side = legacy('shepherd.sidebarCollapsed'), rail = legacy('shepherd.railCollapsed')
    if (side || rail) { updateUi((u) => ({ ...u, sidebarCollapsed: u.sidebarCollapsed || side, railCollapsed: u.railCollapsed || rail })); localStorage.removeItem('shepherd.sidebarCollapsed'); localStorage.removeItem('shepherd.railCollapsed') }
  } catch { /* nothing to carry over */ }
}
const toggleSide = (): void => updateUi((u) => ({ ...u, sidebarCollapsed: !u.sidebarCollapsed }), 0)
const toggleRail = (): void => updateUi((u) => ({ ...u, railCollapsed: !u.railCollapsed }), 0)

/** Whether the list on the left is folded away to a thin strip. Saved with the layout, so it is the same after a restart. */
export function useLayout<T>(sel: (s: Fold) => T): T { return sel({ collapsed: useUi().sidebarCollapsed, toggle: toggleSide }) }
useLayout.getState = (): Fold => ({ collapsed: readUi().sidebarCollapsed, toggle: toggleSide })

/** Whether the right column (Live, Up Next, properties) is folded away to a thin strip. Saved with the layout. */
export function useRail<T>(sel: (s: Fold) => T): T { return sel({ collapsed: useUi().railCollapsed, toggle: toggleRail }) }
useRail.getState = (): Fold => ({ collapsed: readUi().railCollapsed, toggle: toggleRail })

export type PlaylistTab = 'order' | 'services'
const TAB_KEY = 'shepherd.playlistTab'
const readTab = (): PlaylistTab => { try { return localStorage.getItem(TAB_KEY) === 'services' ? 'services' : 'order' } catch { return 'order' } }

/** Which list the Playlists sidebar shows: the open service's running order, or the list of services. Shared so the top bar can switch it. */
export const usePlaylistTab = create<{ tab: PlaylistTab; setTab: (t: PlaylistTab) => void }>((set) => ({
  tab: readTab(),
  setTab: (tab) => { try { localStorage.setItem(TAB_KEY, tab) } catch { /* only a convenience */ } set({ tab }) }
}))

/** Unfolds the left column if it is folded (so what was just opened can be seen). */
export function showSidebar(): void { if (useLayout.getState().collapsed) useLayout.getState().toggle() }
