/** Original sample content written for this project (not taken from any published song). */
export interface SampleSong { title: string; author: string; tags: string; lyrics: string }

export const SAMPLE_SONGS: SampleSong[] = [
  {
    title: 'Morning Light', author: 'Sample Content', tags: 'sample, praise',
    lyrics: `[Verse 1]
The sun comes up on a quiet street
And mercy meets me where I stand
Every breath is a gift I did not earn
Held secure in a faithful hand

[Chorus]
Morning light, morning light
Your kindness new at the break of day
Morning light, morning light
I will sing as I walk Your way

[Verse 2]
When the road is long and the night runs deep
You are near though I cannot see
Every promise that You have made You keep
You are all that I need`
  },
  {
    title: 'Steadfast Love', author: 'Sample Content', tags: 'sample, worship',
    lyrics: `[Verse 1]
Mountains move and the seasons turn
Rivers change their course
Yet Your love is a fixed star
Faithful from the source

[Chorus]
Steadfast, steadfast, Your love will hold
Steadfast, steadfast, young and old
Every morning, every evening
Your love will hold

[Bridge]
Nothing can separate
Nothing can pull apart
The love that found my heart`
  },
  {
    title: 'Walk With Me', author: 'Sample Content', tags: 'sample, closing',
    lyrics: `[Verse 1]
Walk with me through the open door
Into the week ahead
Be the light on the path I take
And the bread that I am fed

[Chorus]
Walk with me, walk with me
Where I go, I go with You
Walk with me, walk with me
Everything I do`
  }
]

export type SamplePlaylistItem = { type: 'song'; title: string } | { type: 'slide'; title: string; text: string }

export const SAMPLE_SERVICE_NAME = 'Sample Sunday service'
export const SAMPLE_TEMPLATE_NAME = 'Standard Sunday order (template)'

export const SAMPLE_SERVICE: SamplePlaylistItem[] = [
  { type: 'slide', title: 'Welcome', text: 'Welcome\nWe are glad you are here' },
  { type: 'song', title: 'Morning Light' },
  { type: 'song', title: 'Steadfast Love' },
  { type: 'slide', title: 'Opening prayer', text: 'Let us pray' },
  { type: 'slide', title: 'Bible reading', text: 'Scripture reading' },
  { type: 'slide', title: 'Sermon title', text: 'Sermon title goes here' },
  { type: 'slide', title: 'Offering', text: 'Offering' },
  { type: 'song', title: 'Walk With Me' },
  { type: 'slide', title: 'Announcements', text: 'Announcements' },
  { type: 'slide', title: 'Closing prayer', text: 'Closing prayer' }
]

export const SAMPLE_TEMPLATE: SamplePlaylistItem[] = [
  'Welcome', 'Praise song 1', 'Praise song 2', 'Worship song 1', 'Opening prayer', 'Bible reading', 'Sermon title',
  'Offering', 'Closing song', 'Announcements', 'Closing prayer'
].map((t) => ({ type: 'slide' as const, title: t, text: t }))
