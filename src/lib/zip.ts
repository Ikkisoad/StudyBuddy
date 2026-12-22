// Reads ZIP archives, which is what a CBZ is, with the browser's own decompression. Only the list
// of files is read at first, and each file when it is asked for.

export interface ZipEntry {
  path: string;
  read: () => Promise<Blob>;
}

const END_OF_LIST = 0x06054b50;
const LISTED_FILE = 0x02014b50;
const STORED_FILE = 0x04034b50;
const STORED = 0;
const DEFLATED = 8;

async function view(archive: Blob, begin: number, end: number): Promise<DataView> {
  return new DataView(await archive.slice(begin, end).arrayBuffer());
}

/** Names are UTF-8 in newer archives. Older Japanese ones use Shift JIS and don't say so. */
function decodeName(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('shift_jis').decode(bytes);
  }
}

async function readEntry(archive: Blob, at: number, packedSize: number, size: number, method: number): Promise<Blob> {
  const header = await view(archive, at, at + 30);
  if (header.byteLength < 30 || header.getUint32(0, true) !== STORED_FILE) throw new Error('A file in the archive is damaged.');
  const begin = at + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const packed = archive.slice(begin, begin + packedSize);
  if (method === STORED) {
    if (packed.size !== size) throw new Error('A file in the archive is cut short.');
    return packed;
  }

  // Stop as soon as a file grows past the size it is listed with.
  let written = 0;
  const limit = new TransformStream<Uint8Array, Uint8Array>({
    transform(part, controller) {
      written += part.byteLength;
      if (written > size) controller.error(new Error('A file in the archive is damaged.'));
      else controller.enqueue(part);
    },
  });
  const unpacked = await new Response(packed.stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(limit)).blob();
  if (unpacked.size !== size) throw new Error('A file in the archive is cut short.');
  return unpacked;
}

/** Lists the files in an archive. Throws a message for the user if it can't be used. */
export async function readZip(archive: Blob): Promise<ZipEntry[]> {
  const start = await view(archive, 0, 4);
  if (start.byteLength === 4 && start.getUint32(0) === 0x52617221) {
    throw new Error('is a RAR archive, not a ZIP. Save it again as a CBZ.');
  }

  // The list's address is at the very end, before a comment of up to 64 KB.
  const tailStart = Math.max(0, archive.size - 22 - 0xffff);
  const tail = await view(archive, tailStart, archive.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== END_OF_LIST) end -= 1;
  if (end < 0) throw new Error('is damaged or isn’t a CBZ.');
  const count = tail.getUint16(end + 10, true);
  const listSize = tail.getUint32(end + 12, true);
  const listStart = tail.getUint32(end + 16, true);
  if (count === 0xffff || listStart === 0xffffffff) throw new Error('is too large. Split it into volumes under 4 GB.');

  const list = await view(archive, listStart, listStart + listSize);
  const entries: ZipEntry[] = [];
  let locked = false;
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > list.byteLength || list.getUint32(at, true) !== LISTED_FILE) throw new Error('is damaged or isn’t a CBZ.');
    const flags = list.getUint16(at + 8, true);
    const method = list.getUint16(at + 10, true);
    const packedSize = list.getUint32(at + 20, true);
    const size = list.getUint32(at + 24, true);
    const nameLength = list.getUint16(at + 28, true);
    const fileStart = list.getUint32(at + 42, true);
    const nameEnd = Math.min(at + 46 + nameLength, list.byteLength);
    const path = decodeName(new Uint8Array(list.buffer, at + 46, nameEnd - at - 46)).replaceAll('\\', '/');
    at += 46 + nameLength + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
    if (path.endsWith('/')) continue;
    if (flags & 1) locked = true;
    entries.push({
      path,
      read: () => method === STORED || method === DEFLATED
        ? readEntry(archive, fileStart, packedSize, size, method)
        : Promise.reject(new Error('A file in the archive is packed in a way browsers can’t read.')),
    });
  }
  if (locked) throw new Error('is protected by a password. Save it again without one.');
  return entries;
}
