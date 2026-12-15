/* Obsidian Prism adaptation for DSH. SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-12-15: add in-plugin GitHub release update check & one-click update for linjiahao187/dsh-obsidian-prism.
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, stat, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const snapshotId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const limit = 128 * 1024;
const object = input => input && typeof input === 'object' && !Array.isArray(input);

const UPDATE_REPO = 'linjiahao187/dsh-obsidian-prism';
const PACKAGE_NAME = 'dsh-obsidian-prism';
const GITHUB_HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'dsh-obsidian-prism-updater',
};

function normalizeVersion(raw) {
  return String(raw || '').trim().replace(/^v/i, '');
}

function parseVersion(raw) {
  const clean = normalizeVersion(raw);
  const dash = clean.indexOf('-');
  const core = (dash >= 0 ? clean.slice(0, dash) : clean).split('.').map(n => Number.parseInt(n, 10) || 0);
  const pre = dash >= 0 ? clean.slice(dash + 1).split('.').filter(Boolean) : [];
  return { core: [core[0] || 0, core[1] || 0, core[2] || 0], pre };
}

function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    if (pa.core[i] !== pb.core[i]) return pa.core[i] > pb.core[i] ? 1 : -1;
  }
  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1;
  if (pb.pre.length === 0) return -1;
  const len = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < len; i++) {
    if (i >= pa.pre.length) return -1;
    if (i >= pb.pre.length) return 1;
    const sa = pa.pre[i];
    const sb = pb.pre[i];
    const na = /^\d+$/.test(sa) ? Number(sa) : null;
    const nb = /^\d+$/.test(sb) ? Number(sb) : null;
    if (na !== null && nb !== null) {
      if (na !== nb) return na > nb ? 1 : -1;
    } else if (na !== null) {
      return -1;
    } else if (nb !== null) {
      return 1;
    } else if (sa !== sb) {
      return sa > sb ? 1 : -1;
    }
  }
  return 0;
}

async function readRunningVersion() {
  try {
    const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
    return normalizeVersion(pkg.version) || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

async function fetchJson(url, timeoutMs = 12000) {
  const res = await fetch(url, { headers: GITHUB_HEADERS, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`http_${res.status}`);
  return res.json();
}

function isBetaPrerelease(version) {
  return /-(?:alpha|beta|rc)(?:\.|$|\d)/i.test(String(version || ''));
}

async function listRemoteGitTags(timeoutMs = 10000) {
  const { stdout } = await execFileAsync(
    'git',
    ['-c', 'credential.helper=', 'ls-remote', '--tags', '--', `https://github.com/${UPDATE_REPO}.git`],
    { timeout: timeoutMs, maxBuffer: 1024 * 1024 },
  );
  const byTag = new Map();
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const match = /^([0-9a-f]{40})\trefs\/tags\/([^\s]+)$/i.exec(line.trim());
    if (!match) continue;
    const sha = match[1];
    const ref = match[2];
    if (ref.endsWith('^{}')) {
      const tagName = ref.slice(0, -3);
      byTag.set(tagName, { tag: tagName, commit: sha, peeled: true });
    } else if (!byTag.get(ref)?.peeled) {
      byTag.set(ref, { tag: ref, commit: sha, peeled: false });
    }
  }
  return [...byTag.values()]
    .map(entry => ({ ...entry, version: normalizeVersion(entry.tag) }))
    .filter(entry => /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(entry.version));
}

async function checkRemoteRelease(channel = 'stable') {
  const currentVersion = await readRunningVersion();
  let tag = '';
  let latestVersion = '';
  let commit = '';
  let publishedAt = '';

  // Primary: git ls-remote --tags (real-time, exact 40-char commit SHA, immune to GitHub API 403 rate limits)
  try {
    const tags = await listRemoteGitTags(10000);
    const pool = channel === 'beta'
      ? tags
      : (tags.filter(t => !isBetaPrerelease(t.version)).length ? tags.filter(t => !isBetaPrerelease(t.version)) : tags);
    pool.sort((a, b) => compareVersions(b.version, a.version));
    const best = pool[0];
    if (best) {
      tag = best.tag;
      latestVersion = best.version;
      commit = best.commit;
    }
  } catch {
    // Fallback to GitHub REST API / raw package.json when git is unavailable
  }

  if (!latestVersion) {
    try {
      const releases = await fetchJson(`https://api.github.com/repos/${UPDATE_REPO}/releases?per_page=10`);
      const valid = Array.isArray(releases) ? releases.filter(r => r && !r.draft && typeof r.tag_name === 'string') : [];
      const chosen = channel === 'beta'
        ? valid[0]
        : (valid.find(r => !r.prerelease) || valid[0]);
      if (chosen) {
        tag = chosen.tag_name;
        latestVersion = normalizeVersion(chosen.tag_name);
        publishedAt = typeof chosen.published_at === 'string' ? chosen.published_at : '';
        try {
          const commitInfo = await fetchJson(`https://api.github.com/repos/${UPDATE_REPO}/commits/${encodeURIComponent(tag)}`, 8000);
          if (typeof commitInfo?.sha === 'string' && /^[0-9a-f]{40}$/i.test(commitInfo.sha)) {
            commit = commitInfo.sha;
          }
        } catch {
          // Fallback: install by tag if commit lookup fails
        }
      }
    } catch {
      // Rate-limited or API unreachable: fall back to raw package.json on main
    }
  }

  if (!latestVersion) {
    const rawPkg = await fetchJson(`https://raw.githubusercontent.com/${UPDATE_REPO}/main/package.json`);
    latestVersion = normalizeVersion(rawPkg?.version);
    if (!latestVersion) throw new Error('remote_version_unavailable');
  }

  const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;
  return {
    ok: true,
    currentVersion,
    latestVersion,
    hasUpdate,
    tag,
    commit,
    publishedAt,
  };
}

function resolvePnpmInvocation() {
  const pnpmScript = process.argv.find(arg => typeof arg === 'string' && /(?:^|[\\/])pnpm\.(?:m?js|cjs)$/.test(arg) && existsSync(arg));
  if (pnpmScript) {
    const nodeExec = process.env.DSH_DESKTOP_NODE_EXECUTABLE || process.execPath;
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
    return { command: nodeExec, prefixArgs: [pnpmScript], env };
  }
  return { command: process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', prefixArgs: [], env: { ...process.env } };
}

export function createSystemStore(home, configPath, getPluginManager) {
  const folder = join(home, 'snapshots');
  const profileDir = dirname(configPath);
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
    const currentVersion = await readRunningVersion();
    return { ok: true, currentVersion, settingsBytes: size, snapshotCount: snapshots.length, hostRss: process.memoryUsage().rss };
  }

  let writing = Promise.resolve();
  let updating = null;

  async function runApplyUpdate(channel) {
    const info = await checkRemoteRelease(channel);
    if (!info.hasUpdate) {
      return {
        ok: true,
        alreadyUpToDate: true,
        currentVersion: info.currentVersion,
        latestVersion: info.latestVersion,
      };
    }

    const ref = /^[0-9a-f]{40}$/i.test(info.commit) ? info.commit : (info.tag || 'main');
    const gitSpec = `git+https://github.com/${UPDATE_REPO}.git#${ref}`;

    // 1. Prefer native DSH pluginManager.updateBundle when installed as a commit-pinned git bundle
    const pm = typeof getPluginManager === 'function' ? getPluginManager() : null;
    if (pm && typeof pm.updateBundle === 'function' && /^[0-9a-f]{40}$/i.test(info.commit)) {
      try {
        const res = await pm.updateBundle(PACKAGE_NAME, info.latestVersion, { spec: gitSpec });
        if (res?.result?.changed && res.result.application !== 'failed') {
          return {
            ok: true,
            updatedFrom: info.currentVersion,
            updatedTo: info.latestVersion,
            application: res.result.application,
            restartRequired: res.result.application !== 'applied',
          };
        }
      } catch {
        // Fall through to profile pnpm add when installed via branch git spec or local tarball
      }
    }

    // 2. Universal fallback: run profile pnpm add with the exact pinned GitHub spec
    const { command, prefixArgs, env } = resolvePnpmInvocation();
    await execFileAsync(command, [...prefixArgs, 'add', gitSpec, '--ignore-scripts'], {
      cwd: profileDir,
      env,
      timeout: 120000,
      maxBuffer: 4 * 1024 * 1024,
    });

    // Verify installed package version & ensure bundle remains listed in profile manifest
    const installedPkgPath = join(profileDir, 'node_modules', PACKAGE_NAME, 'package.json');
    const installedPkg = JSON.parse(await readFile(installedPkgPath, 'utf8'));
    const installedVersion = normalizeVersion(installedPkg?.version);
    if (!installedVersion) throw new Error('update_verify_failed');

    const profilePkgPath = join(profileDir, 'package.json');
    try {
      const profilePkg = JSON.parse(await readFile(profilePkgPath, 'utf8'));
      const bundles = profilePkg?.dsh?.profile?.bundles;
      if (Array.isArray(bundles) && !bundles.includes(PACKAGE_NAME)) {
        bundles.push(PACKAGE_NAME);
        await writeFile(profilePkgPath, JSON.stringify(profilePkg, null, 2) + '\n', 'utf8');
      }
    } catch {
      // Non-fatal if manifest already intact
    }

    return {
      ok: true,
      updatedFrom: info.currentVersion,
      updatedTo: installedVersion,
      restartRequired: true,
    };
  }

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
    if (input?.action === 'checkUpdate') {
      try {
        const channel = input.channel === 'beta' ? 'beta' : 'stable';
        return Response.json(await checkRemoteRelease(channel));
      } catch (err) {
        return Response.json({ ok: false, code: 'update_check_failed', message: String(err?.message || 'network_error').slice(0, 120) });
      }
    }
    if (input?.action === 'applyUpdate') {
      if (updating) return Response.json({ ok: false, code: 'update_in_progress' });
      const channel = input.channel === 'beta' ? 'beta' : 'stable';
      updating = runApplyUpdate(channel);
      try {
        const result = await updating;
        return Response.json(result);
      } catch (err) {
        return Response.json({ ok: false, code: 'update_apply_failed', message: String(err?.message || 'update_failed').slice(0, 160) });
      } finally {
        updating = null;
      }
    }
    return Response.json({ ok: false }, { status: 400 });
  }
  return { action };
}
