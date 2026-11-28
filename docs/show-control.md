# Show control guide

Everything here is under **Macros, audio, streaming** in the sidebar, except slide cues (Properties) and the transition list (toolbar and Settings).

## Macros and cues
1. **New macro**, name it, pick a colour.
2. **Add step** repeatedly. Steps run top to bottom; **Wait** steps delay everything after them (up to 60 s per wait, 120 s total).
3. Run it with the play button, from the **Macros** strip above the controls, or from a phone.
4. To run it when a slide goes live: select the slide, then **Properties > Cue**.

Rules worth knowing:
- *Black on / off* and *Freeze on / off* check the current state first, so running a macro twice never flips the screen back.
- If something a macro refers to was deleted (a timer, a message, a look, a playlist), that step is skipped, you see a notice, and the other steps still run.
- **Cancel waiting steps** cancels steps that have not happened yet. It does not undo steps that already ran.
- A cue runs every time its slide is sent live (including pressing Go Live again), not when the slide is merely selected.

## Looks
A look is: which props are showing (every other prop is hidden), whether to hide all messages, the stage layout, and the transition. Each can be "leave as it is".

## Transitions and animation
Pick the slide transition in the toolbar. In a presentation, select a text box or picture and choose **Animation when this slide goes live**; with several boxes use **Build in order**. Animations play on the audience screen, the stream and browser sources, not in editor previews.

## Audio bin
Import audio into the media library, then make a playlist (**Audio** tab) and add files. *Fade-out* is per playlist. A track that fails to play is skipped (with a notice); if three in a row fail it stops instead of looping.

## Camera or capture card (**Camera** tab)
Choose your camera or capture card (click **Allow camera access** the first time, so the names appear), then pick a layout for each of two outputs:
- **On the projector:** what the audience screen shows. Most churches leave this on *Slides only*.
- **On the stream, recording and web pages:** what people watching online see.

Layouts: *Slides only*, *Camera only*, *Camera in a corner over the slides* (any corner, 15–60% wide), *Side by side* (camera on either side, 25–75% of the width; the slides are laid out for the narrower area), and *Words over the camera* (the slide's words on a dark plate at the bottom, like a lower third).

During the service, change the layout from the **Camera strip** above the controls, with a **macro** step (*Camera*), from the **phone remote**, or on the Camera tab. Black covers the camera too. A full-screen video from the media bar still plays over everything.

Things to know:
- The camera is opened only while a layout needs it, and released when you return to *Slides only*, so its light is off the rest of the time.
- If the camera is unplugged, taken by another program, or missing, the picture **falls back to the slides by itself** (never a black box) and looks for the camera again every few seconds.
- **No sound is taken from the camera.** The stream and recording use the audio input chosen in the Streaming tab: point it at your mixer, or at the capture card's audio input.
- OBS and vMix browser pages do **not** show the camera (a web page on another computer is not allowed to open it). Add your camera in OBS or vMix as usual and use Shepherd's pages for the slides.
- Some capture cards and webcams allow only one program at a time. Close Zoom, Teams or OBS's own camera source before using it here.
- One camera at a time. There is no camera switching between several, and no PTZ control yet.

## Recording (top of the **Streaming** tab)
Choose a folder (default: Videos / Shepherd Recordings), size, frame rate and quality, then **Start recording**. Files are named `Shepherd-2026-11-08-1030.mkv` and never overwrite each other. Matroska (.mkv) keeps everything recorded so far if the computer loses power; open it in VLC or most editors, or convert it to MP4 with ffmpeg or VLC. Shepherd will not start with less than 1 GB free. Recording uses the same audio input as the stream. Recording and streaming at once encodes the picture twice, so check the encoding speed first (below).

## System check (top of the **Streaming** tab)
**Run the check** before your first service and after changing settings. It runs a few seconds of test picture through your chosen encoder and reports how many times faster than real time it goes (anything under about 1.1× will stutter live), and checks the audio input, whether the stream key can be stored, the recordings folder and free space, whether the network port is free, and whether the streaming address can be found. **Copy report** gives plain text you can send to whoever helps you; it contains no keys or PINs.

## Phone remote and OBS / vMix (**Phone and OBS** tab)
Tick what you want. Shepherd starts a small web server on the chosen port (default 8686).
- Phone: open the address shown, enter the PIN. Windows may ask to allow Shepherd on private networks: allow it.
- **Next** from a phone with nothing live puts the selected slide live.
- The **Slides** list on the phone shows the list the live slide came from, grouped by song. Tap a slide to put it live. The Phone-and-OBS tab shows a QR code for the address.
- **Stage display for tablets:** with the web-pages switch on, open the stage address on a tablet. It shows your stage layout, including timers, the clock and stage messages. Tap once for full screen, and set the tablet's screen not to turn off.
- OBS: add a *Browser* source, paste **Full output** or **Lyrics only**, set the size to your output size. Lyrics options: `&pos=top|center`, `&size=120`, remove `&plate=1` for no dark plate.
- **New PIN** signs every phone out. **New address key** breaks old browser-source addresses.

Security model: the remote only accepts a fixed list of commands, needs a PIN (5 wrong tries lock a device for a minute; 30 across all devices lock everyone for five), uses a bearer token rather than cookies so another web page cannot make your phone press buttons, and serves nothing but its own pages and library pictures/videos. It is **not encrypted**: do not expose the port to the internet.

## Streaming
1. Install ffmpeg (a Windows "essentials" build is enough) and put `ffmpeg.exe` next to Shepherd, or enter its location.
2. Choose the service, paste the address (Resi: the RTMP address and key from your Resi account) and save the key.
3. Choose the audio input (mixer or virtual cable). With none chosen the stream is silent.
4. Start with a **private/unlisted** stream and a 720p30, 3000 kbps setting.

How it works: a hidden window draws the same page OBS uses, Shepherd sends its frames to ffmpeg at a steady rate, and ffmpeg encodes H.264 + AAC to your service. If the connection drops it retries after 2, 4, 8, 16 and 30 seconds, then stops with a message. A refused key, a missing encoder or an unusable audio device stops immediately with advice.

A full-screen video played from the media bar appears on the stream and in browser sources (picture only, muted). Your computer must keep up: if the status says it is too slow, lower the size, the frame rate, or switch the encoder to your graphics card.
