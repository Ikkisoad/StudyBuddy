import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { renderPageThumbnail, type ReadingDocument } from './readingDocument';
import { deriveProperTitle } from './titleUtils';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

interface LoadedPdfHandle {
  doc: PDFDocumentProxy;
  destroy: () => Promise<void>;
}

function resolveAssetUrl(subDir: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const normalizedSub = subDir.endsWith('/') ? subDir : `${subDir}/`;
  if (typeof window !== 'undefined') {
    return new URL(`${normalizedBase}${normalizedSub}`, window.location.href).href;
  }
  return `${normalizedBase}${normalizedSub}`;
}

/** Gives PDF.js only the parts of a file it asks for, so a big scan is never in memory whole. */
class BlobRange extends pdfjsLib.PDFDataRangeTransport {
  onReadError: (error: unknown) => void = () => {};

  constructor(private readonly blob: Blob) {
    super(blob.size, null);
  }

  requestDataRange(begin: number, end: number): void {
    this.blob.slice(begin, end).arrayBuffer().then(
      (part) => this.onDataRange(begin, new Uint8Array(part)),
      (error) => this.onReadError(error),
    );
  }
}

async function loadPdf(blob: Blob): Promise<LoadedPdfHandle> {
  const range = new BlobRange(blob);
  const loadingTask = pdfjsLib.getDocument({
    range,
    rangeChunkSize: 2 ** 18,
    disableAutoFetch: true,
    disableStream: true,
    useSystemFonts: true,
    cMapUrl: resolveAssetUrl('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: resolveAssetUrl('standard_fonts'),
    wasmUrl: resolveAssetUrl('wasm'),
    iccUrl: resolveAssetUrl('iccs'),
    useWasm: true,
    stopAtErrors: false,
  });
  // PDF.js would wait forever for a part that can't be read.
  const unreadable = new Promise<never>((_, reject) => {
    range.onReadError = (error) => {
      reject(error);
      void loadingTask.destroy();
    };
  });
  unreadable.catch((error) => console.error('Failed to read a part of the PDF', error));
  const doc = await Promise.race([loadingTask.promise, unreadable]);
  return {
    doc,
    destroy: async () => {
      try {
        await loadingTask.destroy();
      } catch {
        // ignore if already destroyed
      }
    },
  };
}

function toReadingDocument({ doc, destroy }: LoadedPdfHandle): ReadingDocument {
  return {
    numPages: doc.numPages,
    destroy,
    async getPage(pageNumber) {
      const page = await doc.getPage(pageNumber);
      const { width, height } = page.getViewport({ scale: 1 });
      return {
        width,
        height,
        render(canvas, scale) {
          return page.render({
            canvas,
            viewport: page.getViewport({ scale }),
            intent: 'display',
            background: '#ffffff',
          });
        },
        renderTextLayer(container, scale) {
          return renderTextLayerContent(page, page.getViewport({ scale }), container);
        },
      };
    },
  };
}

export async function loadPdfDocument(data: Blob): Promise<ReadingDocument> {
  return toReadingDocument(await loadPdf(data));
}

export async function extractPdfImportInfo(file: File) {
  const handle = await loadPdf(file);
  const { doc } = handle;
  try {
    const pageCount = doc.numPages;
    if (pageCount < 1) throw new Error(`"${file.name}" has no pages.`);
    let pdfInfoTitle: string | undefined;

    try {
      const metadata = await doc.getMetadata();
      const info = metadata?.info as Record<string, unknown> | undefined;
      if (info && typeof info.Title === 'string' && info.Title.trim().length > 0) {
        pdfInfoTitle = info.Title.trim();
      }
      // Also check XMP dc:title if info.Title is missing
      if (!pdfInfoTitle && metadata?.metadata) {
        const dcTitle = metadata.metadata.get('dc:title');
        if (typeof dcTitle === 'string' && dcTitle.trim().length > 0) {
          pdfInfoTitle = dcTitle.trim();
        }
      }
    } catch {
      // Metadata extraction is optional; fallback to filename
    }

    const title = deriveProperTitle(pdfInfoTitle, file.name);
    const thumbnailDataUrl = await renderPageThumbnail(toReadingDocument(handle), 1, 320);

    return {
      data: file,
      fileSize: file.size,
      pageCount,
      title,
      pdfInfoTitle,
      thumbnailDataUrl,
    };
  } finally {
    await handle.destroy();
  }
}

async function renderTextLayerContent(
  page: PDFPageProxy,
  viewport: pdfjsLib.PageViewport,
  container: HTMLElement
): Promise<void> {
  container.innerHTML = '';
  container.style.setProperty('--total-scale-factor', String(viewport.scale));
  try {
    const textContent = await page.getTextContent();
    const TextLayerCtor = (pdfjsLib as unknown as {
      TextLayer?: new (params: {
        textContentSource: unknown;
        container: HTMLElement;
        viewport: pdfjsLib.PageViewport;
      }) => { render: () => Promise<void> };
    }).TextLayer;

    if (TextLayerCtor) {
      const layer = new TextLayerCtor({
        textContentSource: textContent,
        container,
        viewport,
      });
      await layer.render();
    }
  } catch {
    // Text layer is a nice-to-have enhancement; ignore errors on scanned PDFs
  }
}
