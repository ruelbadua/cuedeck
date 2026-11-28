/** Small, safe XML reader for import. No DTDs, no external or custom entities (so no XXE), depth-limited. */
export interface XNode { name: string; attrs: Record<string, string>; children: (XNode | string)[] }

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
export const decodeEntities = (s: string): string =>
  s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m
    }
    return NAMED[e] ?? m
  })

const local = (n: string) => n.slice(n.indexOf(':') + 1)

export function parseXml(src: string): XNode {
  const s = src.replace(/^\uFEFF/, '')
  const stack: XNode[] = []
  let root: XNode | null = null
  let i = 0
  const text = (t: string) => { if (t && stack.length) stack[stack.length - 1].children.push(t) }
  while (i < s.length) {
    const lt = s.indexOf('<', i)
    if (lt < 0) { text(decodeEntities(s.slice(i))); break }
    text(decodeEntities(s.slice(i, lt)))
    if (s.startsWith('<!--', lt)) {
      const e = s.indexOf('-->', lt + 4)
      if (e < 0) throw new Error('Unterminated comment')
      i = e + 3
    } else if (s.startsWith('<![CDATA[', lt)) {
      const e = s.indexOf(']]>', lt + 9)
      if (e < 0) throw new Error('Unterminated CDATA')
      text(s.slice(lt + 9, e))
      i = e + 3
    } else if (s.startsWith('<?', lt)) {
      const e = s.indexOf('?>', lt + 2)
      if (e < 0) throw new Error('Unterminated declaration')
      i = e + 2
    } else if (s.startsWith('<!', lt)) {
      // DOCTYPE: skipped entirely, including any internal subset. Nothing in it is ever expanded.
      let depth = 0
      let j = lt + 2
      for (; j < s.length; j++) {
        if (s[j] === '[') depth++
        else if (s[j] === ']') depth--
        else if (s[j] === '>' && depth <= 0) break
      }
      if (j >= s.length) throw new Error('Unterminated declaration')
      i = j + 1
    } else if (s[lt + 1] === '/') {
      const e = s.indexOf('>', lt)
      if (e < 0) throw new Error('Unterminated tag')
      const name = local(s.slice(lt + 2, e).trim())
      const open = stack.pop()
      if (!open || open.name !== name) throw new Error(`Mismatched closing tag </${name}>`)
      i = e + 1
    } else {
      let j = lt + 1
      let quote = ''
      for (; j < s.length; j++) {
        const c = s[j]
        if (quote) { if (c === quote) quote = '' } else if (c === '"' || c === "'") quote = c
        else if (c === '>') break
      }
      if (j >= s.length) throw new Error('Unterminated tag')
      let inner = s.slice(lt + 1, j)
      const selfClose = inner.endsWith('/')
      if (selfClose) inner = inner.slice(0, -1)
      const nm = /^[^\s/]+/.exec(inner)
      if (!nm) throw new Error('Malformed tag')
      const attrs: Record<string, string> = {}
      const re = /([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
      let m: RegExpExecArray | null
      while ((m = re.exec(inner.slice(nm[0].length)))) { const v = decodeEntities(m[2] ?? m[3] ?? ''); attrs[local(m[1])] = v; if (m[1].includes(':')) attrs[m[1]] = v } // `r:id` is also kept whole, because `id` alone is ambiguous
      const node: XNode = { name: local(nm[0]), attrs, children: [] }
      if (stack.length) stack[stack.length - 1].children.push(node)
      else if (root) throw new Error('More than one root element')
      else root = node
      if (!selfClose) {
        stack.push(node)
        if (stack.length > 100) throw new Error('XML is nested too deeply')
      }
      i = j + 1
    }
  }
  if (stack.length) throw new Error(`Unclosed tag <${stack[stack.length - 1].name}>`)
  if (!root) throw new Error('No XML content found')
  return root
}

export const kids = (n: XNode, name: string): XNode[] =>
  n.children.filter((c): c is XNode => typeof c !== 'string' && c.name === name)

/** Plain text of a node (children concatenated). */
export function textOf(n: XNode): string {
  return n.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join('')
}

export const escapeXml = (s: string): string =>
  s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c] as string)
