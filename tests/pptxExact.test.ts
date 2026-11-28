import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, promises as fs, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { createPictureDeck, importPptx, importSlidePictures, readDeckFile } from '../src/main/pptxImport'
import { ensureDirs, importFile } from '../src/main/mediaFiles'
import { listAssets, ownerOf } from '../src/main/mediaRepo'
import { getPresentation, listPresentations } from '../src/main/presentationRepo'
import { findSoffice, POWERPOINT_EXPORT_PS1, renderWithLibreOffice } from '../src/main/slideRender'
import { parsePptxOptions, pictureDeckInput } from '../src/shared/importSlides'
import { parsePresentationInput } from '../src/shared/validate'
import { testDb } from './helpers'
import type { PresSlide } from '../src/shared/types'

const FIXTURE = join(__dirname, 'fixtures', 'two-slides.pptx')
const PNG = (n: number) => Uint8Array.from(Buffer.from(['iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='][n], 'base64'))
const cleanup: string[] = []
const bg = (s: PresSlide) => (s.media === 'none' ? null : s.media)
afterEach(() => { for (const d of cleanup.splice(0)) rmSync(d, { recursive: true, force: true }) })

const meta = [
  { name: 'Mountain', notes: 'Welcome everyone', advanceSec: null, transition: { type: 'dissolve' as const, durationMs: 2000 } },
  { name: 'Desert', notes: '', advanceSec: 5, transition: null }
]

describe('import options', () => {
  it('defaults to an exact copy with quick transitions', () => {
    expect(parsePptxOptions(undefined)).toEqual({ look: 'exact', transitions: 'app' })
    expect(parsePptxOptions({ look: 'editable', transitions: 'powerpoint' })).toEqual({ look: 'editable', transitions: 'powerpoint' })
    expect(parsePptxOptions({ look: 'x', transitions: 7 })).toEqual({ look: 'exact', transitions: 'app' })
  })
})

describe('a deck of exact slide pictures', () => {
  let n = 0
  const id = () => `s${++n}`
  it('puts one picture on each slide, keeps names, notes and timing, and is marked as PowerPoint', () => {
    const input = pictureDeckInput('Landscapes', meta, [11, 12], { look: 'exact', transitions: 'app' }, id)
    expect(input.category).toBe('powerpoint')
    expect(input.slides.map((s) => [s.name, s.notes, s.advanceSec, bg(s)?.assetId, bg(s)?.fit, s.elements.length])).toEqual([['Mountain', 'Welcome everyone', null, 11, 'contain', 0], ['Desert', '', 5, 12, 'contain', 0]])
    expect(input.slides.every((s) => s.transition === null)).toBe(true) // quick: the app's own transition
    expect(parsePresentationInput(input).ok).toBe(true)
  })
  it('keeps PowerPoint transitions only when asked', () => {
    const input = pictureDeckInput('L', meta, [11, 12], { look: 'exact', transitions: 'powerpoint' }, id)
    expect(input.slides[0].transition).toEqual({ type: 'dissolve', durationMs: 2000 })
  })
  it('uses the pictures alone when their number differs from the slides read', () => {
    const input = pictureDeckInput('L', meta, [11, 12, 13], { look: 'exact', transitions: 'powerpoint' }, id)
    expect(input.slides.map((s) => s.name)).toEqual(['Slide 1', 'Slide 2', 'Slide 3'])
    expect(input.slides.every((s) => s.notes === '' && s.transition === null)).toBe(true)
  })
})

describe('saving an exact import', () => {
  it('stores the pictures in the media library and creates a PowerPoint presentation', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'exact-')); cleanup.push(tmp)
    const db = testDb(); const dirs = await ensureDirs(join(tmp, 'media'))
    const { deck } = await readDeckFile(FIXTURE)
    expect(deck.slides).toHaveLength(2)
    const pics = [0, 1].map((i) => join(tmp, `slide000${i + 1}.png`))
    await Promise.all(pics.map((p, i) => fs.writeFile(p, PNG(i))))
    const r = await importSlidePictures(db, dirs, deck, pics, { look: 'exact', transitions: 'app' })
    expect(r).toMatchObject({ slides: 2, pictures: 2, warnings: [] })
    const p = getPresentation(db, r.presentationId)!
    expect(p.category).toBe('powerpoint')
    expect(p.slides.every((s) => bg(s)?.kind === 'image' && s.elements.length === 0)).toBe(true)
    expect(listPresentations(db, { query: '', templates: false, trashed: false }).find((x) => x.id === r.presentationId)?.category).toBe('powerpoint')
    expect(() => createPictureDeck(db, deck, [], { look: 'exact', transitions: 'app' })).toThrow(/No slides/)
    // The slide pictures stay with the presentation: the media library does not list them…
    expect(listAssets(db, { query: '', type: null, category: null, trashed: false })).toEqual([])
    // …until the same picture is imported into the library on purpose.
    const again = await importFile(db, dirs, pics[0])
    expect(ownerOf(db, again.asset.id)).toBeNull()
    expect(listAssets(db, { query: '', type: null, category: null, trashed: false }).map((a) => a.id)).toEqual([again.asset.id])
  })
  it('the editable import drops PowerPoint transitions when quick ones are chosen, and is marked as PowerPoint', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'exact-')); cleanup.push(tmp)
    const db = testDb(); const dirs = await ensureDirs(join(tmp, 'media'))
    const r = await importPptx(db, dirs, FIXTURE, join(tmp, 'w'), undefined, { look: 'editable', transitions: 'app' })
    const p = getPresentation(db, r.presentationId)!
    expect(p.category).toBe('powerpoint')
    expect(p.slides.every((s) => !s.transition)).toBe(true)
  })
})

describe('drawing the slides', () => {
  it('passes the file to PowerPoint as parameters, never inside the script', () => {
    expect(POWERPOINT_EXPORT_PS1).toMatch(/^param\(\[string\]\$In, \[string\]\$Out, \[int\]\$Width\)/)
    expect(POWERPOINT_EXPORT_PS1).toContain("Presentations.Open($In, -1, 0, 0)") // read-only, no window
    expect(POWERPOINT_EXPORT_PS1).toContain("Export(")
  })
  it('finds LibreOffice in its usual places', () => {
    const has = (set: string[]) => (p: string) => set.includes(p)
    expect(findSoffice({ ProgramFiles: 'C:\\Program Files' }, 'win32', has(['C:\\Program Files\\LibreOffice\\program\\soffice.exe']))).toBe('C:\\Program Files\\LibreOffice\\program\\soffice.exe')
    expect(findSoffice({}, 'darwin', has(['/Applications/LibreOffice.app/Contents/MacOS/soffice']))).toBe('/Applications/LibreOffice.app/Contents/MacOS/soffice')
    expect(findSoffice({ PATH: '/opt/bin' }, 'linux', has([join('/opt/bin', 'libreoffice')]))).toBe(join('/opt/bin', 'libreoffice'))
    expect(findSoffice({ PATH: '' }, 'linux', () => false)).toBeNull()
  })
  it.skipIf(!findSoffice())('LibreOffice draws every slide into a PDF (when it is installed)', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'lo-')); cleanup.push(tmp)
    const pdf = await renderWithLibreOffice(findSoffice()!, FIXTURE, tmp)
    const text = (await fs.readFile(pdf)).toString('latin1')
    expect(text.startsWith('%PDF')).toBe(true)
    expect(text.match(/\/Type\s*\/Page[^s]/g)?.length).toBe(2)
  }, 120_000)
})
