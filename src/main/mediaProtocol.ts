import { isFontFileName } from '@shared/fonts'
import { protocol } from 'electron'
import { createReadStream, promises as fs } from 'fs'
import { basename, join } from 'path'
import { Readable } from 'stream'
import type { SqlDb } from './migrate'
import { getAsset, thumbnailPath } from './mediaRepo'
import { assetPath, type MediaDirs } from './mediaFiles'
import { MEDIA_EXTENSIONS, parseRange } from '@shared/media'
import { localFileFor } from './localFiles'

/** Must run before the app is ready. */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
    // The phone remote designer's preview (see remotePreview.ts)
    { scheme: 'remote-preview', privileges: { standard: true, secure: true } }
  ])
}

const notFound = () => new Response('Not found', { status: 404 })

/**
 * Serves media://asset/<id> and media://thumb/<id> from the managed media folder only (lookups go through the database,
 * so no path from the page is ever used). Supports Range requests so videos can seek.
 */
export function handleMediaProtocol(db: SqlDb, dirs: MediaDirs, localFolders: () => string[] = () => []): void {
  protocol.handle('media', async (request) => {
    try {
      const url = new URL(request.url)
      // Fonts added for imported presentations: media://font/<file>.woff2
      if (url.host === 'font') {
        const file = url.pathname.replace(/^\//, '')
        if (!isFontFileName(file)) return new Response('Bad request', { status: 400 })
        const bytes = await fs.readFile(join(dirs.root, 'fonts', file))
        return new Response(bytes, { status: 200, headers: { 'Content-Type': 'font/woff2', 'Cache-Control': 'max-age=31536000', 'Access-Control-Allow-Origin': '*' } })
      }
      let path: string
      let mime: string
      // A file in a folder on this computer that the operator added to the media library: media://local/?p=<path>
      if (url.host === 'local') {
        const f = localFileFor(localFolders(), url.searchParams.get('p') ?? '')
        if (!f) return notFound()
        return serveFile(request, f.path, MEDIA_EXTENSIONS[f.name.toLowerCase().split('.').pop() ?? '']?.mime ?? 'application/octet-stream')
      }
      const id = Number(url.pathname.replace(/^\//, ''))
      if (!Number.isInteger(id) || id < 1) return new Response('Bad request', { status: 400 })
      if (url.host === 'asset') {
        const a = getAsset(db, id)
        if (!a) return notFound()
        path = assetPath(dirs, a.fileName)
        mime = a.mime || 'application/octet-stream'
      } else if (url.host === 'thumb') {
        const rel = thumbnailPath(db, id)
        if (!rel) return notFound()
        path = join(dirs.thumbs, basename(rel))
        mime = 'image/jpeg'
      } else return notFound()
      return serveFile(request, path, mime)
    } catch {
      return notFound()
    }
  })
}

async function serveFile(request: Request, path: string, mime: string): Promise<Response> {
  const st = await fs.stat(path)
  const range = parseRange(request.headers.get('range'), st.size)
  // The CORS header lets the operator window read pixels back to make thumbnails (the page is a different origin).
  const base = { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }
  if (range === 'invalid') return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${st.size}` } })
  if (range) {
    const body = Readable.toWeb(createReadStream(path, { start: range.start, end: range.end })) as unknown as ReadableStream
    return new Response(body, {
      status: 206,
      headers: { ...base, 'Content-Range': `bytes ${range.start}-${range.end}/${st.size}`, 'Content-Length': String(range.end - range.start + 1) }
    })
  }
  return new Response(Readable.toWeb(createReadStream(path)) as unknown as ReadableStream, { status: 200, headers: { ...base, 'Content-Length': String(st.size) } })
}
