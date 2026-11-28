import { describe, expect, it } from 'vitest'
import { currentTrack, forgetTracks, initialAudio, isAudioPlaylist, moveTrack, parseAudioRequest, reduceAudio, removeTracks, type AudioPlaylist } from '../src/shared/audioBin'
import { trashNote } from '../src/shared/organize'

const p = (id: string, trackIds: number[]): AudioPlaylist => ({ id, name: id, trackIds, loop: 'all', shuffle: false, fadeOutSec: 4 })

describe('managing background music', () => {
  it('removes tracks from a playlist, and deleted files from every playlist', () => {
    expect(removeTracks(p('a', [1, 2, 1, 3]), [1]).trackIds).toEqual([2, 3])
    const lists = [p('a', [1, 2]), p('b', [3])]
    const after = forgetTracks(lists, [2])
    expect(after[0].trackIds).toEqual([1]); expect(after[1]).toBe(lists[1])
    expect(isAudioPlaylist(after[0])).toBe(true)
  })
  it('moves a track up and down, and ignores moves past the ends', () => {
    expect(moveTrack(p('a', [1, 2, 3]), 2, -1).trackIds).toEqual([1, 3, 2])
    const same = p('a', [1, 2])
    expect(moveTrack(same, 0, -1)).toBe(same)
  })
})

describe('the warning on a deleted service item names what it is', () => {
  it('song, presentation, media file', () => {
    expect(trashNote('song')).toMatch(/^This song is in Deleted songs/)
    expect(trashNote('presentation')).toMatch(/^This presentation is in Deleted presentations/)
    expect(trashNote('media')).toMatch(/^This file is in the media library/)
    expect(trashNote('presentation')).not.toMatch(/song/)
  })
})

describe('editing the queue while it plays', () => {
  const T = (id: number) => ({ id, title: `T${id}` })
  const playing = (ids: number[], index: number) => ({ ...initialAudio, queue: ids.map(T), index, status: 'playing' as const, trackToken: 1 })
  it('adds to the end, or starts the music when nothing was queued', () => {
    const s = reduceAudio(initialAudio, { type: 'enqueue', tracks: [T(1), T(2)] })
    expect([s.status, s.index, s.queue.map((t) => t.id)]).toEqual(['playing', 0, [1, 2]])
    const more = reduceAudio(s, { type: 'enqueue', tracks: [T(3)] })
    expect([more.index, more.trackToken, more.queue.map((t) => t.id)]).toEqual([0, s.trackToken, [1, 2, 3]]) // keeps playing
  })
  it('takes a track out and keeps the right one playing', () => {
    expect(reduceAudio(playing([1, 2, 3], 1), { type: 'removeAt', index: 0 })).toMatchObject({ index: 0, status: 'playing' })
    const cur = reduceAudio(playing([1, 2, 3], 1), { type: 'removeAt', index: 1 })
    expect([cur.queue.map((t) => t.id), cur.index, currentTrack(cur)?.id, cur.trackToken]).toEqual([[1, 3], 1, 3, 2]) // the next starts
    expect(reduceAudio(playing([1, 2], 1), { type: 'removeAt', index: 1 })).toMatchObject({ status: 'stopped', index: 0 })
    expect(reduceAudio(playing([1], 0), { type: 'removeAt', index: 0 })).toMatchObject({ status: 'stopped', index: -1, queue: [] })
  })
  it('moves a track and follows the one playing', () => {
    const a = reduceAudio(playing([1, 2, 3, 4], 1), { type: 'moveTo', from: 1, to: 3 })
    expect([a.queue.map((t) => t.id), currentTrack(a)?.id]).toEqual([[1, 3, 4, 2], 2])
    const b = reduceAudio(playing([1, 2, 3, 4], 1), { type: 'moveTo', from: 3, to: 0 })
    expect([b.queue.map((t) => t.id), currentTrack(b)?.id]).toEqual([[4, 1, 2, 3], 2])
  })
  it('clears the queue, and checks requests from phones', () => {
    expect(reduceAudio(playing([1, 2], 0), { type: 'clear' })).toMatchObject({ status: 'stopped', queue: [], index: -1 })
    expect(parseAudioRequest({ type: 'enqueue', assetIds: [3, 4] })).toEqual({ type: 'enqueue', assetIds: [3, 4] })
    expect(parseAudioRequest({ type: 'enqueue', assetIds: ['x'] })).toBeNull()
    expect(parseAudioRequest({ type: 'moveTo', from: 0, to: 2 })).toEqual({ type: 'moveTo', from: 0, to: 2 })
    expect(parseAudioRequest({ type: 'removeAt', index: -1 })).toBeNull()
  })
})
