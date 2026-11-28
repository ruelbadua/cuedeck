# Test on the real computer (before relying on it)

Most of this has been tested away from your equipment, but some things can only be proven on the church computer, with your projector, mixer and internet. Allow about an hour, on a weekday, **not** on a service day. Tick each box; if anything fails, copy the System check report (Streaming tab) and the notes of what you did.

## 1. Basics (10 minutes)
- [ ] Shepherd starts, the operator window opens, and the audience screen appears on the projector, full screen.
- [ ] Put a song live; the words appear on the projector. Black / Clear / Freeze work.
- [ ] Each slide transition (toolbar) looks right on the projector, and a presentation slide with animated boxes builds in order.
- [ ] Play a full-screen video from the media bar. Pause and seek it.

## 2. System check (5 minutes)
- [ ] Put `ffmpeg.exe` next to Shepherd (or set its path), then **Streaming > System check > Run the check**.
- [ ] Every line is OK or has a note you understand. Encoding speed should be at least 1.5× for your stream size; if not, lower the size/frame rate or choose the graphics-card encoder and run it again.
- [ ] Choose the audio input (mixer or virtual cable). The check should show it as present.

## 3. Audio bin (5 minutes)
- [ ] Import two audio files, make a playlist, play it. Pause, next, previous, seek, volume all respond.
- [ ] **Fade out** lowers the sound smoothly to silence, then stops.
- [ ] Turn shuffle and repeat on and let a short track end: the next one starts by itself.
- [ ] Move or rename one file on disk, then play the playlist: it skips the broken one and shows a message.

## 4. Phone and tablet (10 minutes)
- [ ] **Phone and OBS** tab: turn on the remote and web pages. If Windows asks, allow private networks.
- [ ] Scan the QR code with a phone on the same Wi-Fi, enter the PIN. Next, Back, Black, a macro and a slide from the list all work, and the projector follows.
- [ ] A wrong PIN five times locks the phone for a minute.
- [ ] Open the **stage address** on a tablet: lyrics, next slide and timer show, and a long verse shrinks to fit.
- [ ] Turn the remote off: the phone loses access at once.

## 4b. Camera or capture card (10 minutes, only if you use one)
- [ ] **Camera** tab: click **Allow camera access**, choose your camera or capture card. The preview shows live video.
- [ ] Set the projector to *Slides only* and the stream to *Camera in a corner*. Put a song live and check the **projector** has no camera and the **stream preview** (or a recording, or the Full output web page opened on this computer) has the corner picture.
- [ ] Try each layout from the **Camera strip**, and one from the phone. Side by side keeps the words readable in the narrower area.
- [ ] *Words over the camera*: the words appear on a plate and disappear on black.
- [ ] Unplug the camera for ten seconds: the picture shows the slides alone, then the camera returns by itself after you plug it back in.
- [ ] Back to *Slides only*: the camera's light goes off.
- [ ] If you point the projector at the camera as well, check the projector shows it with no lag you mind, and that closing other camera programs fixes any "in use" message.
- [ ] Stream and record with the camera layout for five minutes: still Live, no dropped frames. (Compositing a camera adds CPU load: run the System check after choosing a camera.)

## 5. OBS or vMix (10 minutes, only if you use them)
- [ ] Add a Browser source with **Full output**; it matches the projector, including a video and a transition.
- [ ] Add **Lyrics only** over your camera; the words appear on a dark plate and vanish on black.

## 6. Recording (10 minutes)
- [ ] **Start recording**, put up a few slides and a video, speak into the mixer, wait two minutes, **Stop recording**.
- [ ] **Show file** opens the folder. The file plays in VLC with picture **and** sound, at about the expected size.

## 7. Streaming (20 minutes)
- [ ] Make a **private or unlisted** event in YouTube (or your service), paste the address and key, **Start streaming**.
- [ ] Status shows Live within about 15 seconds, with a steady frame rate and no climbing "dropped" count.
- [ ] The service's preview shows the same picture as the projector, with sound.
- [ ] Unplug the network cable for 10 seconds and plug it back: it shows Reconnecting, then Live again.
- [ ] **Stop streaming** ends it. Close and reopen Shepherd: the key is still saved but never shown.
- [ ] Stream and record **together** for five minutes: still Live, no dropped frames.

## 8. Second audience screen and MIDI (10 minutes, only if you use them)
- With three displays connected, open Audience, Stage and **Screen 2**: each must go full screen on its own display. Unplug the Screen 2 display: it falls back to a window with an amber chip; plug it back in.
- Try each look (Settings → Displays & Output): *Same*, *Slides only* (a message must not appear), *Words only*.
- Play a video: it runs on both screens in step, sound only from the main audience screen.
- MIDI: connect a controller, *Learn a new trigger*, set it to Next slide, press it during a song.

## What to send back if something fails
The System check report, which step failed, and what you saw. Shepherd's log file (in its data folder) helps too.
