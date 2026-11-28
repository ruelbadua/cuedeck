import { describe, expect, it } from 'vitest'
import { currentTrack, initialAudio, parseAudioRequest, reduceAudio, shuffled, validAudioPlaylists, type AudioBinState, type AudioCommand } from '../src/shared/audioBin'

const T = (id: number) => ({ id, title: `Track ${id}` })
const tracks = [T(1), T(2), T(3)]
const pl = (o: Partial<{ loop: 'off' | 'one' | 'all'; shuffle: boolean }> = {}) => ({ id: 'p', name: 'Prelude', loop: 'off' as const, shuffle: false, fadeOutSec: 4, ...o })
const run = (cmds: AudioCommand[], from: AudioBinState = initialAudio, rng = () => 0.5) => cmds.reduce((s, c) => reduceAudio(s, c, rng), from)
const play = (o = {}, start = 0): AudioCommand => ({ type: 'playPlaylist', playlist: pl(o), tracks, startIndex: start })

describe('audio bin playback', () => {
  it('plays a playlist from the start index', () => {
    const s = run([play({}, 1)])
    expect(s.status).toBe('playing')
    expect(currentTrack(s)?.id).toBe(2)
  })
  it('an empty playlist does not start and says why', () => {
    const s = run([{ type: 'playPlaylist', playlist: pl(), tracks: [], startIndex: 0 }])
    expect(s.status).toBe('stopped')
    expect(s.error).toMatch(/no audio/)
  })
  it('next moves on, and the last track stops unless looping all', () => {
    expect(currentTrack(run([play(), { type: 'next' }]))?.id).toBe(2)
    expect(run([play({}, 2), { type: 'next' }]).status).toBe('stopped')
    expect(currentTrack(run([play({ loop: 'all' }, 2), { type: 'next' }]))?.id).toBe(1)
  })
  it('ending a track advances; with loop one it restarts the same track', () => {
    expect(currentTrack(run([play(), { type: 'ended' }]))?.id).toBe(2)
    const s = run([play({ loop: 'one' }), { type: 'ended' }])
    expect(currentTrack(s)?.id).toBe(1)
    expect(s.seek?.ms).toBe(0)
  })
  it('previous restarts after 3 s, otherwise goes back; at the start it restarts (or wraps when looping all)', () => {
    const mid = run([play({}, 1), { type: 'report', positionMs: 5000, durationMs: 60000 }])
    expect(currentTrack(reduceAudio(mid, { type: 'previous' }))?.id).toBe(2)
    expect(reduceAudio(mid, { type: 'previous' }).seek?.ms).toBe(0)
    const early = run([play({}, 1), { type: 'report', positionMs: 1000, durationMs: 60000 }])
    expect(currentTrack(reduceAudio(early, { type: 'previous' }))?.id).toBe(1)
    expect(currentTrack(run([play()], initialAudio), )?.id).toBe(1)
    expect(currentTrack(run([play({ loop: 'off' }), { type: 'previous' }]))?.id).toBe(1)
    expect(currentTrack(run([play({ loop: 'all' }), { type: 'previous' }]))?.id).toBe(3)
  })
  it('pause, resume and stop', () => {
    const s = run([play(), { type: 'pause' }])
    expect(s.status).toBe('paused')
    expect(run([{ type: 'resume' }], s).status).toBe('playing')
    const st = run([{ type: 'stop' }], s)
    expect(st.status).toBe('stopped')
    expect(run([{ type: 'resume' }], st).status).toBe('playing') // resumes from the current track
    expect(run([{ type: 'resume' }]).status).toBe('stopped') // nothing loaded: nothing happens
  })
  it('fade out then fadeDone stops; fading from non-playing is ignored; 0 ms stops at once', () => {
    const f = run([play(), { type: 'fadeOut', ms: 4000 }])
    expect(f.status).toBe('fading')
    expect(f.fadeOutMs).toBe(4000)
    expect(run([{ type: 'fadeDone' }], f).status).toBe('stopped')
    expect(run([{ type: 'fadeOut', ms: 4000 }]).status).toBe('stopped')
    expect(run([play(), { type: 'fadeOut', ms: 0 }]).status).toBe('stopped')
    expect(run([{ type: 'pause' }], f).status).toBe('paused') // pausing cancels the fade
  })
  it('shuffle keeps the chosen track first and uses every track once', () => {
    const s = run([play({ shuffle: true }, 2)], initialAudio, () => 0.1)
    expect(s.queue[0].id).toBe(3)
    expect(s.queue.map((t) => t.id).sort()).toEqual([1, 2, 3])
    const arr = shuffled([1, 2, 3, 4, 5], () => 0.3)
    expect([...arr].sort()).toEqual([1, 2, 3, 4, 5])
  })
  it('turning shuffle on keeps the current track playing', () => {
    const s = run([play({}, 1), { type: 'setShuffle', shuffle: true }])
    expect(currentTrack(s)?.id).toBe(2)
    expect(s.index).toBe(0)
    expect(s.queue).toHaveLength(3)
  })
  it('looping all with shuffle does not repeat the track that just finished', () => {
    const s = run([play({ loop: 'all', shuffle: true }, 0)], initialAudio, () => 0)
    const last = s.queue[2]
    const at = run([{ type: 'jump', index: 2 }, { type: 'next' }], s, () => 0)
    expect(at.queue[0].id).not.toBe(last.id)
  })
  it('a track that fails is skipped, but a playlist of broken files stops instead of looping forever', () => {
    const one = run([play(), { type: 'failed', message: 'unsupported' }])
    expect(currentTrack(one)?.id).toBe(2)
    expect(one.error).toMatch(/Track 1/)
    const many = run([play({ loop: 'all' }), { type: 'failed', message: 'x' }, { type: 'failed', message: 'x' }, { type: 'failed', message: 'x' }])
    expect(many.status).toBe('stopped')
    expect(run([{ type: 'playTrack', track: T(9) }, { type: 'failed', message: 'x' }]).status).toBe('stopped')
  })
  it('a good report resets the skip counter; volume is clamped', () => {
    const s = run([play(), { type: 'failed', message: 'x' }, { type: 'report', positionMs: 900, durationMs: 1000 }])
    expect(s.skipped).toBe(0)
    expect(run([{ type: 'volume', value: 7 }]).volume).toBe(1)
    expect(run([{ type: 'volume', value: -1 }]).volume).toBe(0)
  })
  it('seek increments a token so repeated seeks to the same time still happen', () => {
    const a = run([play(), { type: 'seek', ms: 5000 }])
    const b = reduceAudio(a, { type: 'seek', ms: 5000 })
    expect(b.seek!.token).toBe(a.seek!.token + 1)
  })
})

describe('audio validation', () => {
  it('validates playlists', () => {
    const ok = { id: 'a', name: 'A', trackIds: [1, 2], loop: 'all', shuffle: false, fadeOutSec: 3 }
    expect(validAudioPlaylists([ok])).toBe(true)
    expect(validAudioPlaylists([ok, ok])).toBe(false) // duplicate id
    expect(validAudioPlaylists([{ ...ok, trackIds: [0] }])).toBe(false)
    expect(validAudioPlaylists([{ ...ok, loop: 'forever' }])).toBe(false)
    expect(validAudioPlaylists([{ ...ok, fadeOutSec: 99 }])).toBe(false)
  })
  it('parses requests strictly', () => {
    expect(parseAudioRequest({ type: 'playPlaylist', playlistId: 'a' })).toEqual({ type: 'playPlaylist', playlistId: 'a' })
    expect(parseAudioRequest({ type: 'playPlaylist', playlistId: '' })).toBeNull()
    expect(parseAudioRequest({ type: 'volume', value: 2 })).toBeNull()
    expect(parseAudioRequest({ type: 'explode' })).toBeNull()
    expect(parseAudioRequest({ type: 'playTrack', assetId: 1.5 })).toBeNull()
  })
})

import { parseAudioPlayerReport } from '../src/shared/audioBin'
describe('player reports', () => {
  it('accepts only what a player can honestly report', () => {
    expect(parseAudioPlayerReport({ type: 'report', positionMs: 10, durationMs: 100 })).toEqual({ type: 'report', positionMs: 10, durationMs: 100 })
    expect(parseAudioPlayerReport({ type: 'ended' })).toEqual({ type: 'ended' })
    expect(parseAudioPlayerReport({ type: 'failed', message: 'x'.repeat(500) })).toMatchObject({ type: 'failed' })
    expect(parseAudioPlayerReport({ type: 'report', positionMs: -1, durationMs: 1 })).toBeNull()
    expect(parseAudioPlayerReport({ type: 'stop' })).toBeNull()
    expect(parseAudioPlayerReport({ type: 'volume', value: 1 })).toBeNull()
  })
})
