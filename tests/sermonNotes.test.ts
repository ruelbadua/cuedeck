import { describe, expect, it } from 'vitest'
import { createPlaylist, deletePlaylist, duplicatePlaylist } from '../src/main/playlistRepo'
import { getSermon, saveSermon } from '../src/main/sermonRepo'
import { parseSermonInput, sermonHtml, sermonPages, stageText } from '../src/shared/sermonNotes'
import { buildStagePayload } from '../src/shared/stagePayload'
import { BUILTIN_LAYOUTS, SAMPLE_FEED } from '../src/shared/stage'
import { initialOverlay } from '../src/shared/overlays'
import { parseRemoteCommand } from '../src/shared/remote'
import { parseStageFeed } from '../src/shared/validate'
import { sermonFeed } from '../src/renderer/src/operator/sermonStore'
import { testDb } from './helpers'

const body = '# Opening\n- Welcome\n- Read **Psalm 23**\n---\n# The Lord is my shepherd\nHe knows us by name\n---\n\n---\nClosing prayer'

describe('sermon notes', () => {
  it('splits pages on --- lines, skipping empty ones, and turns the formatting into stage text', () => {
    expect(sermonPages(body)).toHaveLength(3)
    expect(stageText(sermonPages(body)[0])).toBe('Opening\n• Welcome\n• Read Psalm 23')
    expect(sermonPages('')).toEqual([''])
  })
  it('are kept per service, copied with the service, and removed with it', () => {
    const db = testDb()
    const pl = createPlaylist(db, { name: 'Sunday', eventName: '', serviceDate: null, isTemplate: false })
    expect(getSermon(db, pl.id).body).toBe('')
    saveSermon(db, pl.id, 'Hope', body)
    saveSermon(db, pl.id, 'Hope that holds', body)
    expect(getSermon(db, pl.id)).toMatchObject({ title: 'Hope that holds', body })
    const copy = duplicatePlaylist(db, pl.id, { asTemplate: true })
    expect(getSermon(db, copy.id).title).toBe('Hope that holds')
    expect(() => saveSermon(db, 9999, 'x', 'y')).toThrow(/no longer exists/)
    deletePlaylist(db, pl.id)
    expect(getSermon(db, pl.id).title).toBe('Hope that holds') // moved to Deleted, notes kept for a restore
  })
  it('reach the stage display only while showing, with the page number', () => {
    const f = sermonFeed({ title: 'Hope', body, page: 1, onStage: true })
    expect(f).toEqual({ sermon: 'The Lord is my shepherd\nHe knows us by name', sermonPage: 'Hope · 2 / 3' })
    expect(sermonFeed({ title: 'Hope', body, page: 1, onStage: false })).toEqual({})
    const feed = parseStageFeed({ ...SAMPLE_FEED, ...f })!
    expect(feed.sermon).toContain('shepherd')
    const layout = BUILTIN_LAYOUTS.find((l) => l.id === 'builtin:sermon')!
    const p = buildStagePayload(feed, layout, initialOverlay, [], 0)
    const box = p.items.find((e) => e.kind === 'sermon')!
    expect(box.text).toContain('He knows us by name')
    expect(box.caption).toBe('SERMON NOTES · Hope · 2 / 3')
  })
  it('the phone turns pages, and the printed page escapes the text', () => {
    expect(parseRemoteCommand({ type: 'sermon', op: 'next' })).toEqual({ type: 'sermon', op: 'next' })
    expect(parseRemoteCommand({ type: 'sermon', op: 'jump' })).toBeNull()
    const html = sermonHtml({ title: '<script>', body: '# Point\n- **Bold** <b>x</b>\n---\nNext' }, 'Sunday · 2026-11-29')
    expect(html).not.toContain('<script>')
    expect(html).toContain('<h2>Point</h2>')
    expect(html).toContain('<li><b>Bold</b> &lt;b&gt;x&lt;/b&gt;</li>')
    expect(html.match(/<section>/g)).toHaveLength(2)
    expect(parseSermonInput({ title: 'x', body: 'y'.repeat(50001) })).toBeNull()
  })
})
