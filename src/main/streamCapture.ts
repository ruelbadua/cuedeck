import { BrowserWindow } from 'electron'
import type { CaptureHandle } from './streamController'

/**
 * Draws the output page in a hidden window and hands every painted frame (raw BGRA) to the encoder.
 * The page is the same one OBS and vMix use, so the stream always matches what those would show.
 */
export function startOffscreenCapture(url: string, width: number, height: number, fps: number, onFrame: (frame: Uint8Array) => void): CaptureHandle {
  const win = new BrowserWindow({
    show: false, width, height, useContentSize: true, frame: false, transparent: false, backgroundColor: '#000000',
    webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, webSecurity: true }
  })
  const wc = win.webContents
  wc.setFrameRate(fps)
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-navigate', (e) => e.preventDefault())
  wc.on('paint', (_e, _dirty, image) => {
    // A high-density display can paint more pixels than asked for; the encoder needs exactly width x height.
    const s = image.getSize()
    const img = s.width === width && s.height === height ? image : image.resize({ width, height })
    onFrame(img.toBitmap())
  })
  void win.loadURL(url)
  return { stop: () => { if (!win.isDestroyed()) win.destroy() } }
}
