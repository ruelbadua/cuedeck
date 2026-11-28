import { describe, expect, it } from 'vitest'
import { addTracks, cleanGenre, genreNames, groupByGenre, setGenres, validAudioGenres, type AudioPlaylist } from '../src/shared/audioBin'
import { autoSlideColor, sectionColor, textColor } from '../src/shared/slideColors'
import { confirmParts } from '../src/shared/confirmText'
import { inFinalSeconds, ringFraction, COUNTDOWN_FX } from '../src/shared/countdownFx'
import { COUNTDOWN_ANIMATIONS, DEFAULT_COUNTDOWN, isCountdown, validateSetting } from '../src/shared/validate'

describe('audio genres', () => {
  it('validates the genre map', () => {
    expect(validAudioGenres({ '12': 'Worship' })).toBe(true)
    expect(validAudioGenres({ abc: 'Worship' })).toBe(false)
    expect(validAudioGenres({ '1': '' })).toBe(false)
    expect(validAudioGenres({ '1': ' padded' })).toBe(false)
    expect(validAudioGenres([])).toBe(false)
    expect(validateSetting('audioGenres', { '3': 'Hymns' }).ok).toBe(true)
  })
  it('sets, clears and tidies genres', () => {
    let g = setGenres({}, [1, 2], '  Christmas   carols ')
    expect(g).toEqual({ '1': 'Christmas carols', '2': 'Christmas carols' })
    g = setGenres(g, [2], '')
    expect(g).toEqual({ '1': 'Christmas carols' })
    expect(cleanGenre('x'.repeat(60)).length).toBe(40)
  })
  it('groups by genre alphabetically with the ungenred last', () => {
    const items = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]
    const groups = groupByGenre(items, { '1': 'worship', '3': 'Instrumental', '4': 'worship' })
    expect(groups.map((x) => [x.genre, x.items.map((i) => i.id)])).toEqual([['Instrumental', [3]], ['worship', [1, 4]], ['', [2]]])
    expect(genreNames({ '1': 'b', '2': 'A', '3': 'b' })).toEqual(['A', 'b'])
  })
  it('adds picked tracks to a playlist once each', () => {
    const p: AudioPlaylist = { id: 'a', name: 'Pre-service', trackIds: [5], loop: 'all', shuffle: false, fadeOutSec: 4 }
    const r = addTracks(p, [5, 6, 7, 6])
    expect(r.playlist.trackIds).toEqual([5, 6, 7])
    expect(r.added).toBe(2)
  })
})

describe('automatic slide colours', () => {
  it('gives each kind of song section a fixed colour and verses distinct ones', () => {
    expect(sectionColor('chorus', 'Chorus')).toBe('red')
    expect(sectionColor('verse', 'Verse 1')).toBe('green')
    const verses = [1, 2, 3, 4, 5, 6].map((n) => sectionColor('verse', `Verse ${n}`))
    expect(new Set(verses).size).toBe(6)
    expect(verses).not.toContain('red')
    expect(sectionColor('verse', 'Verse 2')).toBe(sectionColor('verse', 'verse 2'))
    expect(sectionColor('custom', '')).toBeNull()
    expect(sectionColor('custom', 'Spoken word')).toBe(textColor('spoken  WORD'))
  })
  it('colours grouped slides by group and others by position', () => {
    expect(autoSlideColor({ group: 'Welcome', index: 0 })).toBe(autoSlideColor({ group: 'welcome', index: 5 }))
    const run = [0, 1, 2, 3, 4, 5, 6].map((i) => autoSlideColor({ index: i }))
    expect(new Set(run).size).toBe(7)
    for (let i = 1; i < 20; i++) expect(autoSlideColor({ index: i })).not.toBe(autoSlideColor({ index: i - 1 }))
  })
})

describe('confirmation dialogs', () => {
  it('splits a question into a title, detail and action button', () => {
    expect(confirmParts('Clear everything from the audience screen? The text, background and anything else on air go blank.'))
      .toEqual({ title: 'Clear everything from the audience screen?', detail: 'The text, background and anything else on air go blank.', ok: 'Clear', danger: true })
    expect(confirmParts('Move “Sunday” to Deleted playlists? You can restore it later.')).toMatchObject({ ok: 'Move to Deleted', danger: true })
    expect(confirmParts('Make a new PIN? Every phone will have to sign in again.')).toMatchObject({ ok: 'Make a new one', danger: false })
    expect(confirmParts('Give every slide in this song this slide’s background?')).toMatchObject({ ok: 'Give', danger: false, detail: '' })
    expect(confirmParts('Permanently delete 2 files that no song uses?\n\na.mp3\nb.mp3')).toMatchObject({ ok: 'Delete for good', danger: true })
  })
})

describe('countdown animations', () => {
  it('accepts countdowns saved before animations and motion backgrounds existed', () => {
    const { bgMotion: _m, animation: _a, finalAlert: _f, ...old } = DEFAULT_COUNTDOWN
    expect(isCountdown(old)).toBe(true)
    expect(isCountdown({ ...DEFAULT_COUNTDOWN, animation: 'heartbeat', bgMotion: 'aurora', finalAlert: true })).toBe(true)
    expect(isCountdown({ ...DEFAULT_COUNTDOWN, animation: 'spin' })).toBe(false)
    expect(isCountdown({ ...DEFAULT_COUNTDOWN, bgMotion: 'no-such-loop' })).toBe(false)
  })
  it('offers every animation in the editor', () => {
    expect(COUNTDOWN_FX.map((f) => f.id).sort()).toEqual([...COUNTDOWN_ANIMATIONS].sort())
  })
  it('works out how much of the ring is left', () => {
    expect(ringFraction('duration', 150_000, 300, 0)).toBe(0.5)
    expect(ringFraction('duration', -5000, 300, 0)).toBe(0)
    expect(ringFraction('clock', 0, 300, 30_000)).toBe(0.5)
    expect(inFinalSeconds('duration', 9000)).toBe(true)
    expect(inFinalSeconds('duration', 0)).toBe(false)
    expect(inFinalSeconds('clock', 5000)).toBe(false)
  })
})
