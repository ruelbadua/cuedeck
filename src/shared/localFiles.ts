import { CONVERTIBLE, MEDIA_EXTENSIONS } from './media'
import type { MediaType } from './types'

/** A picture, video or sound file (or a folder) in one of the folders on this computer that the operator added to the media library. */
export interface LocalEntry { name: string; path: string; kind: 'folder' | MediaType; sizeBytes: number; modifiedMs: number }
export interface LocalListing { folder: string; path: string; entries: LocalEntry[]; truncated: boolean }
export const MAX_LOCAL_ENTRIES = 2000

/** What a file is from its name (the contents are checked again when it is imported). */
export function localKind(name: string): MediaType | null {
  const ext = name.toLowerCase().split('.').pop() ?? ''
  return name.includes('.') ? MEDIA_EXTENSIONS[ext]?.type ?? CONVERTIBLE[ext] ?? null : null
}

const norm = (p: string, sep: string): string => {
  const s = p.replace(/[\\/]+/g, sep)
  return s.length > 1 && s.endsWith(sep) && !/^[A-Za-z]:\\$/.test(s) ? s.slice(0, -1) : s
}

/**
 * Whether `path` is `folder` or inside it. Both must already be resolved (no "..") by the caller; on Windows the comparison ignores
 * case. Used so the app only ever lists or shows files from folders the operator chose.
 */
export function isInsideFolder(folder: string, path: string, sep = '/', caseless = sep === '\\'): boolean {
  let f = norm(folder, sep), p = norm(path, sep)
  if (caseless) { f = f.toLowerCase(); p = p.toLowerCase() }
  return p === f || p.startsWith(f.endsWith(sep) ? f : f + sep)
}

export type LocalSort = 'newest' | 'oldest' | 'type' | 'name'
const TYPE_ORDER: Record<LocalEntry['kind'], number> = { folder: 0, image: 1, video: 2, audio: 3 }

/** Folders first, then files in the chosen order. */
export function sortEntries(list: LocalEntry[], by: LocalSort): LocalEntry[] {
  const byName = (a: LocalEntry, b: LocalEntry) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  return [...list].sort((a, b) => {
    if ((a.kind === 'folder') !== (b.kind === 'folder')) return a.kind === 'folder' ? -1 : 1
    if (by === 'newest') return b.modifiedMs - a.modifiedMs || byName(a, b)
    if (by === 'oldest') return a.modifiedMs - b.modifiedMs || byName(a, b)
    if (by === 'type') return TYPE_ORDER[a.kind] - TYPE_ORDER[b.kind] || byName(a, b)
    return byName(a, b)
  })
}

/** The media library's own files in the chosen order (they come newest first). */
export function sortAssets<T extends { name: string; type: MediaType; createdAt: string; id: number }>(list: T[], by: LocalSort): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  const when = (a: T) => `${a.createdAt}|${String(a.id).padStart(10, '0')}`
  return [...list].sort((a, b) => {
    if (by === 'newest') return when(b).localeCompare(when(a))
    if (by === 'oldest') return when(a).localeCompare(when(b))
    if (by === 'type') return TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || byName(a, b)
    return byName(a, b)
  })
}
