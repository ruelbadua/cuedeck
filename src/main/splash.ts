import { BrowserWindow, screen } from 'electron'
import splashHtml from './splash.html?raw'
import { log } from './log'

/**
 * The CueDeck splash screen (brand kit: brand/splash/splash.html): a frameless window, maximized on the main display, playing the
 * logo animation while the operator window gets ready behind it. The operator window appears once it is ready and the animation has
 * had time to settle (about 3 seconds); then the splash fades away. It never waits longer than 15 seconds, so a slow start can
 * never hide the app. No script runs in it: the animation is CSS only.
 */
export const SPLASH_MIN_MS = 3200
export const SPLASH_MAX_MS = 15000

export class Splash {
  private win: BrowserWindow | null = null
  private openedAt = 0
  private reveal: (() => void) | null = null
  private timer: ReturnType<typeof setTimeout> | null = null

  open(): void {
    const area = screen.getPrimaryDisplay().workArea
    const win = new BrowserWindow({
      x: area.x, y: area.y, width: area.width, height: area.height,
      frame: false, show: false, resizable: false, movable: false, minimizable: false, maximizable: true, fullscreenable: false,
      backgroundColor: '#0f141c', title: 'CueDeck', skipTaskbar: false, hasShadow: false,
      webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false }
    })
    win.setMenuBarVisibility(false)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.once('ready-to-show', () => { win.maximize(); win.show(); this.openedAt = Date.now() })
    win.on('closed', () => { this.win = null })
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(splashHtml)}`).catch((e: Error) => log('warn', `Splash screen: ${e.message}`))
    this.win = win
    this.openedAt = Date.now()
    // Whatever happens, the app shows after 15 seconds.
    this.timer = setTimeout(() => this.done(), SPLASH_MAX_MS)
  }

  /** The operator window is ready: show it when the animation has settled, then fade the splash out. */
  handOver(show: () => void): void {
    this.reveal = show
    if (!this.win) { this.done(); return }
    const wait = Math.max(0, SPLASH_MIN_MS - (Date.now() - this.openedAt))
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => this.done(), wait)
  }

  private done(): void {
    if (this.timer) { clearTimeout(this.timer); this.timer = null }
    const reveal = this.reveal
    this.reveal = null
    const win = this.win
    // The splash stays in front while the app appears behind it, then fades away: a soft cross-fade into CueDeck.
    if (win && !win.isDestroyed()) win.setAlwaysOnTop(true)
    reveal?.()
    if (!win || win.isDestroyed()) return
    // A short fade (Windows and macOS; elsewhere it simply closes).
    let o = 1
    const step = setInterval(() => {
      o -= 0.12
      if (win.isDestroyed()) { clearInterval(step); return }
      if (o <= 0) { clearInterval(step); win.destroy(); return }
      win.setOpacity(o)
    }, 16)
  }

}
