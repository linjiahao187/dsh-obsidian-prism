// SPDX-License-Identifier: GPL-3.0-only
import { randomUUID } from 'node:crypto';
import { mkdir, open, readdir, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';

const MiB = 1024 * 1024;
const headerBytes = 1024;
const libraryLimit = 24;
const itemPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const fileTypes = new Set([
  'image/avif', 'image/gif', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm',
]);
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

class WallpaperError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(value, status = 200) {
  return Response.json(value, { status, headers });
}

function fileLimit(type) {
  return (type.startsWith('video/') ? 60 : 20) * MiB;
}

function mediaName(encoded) {
  try {
    const name = decodeURIComponent(encoded ?? '').split(/[\\/]/).pop();
    return Array.from(name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, '').trim())
      .slice(0, 140).join('') || 'Wallpaper';
  } catch {
    return 'Wallpaper';
  }
}

function mediaMatches(type, prefix) {
  const ascii = prefix.toString('latin1');
  switch (type) {
    case 'image/avif': return ascii.slice(4, 8) === 'ftyp' && /avif|avis/.test(ascii.slice(8));
    case 'image/gif': return /^GIF8[79]a/.test(ascii);
    case 'image/jpeg': return prefix.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case 'image/png': return prefix.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case 'image/webp': return ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP';
    case 'video/mp4': return ascii.slice(4, 8) === 'ftyp' && !/avif|avis|heic|heix|mif1/.test(ascii.slice(8));
    case 'video/webm': return prefix.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) && ascii.includes('webm');
    default: return false;
  }
}

function mediaRange(header, size) {
  if (header === null) return { start: 0, end: size - 1, partial: false };
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (![start, end, ...match.slice(1).filter(Boolean).map(Number)].every(Number.isSafeInteger)
      || start < 0 || start > end || start >= size) return;
  return { start, end, partial: true };
}

async function writeBuffer(file, buffer, position) {
  for (let offset = 0; offset < buffer.length;) {
    const { bytesWritten } = await file.write(buffer, offset, buffer.length - offset, position + offset);
    if (!bytesWritten) throw new Error('Wallpaper write stalled');
    offset += bytesWritten;
  }
}

export function createWallpaperStore(directory) {
  const legacy = join(directory, 'wallpaper');
  const library = join(directory, 'wallpapers');
  let generation = 0;
  let pending = Promise.resolve();

  function commit(action) {
    const operation = pending.then(action);
    pending = operation.catch(() => {});
    return operation;
  }

  function itemFrom(request) {
    const item = new URL(request.url).searchParams.get('item') || '';
    if (item && !itemPattern.test(item)) throw new WallpaperError(400, 'Invalid wallpaper identifier.');
    return item;
  }

  function locationFor(item) {
    return item ? join(library, item) : legacy;
  }

  async function libraryItems() {
    const entries = await readdir(library, { withFileTypes: true }).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return [];
    });
    return entries.filter(entry => entry.isFile() && itemPattern.test(entry.name)).map(entry => entry.name);
  }

  async function readWallpaper(item = '') {
    let file;
    try {
      file = await open(locationFor(item), 'r');
      const header = Buffer.alloc(headerBytes);
      await file.read(header, 0, header.length, 0);
      const info = JSON.parse(header.toString('utf8').split('\0', 1)[0]);
      const stat = await file.stat();
      if (!fileTypes.has(info.type) || typeof info.name !== 'string' || typeof info.version !== 'string'
          || !Number.isSafeInteger(info.size) || info.size < 1 || info.size > fileLimit(info.type)
          || headerBytes + info.size !== stat.size) throw new Error('Invalid wallpaper metadata');
      return { file, info: { exists: true, ...info, item, imported: stat.mtimeMs } };
    } catch (error) {
      await file?.close().catch(() => {});
      if (error.code === 'ENOENT') return;
      throw error;
    }
  }

  async function metadata(item) {
    const opened = await readWallpaper(item);
    await opened?.file.close();
    return opened?.info;
  }

  async function upload(request) {
    const type = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
    if (!fileTypes.has(type) || request.headers.has('content-encoding')) {
      throw new WallpaperError(415, 'Unsupported wallpaper media type.');
    }
    const limit = fileLimit(type);
    if (Number(request.headers.get('content-length')) > limit) {
      throw new WallpaperError(413, 'The wallpaper file is too large.');
    }
    if (!request.body) throw new WallpaperError(400, 'Select a nonempty media file.');
    const keep = new URL(request.url).searchParams.get('keep') === '1';
    const current = keep ? generation : ++generation;
    const version = randomUUID();
    const item = keep ? version : '';
    const temp = join(directory, `.upload-${version}`);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    if (keep) await mkdir(library, { recursive: true, mode: 0o700 });
    const output = await open(temp, 'wx', 0o600);
    try {
      const prefix = Buffer.alloc(80);
      let size = 0;
      for await (const chunk of request.body) {
        request.signal.throwIfAborted();
        const block = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
        if (size + block.length > limit) throw new WallpaperError(413, 'The wallpaper file is too large.');
        if (size < prefix.length) block.copy(prefix, size, 0, prefix.length - size);
        await writeBuffer(output, block, headerBytes + size);
        size += block.length;
      }
      if (!size) throw new WallpaperError(400, 'Select a nonempty media file.');
      if (!mediaMatches(type, prefix.subarray(0, size))) {
        throw new WallpaperError(415, 'The file contents do not match the selected media type.');
      }
      const info = { type, name: mediaName(request.headers.get('x-prism-wallpaper-name')), size, version };
      if (keep && request.headers.get('x-prism-wallpaper-source') === 'steam') info.source = 'steam';
      const header = Buffer.alloc(headerBytes);
      header.write(JSON.stringify(info), 'utf8');
      await writeBuffer(output, header, 0);
      await output.sync();
      await output.close();
      await commit(async () => {
        request.signal.throwIfAborted();
        if (!keep && current !== generation) throw new WallpaperError(409, 'A newer wallpaper change is in progress.');
        if (keep && (await libraryItems()).length >= libraryLimit) {
          throw new WallpaperError(409, 'Remove a local wallpaper before importing another.');
        }
        await rename(temp, locationFor(item));
      });
      return json({ exists: true, ...info, item });
    } finally {
      await output.close().catch(() => {});
      await unlink(temp).catch(() => {});
    }
  }

  async function download(request) {
    const opened = await readWallpaper(itemFrom(request));
    if (!opened) return json({ exists: false }, 404);
    const { file, info } = opened;
    const version = new URL(request.url).searchParams.get('v');
    const range = mediaRange(request.headers.get('range'), info.size);
    if ((version && version !== info.version) || !range) {
      await file.close();
      if (!range) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${info.size}` } });
      return json({ error: 'The wallpaper changed. Reload the wallpaper.' }, 409);
    }
    const { start, end, partial } = range;
    const responseHeaders = {
      ...headers,
      'Accept-Ranges': 'bytes',
      'Content-Type': info.type,
      'Content-Length': String(end - start + 1),
    };
    if (partial) responseHeaders['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
    const status = partial ? 206 : 200;
    if (request.method === 'HEAD') {
      await file.close();
      return new Response(null, { status, headers: responseHeaders });
    }
    const stream = file.createReadStream({ start: headerBytes + start, end: headerBytes + end, signal: request.signal });
    return new Response(Readable.toWeb(stream), { status, headers: responseHeaders });
  }

  function route(handler) {
    return async (request) => {
      try { return await handler(request); }
      catch (error) {
        if (error instanceof WallpaperError) return json({ error: error.message }, error.status);
        return json({ error: 'Could not access the profile wallpaper.' }, 500);
      }
    };
  }

  return {
    meta: route(async request => {
      if (new URL(request.url).searchParams.get('all') === '1') {
        const items = await Promise.allSettled(['', ...await libraryItems()].map(metadata));
        return json({ items: items.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
          .sort((first, second) => second.imported - first.imported) });
      }
      return json(await metadata(itemFrom(request)) ?? { exists: false });
    }),
    file: route(request => request.method === 'POST' ? upload(request) : download(request)),
    clear: route(async request => {
      const item = itemFrom(request);
      if (!item) ++generation;
      await commit(() => unlink(locationFor(item)).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      }));
      return json({ exists: false });
    }),
  };
}
