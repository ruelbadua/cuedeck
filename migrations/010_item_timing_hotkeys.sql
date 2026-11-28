-- Service timing and hotkeys: how long an item is planned to take, and a key that puts it on screen.
ALTER TABLE playlist_items ADD COLUMN planned_sec INTEGER;
ALTER TABLE playlist_items ADD COLUMN hotkey TEXT;
