import { renderPageThumbnail, type ReadingDocument } from './readingDocument';
import { cleanFileNameToTitle } from './titleUtils';

export interface ImageFile {
  file: File;
  path: string;
}

export interface ImagePage {
  image: Blob;
  width: number;
  height: number;
}

const pageOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Hidden files are left out: a Mac adds a "._" twin for each image it copies. */
export function isImagePageFile(path: string): boolean {
  return /\.(png|jpe?g)$/i.test(path) && !/(^|\/)(\.|__MACOSX\/)/.test(path);
}

async function readPngSize(file: File, path: string) {
  // Read the PNG signature and IHDR dimensions without decoding pixels.
  const header = new DataView(await file.slice(0, 24).arrayBuffer());
  if (header.byteLength < 24 || header.getUint32(0) !== 0x89504e47 ||
      header.getUint32(4) !== 0x0d0a1a0a || header.getUint32(8) !== 13 ||
      header.getUint32(12) !== 0x49484452 || !header.getUint32(16) || !header.getUint32(20)) {
    throw new Error(`"${path}" is not a valid PNG page.`);
  }
  return { width: header.getUint32(16), height: header.getUint32(20) };
}

async function readJpegSize(file: File, path: string) {
  const signature = new Uint8Array(await file.slice(0, 3).arrayBuffer());
  const error = new Error(`"${path}" is not a valid JPEG page.`);
  if (signature[0] !== 0xff || signature[1] !== 0xd8 || signature[2] !== 0xff) throw error;

  // Use the browser's intrinsic dimensions so EXIF-rotated pages have the right aspect ratio.
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(error);
      image.src = url;
    });
    return { width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function prepareImageFolder(files: ImageFile[], folderName: string) {
  const sorted = files.filter(({ path }) => isImagePageFile(path)).sort((a, b) =>
    pageOrder.compare(a.path, b.path) || a.path.localeCompare(b.path),
  );
  if (sorted.length === 0) throw new Error('The folder contains no PNG or JPEG pages.');

  const pages: ImagePage[] = [];
  const skipped: string[] = [];
  let thumbnailDataUrl: string | undefined;
  for (const { file, path } of sorted) {
    try {
      const size = /\.png$/i.test(path) ? await readPngSize(file, path) : await readJpegSize(file, path);
      const page = { image: file, ...size };
      // The first page that can be drawn is the cover.
      thumbnailDataUrl ??= await renderPageThumbnail(openImageDocument([page]), 1, 320);
      if (!thumbnailDataUrl) throw new Error(`"${path}" could not be drawn.`);
      pages.push(page);
    } catch (error) {
      console.warn('Skipped a page', error);
      skipped.push(path);
    }
  }
  if (pages.length === 0) throw new Error('None of the images in the folder could be read.');

  return {
    data: pages,
    skipped,
    title: cleanFileNameToTitle(folderName),
    pageCount: pages.length,
    fileSize: pages.reduce((total, { image }) => total + image.size, 0),
    thumbnailDataUrl,
  };
}

export function openImageDocument(pages: ImagePage[]): ReadingDocument {
  return {
    numPages: pages.length,
    pageAspects: pages.map(({ height, width }) => height / width),
    async getPage(pageNumber) {
      const { image, width, height } = pages[pageNumber - 1];
      return {
        width,
        height,
        render(canvas) {
          let cancelled = false;
          const promise = createImageBitmap(image, {
            resizeWidth: canvas.width,
            resizeHeight: canvas.height,
            resizeQuality: 'high',
          }).then((bitmap) => {
            try {
              if (cancelled) return;
              const ctx = canvas.getContext('2d');
              if (!ctx) throw new Error('Could not create a page canvas.');
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(bitmap, 0, 0);
            } finally {
              bitmap.close();
            }
          });
          return { promise, cancel: () => { cancelled = true; } };
        },
      };
    },
  };
}
