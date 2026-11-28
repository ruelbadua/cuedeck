import { describe, expect, it } from 'vitest'
import { createSong, getSong } from '../src/main/songRepo'
import { addItem, createPlaylist, updateItem } from '../src/main/playlistRepo'
import { parseItemPatch } from '../src/shared/validate'
import { song, testDb } from './helpers'

const motion = { assetId: 0, kind: 'motion' as const, motion: 'aurora', dim: 20, fit: 'cover' as const }

describe('one background for several service items', () => {
  it('validates the background patch', () => {
    expect(parseItemPatch({ background: motion })).toEqual({ ok: true, value: { background: motion } })
    expect(parseItemPatch({ background: null }).ok).toBe(true)
    expect(parseItemPatch({ background: { kind: 'video' } }).ok).toBe(false)
  })
  it('sets it on a song for this service only, and takes it away again', () => {
    const db = testDb()
    const s = createSong(db, song())
    const p = createPlaylist(db, { name: 'P', eventName: '', serviceDate: null, isTemplate: false })
    const item = addItem(db, p.id, { type: 'song', songId: s.id }).items[0]
    let it = updateItem(db, p.id, item.id, { background: motion }).items[0]
    expect(it.slides.every((x) => x.media && x.media.kind === 'motion')).toBe(true)
    expect(it.serviceBackground).toEqual(motion)
    expect(getSong(db, s.id)!.backgroundMedia).toBeNull() // the library song is not changed
    it = updateItem(db, p.id, item.id, { transpose: 2 }).items[0]
    expect(it.serviceBackground).toEqual(motion) // other per-service settings keep it
    it = updateItem(db, p.id, item.id, { background: null }).items[0]
    expect(it.serviceBackground).toBeUndefined()
  })
  it('sets it on a text slide', () => {
    const db = testDb()
    const p = createPlaylist(db, { name: 'P', eventName: '', serviceDate: null, isTemplate: false })
    const item = addItem(db, p.id, { type: 'slide', title: 'Welcome', text: 'Welcome', background: '#112233' }).items[0]
    const it = updateItem(db, p.id, item.id, { background: motion }).items[0]
    expect(it.slides[0].media).toEqual(motion)
    expect(it.custom?.title).toBe('Welcome')
  })
})

import { isRich, parseRich, plainText, toMarkup } from '../src/shared/richText'
import { extraTextCss, parseFormatPatch, textBox, DEFAULT_FORMAT } from '../src/shared/format'
import { elementsText } from '../src/shared/slideElements'
import { outputPage } from '../src/main/web/pages'

describe('formatting inside a text box', () => {
  it('reads bold, italic, colour and highlight on parts of the text', () => {
    expect(parseRich('Jesus <b>is</b> <color #ff0000>Lord</color>')).toEqual([{ text: 'Jesus ' }, { text: 'is', b: true }, { text: ' ' }, { text: 'Lord', color: '#ff0000' }])
    expect(parseRich('<b><i>both</i></b>')).toEqual([{ text: 'both', b: true, i: true }])
    expect(parseRich('<mark #FACC15>hi</mark>')).toEqual([{ text: 'hi', mark: '#facc15' }])
  })
  it('keeps anything that is not valid markup as words', () => {
    expect(plainText('1 < 2 and <script>x</script>')).toBe('1 < 2 and <script>x</script>')
    expect(plainText('<color red>x</color>')).toBe('<color red>x</color>')
    expect(plainText('a </b> c')).toBe('a </b> c')
    expect(isRich('plain')).toBe(false)
  })
  it('writes runs back the same way every time', () => {
    const m = '<color #ff0000><b>Lord</b></color> of all'
    expect(toMarkup(parseRich(m))).toBe(m)
  })
  it('gives the stage display and search the words without tags', () => {
    expect(elementsText([{ id: 'a', kind: 'text', x: 0, y: 0, w: 10, h: 10, text: 'He <b>lives</b>', format: null, assetId: null, fit: 'cover' }])).toBe('He lives')
  })
})

describe('more text styling', () => {
  it('validates the new fields', () => {
    expect(parseFormatPatch({ italic: true, underline: true, strike: false, letterSpacing: 8, caps: 'upper', boxColor: '#000000', boxOpacity: 60, boxRadius: 20, boxPad: 30, boxStyle: 'lines', weight: 800 })).not.toBeNull()
    expect(parseFormatPatch({ boxColor: 'red' })).toBeNull()
    expect(parseFormatPatch({ weight: 950 })).toBeNull()
    expect(parseFormatPatch({ caps: 'shout' })).toBeNull()
  })
  it('turns them into CSS', () => {
    expect(extraTextCss({ ...DEFAULT_FORMAT, italic: true, underline: true, strike: true, letterSpacing: 10, caps: 'title' }))
      .toEqual({ fontStyle: 'italic', textDecoration: 'underline line-through', letterSpacing: '0.1em', textTransform: 'capitalize' })
    expect(textBox({ ...DEFAULT_FORMAT, boxColor: '#ff0000', boxOpacity: 50 })).toMatchObject({ style: 'block', background: 'rgba(255,0,0,0.5)' })
    expect(textBox({ ...DEFAULT_FORMAT, boxColor: '' })).toBeNull()
  })
  it('the browser-source page carries the same markup reader', () => {
    const html = outputPage('n')
    expect(html).toContain('var parseRich=')
    expect(html).toContain('function words(')
  })
})

import { familiesFromWindowsName, parseFcList, parseWindowsFontRegistry } from '../src/shared/fontList'

describe('installed fonts', () => {
  it('reads font families from the Windows registry list', () => {
    const out = 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts\r\n    Arial (TrueType)    REG_SZ    arial.ttf\r\n    Arial Bold Italic (TrueType)    REG_SZ    arialbi.ttf\r\n    Bernard MT Condensed (TrueType)    REG_SZ    BERNHC.TTF\r\n    Cambria & Cambria Math (TrueType)    REG_SZ    cambria.ttc\r\n    Segoe UI Semibold (TrueType)    REG_SZ    seguisb.ttf\r\n'
    expect(parseWindowsFontRegistry(out)).toEqual(['Arial', 'Bernard MT Condensed', 'Cambria', 'Cambria Math', 'Segoe UI'])
    expect(familiesFromWindowsName('Bodoni MT Poster Compressed (TrueType)')).toEqual(['Bodoni MT Poster Compressed'])
  })
  it('reads fontconfig output and drops unsafe names', () => {
    expect(parseFcList('DejaVu Sans,DejaVu Sans Condensed\nNoto Serif\nBad"Font\n')).toEqual(['DejaVu Sans', 'Noto Serif'])
  })
})

import { embedUrl } from '../src/shared/web'
import { allTimers, COUNTDOWN_TIMER } from '../src/shared/overlays'
import { browserProps } from '../src/shared/browserOutput'
import { DEFAULT_COUNTDOWN, isPropDef } from '../src/shared/validate'
import { initialOverlay } from '../src/shared/overlays'

describe('web content links', () => {
  it('turns share links into embeddable players', () => {
    expect(embedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30')).toBe('https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&modestbranding=1&playsinline=1&start=30')
    expect(embedUrl('https://youtu.be/dQw4w9WgXcQ')).toContain('/embed/dQw4w9WgXcQ')
    expect(embedUrl('https://www.youtube.com/shorts/abcdefghijk')).toContain('/embed/abcdefghijk')
    expect(embedUrl('https://vimeo.com/123456')).toBe('https://player.vimeo.com/video/123456?autoplay=1')
    expect(embedUrl('https://www.figma.com/design/AbC/My-file')).toBe(`https://www.figma.com/embed?embed_host=shepherd&url=${encodeURIComponent('https://www.figma.com/design/AbC/My-file')}`)
    expect(embedUrl('https://www.canva.com/design/DAF1/abc/edit')).toBe('https://www.canva.com/design/DAF1/abc/view?embed')
    expect(embedUrl('https://docs.google.com/presentation/d/1xYz/edit#slide=id.p')).toBe('https://docs.google.com/presentation/d/1xYz/embed?start=false&loop=false&delayms=3000')
    expect(embedUrl('https://example.org/page')).toBe('https://example.org/page')
  })
})

describe('one list of timers', () => {
  it('puts the Countdown screen timer first, linked to the countdown settings', () => {
    const list = allTimers({ countdown: { ...DEFAULT_COUNTDOWN, durationSec: 600 }, timers: [{ id: 't1', name: 'Sermon', kind: 'countdown', durationSec: 1800, toTime: '10:00', overrun: 'stop' }] })
    expect(list.map((t) => t.id)).toEqual([COUNTDOWN_TIMER, 't1'])
    expect(list[0].durationSec).toBe(600)
  })
})

describe('lower thirds and scoreboards', () => {
  const sb = { id: 'sb', name: 'Scoreboard', kind: 'scoreboard' as const, assetId: null, text: '', timerId: COUNTDOWN_TIMER, x: 20, y: 3, w: 60, h: 14, opacity: 100, color: '#ffffff', fontScale: 70, teams: [{ name: 'Home', score: 3, color: '#3aa6ff' }, { name: 'Away', score: 1, color: '#f43f5e' }], period: 'Q2', accent: '#facc15' }
  const lt = { ...sb, id: 'lt', name: 'Speaker', kind: 'lowerThird' as const, text: 'Jane Doe', text2: 'Guest speaker', teams: undefined, period: undefined }
  it('validates them', () => {
    expect(isPropDef(sb)).toBe(true)
    expect(isPropDef(lt)).toBe(true)
    expect(isPropDef({ ...sb, teams: [{ name: 'x', score: 1.5, color: '#fff000' }] })).toBe(false)
  })
  it('sends showing props to browser sources with the clock worked out', () => {
    const overlay = { ...initialOverlay, props: ['sb', 'lt'] }
    const out = browserProps(overlay, [sb, lt], allTimers({ countdown: DEFAULT_COUNTDOWN, timers: [] }), 0)
    expect(out.map((p) => p.kind)).toEqual(['scoreboard', 'lowerThird'])
    expect(out[0]).toMatchObject({ clock: '5:00', period: 'Q2', teams: sb.teams })
    expect(out[1]).toMatchObject({ text: 'Jane Doe', text2: 'Guest speaker' })
    expect(browserProps({ ...initialOverlay, props: [] }, [sb], [], 0)).toEqual([])
  })
})

import { DEFAULT_REMOTE_DESIGN, fullDesign, isRemoteDesign, remoteDesignCss } from '../src/shared/remoteDesign'
import { remotePage } from '../src/main/web/pages'
import { parseWebControl } from '../src/shared/webControl'
import { validateSetting as vs } from '../src/shared/validate'

describe('phone remote design', () => {
  it('validates designs and fills in new sections', () => {
    expect(isRemoteDesign(DEFAULT_REMOTE_DESIGN)).toBe(true)
    expect(vs('remoteDesign', { ...DEFAULT_REMOTE_DESIGN, accent: 'red' }).ok).toBe(false)
    expect(isRemoteDesign({ ...DEFAULT_REMOTE_DESIGN, title: '<script>' })).toBe(false)
    expect(isRemoteDesign({ ...DEFAULT_REMOTE_DESIGN, sections: [{ id: 'live', show: true }, { id: 'live', show: false }] })).toBe(false)
    const partial = { ...DEFAULT_REMOTE_DESIGN, sections: [{ id: 'chat' as const, show: false }] }
    const full = fullDesign(partial)
    expect(full.sections[0]).toEqual({ id: 'chat', show: false })
    expect(full.sections).toHaveLength(DEFAULT_REMOTE_DESIGN.sections.length)
  })
  it('puts the design into the real phone page', () => {
    const d = { ...DEFAULT_REMOTE_DESIGN, theme: 'light' as const, accent: '#ff6600', title: 'Grace Remote' }
    const html = remotePage('n', 'Church', d)
    expect(html).toContain('button.go{background:#ff6600')
    expect(html).toContain('<h1>Grace Remote</h1>')
    expect(html).toContain('data-sec="chat"')
    expect(html).toContain('var PREVIEW=null')
    expect(remoteDesignCss(d)).toContain('#f3f5f8')
  })
  it('keeps preview data from breaking out of the script', () => {
    const html = remotePage('n', 'Church', undefined, { state: { x: '</script><script>alert(1)</script>' }, outline: { rev: 0, slides: [] }, screen: 'app' })
    expect(html).not.toContain('</script><script>alert(1)')
  })
})

describe('web page controls', () => {
  it('accepts only known commands', () => {
    expect(parseWebControl({ type: 'click', x: 0.5, y: 0.2 })).toEqual({ type: 'click', x: 0.5, y: 0.2 })
    expect(parseWebControl({ type: 'click', x: 2, y: 0 })).toBeNull()
    expect(parseWebControl({ type: 'key', key: 'ArrowRight' })).toEqual({ type: 'key', key: 'ArrowRight' })
    expect(parseWebControl({ type: 'key', key: 'F12' })).toBeNull()
    expect(parseWebControl({ type: 'mute', muted: true })).toEqual({ type: 'mute', muted: true })
    expect(parseWebControl({ type: 'eval', code: 'x' })).toBeNull()
  })
})

import { createPresentation } from '../src/main/presentationRepo'
import { parseNewItem, isStageLayout } from '../src/shared/validate'
import { BUILTIN_LAYOUTS, frameCaption, SAMPLE_FEED } from '../src/shared/stage'
import { buildStagePayload } from '../src/shared/stagePayload'
import { DEFAULT_FORMAT as DF } from '../src/shared/format'

describe('sending presentation slides to a playlist', () => {
  it('adds only the chosen slides, still linked to the presentation', () => {
    const db = testDb()
    const slide = (id: string, name: string) => ({ id, name, background: null, media: null, playback: null, notes: '', elements: [{ id: `e${id}`, kind: 'text' as const, x: 0, y: 0, w: 100, h: 100, text: name, format: null, assetId: null, fit: 'cover' as const }] })
    const pres = createPresentation(db, { title: 'Sermon', category: 'sermon', isTemplate: false, background: 'transparent', backgroundMedia: null, format: DF, slides: [slide('a', 'Point 1'), slide('b', 'Point 2'), slide('c', 'Point 3')] })
    const p = createPlaylist(db, { name: 'Sunday', eventName: '', serviceDate: null, isTemplate: false })
    expect(parseNewItem({ type: 'presentation', presentationId: pres.id, slides: [1] }).ok).toBe(true)
    expect(parseNewItem({ type: 'presentation', presentationId: pres.id, slides: [1, 1] }).ok).toBe(false)
    const one = addItem(db, p.id, { type: 'presentation', presentationId: pres.id, slides: [1] }).items[0]
    expect(one.title).toBe('Sermon: Point 2')
    expect(one.slides.map((s) => s.label)).toEqual(['Point 2'])
    const two = addItem(db, p.id, { type: 'presentation', presentationId: pres.id, slides: [2, 0] }).items[1]
    expect(two.slides.map((s) => s.label)).toEqual(['Point 3', 'Point 1'])
    expect(addItem(db, p.id, { type: 'presentation', presentationId: pres.id }).items[2].slides).toHaveLength(3)
  })
})

describe('framed stage layouts', () => {
  it('ships valid framed layouts with captions', () => {
    const framed = BUILTIN_LAYOUTS.find((l) => l.id === 'builtin:framed')!
    expect(framed.elements.every((e) => e.frame)).toBe(true)
    expect(framed.elements.map(frameCaption)).toEqual(['CURRENT SLIDE', 'NEXT SLIDE', 'STAGE MESSAGE', 'CLOCK', 'TIME REMAINING'])
    expect(isStageLayout({ ...framed, id: 'mine' })).toBe(true)
    expect(isStageLayout({ ...framed, id: 'mine', elements: [{ ...framed.elements[0], caption: '<b>' }] })).toBe(false)
  })
  it('gives tablets the frame, and an empty framed message box', () => {
    const framed = BUILTIN_LAYOUTS.find((l) => l.id === 'builtin:framed')!
    const pay = buildStagePayload(SAMPLE_FEED, framed, initialOverlay, [], 0)
    expect(pay.items[0].frame).toEqual({ color: '#d8dce4', caption: 'CURRENT SLIDE' })
    expect(pay.items.find((i) => i.kind === 'message')?.fill).toBe('')
  })
})

describe('controlling a live web page without a pointer on the audience screen', () => {
  it('a click leaves the page by default; Alt+click can keep pointing (menus that open on hover)', () => {
    expect(parseWebControl({ type: 'click', x: 0.5, y: 0.5 })).toEqual({ type: 'click', x: 0.5, y: 0.5 })
    expect(parseWebControl({ type: 'click', x: 0.5, y: 0.5, keepHover: true })).toEqual({ type: 'click', x: 0.5, y: 0.5, keepHover: true })
    expect(parseWebControl({ type: 'click', x: 0.5, y: 0.5, keepHover: 'yes' })).toEqual({ type: 'click', x: 0.5, y: 0.5 })
    expect(parseWebControl({ type: 'wheel', x: 0.5, y: 0.5, dy: 300, keepHover: true })).toEqual({ type: 'wheel', x: 0.5, y: 0.5, dy: 300, keepHover: true })
  })
})
