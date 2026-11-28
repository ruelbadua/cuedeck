import { describe, expect, it } from 'vitest'
import { mkdtempSync, promises as fs, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { strFromU8, strToU8, zipSync } from 'fflate'
import { importPptx } from '../src/main/pptxImport'
import { ensureDirs } from '../src/main/mediaFiles'
import { getPresentation } from '../src/main/presentationRepo'
import { testDb } from './helpers'
import { readPptx } from '../src/shared/pptx'

// A deck laid out like Microsoft's Morph templates: photos as shape fills, AlternateContent, shapes parked beside the slide,
// theme colours with shading, a logo on the master, text sizes from the master's styles.
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'))
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const rels = (items: [string, string, string][]) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`
const W = 12192000, H = 6858000
const xf = (x: number, y: number, w: number, h: number, rot = 0) => `<a:xfrm${rot ? ` rot="${rot}"` : ''}><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`
const nv = (id: number, name: string, ph = '', hidden = false) => `<p:nvSpPr><p:cNvPr id="${id}" name="${name}"${hidden ? ' hidden="1"' : ''}/><p:cNvSpPr/><p:nvPr>${ph}</p:nvPr></p:nvSpPr>`
const run = (t: string, rPr = '>') => `<a:p><a:r><a:rPr lang="en-US"${rPr}</a:rPr><a:t>${t}</a:t></a:r></a:p>`

function files(): Map<string, Uint8Array> {
  const f: Record<string, string | Uint8Array> = {
    'ppt/presentation.xml': `<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/></p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:defaultTextStyle></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([['rId2', 'slide', 'slides/slide1.xml'], ['rId3', 'slide', 'slides/slide2.xml']]),
    'ppt/theme/theme1.xml': '<a:theme xmlns:a="x"><a:themeElements><a:clrScheme name="t"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2937"/></a:dk2><a:lt2><a:srgbClr val="F3F4F6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1></a:clrScheme></a:themeElements></a:theme>',
    'ppt/slideMasters/slideMaster1.xml': `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>
      <p:pic><p:nvPicPr><p:cNvPr id="20" name="Logo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId7"/></p:blipFill><p:spPr>${xf(W - 900000, 100000, 800000, 400000)}</p:spPr></p:pic>
      <p:sp>${nv(21, 'Title Placeholder', '<p:ph type="title"/>')}<p:spPr>${xf(600000, 300000, 11000000, 1300000)}</p:spPr></p:sp>
    </p:spTree></p:cSld><p:txStyles><p:titleStyle><a:lvl1pPr algn="ctr"><a:defRPr sz="6000" b="1"><a:solidFill><a:schemeClr val="tx2"/></a:solidFill></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2800"/></a:lvl1pPr></p:bodyStyle></p:txStyles></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([['rId7', 'image', '../media/logo.png']]),
    'ppt/slideLayouts/slideLayout1.xml': `<p:sldLayout ${NS}><p:cSld><p:spTree/></p:cSld></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
    // Slide 1: a full-bleed photo in a rectangle, a white-ish title over it (inside AlternateContent), a word parked off the slide,
    // a rotated rounded box with text, a hidden shape and a cropped picture.
    'ppt/slides/slide1.xml': `<p:sld ${NS}><p:cSld><p:spTree>
      <p:sp>${nv(2, 'Photo')}<p:spPr>${xf(0, 0, W, H)}<a:blipFill><a:blip r:embed="rId5"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:prstGeom prst="rect"/></p:spPr></p:sp>
      <mc:AlternateContent><mc:Choice Requires="p14"><p:sp>${nv(3, 'Title', '<p:ph type="title"/>')}<p:spPr/><p:txBody><a:bodyPr anchor="b"/>${run('GEOGRAPHY', '><a:solidFill><a:schemeClr val="bg1"><a:lumMod val="85000"/></a:schemeClr></a:solidFill>')}</p:txBody></p:sp></mc:Choice><mc:Fallback/></mc:AlternateContent>
      <p:sp>${nv(4, 'Parked')}<p:spPr>${xf(W + 500000, 2000000, 3000000, 800000)}</p:spPr><p:txBody><a:bodyPr/>${run('MOUNTAIN', ' sz="4000">')}</p:txBody></p:sp>
      <p:sp>${nv(5, 'Card')}<p:spPr>${xf(1000000, 4000000, 4000000, 1500000, 1800000)}<a:prstGeom prst="roundRect"/><a:solidFill><a:schemeClr val="accent1"><a:alpha val="50000"/></a:schemeClr></a:solidFill></p:spPr><p:txBody><a:bodyPr><a:normAutofit fontScale="50000"/></a:bodyPr>${run('Lorem ipsum', ' sz="2400">')}</p:txBody></p:sp>
      <p:sp>${nv(6, 'Secret', '', true)}<p:spPr>${xf(0, 0, 1000000, 1000000)}</p:spPr><p:txBody><a:bodyPr/>${run('Hidden')}</p:txBody></p:sp>
      <p:pic><p:nvPicPr><p:cNvPr id="7" name="Crop"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId5"/><a:srcRect l="10000" r="10000"/></p:blipFill><p:spPr>${xf(7000000, 4000000, 3000000, 2000000)}</p:spPr></p:pic>
    </p:spTree></p:cSld></p:sld>`,
    'ppt/slides/_rels/slide1.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId5', 'image', '../media/photo.jpeg']]),
    // Slide 2 hides the master's graphics and has a gradient background and an ellipse photo.
    'ppt/slides/slide2.xml': `<p:sld ${NS} showMasterSp="0"><p:cSld><p:bg><p:bgPr><a:gradFill><a:gsLst><a:gs pos="0"><a:srgbClr val="102030"/></a:gs><a:gs pos="100000"><a:srgbClr val="FFFFFF"/></a:gs></a:gsLst></a:gradFill></p:bgPr></p:bg><p:spTree>
      <p:sp>${nv(2, 'Circle photo')}<p:spPr>${xf(1000000, 1000000, 3000000, 3000000)}<a:prstGeom prst="ellipse"/><a:blipFill><a:blip r:embed="rId5"/></a:blipFill></p:spPr></p:sp>
      <p:sp>${nv(3, 'Box')}<p:spPr>${xf(5000000, 1000000, 3000000, 3000000)}<a:prstGeom prst="rect"/></p:spPr><p:style><a:fillRef idx="1"><a:schemeClr val="accent1"/></a:fillRef></p:style></p:sp>
    </p:spTree></p:cSld></p:sld>`,
    'ppt/slides/_rels/slide2.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId5', 'image', '../media/photo.jpeg']]),
    'ppt/media/photo.jpeg': PNG, 'ppt/media/logo.png': PNG
  }
  return new Map(Object.entries(f).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v]))
}

describe('PowerPoint decks built like Morph templates', () => {
  const deck = readPptx(files())
  const [s1, s2] = deck.slides
  it('brings photos used as shape fills, and the master’s logo behind the slide', () => {
    expect(s1.elements[0]).toMatchObject({ kind: 'image', media: 'ppt/media/logo.png' }) // the master draws first
    expect(s1.elements[1]).toMatchObject({ kind: 'image', media: 'ppt/media/photo.jpeg', x: 0, y: 0, w: 100, h: 100, fit: 'cover' })
    expect(deck.media.sort()).toEqual(['ppt/media/logo.png', 'ppt/media/photo.jpeg'])
  })
  it('reads shapes inside AlternateContent, with the master’s title style and the theme colour shaded', () => {
    const title = s1.elements.find((e) => e.text === 'GEOGRAPHY')!
    expect(title).toBeTruthy()
    expect(title.format).toMatchObject({ color: '#d9d9d9', bold: true, align: 'center', vAlign: 'bottom' })
    expect(title.format?.fontScale).toBe(Math.round((60 / (H / 12700)) * 13 * 100))
    expect(title.x).toBeCloseTo(4.9, 1); expect(title.y).toBeCloseTo(4.4, 1) // its place from the master
  })
  it('leaves out shapes parked beside the slide and hidden ones, and says so', () => {
    expect(s1.elements.some((e) => e.text === 'MOUNTAIN' || e.text === 'Hidden')).toBe(false)
    expect(deck.warnings.join(' ')).toContain('outside the slide')
  })
  it('keeps a filled, rotated, see-through rounded box with its text, shrunk as PowerPoint shrinks it', () => {
    const card = s1.elements.find((e) => e.kind === 'shape')!
    expect(card).toMatchObject({ shape: 'rounded', fill: { type: 'solid', color: '#4472c4' }, fx: { rotate: 30, opacity: 50 } })
    const text = s1.elements.find((e) => e.text === 'Lorem ipsum')!
    expect(text.fx).toEqual({ rotate: 30 })
    expect(text.format?.fontScale).toBe(Math.round((12 / (H / 12700)) * 13 * 100))
    expect(s1.elements.find((e) => e.kind === 'image' && e.media === 'ppt/media/photo.jpeg' && e.x > 50)?.fit).toBe('cover') // cropped picture
  })
  it('honours a slide that hides the master graphics, gradient backgrounds, picture-filled ellipses and themed shapes', () => {
    expect(s2.elements.some((e) => e.media === 'ppt/media/logo.png')).toBe(false)
    expect(s2.background).toBe('#102030')
    expect(s2.elements[0]).toMatchObject({ kind: 'shape', shape: 'ellipse', fill: { type: 'image', media: 'ppt/media/photo.jpeg', fit: 'cover' } })
    expect(s2.elements[1]).toMatchObject({ kind: 'shape', shape: 'rect', fill: { type: 'solid', color: '#4472c4' } })
    expect(readPptx(files()).slides[0].background).toBe('#ffffff') // bgRef on the master
  })
})

describe('importing a Morph-style deck into the library', () => {
  it('makes picture-filled shapes, cropped pictures and the master logo real pictures, and the presentation saves', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'morph-'))
    try {
      // The same deck with the photo stored as PNG (the test bytes are a PNG).
      const zipped: Record<string, Uint8Array> = {}
      for (const [k, v] of files()) zipped[k.replace('photo.jpeg', 'photo.png')] = k.endsWith('.xml') || k.endsWith('.rels') ? strToU8(strFromU8(v).split('photo.jpeg').join('photo.png')) : v
      const file = join(tmp, 'Landscapes.pptx')
      await fs.writeFile(file, zipSync(zipped))
      const db = testDb()
      const r = await importPptx(db, await ensureDirs(join(tmp, 'media')), file, join(tmp, 'work'))
      const p = getPresentation(db, r.presentationId)!
      const [a, b] = p.slides
      expect(a.elements.filter((e) => e.kind === 'image').every((e) => typeof e.assetId === 'number')).toBe(true)
      expect(a.elements.filter((e) => e.kind === 'image')).toHaveLength(3) // logo, full-bleed photo, cropped photo
      expect(a.elements.find((e) => e.kind === 'shape')).toMatchObject({ shape: 'rounded', fx: { rotate: 30, opacity: 50 } })
      const circle = b.elements[0]
      expect(circle.kind).toBe('shape')
      expect(circle.fill?.type === 'image' && typeof circle.fill.assetId === 'number').toBe(true)
    } finally { rmSync(tmp, { recursive: true, force: true }) }
  })
})

describe('fonts, big titles and titles parked at the edge', () => {
  const W2 = 12192000, H2 = 6858000
  const deck2 = () => {
    const f = files()
    f.set('ppt/theme/theme1.xml', strToU8('<a:theme xmlns:a="x"><a:themeElements><a:clrScheme name="t"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1></a:clrScheme><a:fontScheme name="f"><a:majorFont><a:latin typeface="Italiana"/></a:majorFont><a:minorFont><a:latin typeface="Outfit"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>'))
    f.set('ppt/slides/slide2.xml', strToU8(`<p:sld ${NS}><p:cSld><p:spTree>
      <p:sp>${nv(2, 'Big')}<p:spPr>${xf(300000, 300000, 11000000, 2500000)}</p:spPr><p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="en-US" sz="13800"><a:latin typeface="+mj-lt"/></a:rPr><a:t>GEOGRAPHY</a:t></a:r></a:p></p:txBody></p:sp>
      <p:sp>${nv(3, 'Body')}<p:spPr>${xf(300000, 3000000, 5000000, 1000000)}</p:spPr><p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="en-US" sz="1200"/><a:t>Presentations are tools</a:t></a:r></a:p></p:txBody></p:sp>
      <p:sp>${nv(4, 'Own font')}<p:spPr>${xf(300000, 4500000, 5000000, 1000000)}</p:spPr><p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="en-US" sz="2000"><a:latin typeface="Georgia"/></a:rPr><a:t>Georgia text</a:t></a:r></a:p></p:txBody></p:sp>
      <p:sp>${nv(5, 'Next title parked')}<p:spPr>${xf(W2 - 300000, 600000, 3000000, 900000)}</p:spPr><p:txBody><a:bodyPr/><a:p><a:r><a:rPr lang="en-US" sz="4000"/><a:t>MOUNTAIN</a:t></a:r></a:p></p:txBody></p:sp>
      <p:sp>${nv(6, 'Photo half off')}<p:spPr>${xf(W2 - 2000000, 0, 4000000, H2)}<a:blipFill><a:blip r:embed="rId5"/></a:blipFill></p:spPr><p:txBody><a:bodyPr/><a:p/></p:txBody></p:sp>
    </p:spTree></p:cSld></p:sld>`))
    return f
  }
  it('uses the deck’s fonts (theme heading and body fonts too) and keeps very large titles large', () => {
    const d = readPptx(deck2())
    const els = d.slides[1].elements
    const big = els.find((e) => e.text === 'GEOGRAPHY')!
    expect(big.format).toMatchObject({ fontFamily: 'Italiana' })
    expect(big.format?.fontScale).toBe(Math.round((138 / (H2 / 12700)) * 13 * 100)) // about 332%: no longer cut to 250
    expect(els.find((e) => e.text === 'Presentations are tools')!.format?.fontFamily).toBe('Outfit')
    expect(els.find((e) => e.text === 'Georgia text')!.format?.fontFamily).toBe('Georgia')
    expect(d.fonts).toEqual(expect.arrayContaining(['Italiana', 'Outfit', 'Georgia']))
  })
  it('leaves out a title parked mostly past the edge, but keeps a photo that is half on the slide', () => {
    const els = readPptx(deck2()).slides[1].elements
    expect(els.some((e) => e.text === 'MOUNTAIN')).toBe(false)
    expect(els.some((e) => e.kind === 'image' && e.x >= 80)).toBe(true)
  })
})

describe('pictures at the slide edge, wrapping and font weights', () => {
  const W3 = 12192000, H3 = 6858000
  const deck3 = () => {
    const f = files()
    const picEl = (id: number, x: number, y: number, w: number, h: number, extra = '', rot = 0) => `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="P${id}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId5"/>${extra}</p:blipFill><p:spPr>${xf(x, y, w, h, rot)}</p:spPr></p:pic>`
    f.set('ppt/slides/slide2.xml', strToU8(`<p:sld ${NS} showMasterSp="0"><p:cSld><p:spTree>
      ${picEl(2, W3 - W3 / 4, 0, W3 / 2, H3 / 2)}
      ${picEl(3, 0, H3 - 50000, W3, H3)}
      ${picEl(4, W3 / 4, H3 / 4, W3 / 2, H3 / 2, '<a:srcRect l="10000" r="30000"/>')}
      ${picEl(5, W3 - 400000, H3 / 4, H3 / 2, W3 / 4, '', 5400000)}
      <p:sp>${nv(6, 'Title')}<p:spPr>${xf(400000, 400000, 3000000, 1000000)}</p:spPr><p:txBody><a:bodyPr wrap="none"/><a:p><a:r><a:rPr lang="en-US" sz="6000"><a:latin typeface="Raleway Light"/></a:rPr><a:t>MOUNTAIN</a:t></a:r></a:p></p:txBody></p:sp>
    </p:spTree></p:cSld></p:sld>`))
    return f
  }
  it('cuts a picture that runs past the edge exactly where the slide ends, and keeps PowerPoint’s own crop', () => {
    const els = readPptx(deck3()).slides[1].elements
    const half = els.find((e) => e.kind === 'image' && e.x === 75)!
    expect(half).toMatchObject({ w: 25, h: 50, crop: { l: 0, t: 0, r: 0.5, b: 0 } }) // only its left half shows, unsqueezed
    const cropped = els.find((e) => e.kind === 'image' && e.x === 25)!
    expect(cropped.crop).toEqual({ l: 0.1, t: 0, r: 0.3, b: 0 })
  })
  it('leaves out a sliver at the edge and a turned picture that is mostly outside', () => {
    const els = readPptx(deck3()).slides[1].elements
    expect(els.filter((e) => e.kind === 'image')).toHaveLength(2)
  })
  it('keeps one-line titles on one line, regular unless bold, and reads the weight from the font name', () => {
    const t = readPptx(deck3()).slides[1].elements.find((e) => e.text === 'MOUNTAIN')!
    expect(t.format).toMatchObject({ noWrap: true, bold: false, fontFamily: 'Raleway', weight: 300 })
    expect(readPptx(deck3()).fonts).toContain('Raleway:300')
  })
})
