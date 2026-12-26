import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
  'data',
  'uploads',
  '.git',
  '.vite',
  '.aistudio',
  'tmp',
  'temp',
]);

const ALLOWED_ROOT_FILES = new Set([
  '.env.example',
  '.gitignore',
  'README.md',
  'index.html',
  'metadata.json',
  'package.json',
  'package-lock.json',
  'server.ts',
  'start.bat',
  'stop.bat',
  'tsconfig.json',
  'vite.config.ts',
]);

const ALLOWED_SOURCE_TOP_DIRS = new Set(['server', 'src', 'tests']);

function isSensitiveOrRuntimeFile(fileName: string, relPath: string): boolean {
  const lower = fileName.toLowerCase();
  const relLower = relPath.toLowerCase();

  if (relLower === 'data' || relLower.startsWith('data/') || relLower.includes('/data/')) {
    return true;
  }
  if (relLower.includes('uploads/')) {
    return true;
  }
  if ((lower === '.env' || lower.startsWith('.env.')) && lower !== '.env.example') {
    return true;
  }
  if (
    lower === '.local-master.key' ||
    lower === 'server.pid' ||
    lower === 'walkthrough.md' ||
    lower === 'bun.lock' ||
    lower === 'bun.lockb'
  ) {
    return true;
  }
  if (
    /\.(db|db-shm|db-wal|sqlite|sqlite3|sqlite-shm|sqlite-wal|key|pem|pid|log|zip)$/i.test(lower)
  ) {
    return true;
  }
  return false;
}

function collectProjectFiles(
  rootDir: string,
  currentDir = rootDir,
): Array<{ relPath: string; absPath: string }> {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const results: Array<{ relPath: string; absPath: string }> = [];

  for (const entry of entries) {
    const absPath = path.join(currentDir, entry.name);
    const relPath = path.relative(rootDir, absPath).replace(/\\/g, '/');
    const topSegment = relPath.split('/')[0] || '';

    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      if (currentDir === rootDir && !ALLOWED_SOURCE_TOP_DIRS.has(entry.name)) continue;
      results.push(...collectProjectFiles(rootDir, absPath));
    } else if (entry.isFile()) {
      if (isSensitiveOrRuntimeFile(entry.name, relPath)) continue;
      if (currentDir === rootDir) {
        if (!ALLOWED_ROOT_FILES.has(entry.name)) continue;
      } else if (!ALLOWED_SOURCE_TOP_DIRS.has(topSegment)) {
        continue;
      }
      results.push({ relPath, absPath });
    }
  }
  return results;
}

export function listProjectZipEntries(rootDir = process.cwd()): string[] {
  return collectProjectFiles(rootDir)
    .map((f) => f.relPath)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * Parses the Central Directory of a ZIP buffer and returns every filename stored inside it.
 */
export function inspectZipBufferEntries(zipBuffer: Buffer): string[] {
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP buffer: missing End of Central Directory');
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const centralOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const entries: string[] = [];
  let cursor = centralOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > zipBuffer.length || zipBuffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('Invalid ZIP buffer: corrupt Central Directory entry');
    }
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const fileName = zipBuffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    entries.push(fileName);
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

export function assertCleanZipEntryPath(entryPath: string): void {
  const slashPath = entryPath.replace(/\\/g, '/');
  const segments = slashPath.split('/');
  if (
    !slashPath ||
    slashPath.includes('\0') ||
    slashPath.startsWith('/') ||
    /^[a-zA-Z]:/.test(slashPath) ||
    segments.some((segment) => segment === '..' || segment === '.' || segment === '')
  ) {
    throw new Error(`Rejected ZIP export: unsafe archive path "${entryPath}"`);
  }
  const normalized = slashPath;
  const lower = normalized.toLowerCase();
  const baseName = path.posix.basename(lower);

  if (
    lower === 'data' ||
    lower.startsWith('data/') ||
    lower.includes('/data/') ||
    lower.startsWith('uploads/') ||
    lower.includes('/uploads/')
  ) {
    throw new Error(`Rejected ZIP export: forbidden runtime path "${entryPath}"`);
  }
  if (
    lower.includes('.db') ||
    lower.includes('.db-wal') ||
    lower.includes('.db-shm') ||
    lower.includes('.sqlite')
  ) {
    throw new Error(`Rejected ZIP export: forbidden database file "${entryPath}"`);
  }
  if ((baseName === '.env' || baseName.startsWith('.env.')) && baseName !== '.env.example') {
    throw new Error(`Rejected ZIP export: forbidden environment file "${entryPath}"`);
  }
  if (
    baseName === '.local-master.key' ||
    baseName === 'server.pid' ||
    /\.(key|pem|pid|log|zip)$/i.test(baseName) ||
    lower.includes('oauth_credentials')
  ) {
    throw new Error(`Rejected ZIP export: forbidden credential or runtime artifact "${entryPath}"`);
  }
}

export function verifyCleanProjectZipBuffer(zipBuffer: Buffer): string[] {
  const entries = inspectZipBufferEntries(zipBuffer);
  if (entries.length === 0) {
    throw new Error('Rejected ZIP export: archive is empty');
  }
  for (const entryPath of entries) {
    assertCleanZipEntryPath(entryPath);
  }
  return entries;
}

/**
 * Creates a clean, Windows-compatible source-only ZIP buffer excluding all data/, DB, key, upload, and .env files.
 * Inspects the actual resulting ZIP buffer before returning it.
 */
export function buildProjectZipBuffer(rootDir = process.cwd()): Buffer {
  const files = collectProjectFiles(rootDir).sort((a, b) => a.relPath.localeCompare(b.relPath));
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    if (isSensitiveOrRuntimeFile(path.basename(file.relPath), file.relPath)) {
      throw new Error(`Refusing to include sensitive or runtime file in ZIP: ${file.relPath}`);
    }
    assertCleanZipEntryPath(file.relPath);
    const raw = fs.readFileSync(file.absPath);
    const compressed = zlib.deflateRawSync(raw, { level: 6 });
    const nameBuf = Buffer.from(file.relPath, 'utf8');
    const crc = crc32(raw);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // Deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  const zipBuffer = Buffer.concat([...localParts, centralDirBuf, eocd]);
  verifyCleanProjectZipBuffer(zipBuffer);
  return zipBuffer;
}
