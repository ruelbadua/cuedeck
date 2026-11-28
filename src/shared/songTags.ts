/** Song tags (categories such as Praise, Hymn, Christmas) are kept as one comma-separated text on the song. */
export const SUGGESTED_TAGS = ['Praise', 'Worship', 'Hymn', 'Gospel', 'Christmas', 'Easter', 'Communion', 'Offering', 'Kids', 'Youth', 'Prayer', 'Response', 'Opening', 'Closing']

/** The tags in a song's tags text: trimmed, without empties or repeats (case does not matter), at most 30 characters each. */
export function tagList(tags: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of tags.split(',')) {
    const t = raw.trim().replace(/\s+/g, ' ').slice(0, 30)
    if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push(t) }
  }
  return out
}
export const tagText = (list: string[]): string => tagList(list.join(',')).join(', ')
export const hasTag = (tags: string, tag: string): boolean => tagList(tags).some((t) => t.toLowerCase() === tag.toLowerCase())

/** Every tag used in the library, most used first. */
export function allTags(songs: { tags: string }[]): string[] {
  const n = new Map<string, { name: string; count: number }>()
  for (const s of songs) for (const t of tagList(s.tags)) { const k = t.toLowerCase(); const e = n.get(k); if (e) e.count++; else n.set(k, { name: t, count: 1 }) }
  return [...n.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).map((x) => x.name)
}
