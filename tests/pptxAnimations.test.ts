import { describe, expect, it } from 'vitest'
import { strToU8 } from 'fflate'
import { applyAnimations, parseTiming, parseTransition, readPptx } from '../src/shared/pptx'
import { parseXml } from '../src/shared/xml'

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

/** One effect the way PowerPoint writes it: presetID/class/subtype on a cTn, the target inside. */
const effect = (spid: string, id: number, cls: string, sub: number, opts: { delay?: number; dur?: number; para?: [number, number]; node?: string } = {}) =>
  `<p:par><p:cTn id="9" presetID="${id}" presetClass="${cls}" presetSubtype="${sub}" fill="hold" nodeType="${opts.node ?? 'clickEffect'}"><p:stCondLst><p:cond delay="${opts.delay ?? 0}"/></p:stCondLst><p:childTnLst>` +
  `<p:set><p:cBhvr><p:cTn id="10" dur="1" fill="hold"/><p:tgtEl><p:spTgt spid="${spid}">${opts.para ? `<p:txEl><p:pRg st="${opts.para[0]}" end="${opts.para[1]}"/></p:txEl>` : ''}</p:spTgt></p:tgtEl></p:cBhvr></p:set>` +
  `<p:anim><p:cBhvr><p:cTn id="11" dur="${opts.dur ?? 500}" fill="hold"/></p:cBhvr></p:anim></p:childTnLst></p:cTn></p:par>`
/** One click: an outer step holding its effects. */
const click = (effects: string, auto = false) =>
  `<p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>${auto ? '<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>' : ''}</p:stCondLst><p:childTnLst><p:par><p:cTn id="4" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${effects}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`
const timing = (clicks: string) => `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`
const root = (inner: string) => parseXml(`<p:sld ${NS}>${inner}</p:sld>`)

describe('slide transitions', () => {
  const t = (xml: string) => parseTransition(root(`<p:cSld><p:spTree/></p:cSld>${xml}`))
  it('reads the transition and its speed', () => {
    expect(t('<p:transition spd="slow"><p:push dir="l"/></p:transition>').transition).toEqual({ type: 'push', durationMs: 1000 })
    expect(t('<p:transition spd="fast"><p:wipe/></p:transition>').transition).toEqual({ type: 'wipe', durationMs: 500 })
    expect(t('<p:transition><p:fade/></p:transition>').transition).toEqual({ type: 'dissolve', durationMs: 750 })
    expect(t('<p:transition><p:fade thruBlk="1"/></p:transition>').transition?.type).toBe('fade')
    expect(t('<p:transition><p:zoom/></p:transition>').transition?.type).toBe('zoom')
  })
  it('uses the exact duration PowerPoint 2010+ records, also inside AlternateContent', () => {
    const xml = '<mc:AlternateContent><mc:Choice Requires="p14"><p:transition spd="med" p14:dur="1600"><p:fade/></p:transition></mc:Choice><mc:Fallback><p:transition spd="med"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>'
    expect(t(xml).transition).toEqual({ type: 'dissolve', durationMs: 1600 })
  })
  it('maps Morph to a dissolve and unknown ones to a dissolve; cut has no length', () => {
    expect(t('<p:transition><p159:morph xmlns:p159="x" option="byObject"/></p:transition>').transition?.type).toBe('dissolve')
    expect(t('<p:transition><p:vortex/></p:transition>').transition?.type).toBe('dissolve')
    expect(t('<p:transition><p:cut/></p:transition>').transition).toEqual({ type: 'cut', durationMs: 0 })
  })
  it('reads "advance after" and ignores a slide with no transition', () => {
    expect(t('<p:transition advClick="0" advTm="5000"><p:fade/></p:transition>').advanceSec).toBe(5)
    expect(t('<p:transition advTm="200"><p:fade/></p:transition>').advanceSec).toBeNull()
    expect(t('')).toEqual({ transition: null, advanceSec: null })
  })
})

describe('click animations', () => {
  it('numbers the clicks and reads entrance kinds, direction, delay and length', () => {
    const e = parseTiming(root(timing(
      click(effect('4', 10, 'entr', 0, { dur: 700 })) +
      click(effect('5', 2, 'entr', 4, { dur: 400 }) + effect('6', 22, 'entr', 8, { node: 'withEffect', delay: 250 })) +
      click(effect('7', 1, 'entr', 0, { dur: 1 }))
    )))
    expect(e.map((x) => [x.shapeId, x.anim.type, x.anim.step])).toEqual([['4', 'fade', 1], ['5', 'slide-up', 2], ['6', 'wipe-from-left', 2], ['7', 'appear', 3]])
    expect(e[0].anim.durationMs).toBe(700)
    expect(e[2].anim.delayMs).toBe(250)
  })

  it('an effect that starts after the slide appears has click 0', () => {
    const e = parseTiming(root(timing(click(effect('4', 10, 'entr', 0, { node: 'afterEffect' }), true) + click(effect('5', 10, 'entr', 0)))))
    expect(e.map((x) => x.anim.step)).toEqual([0, 1])
  })

  it('reads exits, and leaves out emphasis and motion paths with a count', () => {
    const tally = { unsupported: 0, extra: 0, approximated: 0 }
    const e = parseTiming(root(timing(click(effect('4', 10, 'exit', 0)) + click(effect('5', 6, 'emph', 0)) + click(effect('6', 0, 'path', 0)))), tally)
    expect(e).toHaveLength(1)
    expect(e[0].anim).toMatchObject({ exit: true, step: 1 })
    expect(tally.unsupported).toBe(2)
  })

  it('a click with only an unsupported effect still counts as a click (so numbering stays aligned with PowerPoint)', () => {
    const e = parseTiming(root(timing(click(effect('5', 6, 'emph', 0)) + click(effect('6', 10, 'entr', 0)))))
    expect(e[0].anim.step).toBe(2)
  })

  it('an effect with no matching preset plays as a fade and is counted', () => {
    const tally = { unsupported: 0, extra: 0, approximated: 0 }
    const e = parseTiming(root(timing(click(effect('4', 41, 'entr', 0)))), tally)
    expect(e[0].anim.type).toBe('fade')
    expect(tally.approximated).toBe(1)
  })

  it('reads nothing from a slide without timing', () => {
    expect(parseTiming(root('<p:cSld><p:spTree/></p:cSld>'))).toEqual([])
  })
})

describe('applying animations to boxes', () => {
  const box = (shapeId: string, paragraphs: string[] = []) => ({ kind: 'text' as const, x: 10, y: 20, w: 80, h: 60, text: paragraphs.join('\n'), format: null, media: null, shapeId, paragraphs })
  const anim = (step: number) => ({ type: 'fade' as const, delayMs: 0, durationMs: 500, step })

  it('puts a whole-box animation on the box', () => {
    const out = applyAnimations([box('4', ['Hi']), box('5', ['Yo'])], [{ shapeId: '5', para: null, anim: anim(1) }])
    expect(out[0].anim).toBeUndefined()
    expect(out[1].anim).toEqual(anim(1))
  })

  it('splits bullets that come in one at a time into a box each, top to bottom', () => {
    const out = applyAnimations([box('4', ['One', 'Two', 'Three'])], [
      { shapeId: '4', para: [0, 0], anim: anim(1) }, { shapeId: '4', para: [1, 1], anim: anim(2) }, { shapeId: '4', para: [2, 2], anim: anim(3) }
    ])
    expect(out.map((o) => [o.text, o.anim?.step])).toEqual([['One', 1], ['Two', 2], ['Three', 3]])
    expect(out[0].y).toBe(20)
    expect(out[1].y).toBeGreaterThan(out[0].y)
    expect(out[2].y).toBeGreaterThan(out[1].y)
    expect(out[2].y + out[2].h).toBeLessThanOrEqual(80.5) // stays inside the original box
  })

  it('a paragraph with no animation of its own stays in view', () => {
    const out = applyAnimations([box('4', ['Title', 'A', 'B'])], [{ shapeId: '4', para: [1, 1], anim: anim(1) }, { shapeId: '4', para: [2, 2], anim: anim(2) }])
    expect(out.map((o) => o.anim?.step ?? 0)).toEqual([0, 1, 2])
  })

  it('keeps only the first of several animations on one box and counts the rest', () => {
    const tally = { unsupported: 0, extra: 0, approximated: 0 }
    const out = applyAnimations([box('4', ['Hi'])], [{ shapeId: '4', para: null, anim: anim(1) }, { shapeId: '4', para: null, anim: { ...anim(2), exit: true } }], tally)
    expect(out[0].anim?.step).toBe(1)
    expect(tally.extra).toBe(1)
  })
})

describe('a whole deck', () => {
  const sp = (id: number, name: string, y: number, paras: string[]) =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="609600" y="${y}"/><a:ext cx="6000000" cy="2000000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/>${paras.map((t) => `<a:p><a:r><a:rPr lang="en-US" sz="2400"/><a:t>${t}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`
  const rels = (items: [string, string, string][]) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([i, t, g]) => `<Relationship Id="${i}" Type="${REL}/${t}" Target="${g}"/>`).join('')}</Relationships>`
  const files = new Map<string, Uint8Array>(Object.entries({
    'ppt/presentation.xml': `<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId2"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([['rId2', 'slide', 'slides/slide1.xml']]),
    'ppt/slides/slide1.xml': `<p:sld ${NS}><p:cSld><p:spTree>${sp(2, 'Title', 300000, ['Today'])}${sp(3, 'Points', 2000000, ['Love', 'Joy', 'Peace'])}</p:spTree></p:cSld>` +
      '<p:transition spd="med" advTm="8000"><p:push dir="l"/></p:transition>' +
      timing(click(effect('3', 2, 'entr', 4, { para: [0, 0] })) + click(effect('3', 2, 'entr', 4, { para: [1, 1] })) + click(effect('3', 2, 'entr', 4, { para: [2, 2] })) + click(effect('2', 6, 'emph', 0))) + '</p:sld>'
  }).map(([k, v]) => [k, strToU8(v)]))

  it('brings the transition, the auto-advance time and the three bullet clicks across', () => {
    const d = readPptx(files, 'x')
    const s = d.slides[0]
    expect(s.transition).toEqual({ type: 'push', durationMs: 750 })
    expect(s.advanceSec).toBe(8)
    expect(s.elements.map((e) => [e.text, e.anim?.step ?? 0])).toEqual([['Today', 0], ['Love', 1], ['Joy', 2], ['Peace', 3]])
    expect(d.warnings.join(' ')).toMatch(/1 emphasis or motion-path effect was left out/)
  })
})
