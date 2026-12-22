import { isImagePageFile, type ImageFile } from './imageDocument';

export type DocumentImport =
  | { type: 'pdf'; name: string; file: File }
  | { type: 'images'; name: string; getFiles: () => ImageFile[] | Promise<ImageFile[]> };

export function pdfImports(files: Iterable<File>): DocumentImport[] {
  return Array.from(files)
    .filter((file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name))
    .map((file) => ({ type: 'pdf', name: file.name, file }));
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
      file,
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
        files.push({ file, path });
      }
    }
  }
}

export function droppedImports(transfer: DataTransfer): DocumentImport[] {
  const folders = Array.from(transfer.items)
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemDirectoryEntry => entry?.isDirectory === true);

  return [
    ...pdfImports(transfer.files),
    ...folders.map((folder): DocumentImport => ({
      type: 'images',
      name: folder.name,
      getFiles: () => readFolder(folder),
    })),
  ];
}
