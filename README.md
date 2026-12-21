# StudyBuddy

A local-first web app for studying Japanese through PDFs. Read textbooks and worksheets, write or highlight directly over pages, pick up exactly where you left off, and organize your library with clean, editable titles.

## Features

- **PDF Library with Proper Titles** — Automatically extracts the PDF's embedded title (with smart filename cleanup as fallback), displays cover thumbnails, reading progress bars, annotation/bookmark counts, search, filters, sorting, and grid/list views.
- **Editable Titles** — Rename any PDF inline directly on its library card (double-click or click the pencil icon) or inside the reader toolbar.
- **Automatic Last-Page Tracking** — Remembers the exact page where you stopped for each PDF (in both single-page and continuous scroll modes) and resumes straight there when reopened.
- **Write & Scribble Over PDFs** — Smooth pressure-sensitive **Pen**, translucent multiply **Highlighter**, draggable **Text Notes** (with full Japanese IME support), and a drag **Eraser**, plus per-page Undo/Redo and an ink visibility toggle for self-testing.
- **Answer Sheets** — Open **Answers** in the reader to use the same annotation tools on a blank sheet for the current PDF page. Answers save automatically and are included in study backups.
- **Text Copying & Study Aids** — Switch to **Read / Copy** (`V`) to select and copy Japanese text, bookmark tricky pages, jump via thumbnail/marks sidebar, and export annotated pages as PNG.
- **Private Local Storage + Backup** — PDFs, page progress, titles, bookmarks, and annotations are stored locally in your browser via IndexedDB (works offline). Export/restore study records and annotations as JSON anytime.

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
