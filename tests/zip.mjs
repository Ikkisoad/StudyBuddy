// Makes ZIP archives for the tests. `files` are [name or raw name bytes, content, options].
import { deflateRawSync } from 'node:zlib';

export function makeZip(files, comment = '') {
  const parts = [];
  const list = [];
  let at = 0;
  for (const [name, content, { deflate = false, flags = 0, method, size = content.length } = {}] of files) {
    const path = Buffer.from(name);
    const packed = deflate ? deflateRawSync(content) : Buffer.from(content);
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(flags, 2);
    fields.writeUInt16LE(method ?? (deflate ? 8 : 0), 4);
    fields.writeUInt32LE(packed.length, 14);
    fields.writeUInt32LE(size, 18);
    fields.writeUInt16LE(path.length, 22);
    const listed = Buffer.alloc(14);
    listed.writeUInt32LE(at, 10);
    list.push(Buffer.from('PK\x01\x02\x14\0'), fields, listed, path);
    parts.push(Buffer.from('PK\x03\x04'), fields, path, packed);
    at += 30 + path.length + packed.length;
  }
  const directory = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(at, 16);
  end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([...parts, directory, end, Buffer.from(comment)]);
}
