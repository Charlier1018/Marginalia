import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// A small, uncompressed ZIP, containing only the files needed to load the extension.
const root = new URL('../', import.meta.url);
const files = ['manifest.json', 'worker.js', 'extract.js', 'INSTALL.txt'];
const local = [];
const central = [];
let offset = 0;
for (const file of files) {
  const data = await readFile(new URL(`clip-extension/${file}`, root));
  const name = Buffer.from(`marginalia-clip/${file}`);
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  crc = (crc ^ 0xffffffff) >>> 0;
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0x800, 6);
  header.writeUInt16LE(33, 12); // 1980-01-01, reproducible package timestamp.
  header.writeUInt32LE(crc, 14);
  header.writeUInt32LE(data.length, 18);
  header.writeUInt32LE(data.length, 22);
  header.writeUInt16LE(name.length, 26);
  local.push(header, name, data);
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50);
  entry.writeUInt16LE(20, 4);
  entry.writeUInt16LE(20, 6);
  header.copy(entry, 8, 6, 28);
  entry.writeUInt32LE(offset, 42);
  central.push(entry, name);
  offset += header.length + name.length + data.length;
}
const directory = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(offset, 16);
const destination = new URL('public/downloads/marginalia-clip.zip', root);
await mkdir(new URL('public/downloads/', root), { recursive: true });
await writeFile(destination, Buffer.concat([...local, directory, end]));
console.log(`Extension package: ${fileURLToPath(destination)}`);
