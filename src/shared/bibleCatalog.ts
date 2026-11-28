/**
 * Bibles that can be installed with one click. Only translations whose files say they are in the public domain are listed. Each file
 * comes from the Beblia "Holy Bible XML Format" collection, pinned to one commit so the text can never change under you.
 */
export const BEBLIA_COMMIT = '61622da8959f66266a977e50effd9534e9093384'
export const CATALOG_HOST = 'raw.githubusercontent.com'
export const catalogUrl = (file: string): string => `https://${CATALOG_HOST}/Beblia/Holy-Bible-XML-Format/${BEBLIA_COMMIT}/${encodeURIComponent(file)}`

export interface CatalogBible { id: string; file: string; abbreviation: string; name: string; language: string; languageName: string; year: string; testaments: 'both' | 'nt' }

export const BIBLE_CATALOG: CatalogBible[] = [
  { id: 'kjv', file: 'EnglishKJBible.xml', abbreviation: 'KJV', name: 'King James Version', language: 'en', languageName: 'English', year: '1769', testaments: 'both' },
  { id: 'asv', file: 'EnglishASVBible.xml', abbreviation: 'ASV', name: 'American Standard Version', language: 'en', languageName: 'English', year: '1901', testaments: 'both' },
  { id: 'darby', file: 'EnglishDarbyBible.xml', abbreviation: 'DARBY', name: 'Darby Translation', language: 'en', languageName: 'English', year: '1890', testaments: 'both' },
  { id: 'ylt', file: 'EnglishYLTBible.xml', abbreviation: 'YLT', name: 'Young’s Literal Translation', language: 'en', languageName: 'English', year: '1898', testaments: 'both' },
  { id: 'rvr1909', file: 'SpanishBible.xml', abbreviation: 'RVR1909', name: 'Reina-Valera 1909', language: 'es', languageName: 'Español', year: '1909', testaments: 'both' },
  { id: 'rv1569', file: 'Spanish1569Bible.xml', abbreviation: 'RV1569', name: 'Biblia del Oso (Reina 1569)', language: 'es', languageName: 'Español', year: '1569', testaments: 'both' },
  { id: 'lsg', file: 'FrenchBible.xml', abbreviation: 'LSG', name: 'Louis Segond 1910', language: 'fr', languageName: 'Français', year: '1910', testaments: 'both' },
  { id: 'martin', file: 'FrenchMartinBible.xml', abbreviation: 'MARTIN', name: 'Bible Martin', language: 'fr', languageName: 'Français', year: '1744', testaments: 'both' },
  { id: 'lut1912', file: 'GermanLuther1912Bible.xml', abbreviation: 'LUT1912', name: 'Lutherbibel 1912', language: 'de', languageName: 'Deutsch', year: '1912', testaments: 'both' },
  { id: 'lut1545', file: 'German1545Bible.xml', abbreviation: 'LUT1545', name: 'Lutherbibel 1545', language: 'de', languageName: 'Deutsch', year: '1545', testaments: 'both' },
  { id: 'elb1905', file: 'GermanElber1905Bible.xml', abbreviation: 'ELB1905', name: 'Elberfelder 1905', language: 'de', languageName: 'Deutsch', year: '1905', testaments: 'both' },
  { id: 'alm1753', file: 'PortugueseAlmeida1753Bible.xml', abbreviation: 'ALM1753', name: 'Almeida 1753', language: 'pt', languageName: 'Português', year: '1753', testaments: 'both' },
  { id: 'diodati', file: 'Italian1649Bible.xml', abbreviation: 'DIODATI', name: 'Diodati 1885', language: 'it', languageName: 'Italiano', year: '1885', testaments: 'both' },
  { id: 'synodal', file: 'RussianSynodalBible.xml', abbreviation: 'SYNODAL', name: 'Синодальный перевод', language: 'ru', languageName: 'Русский', year: '1876', testaments: 'both' },
  { id: 'cornilescu', file: 'Romanian1928Bible.xml', abbreviation: 'VDC', name: 'Cornilescu 1928', language: 'ro', languageName: 'Română', year: '1928', testaments: 'both' },
  { id: 'karoli', file: 'HungarianKaroliBible.xml', abbreviation: 'KAROLI', name: 'Károli Biblia', language: 'hu', languageName: 'Magyar', year: '1908', testaments: 'both' },
  { id: 'bkr', file: 'CzechKralichka1613Bible.xml', abbreviation: 'BKR', name: 'Bible kralická', language: 'cs', languageName: 'Čeština', year: '1613', testaments: 'both' },
  { id: 'pbg', file: 'PolishGdanskBible.xml', abbreviation: 'PBG', name: 'Biblia Gdańska', language: 'pl', languageName: 'Polski', year: '1881', testaments: 'both' },
  { id: 'fi1776', file: 'Finnish1776Bible.xml', abbreviation: 'FI1776', name: 'Biblia 1776', language: 'fi', languageName: 'Suomi', year: '1776', testaments: 'both' },
  { id: 'sk73', file: 'Swedish1873Bible.xml', abbreviation: 'SK73', name: 'Karl XII:s Bibel 1873', language: 'sv', languageName: 'Svenska', year: '1873', testaments: 'both' },
  { id: 'da1871', file: 'Danish1819Bible.xml', abbreviation: 'DA1871', name: 'Dansk Bibel 1819/1871', language: 'da', languageName: 'Dansk', year: '1871', testaments: 'both' },
  { id: 'vulgate', file: 'LatinClementineBible.xml', abbreviation: 'VULG', name: 'Vulgata Clementina', language: 'la', languageName: 'Latina', year: '1598', testaments: 'both' },
  { id: 'tr1894', file: 'GreekTR1894Bible.xml', abbreviation: 'TR1894', name: 'Textus Receptus (Scrivener 1894)', language: 'grc', languageName: 'Ἑλληνική', year: '1894', testaments: 'nt' }
]

export const catalogMeta = (b: CatalogBible) => ({
  abbreviation: b.abbreviation, name: b.name, language: b.language,
  copyright: `Public domain (${b.year})`, license: 'Public domain. Text from the Beblia Holy Bible XML collection.'
})

/** The catalogue grouped by language, English first, then by language name. */
export function catalogByLanguage(list: CatalogBible[] = BIBLE_CATALOG): { language: string; name: string; bibles: CatalogBible[] }[] {
  const groups = new Map<string, CatalogBible[]>()
  for (const b of list) groups.set(b.language, [...(groups.get(b.language) ?? []), b])
  return [...groups.entries()].map(([language, bibles]) => ({ language, name: bibles[0].languageName, bibles }))
    .sort((a, b) => (a.language === 'en' ? -1 : b.language === 'en' ? 1 : a.name.localeCompare(b.name)))
}
