-- Groups and manual order for the sidebars. group_name '' means "not in a group". sort_order 0 means "never reordered by hand".
ALTER TABLE playlists ADD COLUMN group_name TEXT NOT NULL DEFAULT '';
ALTER TABLE playlists ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE playlist_items ADD COLUMN group_name TEXT NOT NULL DEFAULT '';
ALTER TABLE presentations ADD COLUMN group_name TEXT NOT NULL DEFAULT '';
ALTER TABLE presentations ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
