/*
 * Obsidian Prism — DeepSeek Harness Home Studio Local Usage Dashboard
 * Adapted from RMvdesi/obsidian-prism Ch12 (v1.1.0-beta.4 Total/Billable & Model Focus).
 * SPDX-License-Identifier: GPL-3.0-only
 */
(() => {
  'use strict';
  const KEY = Symbol.for('obsidian-prism-dsh.home-studio');
  if (window[KEY] || !document.body) return;

  const body = document.body;
  const STORAGE_COLLAPSE = 'dsh-prism:home-studio-collapsed';
  const STORAGE_BILLABLE = 'dsh-prism:home-studio-billable';
  const lifecycle = new AbortController();
  const { signal } = lifecycle;

  const isZh = () => String(
    document.documentElement.getAttribute('data-ag-cs-language') ||
    document.documentElement.lang ||
    navigator.language
  ).toLowerCase().startsWith('zh');
  const L = (zh, en) => (isZh() ? zh : en);

  const fmtCompact = n => {
    if (!Number.isFinite(n)) return '—';
    return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  };

  function funQuip(tokens, billable) {
    if (!tokens || tokens < 500) {
      return L('开始第一轮对话后，这里会实时汇总本机用量。', 'Start a conversation to populate local usage telemetry.');
    }
    const pages = Math.max(1, Math.round(tokens / 450));
    const books = (tokens / 180000).toFixed(1);
    if (tokens >= 180000) {
      return billable
        ? L(`计费字数约相当于精读了 ${books} 本长篇小说（已剔除缓存读取）`, `Billable volume ≈ ${books} full novels (cache reads excluded)`)
        : L(`累计吞吐约相当于翻阅了 ${books} 本长篇小说`, `Total throughput ≈ ${books} full novels`);
    }
    return billable
      ? L(`计费字数约相当于 ${pages} 页技术文档（已剔除缓存读取）`, `Billable volume ≈ ${pages} pages of technical docs (excl. cache)`)
      : L(`累计处理约相当于 ${pages} 页技术文档`, `Total throughput ≈ ${pages} pages of technical docs`);
  }

  let panel = null;
  let hostHome = null;
  let data = null;
  let loading = false;
  let lastFetchAt = 0;
  let focusedModelKey = '';
  let userCollapsed = (() => {
    try { return window.localStorage?.getItem(STORAGE_COLLAPSE) === '1'; } catch { return false; }
  })();
  let billableMode = (() => {
    try { return window.localStorage?.getItem(STORAGE_BILLABLE) === '1'; } catch { return false; }
  })();
  let syncFrame = 0;

  function shouldShowOn(homeEl) {
    if (!homeEl || !homeEl.isConnected) return false;
    if (body.dataset.prismLayout !== 'studio') return false;
    return homeEl.getAttribute('data-content-phase') === 'hero';
  }

  function hasTightSpace(homeEl) {
    const composer = homeEl?.querySelector('[data-composer-card]');
    if (!composer) return false;
    const hRect = homeEl.getBoundingClientRect();
    const cRect = composer.getBoundingClientRect();
    if (!hRect.height || !cRect.height) return false;
    return (hRect.bottom - cRect.bottom) < 200;
  }

  async function fetchUsage(force = false) {
    if (loading) return;
    if (!force && data && Date.now() - lastFetchAt < 12000) {
      render();
      return;
    }
    loading = true;
    try {
      const url = new URL(force ? 'api/obsidian-prism/usage?refresh=1' : 'api/obsidian-prism/usage', document.baseURI);
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json?.ok) {
          data = json;
          lastFetchAt = Date.now();
        }
      }
    } catch {
      // Keep previous cached data on transient failure
    } finally {
      loading = false;
      render();
    }
  }

  function el(tag, className = '', text = '') {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text) n.textContent = text;
    return n;
  }

  function render() {
    if (!panel || !panel.isConnected || !hostHome) return;
    const autoTight = hasTightSpace(hostHome);
    const collapsed = userCollapsed || autoTight;
    panel.classList.toggle('is-collapsed', collapsed);

    const focusedModel = focusedModelKey && data?.models?.find(m => m.key === focusedModelKey);
    const activeTokens = focusedModel
      ? (billableMode ? focusedModel.billableTokens : focusedModel.totalTokens)
      : (billableMode ? (data?.billableTokens ?? 0) : (data?.totalTokens ?? 0));
    const activeSteps = focusedModel ? focusedModel.steps : (data?.steps ?? 0);
    const activeSessions = focusedModel ? focusedModel.sessions : (data?.sessions ?? 0);

    const head = el('div', 'prism-hs-head');
    const titleWrap = el('div', 'prism-hs-title-wrap');
    titleWrap.append(
      el('span', 'prism-hs-dot'),
      el('span', 'prism-hs-title', L('Home Studio · 本机用量', 'Home Studio · Local Usage')),
    );
    if (collapsed && data) {
      titleWrap.append(el(
        'span',
        'prism-hs-mini-summary',
        `${fmtCompact(activeTokens)} tok · ${activeSessions} ${L('会话', 'sessions')}` +
          (data.cacheHitRate !== null ? ` · ${L('缓存', 'Cache')} ${(data.cacheHitRate * 100).toFixed(0)}%` : ''),
      ));
    }

    const actions = el('div', 'prism-hs-actions');
    const seg = el('div', 'prism-hs-seg');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', L('用量统计口径', 'Usage mode'));
    const mkSeg = (label, isBillable, tip) => {
      const b = el('button', 'prism-hs-seg-btn', label);
      b.type = 'button';
      b.title = tip;
      b.setAttribute('aria-pressed', String(billableMode === isBillable));
      b.addEventListener('click', () => {
        billableMode = isBillable;
        try { window.localStorage?.setItem(STORAGE_BILLABLE, isBillable ? '1' : '0'); } catch {}
        render();
      });
      return b;
    };
    seg.append(
      mkSeg(L('总计', 'Total'), false, L('包含缓存命中的全部输入与输出 Token', 'All input, cache-read, and output tokens')),
      mkSeg(L('计费', 'Billable'), true, L('排除缓存命中读取，仅统计实际计费 Token', 'Excludes cache-read tokens')),
    );

    const refreshBtn = el('button', 'prism-hs-icon-btn', loading ? '…' : '↻');
    refreshBtn.type = 'button';
    refreshBtn.title = L('刷新本机统计', 'Refresh local usage');
    refreshBtn.disabled = loading;
    refreshBtn.addEventListener('click', () => void fetchUsage(true));

    const toggleBtn = el('button', 'prism-hs-icon-btn', collapsed ? L('展开', 'Expand') : L('收起', 'Collapse'));
    toggleBtn.type = 'button';
    toggleBtn.addEventListener('click', () => {
      userCollapsed = !collapsed;
      try { window.localStorage?.setItem(STORAGE_COLLAPSE, userCollapsed ? '1' : '0'); } catch {}
      render();
    });

    actions.append(seg, refreshBtn, toggleBtn);
    head.append(titleWrap, actions);

    const bodyWrap = el('div', 'prism-hs-body');
    if (!data) {
      bodyWrap.append(el('div', 'prism-hs-foot', L('正在读取本机会话缓存…', 'Reading local session cache…')));
    } else {
      const kpis = el('div', 'prism-hs-kpis');
      const mkKpi = (label, value, sub) => {
        const box = el('div', 'prism-hs-kpi');
        box.append(
          el('div', 'prism-hs-kpi-label', label),
          el('div', 'prism-hs-kpi-value', value),
          sub ? el('div', 'prism-hs-kpi-sub', sub) : null,
        );
        return box;
      };
      kpis.append(
        mkKpi(
          billableMode ? L('计费 Token', 'Billable tokens') : L('累计 Token', 'Total tokens'),
          fmtCompact(activeTokens),
          focusedModel
            ? focusedModel.label
            : (billableMode
              ? L(`输出 ${fmtCompact(data.outputTokens)}`, `Out ${fmtCompact(data.outputTokens)}`)
              : L(`缓存 ${fmtCompact(data.cacheReadTokens)}`, `Cache ${fmtCompact(data.cacheReadTokens)}`)),
        ),
        mkKpi(
          L('缓存命中率', 'Cache hit'),
          data.cacheHitRate !== null ? `${(data.cacheHitRate * 100).toFixed(1)}%` : '—',
          data.cacheReadTokens > 0 ? L(`省去 ${fmtCompact(data.cacheReadTokens)}`, `Saved ${fmtCompact(data.cacheReadTokens)}`) : L('暂无缓存记录', 'No cache hits yet'),
        ),
        mkKpi(
          L('会话 / 步数', 'Sessions / Steps'),
          `${activeSessions} / ${activeSteps}`,
          L(`共 ${data.turns} 轮对话`, `${data.turns} turns total`),
        ),
        mkKpi(
          L('平均速度', 'Avg speed'),
          data.avgTps !== null ? `${data.avgTps.toFixed(1)} t/s` : '—',
          data.avgTtftMs !== null ? `TTFT ${(data.avgTtftMs / 1000).toFixed(2)}s` : L('本地汇总', 'Local rollup'),
        ),
      );

      const grid = el('div', 'prism-hs-grid');

      // Left: Top Models card (clickable focus highlight like upstream PR #367)
      const modelsCard = el('div', 'prism-hs-card');
      const modelsHead = el('div', 'prism-hs-card-label');
      modelsHead.append(
        el('span', '', L('常用模型分布', 'Top models')),
        el('span', '', focusedModel ? L('点击取消聚焦', 'Click to clear') : L('点击高亮', 'Click to focus')),
      );
      const modelsList = el('div', 'prism-hs-models' + (focusedModel ? ' has-focus' : ''));
      const models = (data.models || []).slice(0, 3);
      if (!models.length) {
        modelsList.append(el('div', 'prism-hs-kpi-sub', L('暂无模型用量记录', 'No model usage recorded yet')));
      } else {
        const maxVal = Math.max(1, ...models.map(m => (billableMode ? m.billableTokens : m.totalTokens) || m.steps));
        for (const m of models) {
          const val = billableMode ? m.billableTokens : m.totalTokens;
          const pct = Math.max(6, Math.round(((val || m.steps) / maxVal) * 100));
          const row = el('button', 'prism-hs-model-row' + (focusedModelKey === m.key ? ' is-focused' : ''));
          row.type = 'button';
          row.addEventListener('click', () => {
            focusedModelKey = focusedModelKey === m.key ? '' : m.key;
            render();
          });
          const top = el('div', 'prism-hs-model-top');
          const nameEl = el('span', 'prism-hs-model-name', m.label);
          nameEl.title = m.provider ? `${m.provider} · ${m.label}` : m.label;
          top.append(nameEl, el('span', 'prism-hs-model-val', `${fmtCompact(val)} · ${m.sessions}${L('次', 'x')}`));
          const track = el('div', 'prism-hs-bar-track');
          const fill = el('div', 'prism-hs-bar-fill');
          fill.style.width = `${pct}%`;
          track.append(fill);
          row.append(top, track);
          modelsList.append(row);
        }
      }
      modelsCard.append(modelsHead, modelsList);

      // Right: 14-day activity sparkline
      const sparkCard = el('div', 'prism-hs-card');
      const sparkHead = el('div', 'prism-hs-card-label');
      const daily = data.daily || [];
      const activeDays = daily.filter(d => d.sessions > 0 || d.totalTokens > 0).length;
      sparkHead.append(
        el('span', '', L('近 14 天活跃', 'Last 14 days')),
        el('span', '', L(`${activeDays} 天活跃`, `${activeDays} active days`)),
      );
      const spark = el('div', 'prism-hs-spark');
      const maxDaily = Math.max(1, ...daily.map(d => (billableMode ? d.billableTokens : d.totalTokens)));
      for (const day of daily) {
        const val = billableMode ? day.billableTokens : day.totalTokens;
        const col = el('div', 'prism-hs-spark-col');
        const bar = el('div', 'prism-hs-spark-bar' + (val <= 0 ? ' is-empty' : ''));
        bar.style.height = val > 0 ? `${Math.max(14, Math.round((val / maxDaily) * 100))}%` : '4px';
        col.title = `${day.date} · ${fmtCompact(val)} tok (${day.sessions} ${L('会话', 'sessions')})`;
        col.append(bar);
        spark.append(col);
      }
      sparkCard.append(sparkHead, spark);
      grid.append(modelsCard, sparkCard);

      const foot = el('div', 'prism-hs-foot');
      foot.append(
        el('span', 'prism-hs-quip', funQuip(activeTokens, billableMode)),
        el('span', '', L('仅读取本机缓存 · 0 网络请求', 'Local cache only · 0 network calls')),
      );

      bodyWrap.append(kpis, grid, foot);
    }

    panel.replaceChildren(head, bodyWrap);
  }

  function unmount() {
    panel?.remove();
    panel = null;
    hostHome = null;
  }

  function sync() {
    syncFrame = 0;
    const candidate = body.querySelector('[data-dsh-prism-home][data-content-phase="hero"]');
    if (!shouldShowOn(candidate)) {
      unmount();
      return;
    }
    if (!panel) {
      panel = document.createElement('section');
      panel.id = 'prism-dsh-home-studio';
      panel.className = 'prism-hs-root';
      panel.setAttribute('aria-label', L('Home Studio 本机用量仪表盘', 'Home Studio Local Usage Dashboard'));
    }
    if (hostHome !== candidate || panel.parentElement !== candidate) {
      hostHome = candidate;
      candidate.append(panel);
      render();
      void fetchUsage(false);
    } else {
      render();
    }
  }

  function scheduleSync() {
    if (!syncFrame) syncFrame = window.requestAnimationFrame(sync);
  }

  const domObs = new MutationObserver(() => scheduleSync());
  domObs.observe(body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-dsh-prism-home', 'data-content-phase', 'data-prism-layout'],
  });
  window.addEventListener('resize', scheduleSync, { passive: true, signal });
  scheduleSync();

  window[KEY] = Object.freeze({
    sync: scheduleSync,
    refresh: () => void fetchUsage(true),
    dispose() {
      lifecycle.abort();
      domObs.disconnect();
      if (syncFrame) window.cancelAnimationFrame(syncFrame);
      unmount();
      delete window[KEY];
    },
  });
})();
