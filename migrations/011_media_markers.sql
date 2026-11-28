-- Named points in a video or sound file ("Chorus", "Testimony starts") to jump to while it plays.
ALTER TABLE media_assets ADD COLUMN markers_json TEXT;
