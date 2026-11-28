-- 004_bible_presentations: presentation look and built-in templates; Bible translations and verses.
ALTER TABLE presentations ADD COLUMN settings_json TEXT NOT NULL DEFAULT '{}';   -- background, media, text format
ALTER TABLE presentations ADD COLUMN builtin INTEGER NOT NULL DEFAULT 0;

CREATE TABLE bible_translations (
  id INTEGER PRIMARY KEY,
  abbreviation TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  copyright TEXT NOT NULL DEFAULT '',
  license TEXT NOT NULL DEFAULT '',
  complete INTEGER NOT NULL DEFAULT 0,          -- 0 while an import is running or if it was interrupted
  imported_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE bible_verses (
  translation_id INTEGER NOT NULL REFERENCES bible_translations(id) ON DELETE CASCADE,
  book INTEGER NOT NULL CHECK (book BETWEEN 1 AND 66),
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (translation_id, book, chapter, verse)
) WITHOUT ROWID;
