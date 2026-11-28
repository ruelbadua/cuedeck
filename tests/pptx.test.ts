import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, promises as fs, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { strToU8, zipSync } from 'fflate'
import { importPptx, unzipDeck } from '../src/main/pptxImport'
import { ensureDirs } from '../src/main/mediaFiles'
import { allLiveAssets, listAssets, ownerOf } from '../src/main/mediaRepo'
import { getPresentation } from '../src/main/presentationRepo'
import { readPptx } from '../src/shared/pptx'
import { slidesFromPictures } from '../src/shared/importSlides'
import { parsePresentationInput } from '../src/shared/validate'
import { testDb } from './helpers'

const cleanup: string[] = []
afterEach(() => { while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true }) })

const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'))
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const rels = (items: [string, string, string][]) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`
const sp = (name: string, ph: string, xfrm: string, paras: string) => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="${name}"/><p:cNvSpPr/><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr>${xfrm}</p:spPr><p:txBody><a:bodyPr/>${paras}</p:txBody></p:sp>`
const xf = (x: number, y: number, w: number, h: number) => `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`
const para = (t: string, rPr = '', pPr = '') => `<a:p>${pPr}<a:r><a:rPr lang="en-US" ${rPr}</a:rPr><a:t>${t}</a:t></a:r></a:p>`

function deck(over: Record<string, Uint8Array | string> = {}): Record<string, Uint8Array> {
  const files: Record<string, string | Uint8Array> = {
    'docProps/core.xml': '<cp:coreProperties xmlns:cp="x" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Sunday Sermon</dc:title></cp:coreProperties>',
    'ppt/presentation.xml': `<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId r:id="rId3" id="257"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([['rId2', 'slide', 'slides/slide1.xml'], ['rId3', 'slide', 'slides/slide2.xml'], ['rId9', 'theme', 'theme/theme1.xml']]),
    'ppt/theme/theme1.xml': '<a:theme xmlns:a="x"><a:themeElements><a:clrScheme name="t"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2937"/></a:dk2><a:lt2><a:srgbClr val="F3F4F6"/></a:lt2><a:accent1><a:srgbClr val="3366CC"/></a:accent1></a:clrScheme></a:themeElements></a:theme>',
    'ppt/slideMasters/slideMaster1.xml': `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg2"/></a:solidFill></p:bgPr></p:bg><p:spTree/></p:cSld></p:sldMaster>`,
    'ppt/slideLayouts/slideLayout1.xml': `<p:sldLayout ${NS}><p:cSld><p:spTree>${sp('Title', '<p:ph type="title"/>', xf(609600, 274638, 10972800, 1143000), '<a:p/>')}</p:spTree></p:cSld></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
    // Slide 1: a title that gets its position from the layout, bullets, and a picture
    'ppt/slides/slide1.xml': `<p:sld ${NS}><p:cSld><p:spTree>
      ${sp('Title', '<p:ph type="title"/>', '', para('Welcome &amp; Worship', 'sz="4400" b="1">'))}
      ${sp('Body', '<p:ph idx="1"/>', xf(609600, 1600200, 6000000, 3000000), `${para('First point', 'sz="2400">', '<a:pPr lvl="0"><a:buChar char="–"/></a:pPr>')}${para('Second point', 'sz="2400">', '<a:pPr lvl="1"><a:buChar char="•"/></a:pPr>')}`)}
      ${sp('Footer', '<p:ph type="sldNum"/>', xf(1, 1, 100, 100), para('7', 'sz="1000">'))}
      <p:pic><p:nvPicPr><p:cNvPr id="5" name="Pic"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId5"/></p:blipFill><p:spPr>${xf(7000000, 1600200, 4000000, 3000000)}</p:spPr></p:pic>
      <p:pic><p:nvPicPr><p:cNvPr id="6" name="Old"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId6"/></p:blipFill><p:spPr>${xf(0, 0, 100000, 100000)}</p:spPr></p:pic>
    </p:spTree></p:cSld></p:sld>`,
    'ppt/slides/_rels/slide1.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId5', 'image', '../media/image1.png'], ['rId6', 'image', '../media/logo.emf']]),
    // Slide 2: its own dark background, a grouped text box, a table, a coloured run, and speaker notes
    'ppt/slides/slide2.xml': `<p:sld ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="101820"/></a:solidFill></p:bgPr></p:bg><p:spTree>
      <p:grpSp><p:nvGrpSpPr><p:cNvPr id="9" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="1000000" y="1000000"/><a:ext cx="4000000" cy="2000000"/><a:chOff x="0" y="0"/><a:chExt cx="2000000" cy="1000000"/></a:xfrm></p:grpSpPr>
        ${sp('In group', '', xf(500000, 250000, 1000000, 500000), para('Grouped', 'sz="3200"><a:solidFill><a:srgbClr val="FFCC00"/></a:solidFill>'))}
      </p:grpSp>
      <p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="3" name="Table"/></p:nvGraphicFramePr></p:graphicFrame>
      ${sp('Plain', '', xf(609600, 4500000, 10000000, 800000), para('Plain text', 'sz="2000"><a:solidFill><a:schemeClr val="accent1"/></a:solidFill>', '<a:pPr algn="ctr"/>'))}
    </p:spTree></p:cSld></p:sld>`,
    'ppt/slides/_rels/slide2.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'notesSlide', '../notesSlides/notesSlide1.xml']]),
    'ppt/notesSlides/notesSlide1.xml': `<p:notes ${NS}><p:cSld><p:spTree>${sp('Slide image', '<p:ph type="sldImg"/>', '', '<a:p/>')}${sp('Notes', '<p:ph type="body" idx="1"/>', '', `${para('Pray here.', 'sz="1200">')}${para('Then sing.', 'sz="1200">')}`)}${sp('Num', '<p:ph type="sldNum"/>', '', para('2', '>'))}</p:spTree></p:cSld></p:notes>`,
    'ppt/media/image1.png': PNG,
    'ppt/media/logo.emf': new Uint8Array([1, 2, 3]),
    ...over
  }
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v]))
}
const filesOf = (d: Record<string, Uint8Array>) => new Map(Object.entries(d))

describe('reading a PowerPoint deck', () => {
  const d = readPptx(filesOf(deck()), 'fallback')
  it('reads the title, slide order and sizes everything as a percent of the slide', () => {
    expect(d.title).toBe('Sunday Sermon')
    expect(d.slides.map((s) => s.name)).toEqual(['Slide 1', 'Slide 2'])
    const body = d.slides[0].elements.find((e) => e.text.startsWith('–'))!
    expect(body.x).toBeCloseTo(5, 0)
    expect(body.w).toBeCloseTo(49.2, 0)
  })
  it('gives a title with no position of its own the place it has on the layout', () => {
    const title = d.slides[0].elements[0]
    expect(title.text).toBe('Welcome & Worship')
    expect(title.x).toBeCloseTo(5, 0)
    expect(title.y).toBeCloseTo(4, 0)
    expect(title.w).toBeCloseTo(90, 0)
    expect(title.format).toMatchObject({ bold: true, align: 'left', fontScale: 106 }) // 44 pt on a 540 pt tall slide
  })
  it('keeps bullets and indents, and leaves out slide numbers and footers', () => {
    const t = d.slides[0].elements.find((e) => e.text.includes('First'))!
    expect(t.text).toBe('– First point\n  • Second point')
    expect(d.slides[0].elements.some((e) => e.text === '7')).toBe(false)
  })
  it('finds pictures, and leaves out formats it cannot use, saying so', () => {
    expect(d.slides[0].elements.filter((e) => e.kind === 'image').map((e) => e.media)).toEqual(['ppt/media/image1.png'])
    expect(d.media).toEqual(['ppt/media/image1.png'])
    expect(d.warnings.join(' ')).toMatch(/emf format were left out/)
  })
  it('uses the layout and theme for the background, and a slide\'s own background over it', () => {
    expect(d.slides[0].background).toBe('#f3f4f6') // from the master, through the theme (bg2)
    expect(d.slides[1].background).toBe('#101820')
  })
  it('chooses readable text on the background and reads explicit and theme colors', () => {
    const [grouped, plain] = d.slides[1].elements
    expect(grouped.format!.color).toBe('#ffcc00')
    expect(plain.format).toMatchObject({ color: '#3366cc', align: 'center', fontScale: 48 })
    expect(d.slides[0].elements[0].format!.color).toBe('#000000') // dark text on the light background
  })
  it('places a grouped shape using the group position and scale', () => {
    const g = d.slides[1].elements[0]
    expect(g.text).toBe('Grouped')
    expect(g.x).toBeCloseTo(((1000000 + 500000 * 2) / 12192000) * 100, 0)
    expect(g.w).toBeCloseTo(((1000000 * 2) / 12192000) * 100, 0)
  })
  it('turns speaker notes into private notes and says what was left out', () => {
    expect(d.slides[1].notes).toBe('Pray here.\nThen sing.')
    expect(d.slides[0].notes).toBe('')
    expect(d.warnings.join(' ')).toMatch(/1 table, chart or diagram was left out/)
    expect(d.warnings.join(' ')).not.toMatch(/not imported/)
  })
  it('refuses a file that is not a deck', () => {
    expect(() => readPptx(new Map(), 'x')).toThrow(/does not look like a PowerPoint/)
    expect(() => readPptx(filesOf(deck({ 'ppt/presentation.xml': `<p:presentation ${NS}><p:sldIdLst/></p:presentation>` })), 'x')).toThrow(/no slides/)
  })
})

describe('importing a PowerPoint file', () => {
  it('creates an editable presentation, saves its pictures once, and keeps notes', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'pptx-')); cleanup.push(tmp)
    const db = testDb()
    const dirs = await ensureDirs(join(tmp, 'media'))
    const file = join(tmp, 'Sermon.pptx')
    await fs.writeFile(file, zipSync(deck()))
    const r = await importPptx(db, dirs, file, join(tmp, 'work'))
    expect(r).toMatchObject({ title: 'Sunday Sermon', slides: 2, pictures: 1, picturesAlreadyHere: 0 })
    const p = getPresentation(db, r.presentationId)!
    expect(p.slides).toHaveLength(2)
    expect(p.slides[1].notes).toBe('Pray here.\nThen sing.')
    const img = p.slides[0].elements.find((e) => e.kind === 'image')!
    // The picture is kept with the presentation, not listed in the media library.
    expect(listAssets(db, { query: '', type: null, category: null, trashed: false })).toEqual([])
    expect(allLiveAssets(db).map((a) => a.id)).toEqual([img.assetId])
    expect(ownerOf(db, img.assetId!)).toBe('slides')
    expect(p.slides[0].elements.filter((e) => e.kind === 'text').length).toBe(2)
    // importing again adds no second copy of the picture
    const again = await importPptx(db, dirs, file, join(tmp, 'work'))
    expect(again).toMatchObject({ pictures: 0, picturesAlreadyHere: 1 })
    expect(allLiveAssets(db)).toHaveLength(1)
    expect(await fs.readdir(join(tmp, 'work'))).toEqual([]) // temporary files are removed
  })
  it('explains a file that is not a .pptx, and refuses a zip that would expand too far', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'pptx-')); cleanup.push(tmp)
    const db = testDb(); const dirs = await ensureDirs(join(tmp, 'media'))
    const old = join(tmp, 'old.ppt'); await fs.writeFile(old, Buffer.from('not a zip at all'))
    await expect(importPptx(db, dirs, old, join(tmp, 'w'))).rejects.toThrow(/\.pptx/)
    expect(() => unzipDeck(zipSync({ 'ppt/big.xml': new Uint8Array(1000) }))).not.toThrow()
    const many: Record<string, Uint8Array> = {}
    for (let i = 0; i < 8100; i++) many[`ppt/media/${i}.png`] = new Uint8Array(1)
    expect(() => unzipDeck(zipSync(many))).toThrow(/too many parts/)
  })
})

describe('pictures as slides (PDF pages and photo slideshows)', () => {
  it('makes one full-screen picture per slide, valid for saving, with optional auto-advance', () => {
    let n = 0
    const p = slidesFromPictures('Photos', [{ assetId: 4, name: 'Page' }, { assetId: 5, name: 'Page' }], () => `i${++n}`, { advanceSec: 8 })
    expect(p.slides.map((s) => s.name)).toEqual(['Page 1', 'Page 2'])
    expect(p.slides[1].elements[0]).toMatchObject({ kind: 'image', assetId: 5, x: 0, w: 100, fit: 'contain' })
    expect(p.slides.every((s) => s.advanceSec === 8)).toBe(true)
    expect(parsePresentationInput(p).ok).toBe(true)
    expect(slidesFromPictures('', [{ assetId: 1, name: 'A' }], () => 'x').title).toBe('Imported slides')
    expect(slidesFromPictures('One', [{ assetId: 1, name: 'Cover' }], () => 'y').slides[0].name).toBe('Cover')
  })
})
