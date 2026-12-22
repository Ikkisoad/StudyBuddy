# StudyBuddy

A local-first web app for studying Japanese with PDFs and manga folders. Read, write or highlight directly over pages, pick up exactly where you left off, and organize your library with editable titles.

## Features

- **Library** — Add PDFs or choose **Add image folder** to import a manga. You can also drop a folder onto the library. PNG, JPG, and JPEG pages, including those in chapter subfolders, are sorted by name with numbers in order (1, 2, 10). Each book has an editable title, cover, reading progress, and annotation and bookmark counts.
- **Automatic Last-Page Tracking** — Resume where you left off in single-page or continuous scroll mode.
- **Page Annotations** — Use the pressure-sensitive **Pen**, translucent **Highlighter**, draggable **Text Notes** with Japanese IME support, and drag **Eraser**. Undo or redo changes per page and toggle ink visibility for self-testing.
- **Answer Sheets** — Open **Answers** to annotate a blank sheet for the current page. Answers save automatically and are included in study backups.
- **Text Copying & Study Aids** — Use **Read / Copy** (`V`) to select text notes and embedded PDF text. Bookmark pages, jump from the thumbnail sidebar, and export annotated pages as PNG.
- **Private Local Storage + Backup** — Books, progress, titles, bookmarks, and annotations are stored locally in IndexedDB and work offline. Export or restore study records and annotations as JSON.

## Getting Started

```bash
npm install
npm run dev
```

Open the local URL shown in your terminal (default: `http://localhost:5173`).

## Keyboard Shortcuts (Reader)

| Key | Action |
| --- | --- |
| `V` / `H` | Read / Select text tool |
| `P` | Pen tool |
| `M` | Highlighter tool |
| `T` | Text note tool |
| `E` | Eraser tool |
| `Space` (hold) | Pan around zoomed page |
| `←` / `→` | Previous / Next page (single-page mode) |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / Redo on current page |

## Build

```bash
npm run typecheck
npm run build
```
