import type { BrowserWindow, WebContents, WebFrameMain } from 'electron'
import { KEY_INFO, mediaScript, muteScript, type WebControlCommand, type WebControlResult, type WebSnapshot } from '@shared/webControl'

/** Where the live web page sits in a window, in window pixels. */
interface Rect { x: number; y: number; width: number; height: number }
const FIND = `(() => { const f = document.querySelector('iframe[data-shepherd-web]'); if (!f) return null; const r = f.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height } })()`

async function frameRect(wc: WebContents): Promise<Rect | null> {
  try {
    const r = (await wc.executeJavaScript(FIND, true)) as Rect | null
    return r && r.width > 2 && r.height > 2 ? r : null
  } catch { return null }
}

/** The web page frames in a window (and the frames inside them, such as a YouTube player inside a page). */
const pageFrames = (wc: WebContents): WebFrameMain[] => wc.mainFrame.framesInSubtree.filter((f) => f !== wc.mainFrame && !f.isDestroyed?.())

/**
 * Real (trusted) clicks, scrolling and keys go through Chromium's own input protocol, which works while the audience window is not
 * the focused window: the operator keeps the keyboard, and the page reacts as if someone used a mouse and keyboard on that screen.
 */
async function cdp(wc: WebContents, method: string, params: Record<string, unknown>): Promise<void> {
  if (!wc.debugger.isAttached()) wc.debugger.attach('1.3')
  await wc.debugger.sendCommand(method, params)
}

async function inputOn(win: BrowserWindow, c: WebControlCommand): Promise<boolean> {
  const wc = win.webContents
  if (c.type === 'click' || c.type === 'wheel') {
    const r = await frameRect(wc)
    if (!r) return false
    const x = Math.round(r.x + c.x * r.width), y = Math.round(r.y + c.y * r.height)
    if (c.type === 'wheel') await cdp(wc, 'Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: c.dy })
    else {
      await cdp(wc, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
      await cdp(wc, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await cdp(wc, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
    }
    // Then the (invisible) pointer leaves the page, so players such as Canva, Google Slides and YouTube hide their hover bars and
    // tooltips at once instead of showing them to the congregation.
    if (!c.keepHover) await cdp(wc, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: -1, y: -1 })
    return true
  }
  if (c.type === 'key') {
    if (!(await frameRect(wc))) return false
    const k = KEY_INFO[c.key]
    const base = { key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk }
    await cdp(wc, 'Input.dispatchKeyEvent', { type: k.text ? 'keyDown' : 'rawKeyDown', ...base, ...(k.text ? { text: k.text, unmodifiedText: k.text } : {}) })
    await cdp(wc, 'Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    return true
  }
  const frames = pageFrames(wc)
  if (!frames.length) return false
  for (const f of frames) {
    try {
      if (c.type === 'reload') { if (f.parent === wc.mainFrame) f.reload() }
      else if (c.type === 'back' || c.type === 'forward') { if (f.parent === wc.mainFrame) await f.executeJavaScript(`history.${c.type}()`) }
      else if (c.type === 'mute') await f.executeJavaScript(muteScript(c.muted))
      else if (c.type === 'media') await f.executeJavaScript(mediaScript(c.action))
    } catch { /* a frame that is gone or still loading */ }
  }
  return true
}

/** Sends one control to the live web page on every audience screen that shows it. */
export async function controlWeb(wins: BrowserWindow[], c: WebControlCommand): Promise<WebControlResult> {
  if (!wins.length) return { ok: false, message: 'Open the audience screen first: the controls act on the page the audience sees.' }
  let any = false
  for (const w of wins) { try { if (await inputOn(w, c)) any = true } catch { /* that window could not take it */ } }
  return any ? { ok: true } : { ok: false, message: 'No web page is live right now. Put a web content slide live first.' }
}

/** A picture of the live web page as the audience sees it, for the operator's control panel. */
export async function snapshotWeb(wins: BrowserWindow[], maxWidth = 960): Promise<WebSnapshot | null> {
  for (const w of wins) {
    const r = await frameRect(w.webContents)
    if (!r) continue
    try {
      const img = await w.webContents.capturePage({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) })
      if (img.isEmpty()) continue
      const s = img.getSize()
      const small = s.width > maxWidth ? img.resize({ width: maxWidth }) : img
      return { image: `data:image/jpeg;base64,${small.toJPEG(72).toString('base64')}`, width: s.width, height: s.height }
    } catch { /* try the next screen */ }
  }
  return null
}

/** Never a mouse pointer on the audience screens, even over a web page that asks for one (or if the mouse wanders onto that screen). */
export const HIDE_CURSOR = `(() => { if (document.getElementById('shepherd-no-cursor')) return; const s = document.createElement('style'); s.id = 'shepherd-no-cursor'; s.textContent = '*, *::before, *::after { cursor: none !important; }'; (document.head || document.documentElement).appendChild(s) })()`
export function hideCursorInFrames(win: BrowserWindow): void {
  win.webContents.on('did-frame-finish-load', () => {
    for (const f of pageFrames(win.webContents)) f.executeJavaScript(HIDE_CURSOR).catch(() => undefined)
  })
}

let operatorMuted = true

/**
 * Web pages in the operator's own previews are silent unless the operator turns the sound on for the slide preview (to check a
 * video before it goes live). Pages that load later follow the same choice.
 */
export function muteOperatorFrames(win: BrowserWindow): void {
  win.webContents.on('did-frame-finish-load', (_e, isMain) => {
    if (isMain) return
    for (const f of pageFrames(win.webContents)) f.executeJavaScript(muteScript(operatorMuted)).catch(() => undefined)
  })
}

export async function setOperatorWebSound(win: BrowserWindow | null, on: boolean): Promise<void> {
  operatorMuted = !on
  if (!win || win.isDestroyed()) return
  for (const f of pageFrames(win.webContents)) await f.executeJavaScript(muteScript(operatorMuted)).catch(() => undefined)
}
