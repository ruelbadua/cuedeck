# What Shepherd does not have yet (checked against the code)

This was checked by searching the source, not from memory. "Absent" means nothing in the code does it.

## Built
Songs and lyrics, playlists/services (with service dates and templates), the live engine (black, clear, freeze, test pattern), media library, themes, Bible, presentations (with animation), stage display and overlays (timers, messages, props), macros and looks, audio bin, phone/tablet remote, OBS/vMix web pages, streaming, recording, camera input, system check, undo/redo, keyboard shortcuts, import/export of songs (OpenLyrics, native, plain text).

## Missing, most important first

**Safety of your data and your service**
1. ~~Backups that include media files, and a restore flow.~~ Done (Backup and restore).
2. ~~Session restore after a crash or power cut.~~ Done (recovery banner).
3. ~~Diagnostics in the app.~~ Done (Settings → General → Troubleshooting; the log rotates at 5 MB).
4. **Automatic updates.** None; each new version is installed by hand.
5. **Installer verification.** The Windows installer is configured but has not been built and tested, and there is no signed build or final app icon. (README Phase 9.)

**Content features**
6. ~~Copyright and CCLI display and reporting.~~ Done (song credits on screen, usage report with CSV export).
7. ~~Search across everything.~~ Done (songs, presentations, playlists, Bible references and media in the top bar).
8. ~~Importing from other programs.~~ PowerPoint, SongSelect (.txt, .usr), ProPresenter 6 and ProPresenter 7 (.pro, words only; not yet tried with files saved by ProPresenter 7 itself) are done.
9. ~~Printing or exporting a service sheet.~~ Done (Run sheet PDF).
10. ~~Chord charts and sermon notes.~~ Done (chord charts and lyric sheets; sermon notes per service on the stage display, phone and PDF).

**Show control**
11. ~~A second audience output.~~ Done (Screen 2, with three looks). **NDI/Syphon output** is still absent.
12. **Timeline cues and DMX.** (MIDI triggers: done. Macros and slide cues exist.)
13. ~~A canvas editor for presentations.~~ Done (drag, resize, arrow-key nudging and typing on the slide).
14. **Integrations** with Planning Center or other church-management software.

**Streaming and video**
15. **Mixing sound for the stream.** The picture is sent from Shepherd; sound comes from an input you choose.
16. ~~More than one stream destination, SRT.~~ Done (up to four destinations at once, RTMP/RTMPS/SRT), ~~scheduled streams~~ and ~~viewer chat (YouTube, Twitch)~~ done. **Viewer analytics and Facebook chat** are still absent. (The hosted-service side of Resi is not something an app can replace.)
17. **Camera extras:** ~~switching between several cameras~~, ~~PTZ control~~ (VISCA over IP and USB), ~~chroma key~~ and ~~camera in the operator's live preview~~ are done. Still absent: camera sound, and putting a camera layout inside a Look (macros can set it). Name graphics are covered by lower-third props.

## Not testable away from your equipment (unproven until you run `docs/hardware-checklist.md`)
The hidden window that draws frames for ffmpeg (including the camera inside it), the audio-bin player, encrypted key storage, Windows audio-device listing, the folder picker, and the Electron operator window itself.
