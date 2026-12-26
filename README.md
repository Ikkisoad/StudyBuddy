# StudyBuddy

A local-first web app for studying Japanese with PDFs, manga and text files. Read, write or highlight directly over pages, pick up exactly where you left off, and organize your library with editable titles.

## Features

- **Library** — Add PDFs, CBZ manga and text files, or choose **Add image folder**. You can also drop files and folders onto the library. PNG, JPEG and WebP pages, including those in chapter subfolders, are sorted by name with numbers in order (1, 2, 10). Each book has an editable title, cover, reading progress, and annotation and bookmark counts.
- **Text Files** — Add a `.txt` in Japanese, such as a transcript or a story, and it opens as pages of real text. Browser extensions work on it: one that adds furigana puts it above the kanji, in space kept for it. The file can be UTF-8, UTF-16 or Shift JIS. Times such as `[00:01:35]` at the start of a line stand in a column of their own and are left out when you copy or look up words. You can write on the pages, as on any other book.
- **Your Own Tabs** — Press **+** next to the library's tabs to make one, such as *Manga*, and choose it on a book's card. Books added while a tab is open go into it. Every book is also in **Library**, and removing a tab never removes its books.
- **Automatic Last-Page Tracking** — Resume where you left off in single-page or continuous scroll mode.
- **Page Annotations** — Use the pressure-sensitive **Pen**, translucent **Highlighter**, draggable **Text Notes** with Japanese IME support, and drag **Eraser**. Once you have used a pen, a finger scrolls the page instead of drawing; a button in the toolbar changes that. Undo or redo changes per page and toggle ink visibility for self-testing.
- **Answer Sheets** — Open **Answers** to annotate a blank sheet for the current page. Answers save automatically and are included in study backups.
- **Homework** — Open **Homework**, choose a book and add pages (such as `12-15, 18`), or save the page you are reading from the toolbar. Tick pages off as you finish them, and **Clear done pages** takes the ticked ones off the list. Its **History** tab keeps every finished page with the day and the time it took, also after it is cleared; removing a book removes its history too. Opening a page from the list pauses a running study timer; ticking one off doesn't. While the timer runs with a homework page open, the time is added to that page until you tick it, and the list shows it beside each page, with each book's total.
- **Geovanna** — A study companion with a timer. Click her to change her size, or drag her anywhere. When you have been away from the tab for a while, she pauses the timer and calls you back; you type after how many minutes (1 to 240), or keep the timer running.
- **Study Time** — What the timer counts is kept for each day and each book. **Studied today** in the library shows today, this week and every book.
- **Dictionary** — Select words in a PDF, a text or a note and press **Look up**, or type them in **Dictionary**. A conjugated verb or adjective (かぶります, 高かった) also finds its dictionary form, and several words parted by commas or spaces are each looked up. It uses [Renshuu](https://www.renshuu.org). It needs your own API key, saved in the library's **Renshuu** tab. The key is kept encrypted in this browser, is sent only to Renshuu, and is never part of a backup.
- **Translation** — Under the dictionary’s box, for the whole text in it (typed, or filled by looking up a selection), between Japanese and English. It needs no key. **Translate to English** (or **to Japanese**) translates on your computer, so the text stays there; it shows only in browsers that can, such as Chrome or Edge on a computer, which download a language pack the first time. **Open in Google Translate** opens the same text on Google’s site in a new tab, which sends it to Google. Nothing is translated or sent until you press.
- **Text Copying & Study Aids** — Use **Read / Copy** (`V`) to select text notes, text files and embedded PDF text. Bookmark pages, jump from the thumbnail sidebar, and export annotated pages as PNG.
- **Private Local Storage + Backup** — Books, progress, titles, bookmarks, and annotations are stored locally in IndexedDB and work offline. Export or restore them as JSON from the library's **⋮** menu.

### What a backup holds

Titles, tabs, progress, bookmarks, homework and the time spent on it, study time and everything you wrote. It does **not** hold the PDFs, images and text files themselves, so keep your own copies. After restoring in a new browser, add each file again and its notes come back by themselves.

Your library belongs to one browser and one address, `http://localhost:5173`. Clearing that browser's site data deletes it.

## On a phone

`npm run build` makes a `dist/` folder that any host for plain files can serve over HTTPS, in any folder. Open that address on the phone and add it to the Home screen: it then opens like an app, without a connection too. A new version is fetched in the background and starts when you press **Update**.

The phone has its own library. A backup carries your notes over; add the book files again there. [docs/phone-app.md](docs/phone-app.md) has the choices for hosting.

## Getting Started

```bash
npm install
npm run dev
```

Then open `http://localhost:5173`. On Windows you can double-click `start-studybuddy.bat` instead.

## Keyboard Shortcuts (Reader)

| Key | Action |
| --- | --- |
| `V` / `H` | Read / Select text tool |
| `P` | Pen tool |
| `M` | Highlighter tool |
| `T` | Text note tool |
| `E` | Eraser tool |
| `D` | Look up the selected words, or open the dictionary |
| `Space` (hold) | Pan around zoomed page |
| `←` / `→` | Previous / Next page (single-page mode) |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / Redo on current page |

## Checks and build

```bash
npm run typecheck
npm test
npm run build
```

The tests need Chrome or Edge and use an empty, temporary library.

## Credits

See [CREDITS.md](CREDITS.md).
