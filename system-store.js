/* Obsidian Prism adaptation for DSH. SPDX-License-Identifier: GPL-3.0-only */
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, stat, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const snapshotId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const limit = 128 * 1024;
const object = input => input && typeof input === 'object' && !Array.isArray(input);

export function createSystemStore(home, configPath) {
  const folder = join(home, 'snapshots');
  async function read(id) {
    if (typeof id !== 'string' || !snapshotId.test(id)) return Promise.resolve(null);
    try {
      const snapshot = JSON.parse(await readFile(join(folder, id + '.json'), 'utf8'));
      return snapshot?.id === id && typeof snapshot.createdAt === 'string' && object(snapshot.settings) ? snapshot : null;
    } catch { return null; }
  }
  async function list() {
    const files = await readdir(folder).catch(() => []);
    const entries = await Promise.all(files.filter(name => name.endsWith('.json')).map(name => read(name.slice(0, -5))));
    return entries.filter(object).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async function receipt() {
    const snapshots = await list();
    const size = await stat(configPath).then(value => value.size, () => 0);
    return { ok: true, settingsBytes: size, snapshotCount: snapshots.length, hostRss: process.memoryUsage().rss };
  }
  let writing = Promise.resolve();
  async function action(request) {
    if (request.method === 'GET') return Response.json(await receipt());
    const text = await request.text();
    if (Buffer.byteLength(text) > limit) return Response.json({ ok: false }, { status: 413 });
    let input;
    try { input = JSON.parse(text); } catch { return Response.json({ ok: false }, { status: 400 }); }
    if (input?.action === 'list') {
      const snapshots = await list();
      return Response.json({ ok: true, snapshots: snapshots.map(({ id, createdAt, reason }) => ({ id, createdAt, reason })) });
    }
    if (input?.action === 'read') {
      const snapshot = await read(input.id);
      return Response.json(snapshot ? { ok: true, snapshot } : { ok: false, code: 'snapshot_missing' });
    }
    if (input?.action === 'create' && object(input.settings)) {
      const run = writing.then(async () => {
        const id = randomUUID();
        const item = { id, createdAt: new Date().toISOString(), reason: input.reason === 'before-reset' ? 'before-reset' : 'manual',
          settings: input.settings };
        await mkdir(folder, { recursive: true, mode: 0o700 });
        await writeFile(join(folder, id + '.json'), JSON.stringify(item), { flag: 'wx', mode: 0o600 });
        const entries = await list();
        await Promise.all(entries.slice(12).map(old => unlink(join(folder, old.id + '.json')).catch(() => {})));
        return Response.json({ ok: true, id });
      });
      writing = run.catch(() => {});
      return run;
    }
    return Response.json({ ok: false }, { status: 400 });
  }
  return { action };
}
