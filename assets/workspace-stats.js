/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/tree/v1.1.0-beta.4
 * SPDX-License-Identifier: GPL-3.0-only
 * Adapts upstream Antigravity in-composer telemetry strip, physical water vial,
 * independent speed card, and Workspace telemetry controls to DeepSeek Harness.
 */
(() => {
  'use strict';

  const composerSlot = 'conversation.input.right';
  const arcLength = 2 * Math.PI * 4.75;
  const noData = Object.freeze({});
  const BLOCK_ORDER = ['ctx', 'perf', 'quota'];
  const SHED_ORDER = ['tokens', 'ttft', 'cache', 'speed', 'week', 'five', 'ctxLabel', 'ctxPct'];
  const DEFAULT_WIDTHS = {
    five: 44, week: 44, speed: 62, ttft: 60, tokens: 56, cache: 62, context: 56,
  };
  let syncModelPicker;
  let sequence = 0;
  const count = value => Number.isFinite(value) && value >= 0 ? value : null;
  const sum = (...values) => values.reduce((total, value) => total + (count(value) || 0), 0);

  function node(tag, className = '', text = '') {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== '') item.textContent = text;
    return item;
  }

  function ring() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'prism-vial-ring');
    svg.setAttribute('viewBox', '0 0 14 14');
    svg.setAttribute('aria-hidden', 'true');
    for (const className of ['prism-vial-track', 'prism-vial-indicator']) {
      const circle = document.createElementNS(svg.namespaceURI, 'circle');
      circle.setAttribute('class', className);
      circle.setAttribute('cx', '7');
      circle.setAttribute('cy', '7');
      circle.setAttribute('r', '4.75');
      svg.append(circle);
    }
    return svg;
  }

  function parseMetrics(cfg) {
    const raw = String(cfg?.telemetryMetrics || '').trim();
    const list = raw
      ? raw.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
      : (cfg?.telemetryQuotaMode === 'both'
        ? ['five', 'week', 'speed', 'cache', 'context']
        : ['auto', 'speed', 'cache', 'context']);
    return new Set(list);
  }

  function parseCardOrder(raw) {
    const out = [];
    for (const part of String(raw || '').split(',').map(s => s.trim().toLowerCase())) {
      if (BLOCK_ORDER.includes(part) && !out.includes(part)) out.push(part);
    }
    for (const fallback of BLOCK_ORDER) {
      if (!out.includes(fallback)) out.push(fallback);
    }
    return out;
  }

  function readData(data) {
    const projected = count(data.context?.projectedTokens);
    const used = projected ?? count(data.context?.pressureTokens);
    const capacity = count(data.context?.contextWindow) || null;
    const occupied = used === null || capacity === null ? null : Math.min(1, used / capacity);
    const layers = ['systemTokens', 'messageTokens', 'toolsTokens'].map(key => count(data.breakdown?.[key]));
    const layersTotal = sum(...layers);
    const ratios = occupied !== null && layersTotal > 0 ? layers.map(value => (value || 0) / layersTotal * occupied) : [0, 0, 0];
    const input = sum(data.usage?.uncachedInputTokens, data.usage?.cacheReadTokens, data.usage?.cacheWriteTokens);
    const output = count(data.usage?.outputTokens);
    const tps = count(data.stats?.decodeMs) > 0 && count(data.stats?.decodeTokens) > 0 ? data.stats.decodeTokens * 1000 / data.stats.decodeMs : null;
    const ttft = count(data.stats?.ttftSteps) > 0 && count(data.stats?.ttftMs) !== null ? data.stats.ttftMs / data.stats.ttftSteps : null;
    const hasUsage = Boolean(data.usage) && (input > 0 || (output || 0) > 0);
    return {
      used, capacity, occupied, estimated: projected !== null, layers, ratios, tps, ttft,
      total: hasUsage ? input + (output || 0) : null,
      cache: input > 0 ? (count(data.usage?.cacheReadTokens) || 0) / input : null,
      running: data.running === true,
      hasLive: occupied !== null || tps !== null || ttft !== null || hasUsage,
    };
  }

  function insertCompactCommand(fromNode) {
    const card = fromNode?.closest?.('[data-composer-card]') || document.querySelector('[data-composer-card]');
    const editor = card?.querySelector('[data-composer-input][contenteditable="true"]');
    if (!editor) return false;
    editor.focus({ preventScroll: true });
    const sel = document.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(editor);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    try {
      return document.execCommand('insertText', false, '/compact');
    } catch {
      return false;
    }
  }

  function mount(parent, getConfig, setConfig, getUsageSummary) {
    const root = node('span', 'prism-dsh-vial-seat');
    root.dataset.prismVialSeat = '';
    root.dataset.testid = 'composer-telemetry-stream';

    const barEl = node('span', 'prism-vial-bar');
    barEl.setAttribute('role', 'group');

    const mkChip = (cardKey, children) => {
      const btn = node('button', 'prism-vial-chip');
      btn.type = 'button';
      btn.dataset.card = cardKey;
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-expanded', 'false');
      for (const ch of children) btn.append(ch);
      return btn;
    };

    const fiveLbl = node('span', 'prism-chip-label', '5h');
    const fiveVal = node('strong', 'prism-chip-val', '—');
    const fiveChip = mkChip('five', [fiveLbl, fiveVal]);

    const weekLbl = node('span', 'prism-chip-label', '周');
    const weekVal = node('strong', 'prism-chip-val', '—');
    const weekChip = mkChip('week', [weekLbl, weekVal]);

    const speedVal = node('strong', 'prism-chip-val', '—');
    const speedUnit = node('span', 'prism-chip-unit', 't/s');
    const speedChip = mkChip('speed', [speedVal, speedUnit]);

    const ttftLbl = node('span', 'prism-chip-label', 'TTFT');
    const ttftVal = node('strong', 'prism-chip-val', '—');
    const ttftChip = mkChip('ttft', [ttftLbl, ttftVal]);

    const tokVal = node('strong', 'prism-chip-val', '—');
    const tokUnit = node('span', 'prism-chip-unit', 'tok');
    const tokChip = mkChip('tokens', [tokVal, tokUnit]);

    const cacheLbl = node('span', 'prism-chip-label', '缓存');
    const cacheVal = node('strong', 'prism-chip-val', '—');
    const cacheChip = mkChip('cache', [cacheLbl, cacheVal]);

    const gauge = ring();
    const minibar = node('span', 'prism-vial-minibar');
    minibar.setAttribute('aria-hidden', 'true');
    const barFill = node('i');
    minibar.append(barFill);
    const ctxLbl = node('span', 'prism-chip-label prism-ctx-label', 'Ctx');
    const ctxVal = node('strong', 'prism-chip-val prism-ctx-pct', '—');
    const ctxChip = mkChip('context', [gauge, minibar, ctxLbl, ctxVal]);
    ctxChip.dataset.testid = 'dashboard-vial-trigger';

    const chips = {
      five: fiveChip,
      week: weekChip,
      speed: speedChip,
      ttft: ttftChip,
      tokens: tokChip,
      cache: cacheChip,
      context: ctxChip,
    };
    const allChips = [fiveChip, weekChip, speedChip, ttftChip, tokChip, cacheChip, ctxChip];
    barEl.append(...allChips);
    root.append(barEl);
    parent.append(root);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const controller = new AbortController();
    const { signal } = controller;
    const popoverId = `prism-vial-panel-${++sequence}`;

    // ── Main Context Vial Popover ───────────────────────────────────────────
    const panel = node('section', 'prism-vial-panel');
    panel.id = popoverId;
    panel.dataset.testid = 'quota-radar-popover';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'false');

    const column = node('div', 'prism-vial-column');
    const well = node('div', 'prism-vial-well');
    const amount = node('div', 'prism-vial-readout');
    const capacityText = node('span');
    const pctText = node('strong');
    const canvasSeat = node('div', 'prism-vial-canvas-seat');
    const rate = node('div', 'prism-vial-rate');
    amount.append(capacityText, pctText);
    well.append(amount, canvasSeat, rate);
    column.append(well);

    const main = node('div', 'prism-vial-main');
    const header = node('div', 'prism-vial-header');
    header.style.order = '0';
    const title = node('h2', 'prism-vial-heading');
    title.id = popoverId + '-title';
    panel.setAttribute('aria-labelledby', title.id);
    const statusLabel = node('span', 'prism-vial-source');
    const mode = node('button', 'prism-vial-mode');
    mode.type = 'button';
    mode.dataset.testid = 'radar-vial-mode-toggle';
    mode.hidden = typeof setConfig !== 'function';
    const headRight = node('div', 'prism-vial-actions');
    headRight.append(statusLabel, mode);
    header.append(title, headRight);

    const contextCard = node('section', 'prism-vial-block prism-vial-context-card');
    contextCard.dataset.orderBlock = 'ctx';
    const contextHead = node('div', 'prism-vial-context-head');
    const contextLabel = node('span');
    const contextReading = node('strong');
    contextHead.append(contextLabel, contextReading);
    const track = node('div', 'prism-vial-context-track');
    track.dataset.testid = 'context-minimal-bar';
    const layerFills = [0, 1, 2].map(index => {
      const fill = node('span', 'prism-vial-layer-fill');
      fill.dataset.part = String(index);
      track.append(fill);
      return fill;
    });
    const layerList = node('dl', 'prism-vial-layers');
    const rows = [0, 1, 2].map(index => {
      const row = node('div', 'prism-vial-layer');
      row.dataset.part = String(index);
      const key = node('dt');
      const value = node('dd');
      key.append(node('i', 'prism-vial-swatch'), node('span'));
      row.append(key, value);
      layerList.append(row);
      return { row, label: key.lastChild, output: value };
    });
    contextCard.append(contextHead, track, layerList);

    const quota = node('dl', 'prism-vial-block prism-vial-quotas');
    quota.dataset.orderBlock = 'quota';
    const quotaWindows = [node('dt'), node('dt')];
    quotaWindows.forEach(key => quota.append(key, node('dd', '', '—')));

    const perf = node('dl', 'prism-vial-block prism-vial-metrics');
    perf.dataset.orderBlock = 'perf';

    const unavailable = node('p', 'prism-vial-message');
    unavailable.style.order = '8';

    const warning = node('div', 'prism-vial-warning');
    warning.style.order = '9';
    warning.setAttribute('role', 'status');
    const warningText = node('span');
    const compactBtn = node('button', 'prism-vial-compact-btn', '/compact');
    compactBtn.type = 'button';
    warning.append(warningText, compactBtn);

    main.append(header, contextCard, perf, quota, unavailable, warning);
    panel.append(column, main);

    // ── Independent Speed Card Popover (telemetrySpeedCard = true) ──────────
    const speedPanel = node('section', 'prism-vial-panel prism-vial-speed-panel');
    speedPanel.id = popoverId + '-speed';
    speedPanel.dataset.testid = 'telemetry-speed-popover';
    speedPanel.setAttribute('role', 'dialog');
    speedPanel.setAttribute('aria-modal', 'false');
    const speedHeader = node('div', 'prism-vial-header');
    const speedTitle = node('h2', 'prism-vial-heading');
    const speedSource = node('span', 'prism-vial-source');
    speedHeader.append(speedTitle, speedSource);
    const speedList = node('dl', 'prism-vial-speed-list');
    const speedRows = ['speed', 'ttft', 'cache', 'tokens'].map(key => {
      const dt = node('dt');
      const dd = node('dd', '', '—');
      speedList.append(dt, dd);
      return { key, dt, dd };
    });
    speedPanel.append(speedHeader, speedList);

    let data = readData(noData);
    let cfg = getConfig();
    let instance = null;
    let activePanel = null; // null | 'main' | 'speed'
    let activeTrigger = null;
    let pinned = false;
    let overTrigger = false;
    let overPanel = false;
    let hoverTimer = 0;
    let leaveTimer = 0;
    let frameId = 0;
    let layoutId = 0;
    let fitId = 0;
    let lastFrame = 0;
    let nextDrop = 0;
    let hover = -1;
    let drag = null;
    let selection = null;
    let quotaReadings = null;
    let quotaRequest = 0;
    let shedLevel = 0;
    let lastMetricSig = '';
    let expandedModelW = 0;
    const chipWidths = new Map();
    let observedRow = null;

    const translate = (zh, en) => {
      const selected = cfg.language && cfg.language !== 'auto' ? cfg.language : document.documentElement.lang || navigator.language;
      return String(selected).toLowerCase().startsWith('zh') ? zh : en;
    };
    const format = value => value === null ? '—' : new Intl.NumberFormat('en', {
      notation: 'compact', maximumFractionDigits: 1,
    }).format(value);
    const displayMode = () => cfg.contextVialMode || 'physical';
    const isHeroScreen = () => Boolean(root.closest('[data-conversation-content][data-content-phase="hero"]'));
    const canAnimate = () => !reduceMotion.matches && document.body.dataset.prismMotion !== 'off';

    function effectiveData() {
      if (data.hasLive) return { ...data, isSummary: false };
      const summary = typeof getUsageSummary === 'function' ? getUsageSummary() : null;
      if (summary && isHeroScreen()) {
        return {
          ...data,
          tps: Number.isFinite(summary.avgTps) ? summary.avgTps : null,
          ttft: Number.isFinite(summary.avgTtftMs) ? summary.avgTtftMs : null,
          cache: Number.isFinite(summary.cacheHitRate) ? summary.cacheHitRate : null,
          total: Number.isFinite(summary.totalTokens) ? summary.totalTokens : null,
          isSummary: true,
        };
      }
      return { ...data, isSummary: false };
    }

    const percentage = (d = effectiveData()) => d.occupied === null ? '—' : Math.round(d.occupied * 100) + '%';
    const thresholdFraction = () => {
      if (cfg.contextGuard !== 'on') return null;
      if (cfg.compactThreshold === 'off') return null;
      const n = Number(cfg.compactThreshold);
      return Number.isFinite(n) && n > 0 ? n / 100 : 0.85;
    };
    const caution = (d = effectiveData()) => {
      if (d.occupied === null) return false;
      const thr = thresholdFraction();
      return thr !== null ? d.occupied >= thr : d.occupied >= 0.9;
    };
    const guardTripped = (d = effectiveData()) => {
      const thr = thresholdFraction();
      return thr !== null && d.occupied !== null && d.occupied >= thr;
    };

    const renderState = () => {
      const d = effectiveData();
      return {
        isDark: !['crystal', 'alabaster'].includes(document.body.dataset.prismPalette),
        accentTone: cfg.accentTone, palette: cfg.palette, lightPreset: cfg.lightPreset,
        hoveredSlice: hover,
        camp: 'gemini',
        fill: d.occupied || 0, ratios: d.ratios, maxTokens: d.capacity,
        empty: d.occupied === null || d.occupied === 0,
        noScale: d.capacity === null, critical: caution(d),
        streaming: d.running && canAnimate(), motion: canAnimate() ? document.body.dataset.prismMotion : 'off',
      };
    };

    function targetKindFor(chip) {
      const key = chip?.dataset?.card || '';
      return cfg.telemetrySpeedCard === true && (key === 'speed' || key === 'ttft') ? 'speed' : 'main';
    }

    function currentPanelEl() {
      return activePanel === 'speed' ? speedPanel : activePanel === 'main' ? panel : null;
    }

    function findComposerRow() {
      const card = root.closest('[data-composer-card]');
      if (!card) return null;
      return [...card.children].find(el => el.contains(root)) || null;
    }

    function applyShedLevel(level) {
      shedLevel = level;
      const shed = new Set(SHED_ORDER.slice(0, level));
      for (const [k, el] of Object.entries(chips)) {
        if (k === 'context') continue;
        el.toggleAttribute('data-prism-shed', shed.has(k));
      }
      ctxLbl.toggleAttribute('data-prism-shed', shed.has('ctxLabel'));
      ctxVal.toggleAttribute('data-prism-shed', shed.has('ctxPct'));
      root.dataset.prismVialTier = String(level);
    }

    function estimateWidthFor(level) {
      const shed = new Set(SHED_ORDER.slice(0, level));
      let total = 0;
      let visibleCount = 0;
      for (const [k, el] of Object.entries(chips)) {
        if (el.hidden) continue;
        if (k !== 'context' && shed.has(k)) continue;
        let w = chipWidths.get(k) || DEFAULT_WIDTHS[k] || 50;
        if (k === 'context') {
          if (shed.has('ctxPct')) w = 24;
          else if (shed.has('ctxLabel')) w = 42;
        }
        total += w;
        visibleCount += 1;
      }
      if (visibleCount > 1) total += (visibleCount - 1) * 7;
      return total;
    }

    // Measure remaining single-line width in DSH's composer toolbar row and
    // progressively shed lower-priority chips BEFORE the row can wrap to a
    // second line or inflate [data-composer-card]'s height.
    function fitComposerRow() {
      fitId = 0;
      if (root.hidden || !root.isConnected) return;
      const row = findComposerRow();
      if (!row) return;
      if (row !== observedRow) {
        rowResize.disconnect();
        observedRow = row;
        rowResize.observe(row);
      }
      // Snapshot actual rendered widths of currently visible chips
      for (const [k, el] of Object.entries(chips)) {
        if (!el.hidden && !el.hasAttribute('data-prism-shed')) {
          const w = el.getBoundingClientRect().width;
          if (w > 8 && !(k === 'context' && (ctxLbl.hasAttribute('data-prism-shed') || ctxVal.hasAttribute('data-prism-shed')))) {
            chipWidths.set(k, w);
          }
        }
      }
      const rowRect = row.getBoundingClientRect();
      if (rowRect.width <= 0) return;
      const rowStyle = getComputedStyle(row);
      const padL = parseFloat(rowStyle.paddingLeft) || 0;
      const padR = parseFloat(rowStyle.paddingRight) || 0;
      const rowGap = parseFloat(rowStyle.columnGap || rowStyle.gap) || 12;
      const available = rowRect.width - padL - padR;

      const trailing = [...row.children].find(el => el.contains(root));
      if (!trailing) return;
      let otherRowW = 0;
      for (const child of row.children) {
        if (child === trailing) continue;
        const cw = child.getBoundingClientRect().width;
        if (cw > 0) otherRowW += cw + rowGap;
      }
      const hostWrap = root.closest('.prism-vial-host') || root;
      const myW = hostWrap.getBoundingClientRect().width;
      const trailW = trailing.getBoundingClientRect().width;
      // Subtract our own width (+ one standardControls gap) so otherTrailW is invariant to shedLevel
      let otherTrailW = Math.max(0, trailW - myW - (myW > 0 ? 12 : 0));
      // Account for DSH's observeControlRow model-compact collapse so telemetry sheds
      // before forcing the model pill to lose its text label.
      const modelBtn = row.querySelector('[data-slot="conversation.input.model"] button, button[data-prism-model-pill]');
      const curModelW = modelBtn ? modelBtn.getBoundingClientRect().width : 0;
      if (!row.hasAttribute('data-model-compact') && curModelW > 56) {
        expandedModelW = curModelW;
      } else if (row.hasAttribute('data-model-compact') && curModelW > 0) {
        const targetModelW = Math.max(expandedModelW || 170, curModelW);
        otherTrailW += Math.max(0, targetModelW - curModelW);
      }
      const budget = Math.floor(available - otherRowW - otherTrailW - 14);

      let next = shedLevel;
      while (next < SHED_ORDER.length && estimateWidthFor(next) > budget) next += 1;
      while (next > 0 && estimateWidthFor(next - 1) <= budget - 16) next -= 1;
      if (next !== shedLevel) applyShedLevel(next);
    }

    function scheduleFit() {
      if (!fitId && root.isConnected) fitId = window.requestAnimationFrame(fitComposerRow);
    }

    const rowResize = new ResizeObserver(scheduleFit);

    function scheduleLayout() {
      const pop = currentPanelEl();
      if (!pop || layoutId) return;
      layoutId = window.requestAnimationFrame(() => {
        layoutId = 0;
        const p = currentPanelEl();
        if (!p) return;
        const anchorEl = (activeTrigger && activeTrigger.isConnected && !activeTrigger.hidden) ? activeTrigger : barEl;
        const anchor = anchorEl.getBoundingClientRect();
        if (anchor.width === 0) return close();
        const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
        const panelWidth = p.getBoundingClientRect().width;
        const height = p.getBoundingClientRect().height;
        const composerCard = root.closest('[data-composer-card]');
        const cardRect = composerCard?.getBoundingClientRect();

        // Anchor right-aligned to the telemetry bar (matching upstream capsule-skin
        // `right: 0; bottom: calc(100% + 10px)`), rising cleanly above [data-composer-card].
        const barRect = barEl.getBoundingClientRect();
        const desiredRight = barRect.width > 0 ? barRect.right : anchor.right;
        const left = clamp(desiredRight - panelWidth, 12, window.innerWidth - panelWidth - 12);
        const preferredTop = cardRect && cardRect.height > 0
          ? cardRect.top - height - 10
          : anchor.top - height - 10;
        const top = preferredTop >= 12
          ? preferredTop
          : clamp(anchor.bottom + 8, 12, window.innerHeight - height - 12);
        p.style.left = Math.round(left) + 'px';
        p.style.top = Math.round(top) + 'px';
      });
    }

    function wake() {
      if (activePanel === 'main' && !document.hidden && !frameId) frameId = window.requestAnimationFrame(tick);
    }

    function tick(time) {
      frameId = 0;
      if (activePanel !== 'main' || !instance || document.hidden) return;
      const moving = canAnimate();
      const d = effectiveData();
      if (moving && d.running && d.occupied > 0 && time >= nextDrop) {
        nextDrop = time + 870;
        instance.spawnDroplet();
      }
      instance.step(lastFrame ? (time - lastFrame) / 1000 : 0.016);
      lastFrame = time;
      if (moving && !instance.isSettled()) wake();
      else lastFrame = 0;
    }

    function destroyCanvas() {
      window.cancelAnimationFrame(frameId);
      frameId = 0;
      lastFrame = 0;
      nextDrop = 0;
      instance?.dispose();
      instance = null;
      canvasSeat.replaceChildren();
    }

    function mountCanvas() {
      if (activePanel !== 'main' || instance || displayMode() !== 'physical') return;
      const core = window.__agVialCore;
      if (!core?.mountPhysicalWaterVial) return;
      const canvas = node('canvas', 'prism-vial-canvas');
      canvas.dataset.vialCanvas = 'true';
      canvas.setAttribute('aria-label', translate('实体光学水试管', 'Physical optical vial'));
      canvas.title = translate('轻点试管，拨动水波', 'Tap the vial to stir the liquid');
      canvasSeat.append(canvas);
      const d = effectiveData();
      instance = core.mountPhysicalWaterVial(canvas, {
        doc: document, win: window, fill: d.occupied ?? 0, getState: renderState, onWake: wake,
      });
      canvasSeat.dataset.renderer = instance.getDebugState().rendererMode;
      wake();
    }

    function setWarnAttr(el, fraction) {
      if (fraction === null) { el.removeAttribute('data-warn'); return; }
      if (fraction <= 0.15) el.dataset.warn = '2';
      else if (fraction <= 0.35) el.dataset.warn = '1';
      else el.removeAttribute('data-warn');
    }

    function draw() {
      const d = effectiveData();
      const physical = displayMode() === 'physical';
      const critical = caution(d);
      const telemetryOff = cfg.telemetryModule === 'off';

      const mSet = parseMetrics(cfg);
      const q5 = count(quotaReadings?.fiveHour?.remainingPercent);
      const qW = count(quotaReadings?.weekly?.remainingPercent);

      // Upstream-exact quota visibility:
      // - `auto` picks the single primary quota in `compact` mode (or both in `both` mode)
      // - explicit `five` / `week` overrides `auto`
      const explicitQuota = !mSet.has('auto') || (mSet.has('five') && mSet.has('week'));
      let showFive = false;
      let showWeek = false;
      if (!telemetryOff) {
        if (explicitQuota) {
          showFive = mSet.has('five');
          showWeek = mSet.has('week');
        } else if (cfg.telemetryQuotaMode === 'both') {
          showFive = true;
          showWeek = true;
        } else {
          // compact + auto: single primary quota
          if (mSet.has('week') && !mSet.has('five')) {
            showWeek = true;
          } else if (q5 !== null && qW !== null) {
            if (qW < q5) showWeek = true;
            else showFive = true;
          } else if (qW !== null && q5 === null) {
            showWeek = true;
          } else {
            showFive = true;
          }
        }
      }

      const showSpeed = !telemetryOff && mSet.has('speed');
      const showTtft = !telemetryOff && mSet.has('ttft');
      const showTokens = !telemetryOff && mSet.has('tokens');
      const showCache = !telemetryOff && mSet.has('cache');
      const showContext = !telemetryOff && displayMode() !== 'off' && mSet.has('context');
      const anyVisible = showFive || showWeek || showSpeed || showTtft || showTokens || showCache || showContext;

      root.hidden = telemetryOff || !anyVisible;
      root.dataset.vialMode = physical ? 'vial' : 'bar';
      root.dataset.warn = String(critical);
      root.dataset.vialAvailable = String(d.occupied !== null);
      if (root.hidden && activePanel) close();

      const quotaHint = translate('仅 Our Free Model 订阅账号提供 5h/周额度，普通模型无此限额', '5h/weekly quotas apply to Our Free Model subscriptions');
      const fiveReading = q5 !== null && q5 <= 100 ? Math.round(q5) + '%' : '—';
      const weekReading = qW !== null && qW <= 100 ? Math.round(qW) + '%' : '—';

      fiveLbl.textContent = translate('5h', '5h');
      fiveVal.textContent = fiveReading;
      fiveChip.hidden = !showFive;
      fiveChip.title = fiveReading === '—' ? quotaHint : translate('5 小时额度余量', '5-hour quota remaining');
      setWarnAttr(fiveChip, q5 !== null ? q5 / 100 : null);

      weekLbl.textContent = translate('周', 'Wk');
      weekVal.textContent = weekReading;
      weekChip.hidden = !showWeek;
      weekChip.title = weekReading === '—' ? quotaHint : translate('周额度余量', 'Weekly quota remaining');
      setWarnAttr(weekChip, qW !== null ? qW / 100 : null);

      quotaWindows[0].textContent = translate('5 小时', '5 hours');
      quotaWindows[0].nextElementSibling.textContent = fiveReading;
      quotaWindows[1].textContent = translate('周', 'Week');
      quotaWindows[1].nextElementSibling.textContent = weekReading;

      const summaryNote = d.isSummary
        ? translate('本机历史均值 · 发送消息后切换为当前会话实时读数', 'Local average · switches to live metrics once chatting')
        : '';

      speedVal.textContent = d.tps === null ? '—' : format(d.tps);
      speedUnit.textContent = 't/s';
      speedChip.hidden = !showSpeed;
      speedChip.title = summaryNote || translate('当前会话生成速度', 'Live session decode speed');

      ttftLbl.textContent = 'TTFT';
      ttftVal.textContent = d.ttft === null ? '—' : (d.ttft / 1000).toFixed(2) + 's';
      ttftChip.hidden = !showTtft;
      ttftChip.title = summaryNote || translate('首字响应延迟', 'Time to first token');

      tokVal.textContent = d.total === null ? '—' : format(d.total);
      tokUnit.textContent = 'tok';
      tokChip.hidden = !showTokens;
      tokChip.title = summaryNote || translate('累计 Token 用量', 'Total session tokens');

      cacheLbl.textContent = translate('缓存', 'Cache');
      cacheVal.textContent = d.cache === null ? '—' : Math.round(d.cache * 100) + '%';
      cacheChip.hidden = !showCache;
      cacheChip.title = summaryNote || translate('Prompt 缓存命中率', 'Prompt cache hit rate');

      const pct = percentage(d);
      ctxLbl.textContent = 'Ctx';
      ctxVal.textContent = pct;
      ctxChip.hidden = !showContext;
      ctxChip.dataset.warn = critical ? '2' : '';
      ctxChip.title = translate('上下文窗口占用 · 点击查看实体试管', 'Context occupancy · click for physical vial');
      gauge.toggleAttribute('hidden', !physical);
      minibar.hidden = physical;
      barFill.style.width = (d.occupied || 0) * 100 + '%';
      const arc = gauge.lastChild;
      arc.setAttribute('stroke-dasharray', String(arcLength));
      arc.setAttribute('stroke-dashoffset', String(arcLength * (1 - (d.occupied || 0))));
      arc.style.opacity = d.occupied > 0 ? '1' : '0';

      barEl.setAttribute('aria-label', `${translate('用量与上下文遥测', 'Usage and context telemetry')} ${fiveReading} ${weekReading} Ctx ${pct}`);
      const metricSig = `${showFive}${showWeek}${showSpeed}${showTtft}${showTokens}${showCache}${showContext}${physical}`;
      if (metricSig !== lastMetricSig) {
        lastMetricSig = metricSig;
        if (shedLevel > 0) applyShedLevel(0);
      }
      scheduleFit();

      if (!activePanel) return;

      if (activePanel === 'speed') {
        speedTitle.textContent = translate('吞吐速率', 'Throughput');
        speedSource.textContent = d.isSummary ? translate('本机均值', 'Local avg') : translate('本机会话', 'Local session');
        const map = {
          speed: [translate('生成速度', 'Decode rate'), d.tps === null ? '—' : format(d.tps) + ' tok/s'],
          ttft: [translate('首字延迟', 'First token'), d.ttft === null ? '—' : (d.ttft / 1000).toFixed(2) + ' s'],
          cache: [translate('缓存命中', 'Cache hit'), d.cache === null ? '—' : (d.cache * 100).toFixed(1) + '%'],
          tokens: [translate('累计 Token', 'Session tokens'), d.total === null ? '—' : format(d.total)],
        };
        for (const r of speedRows) {
          r.dt.textContent = map[r.key][0];
          r.dd.textContent = map[r.key][1];
        }
        scheduleLayout();
        return;
      }

      // Main Context Vial popover
      const showCtxBlock = displayMode() !== 'off';
      panel.dataset.vialMode = physical ? 'vial' : 'bar';
      panel.dataset.warn = String(critical);
      column.hidden = !physical;
      contextCard.hidden = !showCtxBlock;
      track.hidden = physical || d.occupied === null;
      if (physical) mountCanvas();
      else if (instance) destroyCanvas();

      capacityText.textContent = format(d.capacity);
      pctText.textContent = pct;
      rate.textContent = d.tps === null ? '— t/s' : format(d.tps) + ' t/s';
      title.textContent = translate('上下文用量', 'Context usage');
      statusLabel.textContent = d.isSummary ? translate('本机均值', 'Local avg') : translate('本机会话', 'Local session');
      mode.textContent = physical ? translate('试管', 'Vial') : translate('长条', 'Bar');
      mode.setAttribute('aria-label', physical ? translate('切换为极简长条', 'Switch to compact bar')
        : translate('切换为实体试管', 'Switch to physical vial'));
      contextLabel.textContent = physical ? translate('深海电离光谱', 'Ion spectrum') : translate('上下文用量', 'Context usage');
      contextReading.textContent = d.occupied === null ? '—'
        : (d.estimated ? '≈ ' : '') + format(d.used) + ' / ' + format(d.capacity) + ' · ' + pct;

      const layerLabels = [
        translate('系统规则', 'System'), translate('对话轮次', 'Conversation'), translate('工具与子代理', 'Tools and subagents'),
      ];
      rows.forEach(({ label, output }, index) => {
        label.textContent = layerLabels[index];
        output.textContent = d.layers[index] === null ? '—' : '≈ ' + format(d.layers[index]);
      });
      const shownRatios = sum(...d.ratios) > 0 ? d.ratios : [0, d.occupied || 0, 0];
      shownRatios.forEach((part, index) => { layerFills[index].style.width = part * 100 + '%'; });

      const projected = [
        ['speed', translate('生成速度', 'Decode rate'), d.tps === null ? '—' : format(d.tps) + ' t/s'],
        ['ttft', translate('首字延迟', 'First token'), d.ttft === null ? '—' : (d.ttft / 1000).toFixed(2) + ' s'],
        ['cache', translate('缓存命中', 'Cache hit'), d.cache === null ? '—' : (d.cache * 100).toFixed(1) + '%'],
        ['tokens', translate('会话 Token', 'Session tokens'), d.total === null ? '—' : format(d.total)],
      ];
      perf.hidden = false;
      perf.replaceChildren(...projected.map(([, label, output]) => {
        const cell = node('div', 'prism-vial-metric');
        cell.append(node('dt', '', label), node('dd', '', output));
        return cell;
      }));

      // Apply telemetryCardOrder (ctx / perf / quota) live!
      const order = parseCardOrder(cfg.telemetryCardOrder);
      const blocks = { ctx: contextCard, perf, quota };
      let seenVisible = false;
      order.forEach((id, idx) => {
        const el = blocks[id];
        if (!el) return;
        el.style.order = String(idx + 1);
        if (el.hidden) {
          el.removeAttribute('data-sep');
        } else {
          if (seenVisible) el.dataset.sep = '1';
          else el.removeAttribute('data-sep');
          seenVisible = true;
        }
      });

      const hasReadings = d.occupied !== null || d.layers.some(value => value !== null && value > 0);
      unavailable.hidden = !showCtxBlock || hasReadings;
      unavailable.textContent = d.isSummary
        ? translate('新会话尚无上下文读数，发送首条消息后实时显示。', 'No context yet — live readings appear after your first message.')
        : translate('等待 DSH 返回此会话的上下文用量。', 'Waiting for DSH to report this session’s context usage.');

      const tripped = guardTripped(d);
      warning.hidden = !tripped;
      warningText.textContent = translate(
        `上下文已达 ${cfg.compactThreshold || 85}% 阈值，建议压缩上下文。`,
        `Context reached ${cfg.compactThreshold || 85}%. Consider compacting.`,
      );
      instance?.wake();
      scheduleLayout();
    }

    function syncExpanded() {
      for (const ch of allChips) {
        const isThis = Boolean(activePanel && activeTrigger === ch);
        ch.setAttribute('aria-expanded', String(isThis));
        if (isThis) ch.setAttribute('aria-controls', activePanel === 'speed' ? speedPanel.id : panel.id);
        else ch.removeAttribute('aria-controls');
      }
    }

    function show(kind, triggerEl) {
      window.clearTimeout(hoverTimer);
      if (root.hidden) return;
      if (activePanel && activePanel !== kind) {
        destroyCanvas();
        currentPanelEl()?.remove();
      }
      activePanel = kind;
      activeTrigger = triggerEl || barEl;
      const targetEl = currentPanelEl();
      if (targetEl.parentElement !== document.body) document.body.append(targetEl);
      syncExpanded();
      draw();
      scheduleLayout();
      requestQuota();
    }

    function requestQuota() {
      const service = window.PrismDshVialQuotas;
      if (!selection || !service?.read || root.hidden) return;
      const request = ++quotaRequest;
      const model = selection;
      void Promise.resolve().then(() => service.read(model)).then(result => {
        if (request !== quotaRequest || !root.isConnected) return;
        quotaReadings = result;
        draw();
      }).catch(() => {});
    }

    function close(focus = false) {
      window.clearTimeout(hoverTimer);
      if (!activePanel) return;
      const lastTrig = activeTrigger;
      activePanel = null;
      activeTrigger = null;
      pinned = false;
      overPanel = false;
      drag = null;
      window.clearTimeout(leaveTimer);
      syncExpanded();
      window.cancelAnimationFrame(layoutId);
      layoutId = 0;
      destroyCanvas();
      panel.remove();
      speedPanel.remove();
      if (focus && lastTrig?.isConnected) lastTrig.focus();
    }

    function closeIfLeft() {
      window.clearTimeout(leaveTimer);
      leaveTimer = window.setTimeout(() => {
        const pop = currentPanelEl();
        if (!pinned && !overTrigger && !overPanel && !pop?.contains(document.activeElement)) close();
      }, 220);
    }

    for (const chip of allChips) {
      chip.addEventListener('pointerenter', event => {
        if (event.pointerType === 'touch') return;
        overTrigger = true;
        window.clearTimeout(leaveTimer);
        window.clearTimeout(hoverTimer);
        const kind = targetKindFor(chip);
        if (activePanel === kind) {
          activeTrigger = chip;
          syncExpanded();
          return;
        }
        if (!pinned) hoverTimer = window.setTimeout(() => show(kind, chip), 180);
      }, { signal });

      chip.addEventListener('pointerleave', () => {
        overTrigger = false;
        window.clearTimeout(hoverTimer);
        closeIfLeft();
      }, { signal });

      chip.addEventListener('click', event => {
        event.stopPropagation();
        const kind = targetKindFor(chip);
        if (pinned && activePanel === kind) {
          close();
        } else {
          pinned = true;
          show(kind, chip);
          if (event.detail === 0 && kind === 'main' && !mode.hidden) mode.focus();
        }
      }, { signal });
    }

    for (const pop of [panel, speedPanel]) {
      pop.addEventListener('pointerenter', () => { overPanel = true; window.clearTimeout(leaveTimer); }, { signal });
      pop.addEventListener('pointerleave', () => { overPanel = false; closeIfLeft(); }, { signal });
      pop.addEventListener('pointerdown', () => { pinned = true; }, { signal });
      pop.addEventListener('focusout', closeIfLeft, { signal });
    }

    mode.addEventListener('click', () => void setConfig?.({ contextVialMode: displayMode() === 'physical' ? 'compact' : 'physical' }), { signal });
    compactBtn.addEventListener('click', () => {
      if (insertCompactCommand(root)) close();
    }, { signal });

    document.addEventListener('pointerdown', event => {
      const pop = currentPanelEl();
      if (activePanel && !root.contains(event.target) && !pop?.contains(event.target)) close();
    }, { capture: true, signal });
    document.addEventListener('keydown', event => {
      if (!activePanel || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }, { capture: true, signal });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); }, { signal });
    window.addEventListener('scroll', scheduleLayout, { capture: true, passive: true, signal });
    window.addEventListener('resize', () => { scheduleFit(); scheduleLayout(); }, { signal });
    reduceMotion.addEventListener('change', () => { instance?.wake(); }, { signal });

    for (const [index, { row }] of rows.entries()) {
      row.addEventListener('pointerenter', () => { hover = index; instance?.wake(); }, { signal });
      row.addEventListener('pointerleave', () => { hover = -1; instance?.wake(); }, { signal });
    }
    header.addEventListener('pointerdown', event => {
      if (!instance || !canAnimate() || event.button !== 0 || event.target.closest('button')) return;
      drag = { id: event.pointerId, x: event.clientX };
      header.setPointerCapture?.(event.pointerId);
    }, { signal });
    header.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId || !instance) return;
      instance.tilt((event.clientX - drag.x) / 80);
      drag.x = event.clientX;
    }, { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      header.addEventListener(type, () => { drag = null; }, { signal });
    }
    const appearance = new MutationObserver(() => { instance?.wake(); });
    appearance.observe(document.body, { attributes: true, attributeFilter: ['data-prism-motion', 'data-prism-palette', 'data-prism-wallpaper-active'] });

    draw();
    return {
      root,
      syncConfig() {
        const wasHidden = root.hidden;
        cfg = getConfig();
        draw();
        if (wasHidden && !root.hidden) requestQuota();
      },
      update(snapshot) {
        data = readData(snapshot);
        cfg = getConfig();
        const selected = snapshot.modelSelection?.next ?? snapshot.modelSelection?.lastUsed;
        const changed = selection?.provider !== selected?.provider || selection?.model !== selected?.model;
        if (changed) {
          selection = typeof selected?.provider === 'string' && typeof selected.model === 'string' ? selected : null;
          quotaReadings = null;
          ++quotaRequest;
        }
        draw();
        if (changed) requestQuota();
      },
      dispose() {
        ++quotaRequest;
        close();
        window.clearTimeout(leaveTimer);
        window.cancelAnimationFrame(fitId);
        controller.abort();
        appearance.disconnect();
        rowResize.disconnect();
        root.remove();
      },
    };
  }

  function register(ctx, React, getConfig, subscribe, setConfig) {
    const liveViews = new Set();
    const noop = () => false;
    function setModelPicker() {}
    syncModelPicker = setModelPicker;

    let usageSummary = null;
    let usageFetchAt = 0;
    function refreshUsageSummary() {
      if (Date.now() - usageFetchAt < 15000 && usageSummary) return;
      usageFetchAt = Date.now();
      void fetch(new URL('api/obsidian-prism/usage', document.baseURI))
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (json?.ok) {
            usageSummary = json;
            for (const view of liveViews) view.syncConfig();
          }
        })
        .catch(() => {});
    }

    function syncAll() {
      for (const view of liveViews) view.syncConfig();
    }

    window.__agPrismTelemetry = { sync: syncAll };

    function ProjectionSeat(props) {
      const ref = React.useRef(null);
      const view = React.useRef(null);
      const config = React.useSyncExternalStore(subscribe, getConfig);
      const context = props.useProjection('contextPressure');
      const breakdown = props.useProjection('contextBreakdown');
      const usage = props.useProjection('tokenUsage');
      const stats = props.useProjection('sessionStats');
      const useSession = props.useSession || noop;
      const running = useSession(session => session?.running === true);
      const modelSelection = props.useProjection('modelSelection');
      React.useLayoutEffect(() => {
        if (!ref.current) return;
        const current = mount(ref.current, getConfig, setConfig, () => usageSummary);
        view.current = current;
        liveViews.add(current);
        refreshUsageSummary();
        return () => {
          current.dispose();
          liveViews.delete(current);
          view.current = null;
        };
      }, []);
      React.useLayoutEffect(() => {
        view.current?.update({ context, breakdown, usage, stats, running, modelSelection });
      }, [config, context, breakdown, usage, stats, running, modelSelection]);
      return React.createElement('span', {
        ref,
        className: 'prism-vial-host',
        'data-prism-vial-host': 'session',
        hidden: config.telemetryModule === 'off',
      });
    }

    const StatSeat = props => typeof props.useProjection === 'function'
      ? React.createElement(ProjectionSeat, props) : null;

    ctx.slots.inject(composerSlot, () => ctx.slots.register({
      name: composerSlot, id: 'prism-local-session-stats', order: 8,
    }, StatSeat));

    const unsubscribeConfig = typeof subscribe === 'function' ? subscribe(syncAll) : null;
    const observer = new MutationObserver(records => {
      if (records.some(record => record.attributeName === 'data-content-phase')) {
        syncAll();
        refreshUsageSummary();
      }
    });
    observer.observe(document.body, { childList: false, subtree: true, attributes: true, attributeFilter: ['data-content-phase'] });

    const stop = () => {
      observer.disconnect();
      unsubscribeConfig?.();
      for (const view of liveViews) view.dispose();
      liveViews.clear();
      if (window.__agPrismTelemetry?.sync === syncAll) delete window.__agPrismTelemetry;
      if (syncModelPicker === setModelPicker) syncModelPicker = null;
    };
    if (typeof ctx.effect === 'function') ctx.effect(() => stop);
    return stop;
  }

  window.PrismDshStats = Object.freeze({ register, setModelPicker: (...args) => syncModelPicker?.(...args) });
})();
