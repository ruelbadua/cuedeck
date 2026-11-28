import { BrowserWindow, app, clipboard, dialog, ipcMain, screen, shell } from 'electron'
import { promises as fs } from 'fs'
import { dirname } from 'path'
import type { SqlDb } from './migrate'
import type { LiveEngine } from './liveEngine'
import type { SettingsStore } from './settings'
import type { WindowManager } from './windows'
import { getPlaylist } from './playlistRepo'
import { getSong } from './songRepo'
import { getSermon, saveSermon } from './sermonRepo'
import { parseSermonInput, sermonHtml } from '@shared/sermonNotes'
import { chordChartHtml, parseChordChartOptions, serviceChartSongs, serviceHeading } from '@shared/chordChart'
import { recordSongUse, removeSongUse, usageReport } from './usageRepo'
import { log, logFile } from './log'
import { isDay, localDay, usageCsv } from '@shared/ccli'
import { parseRunSheetOptions, runSheetHtml } from '@shared/runSheet'
import { safeFileName } from '@shared/nativeFormat'
import { formatDiagnostics, recentLogProblems, recoveryOffer, type DiagnosticsInfo, type RecoveryOffer } from '@shared/session'

/** Remembers whether the app closed normally, so a crash or power cut can be told apart from a normal quit. */
export function trackSession(settings: SettingsStore): RecoveryOffer | null {
  const offer = recoveryOffer(settings.getInternal('session.lastLive'), settings.getInternal('session.cleanExit'), Date.now())
  settings.setInternal('session.cleanExit', false)
  app.on('will-quit', () => { try { settings.setInternal('session.cleanExit', true) } catch { /* closing anyway */ } })
  if (offer) log('warn', `CueDeck did not close normally last time; offering to restore "${offer.title}"`)
  return offer
}

/** Renders HTML to a PDF in a hidden, sandboxed window that cannot run scripts or navigate. */
async function htmlToPdf(html: string): Promise<Buffer> {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    return await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'default' } })
  } finally {
    if (!win.isDestroyed()) win.destroy()
  }
}

export function registerServiceTools(db: SqlDb, settings: SettingsStore, windows: WindowManager, engine: LiveEngine, recovery: RecoveryOffer | null): void {
  const operatorOnly = (e: Electron.IpcMainInvokeEvent): void => { if (!windows.isOperator(e.sender)) throw new Error('Not permitted') }
  const win = (): BrowserWindow => {
    const w = windows.getOperator()
    if (!w) throw new Error('The main window is not available.')
    return w
  }
  const songId = (v: unknown): number => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new Error('Invalid song id')
    return v
  }
  const range = (from: unknown, to: unknown): [string, string] => {
    if (!isDay(from) || !isDay(to)) throw new Error('Choose a start and an end date.')
    return [from, to]
  }

  // ---- CCLI song usage ----
  ipcMain.handle('usage:record', (e, id: unknown) => {
    operatorOnly(e)
    // Rehearsal never counts: the congregation did not see the song.
    if (engine.get().rehearsal || !settings.get('ccli').recordUsage) return false
    return recordSongUse(db, songId(id), localDay(new Date()))
  })
  ipcMain.handle('usage:report', (e, from: unknown, to: unknown) => { operatorOnly(e); return usageReport(db, ...range(from, to)) })
  ipcMain.handle('usage:remove', (e, id: unknown, day: unknown) => {
    operatorOnly(e)
    if (!isDay(day)) throw new Error('Invalid date')
    removeSongUse(db, songId(id), day)
  })
  ipcMain.handle('usage:exportCsv', async (e, from: unknown, to: unknown) => {
    operatorOnly(e)
    const report = usageReport(db, ...range(from, to))
    if (report.rows.length === 0) throw new Error('No songs were used in this period.')
    const r = await dialog.showSaveDialog(win(), {
      title: 'Export CCLI usage report', defaultPath: `CCLI usage ${report.from} to ${report.to}.csv`,
      filters: [{ name: 'CSV (spreadsheet)', extensions: ['csv'] }]
    })
    if (r.canceled || !r.filePath) return null
    // A byte-order mark makes Excel read the accents and the © sign correctly.
    await fs.writeFile(r.filePath, `﻿${usageCsv(report, settings.get('ccli').licenseNumber)}`, 'utf8')
    return { count: report.rows.length, location: r.filePath }
  })

  // ---- Printed service order (run sheet) ----
  ipcMain.handle('runSheet:export', async (e, id: unknown, raw: unknown) => {
    operatorOnly(e)
    if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) throw new Error('Invalid playlist')
    const opts = parseRunSheetOptions(raw)
    if (!opts) throw new Error('Invalid run sheet options')
    const p = getPlaylist(db, id)
    if (!p) throw new Error('That playlist no longer exists.')
    const r = await dialog.showSaveDialog(win(), {
      title: 'Save the run sheet as PDF', defaultPath: `${safeFileName(p.name)}${p.serviceDate ? ` ${p.serviceDate}` : ''} run sheet.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (r.canceled || !r.filePath) return null
    const pdf = await htmlToPdf(runSheetHtml(p, settings.get('churchName'), opts))
    await fs.writeFile(r.filePath, pdf)
    void shell.openPath(r.filePath).catch(() => undefined) // opens in the PDF viewer, ready to print
    return { count: p.items.length, location: r.filePath }
  })

  // ---- Chord charts and lyric sheets (one song, or every song of a service) ----
  ipcMain.handle('chordChart:export', async (e, kind: unknown, id: unknown, raw: unknown) => {
    operatorOnly(e)
    if ((kind !== 'song' && kind !== 'playlist') || typeof id !== 'number' || !Number.isInteger(id) || id < 1) throw new Error('Invalid chord chart')
    const o = parseChordChartOptions(raw)
    if (!o) throw new Error('Invalid chord chart options')
    const what = o.chords ? 'chord chart' : 'lyric sheet'
    let html: string, name: string, count: number
    if (kind === 'song') {
      const s = getSong(db, id)
      if (!s) throw new Error('That song no longer exists.')
      html = chordChartHtml([{ song: s, transpose: 0 }], o); name = s.title; count = 1
    } else {
      const p = getPlaylist(db, id)
      if (!p) throw new Error('That playlist no longer exists.')
      const songs = await serviceChartSongs(p.items, (sid) => getSong(db, sid))
      if (songs.length === 0) throw new Error('This service has no songs to print.')
      html = chordChartHtml(songs, o, serviceHeading(p, settings.get('churchName'))); name = `${p.name}${p.serviceDate ? ` ${p.serviceDate}` : ''}`; count = songs.length
    }
    const r = await dialog.showSaveDialog(win(), { title: `Save the ${what} as PDF`, defaultPath: `${safeFileName(name)} ${what}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (r.canceled || !r.filePath) return null
    await fs.writeFile(r.filePath, await htmlToPdf(html))
    void shell.openPath(r.filePath).catch(() => undefined)
    return { count, location: r.filePath }
  })

  // ---- Sermon notes (one document per service) ----
  const playlistId = (id: unknown): number => { if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) throw new Error('Invalid service'); return id }
  ipcMain.handle('sermon:get', (e, id: unknown) => { operatorOnly(e); return getSermon(db, playlistId(id)) })
  ipcMain.handle('sermon:save', (e, id: unknown, raw: unknown) => {
    operatorOnly(e)
    const n = parseSermonInput(raw)
    if (!n) throw new Error('The sermon notes are too long.')
    return saveSermon(db, playlistId(id), n.title, n.body)
  })
  ipcMain.handle('sermon:exportPdf', async (e, id: unknown) => {
    operatorOnly(e)
    const n = getSermon(db, playlistId(id))
    if (!n.body.trim()) throw new Error('These sermon notes are empty.')
    const p = getPlaylist(db, n.playlistId)
    const r = await dialog.showSaveDialog(win(), { title: 'Save the sermon notes as PDF', defaultPath: `${safeFileName(n.title || p?.name || 'Sermon notes')} notes.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (r.canceled || !r.filePath) return null
    await fs.writeFile(r.filePath, await htmlToPdf(sermonHtml(n, p ? [p.name, p.serviceDate ?? ''].filter(Boolean).join(' · ') : '')))
    void shell.openPath(r.filePath).catch(() => undefined)
    return { count: 1, location: r.filePath }
  })

  // ---- Diagnostics ----
  const diagnostics = async (): Promise<string> => {
    const count = (table: string, where = ''): number => {
      try { return Number((db.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`).get() as { n: number }).n) } catch { return 0 }
    }
    let logText = ''
    try { logText = await fs.readFile(logFile(), 'utf8') } catch { /* no log yet */ }
    const info: DiagnosticsInfo = {
      appVersion: app.getVersion(), electron: process.versions.electron ?? '', chrome: process.versions.chrome ?? '', node: process.versions.node,
      os: `${process.platform} ${process.getSystemVersion?.() ?? ''} ${process.arch}`.trim(), locale: app.getLocale(),
      dbVersion: count('schema_migrations'),
      displays: screen.getAllDisplays().map((d) => ({ label: d.label || `Display ${d.id}`, width: d.size.width, height: d.size.height, primary: d.id === screen.getPrimaryDisplay().id })),
      userData: app.getPath('userData'), logFile: logFile(),
      counts: {
        songs: count('songs', 'WHERE deleted_at IS NULL'), playlists: count('playlists', 'WHERE deleted_at IS NULL'),
        presentations: count('presentations', 'WHERE deleted_at IS NULL'), 'media files': count('media_assets', 'WHERE deleted_at IS NULL')
      },
      recentErrors: recentLogProblems(logText.slice(-200_000))
    }
    return formatDiagnostics(info)
  }
  ipcMain.handle('diagnostics:get', (e) => { operatorOnly(e); return diagnostics() })
  ipcMain.handle('diagnostics:copy', async (e) => { operatorOnly(e); clipboard.writeText(await diagnostics()) })
  ipcMain.handle('diagnostics:openLogs', async (e) => {
    operatorOnly(e)
    const err = await shell.openPath(dirname(logFile()))
    if (err) throw new Error(err)
  })

  // ---- Restore after a crash ----
  let pending = recovery
  ipcMain.handle('session:recovery', (e) => { operatorOnly(e); return pending })
  ipcMain.handle('session:dismissRecovery', (e) => { operatorOnly(e); pending = null })
}
