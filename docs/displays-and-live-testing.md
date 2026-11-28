# Displays and live-output checklist

The audience screen is a separate window controlled by the main process. The operator window can reload or
change songs without touching it. Everything below needs a real projector or TV, so please run through it once
before a Sunday service and report anything that behaves differently.

## Setting up
1. Connect the projector or TV and set Windows to **Extend these displays** (Win+P).
2. In the app: Settings, then **Identify displays**. A large number appears on each screen for three seconds.
3. Choose the projector in **Audience display** (or leave it on Automatic, which uses the first screen that is not the main one).
4. Toolbar: **Audience screen off, Open**. With a second display it goes full screen there; with only one display it opens in a window.
5. Settings, then **Show test pattern**. Check that the yellow (5%) and cyan (10%) boxes are fully visible. If the projector crops them, increase the Safe margin in the song's text format.

## Checks
| Check | Expected |
|---|---|
| Click a slide | Only the blue Preview changes. The audience screen does not. |
| Go Live (Enter) | The audience screen changes using the chosen transition. |
| Shift+Enter or the Cut button | Instant change, no transition. |
| Black (B) while text is frozen (F) | Screen goes black immediately. Pressing B again returns to the frozen picture. |
| Edit the live slide's text | The audience screen does not change until Go Live. |
| Unplug the projector | A warning banner appears. The audience screen moves to a window on the main display. The live slide, black or frozen state, and playlist are unchanged. |
| Plug it back in | The audience screen returns to full screen on that display. |
| Esc on the audience screen | Leaves full screen only. Nothing else changes. Use **Return to full screen** in the toolbar. |
| Close the audience window | Live state is kept. Reopen it from the toolbar and the same content appears. |
| Import 50+ songs while a slide is live | Next and Previous keep responding during the import. |
| Close the operator window | The app quits (the audience screen closes with it). Reopen the app; nothing goes on the audience screen by itself. |

## Notes and limits
- The audience cursor is hidden. Content comes only from the live state; operator notes, menus and thumbnails are never rendered there.
- Database work runs in the app's main process and finishes quickly. Large imports pause every few songs so commands still go through. A very large library search could still cause a brief delay; moving the database to a background process is on the list for the reliability phase.
- Keyboard shortcuts work while the operator window has focus. There is no system-wide hotkey for Black yet.
- Video and audio playback arrive in Phase 5. The stage display arrives in Phase 7.
