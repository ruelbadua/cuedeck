# Bible, presentations and per-slide backgrounds

## Bible

### Why there is no Bible built in
Most modern translations are copyrighted, and this app never downloads or ships one. You import a translation you are allowed to use
(public domain, or covered by your church's license or permission). The text stays on your computer. A small King James sample
(a few dozen verses, for testing only) can be added with **Add the King James sample**.

### Importing (Bible view, then Import translation…)
Three file types are understood. After reading the file you see how many verses and books it contains, any problems found, and you fill in
or check the translation's name, short name (like KJV), language and copyright. You must tick the box confirming you have the right to use it.

| File | Notes |
|---|---|
| `.json` Worship Presenter | `{"format":"worship-presenter/bible","version":1,"translation":{"abbreviation":"KJV","name":"King James Version","language":"en","copyright":"…"},"books":[{"book":"John","chapters":{"3":{"16":"For God so loved…"}}}]}`. `book` is a number 1–66 or a name. `chapters` can be a list (starting at chapter 1) or an object keyed by chapter number; verses likewise. |
| `.xml` Zefania | The common free-Bible XML (`<XMLBIBLE>`, `<BIBLEBOOK bnumber>`, `<CHAPTER cnumber>`, `<VERS vnumber>`). Books outside the 66-book canon are skipped and reported. |
| `.txt` / `.tsv` | One verse per line: `John 3:16<tab>For God so loved…`. Lines starting with `#` are comments. The file has no details, so you type them in. |

OSIS and USFM are not supported yet. Nothing is installed until you confirm; an import that is interrupted is removed on the next start.
Duplicate verses, empty verses and unreadable lines are counted and reported, never silently dropped.

### Finding passages
Type a reference or use the Book / Chapter / From / To pickers. Examples that work: `John 3:16`, `Jn 3:16-18`, `1 Cor 13`, `Ps 23:1-6`,
`Gen 1:1-2:3`, `Ps 1-3`, `John 3:16,18-20`, `Rom 8; 12`. Common abbreviations and spellings (I John, 1st John, Psalm/Ps., Song of Songs) are recognized.
You can also search for words (every word must appear). Recently shown passages are remembered.

### Slides from a passage
Choose verses per slide, a character limit (longer verses are split, never cut), whether to show verse numbers, the reference and the translation,
and the look (start from a theme, then adjust color, background image or video, and text format). Each slide is labelled with exactly the verses on it
("John 3:16–17 (KJV)"). **Add to service** puts the passage in the open playlist; **Add to presentation** copies the slides into the open presentation,
where each slide can then have its own background.

## Presentations
Open **Presentations** (or **Announcements**, which shows announcement designs). Built-in templates: Sermon outline, Announcements,
Welcome and service order, Scripture reading, Prayer and offering, Special event. They are read-only; **Duplicate** or **New presentation from this** makes your own.

- Slide kinds: title, text, scripture, image, video, announcement, closing, blank. Each starts with sensible boxes.
- A slide holds any number of text boxes and pictures. Drag a box to move it, drag the blue corner to resize, or type exact percentages in the panel.
  Boxes cannot leave the slide. Each text box can have its own font, size, color, alignment and position.
- **Video slides** play a video or audio file when you go live (the picture on screen does not change); use the playback bar to control it.
- Everything saves automatically. Undo and redo work (toolbar, or Ctrl+Z / Ctrl+Shift+Z when not typing in a box).
  Deleting a slide that has content asks first. Deleted presentations can be restored.
- **Save as template** turns your design into a reusable template. **Add to service** puts the whole presentation in the playlist.

## A different background on every slide
- **Songs:** select a slide, then use *Background for this slide* in the panel on the right: its own color, and **Same as song**, **No image or video**,
  or **Choose image or video…** (darken and fit are adjustable). Slides with their own background show a small film icon or color dot in the grid.
  *Use for all slides in this section* and *…every slide in the song* copy a slide's background to others.
- **Presentation slides:** the same control, plus *Use this background on every slide*. The presentation's own background is the default.
- **Text slides in a service:** each one has a color and an optional image or video of its own.
- **Bible slides:** one look per passage; add the passage to a presentation to style slides one by one.
- Videos behind text play silently and loop. If two slides in a row use the same video, it keeps playing instead of restarting.

## Hardware and behavior checks
1. Add the King James sample, show `John 3:16-17`, Go Live: text and the reference appear; Clear text hides the text but not a picture.
2. Import a small `.txt` Bible (a few lines): the preview counts match, and cancelling installs nothing.
3. Create a presentation from *Sermon outline*, give two slides different background videos, step through with Next: each slide shows its own background; neighbours with the same video do not restart it.
4. Drag a text box on the canvas with the mouse: it follows the pointer and stays inside the slide.
5. Add the presentation and a Bible passage to a playlist and step through the whole service with Next.
