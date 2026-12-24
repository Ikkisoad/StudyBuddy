# Credits

What StudyBuddy uses that isn't its own code, and under which licence.

## Art

| What | Where | From |
|---|---|---|
| Geovanna | `art/geovanna/` (originals), `src/assets/geovanna/` (smaller WebP copies the app shows) | StudyBuddy's owner's own character. The sprites were made with GPT. |
| App icons | `public/icons/` | Made by `art/icon/make-icons.mjs`: the library's 学 mark, drawn with a serif font of the PC it ran on. |

## Files from PDF.js

They ship with `pdfjs-dist` and are copied into `public/`, with their licence files next to them.

| What | Where | Licence |
|---|---|---|
| Adobe character maps, for Japanese PDFs | `public/cmaps/` | BSD 3-Clause, Adobe Systems |
| Foxit standard fonts | `public/standard_fonts/Foxit*` | BSD 3-Clause, PDFium Authors |
| Liberation Sans | `public/standard_fonts/Liberation*` | GNU GPL 2 with Red Hat's font exceptions |
| CMYK colour profile | `public/iccs/` | CC0 1.0 |
| JBIG2 decoder | `public/wasm/jbig2*` | PDFium's BSD 3-Clause and Apache 2.0; Mozilla's build Apache 2.0 |
| OpenJPEG decoder | `public/wasm/openjpeg*` | BSD 2-Clause |
| qcms colour management | `public/wasm/qcms*` | MIT |
| QuickJS | `public/wasm/quickjs*` | MIT |

## Fonts

Inter, Noto Sans JP and Noto Serif JP, loaded from Google Fonts. SIL Open Font License 1.1.

## Packages

| Package | Licence |
|---|---|
| React and React DOM | MIT |
| PDF.js (`pdfjs-dist`) | Apache 2.0 |
| Lucide icons (`lucide-react`) | ISC |
| Vite and its React plugin | MIT |
| Tailwind CSS and its Vite plugin | MIT |
| TypeScript | Apache 2.0 |

## Services

Dictionary results come from [Renshuu](https://www.renshuu.org), with your own API key.

Translation on your computer is done by the browser itself (its Translator API), with language packs
the browser downloads. The **Open in Google Translate** link opens
[Google Translate](https://translate.google.com) with your text; StudyBuddy uses no Google API or key.
