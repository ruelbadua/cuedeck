/**
 * Formatting inside a text box, for parts of the text: <b>bold</b>, <i>italic</i>, <u>underline</u>, <s>strike</s>,
 * <color #rrggbb>colour</color> and <mark #rrggbb>highlight</mark>. Anything else, including a tag that is not closed properly or
 * a colour that is not #rrggbb, is shown as plain text, so ordinary words with a "<" in them are never lost. Text is only ever drawn as
 * text (never as HTML), so markup cannot inject anything.
 */
export interface RichRun { text: string; b?: boolean; i?: boolean; u?: boolean; s?: boolean; color?: string; mark?: string }

/** Self-contained (no outside names) so the browser-source page can carry the same code. */
export function parseRich(src: string): { text: string; b?: boolean; i?: boolean; u?: boolean; s?: boolean; color?: string; mark?: string }[] {
  const re = /<(\/?)(b|i|u|s|color|mark)(?:\s+(#[0-9a-fA-F]{6}))?>/g
  const out: { text: string; b?: boolean; i?: boolean; u?: boolean; s?: boolean; color?: string; mark?: string }[] = []
  const stack: { tag: string; value?: string }[] = []
  let last = 0
  const style = () => {
    const st: { b?: boolean; i?: boolean; u?: boolean; s?: boolean; color?: string; mark?: string } = {}
    for (const t of stack) {
      if (t.tag === 'color') st.color = t.value
      else if (t.tag === 'mark') st.mark = t.value
      else (st as Record<string, unknown>)[t.tag] = true
    }
    return st
  }
  const push = (text: string) => {
    if (!text) return
    const st = style()
    const prev = out[out.length - 1]
    if (prev && prev.b === st.b && prev.i === st.i && prev.u === st.u && prev.s === st.s && prev.color === st.color && prev.mark === st.mark) prev.text += text
    else out.push({ text, ...st })
  }
  let m: RegExpExecArray | null
  while ((m = re.exec(src)) !== null) {
    const [whole, close, tag, value] = m
    const needsValue = tag === 'color' || tag === 'mark'
    let ok = false
    if (!close && (needsValue ? !!value : !value)) ok = true
    else if (close && !value) ok = stack.some((t) => t.tag === tag)
    push(src.slice(last, m.index))
    if (!ok) { push(whole); last = m.index + whole.length; continue }
    if (!close) stack.push({ tag, value: value?.toLowerCase() })
    else { for (let k = stack.length - 1; k >= 0; k--) if (stack[k].tag === tag) { stack.splice(k, 1); break } }
    last = m.index + whole.length
  }
  push(src.slice(last))
  for (const r of out) for (const k of ['b', 'i', 'u', 's', 'color', 'mark'] as const) if (r[k] === undefined) delete r[k]
  return out
}

/** The words without formatting (for the stage display, search and anywhere plain text is shown). */
export const plainText = (src: string): string => (src.includes('<') ? parseRich(src).map((r) => r.text).join('') : src)

/** Whether a text uses any formatting. */
export const isRich = (src: string): boolean => src.includes('<') && parseRich(src).some((r) => r.b || r.i || r.u || r.s || r.color || r.mark)

/** Runs back to markup, tags always in the same order, so the same formatting always gives the same text. */
export function toMarkup(runs: RichRun[]): string {
  let out = ''
  for (const r of runs) {
    if (!r.text) continue
    let t = r.text
    if (r.s) t = `<s>${t}</s>`
    if (r.u) t = `<u>${t}</u>`
    if (r.i) t = `<i>${t}</i>`
    if (r.b) t = `<b>${t}</b>`
    if (r.mark) t = `<mark ${r.mark}>${t}</mark>`
    if (r.color) t = `<color ${r.color}>${t}</color>`
    out += t
  }
  return out
}
