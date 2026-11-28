-- Pictures of slides brought in with a PowerPoint or PDF belong to their presentation and are not listed in the media library.
ALTER TABLE media_assets ADD COLUMN owner TEXT;   -- NULL: in the media library; 'slides': kept with an imported presentation
