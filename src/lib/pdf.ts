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

async function loadPdf(data: ArrayBuffer): Promise<LoadedPdfHandle> {
  // Always clone the buffer because PDF.js transfers ownership to the worker thread
  const copy = data.slice(0);
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    useSystemFonts: true,
    cMapUrl: resolveAssetUrl('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: resolveAssetUrl('standard_fonts'),
    wasmUrl: resolveAssetUrl('wasm'),
    iccUrl: resolveAssetUrl('iccs'),
    useWasm: true,
    stopAtErrors: false,
  });
  const doc = await loadingTask.promise;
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

export async function loadPdfDocument(data: ArrayBuffer): Promise<ReadingDocument> {
  return toReadingDocument(await loadPdf(data));
}

export async function extractPdfImportInfo(file: File) {
  const data = await file.arrayBuffer();
  const handle = await loadPdf(data);
  const { doc } = handle;
  try {
    const pageCount = doc.numPages;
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
      data,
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
