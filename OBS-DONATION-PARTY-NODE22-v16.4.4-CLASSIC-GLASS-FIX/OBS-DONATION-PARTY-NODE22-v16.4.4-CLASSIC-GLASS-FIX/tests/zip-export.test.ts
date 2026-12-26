import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import {
  assertCleanZipEntryPath,
  buildProjectZipBuffer,
  listProjectZipEntries,
  verifyCleanProjectZipBuffer,
} from '../server/zipExport.ts';

const tempDirs: string[] = [];
after(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function makeProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'obs-party-zip-test-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'server'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), '{}');
  fs.writeFileSync(path.join(dir, 'server', 'app.ts'), 'export {};');
  fs.writeFileSync(path.join(dir, 'data', 'private.db'), 'private');
  fs.writeFileSync(path.join(dir, 'uploads', 'private.png'), 'private');
  fs.writeFileSync(path.join(dir, '.env'), 'SECRET=never-export');
  fs.writeFileSync(path.join(dir, 'server', 'private.key'), 'private');
  return dir;
}

test('source ZIP excludes databases, uploads, environment files, and keys', () => {
  const dir = makeProject();
  const expected = ['package.json', 'server/app.ts'];
  assert.deepEqual(listProjectZipEntries(dir), expected);
  assert.deepEqual(verifyCleanProjectZipBuffer(buildProjectZipBuffer(dir)), expected);
});

test('ZIP path validator rejects traversal and absolute paths', () => {
  for (const unsafe of ['../outside.txt', 'server/../../outside.txt', '/etc/passwd', 'C:\\Windows\\win.ini', '..\\outside.txt']) {
    assert.throws(() => assertCleanZipEntryPath(unsafe), /unsafe archive path/);
  }
});

test('ZIP path validator rejects sensitive runtime files', () => {
  for (const unsafe of ['data/obs.db', 'uploads/avatar.png', '.env', 'server/.local-master.key']) {
    assert.throws(() => assertCleanZipEntryPath(unsafe), /forbidden/);
  }
});
