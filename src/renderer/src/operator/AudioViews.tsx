import { useEffect, useState } from 'react'
import { DEFAULT_SETTINGS } from '@shared/validate'
import { listAudioOutputs, type AudioOutputDevice } from '../lib/audioOutput'
import { ArrowDown, ArrowUp, Pause, Play, Plus, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Square, Trash2, Volume2, VolumeX, Waves } from 'lucide-react'
import { currentTrack, isAudioPlaylist, type AudioPlaylist, type LoopMode } from '@shared/audioBin'
import { btn, field, fmtTime, uid } from './controlUi'
import { useControl } from './controlStore'
import { useMedia } from './mediaStore'
import { useOperator } from './store'
import { confirmAsk } from './confirm'

export function Transport() {
  const audio = useControl((s) => s.audio)
  const req = useControl((s) => s.audioRequest)
  const [drag, setDrag] = useState<number | null>(null)
  const track = currentTrack(audio)
  const playing = audio.status === 'playing' || audio.status === 'fading'
  const idle = audio.queue.length === 0
  return (
    <div className="flex flex-col gap-2 rounded border border-line bg-panel p-3" aria-label="Audio player">
      <div className="flex items-center gap-2 text-sm">
        <Volume2 size={16} className="text-muted" />
        <span className="min-w-0 flex-1 truncate">{track ? track.title : 'Nothing playing'}{audio.playlistName ? <span className="text-muted"> — {audio.playlistName}</span> : null}</span>
        <span className="text-xs text-muted">{audio.status === 'fading' ? 'fading out…' : audio.status}</span>
      </div>
      {audio.error && <p role="alert" className="text-xs text-warn">{audio.error}</p>}
      <div className="flex items-center gap-2">
        <span className="w-10 text-right text-xs tabular-nums text-muted">{fmtTime(drag ?? audio.positionMs)}</span>
        <input type="range" aria-label="Position" className="flex-1" min={0} max={Math.max(1, audio.durationMs)} step={500} disabled={idle || audio.durationMs === 0}
          value={Math.min(drag ?? audio.positionMs, Math.max(1, audio.durationMs))}
          onChange={(e) => setDrag(Number(e.target.value))}
          onPointerUp={() => { if (drag !== null) { void req({ type: 'seek', ms: drag }); setDrag(null) } }}
          onKeyUp={() => { if (drag !== null) { void req({ type: 'seek', ms: drag }); setDrag(null) } }} />
        <span className="w-10 text-xs tabular-nums text-muted">{fmtTime(audio.durationMs)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={btn} aria-label="Previous track" disabled={idle} onClick={() => void req({ type: 'previous' })}><SkipBack size={14} /></button>
        <button className={btn} aria-label={playing ? 'Pause' : 'Play'} disabled={idle} onClick={() => void req({ type: playing ? 'pause' : 'resume' })}>{playing ? <Pause size={14} /> : <Play size={14} />} {playing ? 'Pause' : 'Play'}</button>
        <button className={btn} aria-label="Next track" disabled={idle} onClick={() => void req({ type: 'next' })}><SkipForward size={14} /></button>
        <button className={btn} disabled={audio.status === 'stopped'} onClick={() => void req({ type: 'stop' })}><Square size={14} /> Stop</button>
        <button className={btn} disabled={audio.status !== 'playing'} onClick={() => void req({ type: 'fadeOut' })} title="Lower the volume to nothing, then stop"><Waves size={14} /> Fade out</button>
        <button className={`${btn} ${audio.shuffle ? 'border-preview text-ink' : ''}`} aria-pressed={audio.shuffle} onClick={() => void req({ type: 'setShuffle', shuffle: !audio.shuffle })}><Shuffle size={14} /> Shuffle</button>
        <button className={`${btn} ${audio.loop !== 'off' ? 'border-preview text-ink' : ''}`} onClick={() => void req({ type: 'setLoop', loop: (audio.loop === 'off' ? 'all' : audio.loop === 'all' ? 'one' : 'off') as LoopMode })}
          title="Repeat: off, all tracks, one track">{audio.loop === 'one' ? <Repeat1 size={14} /> : <Repeat size={14} />} Repeat {audio.loop === 'off' ? 'off' : audio.loop === 'all' ? 'all' : 'one'}</button>
        <span className="ml-auto flex items-center gap-2">
          <button className="text-muted hover:text-ink" aria-label={audio.muted ? 'Unmute' : 'Mute'} onClick={() => void req({ type: 'mute', muted: !audio.muted })}>{audio.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
          <input type="range" aria-label="Volume" min={0} max={100} value={Math.round(audio.volume * 100)} onChange={(e) => void req({ type: 'volume', value: Number(e.target.value) / 100 })} className="w-28" />
        </span>
      </div>
      {audio.queue.length > 1 && (
        <ol className="mt-1 max-h-40 overflow-auto text-xs">
          {audio.queue.map((t, i) => (
            <li key={`${t.id}-${i}`}><button className={`w-full rounded px-2 py-1 text-left hover:bg-raised ${i === audio.index ? 'text-ink' : 'text-muted'}`} onClick={() => void req({ type: 'jump', index: i })}>{i === audio.index ? '▶ ' : `${i + 1}. `}{t.title}</button></li>
          ))}
        </ol>
      )}
    </div>
  )
}

/** Which speakers or sound card plays the room's videos and sounds, and which plays the background music. */
function SoundOutputs() {
  const out = useOperator((s) => s.settings.audioOutput) ?? DEFAULT_SETTINGS.audioOutput
  const save = useOperator((s) => s.saveSetting)
  const [devices, setDevices] = useState<AudioOutputDevice[]>([])
  useEffect(() => {
    const load = () => { void listAudioOutputs().then(setDevices).catch(() => setDevices([])) }
    load()
    navigator.mediaDevices?.addEventListener?.('devicechange', load)
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', load)
  }, [])
  const pick = (which: 'media' | 'music', id: string) => {
    const label = devices.find((d) => d.deviceId === id)?.label ?? ''
    void save('audioOutput', { ...out, [which]: id, [`${which}Label`]: label })
  }
  const select = (which: 'media' | 'music', label: string) => {
    const id = out[which]
    const known = devices.some((d) => d.deviceId === id)
    return (
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted">{label}
        <select aria-label={label} className={field} value={id} onChange={(e) => pick(which, e.target.value)}>
          <option value="">This computer’s default output</option>
          {id && !known && <option value={id}>{out[`${which}Label`] || 'Saved output'} (not connected)</option>}
          {devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Sound output ${i + 1}`}</option>)}
        </select>
      </label>
    )
  }
  return (
    <section aria-label="Sound outputs" className="flex flex-col gap-2 rounded border border-line p-3">
      <div className="flex flex-wrap gap-3">
        {select('media', 'Videos and sounds for the room')}
        {select('music', 'Background music')}
      </div>
      <p className="text-xs text-muted">Send sound to speakers, a USB sound card or the mixer. If a chosen output is unplugged, the sound plays on the computer’s default output instead of going silent. Preview sound in this window stays on the default output.</p>
    </section>
  )
}

export function AudioTab() {
  const settings = useOperator((s) => s.settings)
  const save = useOperator((s) => s.saveSetting)
  const setNotice = useOperator((s) => s.setNotice)
  const req = useControl((s) => s.audioRequest)
  const library = useMedia((s) => s.library)
  const openPicker = useMedia((s) => s.openPicker)
  const [selected, setSelected] = useState<string | null>(null)
  const lists = settings.audioPlaylists
  const pl = lists.find((p) => p.id === selected) ?? null
  const commit = (next: AudioPlaylist[]): void => { void save('audioPlaylists', next) }
  const patch = (p: Partial<AudioPlaylist>): void => { if (pl) commit(lists.map((x) => (x.id === pl.id ? { ...x, ...p } : x))) }
  const add = (): void => {
    const next: AudioPlaylist = { id: uid('audio'), name: `Playlist ${lists.length + 1}`, trackIds: [], loop: 'all', shuffle: false, fadeOutSec: 4 }
    if (isAudioPlaylist(next)) { commit([...lists, next]); setSelected(next.id) }
  }
  const move = (i: number, d: -1 | 1): void => {
    if (!pl) return
    const a = [...pl.trackIds]; const j = i + d
    if (j < 0 || j >= a.length) return
    ;[a[i], a[j]] = [a[j], a[i]]
    patch({ trackIds: a })
  }
  const addTracks = (): void => {
    if (!pl) return
    openPicker({ title: 'Add an audio file', types: ['audio'], onPick: (a) => {
      if (pl.trackIds.includes(a.id)) { setNotice(`“${a.name}” is already in this playlist.`); return }
      patch({ trackIds: [...pl.trackIds, a.id] })
    } })
  }
  return (
    <div className="flex flex-col gap-4">
      <Transport />
      <SoundOutputs />
      <div className="grid grid-cols-[220px_1fr] gap-4">
        <div className="flex flex-col gap-2">
          <button className={btn} onClick={add}><Plus size={14} /> New playlist</button>
          {lists.length === 0 && <p className="text-xs text-muted">Make a playlist of audio files from your media library, for before the service or during prayer.</p>}
          {lists.map((p) => (
            <div key={p.id} className="flex items-center gap-1">
              <button className={`${btn} min-w-0 flex-1 justify-start ${p.id === selected ? 'border-preview' : ''}`} onClick={() => setSelected(p.id)}><span className="truncate">{p.name}</span><span className="ml-auto text-muted">{p.trackIds.length}</span></button>
              <button className={btn} aria-label={`Play ${p.name}`} onClick={() => void req({ type: 'playPlaylist', playlistId: p.id })}><Play size={14} /></button>
            </div>
          ))}
        </div>
        {!pl ? <p className="text-sm text-muted">Choose a playlist to edit it.</p> : (
          <div className="flex flex-col gap-3 text-sm">
            <div className="flex items-center gap-2">
              <input aria-label="Playlist name" value={pl.name} maxLength={80} onChange={(e) => patch({ name: e.target.value })} className={`${field} min-w-0 flex-1`} />
              <button className={`${btn} hover:border-live`} onClick={async () => {
                const used = settings.macros.filter((m) => m.actions.some((a) => a.type === 'audio' && a.playlistId === pl.id)).length
                if (!await confirmAsk(used ? `Delete “${pl.name}”? ${used} macro${used === 1 ? '' : 's'} play it and will skip that step.` : `Delete “${pl.name}”?`)) return
                commit(lists.filter((p) => p.id !== pl.id)); setSelected(null)
              }}><Trash2 size={14} /> Delete</button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="flex flex-col gap-1 text-xs text-muted">Repeat
                <select className={field} value={pl.loop} onChange={(e) => patch({ loop: e.target.value as LoopMode })}>
                  <option value="off">Play once through</option><option value="all">Repeat the playlist</option><option value="one">Repeat one track</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted">Fade-out (seconds)
                <input type="number" min={0} max={30} className={field} value={pl.fadeOutSec} onChange={(e) => patch({ fadeOutSec: Math.min(30, Math.max(0, Math.round(Number(e.target.value) || 0))) })} />
              </label>
              <label className="flex items-end gap-2 pb-2 text-xs text-muted"><input type="checkbox" checked={pl.shuffle} onChange={(e) => patch({ shuffle: e.target.checked })} /> Shuffle</label>
            </div>
            <ol className="flex flex-col gap-1">
              {pl.trackIds.length === 0 && <li className="text-xs text-muted">No audio files yet. Import audio into the media library first, then add it here.</li>}
              {pl.trackIds.map((id, i) => {
                const a = library.find((x) => x.id === id)
                return (
                  <li key={id} className="flex items-center gap-2 rounded border border-line bg-raised px-2 py-1.5">
                    <span className="w-5 text-xs text-muted">{i + 1}</span>
                    <span className={`min-w-0 flex-1 truncate ${a ? '' : 'text-warn'}`}>{a ? a.name : 'File removed from the library'}</span>
                    {a?.durationMs ? <span className="text-xs text-muted">{fmtTime(a.durationMs)}</span> : null}
                    <button className="p-1 text-muted hover:text-ink" aria-label="Play from here" onClick={() => void req({ type: 'playPlaylist', playlistId: pl.id, startIndex: i })}><Play size={14} /></button>
                    <button className="p-1 text-muted hover:text-ink" aria-label="Move up" onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
                    <button className="p-1 text-muted hover:text-ink" aria-label="Move down" onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
                    <button className="p-1 text-muted hover:text-live" aria-label="Remove" onClick={() => patch({ trackIds: pl.trackIds.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
                  </li>
                )
              })}
            </ol>
            <button className={`${btn} self-start`} onClick={addTracks}><Plus size={14} /> Add an audio file…</button>
          </div>
        )}
      </div>
    </div>
  )
}
