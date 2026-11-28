-- 005_song_key: the key a song is normally played in (for example G or Em), used by chords, Nashville numbers and transposing.
ALTER TABLE songs ADD COLUMN song_key TEXT NOT NULL DEFAULT '';
