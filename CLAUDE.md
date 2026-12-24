# StudyBuddy: notes for working in this repo

A local-first web app for studying Japanese with PDFs, manga folders and text files: a library, a reader with
ink, highlights and text notes, an answer sheet per page, homework tracking, a dictionary
(Renshuu) and a study companion with a timer (Geovanna). React 19, TypeScript, Vite and
Tailwind 4; PDFs are drawn by `pdfjs-dist`. There is no server and no account: everything the
owner reads and writes lives in their browser. It is not a Godot project, so the shared rules
about Godot, `wimi_*` modules, controllers and `tr()` don't apply.

## Running and checking it

```
npm run dev         # http://localhost:5173
npm run typecheck
npm test            # every test; `npm test -- backup` runs the files with that name
npm run build       # typecheck, then a production build into dist/
```

- `start-studybuddy.bat` is how the owner starts it: `npm run dev` with the browser opened.
- **Never try things out on `localhost:5173`.** The browser keeps the owner's library under that
  exact address. Use another port (`npx vite --port 5291 --strictPort`), which starts empty, and
  a page you made yourself, never the owner's books.
- **`npm run dev` never registers the service worker** (`pwa/worker.js`); only a build does. On
  `localhost:5173` it would go on serving old code. The build writes `sw.js` with a list of every
  file, so nothing is listed by hand.
- **Never change the port or the host the app runs on** without a way to carry the library over:
  a new address is a new, empty library.
- Before a commit: `npm run typecheck`, `npm test` and `npm run build` pass, and a change to what is
  on screen was looked at in a browser.
- Tests are `tests/*.test.mjs`, on Node's own runner. `tests/run.mjs` starts a Vite server and a
  headless Chrome or Edge with an empty profile and no internet; `openApp(t)` from `tests/app.mjs`
  opens the app in its own library. A script error in the page fails the test. Every change to
  behaviour comes with its test.
- Stop only the servers you started. Other sessions run Vite and Node too.

## Layout

| Where | What |
|---|---|
| `src/App.tsx` | The app's state: which book is open, imports, homework, backup, toasts |
| `src/components/LibraryView.tsx`, `LibraryTabs.tsx` | The library, its tabs, its filters, and the Renshuu tab |
| `src/components/ReaderView.tsx` | The reader: toolbar, zoom, shortcuts, undo, saving, reading modes |
| `src/components/PdfPageSurface.tsx` | One page: its picture, text layer, ink and text notes. Also the answer sheet |
| `src/components/HomeworkDialog.tsx`, `GeovannaCompanion.tsx` | Homework; the companion and study timer |
| `src/lib/db.ts`, `backup.ts` | All of IndexedDB, plus backup and restore; the checks a backup must pass |
| `src/lib/bookLock.ts` | One tab per book: a second one waits |
| `src/lib/readingDocument.ts` | What the reader needs from a book. `pdf.ts`, `imageDocument.ts` and `textDocument.ts` provide it |
| `src/lib/documentImport.ts`, `zip.ts` | What was picked or dropped, as books to add; reading a CBZ |
| `src/lib/textDocument.ts` | A text file as pages of real text, which browser extensions may change (furigana). Its page numbers are fixed: another size moves notes already written |
| `src/lib/ink.ts` | Drawing and erasing strokes, and drawing notes for the PNG export |
| `src/lib/homework.ts`, `studySession.ts`, `studyTime.ts`, `format.ts`, `titleUtils.ts` | Pure rules, with no browser needed |
| `src/lib/renshuu.ts`, `renshuuKey.ts` | The Renshuu dictionary API; its encrypted key |
| `src/lib/dictionaryLookup.ts`, `deconjugate.ts` | The words in a dictionary search, and the dictionary forms to ask for |
| `src/components/DictionarySidebar.tsx`, `TextTranslation.tsx`, `src/lib/translate.ts` | The dictionary panel, and translating its text |
| `src/lib/installedApp.ts`, `pwa/`, `public/manifest.webmanifest` | The app on a phone: installing, offline use, updates |
| `tests/` | The tests, and what runs them |
| `public/` | PDF.js's own character maps, fonts and decoders, with their licences |

## The owner's data

This is the part that can't be rebuilt. Be careful with it.

- IndexedDB `studybuddy-japanese-pdf`, version 3: `pdfs` (titles, progress, bookmarks, homework,
  cover), `pdfFiles` (a `Blob` for a PDF or a text file, or an `ArrayBuffer` until an old one is next opened; a list
  of image blobs for a folder or a CBZ) and
  `annotations` (one record per page, `<book>:<page>` or `<book>:answer:<page>`),
  `tabs` (the owner's own library tabs; a book's `tabId` says which one it is in) and `studyTime` (time studied, per day and book).
- Positions and widths of ink and notes are fractions of the page, never pixels.
- Records written by older versions must keep opening. A new field is optional and has a default
  where it is read. A change to the stores raises `DB_VERSION` with a tested upgrade.
- A backup (JSON) holds the `pdfs`, `annotations`, `tabs` and `studyTime` records. It leaves out the book files,
  covers, preferences and the Renshuu key. A change to what is stored is also made in the backup,
  its restore and its checks.
- A restored book whose file isn't here has `needsFile`. Adding a file of the same size and page
  count joins it.
- Preferences are in `localStorage` under `studybuddy.*`. So is what a closing page couldn't save
  in time (`studybuddy.unsaved.*`, `src/lib/unsaved.ts`), until the next start saves it.
- The Renshuu key is encrypted in its own database, `studybuddy-secrets`, and goes only to `api.renshuu.org`. Never
  print it, log it, or put it in a backup, a test or a commit. Tests never call Renshuu.

## Rules

- **No new dependencies without asking.** Say what it is, its size and its licence. The same goes
  for downloaded fonts, dictionaries and art.
- No Python, including throwaway scripts. Use Node, bash, awk, sed or PowerShell.
- No hosted CI (GitHub Actions). Checks run locally, before the commit.
- Nothing about the owner's books or notes leaves the browser. A new outside service is the
  owner's decision.
- Everything works with a keyboard and has a name a screen reader can read. Mark Japanese text
  with `lang="ja"`.
- Art and other assets that aren't ours are listed with their licence in `CREDITS.md`.
- Git: commit and push finished, checked work to `main` without asking. Commit only your own
  changes: the owner edits here too, so check `git status` first and leave their files alone.
- Work comes from [ROADMAP.md](ROADMAP.md), and the owner's open questions are in
  [QUESTIONS.md](QUESTIONS.md) (the shared `roadmap` skill).
