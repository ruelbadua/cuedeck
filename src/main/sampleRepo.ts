import type { SqlDb } from './migrate'
import { createSong, normalize } from './songRepo'
import { addItem, createPlaylist } from './playlistRepo'
import { DEFAULT_FORMAT } from '@shared/format'
import { buildSections, parseLyrics } from '@shared/lyrics'
import { SAMPLE_SERVICE, SAMPLE_SERVICE_NAME, SAMPLE_SONGS, SAMPLE_TEMPLATE, SAMPLE_TEMPLATE_NAME, type SamplePlaylistItem } from '@shared/sampleData'
import type { SampleResult } from '@shared/types'

const BG = '#14233f'
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Adds original sample songs plus a demo service and a template. Skips anything that already exists; never overwrites. */
export function addSampleContent(db: SqlDb): SampleResult {
  let counter = 0
  const newId = () => `sample-${++counter}`
  const songIds = new Map<string, number>()
  for (const r of db.prepare('SELECT id, title FROM songs WHERE deleted_at IS NULL').all() as { id: number; title: string }[]) {
    songIds.set(normalize(r.title), Number(r.id))
  }
  let songsAdded = 0
  for (const s of SAMPLE_SONGS) {
    if (songIds.has(normalize(s.title))) continue
    const created = createSong(db, {
      title: s.title, author: s.author, copyright: '', licenseInfo: '', ccliNumber: '', language: 'en', tags: s.tags,
      background: BG, backgroundMedia: null, format: { ...DEFAULT_FORMAT }, originalImport: s.lyrics, sections: buildSections(parseLyrics(s.lyrics, 4), newId)
    })
    songIds.set(normalize(s.title), created.id)
    songsAdded++
  }
  const exists = (name: string) => !!db.prepare('SELECT 1 AS x FROM playlists WHERE name = ? AND deleted_at IS NULL').get(name)
  let playlistsAdded = 0
  const fill = (name: string, items: SamplePlaylistItem[], isTemplate: boolean) => {
    if (exists(name)) return
    const p = createPlaylist(db, { name, eventName: isTemplate ? '' : 'Sunday worship', serviceDate: isTemplate ? null : today(), isTemplate })
    for (const it of items) {
      if (it.type === 'song') {
        const id = songIds.get(normalize(it.title))
        if (id !== undefined) addItem(db, p.id, { type: 'song', songId: id })
      } else addItem(db, p.id, { type: 'slide', title: it.title, text: it.text, background: BG })
    }
    playlistsAdded++
  }
  fill(SAMPLE_SERVICE_NAME, SAMPLE_SERVICE, false)
  fill(SAMPLE_TEMPLATE_NAME, SAMPLE_TEMPLATE, true)
  return { songsAdded, playlistsAdded }
}
