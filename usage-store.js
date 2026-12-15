/*
 * Obsidian Prism — DeepSeek Harness Local Usage Store (Read-Only)
 * Aggregates local session_projcache metrics for the Home Studio Dashboard.
 * SPDX-License-Identifier: GPL-3.0-only
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const CACHE_TTL_MS = 10_000;
const MAX_SESSIONS_TO_SCAN = 400;

const num = value => (Number.isFinite(value) && value >= 0 ? value : 0);

function localDateKey(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildDailyWindow(days = 14) {
  const out = [];
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000);
    out.push({
      date: localDateKey(d.getTime()),
      sessions: 0,
      steps: 0,
      totalTokens: 0,
      billableTokens: 0,
    });
  }
  return out;
}

function formatModelLabel(model, effort) {
  const base = String(model || '').trim() || 'Unknown';
  const eff = String(effort || '').trim();
  if (!eff || eff === 'default' || eff === 'none' || eff === 'disabled') return base;
  return `${base} (${eff})`;
}

export function createUsageStore(configPath) {
  // configPath is <dshHome>/profiles/<profile>/cordis.patch.yml
  const dshHome = dirname(dirname(dirname(configPath)));
  const projCacheDir = join(dshHome, 'storages', 'session_projcache', 'sessions');

  let cached = null;
  let cachedAt = 0;

  async function scan() {
    const daily = buildDailyWindow(14);
    const dailyMap = new Map(daily.map(row => [row.date, row]));
    const modelMap = new Map();

    let files = [];
    try {
      const names = await readdir(projCacheDir);
      const jsonFiles = names.filter(name => name.endsWith('.json'));
      const stats = await Promise.all(
        jsonFiles.map(async name => {
          const full = join(projCacheDir, name);
          try {
            const st = await stat(full);
            return { full, mtimeMs: st.mtimeMs };
          } catch {
            return null;
          }
        }),
      );
      files = stats
        .filter(Boolean)
        .sort((a, b) => b.mtimeMs - a.mtimeMs)
        .slice(0, MAX_SESSIONS_TO_SCAN);
    } catch {
      // Directory missing on brand-new profile — return empty zeroed stats cleanly
      return {
        ok: true,
        updatedAt: Date.now(),
        sessions: 0,
        turns: 0,
        steps: 0,
        totalTokens: 0,
        billableTokens: 0,
        uncachedInputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 0,
        cacheHitRate: null,
        avgTps: null,
        avgTtftMs: null,
        models: [],
        daily,
      };
    }

    let sessions = 0;
    let turns = 0;
    let steps = 0;
    let uncachedInputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let outputTokens = 0;
    let decodeMsTotal = 0;
    let decodeTokensTotal = 0;
    let ttftMsTotal = 0;
    let ttftStepsTotal = 0;

    await Promise.all(files.map(async ({ full, mtimeMs }) => {
      let parsed;
      try {
        parsed = JSON.parse(await readFile(full, 'utf8'));
      } catch {
        return;
      }
      const record = parsed?.record;
      const rows = record?.rows;
      if (!rows || typeof rows !== 'object') return;

      const usageTotals = rows.tokenUsage?.val?.totals;
      const anchorUsage = rows.tokenMeasurement?.val?.anchor?.usage;
      const sStats = rows.sessionStats?.val;
      const sel = rows.modelSelection?.val?.lastUsed || rows.modelSelection?.val?.pending;

      const uIn = usageTotals ? num(usageTotals.uncachedInputTokens) : num(anchorUsage?.inputTokens);
      const uCacheRead = usageTotals ? num(usageTotals.cacheReadTokens) : num(anchorUsage?.cacheReadTokens);
      const uCacheWrite = usageTotals ? num(usageTotals.cacheWriteTokens) : num(anchorUsage?.cacheWriteTokens);
      const uOut = usageTotals ? num(usageTotals.outputTokens) : num(anchorUsage?.outputTokens);

      const sTotal = uIn + uCacheRead + uCacheWrite + uOut;
      const sBillable = uIn + uCacheWrite + uOut;
      const sTurns = num(sStats?.turns) || num(rows.turnBoundary?.val?.lastTurn);
      const sSteps = num(sStats?.steps);

      if (sTotal === 0 && sTurns === 0 && sSteps === 0) return;

      sessions += 1;
      turns += sTurns;
      steps += sSteps;
      uncachedInputTokens += uIn;
      cacheReadTokens += uCacheRead;
      cacheWriteTokens += uCacheWrite;
      outputTokens += uOut;

      decodeMsTotal += num(sStats?.decodeMs);
      decodeTokensTotal += num(sStats?.decodeTokens);
      ttftMsTotal += num(sStats?.ttftMs);
      ttftStepsTotal += num(sStats?.ttftSteps);

      const ts = Number.isFinite(mtimeMs) && mtimeMs > 0
        ? mtimeMs
        : (Number.isFinite(record?.identity?.createdAt) ? record.identity.createdAt : Date.now());
      const bucket = dailyMap.get(localDateKey(ts));
      if (bucket) {
        bucket.sessions += 1;
        bucket.steps += sSteps;
        bucket.totalTokens += sTotal;
        bucket.billableTokens += sBillable;
      }

      if (sel && typeof sel.model === 'string' && sel.model.trim()) {
        const model = sel.model.trim();
        const provider = typeof sel.provider === 'string' ? sel.provider.trim() : '';
        const effort = typeof sel.reasoningEffort === 'string' ? sel.reasoningEffort.trim() : '';
        const key = `${provider}|${model}|${effort}`;
        let entry = modelMap.get(key);
        if (!entry) {
          entry = {
            key,
            provider,
            model,
            effort,
            label: formatModelLabel(model, effort),
            sessions: 0,
            steps: 0,
            totalTokens: 0,
            billableTokens: 0,
          };
          modelMap.set(key, entry);
        }
        entry.sessions += 1;
        entry.steps += sSteps;
        entry.totalTokens += sTotal;
        entry.billableTokens += sBillable;
      }
    }));

    const totalTokens = uncachedInputTokens + cacheReadTokens + cacheWriteTokens + outputTokens;
    const billableTokens = uncachedInputTokens + cacheWriteTokens + outputTokens;
    const totalInput = uncachedInputTokens + cacheReadTokens + cacheWriteTokens;
    const cacheHitRate = totalInput > 0 ? cacheReadTokens / totalInput : null;
    const avgTps = decodeMsTotal > 0 && decodeTokensTotal > 0 ? (decodeTokensTotal * 1000) / decodeMsTotal : null;
    const avgTtftMs = ttftStepsTotal > 0 && ttftMsTotal > 0 ? ttftMsTotal / ttftStepsTotal : null;

    const models = [...modelMap.values()]
      .sort((a, b) => (b.totalTokens - a.totalTokens) || (b.steps - a.steps))
      .slice(0, 6);

    return {
      ok: true,
      updatedAt: Date.now(),
      sessions,
      turns,
      steps,
      totalTokens,
      billableTokens,
      uncachedInputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      outputTokens,
      cacheHitRate,
      avgTps,
      avgTtftMs,
      models,
      daily,
    };
  }

  async function action(request) {
    const url = new URL(request.url, 'http://localhost');
    const force = url.searchParams.get('refresh') === '1';
    if (!force && cached && Date.now() - cachedAt < CACHE_TTL_MS) {
      return Response.json(cached, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const data = await scan();
    cached = data;
    cachedAt = Date.now();
    return Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
  }

  return { action };
}
