<<<<<<< HEAD
# cuedeck
Main focus on church presentation and stream.
=======
# CueDeck

Offline church presentation app for Windows (Electron + React + TypeScript + SQLite).

## Status
Written without network access, so `npm install`, the Electron build, the UI and the Windows installer have
**not** been run by me. What HAS been run (in a sandbox, against Node's built-in SQLite): about 420 unit, database,
network and real-ffmpeg tests covering migrations (including 001 -> 002 with existing data), lyric splitting, song operations, text formats,
undo history, live state and transitions, media files and playback state, themes, Bible references and import, scripture slides, presentations, timers and overlays, stage feed and layouts, stage display placement, display placement, keyboard shortcuts, the XML reader, OpenLyrics and native import/export, validation, and the song, playlist, transfer,
sample-content and recent-items repositories, plus the show-control layer (macros and looks, audio bin, animations, the web server on a real socket,
PIN login and lockout, streaming command line, progress and failure handling, and a fake-ffmpeg run of the stream controller). The logic layer, the store and the UI components also pass a TypeScript
check against minimal React/Electron type stubs.
The React/Electron code has not been compiled yet: expect a few typecheck errors on first run and send them back.

## Run it (Windows)
Requirements: Node.js 20 or newer. The included `.npmrc` makes `npm install` download a prebuilt
Electron binary of better-sqlite3, so Visual Studio Build Tools are not needed.
If you hit a native-module error, delete `node_modules` and run `npm install` again.

    npm install
    npm test          # unit + database tests (uses Node's built-in node:sqlite, Node 22.13+)
    npm run typecheck
    npm run dev       # start the app
    npm run dist      # Windows installer in dist/

If the app starts with a `better-sqlite3` / `NODE_MODULE_VERSION` error: `npm run rebuild`.

## What works in Phase 1
- Operator window: toolbar, library sidebar, preview + live panes, properties panel, bottom controls.
- Audience window (Open from the toolbar). Extra display present: fullscreen on it. One display: a normal window.
- Live engine in the main process: Go Live, Next/Previous (live navigation once something is on air),
  Black screen (overrides Freeze), Clear text / background / all, Freeze, fade transition.
- Clicking a slide only previews it. Only Go Live or live navigation changes the audience.
- Display unplugged: audience moves to a window on the main display, warning shown, live state kept.
- SQLite with versioned migrations (001 holds the full core schema), persisted settings, error log
  at `%APPDATA%/worship-presenter/logs/app.log`.
- Security: context isolation, sandbox, no Node in renderers, strict CSP, validated IPC, operator-only mutations.
- Scratch slides (typed test slides) are still available under Scratch slides.

## Phase 2: song library
- Songs list with instant search across titles, authors, tags and lyrics (Ctrl+F). New song from pasted lyrics.
- Lyric splitting: blank line = new slide; `[Verse 1]`, `[Chorus]` (or bare `Chorus:`) lines start sections;
  header-less paragraphs become Verse 1, 2, ...; long verses split evenly at your Max lines setting. No lyric line is dropped.
- Editing: Lyrics text tab (round-trips sections and your manual slide breaks), Slides tab with thumbnails,
  Split at cursor, Merge with next, Move earlier/later, Duplicate, Delete, section rename/type/reorder/delete.
- Song color plus per-slide background color. Autosave (600 ms) and Ctrl+S. Edits never change what is live.
- Duplicate song (copy), soft delete to Deleted songs with Restore, duplicate detection on create (title or opening lyrics).
- Imported/pasted text is kept untouched (`Load original pasted text`).
- Double-click a slide, or Enter, to go live; Next/Previous follow the open song.

## Phase 3: playlists and service planning
- Unlimited playlists: create, rename, edit event and service date, duplicate ("copy last Sunday"), soft delete and restore.
- Service order with songs and custom text slides (Welcome, Opening prayer, Sermon title, Offering, ...).
  The same song can appear more than once. Removing an item never deletes the song.
- Reorder by drag and drop, or keyboard: Up/Down select, Alt+Up/Alt+Down move, Delete removes (with confirmation).
- Operator notes per item. They live only in the operator UI and are never part of a live slide.
- Templates: Save as template, create a new service from a template (also from New playlist), templates are listed separately.
- Preview first: selecting an item or slide only previews it. Go Live (Enter, or double-click) sends it out.
  Next/Previous flow across items; Page Down / Page Up jump between items (buttons in the control bar too).
- Progress: the last item sent live is remembered per playlist ("Last on air"). It is a marker only and
  never puts anything on the audience screen when you reopen the app.
- Songs edited later are picked up when you return to the playlist. A song moved to Deleted still plays and is flagged;
  a song that no longer exists shows MISSING and is skipped by item navigation.
- "Add to service" button in the song editor adds the open song to the open playlist.

## Added to close out Phases 2 and 3
- **Text formatting:** font, size, bold, alignment, color, line spacing, shadow, vertical position and safe margin.
  Set for the whole song, or customize one slide; "Apply to the whole song" promotes a slide's look. Previews update immediately,
  and the audience screen uses the same renderer.
- **Song import/export:** OpenLyrics 0.8 (.xml), Worship Presenter (.json, lossless) and plain text (.txt) import;
  OpenLyrics and Worship Presenter export for one song or the whole library. Import shows a review step: nothing is saved
  until you confirm, likely duplicates are flagged and unchecked, existing songs are never overwritten, and the original
  pasted/imported text is kept. OpenLyrics is tested with this app's own files and sample documents, NOT yet with other programs.
- **Playlist import/export:** one self-contained, versioned file with songs and operator notes. Import creates a new playlist,
  reuses songs you already have, and never overwrites anything.
- **Undo / redo** for song edits (Ctrl+Z, Ctrl+Shift+Z, toolbar buttons). Rapid typing in one field counts as one step.
- **Recently used:** songs and playlists you opened, newest first.
- **Sample content:** three original songs, a demo Sunday service and a template (Import / Export dialog). Safe to run twice.
- **Toolbar:** Import / Export button, Undo and Redo.

## Phase 4: live presentation engine
- **Transitions:** Cut, Dissolve (crossfade) and Fade (old slide fades out, then the new one fades in). Pick from the control bar;
  duration is in Settings. **Cut** button / Shift+Enter changes instantly for one slide. Black is always a fast 120 ms overlay.
- **Test pattern:** color bars, grayscale ramp, grid, and 5% / 10% safe-area boxes for lining up a projector. Go Live or Clear all removes it.
- **Identify displays:** shows a number on each screen for 3 seconds (asks first if the audience screen is full screen).
- **Full screen control:** toolbar button to leave or return to full screen; Esc on the audience screen leaves full screen only.
- **Display changes:** a pure, unit-tested placement rule handles single display, extra display, chosen display, unplug and replug.
  Live state is never touched by any of it.
- **Remappable shortcuts** (Help, then Customize shortcuts): add or remove keys per action, conflicts and reserved keys rejected,
  dangerous actions (Clear everything, Test pattern) require Ctrl or Alt. Plain keys never fire while typing.
- **Progress and warnings:** "On air: slide N of M" in the control bar; a warning when you go live while the audience screen is closed.
- **Import safety:** large imports yield to the event loop every few songs so live commands are not held up.
- See `docs/displays-and-live-testing.md` for a hardware checklist to run before a service.

## Phase 5: media, backgrounds, themes and playback
- **Media library:** import by button or drag and drop (JPG, PNG, WebP, GIF, MP4, M4V, WebM, MP3, WAV, OGG, M4A, FLAC). Files are checked by
  contents, copied into a managed folder, de-duplicated by content, given thumbnails, durations and sizes, and can be renamed, categorized
  (backgrounds, logos), searched, deleted to a recoverable list, checked for missing files, replaced without breaking anything that uses them,
  and cleaned up (only files nothing uses). Unplayable files are flagged with the reason.
- **Backgrounds:** a song or a single slide can have an image or looping silent video, with Darken and Fit. Motion backgrounds keep playing
  when only the lyrics change.
- **Theme editor:** nine built-in presets (all contrast-tested) plus your own themes; apply to a song, or set a theme for new songs.
- **Playback:** image, video and audio playlist items; a playback bar with play, pause, seek, stop, volume, mute and loop; the operator
  sees progress and any codec error. Video never restarts by itself, and Black silences video.
- See `docs/media-and-themes.md` for details and a hardware checklist.

## Phase 6: Bible, sermons, announcements and per-slide backgrounds
- **Bible:** import a translation you are licensed to use (Worship Presenter .json, Zefania .xml, or one-verse-per-line .txt) with a review step and a
  rights confirmation; nothing is bundled except a tiny King James test sample. Typed references, book/chapter/verse pickers, word search, recent passages,
  verses-per-slide and length limits (long verses are split, never cut), reference formatting, and a themeable look. Works offline.
- **Presentations:** slides with positioned text boxes and pictures (drag to move and resize), per-box text format, video/audio slides, notes,
  built-in templates (sermon, announcements, welcome, scripture reading, prayer and offering, special event), save-as-template, undo/redo, autosave.
- **A different background on every slide:** songs, presentation slides and service text slides can each have their own color and image or video,
  with "apply to all" shortcuts and visible markers on slides that differ.
- Playlists can now hold presentations and Bible passages. See `docs/bible-and-presentations.md`.

## Phase 7: stage display and overlays
- **Stage display:** an optional third screen for the worship leader and musicians. Choose its display in Settings; it never takes the audience's display
  and falls back to a window (with a warning) if its display is missing. It is read-only: nothing on it can change the audience output.
- **Stage layouts:** three built-in layouts plus your own. Choose exactly which items appear (title, section, current lyrics, next slide, next song,
  timer, clock, position, message, status), their position, size, color and alignment, with automatic fit and a high-contrast option.
  Musicians keep seeing the lyrics even if you Clear text on the audience screen.
- **Timers:** countdown, count up, countdown to a time of day, and a clock; start/pause/reset from the control strip.
- **Messages:** text for the audience screen, the stage, or both, with auto-hide and scrolling; plus one-off quick messages.
- **Props:** logos, text, timers and clocks over the slides, independent of slide changes. Black covers all overlays on the audience screen.
- See `docs/stage-and-overlays.md` for a hardware checklist.

## Show control: macros, looks, audio, phone remote, OBS sources, streaming
Open **Macros, audio, streaming** in the sidebar. Full guide: `docs/show-control.md`.
- **Macros:** one button that runs several steps in order (black, clear, timers, messages, props, a look, audio, stage layout, transition, start/stop stream, wait N seconds).
  Run from the macro strip above the controls, from a phone, or attach one to a slide (**Properties > Cue**) so it runs when that slide goes live.
- **Looks:** a saved arrangement of props, stage layout and transition. "Save the current screen as a look" captures what is on screen now.
- **Transitions and animation:** seven slide transitions (cut, dissolve, fade, push, rise, zoom, wipe) and per-box build animations on presentation slides
  (fade, slide, zoom, pop, with wait and duration), plus "build in order".
- **Audio bin:** playlists of audio files with repeat (off/all/one), shuffle, fade-out, seek, volume, and a skip-over for files that will not play. Plays from the operator window.
- **Phone and tablet remote:** a PIN-protected web page on your network (with a QR code to open it): next/back, **pick any slide from the current list**, black, clear, macros, timers, messages, props, audio, and (if you allow it) start/stop streaming and recording.
  Off by default. A phone can only run a fixed list of commands; it cannot edit or delete anything, and cannot start the stream unless you allow that.
- **OBS and vMix browser sources:** `/output` (the live picture) and `/output?mode=lyrics` (words only, transparent, for lower thirds). Protected by a secret key in the address.
- **Recording:** records the audience output to a Matroska (.mkv) file in a folder you choose, independent of streaming. Refuses to start on a nearly full disk, never overwrites an earlier file, and finishes the file properly on stop.
- **Stage display on a tablet:** the stage layout as a web page (timers, clock, stage messages, next slide), with text that shrinks to fit.
- **System check:** tests the encoder, how fast this computer can encode, the audio input, the key store, folders and the network in about 15 seconds, and gives a report to copy. Run it before the first service.
- **Camera / capture card:** a live picture with the slides on the projector and/or the stream: in a corner, side by side, full screen, or with the slides' words over it. Switch from a strip in the main window, a macro, or the phone. Falls back to the slides if the camera fails; the camera is only open while a layout needs it.
- **Streaming:** sends the audience output to YouTube, Facebook, Twitch, Resi or any RTMP(S) address by running ffmpeg. The stream key is stored encrypted (Electron safeStorage) and is never sent back to the window.
  Reconnects automatically (five tries) on a dropped connection and stops with a plain message when the service refuses the key.

## Structure
    src/main      windows, live engine, db + migrations runner, settings, IPC, log
    src/preload   typed, minimal API exposed to renderers
    src/shared    types, pure live reducer, validation (unit tested)
    src/renderer  operator UI, audience view, scaled slide renderer
    migrations    SQL schema files, bundled into the app at build time
    tests         vitest unit tests

## Decisions and known gaps
- shadcn/ui is deferred: Phase 1 uses plain Tailwind components; it can be added with Phase 2's editor.
- Electron 33 is pinned for stability; plan an upgrade before production.
- Not yet built (later phases): backups that include media files, the session-restore prompt and the database-in-a-worker change (Phase 8);
  app icon and installer verification (Phase 9). The last live slide is saved for the restore prompt but never auto-shown.
- Stage limits: layouts are edited with numeric fields and a live preview (no dragging boxes on the preview yet); the stage shows chords as plain fixed-width text (no chord diagrams or capo);
  overlays are part of macros and looks, but a look cannot yet remember which messages are showing (only to hide them).
- Bible limits: USFM, OSIS, OpenSong, Beblia, USFX and Zefania are read; a second translation can be shown beside the first (round 16); one translation at a time (no side-by-side); Bible passages in playlists are not included in playlist export
  files (the translation text stays on the computer it was imported on); a very large Zefania file is parsed in one step, which can pause the window briefly.
- Presentation limits: boxes can be nudged and resized with the arrow keys (round 16). Text is typed directly on the canvas (double-click a box), and words can animate in and out (Motion tab).
- Media limits: the audio output can be chosen for room media and for background music (round 16); no built-in video converter (convert unusual codecs to MP4/H.264
  first), MOV and MKV are not accepted, and a full-screen video is not affected by Freeze. Media backgrounds are not carried in song or playlist export files.
- The `media://` file protocol, thumbnail capture and autoplay are Electron features I could not run here. They are the first things to check.
- Undo/redo covers song edits only. Playlist edits are not undoable, but deleted playlists and songs are recoverable from Deleted.
- Database integration tests need a Node-ABI build of better-sqlite3 (the install builds it for Electron); planned for Phase 8 (the sandbox tests use Node's built-in SQLite instead).
- Multi-monitor placement and fullscreen behavior must be verified on real hardware.
- Show-control limits (read `docs/show-control.md` before relying on these):
  - **Streaming and recording need ffmpeg**, which is not bundled (it is a large, separately licensed program). Put `ffmpeg.exe` in `resources/ffmpeg/` or next to Shepherd, or set its path in the streaming settings.
    One destination at a time, RTMP/RTMPS only (no SRT, WebRTC or Resi's own protocol), no adaptive bitrate. Recording while streaming encodes twice, so it uses more CPU.
  - **Stream sound is not mixed by Shepherd.** The picture is sent from the app; the audio comes from an audio input you choose (listing inputs works on Windows only). The audio bin is heard online only if it reaches that input.
  - **Camera:** one camera at a time (no switcher, no PTZ), no camera sound (use the mixer input), and not shown in OBS/vMix web pages (a page on another computer may not open the camera; add the camera in OBS/vMix directly). The camera in the **stream** is opened by the hidden stream window, which could not be run here (only the same page logic was, in Chromium with a fake camera).
  - Browser sources and the stream carry no sound from videos or the audio bin; they show a full-screen video's **picture** (muted, following play/pause/seek/loop). The room sound must reach the stream's audio input.
  - The phone remote uses plain HTTP on your local network (no HTTPS). Use a network you trust; the PIN is throttled but is not a substitute for a private network.
  - Slide cues are keyed by the slide's id, so copies of a slide share its cue, and sample songs with simple numbered ids can collide.
  - **What has and has not been run.** Verified here: the web pages in a real Chromium (output, lyrics, stage, phone), the stream and recording pipeline against a real ffmpeg (including a real RTMP loopback), the QR encoder with a real decoder, and all logic by tests. **Not run (needs Windows + Electron):** the hidden offscreen window that draws frames for ffmpeg, the audio bin player, safeStorage key encryption, Windows audio-device listing, the folder picker, and the Electron UI itself. Use the System check and `docs/hardware-checklist.md`, and test privately before a service.

## Rehearsal, auto-advance, aspect ratio, live zoom, logo (added)
- **Rehearsal mode** (toolbar): the operator works as normal, but the audience screen, stage display and OBS/vMix/phone screens stop following. Messages and props are hidden from them and video/audio will not start. Leaving rehearsal puts the operator back on what the screens still show.
- **Auto-advance:** presentation slides have a "Go to the next slide by itself after (seconds)" field. Black, Freeze and the test pattern hold the timer.
- **4:3:** Settings > Screen shape switches 16:9 / 4:3 everywhere at once.
- **Live zoom:** zoom buttons in the control bar; drag the live preview to choose the part that shows. A new slide resets zoom. Applies to the audience screen and the operator's live preview.
- **Logo / watermark:** Settings > Logo and watermark (corner, size, opacity, optional on the stage display). Black screen hides it.

## Remote chat and Quick Overlay (added)

- **Phone chat:** the phone remote has a "Chat with the operator" box. Messages show up in the operator window under **Phone chat** (unread count on the header). Reply there and the phone shows your answer at the top of its screen. Each phone message has **To audience** and **To stage** buttons that put its text over that screen for a short time. The chat is kept in memory only (last 200 messages) and is cleared when Shepherd closes or when you press **Clear chat**. A phone can send 6 messages per 10 seconds, so a stuck button cannot flood you.
- **Quick overlay:** in the Timers, messages and props strip, type a short announcement (up to 200 characters), pick how long it stays (5–60 s) and where it sits (lower third, top, centre), then send it **to the audience, the stage or both**. Each one hides itself; a red chip lets you hide it sooner. Overlays never reach the audience screen while you are rehearsing.
- **Announcements from a phone** are off by default. Turn them on in Settings → Phone and OBS ("Let the phone remote show announcements on the screens"). Chat to the operator needs no extra switch, because it cannot change what the audience sees.
- Text from phones is cleaned (control characters removed, length cut) before it is shown, and is always drawn as plain text.

## Presenter notes, zoom controls, song key and stage chords (added)
- **Presenter notes on the stage display:** the notes you type for a presentation slide show in a "Presenter notes (stage only)" box. Use the built-in layout *Lyrics with presenter notes*, or add the box to your own layout. Notes are removed from a slide when it goes live, so the audience screen never receives them. Song slides do not have notes yet.
- **Zoom from the phone:** the phone remote has Zoom +, Zoom − and Reset buttons, plus arrows to move around once zoomed. OBS and other browser sources follow the zoom of the audience screen.
- **Song key and chords:** each song has a key (Song editor > Key and chords). Type chords in the lyrics as `[G]Amazing [C]grace`; the audience never sees them. The built-in stage layout *Lyrics with chords* draws them above the words. Tablets and phones on the stage page get a Chords: Letters / Numbers button, remembered on each device. Transpose and "Chords → numbers" rewrite the song itself (Undo brings it back). Searching the lyrics and spotting duplicate songs ignore chords.

## Chord Editor and transposing for one service (added)
- **Chord Editor:** Song editor > Key and chords > *Open the Chord Editor*. Click the word or letter where a chord changes, then pick one of the song's seven chords or type another. Click a chord to change or remove it. A *Letters / Numbers* switch shows the whole song as chord letters or Nashville numbers; chords are always saved as letters, so you can switch at any time.
- **Key for this service:** select a song in the service order and use *Key for this service* (−1, +1, *Play in…*, *Original key*). Only the chords the band sees on the stage display change. The words and the song in your library are not touched, and the same song can be played in two keys in one service. The setting is copied when you duplicate a playlist, but it is not included in exported playlist files yet.

## Backups with media, Help panel and Getting Started tour (added)
- **Backup and restore:** Import and export (the arrows button) > *Backup and restore*. Choose what to include (songs, presentations, themes, service orders, media files) and press *Create backup…*. Everything goes into one `.shepbackup` file. On the same or another computer, *Restore from backup…* shows what is inside, lets you choose what to restore, and skips anything that matches what is already there (songs by title and opening lyrics, media files by their content, presentations, themes and service orders by name and content), so you never get doubles and nothing is replaced. A service order brings the songs and presentations it uses. Media is matched by content, so pictures are reused, not copied twice. A damaged, cut-short or changed file is refused or skipped with a message, and the library is never left half-written. Media is only included when *Media files* is ticked; a song or slide whose picture is in neither the backup nor the library gets a plain background and a note.
- **Help:** press `?` (or the Help button) to search every feature in plain words; the *Keyboard shortcuts* tab lists every key. The presentation editor also has a *Keyboard shortcuts (?)* button.
- **Getting Started tour:** shown once to a new operator, then from Help > *Take the Getting Started tour*. It points at the library, the preview, the Audience button, the playback controls, Rehearsal and Help.

## Presenter notes on the stage display (added)

- The notes you type for a presentation slide (Properties → Notes) can now appear on the stage display, in the app's stage window and on stage tablets. Add a **Presenter notes** box to a layout in Show setup, or pick the new built-in layout **Presenter notes (lyrics, notes, next)**, which puts the notes in yellow beside the lyrics.
- Notes show for the slide that is live, and follow it as you move through the presentation (also when the presentation is an item in a service). They update on the stage if you edit them while the slide is live.
- Notes never appear on the audience screen, the OBS/vMix page or the phone remote. They are removed from a slide when it goes live, so the audience side never holds them. A stage layout without a Notes box never receives them, which means the existing layouts and any tablet using them are unchanged.
- Song lyrics and the service item notes (Playlist → Operator notes) are not shown on the stage; only the per-slide notes of presentations are.

## Live Zoom on every screen (added)

- **Stage display:** while the live slide is zoomed, the slide's words on the stage display (the app's stage window and stage tablets) are magnified the same way, around the same point. Only the slide text zooms; the title, section, timer, notes and next-slide boxes stay put. A new slide, or returning to the whole slide, puts it back.
- **OBS / vMix page and the stream:** the output page magnifies the slides just like the audience screen. Messages, the logo and the camera stay where they are, and the "lyrics only" caption mode is not affected.
- **Phone remote:** a new **Zoom** card (shown while something is live) has **− Out**, **+ In** and **Whole slide**, and once zoomed in, arrows to move the view. Each tap is one step (0.5× or 10% of the slide), up to 4×. The phone shows the current zoom, and it follows changes made at the operator's computer too.
- A phone can only ask for a step, never for a number, and nothing happens (with a short message) when nothing is live.

## Chord settings: stage key and stage display (added)

- **Chords in songs:** write them inside the words, like `[G]Amazing [C]grace`. The audience screen, the OBS page and the phone never show them; they are removed when a slide goes live. Section labels such as `[Chorus]` or `[Bridge]` are no longer mistaken for chords.
- **Chord settings:** open a song and press **Chords…** (it shows the key once set). Pick the key the chords are written in (or press *Guess the key*), edit each slide's text with a palette of the key's chords that inserts at the cursor, and see exactly what the stage and the audience will show. One-step tools change the written chords for the whole song: ± 1 semitone, *Move to key*, *Rewrite as numbers / letters*, and *Remove all chords*. Each is a single Undo.
- **Per-song key:** *The band plays it in* sets the key the stage shows today, without changing the stored chords (G written, A on stage). *The stage shows* chooses letters (G C D) or Nashville numbers (1 4 5). Songs written in numbers are read in the song's key. The key is saved with the song, and in song exports and duplicates.
- **On the stage:** use the new built-in layout **Chords (chords over the words, next)**, or add a **Chords over the words** box to your own layout in Show setup. Chords sit above the right words in a fixed-width font, left-aligned so the columns stay lined up, and follow Live Zoom. A song without chords simply shows its words there. Stage layouts without that box never receive chords, so existing tablets are unchanged.

## How the two chord tools fit together (merged)

- **Chords…** (chord settings) and **Open the Chord Editor** (click-to-place editor, under Key and chords) work on the same song key and the same inline `[G]` chords. Use either.
- A song's stage chords go through three steps: written key → the key the band plays in (*The band plays it in*) → this service's *Key for this service*. The stage shows letters or numbers (the song's choice, or the button on each tablet).
- Phone zoom accepts both the older `op` wording and the newer `step` wording. The built-in stage layouts *Lyrics with presenter notes* and *Presenter notes (lyrics, notes, next)* are both kept.

## Stock backgrounds from Pexels (added)
- **Where:** Media library > *Stock backgrounds…*, and a *Stock…* button next to every background chooser (songs, slides, presentations, themes, Bible, service items).
- **First time:** the app asks for a free Pexels key (*Open the Pexels API page*, request a key, paste it). The key is kept by the main process only, encrypted with the system keychain the same way as the streaming key; the screen never holds it. If the computer cannot store it securely, it is kept until the app closes and the screen says so.
- **Searching:** Photos or Videos, landscape results only, 24 at a time with *Show more*. Previews are fetched by the app itself, so the window's security rules are unchanged. Your own Pexels allowance is shown under the results.
- **Saving:** *Save to library* puts the file under Backgrounds, named with its creator ("Pexels photo 123 by Jane Doe"). From a background chooser, *Use as background* saves and applies it in one step. A photo is the 1880 px version; a video is the mp4 closest to 1080p (never 4K). The same file is never added twice.
- **Safety limits:** the app only downloads files whose addresses came back in its own last search and sit on pexels.com over https, follows redirects only to other pexels.com addresses, and stops a download that grows past 30 MB (photos) or 250 MB (videos). The key is only ever sent to api.pexels.com.
- **Credit:** Pexels asks apps to link back to them; the panel does, and each result shows its creator.

## Import PowerPoint, PDF and photos; 14 languages (added)
- **Import…** (Presentations list). *PowerPoint or PDF file…* and *Photos as a slideshow…*.
  - **.pptx:** read from the file itself (PowerPoint does not need to be installed). Text boxes, pictures, backgrounds (including the theme's colors through the layout and master) and speaker notes become editable slides; speaker notes become the slide's private notes. Shapes without their own position take it from their layout. Grouped shapes keep their relative place. Pictures are saved to the media library once. Not brought across, and reported: animations, slide transitions, tables, charts, SmartArt, embedded video, and pictures that are not PNG, JPEG, GIF or WebP. Colors that PowerPoint lightens or darkens are used as the base color. Old `.ppt` files must be saved as `.pptx` first.
  - **Safety:** the file is unzipped with limits (8,000 parts, 150 MB per part, 1 GB in all, 400 MB file), only the presentation parts are read, and links to the outside are never followed.
  - **PDF:** drawn page by page by the app's own window (up to 300 pages, about the output width), each page saved as a JPEG picture and shown full screen. Text in a PDF cannot be edited.
  - **Photos:** many pictures at once, one per slide, in file-name order, with an optional seconds-per-photo auto-advance.
- **Languages:** Settings > Language. English, Spanish, Italian, Portuguese, Tagalog, Korean, French, Chinese (Simplified), Hindi, Arabic, Indonesian, Tamil, Russian and Ukrainian. Arabic switches the window to right-to-left. A new operator starts in the computer's language when it is one of these. Translated so far: the library list, top bar, playback controls, live badges, rehearsal screens and Settings' language picker (about 67 phrases per language, in `src/shared/i18n/`). Everything else, including Help articles and the tour, falls back to English. To translate more: add the key to `en.ts`; the tests then require it in every language file and check the `{placeholders}`. These translations were written by an AI and should be reviewed by a native speaker before wider use.
- **Fonts for other scripts:** the font list now has an *Other scripts* group (Nirmala UI for Tamil, Telugu, Hindi and Bengali, Mangal, Latha, Gautami, Traditional Arabic, Sakkal Majalla, Malgun Gothic, Microsoft YaHei, Leelawadee UI). They are Windows fonts; slide text falls back to a font that has the script if one is missing.

## PowerPoint clicks and slide transitions (added)

Importing a `.pptx` now brings across what PowerPoint recorded, and the app plays it by itself. PowerPoint is **not** needed on the computer.

- **Clicks.** Each click in PowerPoint becomes one press of Next. Boxes stay hidden until their click; Next plays the next click first and only then moves to the next slide. Previous takes a click back. The control bar shows `· 2/3` next to "On air" while a slide has clicks. A box can also start by itself when the slide appears.
- **Effects read from the file:** Appear, Fade, Fly In (4 directions), Wipe (4 directions), Zoom, and exits (the box leaves on its click). Bullets that come in one at a time become one box each, stacked inside the original box. Effects with no exact match play as a fade and are counted in the import notes.
- **Slide transitions:** Fade, Dissolve, Morph (as a dissolve), Push, Cover/Pull (as push), Wipe, Zoom and Cut, with PowerPoint's speed or exact length. A slide's own transition replaces the default one. The "After 00:05" time becomes the slide's auto-advance.
- **Not imported (counted in the import notes):** emphasis effects, motion paths, sounds, triggers, and the second and later effects on the same box.
- **Edit them yourself.** In the presentation editor, pick a box and choose its animation, whether it starts by itself or on a click, the click number, and "Leaves instead of arriving". For a slide, choose its own transition and length.

Not tested against real decks from PowerPoint itself, only against hand-built files that follow its file format; try your own decks and report anything that plays differently.

## Settings tabs, Language, Theme and a new look (added)

- **Settings is now General / Screens / Playback.** Language is the first item on General. It was always in Settings, but at the bottom of a dialog that could not scroll, so on a normal window it was cut off. Every dialog now has a fixed header and scrolling content.
- **Theme:** Dark, Light or Match system, plus the accent colour (text on the accent switches between dark and white automatically so it stays readable). The operator window only; the audience, stage and browser screens are never affected.
- **New look:** colour tokens (CSS variables) behind every colour, Inter font, rounder controls, a grouped library list with Media and Tools folding away, quieter scrollbars, icon-only secondary buttons on narrower windows.
- Only about 85 phrases per language are translated (menus, toolbar, controls, Settings tabs). Other dialogs, Help articles and the tour are still English. The translations were written without a native review.

## Workspace layout (redesign)

- **Top bar:** church name, save status, global search, playlist picker, Audience / Stage / Rehearsal chips, LIVE badge, Undo/Redo, Import/Export, Settings, Help.
- **Modules:** Playlists, Presentations, Songs, Bible, Media library (Images, Videos, Audio, Backgrounds, Motion loops, Logos), Countdown, Audience display, Stage display.
- **Add Content** bar (song, text, presentation, Bible, image, video, audio, import PPTX/PDF, web page, photo slideshow) works in both Playlists and Presentations.
- **Grouping:** services, service items, presentations and slides can be grouped by name (migration `006_grouping.sql`); drag and drop reorders and regroups.
- **Up Next** rail shows live/next markers, reorder and quick jump. The control bar is a single row with a confirmed Clear All.
- **Web content** is https-only, shown in a sandboxed frame on the audience screen (some sites refuse framing).
- **Appearance:** 5 window styles × 13 accent themes (plus custom), set independently in Settings.
- **Prism Slate** colours icons by function with the rainbow (red = live/stop/delete, orange = video/timers, yellow = settings/help, green = music/add, blue = screens/search/layout, indigo = Bible/text, violet = images/groups/undo). Same function, same colour everywhere.
- **Backups** keep service, service-item and presentation groups.

## Known limitations / outstanding

- **Backup and restore** keep service, service-item and presentation groups (done; covered by tests).
- **Group folding and short screens:** group folds are remembered; the Preview/Live monitors shrink with window height and stay pinned while the slide area scrolls (done).
- **Translations:** the strings added for the redesign exist in all 14 languages but have not been reviewed by native speakers.
- **Web content** appears only on the live audience screen. The operator monitors show an address card instead, on purpose, so a page can never load or play on the operator side.
  - Sites that forbid framing (Canva, Google Docs and similar) used to show a blank white box. Shepherd now removes `X-Frame-Options` and CSP `frame-ancestors` from framed pages only (`src/main/frameHeaders.ts`).
  - Pages that need you to sign in, or that block embedding by script, may still not display. For Canva use the public "view" link of a design, or its Present mode link.


## Editors (Countdown, Slide designer, Stage display)
- **Countdown editor** (Countdown workspace): duration, target time or clock; text, design and background; show on audience, stage or both; Go Live.
- **Slide designer** (Audience workspace, Presentations toolbar): text, shapes, pictures and live camera objects with fills (solid, gradient, image, video, camera) and effects (shadow, glow, outline, blur, opacity, rotation); in-app generated background images; apply a theme to every slide.
- **Stage display editor** (Stage workspace): drag and resize layouts (copy a built-in first), auto-fit text, high contrast, timers, video time left, a stage-only custom message and quick messages.
- Limits: camera objects show on the audience screen only; video time is not available on the web/tablet stage; new editor strings are English only.


## Sunday-safety and compliance tools (added)

- **Song credits on screen (CCLI):** Settings → *Song credits & CCLI*. Enter your CCLI License number once and choose where the credit appears: never, first slide, last slide, first and last, or every slide, with a size slider and a live example. The line reads `“Title” Author · © Copyright · CCLI Song #1234 · CCLI License #5678` and is built from the song's own details, so a song with no author, copyright or number shows nothing. It moves with the words (transitions, Freeze), *Clear text* hides it, and it appears on the audience screen, the operator's live monitor, OBS/vMix `/output` and the stream (not in lyrics-only caption mode). The song editor shows exactly what will appear under *Copyright, license, language and tags*.
- **CCLI usage report:** each song is counted once per day it goes live on the audience screen; rehearsal never counts (migration `007_song_usage.sql`). Open it from Settings → Song credits & CCLI → *Open the usage report*: last 6 or 3 months, this year or custom dates, songs missing a CCLI number are flagged, a use shown by mistake can be removed, and *Save as spreadsheet (CSV)* writes a file Excel opens correctly (formula injection is defused). The title, author, copyright and number are copied at the time of use, so the report stays right after a song is renamed or deleted.
- **Run sheet:** *Run sheet* button on every playlist. Saves a printable A4 PDF of the service order (groups, item types, song keys including *Key for this service*, operator notes, optionally every slide's words) and opens it ready to print. It is rendered in a hidden window with JavaScript turned off.
- **Restore after a crash or power cut:** if Shepherd did not close normally while something was on air (within the last 6 hours), a banner names the slide and offers *Show it again* or *Dismiss*. Nothing is put on screen until the operator chooses.
- **Diagnostics:** Settings → General → *Troubleshooting*: *Open log folder* and *View diagnostics…* (versions, screens, folders, library counts and the latest warnings and errors; no songs, keys or PINs), with *Copy*. The log now rotates at 5 MB (`app.log` → `app.old.log`).
- **Search everything:** the top-bar search also finds Bible references (type `John 3:16` or `ps 23`, Enter opens it in Scripture) and media files.
- **Fix:** *Next item / Previous item* (Page Down / Page Up) while live sent only the first slide's words and background colour, dropping its text format, background picture or video, text boxes and chords. It now sends the full slide.

## Round 2: usage history in backups, SongSelect and ProPresenter import, two-language lyrics, MIDI control (added)

- **CCLI usage history in backups:** a new *CCLI usage history* choice in Backup and restore. Songs still in the library travel with their history; a use of a deleted song is matched by title (and CCLI number) on the other computer, or left out with a note. Restoring twice never doubles a use.
- **Import from SongSelect and ProPresenter 6:** *Import songs…* now reads SongSelect lyrics downloads (`.txt` with the CCLI footer) and `.usr` files, and ProPresenter 6 `.pro6` files (words from the PlainText store, or from RTF in older files). Title, sections, authors, copyright and the CCLI song number come across; the SongSelect footer never becomes a slide; slides with no words are counted in the notes. ProPresenter 7 `.pro` files are binary and are refused with instructions to export as text.
- **Lyrics in two languages:** each song slide has a *Second language* box; on the Lyrics tab, a `---` line in a slide puts the translation under it (round-trips both ways). The translation is drawn under the main words on the audience screen, the previews, thumbnails, Up Next and OBS/vMix, with its own size, colour and italics (Settings → Playback & Themes → *Second language*), and can be turned off for everyone at once. Stored inside the slide's existing JSON, so no database change; included in backups and Worship Presenter exports. OpenLyrics export writes it as a second `<verse lang>` and reads it back (round 15).
- **MIDI control:** Settings → *MIDI control*. *Learn a new trigger*, press a key, pad or button, then choose Next/Previous slide, Go Live, Next/Previous item, Black, Clear text, Clear everything or any macro; limit it to a device or channel and *Test* it. Controllers fire once when pushed past half way. Uses Web MIDI in the operator window (no extra install); system-exclusive messages are always refused.
- **Help** has new topics for all of the above and the round-1 features.

## Round 3: second audience screen and the Scripture browser (added)

- **Second audience screen (Screen 2):** a third output window for another projector, a TV in the lobby or an overflow room. **Screen 2** in the top bar opens and closes it (green when it is full screen, amber with the reason when it had to fall back to a window); Settings → Displays & Output → *Second audience screen* chooses its display and what it shows:
  *Same as the audience screen*, *Slides only* (no messages, props or logo) or *Words only, large* (white on black, with a size slider; second-language lines included).
  It never covers the main, audience or stage display (a pure, tested placement rule), follows unplug/replug like the others, follows rehearsal and Black, keeps the computer awake, and plays a full-screen video in step but **muted**: the sound comes only from the main audience screen, and only the main screen reports playback back to the operator.
- **Scripture browser** (Bible module), built to the supplied design:
  - **Toolbar:** translation (with *Manage translations…*), *Search by reference or verse text…* (a reference offers *Go to*; words list matching verses), *Slide options* and *Look* popovers, and *Standard / Browser*.
  - **Breadcrumb** Books › John › Chapter 3, and a **history** button with the recent passages.
  - **Books:** find-as-you-type (names, abbreviations, aliases like “1 jn”, or the number), *All / Old Testament / New Testament* with counts, rows with number, name and tag (JOHN, 1JOHN).
  - **Chapters:** a grid; **Verses:** numbered rows with ‹ John 3 › chapter arrows.
  - **Click = send, Ctrl+Click = multi, Shift+Click = range** (Ctrl+Shift adds a range). A single click shows one verse per slide for the whole chapter, so Next / Previous continue verse by verse; picked verses use your *verses per slide* setting. The live verses are marked LIVE in red.
  - **Footer:** “N verses selected (John 3:16–18, 20)”, *Clear*, *Add to service*, *Add to presentation*, *Send to Output*.
  - **Right rail in Scripture:** LIVE with *End Live*, the live picture, Previous / Black / Hide the words / Next, *Up next*, and the *Service flow* of the open playlist.
- Verified here by driving the built operator window in Chromium with a stand-in for the desktop API (book filter, chapter, click-to-send, Ctrl+Click, Shift+Click, Send to Output, slide options), and by rendering the second screen's looks. The real Electron windows on real displays still need the hardware checklist.

## Round 4: motion loops, combined verses, monitors in the right column, transition lengths (added)

- **20 built-in motion loops** (`src/shared/motionLoops.ts`): Sunset Horizon, Emerald Mesh, Ocean Depths, Aurora, Royal Velvet, Midnight Stars, Golden Hour, Crimson Grace, Morning Mist, Heavenly Light, Deep Space, Calm Waters, Lavender Fields, Warm Embers, Glacier, Forest Canopy, Rose Dawn, Holy Fire, Graphite Flow, Cross of Light.
  They are drawn by the app (soft lights drifting over a gradient, plus stars, light rays, bokeh, embers or waves), so there are no video files to ship or import, they are sharp at any resolution, loop without a seam, and only use GPU-friendly transforms.
  A new background kind (`kind: 'motion'`) works everywhere a background does: songs, slides, presentations, themes, Scripture, service text slides. **Motion…** in every background chooser opens a grid of live previews; they also appear in *Media library → Motion loops*.
  Drawn on the audience screen, Screen 2, the operator monitors and thumbnails (frozen there, to keep the operator window light) and the OBS/vMix page (built through the CSSOM, so the page's strict style policy is kept). Backups carry them with no file.
- **Picked verses on one slide:** Ctrl/Shift-picked verses are sent as one passage on one slide (flowing paragraph, verse numbers kept if on, reference like *John 3:1–3 (ADB)*), with the text size worked out to fit. *Slide options → Put picked verses together on one slide* turns it off.
- **Preview and Live in the right column** (as in the reference design): Live on top with *End Live* and Previous / Black / Hide the words / Next, then Preview with *Go Live*, then Up Next and the properties. The middle area is all slides and service order. The column is wider (380 px) and scrolls as a whole. *Settings → Appearance → Layout* puts the monitors back above the slides.
- **A length for each transition:** a length picker sits next to the transition in the control bar, and *Settings → Playback & Themes* lists every transition with its own length. Choosing a transition (control bar, Settings, macro or look) brings back its length; an existing single length is kept for the transition that was chosen.

## Round 5: Playlist and Presentation redesign (grouping, Edit Content, colour-coded slides) (added)

Built to the supplied reference: the service order on the left with numbers, coloured type icons and collapsible groups; slide cards with a number, a coloured section badge and a coloured bar; the Live column on the right.

- **Service order in the left column** (Playlists): *Service order* / *Services* switch at the top (opening a service from Services shows its order). Numbered rows with a drag handle, a type icon in its colour, the title and slide count, LIVE / MISSING / last-on-air badges; double-click goes live; Up/Down, Alt+Up/Down and Delete still work. The middle shows the selected item's slides.
- **Collapsible, draggable groups** (service order, Services, Presentations, and presentation slides in Group view), one shared component (`GroupedList`) and one tested rule (`planDrop` in `src/shared/organize.ts`):
  drop *above* an entry (joins its group), *onto* a group heading (into the group, at its end), *above* a heading or on the *end* zone (out of any group), or drag a *heading* to move the whole group (never splitting another). A line, a highlighted heading or the end zone shows where it lands. Several Ctrl-picked rows move together. *Remove from group* keeps the content. Folded groups keep their colours visible as dots; folds are remembered per service.
  A service's new order and groups are saved in **one** step (`playlists:arrange`), shown at once and put back if the save fails.
- **Edit Content for every slide**: pencil and picture buttons on each card (on hover), and a right-click menu (Edit content, Change background, Go Live, colour labels); also *Edit content…* in each service item's menu.
  Song slide: words with chords, second language, colour, background, text format, with a live preview, saved to the song (every service using it updates). Text slide: title, words, colour, background. Scripture item: another passage or translation, same look. Media item: another file, same place, notes and group. Presentation slide: opens the slide designer on that slide, then returns to the service and the slide.
- **Colour-coded slides**: seven colour labels (the app's icon colours, so they follow every accent theme and window style) plus *Auto*. Song sections are coloured automatically (verse green, chorus red, pre-chorus orange, bridge violet, tag yellow, intro/ending blue, interlude indigo); service items use their type colour. Shown on cards (badge and bottom bar), in list view, on folded groups and as the type icons. Saved inside each slide's existing JSON, so **no database migration** and no change to existing data; colours never reach the audience screen, stage, OBS or stream.
- **Slides per row**: Auto / 3 / 4 / 5 / 6 next to the view switch in Grid and Group view (remembered).

## Round 6: slide toolbar, Reorder mode, pager (added)

- **Key toolbar above a song's slides** (service): guitar button (*Play in…* any key, *Original key*), **−** / **+** half step, and the key it is played in with the change (*A +2*), highlighted when moved. For this service only, the band's chords only.
  Fixed on the way (it also affected the older *Key for this service* panel): a key change now shows at once and the moved chords reach the stage as soon as it is saved; before, quick repeated clicks saved the same value and the slides kept the old chords until the service was reopened.
- **Reorder mode (the lock)**: slides are locked by default, so nothing can be dragged by accident during a service. Unlocking shows *Reorder mode ON* (with *Original order* and *Done*). In a service, a song's, presentation's or Scripture item's slides are rearranged **for this service only** (stored with the item next to its key change, copied with the service, the library content untouched; kept by position because songs and presentations get new slide ids when saved, and ignored if the number of slides changes). In Presentations, it rearranges the presentation itself, including dragging into and out of groups in Group view.
- **Pager under the slides**: big Previous / Next buttons, *N / M* across the whole service, song or presentation, and a keyboard button for the shortcuts. They behave like the arrow keys (they move the audience screen once something is live).

## Round 7: Audience display editor, slider fix, folded labels, playing previews (added)

- **Audience display editor** (*Audience display → Open the audience editor*), built like the stage editor: a list of what is on the audience screen (lyrics and text, the song credit, the logo, every prop), a live preview where each box is dragged to move and its blue corner to resize (arrow keys nudge, Shift for bigger steps), and an inspector with exact numbers, lyrics presets (whole screen, lower third, upper third, middle band, left or right half), credit placement, size and when it shows, logo image, size, opacity and corner, prop opacity and size, and *Reset the layout*. Dragging changes the preview at once and saves when let go.
  The lyrics and credit areas (`settings.audienceLayout`, `src/shared/audienceLayout.ts`) and the free logo position apply to songs and text slides everywhere the slide is drawn: audience screen, Screen 2, the operator's monitors and cards, and the OBS / vMix page. Presentation and Scripture slides keep their own boxes.
- **Sliders fixed**: *Interface scale* saved on every step and rescaled the window under the pointer, so it jumped; it now follows the pointer, shows the value while dragging and applies when let go. Every settings-backed slider (Settings, Scripture options, messages and props, darken, text format, the editors) now uses one component (`RangeInput`) that keeps its own position while the save catches up, so none of them stutter.
- **Folded side bar**: shows the list's name written down the strip (*SERVICE ORDER*, *SONGS*, *PRESENTATIONS*…) and its count; clicking anywhere on it unfolds it.
- **Playing previews** (on by default; *Settings → Appearance → Layout*): motion loops move on every slide card and on the Preview and Live monitors; background videos play on the monitors and on the card being previewed or pointed at (not on every card, to keep the operator computer light); a video item shows a large preview with play / pause, stop, loop, mute and position for the audience screen (or *Play on the audience screen* before it is on), following the audience screen's playback without sound. The Live monitor now shows the playing video instead of a still. Web pages and the camera stay pictures in the operator window, as before.

## Round 8: folding right column, background music widget, preview sound, Up Next in place of Preview, see-through pager (added)

- **Right column folds away** like the left list: the button at its top (Playlists, Presentations, Songs, Scripture…) folds it to a 44 px strip that reads **LIVE** in red with a pulsing dot while something is on air (*NOTHING LIVE* / *REHEARSAL* otherwise); clicking the strip brings it back. Remembered between runs.
- **Up Next instead of Preview** in the right column: Live (with End Live and Previous / Black / Hide the words / Next) and then Up Next. The previewed slide is the one shown large in the middle (the tour's Preview step points there). *Settings → Appearance → Layout → Above the slides* still gives both monitors on top.
- **Background music widget**: a **Music** button in the top bar on every screen, showing the track and a pause button while it plays. It opens a player with the audio-bin transport (play/pause, previous, next, stop, fade out, shuffle, repeat, position, volume), every audio file in the library (search, click to play, *Add files…*) and the audio playlists. It plays through the operator computer's sound output, independent of the slides, using the existing audio bin.
- **Sound in the preview**: a headphones button on a video item's preview plays its sound on this computer (remembered); it is silenced automatically while the same video is on the audience screen, so it is never heard twice. Audio items get a small listen player before they are sent.
- **See-through pager**: the Previous / Next bar under the slides has no background; only its buttons catch the mouse, half transparent until pointed at, so the slide or video under it stays visible.

## Round 9: responsive toolbars, playlist picker, music library tools, countdown animations, automatic colours, in-app questions (added)

- **Toolbars that fit** (`operator/useFit.ts`): the top bar, the workspace tabs and the control bar measure their own row (not the window width, so the interface size, language and church name are taken into account) and give up labels step by step for icons with tooltips and accessible names. Pop-ups (search results, menus, the music player) are ignored by the measurement, so they are never clipped. No overlapping, no sideways scrolling.
- **Choose a playlist** in the top bar now opens Playlists with that service's running order in the left column (the sidebar tab lives in `layoutStore.usePlaylistTab`, unfolded if it was folded) and its first item's slides in the middle (`navigation.openPlaylistView`, also used by search).
- **Opens maximized**: the operator window is maximized on launch; 1440×860 is what it restores to.
- **Music widget**: Ctrl+Click, Shift+Click and Ctrl+A pick tracks; *Add to playlist* (new or existing, no duplicates) and *Genre…* act on the picked tracks; files are grouped by genre (fold a genre, or filter to one), and can be renamed inline (double-click, F2 or the pencil). Genres are a new setting, `audioGenres` (asset id → genre), validated like every other setting.
- **Countdown**: built-in **motion loops** as its background (`bgMotion`) as well as pictures and videos, and an **Animation** tab: Progress ring, Pulse, Heartbeat, Tick, Flip, Glow, Breathe or None, plus *Hurry in the last 10 seconds*. The keyframes travel with the countdown (`shared/countdownFx.ts`), so the audience, stage and preview windows all animate. Countdowns saved before this keep working (the new fields are optional).
- **Automatic colour labels**: each verse number has its own colour, choruses are always red, custom sections and presentation groups are coloured by name (a stable hash, so the same name is always the same colour), and ungrouped slides take turns so neighbours differ. A colour you pick still wins.
- **Questions and messages**: every `window.confirm` (43 of them) is replaced by `confirmAsk()` — an animated in-app dialog with the question as the title, the detail underneath and a button named for the action (red, with Cancel focused, when it destroys something; Escape cancels without closing the dialog underneath). Notices and confirmations of done work are animated toasts in the bottom-right corner instead of banners that pushed the workspace down.
- **No sideways scrolling**: every workspace, the Settings, Help and Import / Export dialogs and the music player were checked at 1366×768 and 1100×680; the slide toolbars, the stage display setup and the props list now wrap instead of overflowing.

## Round 10: toolbars that never stick, real font previews, more Bible formats, backgrounds for many things at once, text styling and inline editing (added)

- **Toolbars**: `useFit` now starts again from full labels whenever the bar's width or content changes (and once fonts have loaded), stepping down only while the row does not fit — all before the screen is painted. The old version could stay on icons-only after a moment of narrow width (a window that opens small and is then maximized). **Shepherd Presenter** always shows in the top bar, with the church name under it while there is room.
- **Font picker** (`FontPicker.tsx`): every name drawn in its own font, with search and keyboard choice; recommended fonts, other scripts, then every font installed on the computer (Windows registry via `reg query`, fontconfig elsewhere, plus the browser's Local Font Access when allowed). Font names are now any safe family name (`isFontName`: letters, digits, spaces and `. _ - & ( ) +`) instead of a fixed list.
- **Bible import**: Zefania, **OSIS**, **USFX**, **OpenSong** (how NIV/NKJV/ESV files are usually shared) and **Holy Bible XML / Beblia**, recognised by content (`parseBibleXml`), with footnotes and headings left out, details filled in from the file where present.
- **Backgrounds for many things at once**: Ctrl/Shift+Click in the service order, the song list, presentation slides; Background… under the Scripture verses. Service items get a per-service background (`ItemPatch.background`, stored with the item's other per-service settings; songs and presentations in the library are untouched). Every picker offers Motion loops; the per-slide control has a Motion loop… button.
- **Default look**: Prism Slate.
- **Edit text slide**: the form column can shrink (`minmax(0,1fr)`), the background picker's buttons wrap, the dialog is wider; dialogs now render in a portal, so a dialog opened from another (Motion…, Stock…) sits above it instead of being trapped inside it.
- **Toasts**: a queue in the bottom-right corner; every message fades by itself (3–7 s, with a progress bar); saves of songs, presentations and services, and changes in Settings and the editors, show "saved" toasts (merged into one while typing).
- **Timers & messages** workspace tab with Timers, Messages and Props (they were tucked under Countdown and Audience display).
- **Templates and designs** (and service Templates) fold away from their heading; remembered.
- **Designer text**: double-click a text box to type on the slide with a formatting toolbar (bold, italic, underline, strike, word colour, highlight, clear). Formatting of parts of the text is stored as a small markup (`shared/richText.ts`: `<b>`, `<i>`, `<u>`, `<s>`, `<color #hex>`, `<mark #hex>`), always drawn as text (never HTML); the stage display and search get the plain words. New box styles for songs and boxes: weight, italic, underline, strike, letter spacing, capitals and a text background (panel or per-line highlight with colour, transparency, corners and padding). The OBS/browser-source page renders all of it with the same parser.

## Round 11: core fixes and live-production features (added)

- **One timer list** (`shared/overlays.allTimers`): the Countdown screen's timer (from the Countdown editor) is listed first everywhere a timer is chosen: props, stage layouts, the overlay strip, macros and phones. Timers & messages shows it with the same settings as the editor (one source of truth, `settings.countdown`), plus Start/Pause/Reset on every timer and Show/Hide for the countdown screen. A new timer prop starts on the countdown timer instead of "Choose…".
- **Go Live** opens the audience screen when it is closed (except in Rehearsal), for slides, songs, Scripture, the countdown and props, so what is sent is seen at once.
- **Transparent backgrounds**: `isBgColor` accepts `transparent` for slides, presentations, songs, text slides and backups; a Transparent button sits next to every slide background colour; new presentations, web presentations and text slides are transparent by default.
- **Audience display designer**: every slide in the list has its own Duplicate and Delete, and slides can be dragged into a new order (saved with the presentation, undoable).
- **Media**: Restart in the video/audio transport (with Play, Pause, Stop, seek, loop and volume).
- **Presentations**: filter by kind and sort (your order, name, recently changed, most slides); drag-to-reorder only in your own order.
- **Web content**: share links are turned into embeddable players (`shared/web.embedUrl`: YouTube incl. youtu.be and Shorts, Vimeo, Figma, Canva, Google Slides, Loom, Adobe Express); offline state shows a message and reloads when the connection returns.
- **Lower thirds and scoreboards**: new prop kinds (`PropDef.kind` `lowerThird` / `scoreboard`, optional fields validated), drawn on the audience screens and — like every prop now — on OBS/vMix browser sources (`BrowserOutput.props`, re-sent every second while a timer or clock changes). Quick score buttons in the overlay strip. Clock props can show seconds.

## Round 12: web page control, transparency checkerboard, phone remote designer (added)

- **Control live web pages** (`main/webControl.ts`, `shared/webControl.ts`, `operator/WebControls.tsx`): while a web slide is live, controls under Live send sound on/off, reload, back/forward, previous/next (arrow keys), scroll, and video play/pause to the page on the audience screens. **Control** shows a live picture of the page (captured from the audience window a few times a second) on which clicks, scrolling and keys are replayed through Chromium's input protocol, so they count as real input while the operator keeps focus. Web pages in the operator's own previews are always muted.
- **Transparency checkerboard**: a transparent slide is drawn on a grey checkerboard everywhere in the operator window (`ShowTransparencyContext`); the audience screen still shows black and OBS/vMix see through.
- **Phone remote designer** (More → Phone remote design, or Network settings): theme, main button colour, button and text size, sign-in title, and show/hide/reorder of every section (`shared/remoteDesign.ts`, setting `remoteDesign`). The real phone page applies it (`remotePage(…, design)`); the designer shows that same page in an iPhone, Android or iPad frame (portrait or landscape, remote or sign-in) through the app-only `remote-preview://` address, filled with the current live state, with the QR code and address to try it on a real phone.

## Round 13: send slides to playlists, pager position, framed stage layouts, themed toasts, timer sync, interactive web preview (added)

- **Send to playlist** (right-click a presentation slide): adds a presentation item holding only the chosen slides (`NewItem.slides`, stored as `pick` positions next to the item's other per-service settings), to any playlist, open or not. If those slides are later deleted, the item falls back to the whole presentation.
- **Pager in Songs**: the song editor could shrink inside the scrolling middle column, which put the Previous/Next pager in the middle with content spilling under it. Where slides can be paged, the content now keeps its full height and the pager stays on the bottom edge.
- **Framed stage layouts**: stage boxes can have an outline with a caption set into the bottom edge (`frame`, `frameColor`, `caption`), a new **Live screen** box shows what the audience sees, and two built-in layouts follow the multiview style. The stage editor edits frame, colour and caption, and nudges boxes with the arrow keys (Shift, Alt to resize). Tablet stage pages draw the same frames.
- **Toasts follow the window style**: colours come from the theme tokens, with a shadow for light or dark windows (`data-scheme` on the root) and a coloured strip and tinted icon per kind.
- **Timers**: one `TimerButtons` control (Start/Pause/Resume, Reset) used in the Countdown editor, Timers, timer props and scoreboards, and the overlay strip, all reading the same running state. **Countdown background** pictures now show on the audience screen (they were drawn as video there); the picked file's kind is saved (`bgKind`), and older countdowns try the file as a picture first.
- **Web slides**: the selected web slide is shown live above the slide cards, usable with the mouse (toggle), with reload and its own sound switch (operator previews are otherwise silent).

## Round 14: song editor, IN/OUT text animations, presentation motion, song tags, icons (added)

- **Song editor** (`SongStudio.tsx`, opened by double-clicking a song or the Song editor button): details bar (title, author, CCLI, Chords), tags row, left Style / Motion / Notes tabs with Apply to all slides (Style, Alignment, Animation), centre slide view with colour label, section kind/name, undo/redo, "x of N" and Previous/Next, bottom Background / Applies to / Template bar, right slide list with duplicate, add-after, New, + Section and delete. It edits the same store as the inline editor, so autosave, undo and the live service all stay in step.
- **Text motion** (`src/shared/textMotion.ts`): one model (`TextMotion { in?, out? }`, each `MotionFx` with effect, speed, length, delay, easing, loop) and 29 effects plus None (Fade, Slide, Zoom, Word Fade, Word Rise, Line Reveal, Type On, Character Cascade, Pulse, Shimmer, Blur In, Shake, Bounce, Roll, Skate, Clarify, Ascend, Shift, Merge, Drop, Flip, Swing, Glow, Wipe…). `motionCss` staggers lines/words/letters; OUT plays the movement in reverse while the old words are kept on screen for `outDurationMs`. One `MotionPanel` serves both the song editor and the slide designer; `OutputView` (`MotionWords`) renders it on every app screen, and the browser source page plays it on the whole block.
- **Saved and reopened**: `motion` (and song-slide `notes`) are validated and stored in each slide's JSON by `songRepo` and `presentationRepo`, carried through playlists, `liveSlideOf`, `computeView` and `buildBrowserOutput`. Tests: `tests/round14.test.ts`.
- **Song tags**: `src/shared/songTags.ts` + `SongTags.tsx` (chips, suggestions, remove), tag filter with counts in the song list. **Icons**: music note beside each song title, playlist icon beside each service (template icon for templates).

## Round 15: chord charts and lyric sheets, ProPresenter 7 import, OpenLyrics chords and languages, several stream destinations and SRT (added)

- **Chord charts and lyric sheets** (`src/shared/chordChart.ts`, `ChordChartDialog.tsx`): *Print* in the song details and the song editor, *Chord charts* in a service. Chords sit above the words in a monospace layout, moved to the stage key and the service's transpose, optionally written as capo shapes (capo 1–9) or Nashville numbers; one or two columns, three text sizes, credits on or off, each service song on a new page. The preview is the same self-contained HTML the main process turns into the PDF (sandboxed iframe, no scripts; the PDF window has JavaScript off). The PDF is always made from the saved song.
- **ProPresenter 7 (.pro)** (`src/shared/pro7.ts`): a bounded, schema-light protocol-buffers reader using the published field numbers (cue groups, cues, arrangements, CCLI). Words come from the RTF in each text box; the selected arrangement sets the order and repeats. If a file is laid out differently, every RTF text is read in file order with a warning. Tested with files built to that layout, **not yet with files saved by ProPresenter 7 itself**.
- **OpenLyrics**: inline chords are written as `<chord name="G"/>` and read back (0.9 `<chord root structure bass>` too); the second language is written as a second `<verse name lang="und">` and read back slide by slide, matched by `<lines>` position so a slide without a translation does not shift the rest. Only two languages are kept on import (a warning names the others).
- **Several stream destinations and SRT** (`src/shared/stream.ts`, `streamController.ts`, Streaming tab → *Also send to*): up to three more destinations besides the main one, each RTMP, RTMPS or `srt://host:port` (an SRT key becomes the `streamid`). The picture is encoded once and sent with ffmpeg's `tee` muxer: the main destination stops the stream when it fails (and the reconnect logic takes over), an extra one that fails is dropped with a warning in the status while the others continue. Extra keys are encrypted like the main key (`SecretMap`, `stream-extra.keys`), go in through IPC and never come back out; logs and messages hide every key, SRT stream id and passphrase. The main address may also be SRT (preset *SRT receiver*). Verified with the real ffmpeg here: one run fed an RTMP listener and an SRT listener at once (both received H.264 + AAC) while a third, unreachable destination was dropped and the stream stayed live.
- Test fix: the two older real-ffmpeg tests had no time limit of their own and always hit vitest's 5-second default; they now have 60 seconds, like the new one. The whole ffmpeg file passes here (6 tests).

## Round 16: USFM Bibles, two translations together, keyboard in the slide designer, several cameras, sound outputs (added)

- **USFM** (`parseUsfm` in `src/shared/bibleImport.ts`): the plain-text format Bible societies publish, one file per book; several `.usfm`/`.sfm` files can be chosen at once. Footnotes, cross references, headings, introductions, alternate numbers and word attributes (`\w grace|lemma…\w*`) are left out; combined verses (`\v 18-19`) go under the first number; books outside the 66 are skipped with a warning.
- **Two translations together**: `BibleOptions.parallel` (+ `parallelLayout` side/stacked). Each verse carries the second translation's words as `BibleVerse.alt` (`attachParallel`), so every existing builder (passages, picked verses, combined verses, chapter slides, service items) passes it through and only `buildScriptureSlides` lays it out: two boxes (`parallelBoxes`), one text size sized to fit both, reference "(KJV · WEB)", verses never split so both sides match. Box order stays [words, reference, second] so code that reads the reference is unchanged. The main process attaches the second translation for service items; if it was uninstalled, the item shows the first.
- **Slide designer keyboard** (`SlideCanvas`): arrows nudge 0.5% (Shift 5%), Alt+arrows resize, Delete removes, Ctrl+D copies; in the designer and the Presentations screen; all through the existing undo.
- **Several cameras** (`CameraSettings.sources`, `withSource`, `activeSource`): up to four named cameras; switching copies the device and mirroring into the active camera, which the projector, offscreen stream page and web pages already follow, so there is no second rendering path. Quick buttons in the camera strip and a macro step *Switch camera* (`cameraSource`, skipped with a warning if that camera was removed). The phone remote still switches layouts only, not cameras.
- **Sound outputs** (`audioOutput` setting, `useAudioOutput`): room media (audience window) and background music can each go to a chosen output with `setSinkId`; an unplugged device falls back to the default output. **Device routing itself could not be heard here** (no sound hardware in this sandbox): the choice, saving and the fallback path were checked; try it on the church computer.

## Round 17: PowerPoint fidelity, cameras (green screen, Live monitor, phone switching, PTZ), scheduled streams, viewer chat, sermon notes (added)

- **PowerPoint import (Morph and designer decks)** (`src/shared/pptx.ts`): pictures used as shape fills (photos in rectangles, rounded boxes, circles), shapes inside `mc:AlternateContent`, coloured and gradient shapes (including theme-styled ones), the layout's and master's own graphics (honouring *Hide background graphics*), theme colour shading (lumMod/lumOff/tint/shade) and transparency, rotation, cropped pictures, `bgRef`/gradient backgrounds, text sizes and colours inherited from the placeholder and master styles, *Shrink text on overflow*, and bottom/middle anchoring. Shapes parked outside the slide (Morph staging) and hidden shapes are left out, with a note. Slides may now hold 60 boxes and text as small as 15%. Tested with decks built in that layout (`tests/pptxMorph.test.ts`), **not yet with the reporter's own file**.
- **Green screen** (`src/shared/chromaKey.ts`): one self-contained WebGL keyer used by the projector, the operator's Live monitor and the stream page (injected as text, like the rich-text parser). Verified in Chromium: the key colour comes out fully transparent and other colours untouched. A keyed *Camera only* layout shows the slides behind the person.
- **Camera in the Live monitor** (`useCameraPlacement`, shared with the audience window), on by default.
- **Phone remote**: buttons for each named camera, and a PTZ pad (hold to move; the pad is built once and any finger lift stops the camera, so a refresh can never leave it moving).
- **PTZ** (`src/shared/ptz.ts`, `src/main/ptz.ts`, `src/renderer/src/lib/ptzUsb.ts`): VISCA over IP (UDP with Sony framing on 52381, plain UDP/TCP for PTZOptics and others) with presets, and USB cameras through the browser's pan/tilt/zoom constraints with positions saved by the app. Macro step *Camera position*. VISCA verified against local UDP/TCP test sockets; **no physical PTZ camera was available**, and USB PTZ could not be tried here.
- **Scheduled streams** (`src/shared/streamSchedule.ts`, scheduler in `src/main/index.ts`): weekly or one-off, start time and length; late starts up to 5 minutes after sleep; a manually started stream is never stopped by a schedule.
- **Viewer chat** (`src/shared/viewerChat.ts`, `src/main/viewerChat.ts`, `ViewerChatBar.tsx`): Twitch read anonymously over TLS IRC; YouTube through the Data API with an encrypted key, polled at YouTube's pace (at least every 8 s). Messages can go *To audience* / *To stage* through the existing quick messages. Tested against a local fake Twitch server and a fake YouTube API; **the real services could not be reached from this sandbox**.
- **Sermon notes** (migration `008_sermon_notes.sql`, `SermonNotes.tsx`, `sermonStore.ts`): one document per service, pages split by `---`, shown on the stage display (new *Sermon notes* box and built-in layout) through the operator's stage feed, page turning from the operator, the strip under the slides and the phone (which also shows the page), PDF export, copied with the service and included in backups.
- Fixes found on the way: the phone page's camera section used inline `style=` attributes, which its security policy blocks (moved to classes); `mergeMessages` no longer refreshes the chat bar for repeats.

## Round 18: control a live web page from the big preview, with no pointer on the audience screen (added)

- **Control the audience screen** (`WebSlidePreview.tsx`): when the selected web slide is the one live, the big preview can switch from the operator's own copy of the page to a live picture of the audience's page (larger, refreshed every 200 ms). Clicks, scrolling and keys there go to the audience page through Chromium's input protocol (`src/main/webControl.ts`), the same path as the control pad under Live, which now shares the component (`WebControlPad`, with a large mode).
- **No pointer on the audience screen**: after every click or scroll the synthetic pointer is moved off the page (`mouseMoved` to -1,-1), so the page gets `mouseleave` and players hide their hover bars and tooltips (verified in Chromium that an embedded page receives `mouseout`/`mouseleave`). Alt+click keeps pointing (`keepHover`), for menus that open on hover. The audience and second-screen windows also inject `cursor: none !important` into every web page frame as it loads (`hideCursorInFrames`; verified in Chromium against a page that sets its own pointer), so a mouse that strays onto the projector shows nothing either.
- Not tried with Canva itself or in the Electron app here; Canva's own behaviour on `mouseleave` is assumed from how its player hides its bar.

## Round 19: Media library icons, PowerPoint fonts and big titles, 13 motion graphics loops (added)

- **Media library menu** (`ModuleBar.tsx`): an icon in its colour for each part (all, images, videos, audio, backgrounds, motion loops).
- **PowerPoint fonts** (`src/shared/pptx.ts`, `src/shared/fonts.ts`, `src/main/fontLibrary.ts`, `AddedFonts.tsx`): each text box keeps its font (run, box, placeholder, master, or the theme's heading/body font for `+mj-lt`/`+mn-lt`). At import, fonts that are neither Windows/Office fonts nor installed (the app's installed-font list) are downloaded once from Google Fonts (Latin subsets, woff2, regular and bold when available), kept in the media folder's `fonts/` with an index, served as `media://font/…` to every window (CSP `font-src` added) and as `/fonts/…` (behind the output key) to the stream/OBS page, which loads them with the FontFace API. Fonts that cannot be found are named in the import notes. Verified here against the real Google Fonts service (Italiana, Outfit regular and bold) and with a fake service in tests.
- **Big titles**: text size may now reach 600% (was 250%), so a 138 pt title on a 540 pt slide keeps its ~332%.
- **Titles parked at the edge**: a text box mostly outside the slide (less than 60% of its width or half its height showing), as Morph decks place the next slide's title, is left out instead of being squeezed into the visible sliver one letter per line. Pictures partly off the slide are kept (cropped).
- **13 new motion loops** with new effects (`src/shared/motionLoops.ts`): Silk Ribbons, Golden Dust, Neon Grid, Light Streaks, Halo Rings, Soft Clouds, Prism Lattice, Light Leaks, Winter Snow, Stained Glass, Cosmic Nebula, Gold Shimmer, Easter Sunrise (33 in all). Drawn in CSS like the others: no files, no outside resources, seamless loops (repeating patterns move by exactly one period).
- **Not verified with the reporter's deck**: its exact layout (and whether Canva-specific effects remain) can only be confirmed by importing it again.

## Round 20: PowerPoint pictures at the slide edge, one-line titles, font weights; toasts in the theme's colour (fixed)

- **Pictures from neighbouring slides**: Morph decks park the next slide's pictures just outside the slide. A picture partly on the slide used to be squeezed (or "covered") into the visible strip, and every box was forced to at least 4% of the slide, so a hairline became a strip. Now a picture is cut exactly where the slide ends and keeps PowerPoint's own crop (new `SlideElement.crop`, drawn by `cropCss` in the app and in the stream/OBS page); slivers under 1.5% at the edge are left out; turned shapes are judged by where they land after turning (`rotatedBounds`), and non-picture shapes mostly outside are left out. Imported boxes keep 0.1% precision.
- **Titles on one line**: PowerPoint's "Wrap text in shape" off (`bodyPr wrap="none"`) becomes `TextFormat.noWrap` (no wrapping in the app or the stream page). Words are no longer broken in the middle when a box is a little narrow (`overflow-wrap: break-word`).
- **Weights**: text is regular unless the deck says bold (titles were made bold before, which widened them). A font named with its weight ("Raleway Light", "Montserrat SemiBold Italic") becomes the family plus `weight`/`italic` (`splitFontStyle`), and that weight is downloaded from Google Fonts along with regular and bold.
- **Toasts**: the background already followed the theme; done/info toasts now also use the theme's accent colour (they were always green). Warnings keep the warning colour.
- Not verified with the reporter's deck itself (not available here); please import it again.

## Round 21: the right "deleted" message, delete/rename/reorder in background music, a draggable mini player

- **Deleted items in a service** (`trashNote` in `src/shared/organize.ts`, used by `PlaylistBody.tsx`): the note now names where the item really is: Deleted songs for a song, Deleted presentations for a presentation, the media library's Deleted list for a media file, and a plain "This item has been deleted" for text slides and anything else. It always said "Deleted songs" before.
- **Audio files** (`AudioWidget.tsx`): each file has a pencil (rename, as before) and a bin; with files picked there is a Delete button, and the Del key works. Deleting moves the files to Media library → Deleted (restorable), stops one that is playing, and takes them out of every audio playlist (`forgetTracks`). The confirmation says how many playlists are affected.
- **Playlists**: each playlist can be opened to list its tracks; click a track to play the playlist from there, move tracks up/down (`moveTrack`), take one out (`removeTracks`). Rename (pencil or double-click) and delete (the files stay) per playlist, and New playlist.
- **Mini player** (`MusicMiniPlayer`, mounted in `Operator.tsx`): a small floating card turned on from the music player's header. Drag by its top strip (pointer capture, kept inside the window, arrow keys to nudge); its position and whether it is shown are remembered in this computer's local storage. Shows the track, playlist and time with a thin progress bar; previous / play-pause / next, mute and volume; + opens Audio files, the expand icon opens the full player, × hides it (music keeps playing). Play with nothing loaded opens the files to pick from.
- Tests: `tests/audioManage.test.ts`. Checked in the browser build with a mock back end (delete, Del key, playlist reorder/remove/rename/delete/new, mini player drag/position/mute/expand/close). Not checked in the packaged Electron app with real audio files.

## Round 22: exact-copy PowerPoint import, quick transitions, PowerPoint label, music dock

- **Exact copy** (`src/main/slideRender.ts`, `importSlidePictures`/`createPictureDeck` in `src/main/pptxImport.ts`, `pictureDeckInput` in `src/shared/importSlides.ts`): the import dialog now asks for the PowerPoint look. *Exact copy* (default) has Microsoft PowerPoint draw each slide (Windows: a PowerShell script drives `PowerPoint.Application`, opening the file read-only and windowless and calling `Slide.Export(…, 'PNG', width, height)`; the file and folder are passed as script parameters, never pasted into the script) at the output width (1280–3840). Without PowerPoint, LibreOffice (found in its usual install places or on the PATH) writes a PDF with hidden slides included, in a private profile, which the screen turns into pictures with the existing PDF route. Each slide is one picture (`fit: contain`, black behind), with the slide's name, speaker notes and auto-advance time from the file; if the picture count differs from the slides read, the pictures are used alone. Without either program, the deck is rebuilt as editable boxes with a note saying so. *Editable* is the previous rebuild.
- **Transitions**: *Quick* (default) drops PowerPoint's own transitions, so slides use the app's transition (Morph decks carried two-second-plus dissolves, which is the delay reported). *As in PowerPoint* keeps them. For decks imported earlier, the slide panel in Presentations has **Use the default transition on every slide**.
- **PowerPoint label**: new presentation category `powerpoint` (set by both import modes). The service order shows a PowerPoint file icon and "PowerPoint · N slides"; the Presentations list shows the icon and can filter by PowerPoint.
- **Music dock** (`MusicMiniPlayer` in `AudioWidget.tsx`): a redesign of the mini player. Folded: grip, +, play/pause, sound (click mutes, wheel sets volume), unfold. Unfolded: title, position "n / total · time", previous, next, repeat (off/all/one), shuffle, start again, clear queue, fold; seek bar and volume with accent-filled sliders (`.music-range`); the queue with an equalizer on the current track, click to play, drag to reorder, × to remove. + opens a quick picker (play a playlist, tick files and Add to queue, Import…). Sits under dialogs.
- **Queue editing** (`src/shared/audioBin.ts`, `audioController.ts`): new requests `enqueue`, `removeAt`, `moveTo`, `clear` (also accepted from phones); the playing track keeps playing unless it is the one removed.
- Tests: `tests/pptxExact.test.ts` (including a real LibreOffice render of `tests/fixtures/two-slides.pptx`, skipped where LibreOffice is not installed), `tests/audioManage.test.ts`. Checked in the browser build with a mock back end. **Not verified here:** the PowerPoint (Windows) path, which needs Windows with PowerPoint; and the reporter's own deck.

## Round 23: camera items, resizable sidebars, slide pictures out of the library, icon colours, countdown backgrounds, media library, movable pager, performance engine, saved layout, sticky notes

- **Camera in Add content** (`AddCameraDialog.tsx`, `cameraSlide` in `contentSlides.ts`): device list (refreshes on plug-in), live preview, name, mirror, use the camera's sound, start muted. A camera object can now carry its own device (`SlideElement.input: CameraInput`; the Settings camera when absent). In a service it is its own item (`PlaylistItem.source: 'camera'`, camera icon); in a presentation a full-screen camera slide. The camera's own microphone (same device group) plays only on the main audience window through the media sound output (`OutputSoundContext`, `LiveInput.tsx`), and only while the new `cameraAudioMuted` setting is off: **Camera sound** in the control bar appears while such a camera is live.
- **Sidebars** (`SidebarFold.tsx`, `Operator.tsx`, `RightRail.tsx`): the fold button sits in the list heading row (Service order, Services, Presentations; at the search row in Songs and Themes). Both side columns have a drag handle (pointer, arrow keys, double-click to reset); widths are per workspace for the left column. The grid's `grid-template-columns` glides (`.app-shell`), the list slides in.
- **Slide pictures stay with presentations** (migration `009_slide_pictures.sql`, `importFile(…, forSlides)`, `mediaRepo.setOwner/allLiveAssets`): pictures from PowerPoint (both import modes) and PDF pages get `owner = 'slides'` and are not listed in the media library. Importing the same picture yourself puts it back in the library. Backups include the slide pictures presentations use; *Check for missing files* and *Remove unused files* cover them too. Pictures imported in earlier versions stay in the library.
- **Icon colours** (Settings > Appearance > Icon colours): as the theme / by what they do (any theme) / all in the accent, plus your own colour per kind of icon with Vivid, Pastel, Warm and Cool starting points (`ui.icons`, applied as `--ic-*` variables).
- **Countdown**: background kinds Colour, Gradient (2–3 colours, straight with angle or radial, 10 presets, slow drift), Picture/video, Motion loop and Camera (`bgGradient`, `bgCamera`, `countdownBackground`); 8 more animations: Bounce, Zoom, Slide up, Focus, Swing (per second), Neon, Float, Colour shift (loops).
- **Media library** (`MediaViews.tsx`, `src/main/localFiles.ts`, `src/shared/localFiles.ts`): Library / This computer tabs; sort Newest, Oldest, Type, Name; Grid and List views; a full-area drop overlay for drag-and-drop import. *This computer* lists folders you add (folder dialog) with breadcrumbs, filter and search; pictures and videos preview through `media://local/?p=…`, which the main process serves only inside an added folder and only for media files. Import by double-click or by ticking several.
- **Movable Previous/Next pager**: drag its grip; the position is saved per place (service, presentation, songs); arrow keys nudge, double-click resets.
- **Performance engine** (`src/shared/performance.ts`, `src/main/perfMonitor.ts`, `SettingsPages.tsx`, `PerfMeter.tsx`): Settings > Performance shows live processor (system and app), memory and app memory with 2-minute sparklines, the hardware (CPU, cores, RAM, GPU and whether it is accelerated), profiles (Auto, Best quality, Balanced, Light), switches (play previews, reduce window animations, adapt by itself, top-bar meter, use the graphics card with restart), and recommendations with one-click actions (hardware video encoder for NVIDIA/Intel/AMD, Light when busy or low on memory, 1080p instead of 4K on weaker machines, GPU back on). Auto sets previews once for the computer on first run and lightens them if the system stays at 85%+ for ~30 s (once, with a message). The audience screen is never changed.
- **Saved layout** (`src/shared/uiPrefs.ts` as the `ui` setting, `uiPrefs.ts` with a debounced `updateUi` that flushes on close): sidebar widths and fold state (moved from window storage, migrated once), right column width, pager places, icon colours, hidden screen parts, strip order, sticky notes, media library view/sort/folders. Everything is validated (`normalizeUiPrefs`) and is part of the settings file and backups. Other small conveniences (music dock position, last import choices, presentation sort) stay in the app's own storage, which also survives restarts.
- **Screen layout** (Settings > Screen layout): show or hide the Add content bar, the pager, Up next, item details, the web page controls, each strip under the slides, the Music and Notes buttons; order the strips; reset widths/pager or the whole layout (notes, icon colours and folders are kept).
- **Sticky notes** (`StickyNotes.tsx`): Notes button in the top bar (with a count); paper-coloured notes (six colours) that drop in with a little wobble, sit slightly tilted and straighten while you work; drag by the strip, resize from the corner, pin, fold to a tab, delete (asks if it has text), add another; autosave with a "Saved" tick and "Edited … ago"; up to 12 notes.
- Tests: `tests/uiPrefs.test.ts`, `tests/localFiles.test.ts`, `tests/pptxExact.test.ts` (slide pictures not in the library), `tests/pptx.test.ts`. Checked in the browser build with a mock back end and Chromium's fake camera: notes, pager drag, Add camera (preview, name, sound), Performance, Screen layout, icon colours, countdown gradient, media list view and This computer. **Not verified here:** real camera sound, the GPU switch and hardware readings on Windows, and the local-folder previews through the real `media://local` protocol (served by the main process, unit-tested for its folder checks).

## Round 24: fold button placement, menus beside their buttons, a calmer header

- **Fold button** next to the Service order / Services switch (Playlists) and the search box (Presentations, Songs); list headings no longer carry it. Folding is smoother: the list keeps its width and slides and fades away while the column glides shut (`.sidebar-out`), the folded strip fades in after, and opening slides the list back in. Easing `cubic-bezier(.32,.72,0,1)`, 0.3 s.
- **⋯ menus fixed** (`FloatingMenu.tsx`): menus are drawn in their own layer (a portal), so no panel clips or covers them, and open right beside the ⋯ button (flipping left or up near the edges). Two causes were fixed: the list's slide-in animation kept a transform that made it the frame for "fixed" menus (now `backwards` fill only), and the interface scale (CSS zoom) double-scaled positions (on-screen positions are now divided by the zoom). Measured in the browser build at 100% and 125%: the menu's left edge is 6–8 px right of the button and level with it, and nothing covers it. The same component is used for the slide cards' right-click menu. Menus are roomier: a heading with the item's name, icons in soft badges, a line before Delete, arrow-key navigation.
- **Header** (`WorkHeader.tsx`) for services and presentations: a card with the name as a large editable title, the date and event (or kind and slide count) as compact fields underneath, Run sheet / Chord charts / Sermon notes (or Undo / Redo / Add to service) as small buttons that turn icon-only when the card is narrow (measured, not by window size), and ⋯ for Duplicate, Save as template / New from template, Run sheet, Keyboard shortcuts and Delete. A chevron folds it to one slim line (saved as `ui.compactHeader`).
- **Add content**: one **Add** button opens every kind of content, grouped (Words, Media, Bring in) with a line explaining each; Song, Text slide, Bible and Image stay one click away.

## Round 25: service timing, song arrangements, hotkeys, announcement loop, music ducking, video conversion

- **Service clock and timing** (`src/shared/serviceTiming.ts`, `ServiceTiming.tsx`, migration `010_item_timing_hotkeys.sql`): per-item planned time (`playlist_items.planned_sec`, `PlaylistItem.plannedSec`), shown in the service order and as a total in the header. A right-column panel (hideable in Screen layout) shows the time, the service's running time, ahead/behind (time since start against the planned time of the items before the current one, plus the current item's overrun), the current item's time against its plan with an amber/red bar, and the expected end. The clock starts with the first Go Live of a service item (not in Rehearsal) or with Start, adds up each item's time across visits, and is kept per service in the window's storage (a clock from another day starts afresh).
- **Song arrangements** (`src/shared/arrangements.ts`, `ArrangementBar.tsx`): named orders of section labels saved with the song (in its settings JSON, so no schema change). Labels are used rather than section ids because a song save recreates its sections. A repeated section gets `~2`, `~3` ids; editing such a slide edits the song's own slide (`baseSlideId`). A song item can use one (`ItemPatch.arrangement`, kept with the item's per-service settings; choosing another clears the item's own slide order).
- **Hotkeys**: service items (`playlist_items.hotkey`, one key per service) and presentation slides (`PresSlide.hotkey`). A key press that is not an app shortcut (and not while typing) puts the matching slide in the open list live, otherwise the matching item's first slide. The key recorder refuses the app's own shortcuts and reserved keys; keys are normalised (`shift+g` → `Shift+G`).
- **Announcement loop**: a new prop kind `slideshow` (presentation + seconds per slide) drawn by `OverlayLayer`: the presentation's slides fade one into the next on the prop's own layer, full screen or in its box, independent of the slides; the turn comes from the clock so every screen shows the same slide. Not drawn on the OBS/stream web page yet (that page draws props separately).
- **Music ducking** (`src/shared/ducking.ts`, `AudioPlayer.tsx`): background music glides to a set share of its volume (default 25 %, 0.8 s fade) while a video or sound file plays with sound on the audience screen, or a camera's sound is on; control in the music player. New setting `ducking`.
- **Video and sound conversion** (`src/main/mediaConvert.ts`, `CONVERTIBLE`/`convertArgs` in `src/shared/media.ts`): MOV, MKV, AVI, WMV, FLV, MPG, M2TS, TS, 3GP, VOB, OGV become MP4 (H.264 yuv420p, AAC, fast start, at most 4K wide); AAC, WMA, AIFF, OPUS, M4B, AMR become M4A, on import (dialog, drag-and-drop, This computer), with progress in the library. A library file that cannot play has **Convert to MP4**, which replaces its file in place so everything using it keeps working. Uses the same ffmpeg as streaming; without it, the import says so.
- Tests: `tests/round25.test.ts` (including a real MOV → MP4 conversion with ffmpeg, skipped where ffmpeg is missing). Checked in the browser build with a mock back end: planned time, hotkey recording (with the taken-key warning) and pressing it, arrangement choice and editing, the clock panel with a service in progress (9 min behind = 5 min late + 4 min over), the ducking control and the announcement loop editor and preview. **Not verified here:** ducking against real playback in the desktop app.

## Round 26: scheduled actions, video markers, Bible downloads

- **Scheduled actions** (`src/shared/schedule.ts`, `Scheduler.tsx`, setting `schedule`): Timers & messages > Schedule. Each action has a time, days of the week or one date, and what to do: start the countdown, go live with a service item (it opens the service if needed), show/hide a prop (for example the announcement loop), play an audio playlist, fade the music, black screen, or run a macro (stream, recording, cameras, looks…). The operator window checks every 15 s and runs what is due at its minute, up to two minutes late, once per day (`shepherd.scheduleRuns` in the window's storage, so a restart does not repeat it), with a message. Try now runs one at once. The service clock shows the next one. Checked in the browser build: an action set for the current minute ran on load, and did not run again after a reload.
- **Video markers** (`src/shared/markers.ts`, migration `011_media_markers.sql`, `media:setMarkers`): named points on a video or sound file (at most 50, kept in time order). The playback bar shows them as diamonds on the seek bar and as buttons (click to jump), with previous/next marker, and **Marker here** at the current position; the file's details list them (rename, retime, remove, play from, add at a typed time).
- **Bible downloads** (`src/shared/bibleCatalog.ts`, `src/main/bibleCatalog.ts`, `BibleCatalog.tsx`): 23 public-domain translations in 16 languages from the Beblia Holy Bible XML collection, each one whose file states it is public domain. The URLs are pinned to commit `61622da…`, so the text cannot change; only catalogue entries can be fetched, from one host, with a 40 MB limit; the text goes through the normal importer and must hold at least 5,000 verses. Installing twice reuses the installed one. Reached from the translation picker in Bible (Download a Bible…) and from translation management. Every catalogue file was downloaded here at the pinned commit and installed through the real importer (KJV 31,102 verses … Textus Receptus 7,957, New Testament only).
- Also fixed while testing: the service clock's "next scheduled" line selected a new empty list on every render when no schedule was saved, which looped React; it now uses a fixed empty list.
- Tests: `tests/round26.test.ts`.

## Round 27: LED walls, shaped screens, edge blending, fill and key

- **Custom output size** (Settings > Displays & Output > Shape and size): any size from 640 × 360 to 7680 × 4320, for an LED wall's own pixel size or a wide fill-and-key canvas.
- **Output mapping** (`src/shared/outputMap.ts`, `components/MappedOutput.tsx`, `OutputMappingCards.tsx`, setting `outputMapping`): for the audience screen and Screen 2 separately, the picture's area in the signal (presets or exact percentages; the picture keeps its shape inside it), its shape (rounded corners, oval, or a black-and-white mask picture from the Media Library), soft edges, and mirroring left–right / upside down for rear or ceiling projection. A screen with nothing set is drawn exactly as before.
- **Edge blending**: one wide picture across two projectors. The audience screen shows the left part and Screen 2 the right part, overlapped by 5–40 % of one projector, each fading out over the overlap with a gamma-corrected ramp (alpha = (1 − t)^(1/γ), so the light of the two adds to an even level). Turning it on sets the output width to the whole picture (e.g. 1920 → 3552 at 15 %); turning it off puts it back. While blending, Screen 2 shows the right part whatever look is chosen.
- **Fill and key** (`src/shared/output2.ts`, `Audience.tsx` `KeyGraphics`): three new Screen 2 looks for a vision mixer: Fill (words, and if chosen lower thirds, messages and props, on black), Key (the same shapes turned white on black, keeping how see-through each part is: a 70 % band gives a 70 % grey key), and Fill and key side by side (one double-width output). Layout lower third or middle, band on/off and strength, text size.
- Checked in the browser build against the mock: each look and mapping drawn and measured (an LED area of 60 × 40 % on a 960 × 540 window placed a 384 × 216 picture centred in it; the two blended halves continue across the overlap), and the Settings cards saved what was changed. Not checked here: real LED processors, projectors and mixers.
- Tests: `tests/round27.test.ts`.

## Round 28: back to the service, countdown items, bulk media delete, inline song edit/delete, automatic updates

- **Back to the service** (`store.ts` `returnTo`/`detour`, `navigation.ts` `returnToFlow`, `ControlBar.tsx`, shortcut **R**): every slide sent live from a service or presentation is remembered; when something else goes live (a Bible verse during the sermon, a library song, a quick slide) a **Back to …** button appears in the control bar. It (or R) reopens that service or presentation at the remembered slide and puts it back on screen (a video slide is only selected, not restarted). Rehearsal does not change it.
- **Countdown as a service item** (`src/shared/countdownItem.ts`, `CountdownItem.tsx`): Add > Countdown in a service, or **Add to a service** in the Countdown editor (any service, the open one first). Stored as a text-slide item with a `countdown` cue (length or time of day, optional caption; no migration needed), kept when the item is edited as a slide. Going live saves the timing into the countdown screen, resets, starts and shows it, without changing the slide underneath; the next slide sent from anywhere hides it again. Timing can be changed in the item details.
- **Media library: pick several and delete** (`src/shared/multiSelect.ts`, `MediaViews.tsx`, `mediaStore.ts`): click, Ctrl/⌘+click, Shift+click (follows the shown sort and filter), tick boxes, Select all / Select none (Ctrl+A), Esc clears, Delete key. A bar shows the count with Delete (to Deleted) or, in Deleted, Restore and Delete for good. Delete for good still goes through the existing purge, which only removes files nothing uses; the rest are reported and kept.
- **Songs: inline edit and delete**: each song row has a pencil (opens the song editor) and a bin (to Deleted songs, with a confirmation); Deleted songs have Restore. Picked songs (Ctrl/Shift+click) can be deleted together. Each slide card of the open song has a pencil (that slide in the song editor) and a bin (deletes the slide; Undo brings it back).
- **Automatic updates from GitHub Releases** (`electron-updater` 6.6.2, `src/main/updater.ts`, `src/shared/updates.ts`, `UpdatesCard.tsx`, setting `updates`): checks 45 s after start and every 6 hours, downloads in the background and installs on quit (`autoInstallOnAppQuit`); **Restart and update** installs at once (asks first when something is on air). Settings > General > Updates shows the state, release notes, Check now / Download, automatic on/off, test versions (pre-releases), and the repository (owner/name or a github.com address; empty = the one written into the installer). Only the installed app updates.
  - **Publishing a release**: `.github/workflows/release.yml` builds the Windows installer on a tag `vX.Y.Z` (it must match `version` in package.json), runs the type check and tests, and publishes the installer, its blockmap and `latest.yml` as a GitHub Release with the built-in `GITHUB_TOKEN`; the repository is taken from the checkout, so the installer's `app-update.yml` points at it. Locally: `GH_TOKEN=… npm run release`. Without code signing, Windows SmartScreen warns on first install; updates still verify the download's SHA-512.
- Checked in the browser build against the mock: a Bible verse sent during a service showed "Back to Rock of Ages", and R put the service slide back and returned to Playlists; Add > Countdown and the editor's Add to a service sent a countdown item; going live with it saved the 10-minute timing and sent reset, start and show, and the next slide hid it; media Ctrl+click, Shift+click and Select all picked 2, 3 and 4 files and Delete moved them to Deleted; song row and slide card icons edited and deleted; the Updates card showed a ready update and saved a repository typed as a github.com address. Not checked here: a real update (it needs an installed, published build) and the release workflow on GitHub.
- Tests: `tests/round28.test.ts`.

## Round 29: CueDeck name, logos and slide background

- **The app is now CueDeck**: every name the operator, phones and OBS see (top bar, window and page titles, Help, messages, backups, recordings `CueDeck-….mkv` in "CueDeck Recordings", the installer `productName`). Kept on purpose: `appId` (so CueDeck installs over earlier installs and auto-updates reach them), the backup format id and `.shepbackup` extension (old backups still open), and the saved-preference keys. `src/main/appIdentity.ts` (imported first) names the app and keeps using the earlier data folder ("Worship Presenter", or "worship-presenter" from development) when it holds a library, so nobody loses songs, services or media (`src/shared/appName.ts`, tested).
- **Logos** (`src/renderer/src/assets/brand/` holds the three files as given; `components/Brand.tsx`): `BrandIcon` and `BrandLockup` drawn from them as inline SVG. The lockup's words take `--brand-cue` / `--brand-deck`, set by `styleVars` from the appearance (`BRAND_WORD_COLORS`: white / #a9bbd0 on dark looks, #0f141c / #1e88d9 on Daylight, as in the dark- and light-background lockups), so the logo changes with the theme at once. Shown in the top bar (icon only when the bar is tight, the church name under it when there is room), on the first tour step and in Help. App icon: `build/icon.png` (1024 px, rendered from the SVG) and `build/icon.ico` (16–256 px) for the installer; the SVG is the window favicon, and the phone remote / OBS / stage pages carry it as favicon and on the remote's PIN screen.
- **CueDeck slide background**: the first style in **Generate** (slide designer and Countdown editor), drawn at any size to match cuedeck-slide-background-1920x1080 (navy edges, blue halo, warm centre, rings at radius 300/470/660 px of 1920); pixel-checked against the original within a few levels. Saved as "CueDeck slide background". Also the first **motion loop** (`cuedeck`): the same design with the three rings breathing out of step and a slow ripple.
- Checked in the browser build: the top-bar logo words are white / #a9bbd0 on the dark look and #0f141c / #1e88d9 on Daylight; the window title is CueDeck with the icon as favicon; Generate lists CueDeck first and previews it; the audience screen plays the CueDeck loop. Not checked here: the Windows installer icon in a real build.
- Tests: `tests/round29.test.ts` (and the record/backup/permission tests now expect the new name).

## Round 30: zoom steps, brand kit, favicon, splash screen

- **Live zoom − / +** (`liveReducer.ts` `zoomStepFrom`, `MAX_ZOOM` 2, `ZOOM_SCALE_STEP` 0.05; `ControlBar.tsx`): 100%, 105%, 110% … 200%, with the amount shown between the buttons; a zoom between steps (dragging) goes to the next step. The phone remote's buttons use the same steps and show the zoom in percent. Older zoom commands above 200% are held at 200%.
- **Brand kit** (the kit's files are in `brand/`: svg masters, PNG icons/logos/marks, favicons, splash, brand sheet, README): installer icons from the kit (`build/icon.png` 1024, `build/icon.ico` 16–256, `build/icon.svg`); logo masters in `src/renderer/src/assets/brand/`. Brand colours as the default look: **CueDeck Night** window style (App Night #0f141c, Mist #a9bbd0 text, Cue Orange warnings) and **CueDeck Blue** accent (Cue Blue #1e88d9, Sky #3aa0ee → Deep Blue #1768b4 gradient, icons coloured by function). The operator window opens on App Night. Settings keeps every other style and accent.
- **Favicon**: `src/renderer/public/` holds the kit's favicon.ico, favicon.svg, favicon-32, apple-touch and Android icons and site.webmanifest, linked from `index.html` as in the kit's head snippet (relative paths, so they work from the installed files); theme-color #0f141c. The phone remote / OBS / stage pages use the kit's favicon.svg.
- **Splash screen** (`src/main/splash.ts`, `src/main/splash.html` = the kit's splash animation without its script): a frameless window covering the main display's work area (maximized), App Night background, CSS-only animation (scripts are off in it; reduced-motion respected). It opens right after the settings are read; the operator window appears when it is ready and at least 3.2 s after the splash showed, then the splash (kept in front) fades out over it; it never stays longer than 15 s. Setting `splashScreen` (Settings > General > Starting CueDeck).
  - Checked in Electron 33 under a virtual display with the real `Splash` class and a stand-in main window ready at 2 s: the splash filled the 1600 × 900 screen and played (tile and rings, the C drawing in, "Cue" and "Deck" sliding in, dot and glow); the main window appeared at 3.7 s and the splash was gone 0.15 s later.
- Checked in the browser build: the favicon links resolve; the default look is App Night with Cue Blue; zoom + went 100 → 105 → 110 → 115 → 120% and − back to 115%, sending exactly those scales; Appearance lists CueDeck Night and CueDeck Blue first; the splash toggle is on by default.
- Tests: zoom expectations updated (`liveReducer`, `network`, `rehearsal`), appearance tests for the brand look, and `tests/round30.test.ts`.
>>>>>>> aadff87 (Initial commit)
