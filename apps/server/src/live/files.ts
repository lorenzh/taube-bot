import type { AgentId } from '@taube-bot/shared/contracts';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  opendirSync,
  readSync,
} from 'node:fs';
import { join } from 'node:path';

const MAX_FILE = 8 * 1024 * 1024;
const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
// Linux O_PATH pins the inode without opening devices or FIFOs.
const pin = 0o10000000 | constants.O_NOFOLLOW;
const folder = flags | constants.O_DIRECTORY;
type RequestFile = { dataDir: string; id: AgentId; path: string; download: boolean };
const fdPath = (fd: number) => '/proc/self/fd/' + fd;
const safe = (name: string) =>
  name.length > 0 &&
  name !== '.' &&
  name !== '..' &&
  !name.includes('\\') &&
  Array.from(name).every((c) => c.charCodeAt(0) >= 32);

function listing(fd: number) {
  const directory = opendirSync(fdPath(fd));
  const entries = [];
  let count = 0;
  try {
    while (count < 500) {
      const entry = directory.readSync();
      if (!entry) break;
      count++;
      if (!safe(entry.name)) continue;
      const stat = lstatSync(join(fdPath(fd), entry.name), { throwIfNoEntry: false });
      if (!stat || !(stat.isDirectory() || (stat.isFile() && stat.nlink === 1))) continue;
      entries.push({
        name: entry.name,
        kind: stat.isDirectory() ? 'directory' : 'file',
        size: stat.size,
      });
    }
    entries.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
    return Response.json({ entries, truncated: directory.readSync() !== null });
  } finally {
    directory.closeSync();
  }
}
function download(fd: number, name: string) {
  const stat = fstatSync(fd);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_FILE) throw Error('Unavailable');
  const bytes = new Uint8Array(stat.size);
  let offset = 0;
  while (offset < bytes.length) {
    const n = readSync(fd, bytes, offset, bytes.length - offset, null);
    if (!n) throw Error('Changed during read');
    offset += n;
  }
  return new Response(bytes, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition':
        "attachment; filename*=UTF-8''" + encodeURIComponent(name).replaceAll("'", '%27'),
    },
  });
}
// Linux directory descriptors pin each ancestor while an agent may rename files.
function resolveFile(request: RequestFile, parts: string[]) {
  const fds: number[] = [];
  try {
    let fd = openSync(join(request.dataDir, 'workspaces'), folder);
    fds.push(fd);
    const name = request.download ? parts.pop() : undefined;
    for (const part of [request.id, ...parts]) {
      fd = openSync(join(fdPath(fd), part), folder);
      fds.push(fd);
    }
    if (!request.download) return listing(fd);
    if (!name) throw Error('Missing filename');
    const pinned = openSync(join(fdPath(fd), name), pin);
    fds.push(pinned);
    if (!fstatSync(pinned).isFile()) throw Error('Regular file required');
    const file = openSync(fdPath(pinned), constants.O_RDONLY | constants.O_NONBLOCK);
    fds.push(file);
    return download(file, name);
  } finally {
    for (const fd of fds) closeSync(fd);
  }
}
function resolveRequest(request: RequestFile) {
  const parts = request.path ? request.path.split('/') : [];
  try {
    if (parts.length > 32 || request.path.length > 2048 || !parts.every(safe))
      throw Error('Path rejected');
    return resolveFile(request, parts);
  } catch {
    return new Response(null, { status: 404 });
  }
}
export function workspaceFile(request: RequestFile) {
  const response = resolveRequest(request);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
