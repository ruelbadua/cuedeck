/** The 66 books of the Protestant canon: name, standard short form, and other common spellings. */
const RAW: [string, string, string[]][] = [
  ['Genesis', 'Gen', ['ge', 'gn']], ['Exodus', 'Exod', ['exo', 'ex']], ['Leviticus', 'Lev', ['le', 'lv']], ['Numbers', 'Num', ['nu', 'nm', 'nb']],
  ['Deuteronomy', 'Deut', ['de', 'dt']], ['Joshua', 'Josh', ['jos', 'jsh']], ['Judges', 'Judg', ['jdg', 'jg', 'jdgs']], ['Ruth', 'Ruth', ['rth', 'ru']],
  ['1 Samuel', '1 Sam', ['1 sm', '1 sa', '1 s']], ['2 Samuel', '2 Sam', ['2 sm', '2 sa', '2 s']], ['1 Kings', '1 Kgs', ['1 ki', '1 kin', '1 k']], ['2 Kings', '2 Kgs', ['2 ki', '2 kin', '2 k']],
  ['1 Chronicles', '1 Chr', ['1 chron', '1 ch']], ['2 Chronicles', '2 Chr', ['2 chron', '2 ch']], ['Ezra', 'Ezra', ['ezr']], ['Nehemiah', 'Neh', ['ne']],
  ['Esther', 'Esth', ['es']], ['Job', 'Job', ['jb']], ['Psalms', 'Ps', ['psalm', 'psa', 'pslm', 'psm', 'pss']], ['Proverbs', 'Prov', ['pro', 'prv', 'pr']],
  ['Ecclesiastes', 'Eccl', ['eccles', 'ecc', 'qoh']], ['Song of Solomon', 'Song', ['song of songs', 'sos', 'ss', 'canticles', 'song of sol']], ['Isaiah', 'Isa', ['is']],
  ['Jeremiah', 'Jer', ['je', 'jr']], ['Lamentations', 'Lam', ['la']], ['Ezekiel', 'Ezek', ['eze', 'ezk']], ['Daniel', 'Dan', ['da', 'dn']], ['Hosea', 'Hos', ['ho']],
  ['Joel', 'Joel', ['jl']], ['Amos', 'Amos', ['am']], ['Obadiah', 'Obad', ['ob']], ['Jonah', 'Jonah', ['jon', 'jnh']], ['Micah', 'Mic', ['mc']], ['Nahum', 'Nah', ['na']],
  ['Habakkuk', 'Hab', ['hb']], ['Zephaniah', 'Zeph', ['zep', 'zp']], ['Haggai', 'Hag', ['hg']], ['Zechariah', 'Zech', ['zec', 'zc']], ['Malachi', 'Mal', ['ml']],
  ['Matthew', 'Matt', ['mt']], ['Mark', 'Mark', ['mrk', 'mar', 'mk', 'mr']], ['Luke', 'Luke', ['luk', 'lk']], ['John', 'John', ['joh', 'jhn', 'jn']], ['Acts', 'Acts', ['act', 'ac']],
  ['Romans', 'Rom', ['ro', 'rm']], ['1 Corinthians', '1 Cor', ['1 co']], ['2 Corinthians', '2 Cor', ['2 co']], ['Galatians', 'Gal', ['ga']], ['Ephesians', 'Eph', ['ephes']],
  ['Philippians', 'Phil', ['php', 'pp']], ['Colossians', 'Col', ['co']], ['1 Thessalonians', '1 Thess', ['1 thes', '1 th']], ['2 Thessalonians', '2 Thess', ['2 thes', '2 th']],
  ['1 Timothy', '1 Tim', ['1 ti']], ['2 Timothy', '2 Tim', ['2 ti']], ['Titus', 'Titus', ['tit']], ['Philemon', 'Phlm', ['philem', 'phm', 'pm']], ['Hebrews', 'Heb', []],
  ['James', 'Jas', ['jm']], ['1 Peter', '1 Pet', ['1 pe', '1 pt', '1 p']], ['2 Peter', '2 Pet', ['2 pe', '2 pt', '2 p']], ['1 John', '1 John', ['1 jn', '1 jhn', '1 joh', '1 j']],
  ['2 John', '2 John', ['2 jn', '2 jhn', '2 joh', '2 j']], ['3 John', '3 John', ['3 jn', '3 jhn', '3 joh', '3 j']], ['Jude', 'Jude', ['jud', 'jd']], ['Revelation', 'Rev', ['re', 'revelations', 'the revelation']]
]

export interface BibleBook { n: number; name: string; abbr: string }
export const BOOKS: BibleBook[] = RAW.map(([name, abbr], i) => ({ n: i + 1, name, abbr }))

/** Lower-cases and tidies a typed book name: "I John", "1st john", "1john", "Ps." all normalize to the same keys. */
export function normalizeBookName(s: string): string {
  let t = s.toLowerCase().replace(/\./g, ' ').replace(/\s+/g, ' ').trim().replace(/^the book of /, '')
  t = t.replace(/^(iii|ii|i)\s+/, (_, r: string) => `${r.length} `).replace(/^(first|1st)\s+/, '1 ').replace(/^(second|2nd)\s+/, '2 ').replace(/^(third|3rd)\s+/, '3 ')
  t = t.replace(/^([1-3])(?=[a-z])/, '$1 ')
  return t
}

const LOOKUP = new Map<string, number>()
RAW.forEach(([name, abbr, aliases], i) => {
  for (const k of [name, abbr, ...aliases]) LOOKUP.set(normalizeBookName(k), i + 1)
})

/** Book number (1 to 66) for a typed name or abbreviation, or null. */
export function findBook(text: string): number | null {
  return LOOKUP.get(normalizeBookName(text)) ?? null
}
export const bookName = (n: number): string => BOOKS[n - 1]?.name ?? `Book ${n}`
export const bookAbbr = (n: number): string => BOOKS[n - 1]?.abbr ?? `Book ${n}`
