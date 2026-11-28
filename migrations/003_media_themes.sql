-- 003_media_themes: media type detection and probe results; theme presets and soft delete.
ALTER TABLE media_assets ADD COLUMN mime TEXT;
ALTER TABLE media_assets ADD COLUMN probe_error TEXT;   -- why the player could not open the file, if it could not
ALTER TABLE themes ADD COLUMN builtin INTEGER NOT NULL DEFAULT 0;
ALTER TABLE themes ADD COLUMN deleted_at TEXT;
