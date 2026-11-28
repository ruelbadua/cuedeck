import { THEME_PRESETS } from './themes'
import type { BibleOptions, BibleSettings } from './types'

const look = THEME_PRESETS.find((p) => p.name === 'Bible reading') ?? THEME_PRESETS[0]

export const DEFAULT_BIBLE_OPTIONS: BibleOptions = {
  versesPerSlide: 2, maxChars: 260, showVerseNumbers: true, showReference: true, referenceStyle: 'full', showTranslation: true,
  background: look.data.background, media: null, format: { ...look.data.format }
}
export const DEFAULT_BIBLE_SETTINGS: BibleSettings = { translation: null, recents: [], options: DEFAULT_BIBLE_OPTIONS }
