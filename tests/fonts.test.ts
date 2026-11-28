import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { FontLibrary } from '../src/main/fontLibrary'
import { fontFaceCss, fontFileName, googleCssUrl, isSystemFont, parseGoogleCss } from '../src/shared/fonts'

const CSS = `/* cyrillic */
@font-face { font-family: 'Outfit'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/s/outfit/v1/cyr.woff2) format('woff2'); unicode-range: U+0400-045F; }
/* latin-ext */
@font-face { font-family: 'Outfit'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/s/outfit/v1/ext.woff2) format('woff2'); unicode-range: U+0100-02BA, U+1E00-1E9F; }
/* latin */
@font-face { font-family: 'Outfit'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/s/outfit/v1/lat.woff2) format('woff2'); unicode-range: U+0000-00FF, U+2000-206F; }`

describe('fonts for imported presentations', () => {
  it('reads the Latin files from a Google Fonts stylesheet and writes @font-face rules', () => {
    const faces = parseGoogleCss(CSS)
    expect(faces.map((f) => f.subset)).toEqual(['latin-ext', 'latin'])
    expect(faces[1]).toMatchObject({ weight: 400, style: 'normal', url: 'https://fonts.gstatic.com/s/outfit/v1/lat.woff2', range: 'U+0000-00FF, U+2000-206F' })
    expect(googleCssUrl('Bebas Neue', 700)).toBe('https://fonts.googleapis.com/css2?family=Bebas+Neue:wght@700&display=swap')
    expect(fontFileName('Bebas Neue', 700, 'normal', 'latin')).toBe('bebas-neue-700-latin.woff2')
    const css = fontFaceCss([{ family: 'Outfit', weight: 400, style: 'normal', file: 'outfit-400-latin.woff2', range: 'U+0000-00FF' }, { family: 'Bad"}', weight: 400, style: 'normal', file: 'x.woff2', range: '' }], (f) => `media://font/${f}`)
    expect(css).toBe('@font-face{font-family:"Outfit";font-style:normal;font-weight:400;font-display:swap;src:url("media://font/outfit-400-latin.woff2") format("woff2");unicode-range:U+0000-00FF;}')
    expect(isSystemFont('Calibri')).toBe(true); expect(isSystemFont('Italiana')).toBe(false)
  })
  it('downloads a missing font once, skips fonts the computer has, and reports ones it cannot find', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fonts-'))
    try {
      const asked: string[] = []
      const fake = (async (url: string) => {
        asked.push(url)
        if (url.includes('family=Outfit&')) return new Response(CSS)
        if (url.includes('family=Outfit:wght@700')) return new Response('', { status: 400 })
        if (url.endsWith('.woff2')) return new Response(Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(200)]))
        return new Response('', { status: 400 })
      }) as unknown as typeof fetch
      let told = 0
      const lib = new FontLibrary(dir, () => { told++ }, fake, async () => new Set(['my installed font']))
      const r = await lib.ensure(['Outfit', 'Calibri', 'My Installed Font', 'Not A Font'])
      expect(r).toEqual({ added: ['Outfit'], missing: ['Not A Font'] })
      expect(readdirSync(dir).sort()).toEqual(['index.json', 'outfit-400-latin-ext.woff2', 'outfit-400-latin.woff2'])
      expect(asked.some((u) => /Calibri|Installed/.test(u))).toBe(false)
      expect(told).toBe(1)
      const again = await new FontLibrary(dir, () => {}, fake).ensure(['Outfit']) // remembered: not downloaded twice
      expect(again.added).toEqual([])
      expect(JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'))).toHaveLength(2)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
  it('refuses something that is not a font file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fonts-'))
    try {
      const fake = (async (url: string) => (url.endsWith('.woff2') ? new Response('<html>not a font</html>'.padEnd(300)) : url.includes('wght') ? new Response('', { status: 400 }) : new Response(CSS))) as unknown as typeof fetch
      expect(await new FontLibrary(dir, () => {}, fake).ensure(['Outfit'])).toEqual({ added: [], missing: ['Outfit'] })
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('font weights named in the deck', () => {
  it('splits style names and downloads that weight with regular and bold', async () => {
    const { splitFontStyle } = await import('../src/shared/pptx')
    expect(splitFontStyle('Montserrat SemiBold Italic')).toEqual({ family: 'Montserrat', weight: 600, italic: true })
    expect(splitFontStyle('Raleway Light')).toEqual({ family: 'Raleway', weight: 300 })
    expect(splitFontStyle('Open Sans')).toEqual({ family: 'Open Sans' })
    expect(splitFontStyle('Bebas Neue Regular')).toEqual({ family: 'Bebas Neue' })
    const dir = mkdtempSync(join(tmpdir(), 'fonts-'))
    try {
      const asked: string[] = []
      const fake = (async (url: string) => {
        asked.push(url)
        if (url.endsWith('.woff2')) return new Response(Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(200)]))
        const w = /wght@(\d+)/.exec(url)?.[1] ?? '400'
        return new Response(`/* latin */\n@font-face { font-family: 'Raleway'; font-style: normal; font-weight: ${w}; src: url(https://fonts.gstatic.com/s/raleway/${w}.woff2) format('woff2'); unicode-range: U+0000-00FF; }`)
      }) as unknown as typeof fetch
      const lib = new FontLibrary(dir, () => {}, fake)
      expect((await lib.ensure(['Raleway:300'])).added).toEqual(['Raleway'])
      expect((await lib.list()).map((f) => f.weight).sort()).toEqual([300, 400, 700])
      asked.length = 0
      await lib.ensure(['Raleway:300', 'Raleway'])
      expect(asked).toEqual([]) // nothing new to fetch
      await lib.ensure(['Raleway:600'])
      expect(asked.filter((u) => u.includes('css2'))).toEqual(['https://fonts.googleapis.com/css2?family=Raleway:wght@600&display=swap'])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
