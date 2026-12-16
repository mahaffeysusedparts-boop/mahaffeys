import { open, type FileHandle } from "node:fs/promises";
import { crc32 } from "node:zlib";

/**
 * Stored (uncompressed) zip writer and reader.
 * Each piece is written and can be dropped before the next one starts, so a
 * backup never has to become one JavaScript string.
 */

export interface ZipEntryRef {
  name: string;
  dataOffset: number;
  size: number;
  crc: number;
}

interface StoredEntry {
  name: string;
  crc: number;
  size: number;
  offset: number;
}

export async function createZipStore(path: string) {
  const file = await open(path, "w");
  let position = 0;
  const entries: StoredEntry[] = [];

  const write = async (chunk: Buffer) => {
    await file.write(chunk, 0, chunk.length, position);
    position += chunk.length;
  };

  return {
    async add(name: string, data: Buffer) {
      const crc = crc32(data) >>> 0;
      const nameBuf = Buffer.from(name);
      const header = Buffer.alloc(30);
      header.writeUInt32LE(0x04034b50, 0);
      header.writeUInt16LE(20, 4);
      header.writeUInt16LE(0, 8);
      header.writeUInt32LE(crc, 14);
      header.writeUInt32LE(data.length, 18);
      header.writeUInt32LE(data.length, 22);
      header.writeUInt16LE(nameBuf.length, 26);
      const offset = position;
      await write(header);
      await write(nameBuf);
      await write(data);
      entries.push({ name, crc, size: data.length, offset });
    },
    async discard() {
      await file.close();
    },
    async finish(comment: string) {
      const centralStart = position;
      for (const entry of entries) {
        const nameBuf = Buffer.from(entry.name);
        const header = Buffer.alloc(46);
        header.writeUInt32LE(0x02014b50, 0);
        header.writeUInt16LE(20, 4);
        header.writeUInt16LE(20, 6);
        header.writeUInt32LE(entry.crc, 16);
        header.writeUInt32LE(entry.size, 20);
        header.writeUInt32LE(entry.size, 24);
        header.writeUInt16LE(nameBuf.length, 28);
        header.writeUInt32LE(entry.offset, 42);
        await write(header);
        await write(nameBuf);
      }
      const commentBuf = Buffer.from(comment);
      if (commentBuf.length > 65535) throw new Error("Backup note is too long");
      const end = Buffer.alloc(22);
      end.writeUInt32LE(0x06054b50, 0);
      end.writeUInt16LE(entries.length, 8);
      end.writeUInt16LE(entries.length, 10);
      end.writeUInt32LE(position - centralStart, 12);
      end.writeUInt32LE(centralStart, 16);
      end.writeUInt16LE(commentBuf.length, 20);
      await write(end);
      await write(commentBuf);
      await file.close();
    },
  };
}

async function readAt(file: FileHandle, position: number, length: number) {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await file.read(buffer, 0, length, position);
  if (bytesRead !== length) throw new Error("Backup zip ended early");
  return buffer;
}

export async function readZipComment(path: string): Promise<string> {
  const file = await open(path, "r");
  try {
    const size = (await file.stat()).size;
    const tailLen = Math.min(size, 65557);
    const tail = await readAt(file, size - tailLen, tailLen);
    for (let index = tailLen - 22; index >= 0; index -= 1) {
      if (tail.readUInt32LE(index) !== 0x06054b50) continue;
      const commentLen = tail.readUInt16LE(index + 20);
      return tail.subarray(index + 22, index + 22 + commentLen).toString("utf8");
    }
    return "";
  } finally {
    await file.close();
  }
}

export async function indexZip(path: string): Promise<ZipEntryRef[]> {
  const file = await open(path, "r");
  try {
    const entries: ZipEntryRef[] = [];
    let position = 0;
    const size = (await file.stat()).size;
    while (position + 4 <= size) {
      const signature = (await readAt(file, position, 4)).readUInt32LE(0);
      if (signature === 0x02014b50 || signature === 0x06054b50) break;
      if (signature !== 0x04034b50) throw new Error("Backup zip is damaged");
      const header = await readAt(file, position, 30);
      if (header.readUInt16LE(8) !== 0) throw new Error("Backup zip uses unsupported compression");
      const crc = header.readUInt32LE(14);
      const stored = header.readUInt32LE(18);
      const nameLen = header.readUInt16LE(26);
      const extraLen = header.readUInt16LE(28);
      const name = (await readAt(file, position + 30, nameLen)).toString("utf8");
      const dataOffset = position + 30 + nameLen + extraLen;
      entries.push({ name, dataOffset, size: stored, crc });
      position = dataOffset + stored;
    }
    return entries;
  } finally {
    await file.close();
  }
}

export async function readZipEntry(path: string, entry: ZipEntryRef): Promise<Buffer> {
  const file = await open(path, "r");
  try {
    const data = await readAt(file, entry.dataOffset, entry.size);
    if ((crc32(data) >>> 0) !== entry.crc) throw new Error(`Backup piece ${entry.name} failed its check`);
    return data;
  } finally {
    await file.close();
  }
}
