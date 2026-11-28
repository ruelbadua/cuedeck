import { dialog, type BrowserWindow } from 'electron'
import { promises as fs } from 'fs'
import { basename, join, resolve, sep } from 'path'
import { isInsideFolder, localKind, MAX_LOCAL_ENTRIES, type LocalEntry, type LocalListing } from '@shared/localFiles'

/**
 * Browsing pictures, videos and sounds on this computer from the media library. Only folders the operator added (with a folder
 * dialog) can be listed or shown, and only media files are returned; nothing is copied until the operator imports it.
 */
export async function chooseFolder(win: BrowserWindow | null): Promise<string | null> {
  const r = win ? await dialog.showOpenDialog(win, { title: 'Add a folder of pictures, videos or music', properties: ['openDirectory'] }) : await dialog.showOpenDialog({ title: 'Add a folder', properties: ['openDirectory'] })
  return r.canceled || r.filePaths.length === 0 ? null : resolve(r.filePaths[0])
}

/** The added folder that contains `path`, if any. */
export function allowedRoot(folders: string[], path: string): string | null {
  const p = resolve(path)
  return folders.map((f) => resolve(f)).find((f) => isInsideFolder(f, p, sep)) ?? null
}

export async function listFolder(folders: string[], path: string): Promise<LocalListing> {
  const p = resolve(path)
  const root = allowedRoot(folders, p)
  if (!root) throw new Error('That folder is not one you added to the media library.')
  const dirents = await fs.readdir(p, { withFileTypes: true }).catch(() => { throw new Error('This folder could not be opened. It may have been moved, renamed or disconnected.') })
  const entries: LocalEntry[] = []
  let truncated = false
  for (const d of dirents) {
    if (d.name.startsWith('.')) continue
    const kind = d.isDirectory() ? 'folder' : d.isFile() ? localKind(d.name) : null
    if (!kind) continue
    if (entries.length >= MAX_LOCAL_ENTRIES) { truncated = true; break }
    const full = join(p, d.name)
    const st = await fs.stat(full).catch(() => null)
    if (!st) continue
    entries.push({ name: d.name, path: full, kind, sizeBytes: kind === 'folder' ? 0 : st.size, modifiedMs: Math.round(st.mtimeMs) })
  }
  return { folder: root, path: p, entries, truncated }
}

/** A media file inside an added folder, for media://local/?p=… (pictures and video previews in the browser). */
export function localFileFor(folders: string[], path: string): { path: string; name: string } | null {
  const p = resolve(path)
  if (!allowedRoot(folders, p) || !localKind(basename(p))) return null
  return { path: p, name: basename(p) }
}
