export type LoopMode = 'off' | 'one' | 'all'

export interface AudioPlaylist {
  id: string
  name: string
  trackIds: number[] // media asset ids (audio files from the media library)
  loop: LoopMode
  shuffle: boolean
  fadeOutSec: number // used by "Fade out" and by macros; 0 = stop at once
}
export interface AudioTrack { id: number; title: string }

export interface AudioBinState {
  playlistId: string | null
  playlistName: string
  queue: AudioTrack[] // in the order they will play (already shuffled when shuffle is on)
  index: number // -1 = nothing chosen
  status: 'stopped' | 'playing' | 'paused' | 'fading'
  loop: LoopMode
  shuffle: boolean
  fadeOutMs: number // length of the fade when status is "fading"
  volume: number // 0..1
  muted: boolean
  positionMs: number
  durationMs: number
  seek: { ms: number; token: number } | null
  error: string | null
  skipped: number // tracks skipped in a row because they would not play
  trackToken: number // changes every time a track is started, so the player can tell "play again" from "keep playing"
  revision: number
}

export const initialAudio: AudioBinState = {
  playlistId: null, playlistName: '', queue: [], index: -1, status: 'stopped', loop: 'off', shuffle: false, fadeOutMs: 0,
  volume: 1, muted: false, positionMs: 0, durationMs: 0, seek: null, error: null, skipped: 0, trackToken: 0, revision: 0
}

export type AudioCommand =
  | { type: 'playPlaylist'; playlist: { id: string; name: string; loop: LoopMode; shuffle: boolean; fadeOutSec: number }; tracks: AudioTrack[]; startIndex: number }
  | { type: 'playTrack'; track: AudioTrack }
  | { type: 'resume' } | { type: 'pause' } | { type: 'stop' }
  | { type: 'fadeOut'; ms: number }
  | { type: 'fadeDone' }
  | { type: 'next' } | { type: 'previous' }
  | { type: 'jump'; index: number }
  | { type: 'enqueue'; tracks: AudioTrack[] } | { type: 'removeAt'; index: number } | { type: 'moveTo'; from: number; to: number } | { type: 'clear' }
  | { type: 'seek'; ms: number }
  | { type: 'volume'; value: number } | { type: 'mute'; muted: boolean }
  | { type: 'setLoop'; loop: LoopMode } | { type: 'setShuffle'; shuffle: boolean }
  | { type: 'report'; positionMs: number; durationMs: number }
  | { type: 'ended' }
  | { type: 'failed'; message: string }

export const currentTrack = (s: AudioBinState): AudioTrack | null => (s.index >= 0 && s.index < s.queue.length ? s.queue[s.index] : null)

/** Fisher–Yates. The track that is already playing (if any) stays first so shuffling never interrupts it. */
export function shuffled<T>(items: readonly T[], rng: () => number, keepFirst = false): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > (keepFirst ? 1 : 0); i--) {
    const j = (keepFirst ? 1 : 0) + Math.floor(rng() * (i + 1 - (keepFirst ? 1 : 0)))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0))
export const MAX_SKIPS = 3

/** Applies one command. `rng` is passed in so shuffling can be tested. */
export function reduceAudio(s: AudioBinState, c: AudioCommand, rng: () => number = Math.random): AudioBinState {
  const next = (p: Partial<AudioBinState>): AudioBinState => ({ ...s, ...p, revision: s.revision + 1 })
  const start = (index: number, extra: Partial<AudioBinState> = {}): AudioBinState =>
    next({ index, status: 'playing', positionMs: 0, durationMs: 0, seek: null, error: null, fadeOutMs: 0, trackToken: s.trackToken + 1, ...extra })
  const stopped = (extra: Partial<AudioBinState> = {}): AudioBinState => next({ status: 'stopped', positionMs: 0, fadeOutMs: 0, seek: null, ...extra })

  switch (c.type) {
    case 'playPlaylist': {
      if (c.tracks.length === 0) return next({ error: 'That playlist has no audio files yet.' })
      const first = Math.min(Math.max(0, c.startIndex), c.tracks.length - 1)
      const queue = c.playlist.shuffle ? shuffled([c.tracks[first], ...c.tracks.filter((_, i) => i !== first)], rng, true) : [...c.tracks]
      const index = c.playlist.shuffle ? 0 : first
      return start(index, { playlistId: c.playlist.id, playlistName: c.playlist.name, queue, loop: c.playlist.loop, shuffle: c.playlist.shuffle, skipped: 0 })
    }
    case 'playTrack':
      return start(0, { playlistId: null, playlistName: '', queue: [c.track], loop: 'off', shuffle: false, skipped: 0 })
    case 'resume':
      if (s.queue.length === 0) return s
      if (s.status === 'playing') return s
      return s.status === 'stopped' ? start(Math.max(0, s.index)) : next({ status: 'playing', fadeOutMs: 0 })
    case 'pause':
      return s.status === 'playing' || s.status === 'fading' ? next({ status: 'paused', fadeOutMs: 0 }) : s
    case 'stop':
      return s.status === 'stopped' ? s : stopped()
    case 'fadeOut':
      if (s.status !== 'playing') return s
      return c.ms <= 0 ? stopped() : next({ status: 'fading', fadeOutMs: Math.round(c.ms) })
    case 'fadeDone':
      return s.status === 'fading' ? stopped() : s
    case 'next': {
      if (s.queue.length === 0) return s
      if (s.index + 1 < s.queue.length) return start(s.index + 1, { skipped: 0 })
      if (s.loop === 'all') return start(0, { skipped: 0, ...(s.shuffle ? reshuffle(s, rng) : {}) })
      return stopped()
    }
    case 'previous': {
      if (s.queue.length === 0) return s
      if (s.positionMs > 3000 || s.index <= 0) {
        // A second press near the start goes to the previous track; here it restarts the current one.
        if (s.positionMs > 3000 || s.loop !== 'all') return next({ seek: { ms: 0, token: (s.seek?.token ?? 0) + 1 }, positionMs: 0, status: s.status === 'stopped' ? 'playing' : s.status })
        return start(s.queue.length - 1, { skipped: 0 })
      }
      return start(s.index - 1, { skipped: 0 })
    }
    case 'jump':
      return c.index >= 0 && c.index < s.queue.length ? start(c.index, { skipped: 0 }) : s
    // The queue can be edited while it plays: add to the end (starting the music when nothing was queued), take a track out,
    // drag one to another place, or clear it. The track that is playing keeps playing unless it is the one taken out.
    case 'enqueue': {
      const room = Math.max(0, MAX_TRACKS - s.queue.length)
      const add = c.tracks.slice(0, room)
      if (add.length === 0) return s
      if (s.queue.length === 0) return start(0, { playlistId: null, playlistName: '', queue: add, loop: 'off', shuffle: false, skipped: 0 })
      return next({ queue: [...s.queue, ...add] })
    }
    case 'removeAt': {
      if (c.index < 0 || c.index >= s.queue.length) return s
      const queue = s.queue.filter((_, i) => i !== c.index)
      if (queue.length === 0) return stopped({ queue: [], index: -1, playlistId: null, playlistName: '' })
      if (c.index < s.index) return next({ queue, index: s.index - 1 })
      if (c.index > s.index) return next({ queue })
      // The track playing now was taken out: the next one takes its place (or the music stops at the end of the queue).
      const at = Math.min(c.index, queue.length - 1)
      if (s.status === 'playing' || s.status === 'fading') return c.index < queue.length ? start(at, { queue, skipped: 0 }) : stopped({ queue, index: at })
      return next({ queue, index: at, positionMs: 0, durationMs: 0, status: s.status === 'paused' ? 'stopped' : s.status })
    }
    case 'moveTo': {
      const n = s.queue.length
      if (c.from < 0 || c.from >= n || c.to < 0 || c.to >= n || c.from === c.to) return s
      const queue = [...s.queue]
      const [t] = queue.splice(c.from, 1)
      queue.splice(c.to, 0, t)
      const index = s.index === c.from ? c.to : s.index > c.from && s.index <= c.to ? s.index - 1 : s.index < c.from && s.index >= c.to ? s.index + 1 : s.index
      return next({ queue, index })
    }
    case 'clear':
      return s.queue.length === 0 ? s : stopped({ queue: [], index: -1, playlistId: null, playlistName: '', durationMs: 0, error: null })
    case 'seek':
      return s.queue.length === 0 ? s : next({ seek: { ms: Math.max(0, Math.round(c.ms)), token: (s.seek?.token ?? 0) + 1 }, positionMs: Math.max(0, Math.round(c.ms)) })
    case 'volume': return next({ volume: clamp01(c.value) })
    case 'mute': return next({ muted: c.muted })
    case 'setLoop': return next({ loop: c.loop })
    case 'setShuffle': {
      if (c.shuffle === s.shuffle) return s
      const cur = currentTrack(s)
      // Turning shuffle on mixes what is still to come; turning it off leaves the queue as it is.
      if (c.shuffle && cur) return next({ shuffle: true, queue: [cur, ...shuffled(s.queue.filter((_, i) => i !== s.index), rng)], index: 0 })
      return next({ shuffle: c.shuffle })
    }
    case 'report':
      if (s.status === 'stopped') return s
      if (Math.abs(c.positionMs - s.positionMs) < 250 && c.durationMs === s.durationMs) return s // ignore tiny changes
      return { ...s, positionMs: Math.max(0, Math.round(c.positionMs)), durationMs: Math.max(0, Math.round(c.durationMs)), skipped: 0 }
    case 'ended':
      if (s.status === 'stopped') return s
      if (s.loop === 'one') return next({ seek: { ms: 0, token: (s.seek?.token ?? 0) + 1 }, positionMs: 0 })
      return reduceAudio(s, { type: 'next' }, rng)
    case 'failed': {
      const track = currentTrack(s)
      const msg = `“${track?.title ?? 'This audio file'}” could not be played: ${c.message}`
      // Move on to the next track, but never loop forever through a playlist of broken files.
      if (s.skipped + 1 >= Math.min(MAX_SKIPS, s.queue.length) || s.index + 1 >= s.queue.length) return stopped({ error: msg, skipped: 0 })
      return start(s.index + 1, { error: msg, skipped: s.skipped + 1 })
    }
  }
}

function reshuffle(s: AudioBinState, rng: () => number): Partial<AudioBinState> {
  const last = s.queue[s.queue.length - 1]
  let q = shuffled(s.queue, rng)
  if (q.length > 1 && q[0].id === last.id) q = [...q.slice(1), q[0]] // do not repeat the track that just ended
  return { queue: q }
}

// ---------- Playlists (saved in settings) ----------
export const MAX_AUDIO_PLAYLISTS = 30
export const MAX_TRACKS = 300

export function isAudioPlaylist(x: unknown): x is AudioPlaylist {
  if (typeof x !== 'object' || x === null) return false
  const p = x as Record<string, unknown>
  return typeof p.id === 'string' && p.id.length > 0 && p.id.length <= 64 &&
    typeof p.name === 'string' && p.name.trim() !== '' && p.name.length <= 80 &&
    Array.isArray(p.trackIds) && p.trackIds.length <= MAX_TRACKS && p.trackIds.every((t) => typeof t === 'number' && Number.isInteger(t) && t > 0) &&
    (p.loop === 'off' || p.loop === 'one' || p.loop === 'all') && typeof p.shuffle === 'boolean' &&
    typeof p.fadeOutSec === 'number' && Number.isInteger(p.fadeOutSec) && p.fadeOutSec >= 0 && p.fadeOutSec <= 30
}
export const validAudioPlaylists = (v: unknown): v is AudioPlaylist[] =>
  Array.isArray(v) && v.length <= MAX_AUDIO_PLAYLISTS && v.every(isAudioPlaylist) && new Set((v as AudioPlaylist[]).map((p) => p.id)).size === v.length

/** Genres the operator gave audio files ("Worship", "Instrumental", "Christmas"): media asset id → genre. */
export type AudioGenres = Record<string, string>
export const MAX_GENRE = 40
const MAX_GENRE_ENTRIES = 5000

export const validAudioGenres = (v: unknown): v is AudioGenres => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const e = Object.entries(v as Record<string, unknown>)
  return e.length <= MAX_GENRE_ENTRIES && e.every(([k, g]) => /^[1-9]\d{0,9}$/.test(k) && typeof g === 'string' && g.trim() === g && g.length > 0 && g.length <= MAX_GENRE)
}

/** A tidy genre name: trimmed, inner spaces collapsed, at most MAX_GENRE characters. Empty means "no genre". */
export const cleanGenre = (g: string): string => g.trim().replace(/\s+/g, ' ').slice(0, MAX_GENRE).trim()

/** Sets (or, with an empty genre, clears) the genre of each file, returning a new map. */
export function setGenres(genres: AudioGenres, ids: number[], genre: string): AudioGenres {
  const g = cleanGenre(genre)
  const next = { ...genres }
  for (const id of ids) { if (g) next[String(id)] = g; else delete next[String(id)] }
  return next
}

/** Every genre in use, sorted without regard to case. */
export const genreNames = (genres: AudioGenres): string[] =>
  [...new Set(Object.values(genres))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))

/** Files grouped by genre, genres in alphabetical order and files without one last (genre ''). Order inside a group is kept. */
export function groupByGenre<T extends { id: number }>(items: T[], genres: AudioGenres): { genre: string; items: T[] }[] {
  const map = new Map<string, T[]>()
  for (const it of items) {
    const g = genres[String(it.id)] ?? ''
    map.set(g, [...(map.get(g) ?? []), it])
  }
  const named = genreNames(Object.fromEntries([...map.keys()].filter(Boolean).map((g) => [g, g])))
  return [...named.map((g) => ({ genre: g, items: map.get(g)! })), ...(map.has('') ? [{ genre: '', items: map.get('')! }] : [])]
}

/** Adds tracks to an audio playlist, skipping any already in it. Returns the new playlist and how many were added. */
export function addTracks(p: AudioPlaylist, ids: number[]): { playlist: AudioPlaylist; added: number } {
  const have = new Set(p.trackIds)
  const fresh = ids.filter((id) => { if (have.has(id)) return false; have.add(id); return true }).slice(0, Math.max(0, MAX_TRACKS - p.trackIds.length))
  return { playlist: { ...p, trackIds: [...p.trackIds, ...fresh] }, added: fresh.length }
}

/** What the operator, a phone or a macro may ask for. The main process turns these into AudioCommands. */
export type AudioRequest =
  | { type: 'playPlaylist'; playlistId: string; startIndex?: number }
  | { type: 'playTrack'; assetId: number }
  | { type: 'resume' | 'pause' | 'stop' | 'next' | 'previous' | 'fadeOut' }
  | { type: 'jump'; index: number }
  | { type: 'enqueue'; assetIds: number[] } | { type: 'removeAt'; index: number } | { type: 'moveTo'; from: number; to: number } | { type: 'clear' }
  | { type: 'seek'; ms: number }
  | { type: 'volume'; value: number } | { type: 'mute'; muted: boolean }
  | { type: 'setLoop'; loop: LoopMode } | { type: 'setShuffle'; shuffle: boolean }

export function parseAudioRequest(x: unknown): AudioRequest | null {
  if (typeof x !== 'object' || x === null) return null
  const c = x as Record<string, unknown>
  const int = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
  switch (c.type) {
    case 'playPlaylist':
      return typeof c.playlistId === 'string' && c.playlistId.length > 0 && c.playlistId.length <= 64 && (c.startIndex === undefined || int(c.startIndex, 0, MAX_TRACKS))
        ? { type: 'playPlaylist', playlistId: c.playlistId, ...(c.startIndex !== undefined ? { startIndex: c.startIndex as number } : {}) } : null
    case 'playTrack': return int(c.assetId, 1, Number.MAX_SAFE_INTEGER) ? { type: 'playTrack', assetId: c.assetId } : null
    case 'resume': case 'pause': case 'stop': case 'next': case 'previous': case 'fadeOut': return { type: c.type }
    case 'jump': return int(c.index, 0, MAX_TRACKS) ? { type: 'jump', index: c.index } : null
    case 'enqueue': return Array.isArray(c.assetIds) && c.assetIds.length > 0 && c.assetIds.length <= MAX_TRACKS && c.assetIds.every((n) => int(n, 1, Number.MAX_SAFE_INTEGER)) ? { type: 'enqueue', assetIds: [...c.assetIds] as number[] } : null
    case 'removeAt': return int(c.index, 0, MAX_TRACKS) ? { type: 'removeAt', index: c.index } : null
    case 'moveTo': return int(c.from, 0, MAX_TRACKS) && int(c.to, 0, MAX_TRACKS) ? { type: 'moveTo', from: c.from, to: c.to } : null
    case 'clear': return { type: 'clear' }
    case 'seek': return typeof c.ms === 'number' && Number.isFinite(c.ms) && c.ms >= 0 && c.ms <= 86_400_000 ? { type: 'seek', ms: c.ms } : null
    case 'volume': return typeof c.value === 'number' && Number.isFinite(c.value) && c.value >= 0 && c.value <= 1 ? { type: 'volume', value: c.value } : null
    case 'mute': return typeof c.muted === 'boolean' ? { type: 'mute', muted: c.muted } : null
    case 'setLoop': return c.loop === 'off' || c.loop === 'one' || c.loop === 'all' ? { type: 'setLoop', loop: c.loop } : null
    case 'setShuffle': return typeof c.shuffle === 'boolean' ? { type: 'setShuffle', shuffle: c.shuffle } : null
    default: return null
  }
}

/** What the hidden player in the operator window may tell the main process. */
export type AudioPlayerReport = Extract<AudioCommand, { type: 'report' | 'ended' | 'failed' | 'fadeDone' }>
export function parseAudioPlayerReport(x: unknown): AudioPlayerReport | null {
  if (typeof x !== 'object' || x === null) return null
  const c = x as Record<string, unknown>
  const ms = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 86_400_000
  switch (c.type) {
    case 'report': return ms(c.positionMs) && ms(c.durationMs) ? { type: 'report', positionMs: c.positionMs, durationMs: c.durationMs } : null
    case 'ended': return { type: 'ended' }
    case 'fadeDone': return { type: 'fadeDone' }
    case 'failed': return typeof c.message === 'string' ? { type: 'failed', message: c.message.slice(0, 200) } : null
    default: return null
  }
}

/** The playlist without these tracks (each copy of them). */
export function removeTracks(p: AudioPlaylist, ids: readonly number[]): AudioPlaylist {
  const gone = new Set(ids)
  return { ...p, trackIds: p.trackIds.filter((id) => !gone.has(id)) }
}

/** Every playlist without these tracks (files moved to Deleted); unchanged playlists are the same objects. */
export function forgetTracks(lists: readonly AudioPlaylist[], ids: readonly number[]): AudioPlaylist[] {
  const gone = new Set(ids)
  return lists.map((p) => (p.trackIds.some((id) => gone.has(id)) ? removeTracks(p, ids) : p))
}

/** Moves one track up or down in the playlist. */
export function moveTrack(p: AudioPlaylist, index: number, dir: -1 | 1): AudioPlaylist {
  const j = index + dir
  if (index < 0 || j < 0 || index >= p.trackIds.length || j >= p.trackIds.length) return p
  const ids = [...p.trackIds]
  ;[ids[index], ids[j]] = [ids[j], ids[index]]
  return { ...p, trackIds: ids }
}
