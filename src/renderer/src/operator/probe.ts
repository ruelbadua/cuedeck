import { describeMediaError } from '@shared/media'
import type { MediaAsset, MediaMeta } from '@shared/types'
import { mediaUrl } from '../components/OutputView'

const THUMB_WIDTH = 320

/** Resolves when `ok` fires; rejects on an error event or after `ms`. */
function waitFor(el: HTMLElement, ok: string, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (fn: () => void) => { clearTimeout(timer); el.removeEventListener(ok, onOk); el.removeEventListener('error', onErr); fn() }
    const onOk = () => finish(resolve)
    const onErr = () => finish(() => reject(new Error('error')))
    const timer = setTimeout(() => finish(() => reject(new Error('timeout'))), ms)
    el.addEventListener(ok, onOk)
    el.addEventListener('error', onErr)
  })
}

function snapshot(src: unknown, w: number, h: number): string | null {
  if (!w || !h) return null
  try {
    const c = document.createElement('canvas')
    const s = Math.min(1, THUMB_WIDTH / w)
    c.width = Math.max(1, Math.round(w * s))
    c.height = Math.max(1, Math.round(h * s))
    const ctx = c.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(src as CanvasImageSource, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.8)
  } catch { return null } // the preview image is optional; the file itself may still be fine
}

const failure = (probeError: string): MediaMeta => ({ width: null, height: null, durationMs: null, thumbnail: null, probeError })

/**
 * Opens the file the way the player will, to measure it, make a thumbnail, and find out early if it cannot be played.
 * Runs in the operator window (it needs the browser's decoders) and never touches the audience screen.
 */
export async function probeAsset(a: MediaAsset): Promise<MediaMeta> {
  const url = mediaUrl('asset', a.id)
  if (a.type === 'image') {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = url
    try {
      await waitFor(img, 'load', 20000)
      return { width: img.naturalWidth, height: img.naturalHeight, durationMs: null, thumbnail: snapshot(img, img.naturalWidth, img.naturalHeight), probeError: null }
    } catch (e) {
      return failure((e as Error).message === 'timeout' ? 'The image took too long to open.' : 'The image could not be read. It may be damaged.')
    }
  }
  const el = document.createElement(a.type === 'video' ? 'video' : 'audio') as HTMLVideoElement
  el.crossOrigin = 'anonymous'
  el.preload = 'auto'
  el.muted = true
  el.src = url
  try {
    await waitFor(el, 'loadedmetadata', 20000)
    const durationMs = Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : null
    if (a.type === 'audio') return { width: null, height: null, durationMs, thumbnail: null, probeError: null }
    let thumbnail: string | null = null
    try {
      el.currentTime = Math.min(1, (el.duration || 2) / 2)
      await waitFor(el, 'seeked', 20000)
      thumbnail = snapshot(el, el.videoWidth, el.videoHeight)
    } catch { /* no thumbnail, but the video opens */ }
    return { width: el.videoWidth || null, height: el.videoHeight || null, durationMs, thumbnail, probeError: null }
  } catch (e) {
    return failure((e as Error).message === 'timeout' ? 'The file took too long to open.' : describeMediaError(el.error?.code))
  } finally {
    el.removeAttribute('src')
    el.load() // release the file
  }
}
