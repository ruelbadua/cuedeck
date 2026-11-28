-- 001_init: core schema. Bible tables arrive in migration 002 (Phase 6).
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE themes (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'general',
  format_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE media_assets (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('image','video','audio','logo','background','other')),
  display_name TEXT NOT NULL,
  relative_path TEXT NOT NULL UNIQUE,   -- relative to the managed media directory
  sha256 TEXT,
  size_bytes INTEGER,
  width INTEGER, height INTEGER, duration_ms INTEGER,
  thumbnail_path TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);
CREATE INDEX idx_media_sha ON media_assets(sha256);

CREATE TABLE songs (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT, copyright TEXT, license_info TEXT, ccli_number TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  tags TEXT NOT NULL DEFAULT '',
  theme_id INTEGER REFERENCES themes(id) ON DELETE SET NULL,
  default_format_json TEXT NOT NULL DEFAULT '{}',
  original_import TEXT,                  -- untouched source text of imported songs
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);
CREATE INDEX idx_songs_title ON songs(title COLLATE NOCASE);
CREATE INDEX idx_songs_deleted ON songs(deleted_at);

CREATE TABLE song_sections (
  id INTEGER PRIMARY KEY,
  song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                    -- intro, verse, chorus, ...
  label TEXT NOT NULL,                   -- user-customizable name
  position INTEGER NOT NULL
);
CREATE INDEX idx_sections_song ON song_sections(song_id, position);

CREATE TABLE presentations (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'sermon',
  is_template INTEGER NOT NULL DEFAULT 0,
  theme_id INTEGER REFERENCES themes(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

-- One slides table serves songs and presentations; exactly one owner is set.
CREATE TABLE slides (
  id INTEGER PRIMARY KEY,
  song_id INTEGER REFERENCES songs(id) ON DELETE CASCADE,
  presentation_id INTEGER REFERENCES presentations(id) ON DELETE CASCADE,
  section_id INTEGER REFERENCES song_sections(id) ON DELETE SET NULL,
  position INTEGER NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  format_json TEXT NOT NULL DEFAULT '{}',
  background_asset_id INTEGER REFERENCES media_assets(id) ON DELETE SET NULL,
  CHECK ((song_id IS NULL) <> (presentation_id IS NULL))
);
CREATE INDEX idx_slides_song ON slides(song_id, position);
CREATE INDEX idx_slides_pres ON slides(presentation_id, position);

CREATE TABLE playlists (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  event_name TEXT, service_date TEXT,
  is_template INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE TABLE playlist_items (
  id INTEGER PRIMARY KEY,
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('song','presentation','media','bible')),
  ref_id INTEGER,
  ref_text TEXT,
  operator_notes TEXT
);
CREATE INDEX idx_items_playlist ON playlist_items(playlist_id, position);

CREATE TABLE display_configs (
  id INTEGER PRIMARY KEY,
  role TEXT NOT NULL UNIQUE CHECK (role IN ('operator','audience','stage')),
  display_id INTEGER,
  width INTEGER, height INTEGER,
  options_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE backup_records (
  id INTEGER PRIMARY KEY,
  path TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('manual','scheduled','pre-migration')),
  size_bytes INTEGER,
  validated INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE recent_activity (
  id INTEGER PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_recent_at ON recent_activity(at DESC);
