import { app } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { autoUpdater } from 'electron-updater'
import { CHECK_EVERY_MS, FIRST_CHECK_MS, friendlyUpdateError, initialUpdateState, plainNotes, type UpdateSettings, type UpdateState } from '@shared/updates'
import { log } from './log'

/**
 * Automatic updates from GitHub Releases (electron-updater). A newer release is downloaded in the background and installed when
 * CueDeck closes, so the app never restarts by itself during a service. Only the installed app can update (not while developing).
 * Releases come from the repository in Settings, or else the one the installer was built from (its app-update.yml).
 */
export class Updater {
  private state: UpdateState
  private timer: ReturnType<typeof setInterval> | null = null
  private first: ReturnType<typeof setTimeout> | null = null
  private busy = false

  constructor(private readonly settings: () => UpdateSettings, private readonly push: (s: UpdateState) => void) {
    this.state = initialUpdateState(app.getVersion())
    autoUpdater.logger = { info: (m: unknown) => log('info', `update: ${String(m)}`), warn: (m: unknown) => log('warn', `update: ${String(m)}`), error: (m: unknown) => log('error', `update: ${String(m)}`), debug: () => undefined }
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('checking-for-update', () => this.set({ status: 'checking', error: null }))
    autoUpdater.on('update-not-available', () => this.set({ status: 'none', checkedAt: Date.now(), version: null, notes: null }))
    autoUpdater.on('update-available', (i) => this.set({ status: autoUpdater.autoDownload ? 'downloading' : 'available', version: i.version, notes: plainNotes(i.releaseNotes), checkedAt: Date.now(), percent: 0 }))
    autoUpdater.on('download-progress', (p) => this.set({ status: 'downloading', percent: p.percent }))
    autoUpdater.on('update-downloaded', (i) => { this.set({ status: 'ready', version: i.version, percent: 100 }); log('info', `Update ${i.version} downloaded; it installs on quit`) })
    autoUpdater.on('error', (e) => this.set({ status: 'error', error: friendlyUpdateError(e), checkedAt: Date.now() }))
  }

  get(): UpdateState { return this.state }

  private set(p: Partial<UpdateState>): void { this.state = { ...this.state, ...p }; this.push(this.state) }

  /** Where releases come from now, or why updates cannot run. */
  private configure(): boolean {
    if (!app.isPackaged) { this.set({ status: 'unsupported', source: null }); return false }
    const s = this.settings()
    autoUpdater.allowPrerelease = s.prerelease
    autoUpdater.autoDownload = s.auto
    if (s.repo) {
      const [owner, repo] = s.repo.split('/')
      autoUpdater.setFeedURL({ provider: 'github', owner, repo, releaseType: s.prerelease ? 'prerelease' : 'release' })
      this.state.source = s.repo
      return true
    }
    // The repository written into the installer when it was built (electron-builder.yml > publish).
    if (existsSync(join(process.resourcesPath, 'app-update.yml'))) { this.state.source = 'the repository this installer was built from'; return true }
    this.set({ status: 'unconfigured', source: null })
    return false
  }

  /** Starts the automatic checks (when they are on), and follows a change of the settings. */
  apply(): void {
    if (this.first) clearTimeout(this.first)
    if (this.timer) clearInterval(this.timer)
    this.first = this.timer = null
    if (!this.configure()) return
    if (this.state.status === 'unsupported' || this.state.status === 'unconfigured') this.set({ status: 'idle' })
    if (!this.settings().auto) return
    this.first = setTimeout(() => void this.check(), FIRST_CHECK_MS)
    this.timer = setInterval(() => void this.check(), CHECK_EVERY_MS)
  }

  async check(): Promise<UpdateState> {
    if (this.busy || this.state.status === 'downloading' || this.state.status === 'ready') return this.state
    if (!this.configure()) return this.state
    this.busy = true
    try { await autoUpdater.checkForUpdates() } catch (e) { this.set({ status: 'error', error: friendlyUpdateError(e), checkedAt: Date.now() }) } finally { this.busy = false }
    return this.state
  }

  /** Downloads the newer version found by a check (when automatic download is off). */
  async download(): Promise<UpdateState> {
    if (this.state.status !== 'available') return this.state
    this.set({ status: 'downloading', percent: 0 })
    try { await autoUpdater.downloadUpdate() } catch (e) { this.set({ status: 'error', error: friendlyUpdateError(e) }) }
    return this.state
  }

  /** Closes CueDeck, installs the downloaded version and opens it again. */
  install(): void {
    if (this.state.status !== 'ready') throw new Error('No update has been downloaded yet.')
    log('info', `Installing update ${this.state.version}`)
    setImmediate(() => autoUpdater.quitAndInstall(false, true))
  }

  dispose(): void { if (this.first) clearTimeout(this.first); if (this.timer) clearInterval(this.timer) }
}
