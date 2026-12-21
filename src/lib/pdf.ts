import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { deriveProperTitle } from './titleUtils';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

export type { PDFDocumentProxy, PDFPageProxy };

/** Safe upper bound for canvas pixel area to avoid silent blank canvases on huge scanned pages. */
export const MAX_CANVAS_PIXELS = 12_000_000;

export interface LoadedPdfHandle {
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

export async function loadPdfDocument(data: ArrayBuffer): Promise<LoadedPdfHandle> {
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

export async function extractPdfImportInfo(data: ArrayBuffer, fileName: string): Promise<{
  pageCount: number;
  title: string;
  pdfInfoTitle?: string;
  thumbnailDataUrl?: string;
}> {
  const handle = await loadPdfDocument(data);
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

    const title = deriveProperTitle(pdfInfoTitle, fileName);
    const thumbnailDataUrl = await renderPageThumbnail(doc, 1, 320);

    return {
      pageCount,
      title,
      pdfInfoTitle,
      thumbnailDataUrl,
    };
  } finally {
    await handle.destroy();
  }
}

/**
 * Clamp width/height proportionally so canvas pixel area stays below MAX_CANVAS_PIXELS.
 */
export function clampViewportScale(
  baseWidth: number,
  baseHeight: number,
  desiredScale: number
): number {
  const area = baseWidth * desiredScale * (baseHeight * desiredScale);
  if (area <= MAX_CANVAS_PIXELS || area <= 0) {
    return desiredScale;
  }
  return desiredScale * Math.sqrt(MAX_CANVAS_PIXELS / area);
}

// Lightweight concurrency queue so fast scrolling through a 250-page scanned PDF
// doesn't saturate the PDF worker or starve the main reading canvas.
const MAX_CONCURRENT_THUMBNAILS = 2;
let activeThumbnailJobs = 0;
const thumbnailQueue: Array<() => void> = [];

function runInThumbnailQueue<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const execute = () => {
      activeThumbnailJobs += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeThumbnailJobs -= 1;
          const next = thumbnailQueue.shift();
          if (next) next();
        });
    };

    if (activeThumbnailJobs < MAX_CONCURRENT_THUMBNAILS) {
      execute();
    } else {
      thumbnailQueue.push(execute);
    }
  });
}

export function renderPageThumbnail(
  doc: PDFDocumentProxy,
  pageNumber: number,
  targetWidth = 240
): Promise<string | undefined> {
  return runInThumbnailQueue(async () => {
    try {
      const page = await doc.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = clampViewportScale(
        baseViewport.width,
        baseViewport.height,
        targetWidth / Math.max(1, baseViewport.width)
      );
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      // Render using the recommended v6 `canvas` parameter (without conflicting canvasContext)
      await page.render({
        canvas,
        viewport,
        intent: 'display',
        background: '#ffffff',
      }).promise;

      // Do NOT call page.cleanup() here: the same PDFPageProxy may be actively rendering
      // in the main Reader surface and cleaning it up mid-flight causes blank pages.
      return canvas.toDataURL('image/jpeg', 0.8);
    } catch (err) {
      console.warn(`Thumbnail render failed for page ${pageNumber}`, err);
      return undefined;
    }
  });
}

export async function renderTextLayerContent(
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
