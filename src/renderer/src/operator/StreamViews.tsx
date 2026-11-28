import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Circle, Copy, FolderOpen, Info, Radio, RefreshCw, Smartphone, Square, XCircle } from 'lucide-react'
import { encodeQr, qrSvgPath } from '@shared/qr'
import { overall, type CheckItem } from '@shared/selfCheck'
import { isRecording, megabytesPerMinute, QUALITY_LABEL, type RecordQuality, type RecordSettings } from '@shared/record'
import { isActive, isValidStreamKey, MAX_EXTRA_DESTINATIONS, STREAM_PRESETS, type StreamDestination, type StreamPresetId, type StreamSettings, type VideoEncoder } from '@shared/stream'
import { btn, field } from './controlUi'
import { describeSchedule, isStreamSchedules, MAX_SCHEDULES, nextStart, type StreamSchedule } from '@shared/streamSchedule'
import { DEFAULT_VIEWER_CHAT, isViewerChatSettings, type ViewerChatSettings } from '@shared/viewerChat'
import { useControl } from './controlStore'
import { useOperator } from './store'
import { confirmAsk } from './confirm'

/** A text box that saves when you leave it (so half-typed addresses are never rejected as you type). */
function DraftInput({ value, onCommit, label, placeholder, type = 'text', className = field }: { value: string; onCommit: (v: string) => void; label: string; placeholder?: string; type?: string; className?: string }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <input aria-label={label} type={type} value={draft} placeholder={placeholder} className={className} autoComplete="off" spellCheck={false}
      onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft !== value) onCommit(draft) }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
  )
}

const STATE_TEXT: Record<string, string> = { idle: 'Not streaming', starting: 'Starting…', live: 'Live', reconnecting: 'Reconnecting…', stopping: 'Stopping…', error: 'Stopped: problem' }
const RESOLUTIONS: [number, number][] = [[854, 480], [1280, 720], [1920, 1080]]
const ENCODERS: [VideoEncoder, string][] = [['libx264', 'Software (works everywhere, uses more CPU)'], ['h264_nvenc', 'NVIDIA graphics card (NVENC)'], ['h264_qsv', 'Intel graphics (Quick Sync)'], ['h264_amf', 'AMD graphics (AMF)']]

function useSecondTick(on: boolean): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { if (!on) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [on])
  return now
}
const clock = (ms: number): string => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` }


const CHECK_ICON = {
  ok: <CheckCircle2 size={16} className="text-ok" />, warn: <AlertTriangle size={16} className="text-warn" />,
  fail: <XCircle size={16} className="text-live" />, info: <Info size={16} className="text-muted" />
}

/** Tests what this computer can really do (encoder, speed, sound, folders, network) and gives a report to copy. */
function SystemCheck() {
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<{ items: CheckItem[]; report: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const setNotice = useOperator((s) => s.setNotice)
  const run = (): void => {
    setRunning(true)
    window.api.selfCheck.run().then(setResult).catch((e: Error) => setNotice(e.message)).finally(() => setRunning(false))
  }
  return (
    <section className="flex flex-col gap-3 rounded border border-line p-3" aria-label="System check">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <b className="text-ink">System check</b>
          <span className="text-xs text-muted">Tests this computer for streaming and recording: the encoder, how fast it can encode, sound, folders and the network. Takes about 15 seconds. Run it once before your first service, and again after changing settings.</span>
        </div>
        <button className={btn} disabled={running} onClick={run}><RefreshCw size={14} className={running ? 'animate-spin' : ''} /> {running ? 'Checking…' : result ? 'Run again' : 'Run the check'}</button>
      </div>
      {result && (
        <>
          <p className={`text-sm font-semibold ${overall(result.items) === 'fail' ? 'text-live' : overall(result.items) === 'warn' ? 'text-warn' : 'text-ok'}`} role="status">
            {overall(result.items) === 'ok' ? 'Everything checked out.' : overall(result.items) === 'warn' ? 'It should work, but see the notes below.' : 'Something needs fixing before you go live.'}
          </p>
          <ul className="flex flex-col gap-1.5">
            {result.items.map((i, n) => (
              <li key={`${i.id}-${n}`} className="flex items-start gap-2 text-sm">
                <span className="mt-0.5">{CHECK_ICON[i.status]}</span>
                <span className="min-w-0"><b className="text-ink">{i.label}</b><br /><span className="text-xs text-muted">{i.detail}</span></span>
              </li>
            ))}
          </ul>
          <button className={`${btn} self-start`} onClick={() => { void navigator.clipboard.writeText(result.report).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }) }}><Copy size={14} /> {copied ? 'Copied' : 'Copy report'}</button>
        </>
      )}
    </section>
  )
}

function RecordCard() {
  const rec = useOperator((s) => s.settings.recording)
  const save = useOperator((s) => s.saveSetting)
  const status = useControl((s) => s.record)
  const defaultFolder = useControl((s) => s.defaultRecordFolder)
  const { recordStart, recordStop, recordReveal, chooseRecordFolder } = useControl.getState()
  const active = isRecording(status)
  const now = useSecondTick(status.state === 'recording')
  const update = (p: Partial<RecordSettings>): void => { void save('recording', { ...rec, ...p }) }
  const mb = status.sizeKb / 1024
  const perMin = megabytesPerMinute(rec)
  return (
    <section className={`flex flex-col gap-3 rounded border p-3 ${status.state === 'recording' ? 'border-live' : status.state === 'error' ? 'border-warn' : 'border-line'}`} aria-label="Recording">
      <div className="flex flex-wrap items-center gap-3" role="status" aria-live="polite">
        <Circle size={16} className={status.state === 'recording' ? 'fill-live text-live' : 'text-muted'} />
        <div className="flex min-w-0 flex-1 flex-col">
          <b className="text-ink">{status.state === 'recording' ? 'Recording' : status.state === 'starting' ? 'Starting…' : status.state === 'stopping' ? 'Finishing the file…' : status.state === 'error' ? 'Recording stopped: problem' : 'Not recording'}</b>
          {status.state === 'recording' && status.startedAt && <span className="text-xs text-muted">{clock(now - status.startedAt)} · {mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${Math.round(mb)} MB`}</span>}
          {status.message && <span className="text-xs text-warn">{status.message}</span>}
          {!active && status.file && status.state !== 'error' && <span className="truncate text-xs text-muted" title={status.file}>Last recording: {status.file}</span>}
        </div>
        {status.file && !active && <button className={btn} onClick={() => void recordReveal()}><FolderOpen size={14} /> Show file</button>}
        {!active
          ? <button className={btn} onClick={() => void recordStart()}><Circle size={14} className="fill-live text-live" /> Start recording</button>
          : <button className={btn} disabled={status.state === 'stopping'} onClick={async () => { if (await confirmAsk('Stop recording? The file will be finished and saved.')) void recordStop() }}><Square size={14} /> Stop recording</button>}
      </div>
      <fieldset disabled={active} className="grid grid-cols-4 gap-3">
        <div className="col-span-4 flex flex-col gap-1 text-xs text-muted">
          <span>Save to</span>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-base px-2 py-1.5 text-ink" title={rec.folder || defaultFolder}>{rec.folder || defaultFolder || 'Videos / CueDeck Recordings'}</code>
            <button className={btn} onClick={() => { void chooseRecordFolder().then((f) => { if (f) update({ folder: f }) }) }}>Choose folder…</button>
            {rec.folder && <button className={btn} onClick={() => update({ folder: '' })}>Use default</button>}
          </div>
        </div>
        <label className="flex flex-col gap-1 text-xs text-muted">Size
          <select className={field} value={`${rec.width}x${rec.height}`} onChange={(e) => { const [w, h] = e.target.value.split('x').map(Number); update({ width: w, height: h }) }}>
            {RESOLUTIONS.map(([w, h]) => <option key={w} value={`${w}x${h}`}>{h}p</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Frames per second
          <select className={field} value={rec.fps} onChange={(e) => update({ fps: Number(e.target.value) })}>{[24, 25, 30, 60].map((f) => <option key={f} value={f}>{f}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Quality
          <select className={field} value={rec.quality} onChange={(e) => update({ quality: e.target.value as RecordQuality })}>{(Object.keys(QUALITY_LABEL) as RecordQuality[]).map((q) => <option key={q} value={q}>{QUALITY_LABEL[q]}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Encoder
          <select className={field} value={rec.encoder} onChange={(e) => update({ encoder: e.target.value as VideoEncoder })}>{ENCODERS.map(([v, l]) => <option key={v} value={v}>{l.split(' (')[0]}</option>)}</select>
        </label>
      </fieldset>
      <p className="text-xs text-muted">About {perMin} MB per minute (roughly {Math.round((perMin * 90) / 1024 * 10) / 10} GB for a 90-minute service). Files are saved as .mkv, which keeps everything recorded so far if the computer loses power; most editors and players open it, or you can convert it to MP4 with ffmpeg or VLC. The sound comes from the same audio input as the stream. Recording while streaming uses more of this computer’s processor.</p>
    </section>
  )
}

export function StreamTab() {
  const st = useOperator((s) => s.settings.stream)
  const save = useOperator((s) => s.saveSetting)
  const stream = useControl((s) => s.stream)
  const keyInfo = useControl((s) => s.keyInfo)
  const ffmpeg = useControl((s) => s.ffmpeg)
  const devices = useControl((s) => s.devices)
  const { streamStart, streamStop, setStreamKey, refreshFfmpeg, refreshDevices } = useControl.getState()
  const setNotice = useOperator((s) => s.setNotice)
  const [key, setKey] = useState('')
  const active = isActive(stream)
  const now = useSecondTick(stream.state === 'live')
  const update = (p: Partial<StreamSettings>): void => { void save('stream', { ...st, ...p }) }

  useEffect(() => { void refreshFfmpeg(); void refreshDevices() }, [st.ffmpegPath]) // eslint-disable-line react-hooks/exhaustive-deps
  const preset = STREAM_PRESETS.find((p) => p.id === st.preset)

  return (
    <div className="flex flex-col gap-4 text-sm">
      <SystemCheck />
      <RecordCard />
      <div className={`flex flex-wrap items-center gap-3 rounded border p-3 ${stream.state === 'live' ? 'border-live' : stream.state === 'error' ? 'border-warn' : 'border-line'}`} role="status" aria-live="polite">
        <Radio size={18} className={stream.state === 'live' ? 'text-live' : 'text-muted'} />
        <div className="flex min-w-0 flex-1 flex-col">
          <b className="text-ink">{STATE_TEXT[stream.state]}{stream.state === 'reconnecting' ? ` (attempt ${stream.attempt} of 5)` : ''}</b>
          {stream.state === 'live' && stream.startedAt && <span className="text-xs text-muted">{clock(now - stream.startedAt)} · {Math.round(stream.fps)} fps · {Math.round(stream.bitrateKbps)} kbps{stream.dropped > 0 ? ` · ${stream.dropped} dropped` : ''}{stream.speed > 0 && stream.speed < 0.95 ? ' · this computer is too slow for these settings' : ''}</span>}
          {stream.message && <span className="text-xs text-warn">{stream.message}</span>}
          {stream.warning && <span className="text-xs text-warn">{stream.warning}</span>}
          {(st.extras ?? []).some((d) => d.enabled && d.url) && <span className="text-xs text-muted">Sending to {1 + (st.extras ?? []).filter((d) => d.enabled && d.url).length} places: {[STREAM_PRESETS.find((p) => p.id === st.preset)?.label ?? 'Main', ...(st.extras ?? []).filter((d) => d.enabled && d.url).map((d) => d.label || 'Extra')].join(', ')}</span>}
        </div>
        {!active
          ? <button className={`${btn} border-live text-live`} onClick={() => void streamStart()}><Radio size={14} /> Start streaming</button>
          : <button className={btn} disabled={stream.state === 'stopping'} onClick={async () => { if (await confirmAsk('Stop the live stream? Viewers will see it end.')) void streamStop() }}><Square size={14} /> Stop streaming</button>}
      </div>

      <fieldset disabled={active} className="flex flex-col gap-3 rounded border border-line p-3">
        <legend className="px-1 text-xs text-muted">Where to stream {active ? '(stop streaming to change these)' : ''}</legend>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-xs text-muted">Service
            <select className={field} value={st.preset} onChange={(e) => { const p = STREAM_PRESETS.find((x) => x.id === e.target.value); if (p) update({ preset: p.id as StreamPresetId, url: p.url }) }}>
              {STREAM_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted">Streaming address (rtmp://, rtmps:// or srt://)
            <DraftInput label="Streaming address" value={st.url} placeholder="rtmp://…" onCommit={(v) => update({ url: v.trim() })} />
          </label>
        </div>
        {preset && <p className="text-xs text-muted">{preset.hint}</p>}
        <div className="flex flex-col gap-1 text-xs text-muted">
          <label htmlFor="stream-key">Stream key</label>
          <div className="flex items-center gap-2">
            <input id="stream-key" type="password" autoComplete="off" spellCheck={false} value={key} placeholder={keyInfo.hasKey ? '••••••••  (a key is saved)' : 'Paste your stream key'} className={`${field} min-w-0 flex-1`} onChange={(e) => setKey(e.target.value)} />
            <button className={btn} disabled={key === ''} onClick={() => { if (!isValidStreamKey(key)) { setNotice('A stream key cannot contain spaces or quotes.'); return } void setStreamKey(key); setKey('') }}>Save key</button>
            {keyInfo.hasKey && <button className={btn} onClick={() => void setStreamKey(null)}>Remove</button>}
          </div>
          <p>{keyInfo.hasKey ? (keyInfo.persistent ? 'The key is stored encrypted on this computer and is never shown again.' : 'This computer cannot protect the key, so it is kept only until you close CueDeck.') : 'Anyone with the key can stream to your channel, so keep it private.'}</p>
        </div>
      </fieldset>

      <ExtraDestinations st={st} update={update} active={active} />
      <StreamScheduleBox />
      <ViewerChatSettingsBox />

      <fieldset disabled={active} className="grid grid-cols-4 gap-3 rounded border border-line p-3">
        <legend className="px-1 text-xs text-muted">Quality</legend>
        <label className="flex flex-col gap-1 text-xs text-muted">Size
          <select className={field} value={`${st.width}x${st.height}`} onChange={(e) => { const [w, h] = e.target.value.split('x').map(Number); update({ width: w, height: h }) }}>
            {RESOLUTIONS.map(([w, h]) => <option key={w} value={`${w}x${h}`}>{h}p ({w}×{h})</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Frames per second
          <select className={field} value={st.fps} onChange={(e) => update({ fps: Number(e.target.value) })}>{[24, 25, 30, 60].map((f) => <option key={f} value={f}>{f}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Video (kbps)
          <input type="number" min={300} max={20000} step={100} className={field} defaultValue={st.videoKbps} key={st.videoKbps}
            onBlur={(e) => { const v = Math.round(Number(e.target.value)); if (v !== st.videoKbps && Number.isFinite(v)) update({ videoKbps: v }) }} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Audio (kbps)
          <select className={field} value={st.audioKbps} onChange={(e) => update({ audioKbps: Number(e.target.value) })}>{[64, 96, 128, 192, 256].map((b) => <option key={b} value={b}>{b}</option>)}</select>
        </label>
        <label className="col-span-4 flex flex-col gap-1 text-xs text-muted">Video encoder
          <select className={field} value={st.encoder} onChange={(e) => update({ encoder: e.target.value as VideoEncoder })}>{ENCODERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <p className="col-span-4 text-xs text-muted">720p at 30 fps and 3000 kbps works well on most computers and home upload speeds. Your upload speed should be at least twice the video setting.</p>
      </fieldset>

      <fieldset disabled={active} className="flex flex-col gap-3 rounded border border-line p-3">
        <legend className="px-1 text-xs text-muted">Sound for the stream</legend>
        <label className="flex flex-col gap-1 text-xs text-muted">Audio input (the mixer, or a virtual cable carrying the service sound)
          <div className="flex items-center gap-2">
            {devices.length > 0
              ? <select className={`${field} min-w-0 flex-1`} value={st.audioDevice} onChange={(e) => update({ audioDevice: e.target.value })}>
                <option value="">No audio (silent stream)</option>
                {st.audioDevice && !devices.includes(st.audioDevice) && <option value={st.audioDevice}>{st.audioDevice} (not found)</option>}
                {devices.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              : <DraftInput label="Audio input name" value={st.audioDevice} placeholder="Leave empty for a silent stream" className={`${field} min-w-0 flex-1`} onCommit={(v) => update({ audioDevice: v.trim() })} />}
            <button className={btn} onClick={() => void refreshDevices()} title="Look for audio inputs again"><RefreshCw size={14} /></button>
          </div>
        </label>
        {st.audioDevice === '' && <p className="text-xs text-warn">No audio input is chosen, so people watching will hear nothing. Choose your mixer’s input to send the room sound.</p>}
        <p className="text-xs text-muted">CueDeck sends the picture. The sound comes from this input, so the music from the audio bin is only heard online if it also reaches that input.</p>
      </fieldset>

      <fieldset disabled={active} className="flex flex-col gap-2 rounded border border-line p-3">
        <legend className="px-1 text-xs text-muted">Encoder program (ffmpeg)</legend>
        <p className={`text-xs ${ffmpeg?.found === false ? 'text-warn' : 'text-muted'}`}>
          {ffmpeg === null ? 'Looking for ffmpeg…' : ffmpeg.found ? `Found: ${ffmpeg.path}` : 'ffmpeg was not found. Streaming needs it: download a Windows build of ffmpeg, then put ffmpeg.exe next to CueDeck or enter its full path below.'}
        </p>
        <DraftInput label="ffmpeg location" value={st.ffmpegPath} placeholder="Leave empty to find it automatically" onCommit={(v) => update({ ffmpegPath: v.trim() })} />
      </fieldset>
      <p className="text-xs text-muted">Try a private or unlisted stream first, and run a test service before relying on it. Streaming uses a lot of this computer’s processor, so close other programs while live.</p>
    </div>
  )
}

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/** Streams that start (and stop) by themselves, every week or once. */
function StreamScheduleBox() {
  const list = useOperator((s) => s.settings.streamSchedule) ?? []
  const save = useOperator((s) => s.saveSetting)
  const tick = useSecondTick(true)
  const commit = (next: StreamSchedule[]) => { if (isStreamSchedules(next)) void save('streamSchedule', next) }
  const patch = (id: string, p: Partial<StreamSchedule>) => commit(list.map((s) => (s.id === id ? { ...s, ...p } : s)))
  const add = () => commit([...list, { id: `sch-${Date.now().toString(36)}`, name: list.length ? `Service ${list.length + 1}` : 'Sunday service', enabled: true, days: [0], date: '', start: '09:55', stopAfterMin: 90 }])
  const next = nextStart(list, tick)
  const inMin = next ? Math.round((next.at - tick) / 60000) : 0
  return (
    <fieldset className="flex flex-col gap-2 rounded border border-line p-3" aria-label="Stream schedule">
      <legend className="px-1 text-xs text-muted">Start streaming by itself</legend>
      <p className="text-xs text-muted">CueDeck must be open (it can be minimised). The stream starts at the time set, and stops after the length set; a stream you start yourself is never stopped by the schedule. {next ? <b className="text-ink">Next: “{next.schedule.name}” {new Date(next.at).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' })}{inMin < 120 ? ` (in ${inMin} min)` : ''}.</b> : 'Nothing is scheduled.'}</p>
      {list.map((s) => (
        <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-raised/40 p-2 text-xs text-muted">
          <input type="checkbox" aria-label={`Use ${s.name}`} checked={s.enabled} onChange={(e) => patch(s.id, { enabled: e.target.checked })} />
          <DraftInput label="Schedule name" value={s.name} className={`${field} w-36`} onCommit={(v) => patch(s.id, { name: v.trim().slice(0, 60) || 'Stream' })} />
          <span role="group" aria-label="Days" className="flex gap-0.5">
            {DAY_LETTERS.map((l, d) => (
              <button key={d} aria-pressed={s.days.includes(d)} title={DAY_FULL[d]} aria-label={DAY_FULL[d]}
                onClick={() => { const days = s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d].sort(); patch(s.id, days.length ? { days } : { days, date: s.date || todayIso() }) }}
                className={`h-6 w-6 rounded text-[11px] font-semibold ${s.days.includes(d) ? 'bg-preview text-onaccent' : 'border border-line bg-base'}`}>{l}</button>
            ))}
          </span>
          {s.days.length === 0 && <label className="flex items-center gap-1">on<input type="date" aria-label="Date" className={field} value={s.date} onChange={(e) => e.target.value && patch(s.id, { date: e.target.value })} /></label>}
          <label className="flex items-center gap-1">at<input type="time" aria-label="Start time" className={field} value={s.start} onChange={(e) => /^\d\d:\d\d$/.test(e.target.value) && patch(s.id, { start: e.target.value })} /></label>
          <label className="flex items-center gap-1">for
            <select aria-label="Length" className={field} value={s.stopAfterMin} onChange={(e) => patch(s.id, { stopAfterMin: Number(e.target.value) })}>
              <option value={0}>until stopped</option>{[30, 45, 60, 75, 90, 105, 120, 150, 180, 240].map((m) => <option key={m} value={m}>{m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`}</option>)}
            </select></label>
          <span className="ml-auto">{describeSchedule(s)}</span>
          <button className={btn} aria-label={`Remove ${s.name}`} onClick={() => commit(list.filter((x) => x.id !== s.id))}>Remove</button>
        </div>
      ))}
      {list.length < MAX_SCHEDULES && <button className={`${btn} self-start`} onClick={add}>+ Add a scheduled stream</button>}
    </fieldset>
  )
}

/** Reading the viewers' chat from YouTube and Twitch. */
function ViewerChatSettingsBox() {
  const vc = useOperator((s) => s.settings.viewerChat) ?? DEFAULT_VIEWER_CHAT
  const save = useOperator((s) => s.saveSetting)
  const setNotice = useOperator((s) => s.setNotice)
  const [key, setKey] = useState('')
  const [info, setInfo] = useState<{ hasKey: boolean; persistent: boolean }>({ hasKey: false, persistent: true })
  useEffect(() => { void window.api.viewerChat.keyInfo().then((x) => x && setInfo(x)).catch(() => undefined) }, [])
  const update = (p: Partial<ViewerChatSettings>) => { const next = { ...vc, ...p }; if (isViewerChatSettings(next)) void save('viewerChat', next); else setNotice('A Twitch channel name is 3 to 25 letters, numbers or underscores.') }
  const saveKey = async (k: string | null) => { try { setInfo(await window.api.viewerChat.setKey(k)); setKey('') } catch (e) { setNotice((e as Error).message) } }
  return (
    <fieldset className="flex flex-col gap-2 rounded border border-line p-3" aria-label="Viewer chat settings">
      <legend className="px-1 text-xs text-muted">Viewer chat</legend>
      <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={vc.on} onChange={(e) => update({ on: e.target.checked })} /> Show the online chat to the operator <span className="text-xs text-muted">(read only, nothing is posted)</span></label>
      <div className="grid grid-cols-2 gap-3 text-xs text-muted">
        <label className="flex flex-col gap-1">YouTube live stream address
          <DraftInput label="YouTube live stream address" value={vc.youtube} placeholder="https://youtube.com/live/…" onCommit={(v) => update({ youtube: v.trim() })} /></label>
        <label className="flex flex-col gap-1">Twitch channel
          <DraftInput label="Twitch channel" value={vc.twitch} placeholder="yourchurch" onCommit={(v) => update({ twitch: v.trim().replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '').replace(/\/.*$/, '') })} /></label>
      </div>
      <div className="flex flex-col gap-1 text-xs text-muted">
        <span>YouTube API key (Google Cloud → YouTube Data API v3 → Credentials). Twitch needs no key.</span>
        <div className="flex items-center gap-2">
          <input type="password" aria-label="YouTube API key" autoComplete="off" spellCheck={false} value={key} placeholder={info.hasKey ? '••••••••  (a key is saved)' : 'Paste the API key'} className={`${field} min-w-0 flex-1`} onChange={(e) => setKey(e.target.value)} />
          <button className={btn} disabled={!key.trim()} onClick={() => void saveKey(key.trim())}>Save key</button>
          {info.hasKey && <button className={btn} onClick={() => void saveKey(null)}>Remove</button>}
        </div>
        <span>A key allows about 4 hours of chat a day at YouTube’s pace; the chat bar shows when it runs out. The messages appear in the Viewer chat bar under the slides, each with To audience and To stage.</span>
      </div>
    </fieldset>
  )
}

/** Up to three more places for the same stream (YouTube and Facebook at once, an SRT receiver). Their keys are encrypted like the main key. */
function ExtraDestinations({ st, update, active }: { st: StreamSettings; update: (p: Partial<StreamSettings>) => void; active: boolean }) {
  const setNotice = useOperator((s) => s.setNotice)
  const extras = st.extras ?? []
  const [saved, setSaved] = useState<Record<string, boolean>>({})
  const [keys, setKeys] = useState<Record<string, string>>({})
  useEffect(() => { void window.api.stream.extraKeys().then((x) => setSaved(x ?? {})).catch(() => undefined) }, [])
  const patch = (id: string, p: Partial<StreamDestination>) => update({ extras: extras.map((d) => (d.id === id ? { ...d, ...p } : d)) })
  const add = () => {
    const id = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9'].find((x) => !extras.some((d) => d.id === x)) as string
    update({ extras: [...extras, { id, label: `Destination ${extras.length + 2}`, url: '', enabled: true }] })
  }
  const remove = async (d: StreamDestination) => {
    if (!(await confirmAsk(`Remove “${d.label || 'this destination'}” and its saved key?`))) return
    update({ extras: extras.filter((x) => x.id !== d.id) })
    setSaved(await window.api.stream.setExtraKey(d.id, null))
  }
  const saveKey = async (id: string, key: string | null) => {
    if (key !== null && !isValidStreamKey(key)) { setNotice('A stream key cannot contain spaces or quotes.'); return }
    try { setSaved(await window.api.stream.setExtraKey(id, key)); setKeys((k) => ({ ...k, [id]: '' })) } catch (e) { setNotice((e as Error).message) }
  }
  return (
    <fieldset disabled={active} className="flex flex-col gap-3 rounded border border-line p-3" aria-label="More destinations">
      <legend className="px-1 text-xs text-muted">Also send to {active ? '(stop streaming to change these)' : ''}</legend>
      <p className="text-xs text-muted">The same stream goes to every destination that is switched on; it is encoded once, so it costs upload speed (the video setting for each one), not more processor. If one of these fails, the others keep going.</p>
      {extras.map((d) => (
        <div key={d.id} className="flex flex-col gap-2 rounded-lg border border-line bg-raised/40 p-2">
          <div className="flex items-center gap-2">
            <input type="checkbox" aria-label={`Send to ${d.label || 'this destination'}`} checked={d.enabled} onChange={(e) => patch(d.id, { enabled: e.target.checked })} />
            <DraftInput label="Destination name" value={d.label} placeholder="Facebook" className={`${field} w-40`} onCommit={(v) => patch(d.id, { label: v.trim().slice(0, 40) })} />
            <DraftInput label={`${d.label || 'Destination'} address`} value={d.url} placeholder="rtmps://… or srt://host:port" className={`${field} min-w-0 flex-1`} onCommit={(v) => patch(d.id, { url: v.trim() })} />
            <button className={btn} onClick={() => void remove(d)} aria-label={`Remove ${d.label || 'destination'}`}>Remove</button>
          </div>
          <div className="flex items-center gap-2 pl-6">
            <input type="password" autoComplete="off" spellCheck={false} aria-label={`${d.label || 'Destination'} stream key`} value={keys[d.id] ?? ''} placeholder={saved[d.id] ? '••••••••  (a key is saved)' : 'Stream key (or SRT stream id)'} className={`${field} min-w-0 flex-1`} onChange={(e) => setKeys((k) => ({ ...k, [d.id]: e.target.value }))} />
            <button className={btn} disabled={!keys[d.id]} onClick={() => void saveKey(d.id, keys[d.id] ?? '')}>Save key</button>
            {saved[d.id] && <button className={btn} onClick={() => void saveKey(d.id, null)}>Remove key</button>}
          </div>
        </div>
      ))}
      {extras.length < MAX_EXTRA_DESTINATIONS && <button className={`${btn} self-start`} onClick={add}>+ Add a destination</button>}
    </fieldset>
  )
}

// ---------------------------------------------------------------- Phone remote and browser sources

/** Scan with a phone's camera. Black on white with a quiet border, whatever the app's theme, because that is what scanners need. */
export function QrImage({ text }: { text: string }) {
  const qr = useMemo(() => { try { return encodeQr(text) } catch { return null } }, [text])
  if (!qr) return null
  const box = qr.size + 8
  return (
    <svg role="img" aria-label={`QR code for ${text}`} viewBox={`0 0 ${box} ${box}`} width={148} height={148} shapeRendering="crispEdges" className="shrink-0 rounded">
      <rect width={box} height={box} fill="#ffffff" />
      <path d={qrSvgPath(qr, 4)} fill="#000000" />
    </svg>
  )
}

function CopyRow({ label, url }: { label: string; url: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="flex items-center gap-2">
      <span className="w-20 shrink-0 text-xs text-muted">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded bg-base px-2 py-1 text-xs text-ink" title={url}>{url}</code>
      <button className={btn} onClick={() => { void navigator.clipboard.writeText(url).then(() => { setDone(true); setTimeout(() => setDone(false), 1500) }) }}><Copy size={14} /> {done ? 'Copied' : 'Copy'}</button>
    </div>
  )
}

export function NetworkTab() {
  const net = useOperator((s) => s.settings.network)
  const size = useOperator((s) => `${s.settings.outputWidth}×${s.settings.outputHeight}`)
  const save = useOperator((s) => s.saveSetting)
  const info = useControl((s) => s.network)
  const { refreshNetwork, regeneratePin, regenerateKey } = useControl.getState()
  const [showPin, setShowPin] = useState(false)
  useEffect(() => { void refreshNetwork(); const t = setInterval(() => void refreshNetwork(), 2000); return () => clearInterval(t) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<typeof net>): void => { void save('network', { ...net, ...p }).then(() => setTimeout(() => void refreshNetwork(), 500)) }
  const anyOn = net.remoteEnabled || net.outputEnabled

  return (
    <div className="flex flex-col gap-4 text-sm">
      <fieldset className="flex flex-col gap-2 rounded border border-line p-3">
        <legend className="px-1 text-xs text-muted">Turn on</legend>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={net.remoteEnabled} onChange={(e) => set({ remoteEnabled: e.target.checked })} />
          <span>Phone and tablet remote<br /><span className="text-xs text-muted">Next, back, black, macros, timers, messages and audio from any device on this network. It asks for the PIN.</span></span></label>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={net.outputEnabled} onChange={(e) => set({ outputEnabled: e.target.checked })} />
          <span>Web pages for OBS, vMix and stage tablets<br /><span className="text-xs text-muted">The live output, or just the words, as a web page for an OBS or vMix Browser Source, and the stage display for a tablet.</span></span></label>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={net.allowStream} disabled={!net.remoteEnabled} onChange={(e) => set({ allowStream: e.target.checked })} />
          <span>Let the phone remote start and stop the live stream<br /><span className="text-xs text-muted">Off by default, so a stray tap cannot put the service online.</span></span></label>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={net.allowOverlay === true} disabled={!net.remoteEnabled} onChange={(e) => set({ allowOverlay: e.target.checked })} />
          <span>Let the phone remote show announcements on the screens<br /><span className="text-xs text-muted">Off by default. Chat to the operator is always on; this lets a phone also put a short message over the audience or stage screen.</span></span></label>
        <label className="flex items-center gap-2 text-xs text-muted">Port <DraftInput label="Port" value={String(net.port)} className={`${field} w-24`} onCommit={(v) => { const n = Number(v); if (Number.isInteger(n)) set({ port: n }) }} /> (1024–65535; change it only if something else uses {net.port})</label>
      </fieldset>

      {info?.error && <p role="alert" className="rounded border border-warn p-2 text-xs text-warn">{info.error}</p>}
      {anyOn && info && !info.running && !info.error && <p className="text-xs text-muted">Starting…</p>}
      {anyOn && info?.running && info.addresses.length === 0 && <p className="text-xs text-warn">This computer does not seem to be on a network, so no other device can reach it.</p>}

      <button className={`${btn} self-start`} onClick={() => useOperator.getState().setDialog('remoteDesign')} title="Colours, sizes and sections of the phone remote, with a phone preview"><Smartphone size={14} aria-hidden /> Design the phone remote…</button>
      {net.remoteEnabled && info && info.remoteUrls.length > 0 && (
        <section className="flex flex-col gap-2 rounded border border-line p-3">
          <h3 className="text-xs font-semibold text-ink">Phone remote</h3>
          <div className="flex items-start gap-4">
            <QrImage text={info.remoteUrls[0]} />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <p className="text-xs text-muted">Point the phone’s camera at the code, or type the address. Then enter the PIN.</p>
              {info.remoteUrls.map((u) => <CopyRow key={u} label="Address" url={u} />)}
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span className="w-20">PIN</span>
            <code className="rounded bg-base px-2 py-1 text-sm tracking-widest text-ink">{showPin ? net.pin : '••••••'}</code>
            <button className={btn} onClick={() => setShowPin(!showPin)}>{showPin ? 'Hide' : 'Show'}</button>
            <button className={btn} onClick={async () => { if (await confirmAsk('Make a new PIN? Every phone will have to sign in again.')) void regeneratePin() }}>New PIN</button>
            <span className="ml-auto">{info.sessions} signed in</span>
          </div>
          <p className="text-xs text-muted">The phone must be on the same Wi-Fi as this computer. If Windows asks whether to allow CueDeck on the network, choose private networks. Anyone on that network who learns the address and PIN can run the screen, so use a network you trust.</p>
        </section>
      )}

      {net.outputEnabled && info && info.stageUrls.length > 0 && (
        <section className="flex flex-col gap-2 rounded border border-line p-3">
          <h3 className="text-xs font-semibold text-ink">Stage display on a tablet</h3>
          {info.stageUrls.map((u) => <CopyRow key={u} label="Open on tablet" url={u} />)}
          <p className="text-xs text-muted">Open this on a tablet or laptop for the band or speaker. It shows the same stage layout as the stage window, including timers, the clock and stage messages. Tap it once for full screen, and set the tablet’s screen not to turn off.</p>
        </section>
      )}

      {net.outputEnabled && info && info.outputUrls.length > 0 && (
        <section className="flex flex-col gap-2 rounded border border-line p-3">
          <h3 className="text-xs font-semibold text-ink">OBS / vMix browser sources</h3>
          {info.outputUrls.map((u) => <CopyRow key={u} label="Full output" url={u} />)}
          {info.lyricsUrls.map((u) => <CopyRow key={u} label="Lyrics only" url={u} />)}
          <ol className="list-decimal pl-5 text-xs text-muted">
            <li>In OBS add a <b className="text-ink">Browser</b> source (in vMix, a <b className="text-ink">Web Browser</b> input) and paste an address.</li>
            <li>Set its width and height to {size} to match the output.</li>
            <li><b className="text-ink">Full output</b> is the same picture as the audience screen. <b className="text-ink">Lyrics only</b> has a see-through background, for words over your camera. Add <code>&amp;pos=top</code>, <code>&amp;size=120</code> or remove <code>&amp;plate=1</code> to change it.</li>
            <li>Browser sources carry no sound. Bring the room sound into OBS or vMix from your mixer.</li>
          </ol>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span>{info.clients} connected</span>
            <button className={`${btn} ml-auto`} onClick={async () => { if (await confirmAsk('Make a new key? Browser sources using the old address will stop working until you paste the new one.')) void regenerateKey() }}>New address key</button>
          </div>
        </section>
      )}
    </div>
  )
}
