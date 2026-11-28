import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Bold, Check, Highlighter, Italic, RemoveFormatting, Strikethrough, Underline } from 'lucide-react'
import { textFxCss } from '@shared/design'
import { parseRich, toMarkup, type RichRun } from '@shared/richText'
import type { SlideElement, TextFormat } from '@shared/types'
import { textStyle, vAlign } from '../components/OutputView'

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')

/** Markup (shared/richText) as editable HTML: only b, i, u, s and spans with a colour or highlight. All words are escaped. */
function toHtml(markup: string): string {
  return parseRich(markup).map((r) => {
    let t = esc(r.text)
    if (r.s) t = `<s>${t}</s>`
    if (r.u) t = `<u>${t}</u>`
    if (r.i) t = `<i>${t}</i>`
    if (r.b) t = `<b>${t}</b>`
    if (r.mark) t = `<span style="background-color:${r.mark}">${t}</span>`
    if (r.color) t = `<span style="color:${r.color}">${t}</span>`
    return t
  }).join('')
}

const hexOf = (css: string): string | undefined => {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(css.trim())
  if (m) { if (m[4] !== undefined && Number(m[4]) === 0) return undefined; return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('') }
  return /^#[0-9a-f]{6}$/i.test(css.trim()) ? css.trim().toLowerCase() : undefined
}

/** What the person typed and formatted, read back from the editable box as markup. Block breaks and <br> become new lines. */
export function htmlToMarkup(root: HTMLElement, base: { color: string }): string {
  const runs: RichRun[] = []
  const walk = (n: Node, st: Omit<RichRun, 'text'>, first: { v: boolean }) => {
    if (n.nodeType === Node.TEXT_NODE) { runs.push({ text: n.textContent ?? '', ...st }); first.v = false; return }
    if (!(n instanceof HTMLElement)) return
    const tag = n.tagName
    if (tag === 'BR') { runs.push({ text: '\n', ...st }); return }
    const block = tag === 'DIV' || tag === 'P'
    if (block && !first.v) runs.push({ text: '\n' })
    const next = { ...st }
    if (tag === 'B' || tag === 'STRONG') next.b = true
    if (tag === 'I' || tag === 'EM') next.i = true
    if (tag === 'U') next.u = true
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') next.s = true
    if (tag === 'FONT' && n.getAttribute('color')) next.color = hexOf(n.getAttribute('color')!) ?? next.color
    const cs = n.style
    if (cs.fontWeight === 'bold' || Number(cs.fontWeight) >= 600) next.b = true
    if (cs.fontWeight === 'normal' || (cs.fontWeight && Number(cs.fontWeight) < 600)) next.b = false
    if (cs.fontStyle === 'italic') next.i = true
    const deco = `${cs.textDecoration} ${cs.textDecorationLine}`
    if (deco.includes('underline')) next.u = true
    if (deco.includes('line-through')) next.s = true
    if (cs.color) { const c = hexOf(cs.color); if (c && c !== base.color.toLowerCase()) next.color = c }
    if (cs.backgroundColor) { const c = hexOf(cs.backgroundColor); if (c) next.mark = c }
    for (const k of Array.from(n.childNodes)) walk(k, next, first)
    if (block) first.v = false
  }
  const first = { v: true }
  for (const k of Array.from(root.childNodes)) walk(k, {}, first)
  // Through the parser once more, so equal neighbours merge and the text is in its tidy form.
  return toMarkup(parseRich(toMarkup(runs.map((r) => ({ ...r, b: r.b || undefined, i: r.i || undefined, u: r.u || undefined, s: r.s || undefined })))))
}

/**
 * Typing straight into a text box on the slide: the words appear in the slide's own font, size and colour, exactly where they
 * will be. Select words and use the small toolbar (or Ctrl+B, Ctrl+I, Ctrl+U) to make them bold, italic, underlined, struck
 * through, another colour or highlighted. Escape, Done or a click outside the box finishes.
 */
export function InlineTextEditor({ el, f, w, h, scale, onChange, onDone }: {
  el: SlideElement; f: TextFormat; w: number; h: number; scale: number
  onChange: (markup: string) => void; onDone: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const [fg, setFg] = useState(f.color === '#ffffff' ? '#facc15' : '#ffffff')
  const [hl, setHl] = useState('#facc15')
  useLayoutEffect(() => {
    const b = box.current
    if (!b) return
    b.innerHTML = toHtml(el.text)
    b.focus()
    const r = document.createRange(); r.selectNodeContents(b)
    const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(r)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Node
      if (box.current?.contains(t) || bar.current?.contains(t)) return
      onDone()
    }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [onDone])
  // The words picked last, kept while a colour picker has the focus, so its colour goes to them.
  const range = useRef<Range | null>(null)
  useEffect(() => {
    const keep = () => { const s = window.getSelection(); if (s && s.rangeCount && box.current?.contains(s.anchorNode)) range.current = s.getRangeAt(0).cloneRange() }
    document.addEventListener('selectionchange', keep)
    return () => document.removeEventListener('selectionchange', keep)
  }, [])
  const sync = () => { if (box.current) onChange(htmlToMarkup(box.current, f)) }
  const cmd = (name: string, value?: string) => {
    box.current?.focus()
    if (range.current) { const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(range.current) }
    document.execCommand('styleWithCSS', false, name === 'hiliteColor' || name === 'foreColor' ? 'true' : 'false')
    document.execCommand(name, false, value)
    sync()
  }
  const tool = 'grid h-8 w-8 place-items-center rounded-md text-ink hover:bg-raised'
  const px = { left: (el.x / 100) * w, top: (el.y / 100) * h, width: (el.w / 100) * w, height: (el.h / 100) * h }
  return (
    <>
      <div ref={bar} role="toolbar" aria-label="Format the selected words" onPointerDown={(e) => e.stopPropagation()}
        className="pop-in absolute z-20 flex items-center gap-0.5 rounded-lg border border-line bg-panel p-1 shadow-pop"
        style={{ left: Math.max(0, px.left * scale), top: Math.max(0, px.top * scale - 44) }}>
        {([['bold', Bold, 'Bold (Ctrl+B)'], ['italic', Italic, 'Italic (Ctrl+I)'], ['underline', Underline, 'Underline (Ctrl+U)'], ['strikeThrough', Strikethrough, 'Strike through']] as const).map(([c, Icon, label]) => (
          <button key={c} type="button" aria-label={label} title={label} className={tool} onMouseDown={(e) => { e.preventDefault(); cmd(c) }}><Icon size={15} /></button>
        ))}
        <button type="button" aria-label="Colour the selected words" title="Colour the selected words" className={tool} onMouseDown={(e) => { e.preventDefault(); cmd('foreColor', fg) }}>
          <span className="text-[13px] font-bold leading-none" style={{ borderBottom: `3px solid ${fg}` }}>A</span>
        </button>
        <input type="color" aria-label="Choose the word colour" title="Choose the word colour" value={fg} onChange={(e) => { setFg(e.target.value); cmd('foreColor', e.target.value) }} className="h-6 w-4 cursor-pointer rounded border-0 bg-transparent p-0" />
        <button type="button" aria-label="Highlight the selected words" title="Highlight the selected words" className={tool} onMouseDown={(e) => { e.preventDefault(); cmd('hiliteColor', hl) }}>
          <Highlighter size={15} style={{ color: hl }} />
        </button>
        <input type="color" aria-label="Highlight colour" title="Choose the highlight colour" value={hl} onChange={(e) => { setHl(e.target.value); cmd('hiliteColor', e.target.value) }} className="h-6 w-4 cursor-pointer rounded border-0 bg-transparent p-0" />
        <button type="button" aria-label="Clear formatting" title="Clear the formatting of the selected words" className={tool} onMouseDown={(e) => { e.preventDefault(); cmd('removeFormat') }}><RemoveFormatting size={15} /></button>
        <span className="mx-1 h-5 w-px bg-line" aria-hidden />
        <button type="button" className="flex h-8 items-center gap-1 rounded-md bg-preview px-2.5 text-xs font-semibold text-onaccent" onMouseDown={(e) => { e.preventDefault(); sync(); onDone() }}><Check size={14} /> Done</button>
      </div>
      <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, transform: `scale(${scale})`, transformOrigin: '0 0', pointerEvents: 'none' }}>
        <div style={{ position: 'absolute', ...px, display: 'flex', alignItems: vAlign(f), justifyContent: 'center', boxSizing: 'border-box', pointerEvents: 'auto', outline: '2px solid #3aa6ff', background: 'rgba(58,166,255,0.06)' }}
          onPointerDown={(e) => e.stopPropagation()}>
          <div ref={box} contentEditable suppressContentEditableWarning role="textbox" aria-multiline aria-label="Text box text" spellCheck
            onInput={sync}
            onKeyDown={(e) => {
              e.stopPropagation() // typing never triggers the app's shortcuts
              if (e.key === 'Escape') { e.preventDefault(); sync(); onDone() }
            }}
            onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); sync() }}
            style={{ width: '100%', minHeight: '1em', outline: 'none', cursor: 'text', caretColor: f.color, ...textStyle(f, h), ...textFxCss(el.fx, f.shadow) }} />
        </div>
      </div>
    </>
  )
}
