import { promises as fs } from 'fs'
import { join } from 'path'
import { fontFileName, googleCssUrl, isFontFile, isSystemFont, parseGoogleCss, type FontFile } from '@shared/fonts'

// Google sends woff2 (the smallest files) to current browsers.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'

/**
 * The fonts the app has added for imported presentations: kept in a folder next to the media library, listed in index.json, and
 * served to every window. A font is downloaded once, from Google Fonts only, and only when this computer does not have it.
 */
export class FontLibrary {
  private fonts: FontFile[] = []
  private loaded = false
  constructor(public readonly dir: string, private onChange: (f: FontFile[]) => void = () => {}, private fetchImpl: typeof fetch = fetch, private installed: () => Promise<Set<string>> = async () => new Set()) {}

  /** The list as last read (call list() once at start). */
  cached(): FontFile[] { return this.fonts }

  async list(): Promise<FontFile[]> {
    if (!this.loaded) {
      this.loaded = true
      try { const j = JSON.parse(await fs.readFile(join(this.dir, 'index.json'), 'utf8')) as unknown; this.fonts = Array.isArray(j) ? j.filter(isFontFile) : [] } catch { this.fonts = [] }
    }
    return this.fonts
  }

  /**
   * Makes sure each family can be shown: already here, installed, or downloaded now. A name may carry a weight ("Raleway:300",
   * from "Raleway Light" in the deck); regular and bold are always fetched too. Returns what could not be found.
   */
  async ensure(names: readonly string[]): Promise<{ added: string[]; missing: string[] }> {
    const wanted = new Map<string, Set<number>>()
    for (const n of names) {
      const [fam, w] = n.split(':')
      const set = wanted.get(fam) ?? new Set<number>()
      if (Number(w) >= 100 && Number(w) <= 900) set.add(Number(w))
      wanted.set(fam, set)
    }
    const current = await this.list()
    const installed = await this.installed().catch(() => new Set<string>())
    const added: string[] = [], missing: string[] = []
    for (const [family, extra] of [...wanted].slice(0, 20)) {
      const key = family.toLowerCase()
      const haveWeights = new Set(current.filter((f) => f.family.toLowerCase() === key).map((f) => f.weight))
      const need = [...extra].filter((w) => !haveWeights.has(w))
      if (isSystemFont(family) || installed.has(key) || (haveWeights.size && !need.length)) continue
      try {
        const faces: FontFile[] = []
        for (const weight of [...(haveWeights.size ? [] : [undefined, 700]), ...need.filter((w) => w !== 700 || haveWeights.size)] as (number | undefined)[]) {
          const r = await this.fetchImpl(googleCssUrl(family, weight), { headers: { 'User-Agent': UA } })
          if (!r.ok) continue // not on Google Fonts, or no bold
          for (const f of parseGoogleCss(await r.text())) {
            const file = fontFileName(family, f.weight, f.style, f.subset)
            if (faces.some((x) => x.file === file)) continue
            const bin = await this.fetchImpl(f.url, { headers: { 'User-Agent': UA } })
            if (!bin.ok) continue
            const bytes = Buffer.from(await bin.arrayBuffer())
            if (bytes.length < 100 || bytes.length > 5_000_000 || bytes.toString('latin1', 0, 4) !== 'wOF2') continue
            await fs.mkdir(this.dir, { recursive: true })
            await fs.writeFile(join(this.dir, file), bytes)
            faces.push({ family, weight: f.weight, style: f.style, file, range: f.range })
          }
        }
        if (faces.length) { this.fonts = [...this.fonts, ...faces]; added.push(family) } else missing.push(family)
      } catch { missing.push(family) }
    }
    if (added.length) { await fs.writeFile(join(this.dir, 'index.json'), JSON.stringify(this.fonts)); this.onChange(this.fonts) }
    return { added, missing }
  }
}
