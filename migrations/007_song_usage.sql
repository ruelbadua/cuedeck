-- Song usage for CCLI reporting. One row per song per day it was projected (rehearsals are never counted).
-- Title, author, copyright and CCLI number are copied at the time of use, so the report still reads correctly
-- after a song is renamed or deleted.
CREATE TABLE song_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  song_id INTEGER NOT NULL,
  used_on TEXT NOT NULL,      -- local date, YYYY-MM-DD
  first_at TEXT NOT NULL,     -- ISO time it first went live that day
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  copyright TEXT NOT NULL DEFAULT '',
  ccli_number TEXT NOT NULL DEFAULT '',
  UNIQUE (song_id, used_on)
);
CREATE INDEX idx_song_usage_day ON song_usage(used_on);
