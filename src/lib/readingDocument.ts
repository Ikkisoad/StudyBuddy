export interface ReadingPage {
  width: number;
  height: number;
  render: (canvas: HTMLCanvasElement, scale: number) => {
    promise: Promise<void>;
    cancel: () => void;
  };
  renderTextLayer?: (container: HTMLElement, scale: number) => Promise<void>;
}

export interface ReadingDocument {
  numPages: number;
  pageAspects?: number[];
  getPage: (pageNumber: number) => Promise<ReadingPage>;
  /**
   * Puts a page's own text into an element with the class "text-page". Only a text file has it: its
   * pages are shown as text, which browser extensions can read and change, and not as a picture.
   */
  placeText?: (pageNumber: number, container: HTMLElement) => void;
  destroy?: () => Promise<void>;
}

/** Keep canvas allocations bounded for large scans and high zoom levels. */
export function clampViewportScale(width: number, height: number, desiredScale: number): number {
  const maxPixels = 12_000_000;
  const maxSide = 16_384;
  return Math.min(desiredScale, Math.sqrt(maxPixels / (width * height)), maxSide / Math.max(width, height));
}

const MAX_CONCURRENT_THUMBNAILS = 2;
let activeThumbnailJobs = 0;
const thumbnailQueue: Array<() => void> = [];

export function renderPageThumbnail(
  doc: ReadingDocument,
  pageNumber: number,
  targetWidth = 240,
): Promise<string | undefined> {
  return new Promise((resolve) => {
    const render = async () => {
      activeThumbnailJobs += 1;
      try {
        const page = await doc.getPage(pageNumber);
        const scale = clampViewportScale(page.width, page.height, Math.min(targetWidth / page.width, targetWidth * 2 / page.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(page.width * scale));
        canvas.height = Math.max(1, Math.floor(page.height * scale));
        await page.render(canvas, scale).promise;
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      } catch (error) {
        console.warn(`Thumbnail render failed for page ${pageNumber}`, error);
        resolve(undefined);
      } finally {
        activeThumbnailJobs -= 1;
        thumbnailQueue.shift()?.();
      }
    };

    if (activeThumbnailJobs < MAX_CONCURRENT_THUMBNAILS) {
      void render();
    } else {
      thumbnailQueue.push(() => void render());
    }
  });
}
