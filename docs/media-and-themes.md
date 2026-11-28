# Media, backgrounds, themes and playback

## Where files live
Imported files are copied into the app's own media folder (Settings, then **Open media folder**). Each file is stored by its content,
so importing the same file twice never makes a second copy. Songs, themes and playlists refer to a file by its library entry, not by a
path, so moving or renaming the original file afterwards changes nothing. Deleting an entry moves it to **Deleted**; files are only removed
from disk when you choose **Remove unused files**, and that list never includes anything a song, theme or playlist still uses.

## Supported files
| Type | Formats |
|---|---|
| Images | JPG, PNG, WebP, GIF |
| Video | MP4 and M4V (H.264 video with AAC audio is the safe choice), WebM |
| Audio | MP3, WAV, OGG, M4A, FLAC |

Files are checked by their contents, not just the extension, so a renamed or damaged file is rejected with a message.
A file can import fine and still fail to play if it uses an unusual codec (for example HEVC/H.265). The library shows **CAN'T PLAY**
with the reason; convert such files to MP4 (H.264/AAC) with a free converter such as HandBrake and import the result.

## Backgrounds
- A song can have a background image or video, and each slide can use the song's, use none, or choose its own.
- Videos play silently and loop behind the text. They keep playing when only the lyrics change.
- **Darken** lays black over the picture so lyrics stay readable. **Fit** chooses between filling the screen and showing the whole picture.
- Media backgrounds are not included in song or playlist export files (their ids only mean something in this library).

## Themes
Nine built-in presets (Praise and worship, Contemporary worship, Traditional church, Sermon presentation, Bible reading, Announcements,
Offering, Prayer meeting, Special events) plus your own. A theme is a color, an optional background image or video, and a text format.
Applying a theme copies its look onto the song (lyrics untouched, per-slide overrides reset). Editing a theme later does not change songs
that already used it. The editor warns when the text color against the background color is hard to read.

## Playlist media items and playback
- Image items show full screen. Video and audio items start when you press Go Live (turn this off in Settings to load them paused).
- The **playback bar** appears while a file is loaded: play/pause, seek, stop, volume, mute, loop.
- Going live with a normal slide, or Clear all, removes a full-screen video. Audio keeps playing until you stop it.
- **Black screen** hides video and silences its sound; audio files are unaffected.
- A video or audio file never restarts by itself, including if the audience window reloads: it comes back paused at the same position.
- Optional: move to the next slide when a file finishes (Settings).
- Sound plays through the Windows default output device. Choose it in Windows sound settings.

## Hardware checklist (please test on the real projector)
1. Import one MP4 (H.264/AAC), one MP3 and one image. Each should get a thumbnail or length within a few seconds.
2. Add the MP4 to a playlist, go live: it plays full screen on the audience display with sound.
3. Seek, pause, stop. Audience and playback bar agree.
4. Go live on a song while the video plays: the video disappears and the song shows.
5. Play the MP3, then go live on songs: the music continues. Press Stop: it ends.
6. Give a song a looping video background; press Next through slides: the video does not restart.
7. Rename an MP4's extension to .mp3 and import it: it is rejected with a message, nothing is added.
8. Unplug the projector while a video plays: warning appears; video keeps playing in the audience window on the main display.
