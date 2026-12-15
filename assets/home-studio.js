/*
 * Obsidian Prism — DeepSeek Harness Home Studio Local Usage Card (Embedded in Settings & Dock)
 * Adapted from RMvdesi/obsidian-prism Ch12 (v1.1.0-beta.4 Total/Billable & Model Focus).
 * SPDX-License-Identifier: GPL-3.0-only
 */
(() => {
  'use strict';

  const STORAGE_COLLAPSE = 'dsh-prism:home-studio-collapsed';
  const STORAGE_BILLABLE = 'dsh-prism:home-studio-billable';

  let sharedData = null;
  let lastFetchAt = 0;
  let inflight = null;
  let focusedModelKey = '';
  let collapsed = (() => {
    try { return window.localStorage?.getItem(STORAGE_COLLAPSE) === '1'; } catch { return false; }
  })();
  let billableMode = (() => {
    try { return window.localStorage?.getItem(STORAGE_BILLABLE) === '1'; } catch { return false; }
  })();

  const mountedViews = new Set();

  const fmtCompact = n => {
    if (!Number.isFinite(n)) return '—';
    return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  };

  function isChinese(lang) {
    const raw = lang && lang !== 'auto'
      ? lang
      : (document.documentElement.getAttribute('data-ag-cs-language') || document.documentElement.lang || navigator.language);
    return String(raw || '').toLowerCase().startsWith('zh');
  }

  function funQuip(tokens, billable, L) {
    if (!tokens || tokens < 500) {
      return L('开始对话后，这里会实时汇总本机用量。', 'Start a conversation to populate local usage stats.');
    }
    const pages = Math.max(1, Math.round(tokens / 450));
    const books = (tokens / 180000).toFixed(1);
    if (tokens >= 180000) {
      return billable
        ? L(`计费量约相当于 ${books} 本长篇小说（已排除缓存读取）`, `Billable ≈ ${books} novels (excl. cache reads)`)
        : L(`累计吞吐约相当于 ${books} 本长篇小说`, `Total throughput ≈ ${books} full novels`);
    }
    return billable
      ? L(`计费量约相当于 ${pages} 页技术文档（已排除缓存读取）`, `Billable ≈ ${pages} pages (excl. cache reads)`)
      : L(`累计处理约相当于 ${pages} 页技术文档`, `Total throughput ≈ ${pages} pages of docs`);
  }

  function notifyAll() {
    for (const view of [...mountedViews]) {
      if (!view.root.isConnected) {
        mountedViews.delete(view);
      } else {
        view.render();
      }
    }
  }

  async function fetchUsage(doc, force = false) {
    if (!force && sharedData && Date.now() - lastFetchAt < 10000) {
      notifyAll();
      return sharedData;
    }
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const base = doc?.baseURI || document.baseURI;
        const url = new URL(force ? 'api/obsidian-prism/usage?refresh=1' : 'api/obsidian-prism/usage', base);
        const res = await fetch(url);
        if (res.ok) {
          const json = await res.json();
          if (json?.ok) {
            sharedData = json;
            lastFetchAt = Date.now();
          }
        }
      } catch {
        // Keep previous cached snapshot on transient failure
      } finally {
        inflight = null;
        notifyAll();
      }
      return sharedData;
    })();
    notifyAll();
    return inflight;
  }

  function createEl(doc, tag, className = '', text = '') {
    const n = doc.createElement(tag);
    if (className) n.className = className;
    if (text) n.textContent = text;
    return n;
  }

  function mount(host, { prepend = true, lang = '' } = {}) {
    if (!host) return null;
    const doc = host.ownerDocument || document;
    const existing = host.querySelector?.('[data-prism-home-studio-card]');
    if (existing) existing.remove();

    const root = createEl(doc, 'section', 'prism-hs-card-root');
    root.setAttribute('data-prism-home-studio-card', '');
    root.setAttribute('data-prism-control', 'home-studio-usage');
    root.setAttribute('data-field-id', 'home-studio-usage');
    root.setAttribute('data-dock-section', 'home-studio-usage');
    root.setAttribute('data-testid', 'prism-settings-home-studio');

    const L = (zh, en) => (isChinese(lang) ? zh : en);
    const el = (tag, cls, txt) => createEl(doc, tag, cls, txt);

    function render() {
      const loading = Boolean(inflight);
      const data = sharedData;
      root.classList.toggle('is-collapsed', collapsed);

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
        el('span', 'prism-hs-title', L('Home Studio · 本机用量', 'Home Studio · Usage')),
      );
      if (collapsed && data) {
        titleWrap.append(el(
          'span',
          'prism-hs-mini-summary',
          `${fmtCompact(activeTokens)} · ${activeSessions}${L('会话', 's')}` +
            (data.cacheHitRate !== null ? ` · ${(data.cacheHitRate * 100).toFixed(0)}%` : ''),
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
          notifyAll();
        });
        return b;
      };
      seg.append(
        mkSeg(L('总计', 'Total'), false, L('包含缓存读取的全部 Token', 'All input, cache-read, and output tokens')),
        mkSeg(L('计费', 'Billable'), true, L('排除缓存命中读取，仅计实际计费 Token', 'Excludes cache-read tokens')),
      );

      const refreshBtn = el('button', 'prism-hs-icon-btn', loading ? '…' : '↻');
      refreshBtn.type = 'button';
      refreshBtn.title = L('刷新本机用量', 'Refresh local usage');
      refreshBtn.disabled = loading;
      refreshBtn.addEventListener('click', () => void fetchUsage(doc, true));

      const toggleBtn = el('button', 'prism-hs-icon-btn', collapsed ? L('展开', 'Expand') : L('收起', 'Collapse'));
      toggleBtn.type = 'button';
      toggleBtn.addEventListener('click', () => {
        collapsed = !collapsed;
        try { window.localStorage?.setItem(STORAGE_COLLAPSE, collapsed ? '1' : '0'); } catch {}
        notifyAll();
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
            L('缓存命中', 'Cache hit'),
            data.cacheHitRate !== null ? `${(data.cacheHitRate * 100).toFixed(1)}%` : '—',
            data.cacheReadTokens > 0 ? L(`省 ${fmtCompact(data.cacheReadTokens)}`, `Saved ${fmtCompact(data.cacheReadTokens)}`) : L('暂无命中', 'None yet'),
          ),
          mkKpi(
            L('会话 / 步数', 'Sessions / Steps'),
            `${activeSessions} / ${activeSteps}`,
            L(`${data.turns} 轮对话`, `${data.turns} turns`),
          ),
          mkKpi(
            L('平均速度', 'Avg speed'),
            data.avgTps !== null ? `${data.avgTps.toFixed(1)} t/s` : '—',
            data.avgTtftMs !== null ? `TTFT ${(data.avgTtftMs / 1000).toFixed(2)}s` : L('本地统计', 'Local'),
          ),
        );

        const grid = el('div', 'prism-hs-grid');

        const modelsCard = el('div', 'prism-hs-subcard');
        const modelsHead = el('div', 'prism-hs-card-label');
        modelsHead.append(
          el('span', '', L('常用模型分布', 'Top models')),
          el('span', '', focusedModel ? L('点此取消', 'Clear') : L('点击高亮', 'Focus')),
        );
        const modelsList = el('div', 'prism-hs-models' + (focusedModel ? ' has-focus' : ''));
        const models = (data.models || []).slice(0, 3);
        if (!models.length) {
          modelsList.append(el('div', 'prism-hs-kpi-sub', L('暂无模型用量记录', 'No model usage yet')));
        } else {
          const maxVal = Math.max(1, ...models.map(m => (billableMode ? m.billableTokens : m.totalTokens) || m.steps));
          for (const m of models) {
            const val = billableMode ? m.billableTokens : m.totalTokens;
            const pct = Math.max(6, Math.round(((val || m.steps) / maxVal) * 100));
            const row = el('button', 'prism-hs-model-row' + (focusedModelKey === m.key ? ' is-focused' : ''));
            row.type = 'button';
            row.addEventListener('click', () => {
              focusedModelKey = focusedModelKey === m.key ? '' : m.key;
              notifyAll();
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

        const sparkCard = el('div', 'prism-hs-subcard');
        const sparkHead = el('div', 'prism-hs-card-label');
        const daily = data.daily || [];
        const activeDays = daily.filter(d => d.sessions > 0 || d.totalTokens > 0).length;
        sparkHead.append(
          el('span', '', L('近 14 天活跃', 'Last 14 days')),
          el('span', '', L(`${activeDays} 天`, `${activeDays}d`)),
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
        foot.append(el('span', 'prism-hs-quip', funQuip(activeTokens, billableMode, L)));
        bodyWrap.append(kpis, grid, foot);
      }

      root.replaceChildren(head, bodyWrap);
    }

    if (prepend && host.firstChild) host.insertBefore(root, host.firstChild);
    else host.append(root);

    const view = { root, render };
    mountedViews.add(view);
    render();
    void fetchUsage(doc, false);
    return root;
  }

  function dispose() {
    for (const view of mountedViews) view.root.remove();
    mountedViews.clear();
  }

  window.PrismDshHomeStudio = Object.freeze({
    mount,
    refresh: () => void fetchUsage(document, true),
    dispose,
  });
})();
