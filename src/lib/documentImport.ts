import { isImagePageFile, type ImageFile } from './imageDocument';
import { readZip } from './zip';

export type DocumentImport =
  | { type: 'pdf'; name: string; file: File }
  | { type: 'text'; name: string; file: File }
  | { type: 'images'; name: string; getFiles: () => ImageFile[] | Promise<ImageFile[]> };

async function readCbz(file: File): Promise<ImageFile[]> {
  try {
    return await readZip(file);
  } catch (error) {
    throw new Error(`“${file.name}” ${error instanceof Error && error.name === 'Error' ? error.message : 'could not be read.'}`);
  }
}

/** PDF, CBZ and text files. Others are left out. */
export function fileImports(files: Iterable<File>): DocumentImport[] {
  return Array.from(files).flatMap((file): DocumentImport[] => {
    if (/\.cbz$/i.test(file.name)) return [{ type: 'images', name: file.name, getFiles: () => readCbz(file) }];
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return [{ type: 'pdf', name: file.name, file }];
    if (/\.txt$/i.test(file.name)) return [{ type: 'text', name: file.name, file }];
    return [];
  });
}

export function folderImport(files: FileList): DocumentImport[] {
  const selected = Array.from(files);
  const name = selected[0]?.webkitRelativePath.split('/')[0];
  if (!name) return [];

  return [{
    type: 'images',
    name,
    getFiles: () => selected.map((file) => ({
      path: file.webkitRelativePath.slice(name.length + 1),
      read: async () => file,
    })),
  }];
}

async function readFolder(folder: FileSystemDirectoryEntry, prefix = ''): Promise<ImageFile[]> {
  const reader = folder.createReader();
  const files: ImageFile[] = [];
  while (true) {
    // Directory readers return batches, which can be capped at 100 entries.
    const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (entries.length === 0) return files;
    for (const entry of entries) {
      const path = prefix + entry.name;
      if (entry.isDirectory) {
        files.push(...await readFolder(entry as FileSystemDirectoryEntry, path + '/'));
      } else if (entry.isFile && isImagePageFile(entry.name)) {
        const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
        files.push({ path, read: async () => file });
      }
    }
  }
}

export function droppedImports(transfer: DataTransfer): DocumentImport[] {
  const folders = Array.from(transfer.items)
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemDirectoryEntry => entry?.isDirectory === true);

  return [
    ...fileImports(transfer.files),
    ...folders.map((folder): DocumentImport => ({
      type: 'images',
      name: folder.name,
      getFiles: () => readFolder(folder),
    })),
  ];
}
