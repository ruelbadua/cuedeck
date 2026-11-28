import { createHash } from 'crypto'
import { createReadStream, createWriteStream, promises as fs } from 'fs'
import { basename, join } from 'path'
import type { SqlDb } from './migrate'
import { extOf, MAX_MEDIA_BYTES, needsConversion, sniff } from '@shared/media'
import { findBySha, getAsset, insertAsset, purgeRows, replaceFileRow, ownerOf, restoreAsset, setMeta, setOwner, thumbnailPath, unusedAssets } from './mediaRepo'
import type { MediaAsset, MediaImportResult, MediaMeta } from '@shared/types'

export interface MediaDirs { root: string; thumbs: string }

export async function ensureDirs(root: string): Promise<MediaDirs> {
  const dirs = { root, thumbs: join(root, 'thumbs') }
  await fs.mkdir(dirs.thumbs, { recursive: true })
  return dirs
}

/** The only way to turn a stored file name into a path: it can never leave the media folder. */
export function assetPath(dirs: MediaDirs, fileName: string): string {
  if (/[\\/]/.test(fileName) || basename(fileName) !== fileName || fileName === '' || fileName.startsWith('.')) throw new Error('Invalid media file name.')
  return join(dirs.root, fileName)
}

const FRIENDLY: Record<string, string> = {
  ENOENT: 'The file could not be found.', EACCES: 'Windows would not let the app read the file.', EPERM: 'Windows would not let the app read the file.',
  EBUSY: 'The file is in use by another program.', ENOSPC: 'There is not enough free disk space.'
}
const friendly = (e: unknown): string => FRIENDLY[(e as { code?: string }).code ?? ''] ?? (e as Error).message

async function copyWithHash(src: string, dest: string): Promise<string> {
  const hash = createHash('sha256')
  const out = createWriteStream(dest)
  await new Promise<void>((resolve, reject) => {
    const rs = createReadStream(src)
    rs.on('data', (chunk) => {
      hash.update(chunk)
      if (!out.write(chunk)) { rs.pause(); out.once('drain', () => rs.resume()) }
    })
    rs.on('end', () => out.end(() => resolve()))
    rs.on('error', reject)
    out.on('error', reject)
  })
  return hash.digest('hex')
}

async function readHead(path: string): Promise<Uint8Array> {
  const fh = await fs.open(path, 'r')
  try {
    const buf = Buffer.alloc(64)
    const { bytesRead } = await fh.read(buf, 0, 64, 0)
    return buf.subarray(0, bytesRead)
  } finally { await fh.close() }
}

/** Validates a file and copies it into the library. Returns the asset and, if the same content was already there, which one. */
async function stage(dirs: MediaDirs, src: string): Promise<{ tmp: string; sha: string; ext: string; type: string; mime: string; size: number }> {
  const ext = extOf(src)
  const st = await fs.stat(src).catch((e) => { throw new Error(friendly(e)) })
  if (!st.isFile()) throw new Error('That is not a file.')
  if (st.size === 0) throw new Error('The file is empty.')
  if (st.size > MAX_MEDIA_BYTES) throw new Error('The file is larger than 4 GB.')
  const kind = sniff(await readHead(src).catch((e) => { throw new Error(friendly(e)) }), ext)
  if (!kind) throw new Error(`Not a supported media file. Use JPG, PNG, WebP, GIF, MP4, M4V, WebM, MP3, WAV, OGG, M4A or FLAC (the contents did not match “.${ext}”).`)
  const tmp = join(dirs.root, `.import-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.partial`)
  try {
    const sha = await copyWithHash(src, tmp)
    return { tmp, sha, ext, type: kind.type, mime: kind.mime, size: st.size }
  } catch (e) {
    await fs.rm(tmp, { force: true })
    throw new Error(friendly(e))
  }
}

/**
 * Copies a file into the media folder (once: the same file is never stored twice). `forSlides`: a picture of a slide from an imported
 * PowerPoint or PDF, kept with its presentation and not listed in the media library. A file you import yourself always shows in the
 * library, even when the same picture was first brought in with a presentation.
 */
export async function importFile(db: SqlDb, dirs: MediaDirs, src: string, forSlides = false): Promise<{ asset: MediaAsset; duplicateOf: MediaAsset | null }> {
  const s = await stage(dirs, src)
  try {
    const existing = findBySha(db, s.sha)
    if (existing) {
      await fs.rm(s.tmp, { force: true })
      if (existing.deleted) restoreAsset(db, existing.id)
      if (!forSlides && ownerOf(db, existing.id) === 'slides') setOwner(db, existing.id, null)
      return { asset: getAsset(db, existing.id) as MediaAsset, duplicateOf: existing }
    }
    const fileName = `${s.sha.slice(0, 16)}.${s.ext}`
    await fs.rename(s.tmp, assetPath(dirs, fileName))
    const name = basename(src).replace(/\.[^.]+$/, '').slice(0, 120) || 'Untitled'
    const asset = insertAsset(db, { category: s.type as MediaAsset['category'], name, fileName, sha256: s.sha, sizeBytes: s.size, mime: s.mime })
    if (forSlides) setOwner(db, asset.id, 'slides')
    return { asset, duplicateOf: null }
  } catch (e) {
    await fs.rm(s.tmp, { force: true })
    throw e
  }
}

/** Turns a file the screens cannot play (MOV, MKV, WMA…) into one they can; returns the converted copy's path. */
export type Converter = (src: string) => Promise<string>

export async function importFiles(db: SqlDb, dirs: MediaDirs, paths: string[], convert?: Converter): Promise<MediaImportResult> {
  const out: MediaImportResult = { added: [], duplicates: [], errors: [] }
  for (const p of paths.slice(0, 500)) {
    let converted: string | null = null
    try {
      if (needsConversion(p)) {
        if (!convert) throw new Error('this kind of file has to be converted to MP4 first, which needs ffmpeg (see Settings > Streaming, or the README).')
        converted = await convert(p)
      }
      const r = await importFile(db, dirs, converted ?? p)
      if (r.duplicateOf) out.duplicates.push({ name: basename(p), existing: r.duplicateOf.name })
      else out.added.push(r.asset)
    } catch (e) { out.errors.push(`${basename(p)}: ${(e as Error).message}`) } finally { if (converted) await fs.rm(converted, { force: true }) }
  }
  return out
}

/** Points an existing asset at a new file, so every song, theme and playlist that uses it keeps working. */
export async function replaceFile(db: SqlDb, dirs: MediaDirs, id: number, src: string): Promise<MediaAsset> {
  const asset = getAsset(db, id)
  if (!asset) throw new Error('That media file no longer exists.')
  const s = await stage(dirs, src)
  try {
    if (s.type !== asset.type) throw new Error(`The replacement must be ${asset.type === 'image' ? 'an image' : `a ${asset.type} file`}.`)
    const other = findBySha(db, s.sha)
    if (other && other.id !== id) throw new Error(`That file is already in your library as “${other.name}”. Use that one instead.`)
    const fileName = `${s.sha.slice(0, 16)}.${s.ext}`
    await fs.rename(s.tmp, assetPath(dirs, fileName))
    const oldThumb = thumbnailPath(db, id)
    replaceFileRow(db, id, { fileName, sha256: s.sha, sizeBytes: s.size, mime: s.mime })
    if (oldThumb) await fs.rm(join(dirs.root, oldThumb), { force: true })
    if (asset.fileName !== fileName) await fs.rm(assetPath(dirs, asset.fileName), { force: true })
    return getAsset(db, id) as MediaAsset
  } catch (e) {
    await fs.rm(s.tmp, { force: true })
    throw e
  }
}

/** Ids of library files that are no longer on disk (moved, deleted, or a backup restored without media). */
export async function findMissing(dirs: MediaDirs, assets: MediaAsset[]): Promise<number[]> {
  const out: number[] = []
  for (const a of assets) {
    try { await fs.access(assetPath(dirs, a.fileName)) } catch { out.push(a.id) }
  }
  return out
}

export function previewUnused(db: SqlDb): MediaAsset[] { return unusedAssets(db) }

export async function purgeAssets(db: SqlDb, dirs: MediaDirs, ids: number[]): Promise<number> {
  const { files, thumbs } = purgeRows(db, ids)
  for (const f of files) await fs.rm(assetPath(dirs, f), { force: true })
  for (const t of thumbs) await fs.rm(join(dirs.root, basename(t) === t ? t : join('thumbs', basename(t))), { force: true })
  return files.length
}

/** Saves the thumbnail and details the operator window measured, or records why the file would not play. */
export async function saveMeta(db: SqlDb, dirs: MediaDirs, id: number, m: MediaMeta): Promise<MediaAsset> {
  let thumbRel: string | null = null
  if (m.thumbnail) {
    const prefix = 'data:image/jpeg;base64,'
    if (!m.thumbnail.startsWith(prefix) || m.thumbnail.length > 400_000) throw new Error('Invalid thumbnail.')
    thumbRel = `thumbs/${id}.jpg`
    await fs.writeFile(join(dirs.thumbs, `${id}.jpg`), Buffer.from(m.thumbnail.slice(prefix.length), 'base64'))
  }
  setMeta(db, id, { width: m.width, height: m.height, durationMs: m.durationMs, thumbnailPath: thumbRel, probeError: m.probeError })
  return getAsset(db, id) as MediaAsset
}
