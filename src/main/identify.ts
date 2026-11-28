import { BrowserWindow, screen } from 'electron'

/** Shows a large number on every display for three seconds so the operator can tell which screen is which. */
export function identifyDisplays(): void {
  const primary = screen.getPrimaryDisplay().id
  screen.getAllDisplays().forEach((d, i) => {
    const w = 460
    const h = 280
    const win = new BrowserWindow({
      x: Math.round(d.bounds.x + (d.bounds.width - w) / 2), y: Math.round(d.bounds.y + (d.bounds.height - h) / 2),
      width: w, height: h, frame: false, show: false, focusable: false, skipTaskbar: true, resizable: false,
      backgroundColor: '#11141b', webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    win.setIgnoreMouseEvents(true)
    win.setAlwaysOnTop(true, 'screen-saver')
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    const html = `<body style="margin:0;display:grid;place-items:center;height:100vh;background:#11141b;color:#fff;font-family:Segoe UI,sans-serif;text-align:center"><div><div style="font-size:120px;font-weight:700">${i + 1}</div><div style="font-size:22px">${d.size.width}×${d.size.height}${d.id === primary ? ' · main display' : ''}</div></div></body>`
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    win.once('ready-to-show', () => win.showInactive())
    setTimeout(() => { if (!win.isDestroyed()) win.destroy() }, 3000)
  })
}
