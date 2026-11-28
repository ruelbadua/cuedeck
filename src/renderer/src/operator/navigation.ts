import type { MediaCategory, MediaType, PresCategory } from '@shared/types'
import { useBible } from './bibleStore'
import { useMedia } from './mediaStore'
import { usePresentations } from './presentationStore'
import { useShowView, type ShowView } from './showView'
import { computePlayable, useOperator, type Mode } from './store'
import { useThemes } from './themeStore'
import { showSidebar, usePlaylistTab } from './layoutStore'

/** One place that knows how to open each workspace, used by the module bar, the shortcuts, search and the sidebar. */
export type ModuleId = 'playlist' | 'presentation' | 'songs' | 'scripture' | 'media' | 'countdown' | 'overlays' | 'audience' | 'stage'
export interface MediaFilter { type: MediaType | null; category: MediaCategory | null }

export const MEDIA_FILTERS: { id: string; key: 'nav.media' | 'nav.images' | 'nav.videos' | 'nav.audio' | 'nav.backgrounds' | 'mod.motion'; filter: MediaFilter }[] = [
  { id: 'all', key: 'nav.media', filter: { type: null, category: null } },
  { id: 'images', key: 'nav.images', filter: { type: 'image', category: null } },
  { id: 'videos', key: 'nav.videos', filter: { type: 'video', category: null } },
  { id: 'audio', key: 'nav.audio', filter: { type: 'audio', category: null } },
  { id: 'backgrounds', key: 'nav.backgrounds', filter: { type: null, category: 'background' } },
  // Motion loops are the background videos: backgrounds that move.
  { id: 'motion', key: 'mod.motion', filter: { type: 'video', category: 'background' } }
]

export async function openMode(mode: Mode, opts: { presCategory?: PresCategory | null } = {}): Promise<void> {
  void usePresentations.getState().saveNow() // never leave edits unsaved when switching views
  if (mode === 'themes') void useThemes.getState().load()
  if (mode === 'presentations') { usePresentations.getState().setCategory(opts.presCategory ?? null); void usePresentations.getState().load() }
  if (mode === 'bible') void useBible.getState().load()
  await useOperator.getState().setMode(mode)
  if (mode === 'presentations') usePresentations.getState().resync()
}

/**
 * Opens a service in Playlists with its running order showing in the left column (unfolded if it was folded), its first item
 * picked, and that item's slides in the middle. Used by the playlist picker and search.
 */
export async function openPlaylistView(id: number): Promise<void> {
  await openMode('playlists')
  await useOperator.getState().openPlaylist(id)
  const s = useOperator.getState()
  if (s.playlist?.id !== id) return // it could not be opened; the store has said why
  usePlaylistTab.getState().setTab('order')
  showSidebar()
  const first = s.playlist.items.find((i) => i.id === s.playlist!.activeItemId) ?? s.playlist.items[0]
  if (first && s.selectedItemId === null) s.selectItem(first.id)
}

export function openModule(id: ModuleId, opts: { media?: MediaFilter } = {}): Promise<void> {
  switch (id) {
    case 'playlist': return openMode('playlists')
    case 'presentation': return openMode('presentations')
    case 'songs': return openMode('songs')
    case 'scripture': return openMode('bible')
    case 'media': useMedia.getState().setFilter(opts.media ?? MEDIA_FILTERS[0].filter); return openMode('media')
    case 'countdown': case 'overlays': case 'audience': case 'stage': useShowView.getState().setView(id as ShowView); return openMode('show')
  }
}

/** Which module the open workspace belongs to (null for the extra workspaces under More). */
export function activeModule(mode: Mode, view: ShowView, presCategory: PresCategory | null): ModuleId | null {
  switch (mode) {
    case 'playlists': return 'playlist'
    case 'presentations': return presCategory === 'announcements' ? null : 'presentation'
    case 'songs': return 'songs'
    case 'bible': return 'scripture'
    case 'media': return 'media'
    case 'show': return view
    default: return null
  }
}

/**
 * Back to the service after a detour: the pastor asked for a Bible verse (or a song, or a quick slide) that is not in the service or
 * presentation. Opens the service or presentation again, at the slide that was live before the detour, and puts it back on screen.
 * A video or audio slide is only selected (it is not started again).
 */
export async function returnToFlow(): Promise<void> {
  const r = useOperator.getState().returnTo
  if (!r) return
  if (r.mode === 'playlists') {
    if (r.playlistId !== null && useOperator.getState().playlist?.id !== r.playlistId) await useOperator.getState().openPlaylist(r.playlistId)
    await openMode('playlists')
  } else {
    const pres = usePresentations.getState()
    if (r.presentationId !== null && pres.pres?.id !== r.presentationId) await pres.open(r.presentationId)
    else await openMode('presentations')
  }
  const st = useOperator.getState()
  const slide = computePlayable(st.mode, st.slides, st.song, st.playlist, st.extraSlides).find((x) => x.id === r.slide.id) ?? r.slide
  useOperator.setState({ selectedId: slide.id, ...(st.mode === 'playlists' ? { selectedItemId: Number(slide.id.split(':')[0]) || null } : {}) })
  if (slide.action) useOperator.setState({ detour: false })
  else st.goLiveSlide(slide)
}
