/**
 * Reads a PowerPoint (.pptx) deck into slides the app can edit: text boxes, pictures (also pictures filling shapes), coloured and
 * gradient shapes, the layout's and master's graphics, backgrounds and speaker notes. Shapes parked outside the slide (as Morph
 * decks do) and hidden shapes are left out, as PowerPoint never shows them.
 *
 * It reads what is written in the file, including each slide's transition, click animations (entrances and exits) and auto-advance time.
 * It does not run PowerPoint, so emphasis and motion-path effects, tables, charts, SmartArt and embedded video are not brought across,
 * and the file does not need PowerPoint (or anything else) on this computer.
 * Pure: it is given the unzipped files and returns plain data. Unzipping and saving pictures happen in the main process.
 */
import { kids, parseXml, textOf, type XNode } from './xml'
import type { TextFormat, TransitionType } from './types'
import type { ShapeKind } from './design'
import { isFontName, MAX_FONT_SCALE } from './format'
import { MAX_BUILD_STEPS, type ElementAnimation, type ElementAnimType, type SlideTransition } from './animation'

export type Files = ReadonlyMap<string, Uint8Array>

/** A shape's fill, with pictures still named by their path inside the file. */
export type ImportedFill = { type: 'solid'; color: string } | { type: 'gradient'; from: string; to: string; angle: number } | { type: 'image'; media: string; fit: 'cover' | 'contain' }

export interface ImportedElement {
  kind: 'text' | 'image' | 'shape'
  shape?: ShapeKind // shape boxes
  fill?: ImportedFill // shape boxes
  fit?: 'cover' | 'contain'
  crop?: { l: number; t: number; r: number; b: number } // pictures: share of the picture hidden on each side (PowerPoint's crop and the slide edge)
  fx?: { rotate?: number; opacity?: number }
  x: number; y: number; w: number; h: number // percent of the slide
  text: string
  format: Partial<TextFormat> | null
  media: string | null // path of the picture inside the file
  anim?: ElementAnimation | null // the entrance or exit PowerPoint gave this box, with the click it plays on
  shapeId?: string // PowerPoint's own id for the shape (animations point at it)
  paragraphs?: string[] // a text box's paragraphs, so animated bullets can be split into one box each
}
export interface ImportedSlide {
  name: string; background: string | null; backgroundMedia: string | null; elements: ImportedElement[]; notes: string
  transition?: SlideTransition | null // how PowerPoint brings this slide in
  advanceSec?: number | null // "After: 00:05" in PowerPoint
}
export interface ImportedDeck { title: string; slides: ImportedSlide[]; media: string[]; warnings: string[]; fonts?: string[] }

export const MAX_SLIDES = 500
const MAX_SHAPES = 400
const dec = new TextDecoder('utf-8')

// ---------- small XML helpers ----------
const desc = (n: XNode, name: string, out: XNode[] = []): XNode[] => {
  for (const c of n.children) if (typeof c !== 'string') { if (c.name === name) out.push(c); desc(c, name, out) }
  return out
}
const child = (n: XNode | undefined, ...path: string[]): XNode | undefined => {
  let cur = n
  for (const p of path) { cur = cur ? kids(cur, p)[0] : undefined }
  return cur
}
const num = (s: string | undefined, d = 0): number => { const v = Number(s); return Number.isFinite(v) ? v : d }
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const round = (n: number) => Math.round(n * 2) / 2

// ---------- paths inside the file ----------
function resolve(baseFile: string, target: string): string {
  if (/^[a-z]+:/i.test(target)) return '' // an outside link, never followed
  const parts = target.startsWith('/') ? [] : baseFile.split('/').slice(0, -1)
  for (const seg of target.split('/')) { if (seg === '..') parts.pop(); else if (seg !== '.' && seg !== '') parts.push(seg) }
  return parts.join('/')
}
const relsPath = (file: string): string => file.replace(/([^/]+)$/, '_rels/$1.rels')

interface Rel { id: string; type: string; target: string }
function relsOf(files: Files, file: string): Rel[] {
  const raw = files.get(relsPath(file))
  if (!raw) return []
  try {
    return kids(parseXml(dec.decode(raw)), 'Relationship').map((r) => ({ id: r.attrs.Id ?? '', type: r.attrs.Type ?? '', target: resolve(file, r.attrs.Target ?? '') })).filter((r) => r.target !== '')
  } catch { return [] }
}
const xmlOf = (files: Files, file: string): XNode | null => {
  const raw = files.get(file)
  if (!raw) return null
  try { return parseXml(dec.decode(raw)) } catch { return null }
}

// ---------- colors ----------
type Theme = Record<string, string>
/** The theme's heading and body fonts ("+mj-lt" and "+mn-lt" in the text). */
function readThemeFonts(files: Files): { major: string; minor: string } {
  const name = [...files.keys()].find((k) => /^ppt\/theme\/theme\d+\.xml$/.test(k))
  const root = name ? xmlOf(files, name) : null
  const scheme = root ? desc(root, 'fontScheme')[0] : undefined
  const face = (k: string) => child(child(scheme, k), 'latin')?.attrs.typeface ?? ''
  return { major: face('majorFont'), minor: face('minorFont') }
}

function readTheme(files: Files): Theme {
  const name = [...files.keys()].find((k) => /^ppt\/theme\/theme\d+\.xml$/.test(k))
  const root = name ? xmlOf(files, name) : null
  const out: Theme = {}
  const scheme = root ? desc(root, 'clrScheme')[0] : undefined
  if (!scheme) return out
  for (const c of scheme.children) {
    if (typeof c === 'string') continue
    const v = c.children.find((x): x is XNode => typeof x !== 'string')
    const hex = v?.attrs.val && /^[0-9a-fA-F]{6}$/.test(v.attrs.val) ? v.attrs.val : v?.attrs.lastClr
    if (hex && /^[0-9a-fA-F]{6}$/.test(hex)) out[c.name] = `#${hex.toLowerCase()}`
  }
  return out
}
const SCHEME_ALIAS: Record<string, string> = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' }
const PRESET: Record<string, string> = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080' }

const hex2 = (n: number) => Math.round(clamp(n, 0, 1) * 255).toString(16).padStart(2, '0')
function toHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h / 6, s, l]
}
function fromHsl(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l, l, l]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q
  const f = (t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p }
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)]
}
/** Applies PowerPoint's colour changes (lumMod/lumOff, tint, shade): "Background 1, darker 15%" and the like. */
function applyMods(hex: string, c: XNode): string {
  let [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const v = (name: string) => { const m = kids(c, name)[0]; return m ? num(m.attrs.val) / 100000 : null }
  const tint = v('tint'), shade = v('shade'), lumMod = v('lumMod'), lumOff = v('lumOff')
  if (tint !== null) [r, g, b] = [r, g, b].map((x) => x * tint + (1 - tint))
  if (shade !== null) [r, g, b] = [r, g, b].map((x) => x * shade)
  if (lumMod !== null || lumOff !== null) {
    const [h, s, l] = toHsl(r, g, b)
    ;[r, g, b] = fromHsl(h, s, clamp(l * (lumMod ?? 1) + (lumOff ?? 0), 0, 1))
  }
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`
}
/** One colour element (srgbClr, schemeClr through the theme, sysClr, prstClr) with its changes applied. */
function colorOf(c: XNode, theme: Theme): string | null {
  let base: string | null = null
  if (c.name === 'srgbClr' && /^[0-9a-fA-F]{6}$/.test(c.attrs.val ?? '')) base = `#${c.attrs.val.toLowerCase()}`
  else if (c.name === 'schemeClr') base = theme[SCHEME_ALIAS[c.attrs.val ?? ''] ?? c.attrs.val ?? ''] ?? null
  else if (c.name === 'sysClr' && /^[0-9a-fA-F]{6}$/.test(c.attrs.lastClr ?? '')) base = `#${c.attrs.lastClr.toLowerCase()}`
  else if (c.name === 'prstClr') base = PRESET[c.attrs.val ?? ''] ?? null
  return base ? applyMods(base, c) : null
}
const COLOR_TAGS = new Set(['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr', 'hslClr'])
const colorNode = (n: XNode | undefined): XNode | undefined => n?.children.find((c): c is XNode => typeof c !== 'string' && COLOR_TAGS.has(c.name))

/** The color inside a fill or run: srgbClr, schemeClr (through the theme), sysClr or prstClr, with lighter/darker changes applied. */
function colorIn(n: XNode | undefined, theme: Theme): string | null {
  const solid = n ? (n.name === 'solidFill' ? n : kids(n, 'solidFill')[0]) : undefined
  const c = colorNode(solid)
  return c ? colorOf(c, theme) : null
}
/** How see-through a solid fill is, 0..1 (1 = solid). */
function alphaIn(n: XNode | undefined): number {
  const c = colorNode(n ? (n.name === 'solidFill' ? n : kids(n, 'solidFill')[0]) : undefined)
  const a = c ? kids(c, 'alpha')[0] : undefined
  return a ? clamp(num(a.attrs.val) / 100000, 0, 1) : 1
}
const luminance = (hex: string): number => {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
}
export const readableOn = (bg: string): string => (luminance(bg) > 0.5 ? '#000000' : '#ffffff')

// ---------- geometry ----------
interface Box { x: number; y: number; w: number; h: number } // EMU
const xfrmOf = (n: XNode | undefined): Box | null => {
  const x = n && (n.name === 'xfrm' ? n : kids(n, 'xfrm')[0])
  const off = x && kids(x, 'off')[0], ext = x && kids(x, 'ext')[0]
  return off && ext ? { x: num(off.attrs.x), y: num(off.attrs.y), w: num(ext.attrs.cx), h: num(ext.attrs.cy) } : null
}

interface Ph { type: string; idx: string }
const phOf = (shape: XNode): Ph | null => {
  const ph = desc(shape, 'ph')[0]
  return ph ? { type: ph.attrs.type ?? 'body', idx: ph.attrs.idx ?? '' } : null
}
const phKind = (t: string): string => (t === 'ctrTitle' ? 'title' : t === 'subTitle' ? 'body' : t)

// ---------- the reader ----------
interface Ctx { fonts: { major: string; minor: string }; usedFonts: Set<string>; files: Files; theme: Theme; w: number; h: number; warnings: Set<string>; counts: { skipped: number; badPictures: Set<string>; offSlide: number }; defaultText: TextBase }

interface Shape { node: XNode; kind: 'sp' | 'pic'; map: (b: Box) => Box }

/** Every drawable shape in reading order, with groups' own positions folded in. */
function shapesOf(tree: XNode, ctx: Ctx, map: (b: Box) => Box = (b) => b, depth = 0, out: Shape[] = []): Shape[] {
  for (const c of tree.children) {
    if (typeof c === 'string' || out.length > MAX_SHAPES) continue
    if (c.name === 'AlternateContent') {
      // Newer content comes in two versions: use the first one this reader understands (usually the plain shapes), else the fallback.
      const known = (n: XNode) => n.children.some((k) => typeof k !== 'string' && ['sp', 'pic', 'grpSp'].includes(k.name))
      const pick = kids(c, 'Choice').find(known) ?? kids(c, 'Fallback')[0]
      if (pick) shapesOf(pick, ctx, map, depth + 1, out)
      continue
    }
    if ((c.name === 'sp' || c.name === 'pic' || c.name === 'grpSp') && desc(c, 'cNvPr')[0]?.attrs.hidden === '1') continue // hidden in the selection pane
    if (c.name === 'sp' || c.name === 'pic') out.push({ node: c, kind: c.name, map })
    else if (c.name === 'grpSp' && depth < 8) {
      const x = child(c, 'grpSpPr', 'xfrm')
      const off = child(x, 'off'), ext = child(x, 'ext'), cho = child(x, 'chOff'), che = child(x, 'chExt')
      let inner = map
      if (off && ext && cho && che && num(che.attrs.cx) > 0 && num(che.attrs.cy) > 0) {
        const sx = num(ext.attrs.cx) / num(che.attrs.cx), sy = num(ext.attrs.cy) / num(che.attrs.cy)
        inner = (b) => map({ x: num(off.attrs.x) + (b.x - num(cho.attrs.x)) * sx, y: num(off.attrs.y) + (b.y - num(cho.attrs.y)) * sy, w: b.w * sx, h: b.h * sy })
      }
      shapesOf(c, ctx, inner, depth + 1, out)
    } else if (c.name === 'graphicFrame') ctx.counts.skipped++ // tables, charts, SmartArt
  }
  return out
}

/** What a box's text looks like when its own runs do not say: from its placeholder on the layout and master, else the deck's defaults. */
interface TextBase { sz?: number; color?: string | null; bold?: boolean; align?: 'left' | 'center' | 'right'; anchor?: 'top' | 'middle' | 'bottom'; font?: string }
const ALIGN: Record<string, 'left' | 'center' | 'right'> = { l: 'left', ctr: 'center', r: 'right', just: 'left', dist: 'center' }
const ANCHOR: Record<string, 'top' | 'middle' | 'bottom'> = { t: 'top', ctr: 'middle', b: 'bottom' }
function levelOne(list: XNode | undefined, ctx: Ctx): TextBase {
  const l1 = child(list, 'lvl1pPr')
  const d = child(l1, 'defRPr')
  return {
    ...(d?.attrs.sz ? { sz: num(d.attrs.sz) / 100 } : {}), ...(d?.attrs.b !== undefined ? { bold: d.attrs.b === '1' || d.attrs.b === 'true' } : {}),
    ...(colorIn(d, ctx.theme) ? { color: colorIn(d, ctx.theme) } : {}), ...(l1?.attrs.algn && ALIGN[l1.attrs.algn] ? { align: ALIGN[l1.attrs.algn] } : {}),
    ...(child(d, 'latin')?.attrs.typeface ? { font: child(d, 'latin')!.attrs.typeface } : {})
  }
}
function merge(into: TextBase, from: TextBase): TextBase {
  for (const k of Object.keys(from) as (keyof TextBase)[]) if (into[k] === undefined && from[k] !== undefined) (into as Record<string, unknown>)[k] = from[k]
  return into
}
/** The shape on a layout or master that a slide's placeholder takes its place and look from. */
function matchPh(ph: Ph, tree: XNode, ctx: Ctx): XNode | null {
  const spTree = desc(tree, 'spTree')[0]
  for (const s of spTree ? shapesOf(spTree, ctx) : []) {
    const p = phOf(s.node)
    if (p && ((ph.idx !== '' && p.idx === ph.idx) || (phKind(p.type) === phKind(ph.type) && (ph.idx === '' || p.idx === '' || p.idx === ph.idx)))) return s.node
  }
  return null
}
function phStyle(ph: Ph | null, layout: XNode | null, master: XNode | null, ctx: Ctx): TextBase {
  const out: TextBase = {}
  if (!ph) return merge(out, ctx.defaultText)
  for (const t of [layout, master]) {
    const node = t ? matchPh(ph, t, ctx) : null
    if (!node) continue
    merge(out, levelOne(child(node, 'txBody', 'lstStyle'), ctx))
    const anchor = child(node, 'txBody', 'bodyPr')?.attrs.anchor
    if (anchor && ANCHOR[anchor] && !out.anchor) out.anchor = ANCHOR[anchor]
  }
  const styles = master ? desc(master, 'txStyles')[0] : undefined
  merge(out, levelOne(child(styles, phKind(ph.type) === 'title' ? 'titleStyle' : 'bodyStyle'), ctx))
  return out
}

function textBody(shape: XNode, ctx: Ctx, ph: Ph | null, bg: string, base: TextBase = {}): { text: string; format: Partial<TextFormat>; paras: string[] } | null {
  const body = kids(shape, 'txBody')[0]
  if (!body) return null
  const bodyPr = kids(body, 'bodyPr')[0]
  const autofit = child(bodyPr, 'normAutofit')?.attrs.fontScale
  const shrink = autofit ? clamp(num(autofit) / 100000, 0.25, 1) : 1
  const own = levelOne(kids(body, 'lstStyle')[0], ctx)
  const lines: string[] = []
  let size = 0, bold: boolean | null = null, color: string | null = null, align: 'left' | 'center' | 'right' | null = null, font = ''
  let counter = 0
  for (const p of kids(body, 'p')) {
    const pPr = kids(p, 'pPr')[0]
    const a = pPr?.attrs.algn
    if (!align && a && ALIGN[a]) align = ALIGN[a]
    let text = ''
    for (const r of p.children) {
      if (typeof r === 'string') continue
      if (r.name === 'br') text += '\n'
      else if (r.name === 'r' || r.name === 'fld') {
        const t = kids(r, 't')[0]
        const content = t ? textOf(t) : ''
        text += content
        const rPr = kids(r, 'rPr')[0]
        if (content.trim()) {
          if (!size && rPr?.attrs.sz) size = num(rPr.attrs.sz) / 100
          if (bold === null && rPr?.attrs.b !== undefined) bold = rPr.attrs.b === '1' || rPr.attrs.b === 'true'
          if (!color) color = colorIn(rPr, ctx.theme)
          if (!font) font = child(rPr, 'latin')?.attrs.typeface ?? ''
        }
      }
    }
    if (!text.trim()) { lines.push(''); continue }
    const lvl = num(pPr?.attrs.lvl)
    const bu = pPr ? kids(pPr, 'buChar')[0] : undefined
    const auto = pPr ? kids(pPr, 'buAutoNum')[0] : undefined
    const prefix = bu ? `${bu.attrs.char || '•'} ` : auto ? `${++counter}. ` : ''
    if (!auto) counter = 0
    lines.push(`${'  '.repeat(Math.min(lvl, 4))}${prefix}${text}`)
  }
  const paras = [...lines] // one entry per paragraph, blank ones included: animations address paragraphs by position
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  while (lines.length && lines[0] === '') lines.shift()
  const text = lines.join('\n')
  if (!text.trim()) return null
  const heightPt = ctx.h / 12700
  const pt = (size || own.sz || base.sz || (ph && phKind(ph.type) === 'title' ? 40 : 18)) * shrink
  const centered = ph && (ph.type === 'ctrTitle' || ph.type === 'subTitle')
  const anchor = bodyPr?.attrs.anchor && ANCHOR[bodyPr.attrs.anchor] ? ANCHOR[bodyPr.attrs.anchor] : base.anchor
  // The font: the run's own, else the box's, the placeholder's or the deck's; "+mj-lt" / "+mn-lt" mean the theme's heading / body font.
  const isTitle = !!ph && phKind(ph.type) === 'title'
  const raw = font || own.font || base.font || (isTitle ? '+mj-lt' : '+mn-lt')
  const resolved = raw.startsWith('+mj') ? ctx.fonts.major : raw.startsWith('+mn') ? ctx.fonts.minor : raw
  // "Raleway Light" or "Montserrat SemiBold Italic": the family is "Raleway" / "Montserrat", the rest is the weight and style.
  const styled = splitFontStyle(resolved)
  const family = isFontName(styled.family) ? styled.family : ''
  if (family) ctx.usedFonts.add(styled.weight ? `${family}:${styled.weight}` : family)
  return {
    text, paras,
    format: {
      fontScale: clamp(Math.round((pt / heightPt) * 13 * 100), 15, MAX_FONT_SCALE),
      ...(family ? { fontFamily: family } : {}),
      bold: bold ?? own.bold ?? base.bold ?? false, // PowerPoint text is regular unless the deck says bold (titles too)
      ...(styled.weight && !(bold ?? own.bold ?? base.bold) ? { weight: styled.weight } : {}),
      ...(styled.italic ? { italic: true } : {}),
      ...(bodyPr?.attrs.wrap === 'none' ? { noWrap: true } : {}),
      align: align ?? own.align ?? base.align ?? (centered ? 'center' : 'left'),
      color: color ?? own.color ?? base.color ?? readableOn(bg),
      shadow: false, vAlign: anchor ?? 'top', margin: 1
    }
  }
}

/** Where a placeholder without its own position sits: the matching one on its layout, then its master, then a sensible default. */
function inherited(ph: Ph, trees: XNode[], ctx: Ctx, fallbackIndex: number): Box {
  for (const t of trees) {
    const node = matchPh(ph, t, ctx)
    const b = node ? xfrmOf(child(node, 'spPr')) : null
    if (b) return b
  }
  const k = phKind(ph.type)
  const W = ctx.w, H = ctx.h
  if (k === 'title') return { x: W * 0.06, y: H * 0.05, w: W * 0.88, h: H * 0.2 }
  return { x: W * 0.06, y: H * (0.28 + 0.05 * Math.min(fallbackIndex, 2)), w: W * 0.88, h: H * 0.6 }
}

function backgroundOf(root: XNode | null, files: Files, file: string, theme: Theme): { color: string | null; image: string | null } | null {
  const bg = root ? desc(root, 'bg')[0] : undefined
  const pr = child(bg, 'bgPr')
  const ref = child(bg, 'bgRef')
  if (!pr) { const c = colorNode(ref); const color = c ? colorOf(c, theme) : null; return color ? { color, image: null } : null }
  const grad = child(pr, 'gradFill')
  const stop = grad ? colorNode(desc(grad, 'gs')[0]) : undefined
  const color = colorIn(pr, theme) ?? (stop ? colorOf(stop, theme) : null)
  const blip = child(pr, 'blipFill', 'blip')
  const embed = blip?.attrs['r:embed']
  const image = embed ? relsOf(files, file).find((r) => r.id === embed)?.target ?? null : null
  return color || image ? { color, image } : null
}


// ---------- Slide transitions and click animations ----------

interface Tally { unsupported: number; extra: number; approximated: number }
const GEOM: Record<string, ShapeKind> = {
  rect: 'rect', roundRect: 'rounded', round1Rect: 'rounded', round2SameRect: 'rounded', round2DiagRect: 'rounded', snipRoundRect: 'rounded', flowChartAlternateProcess: 'rounded',
  ellipse: 'ellipse', flowChartConnector: 'ellipse', triangle: 'triangle', rtTriangle: 'triangle', diamond: 'diamond', flowChartDecision: 'diamond'
}

/** A shape's fill: its picture, colour or gradient; else the colour its theme style gives it. Null when it has none. */
function fillOf(shape: XNode, rels: Rel[], ctx: Ctx, pic: (path: string | null | undefined) => string | null): { fill: ImportedFill; alpha: number } | null {
  const spPr = child(shape, 'spPr')
  if (!spPr || child(spPr, 'noFill')) return null
  const blip = child(spPr, 'blipFill', 'blip')
  if (blip) {
    const path = pic(rels.find((r) => r.id === blip.attrs['r:embed'])?.target)
    return path ? { fill: { type: 'image', media: path, fit: 'cover' }, alpha: 1 } : null
  }
  const solid = colorIn(spPr, ctx.theme)
  if (solid) return { fill: { type: 'solid', color: solid }, alpha: alphaIn(spPr) }
  const grad = child(spPr, 'gradFill')
  if (grad) {
    const stops = desc(grad, 'gs').map((g) => { const c = colorNode(g); return c ? colorOf(c, ctx.theme) : null }).filter((c): c is string => !!c)
    if (stops.length) return { fill: { type: 'gradient', from: stops[0], to: stops[stops.length - 1], angle: Math.round(num(child(grad, 'lin')?.attrs.ang, 5400000) / 60000 + 90) % 360 }, alpha: 1 }
  }
  // A shape drawn with PowerPoint's Insert > Shapes takes its colour from the theme style; text boxes and placeholders have none.
  const ref = child(shape, 'style', 'fillRef')
  const c = ref && num(ref.attrs.idx) > 0 ? colorNode(ref) : undefined
  const styled = c ? colorOf(c, ctx.theme) : null
  return styled ? { fill: { type: 'solid', color: styled }, alpha: 1 } : null
}

/** Rotation (degrees) and see-through amount of a shape, when it has them. */
function fxOf(shape: XNode, alpha = 1): ImportedElement['fx'] | undefined {
  const xfrm = child(shape, 'spPr', 'xfrm') ?? child(shape, 'grpSpPr', 'xfrm')
  let rot = Math.round(num(xfrm?.attrs.rot) / 60000) % 360
  if (rot > 180) rot -= 360
  const blipAlpha = desc(shape, 'alphaModFix')[0]
  const op = Math.round(clamp(alpha * (blipAlpha ? num(blipAlpha.attrs.amt, 100000) / 100000 : 1), 0.05, 1) * 100)
  const fx = { ...(rot ? { rotate: rot } : {}), ...(op < 100 ? { opacity: op } : {}) }
  return Object.keys(fx).length ? fx : undefined
}

interface Source { tree: XNode; rels: Rel[]; decor: boolean } // decor: shapes from the layout or master (no placeholders, no animations)

/** The boxes of one slide: what its layout and master draw behind it, then its own shapes, in PowerPoint's stacking order. */
function extract(sources: Source[], ctx: Ctx, layout: XNode | null, master: XNode | null, bg: string, pic: (path: string | null | undefined) => string | null): ImportedElement[] {
  const elements: ImportedElement[] = []
  let phIndex = 0
  for (const src of sources) {
    for (const s of shapesOf(src.tree, ctx)) {
      const spPr = child(s.node, 'spPr')
      const ph = phOf(s.node)
      if (ph && (src.decor || ['sldNum', 'dt', 'ftr', 'hdr'].includes(ph.type))) continue // placeholders on layouts are only positions; footers are left out
      let box = xfrmOf(spPr)
      if (!box && ph) box = inherited(ph, [layout, master].filter((x): x is XNode => !!x), ctx, phIndex++)
      if (!box) continue
      const b = s.map(box)
      // Keep only what can be seen: Morph decks park shapes beside the slide, and PowerPoint never shows them.
      const x0 = (b.x / ctx.w) * 100, y0 = (b.y / ctx.h) * 100, x1 = x0 + (b.w / ctx.w) * 100, y1 = y0 + (b.h / ctx.h) * 100
      const cx0 = clamp(x0, 0, 100), cy0 = clamp(y0, 0, 100), cx1 = clamp(x1, 0, 100), cy1 = clamp(y1, 0, 100)
      // What PowerPoint actually shows. A rotated shape is judged by where it lands after turning.
      const rot = fxOf(s.node)?.rotate ?? 0
      const turned = Math.abs(rot) % 180 > 1
      const [vx0, vy0, vx1, vy1] = turned ? rotatedBounds(x0, y0, x1, y1, rot, ctx.w / ctx.h) : [x0, y0, x1, y1]
      const visW = clamp(vx1, 0, 100) - clamp(vx0, 0, 100), visH = clamp(vy1, 0, 100) - clamp(vy0, 0, 100)
      const share = visW > 0 && visH > 0 ? (visW * visH) / ((vx1 - vx0) * (vy1 - vy0)) : 0
      const outside = vx0 < -0.05 || vy0 < -0.05 || vx1 > 100.05 || vy1 > 100.05
      // Hairlines at the edge (Morph decks park the next slide's pictures just outside it) are left out: a sliver under 1.5% shows
      // as nothing in PowerPoint, and here it would have to grow to be drawn at all.
      if (outside && (visW < 1.5 || visH < 1.5)) { if (!src.decor) ctx.counts.offSlide++; continue }
      const isPicture = s.kind === 'pic' || (!!child(spPr, 'blipFill') && (child(spPr, 'prstGeom')?.attrs.prst ?? 'rect') === 'rect')
      // Text mostly outside the slide (Morph parks the next slide's title just past the edge) would be squeezed into the sliver that
      // shows, one letter per line. Anything else that is not a plain picture, or is turned, is kept only if most of it shows.
      const textOnly = s.kind === 'sp' && !child(spPr, 'blipFill') && !fillOf(s.node, src.rels, ctx, () => null) && desc(s.node, 't').some((t) => textOf(t).trim() !== '')
      if (outside && textOnly && ((cx1 - cx0) < (x1 - x0) * 0.6 || (cy1 - cy0) < (y1 - y0) * 0.5)) { if (!src.decor) ctx.counts.offSlide++; continue }
      if (outside && (!isPicture || turned) && !textOnly && share < 0.6) { if (!src.decor) ctx.counts.offSlide++; continue }
      const r1 = (n: number) => Math.round(n * 10) / 10
      const w = Math.max(1, r1(cx1 - cx0)), h = Math.max(1, r1(cy1 - cy0))
      const geom = { x: clamp(r1(cx0), 0, 100 - w), y: clamp(r1(cy0), 0, 100 - h), w, h }
      const id = src.decor ? undefined : shapeIdOf(s.node)
      // A picture is stretched to its box as in PowerPoint, minus its own crop (srcRect) and minus what falls outside the slide.
      const cropOf = (): ImportedElement['crop'] => {
        const sr = desc(s.node, 'srcRect')[0]?.attrs ?? {}
        const L = clamp(num(sr.l) / 100000, 0, 0.95), T = clamp(num(sr.t) / 100000, 0, 0.95), R = clamp(num(sr.r) / 100000, 0, 0.95), B = clamp(num(sr.b) / 100000, 0, 0.95)
        const bw = x1 - x0, bh = y1 - y0
        const cl = turned ? 0 : (cx0 - x0) / bw, cr = turned ? 0 : (x1 - cx1) / bw, ct = turned ? 0 : (cy0 - y0) / bh, cb = turned ? 0 : (y1 - cy1) / bh
        const keepW = Math.max(0.02, 1 - L - R), keepH = Math.max(0.02, 1 - T - B)
        const c = { l: L + cl * keepW, r: R + cr * keepW, t: T + ct * keepH, b: B + cb * keepH }
        const r3 = (n: number) => Math.round(clamp(n, 0, 0.98) * 1000) / 1000
        return { l: r3(c.l), t: r3(c.t), r: r3(c.r), b: r3(c.b) }
      }
      if (s.kind === 'pic') {
        const blip = desc(s.node, 'blip')[0]
        const path = pic(blip ? src.rels.find((r) => r.id === blip.attrs['r:embed'])?.target : null)
        if (path) elements.push({ kind: 'image', ...geom, text: '', format: null, media: path, fit: 'cover', crop: cropOf(), fx: fxOf(s.node), shapeId: id })
        continue
      }
      const filled = fillOf(s.node, src.rels, ctx, pic)
      const geomName = child(spPr, 'prstGeom')?.attrs.prst ?? 'rect'
      if (filled) {
        if (filled.fill.type === 'image' && GEOM[geomName] === 'rect') elements.push({ kind: 'image', ...geom, text: '', format: null, media: filled.fill.media, fit: 'cover', crop: cropOf(), fx: fxOf(s.node), shapeId: id })
        else elements.push({ kind: 'shape', ...geom, text: '', format: null, media: null, shape: GEOM[geomName] ?? 'rect', fill: filled.fill, fx: fxOf(s.node, filled.alpha), shapeId: id })
      }
      const behind = filled?.fill.type === 'solid' ? filled.fill.color : filled?.fill.type === 'gradient' ? filled.fill.from : bg
      const t = textBody(s.node, ctx, ph, behind, phStyle(ph, layout, master, ctx))
      if (t) {
        elements.push({ kind: 'text', ...geom, text: t.text, format: t.format, media: null, ...(rot ? { fx: { rotate: rot } } : {}), shapeId: id, paragraphs: t.paras })
      }
    }
  }
  return elements
}

const STYLE_WEIGHTS: [RegExp, number][] = [[/\s+(thin|hairline)$/i, 100], [/\s+(extra|ultra)[\s-]?light$/i, 200], [/\s+light$/i, 300], [/\s+(regular|book|normal)$/i, 400],
  [/\s+medium$/i, 500], [/\s+(semi|demi)[\s-]?bold$/i, 600], [/\s+bold$/i, 700], [/\s+(extra|ultra)[\s-]?bold$/i, 800], [/\s+(black|heavy)$/i, 900]]
/** Splits a font name such as "Montserrat SemiBold Italic" into its family and weight (PowerPoint often names a weight as its own font). */
export function splitFontStyle(name: string): { family: string; weight?: number; italic?: boolean } {
  let family = name.trim(), italic = false
  if (/\s+italic$/i.test(family)) { italic = true; family = family.replace(/\s+italic$/i, '') }
  for (const [re, w] of STYLE_WEIGHTS) if (re.test(family)) return { family: family.replace(re, ''), ...(w !== 400 ? { weight: w } : {}), ...(italic ? { italic } : {}) }
  return { family, ...(italic ? { italic } : {}) }
}

/** Where a box turned by `deg` lands (its outer bounds), in percent of a slide `aspect` wide per tall. */
function rotatedBounds(x0: number, y0: number, x1: number, y1: number, deg: number, aspect: number): [number, number, number, number] {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  const w = (x1 - x0) * aspect, h = y1 - y0 // in the same units both ways
  const a = (deg * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a))
  const W = (w * c + h * s) / aspect, H = w * s + h * c
  return [cx - W / 2, cy - H / 2, cx + W / 2, cy + H / 2]
}

const shapeIdOf = (shape: XNode): string | undefined => desc(shape, 'cNvPr')[0]?.attrs.id

const TRANSITION_MS: Record<string, number> = { slow: 1000, med: 750, fast: 500 }
const TRANSITION_OF: Record<string, TransitionType> = {
  cut: 'cut', fade: 'dissolve', dissolve: 'dissolve', morph: 'dissolve', push: 'push', cover: 'push', pull: 'push', wipe: 'wipe',
  zoom: 'zoom', split: 'wipe', blinds: 'wipe', randomBar: 'wipe', strips: 'wipe', comb: 'wipe'
}

/** How PowerPoint brings a slide in, and how long it waits before moving on by itself. */
export function parseTransition(root: XNode): { transition: SlideTransition | null; advanceSec: number | null } {
  const t = desc(root, 'transition')[0]
  if (!t) return { transition: null, advanceSec: null }
  const effect = t.children.find((c): c is XNode => typeof c !== 'string' && c.name !== 'sndAc')
  const name = effect?.name ?? 'cut'
  const spd = t.attrs.spd ?? 'med'
  const dur = num(t.attrs['p14:dur'], 0)
  const ms = dur > 0 ? dur : TRANSITION_MS[spd] ?? 750
  const type: TransitionType = name === 'fade' && effect?.attrs.thruBlk === '1' ? 'fade' : TRANSITION_OF[name] ?? 'dissolve'
  const adv = num(t.attrs.advTm, 0)
  return {
    transition: type === 'cut' && !effect ? null : { type, durationMs: type === 'cut' ? 0 : clamp(Math.round(ms), 100, 3000) },
    advanceSec: adv >= 500 ? clamp(Math.round(adv / 1000), 1, 3600) : null
  }
}

interface AnimEntry { shapeId: string; para: [number, number] | null; anim: ElementAnimation }

const FLY_FROM: Record<string, ElementAnimType> = { '1': 'slide-down', '2': 'slide-left', '4': 'slide-up', '8': 'slide-right' }
const WIPE_FROM: Record<string, ElementAnimType> = { '1': 'wipe-from-top', '2': 'wipe-from-right', '4': 'wipe-from-bottom', '8': 'wipe-from-left' }

/** Reads the main click sequence: each outer step is a click (or plays by itself when it begins "after previous" at the start). */
export function parseTiming(root: XNode, tally: Tally = { unsupported: 0, extra: 0, approximated: 0 }): AnimEntry[] {
  const seq = desc(root, 'cTn').find((c) => c.attrs.nodeType === 'mainSeq')
  const list = seq ? kids(seq, 'childTnLst')[0] : undefined
  if (!list) return []
  const out: AnimEntry[] = []
  let clicks = 0
  const startDelay = (c: XNode): number => {
    const cond = kids(kids(c, 'stCondLst')[0] ?? c, 'cond')[0]
    const d = Number(cond?.attrs.delay)
    return Number.isFinite(d) && d > 0 ? d : 0
  }
  for (const par of kids(list, 'par')) {
    const outer = kids(par, 'cTn')[0]
    if (!outer) continue
    const conds = desc(kids(outer, 'stCondLst')[0] ?? outer, 'cond')
    const auto = conds.some((c) => c.attrs.evt === 'onBegin')
    const step = auto ? 0 : Math.min(MAX_BUILD_STEPS, ++clicks)
    const walk = (node: XNode, acc: number): void => {
      for (const c of node.children) {
        if (typeof c === 'string') continue
        if (c.name === 'cTn') {
          const here = acc + (c === outer ? 0 : startDelay(c))
          const cls = c.attrs.presetClass
          if (cls) { effect(c, here, step); continue }
          walk(c, here)
        } else walk(c, acc)
      }
    }
    walk(outer, 0)
  }
  function effect(c: XNode, delay: number, step: number): void {
    const cls = c.attrs.presetClass
    if (cls !== 'entr' && cls !== 'exit') { tally.unsupported++; return }
    const tgt = desc(c, 'spTgt')[0]
    if (!tgt?.attrs.spid) return
    const rg = desc(tgt, 'pRg')[0]
    const para: [number, number] | null = rg ? [num(rg.attrs.st), num(rg.attrs.end, num(rg.attrs.st))] : null
    const id = c.attrs.presetID ?? ''
    const sub = c.attrs.presetSubtype ?? ''
    let type: ElementAnimType
    let exact = true
    if (id === '1') type = 'appear'
    else if (id === '10') type = 'fade'
    else if (id === '2' && FLY_FROM[sub]) type = FLY_FROM[sub]
    else if (id === '22' && WIPE_FROM[sub]) type = WIPE_FROM[sub]
    else if (id === '53' || id === '23') type = 'zoom'
    else if (id === '3' || id === '16') { type = 'fade'; exact = false }
    else { type = 'fade'; exact = false }
    if (cls === 'entr' && !exact) tally.approximated++
    const durs = desc(c, 'cTn').concat(c).map((x) => Number(x.attrs.dur)).filter((d) => Number.isFinite(d) && d > 0)
    const durationMs = clamp(Math.round(Math.max(0, ...durs)) || 500, 50, 5000)
    out.push({
      shapeId: tgt.attrs.spid, para,
      anim: { type: cls === 'exit' && type === 'appear' ? 'fade' : type, delayMs: clamp(Math.round(delay), 0, 20000), durationMs: type === 'appear' ? 50 : durationMs, step, ...(cls === 'exit' ? { exit: true } : {}) }
    })
  }
  return out
}

/**
 * Attaches the animations to the boxes they target. A text box whose paragraphs animate separately (bullets that come in
 * one by one) is split into one box per paragraph, laid out top to bottom inside the original box.
 */
export function applyAnimations(elements: ImportedElement[], entries: AnimEntry[], tally: Tally = { unsupported: 0, extra: 0, approximated: 0 }): ImportedElement[] {
  if (entries.length === 0) return elements
  const out: ImportedElement[] = []
  for (const el of elements) {
    const mine = entries.filter((e) => e.shapeId === el.shapeId)
    if (mine.length === 0 || !el.shapeId) { out.push(el); continue }
    const perPara = el.kind === 'text' && el.paragraphs && mine.some((e) => e.para)
    if (!perPara) {
      const whole = mine.filter((e) => !e.para || el.kind === 'image')
      const first = (whole.length ? whole : mine)[0]
      tally.extra += Math.max(0, mine.length - 1)
      out.push({ ...el, anim: first.anim })
      continue
    }
    const paras = el.paragraphs!
    const weight = paras.map((t) => (t === '' ? 0.6 : Math.max(1, t.split('\n').length)))
    const total = weight.reduce((a, b) => a + b, 0) || 1
    let y = el.y
    paras.forEach((text, i) => {
      const h = (el.h * weight[i]) / total
      if (text.trim()) {
        const anim = mine.find((e) => e.para && i >= e.para[0] && i <= e.para[1])?.anim ?? mine.find((e) => !e.para)?.anim ?? null
        out.push({ ...el, y: round(y), h: Math.max(4, round(h)), text, anim, paragraphs: undefined, shapeId: undefined })
      }
      y += h
    })
  }
  return out
}

export function readPptx(files: Files, fallbackTitle = 'Imported presentation'): ImportedDeck {
  const pres = xmlOf(files, 'ppt/presentation.xml')
  if (!pres) throw new Error('This does not look like a PowerPoint (.pptx) file.')
  const sz = desc(pres, 'sldSz')[0]
  const ctx: Ctx = {
    fonts: readThemeFonts(files), usedFonts: new Set(), files, theme: readTheme(files), w: num(sz?.attrs.cx, 9144000) || 9144000, h: num(sz?.attrs.cy, 6858000) || 6858000,
    warnings: new Set(), counts: { skipped: 0, badPictures: new Set(), offSlide: 0 }, defaultText: {}
  }
  ctx.defaultText = levelOne(desc(pres, 'defaultTextStyle')[0], ctx)
  const rels = new Map(relsOf(files, 'ppt/presentation.xml').map((r) => [r.id, r]))
  const order = desc(pres, 'sldId').map((s) => rels.get(s.attrs['r:id'] ?? '')?.target).filter((t): t is string => !!t && files.has(t))
  if (order.length === 0) throw new Error('This presentation has no slides.')
  if (order.length > MAX_SLIDES) ctx.warnings.add(`Only the first ${MAX_SLIDES} of ${order.length} slides were imported.`)

  const media = new Set<string>()
  const pic = (path: string | null | undefined): string | null => {
    if (!path || !files.has(path)) return null
    if (!/\.(png|jpe?g|gif|webp)$/i.test(path)) { ctx.counts.badPictures.add(path.split('.').pop()?.toLowerCase() ?? '?'); return null }
    media.add(path)
    return path
  }

  const tally: Tally = { unsupported: 0, extra: 0, approximated: 0 }
  const slides: ImportedSlide[] = []
  for (const [n, slideFile] of order.slice(0, MAX_SLIDES).entries()) {
    const root = xmlOf(files, slideFile)
    if (!root) { ctx.warnings.add(`Slide ${n + 1} could not be read and was skipped.`); continue }
    const srels = relsOf(files, slideFile)
    const layoutFile = srels.find((r) => r.type.endsWith('/slideLayout'))?.target
    const layout = layoutFile ? xmlOf(files, layoutFile) : null
    const masterFile = layoutFile ? relsOf(files, layoutFile).find((r) => r.type.endsWith('/slideMaster'))?.target : undefined
    const master = masterFile ? xmlOf(files, masterFile) : null

    // Background: the slide's own, else its layout's, else its master's, else white.
    const bgSlide = backgroundOf(root, files, slideFile, ctx.theme)
      ?? (layout && layoutFile ? backgroundOf(layout, files, layoutFile, ctx.theme) : null)
      ?? (master && masterFile ? backgroundOf(master, files, masterFile, ctx.theme) : null)
    const bg = bgSlide?.color ?? '#ffffff'

    // What the layout and master draw (logos, photos, bands of colour) goes behind the slide's own shapes, unless the slide hides it.
    const sources: Source[] = []
    const treeOf = (x: XNode | null) => (x ? desc(x, 'spTree')[0] : undefined)
    const showMaster = (x: XNode | null) => !x || x.attrs.showMasterSp !== '0'
    if (showMaster(root) && showMaster(layout) && treeOf(master) && masterFile) sources.push({ tree: treeOf(master)!, rels: relsOf(files, masterFile), decor: true })
    if (showMaster(root) && treeOf(layout) && layoutFile) sources.push({ tree: treeOf(layout)!, rels: relsOf(files, layoutFile), decor: true })
    const tree = treeOf(root)
    if (tree) sources.push({ tree, rels: srels, decor: false })
    const elements = extract(sources, ctx, layout, master, bg, pic)

    // Speaker notes become the slide's private notes.
    let notes = ''
    const notesFile = srels.find((r) => r.type.endsWith('/notesSlide'))?.target
    const nroot = notesFile ? xmlOf(files, notesFile) : null
    if (nroot) {
      notes = desc(nroot, 'sp').filter((sp) => phOf(sp)?.type === 'body')
        .map((sp) => kids(child(sp, 'txBody') ?? { name: '', attrs: {}, children: [] }, 'p').map((p) => desc(p, 't').map(textOf).join('')).join('\n').trim())
        .filter(Boolean).join('\n')
    }
    const trans = parseTransition(root)
    const anims = parseTiming(root, tally)
    slides.push({
      name: `Slide ${n + 1}`, background: bgSlide?.color ?? null, backgroundMedia: pic(bgSlide?.image),
      elements: applyAnimations(elements, anims, tally), notes, transition: trans.transition, advanceSec: trans.advanceSec
    })
  }

  if (ctx.counts.offSlide) ctx.warnings.add(`${ctx.counts.offSlide} shape${ctx.counts.offSlide === 1 ? ' sits' : 's sit'} outside the slide (as Morph decks do between slides) and ${ctx.counts.offSlide === 1 ? 'was' : 'were'} left out, as PowerPoint never shows ${ctx.counts.offSlide === 1 ? 'it' : 'them'}.`)
  if (ctx.counts.skipped) ctx.warnings.add(`${ctx.counts.skipped} table, chart or diagram${ctx.counts.skipped === 1 ? ' was' : 's were'} left out. Put them in as pictures if you need them.`)
  if (ctx.counts.badPictures.size) ctx.warnings.add(`Pictures in ${[...ctx.counts.badPictures].join(', ')} format were left out. Only PNG, JPEG, GIF and WebP pictures can be used.`)
  if (tally.unsupported) ctx.warnings.add(`${tally.unsupported} emphasis or motion-path effect${tally.unsupported === 1 ? ' was' : 's were'} left out. Entrances and exits are kept.`)
  if (tally.extra) ctx.warnings.add(`${tally.extra} box${tally.extra === 1 ? ' has' : 'es have'} more than one animation; only the first is kept.`)
  if (tally.approximated) ctx.warnings.add(`${tally.approximated} animation${tally.approximated === 1 ? ' has' : 's have'} no exact match here and play${tally.approximated === 1 ? 's' : ''} as a fade.`)

  const core = xmlOf(files, 'docProps/core.xml')
  const title = (core ? desc(core, 'title')[0] : undefined)
  return { title: (title ? textOf(title).trim() : '') || fallbackTitle, slides, media: [...media], warnings: [...ctx.warnings], fonts: [...ctx.usedFonts] }
}
