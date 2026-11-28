import { initialAudio, reduceAudio, type AudioBinState, type AudioCommand, type AudioPlaylist, type AudioRequest, type AudioTrack } from '@shared/audioBin'

export interface AudioDeps {
  emit(s: AudioBinState): void
  playlists(): AudioPlaylist[]
  asset(id: number): { id: number; name: string; type: string; deleted: boolean } | null
  rng?: () => number
}

const DEFAULT_FADE_MS = 3000

/**
 * Audio bin state lives here, so a phone, a macro and the operator all drive the same player.
 * The sound itself is played by a hidden player in the operator window, which reports back its position and when a track ends.
 */
export class AudioController {
  private state: AudioBinState = initialAudio
  constructor(private d: AudioDeps) {}

  get(): AudioBinState { return this.state }

  private apply(c: AudioCommand): AudioBinState {
    const next = reduceAudio(this.state, c, this.d.rng)
    if (next !== this.state) { this.state = next; this.d.emit(next) }
    return this.state
  }

  private track(id: number): AudioTrack | null {
    const a = this.d.asset(id)
    return a && !a.deleted && a.type === 'audio' ? { id: a.id, title: a.name } : null
  }

  /** From the operator, a phone or a macro. Throws a plain-language Error when the request cannot be done. */
  request(r: AudioRequest): AudioBinState {
    switch (r.type) {
      case 'playPlaylist': {
        const p = this.d.playlists().find((x) => x.id === r.playlistId)
        if (!p) throw new Error('That audio playlist no longer exists.')
        const tracks = p.trackIds.map((id) => this.track(id)).filter((t): t is AudioTrack => t !== null)
        if (tracks.length === 0) throw new Error(`“${p.name}” has no audio files that can be played.`)
        // The start index refers to the saved playlist; map it onto the tracks that are still available.
        const wanted = r.startIndex === undefined ? 0 : p.trackIds[r.startIndex]
        const startIndex = Math.max(0, tracks.findIndex((t) => t.id === wanted))
        return this.apply({ type: 'playPlaylist', playlist: { id: p.id, name: p.name, loop: p.loop, shuffle: p.shuffle, fadeOutSec: p.fadeOutSec }, tracks, startIndex })
      }
      case 'playTrack': {
        const t = this.track(r.assetId)
        if (!t) throw new Error('That is not an audio file in the media library.')
        return this.apply({ type: 'playTrack', track: t })
      }
      case 'fadeOut': {
        const p = this.d.playlists().find((x) => x.id === this.state.playlistId)
        return this.apply({ type: 'fadeOut', ms: p ? p.fadeOutSec * 1000 : DEFAULT_FADE_MS })
      }
      case 'resume': case 'pause': case 'stop': case 'next': case 'previous': return this.apply({ type: r.type })
      case 'jump': return this.apply({ type: 'jump', index: r.index })
      case 'enqueue': {
        const tracks = r.assetIds.map((id) => this.track(id)).filter((t): t is AudioTrack => t !== null)
        if (tracks.length === 0) throw new Error('Those are not audio files in the media library.')
        return this.apply({ type: 'enqueue', tracks })
      }
      case 'removeAt': return this.apply({ type: 'removeAt', index: r.index })
      case 'moveTo': return this.apply({ type: 'moveTo', from: r.from, to: r.to })
      case 'clear': return this.apply({ type: 'clear' })
      case 'seek': return this.apply({ type: 'seek', ms: r.ms })
      case 'volume': return this.apply({ type: 'volume', value: r.value })
      case 'mute': return this.apply({ type: 'mute', muted: r.muted })
      case 'setLoop': return this.apply({ type: 'setLoop', loop: r.loop })
      case 'setShuffle': return this.apply({ type: 'setShuffle', shuffle: r.shuffle })
    }
  }

  /** Reports from the player: position, a track that ended or failed, a finished fade. */
  fromPlayer(c: AudioCommand): AudioBinState {
    if (c.type !== 'report' && c.type !== 'ended' && c.type !== 'failed' && c.type !== 'fadeDone') throw new Error('Not permitted')
    return this.apply(c)
  }
}
