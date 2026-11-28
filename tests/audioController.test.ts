import { describe, expect, it } from 'vitest'
import { AudioController } from '../src/main/audioController'
import { currentTrack, type AudioBinState, type AudioPlaylist } from '../src/shared/audioBin'

const assets: Record<number, { id: number; name: string; type: string; deleted: boolean }> = {
  1: { id: 1, name: 'Prelude', type: 'audio', deleted: false }, 2: { id: 2, name: 'Offertory', type: 'audio', deleted: false },
  3: { id: 3, name: 'Trashed', type: 'audio', deleted: true }, 4: { id: 4, name: 'A video', type: 'video', deleted: false }, 5: { id: 5, name: 'Postlude', type: 'audio', deleted: false }
}
const pl = (o: Partial<AudioPlaylist> = {}): AudioPlaylist => ({ id: 'p', name: 'Before service', trackIds: [1, 3, 4, 2, 5], loop: 'off', shuffle: false, fadeOutSec: 5, ...o })
function make(playlists: AudioPlaylist[] = [pl()]) {
  const emitted: AudioBinState[] = []
  const c = new AudioController({ emit: (s) => emitted.push(s), playlists: () => playlists, asset: (id) => assets[id] ?? null, rng: () => 0.5 })
  return { c, emitted }
}

describe('audio controller', () => {
  it('plays only the tracks that are still usable audio, in order', () => {
    const { c } = make()
    const s = c.request({ type: 'playPlaylist', playlistId: 'p' })
    expect(s.queue.map((t) => t.title)).toEqual(['Prelude', 'Offertory', 'Postlude'])
    expect(s.status).toBe('playing')
  })
  it('a start index refers to the saved playlist even when earlier tracks were skipped', () => {
    const { c } = make()
    const s = c.request({ type: 'playPlaylist', playlistId: 'p', startIndex: 3 }) // saved position 3 = Offertory (id 2)
    expect(currentTrack(s)?.title).toBe('Offertory')
  })
  it('says why when a playlist cannot play', () => {
    const { c } = make([pl({ trackIds: [3, 4] }), pl({ id: 'q', name: 'Empty', trackIds: [] })])
    expect(() => c.request({ type: 'playPlaylist', playlistId: 'p' })).toThrow(/no audio files that can be played/)
    expect(() => c.request({ type: 'playPlaylist', playlistId: 'q' })).toThrow(/Empty/)
    expect(() => c.request({ type: 'playPlaylist', playlistId: 'zzz' })).toThrow(/no longer exists/)
  })
  it('single tracks must be audio', () => {
    const { c } = make()
    expect(c.request({ type: 'playTrack', assetId: 2 }).status).toBe('playing')
    expect(() => c.request({ type: 'playTrack', assetId: 4 })).toThrow(/not an audio file/)
    expect(() => c.request({ type: 'playTrack', assetId: 3 })).toThrow()
    expect(() => c.request({ type: 'playTrack', assetId: 99 })).toThrow()
  })
  it('fade out uses the playlist\'s fade time (3 s for a one-off track)', () => {
    const { c } = make()
    c.request({ type: 'playPlaylist', playlistId: 'p' })
    expect(c.request({ type: 'fadeOut' })).toMatchObject({ status: 'fading', fadeOutMs: 5000 })
    c.fromPlayer({ type: 'fadeDone' })
    expect(c.get().status).toBe('stopped')
    c.request({ type: 'playTrack', assetId: 1 })
    expect(c.request({ type: 'fadeOut' }).fadeOutMs).toBe(3000)
  })
  it('only emits when something changed', () => {
    const { c, emitted } = make()
    c.request({ type: 'stop' }) // already stopped
    expect(emitted).toHaveLength(0)
    c.request({ type: 'playTrack', assetId: 1 })
    expect(emitted).toHaveLength(1)
  })
  it('the player may only report, never drive', () => {
    const { c } = make()
    expect(() => c.fromPlayer({ type: 'stop' })).toThrow(/Not permitted/)
    expect(() => c.fromPlayer({ type: 'volume', value: 0 })).toThrow(/Not permitted/)
  })
})
