import { ENCODER_NAME, buildEncodeTestArgs, judgeSpeed, parseEncoders, parseFfmpegVersion, parseFinalSpeed, type CheckItem } from '@shared/selfCheck'
import { MIN_FREE_BYTES } from '@shared/record'
import { isValidIngestUrl, parseDshowAudioDevices, listAudioDevicesArgs, type Platform, type StreamSettings } from '@shared/stream'
import type { RecordSettings } from '@shared/record'
import type { NetworkSettings } from '@shared/remote'

export interface RunResult { code: number | null; stdout: string; stderr: string; failedToStart: boolean }

export interface SelfCheckDeps {
  platform: Platform
  stream: StreamSettings
  recording: RecordSettings
  network: NetworkSettings
  hasKey: boolean
  keyCanBeStored: boolean
  findFfmpeg(configured: string): string | null
  run(command: string, args: string[], timeoutMs: number): Promise<RunResult>
  recordFolder(): string
  ensureFolder(folder: string): void // throws if it cannot be used
  freeBytes(folder: string): number | null
  portIsFree(port: number): Promise<boolean>
  serverRunningOn(): number | null // the port the built-in server is already using, if any
  lanAddresses(): string[]
  resolveHost(host: string): Promise<boolean>
}

const item = (id: string, label: string, status: CheckItem['status'], detail: string): CheckItem => ({ id, label, status, detail })
const gb = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(bytes >= 10 * 1024 ** 3 ? 0 : 1)} GB`

/** Runs every check. A check that goes wrong is reported as a failure of that check, never as a crash of the whole run. */
export async function runSelfCheck(d: SelfCheckDeps): Promise<CheckItem[]> {
  const items: CheckItem[] = []
  const add = (i: CheckItem): void => { items.push(i) }
  const guarded = async (id: string, label: string, fn: () => Promise<void>): Promise<void> => {
    try { await fn() } catch (e) { add(item(id, label, 'fail', `The check itself failed: ${e instanceof Error ? e.message : String(e)}`)) }
  }

  // ---- ffmpeg
  const ffmpeg = d.findFfmpeg(d.stream.ffmpegPath)
  let encoders = new Set<string>()
  if (!ffmpeg) {
    add(item('ffmpeg', 'ffmpeg (the encoder program)', 'fail', d.stream.ffmpegPath ? 'Not found at the location you entered.' : 'Not found. Streaming and recording need it: put ffmpeg.exe next to CueDeck, or enter its location in the streaming settings.'))
  } else {
    await guarded('ffmpeg', 'ffmpeg (the encoder program)', async () => {
      const v = await d.run(ffmpeg, ['-version'], 10_000)
      if (v.failedToStart) { add(item('ffmpeg', 'ffmpeg (the encoder program)', 'fail', 'Found, but it could not be started.')); return }
      add(item('ffmpeg', 'ffmpeg (the encoder program)', 'ok', `Version ${parseFfmpegVersion(v.stdout + v.stderr) ?? 'unknown'} at ${ffmpeg}`))
      encoders = parseEncoders((await d.run(ffmpeg, ['-hide_banner', '-encoders'], 10_000)).stdout)
    })
  }

  // ---- encoding speed, for stream and (if different) recording
  if (ffmpeg && items.find((i) => i.id === 'ffmpeg')?.status === 'ok') {
    const tests: { what: string; cfg: Pick<StreamSettings, 'width' | 'height' | 'fps' | 'videoKbps' | 'encoder'> }[] = [{ what: `streaming ${d.stream.height}p${d.stream.fps}, ${ENCODER_NAME[d.stream.encoder]}`, cfg: d.stream }]
    const r = d.recording
    if (r.width !== d.stream.width || r.height !== d.stream.height || r.fps !== d.stream.fps || r.encoder !== d.stream.encoder) {
      tests.push({ what: `recording ${r.height}p${r.fps}, ${ENCODER_NAME[r.encoder]}`, cfg: { width: r.width, height: r.height, fps: r.fps, videoKbps: 6000, encoder: r.encoder } })
    }
    for (const t of tests) {
      await guarded('speed', `Encoding speed (${t.what})`, async () => {
        if (encoders.size > 0 && !encoders.has(t.cfg.encoder)) {
          add(item('speed', `Encoding speed (${t.what})`, 'fail', `This copy of ffmpeg does not include the ${ENCODER_NAME[t.cfg.encoder]} encoder. Choose “Software (x264)”, or use a fuller ffmpeg build.`))
          return
        }
        const res = await d.run(ffmpeg, buildEncodeTestArgs(t.cfg), 45_000)
        if (res.code !== 0 && parseFinalSpeed(res.stderr) === null) {
          add(item('speed', `Encoding speed (${t.what})`, 'fail', t.cfg.encoder === 'libx264' ? 'The encoding test failed.' : `The ${ENCODER_NAME[t.cfg.encoder]} encoder could not start on this computer. Choose “Software (x264)”.`))
          return
        }
        add(judgeSpeed(parseFinalSpeed(res.stderr), t.what))
      })
    }
  }

  // ---- audio input
  await guarded('audio', 'Sound for the stream', async () => {
    const dev = d.stream.audioDevice
    if (dev === '') { add(item('audio', 'Sound for the stream', 'warn', 'No audio input is chosen, so streams and recordings will be silent. Choose your mixer’s input in the streaming settings.')); return }
    if (d.platform === 'win32' && ffmpeg) {
      const r = await d.run(ffmpeg, listAudioDevicesArgs(), 10_000)
      const list = parseDshowAudioDevices(r.stderr)
      add(list.includes(dev)
        ? item('audio', 'Sound for the stream', 'ok', `“${dev}” is present.`)
        : item('audio', 'Sound for the stream', 'fail', `“${dev}” was not found. It may be unplugged or renamed. Available: ${list.length > 0 ? list.join(', ') : 'none found'}.`))
      return
    }
    add(item('audio', 'Sound for the stream', 'info', `“${dev}” is selected. CueDeck can only confirm it works on this system by starting a stream or recording.`))
  })

  // ---- destination
  await guarded('destination', 'Streaming destination', async () => {
    if (!d.stream.url) { add(item('destination', 'Streaming destination', 'info', 'No streaming address entered yet.')); return }
    if (!isValidIngestUrl(d.stream.url)) { add(item('destination', 'Streaming destination', 'fail', 'The streaming address is not valid. It must start with rtmp://, rtmps:// or srt://.')); return }
    const host = /^(?:rtmps?|srt):\/\/([^/:?#]+)/i.exec(d.stream.url)?.[1] ?? ''
    const found = await d.resolveHost(host)
    add(found
      ? item('destination', 'Streaming destination', d.hasKey ? 'ok' : 'warn', d.hasKey ? `${host} can be reached by name, and a stream key is saved.` : `${host} can be reached by name, but no stream key is saved yet.`)
      : item('destination', 'Streaming destination', 'fail', `${host} could not be found. Check the address and this computer’s internet connection.`))
  })
  add(d.keyCanBeStored
    ? item('keystore', 'Stream key storage', 'ok', 'This computer can keep the stream key encrypted between sessions.')
    : item('keystore', 'Stream key storage', 'warn', 'This computer cannot protect a saved key, so it is kept only until CueDeck is closed.'))

  // ---- recording folder
  await guarded('folder', 'Recordings folder', async () => {
    const folder = d.recordFolder()
    try { d.ensureFolder(folder) } catch (e) { add(item('folder', 'Recordings folder', 'fail', `${folder} cannot be used (${e instanceof Error ? e.message : String(e)}).`)); return }
    const free = d.freeBytes(folder)
    if (free === null) add(item('folder', 'Recordings folder', 'ok', `${folder} can be written to.`))
    else if (free < MIN_FREE_BYTES) add(item('folder', 'Recordings folder', 'fail', `${folder} has only ${gb(free)} free.`))
    else add(item('folder', 'Recordings folder', free < 10 * 1024 ** 3 ? 'warn' : 'ok', `${folder} can be written to, with ${gb(free)} free${free < 10 * 1024 ** 3 ? ' (a long service could need more)' : ''}.`))
  })

  // ---- network
  await guarded('network', 'Phone remote and web pages', async () => {
    const wanted = d.network.remoteEnabled || d.network.outputEnabled
    const running = d.serverRunningOn()
    if (!wanted) { add(item('network', 'Phone remote and web pages', 'info', 'Turned off.')); return }
    if (running === null && !(await d.portIsFree(d.network.port))) { add(item('network', 'Phone remote and web pages', 'fail', `Port ${d.network.port} is used by another program. Choose a different port.`)); return }
    const lan = d.lanAddresses()
    add(lan.length === 0
      ? item('network', 'Phone remote and web pages', 'warn', 'This computer is not on a network, so no phone or tablet can reach it.')
      : item('network', 'Phone remote and web pages', 'ok', `Port ${d.network.port} is available. Devices can reach this computer at ${lan.join(' or ')}. If a phone cannot connect, allow CueDeck through the Windows firewall for private networks.`))
  })

  return items
}
