-- 002_playlists: allow custom text slides as service items, and remember playlist progress.
-- SQLite cannot alter a CHECK constraint, so playlist_items is rebuilt (existing rows are preserved).
CREATE TABLE playlist_items_new (
  id INTEGER PRIMARY KEY,
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('song','slide','presentation','media','bible')),
  ref_id INTEGER,
  ref_text TEXT,            -- JSON {title,text,background} for 'slide' items
  operator_notes TEXT
);
INSERT INTO playlist_items_new (id, playlist_id, position, item_type, ref_id, ref_text, operator_notes)
  SELECT id, playlist_id, position, item_type, ref_id, ref_text, operator_notes FROM playlist_items;
DROP TABLE playlist_items;
ALTER TABLE playlist_items_new RENAME TO playlist_items;
CREATE INDEX idx_items_playlist ON playlist_items(playlist_id, position);

ALTER TABLE playlists ADD COLUMN active_item_id INTEGER;   -- last item sent live (progress marker only)
