/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/tree/v1.0.9
 * SPDX-License-Identifier: GPL-3.0-only
 * Adapts the original physical vial to Alpha 4 conversation projections.
 */
(() => {
  'use strict';

  const nativeSlot = 'conversation.composer.dock';
  const arcLength = 2 * Math.PI * 5.5;
  const noData = Object.freeze({});
  let syncModelPicker;
  let sequence = 0;
  const count = value => Number.isFinite(value) && value >= 0 ? value : null;
  const sum = (...values) => values.reduce((total, value) => total + (count(value) || 0), 0);

  function node(tag, className = '', text = '') {
    const item = document.createElement(tag);
    if (className) item.className = className;
    item.textContent = text;
    return item;
  }

  function ring() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'prism-vial-ring');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    for (const className of ['prism-vial-track', 'prism-vial-indicator']) {
      const circle = document.createElementNS(svg.namespaceURI, 'circle');
      circle.setAttribute('class', className);
      circle.setAttribute('cx', '8');
      circle.setAttribute('cy', '8');
      circle.setAttribute('r', '5.5');
      svg.append(circle);
    }
    return svg;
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
    return { used, capacity, occupied, estimated: projected !== null, layers, ratios, tps, ttft,
      total: data.usage ? input + (output || 0) : null,
      cache: input > 0 ? (count(data.usage?.cacheReadTokens) || 0) / input : null,
      running: data.running === true };
  }

  function mount(parent, getConfig, setConfig) {
    const root = node('span', 'prism-dsh-vial-seat');
    root.dataset.prismVialSeat = '';
    root.dataset.testid = 'composer-telemetry-stream';
    const trigger = node('button', 'prism-vial-trigger');
    trigger.type = 'button';
    trigger.dataset.testid = 'dashboard-vial-trigger';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    const gauge = ring();
    const bar = node('span', 'prism-vial-minibar');
    bar.setAttribute('aria-hidden', 'true');
    const barFill = node('i');
    bar.append(barFill);
    const triggerText = node('span', 'prism-vial-trigger-text');
    const weekly = node('span', 'prism-vial-quota');
    weekly.dataset.prismVialQuota = 'weekly';
    const five = node('span', 'prism-vial-quota');
    five.dataset.prismVialQuota = 'five';
    const divider = node('span', 'prism-vial-divider', '·');
    divider.setAttribute('aria-hidden', 'true');
    const liveReadout = node('span', 'prism-vial-live-readout');
    const ctxReadout = node('span', 'prism-vial-trigger-context');
    ctxReadout.append(gauge, bar, triggerText);
    trigger.append(weekly, five, divider, liveReadout, ctxReadout);
    root.append(trigger);
    parent.append(root);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const controller = new AbortController();
    const { signal } = controller;
    const popoverId = `prism-vial-panel-${++sequence}`;
    const panel = node('section', 'prism-vial-panel');
    panel.id = popoverId;
    panel.dataset.testid = 'quota-radar-popover';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'false');
    trigger.setAttribute('aria-controls', popoverId);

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

    const contextCard = node('section', 'prism-vial-context-card');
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

    const quota = node('dl', 'prism-vial-quotas');
    const quotaWindows = [node('dt'), node('dt')];
    quotaWindows.forEach(key => quota.append(key, node('dd', '', '—')));
    const perf = node('dl', 'prism-vial-metrics');
    const unavailable = node('p', 'prism-vial-message');
    const warning = node('p', 'prism-vial-warning');
    warning.setAttribute('role', 'status');
    main.append(header, contextCard, quota, perf, unavailable, warning);
    panel.append(column, main);

    let data = readData(noData);
    let cfg = getConfig();
    let instance = null;
    let open = false;
    let pinned = false;
    let overTrigger = false;
    let overPanel = false;
    let hoverTimer = 0;
    let leaveTimer = 0;
    let modelPanel = null;
    let openedForModel = false;
    let frameId = 0;
    let layoutId = 0;
    let lastFrame = 0;
    let nextDrop = 0;
    let hover = -1;
    let drag = null;
    let selection;
    let quotaReadings;
    let quotaRequest = 0;
    const translate = (zh, en) => {
      const selected = cfg.language && cfg.language !== 'auto' ? cfg.language : document.documentElement.lang || navigator.language;
      return String(selected).toLowerCase().startsWith('zh') ? zh : en;
    };
    const format = value => value === null ? '—' : new Intl.NumberFormat('en', {
      notation: 'compact', maximumFractionDigits: 1,
    }).format(value);
    const displayMode = () => cfg.contextVialMode || 'physical';
    const isActiveConversation = () => Boolean(root.closest('[data-conversation-content][data-content-phase="active"]'));
    const canAnimate = () => !reduceMotion.matches && document.body.dataset.prismMotion !== 'off';
    const percentage = () => data.occupied === null ? '—' : Math.round(data.occupied * 100) + '%';
    const caution = () => data.occupied !== null && data.occupied >= (cfg.contextGuard === 'on'
      ? (Number(cfg.compactThreshold) || 85) / 100 : 0.85);
    const renderState = () => ({
      isDark: !['crystal', 'alabaster'].includes(document.body.dataset.prismPalette),
      accentTone: cfg.accentTone, palette: cfg.palette, lightPreset: cfg.lightPreset,
      hoveredSlice: hover,
      camp: 'gemini', // Upstream's blue spectral palette, independent of the active provider.
      fill: data.occupied || 0, ratios: data.ratios, maxTokens: data.capacity,
      empty: data.occupied === null || data.occupied === 0,
      noScale: data.capacity === null, critical: caution(),
      streaming: data.running && canAnimate(), motion: canAnimate() ? document.body.dataset.prismMotion : 'off',
    });

    // The WebGL canvas finishes sizing after the modal first opens. Reflow
    // the vial when its content settles to keep the toolbar interactive.
    const pickerResize = new ResizeObserver(scheduleLayout);
    function scheduleLayout() {
      if (!open || layoutId) return;
      layoutId = window.requestAnimationFrame(() => {
        layoutId = 0;
        const anchor = trigger.getBoundingClientRect();
        const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
        const panelWidth = panel.getBoundingClientRect().width;
        if (anchor.width === 0) return close();
        const height = panel.getBoundingClientRect().height;
        if (modelPanel?.isConnected) {
          // The compact menu anchors its own vial. Keep both elements in
          // one coordinate system while the DSH sidebar is moving.
          if (modelPanel.classList.contains('prism-model-popover')) {
            panel.removeAttribute('data-model-inline');
            panel.style.removeProperty('left');
            panel.style.removeProperty('top');
            return;
          }
          const target = modelPanel.getBoundingClientRect();
          const gap = 8;
          const right = target.right + gap;
          const left = target.left - panelWidth - gap;
          const above = target.top - height - gap;
          const inside = modelPanel instanceof HTMLDialogElement && right + panelWidth > window.innerWidth - gap
            && left < gap && above < gap;
          panel.toggleAttribute('data-model-inline', inside);
          if (inside) {
            panel.style.removeProperty('left');
            panel.style.removeProperty('top');
          } else {
            const x = right + panelWidth <= window.innerWidth - gap ? right : left >= gap ? left : target.right - panelWidth;
            const y = x === right || x === left ? target.bottom - height : above >= gap ? above : target.bottom + gap;
            panel.style.left = clamp(x, 8, window.innerWidth - panelWidth - 8) + 'px';
            panel.style.top = clamp(y, 8, window.innerHeight - height - 8) + 'px';
          }
          return;
        }
        panel.removeAttribute('data-model-inline');
        panel.style.left = clamp(anchor.right - panelWidth, 8, window.innerWidth - panelWidth - 8) + 'px';
        const top = anchor.top - height - 7;
        panel.style.top = clamp(top > 8 ? top : anchor.bottom + 7, 8, window.innerHeight - height - 8) + 'px';
      });
    }

    function wake() {
      if (open && !document.hidden && !frameId) frameId = window.requestAnimationFrame(tick);
    }

    function tick(time) {
      frameId = 0;
      if (!open || !instance || document.hidden) return;
      const moving = canAnimate();
      if (moving && data.running && data.occupied > 0 && time >= nextDrop) {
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
      if (!open || instance || displayMode() !== 'physical') return;
      const core = window.__agVialCore;
      if (!core?.mountPhysicalWaterVial) return;
      const canvas = node('canvas', 'prism-vial-canvas');
      canvas.dataset.vialCanvas = 'true';
      canvas.setAttribute('aria-label', translate('实体光学水试管', 'Physical optical vial'));
      canvas.title = translate('轻点试管，拨动水波', 'Tap the vial to stir the liquid');
      canvasSeat.append(canvas);
      instance = core.mountPhysicalWaterVial(canvas, {
        doc: document, win: window, fill: data.occupied ?? 0, getState: renderState, onWake: wake,
      });
      canvasSeat.dataset.renderer = instance.getDebugState().rendererMode;
      wake();
    }

    function draw() {
      const physical = displayMode() === 'physical';
      const critical = caution();
      root.hidden = displayMode() === 'off' || !isActiveConversation();
      root.dataset.vialMode = physical ? 'vial' : 'bar';
      root.dataset.warn = String(critical);
      if (root.hidden && open) close();
      root.dataset.vialAvailable = String(data.occupied !== null);
      const text = percentage();
      triggerText.textContent = 'Ctx ' + text;
      const weeklyLabel = translate('周', 'Week');
      const fiveLabel = translate('5 小时', '5 hours');
      const quotaHint = translate('DSH 尚未提供配额读数', 'DSH has not reported quota readings');
      const windows = [[weeklyLabel, quotaReadings?.weekly, weekly], [fiveLabel, quotaReadings?.fiveHour, five]];
      windows.forEach(([label, details, control], index) => {
        const value = count(details?.remainingPercent);
        const reading = value !== null && value <= 100 ? Math.round(value) + '%' : '—';
        control.textContent = label + ' ' + reading;
        control.title = reading === '—' ? quotaHint : translate('本机缓存额度余量', 'Remaining quota from the local cache');
        quotaWindows[index].textContent = label;
        quotaWindows[index].nextElementSibling.textContent = reading;
      });
      trigger.setAttribute('aria-label', `${translate('用量和上下文试管', 'Usage and context vial')} ${weekly.textContent} ${five.textContent} Ctx ${text}`);
      const quick = [data.tps === null ? '' : format(data.tps) + ' t/s',
        data.cache === null ? '' : translate('缓存', 'Cache') + ' ' + (data.cache * 100).toFixed(0) + '%'].filter(Boolean);
      liveReadout.textContent = quick.join(' · ');
      liveReadout.hidden = !quick.length;
      gauge.toggleAttribute('hidden', !physical);
      bar.hidden = physical;
      barFill.style.width = (data.occupied || 0) * 100 + '%';
      const arc = gauge.lastChild;
      arc.setAttribute('stroke-dasharray', String(arcLength));
      arc.setAttribute('stroke-dashoffset', String(arcLength * (1 - (data.occupied || 0))));
      arc.style.opacity = data.occupied > 0 ? '1' : '0';
      if (!open) return;
      panel.dataset.vialMode = physical ? 'vial' : 'bar';
      panel.dataset.warn = String(critical);
      column.hidden = !physical;
      track.hidden = physical || data.occupied === null;
      if (physical) mountCanvas();
      else if (instance) destroyCanvas();
      capacityText.textContent = format(data.capacity);
      pctText.textContent = text;
      rate.textContent = data.tps === null ? '— t/s' : format(data.tps) + ' t/s';
      title.textContent = translate('上下文用量', 'Context usage');
      statusLabel.textContent = translate('本机会话', 'Local session');
      mode.textContent = physical ? translate('试管', 'Vial') : translate('长条', 'Bar');
      mode.setAttribute('aria-label', physical ? translate('切换为极简长条', 'Switch to compact bar')
        : translate('切换为实体试管', 'Switch to physical vial'));
      contextLabel.textContent = physical ? translate('深海电离光谱', 'Ion spectrum') : translate('上下文用量', 'Context usage');
      contextReading.textContent = data.occupied === null ? '—'
        : (data.estimated ? '≈ ' : '') + format(data.used) + ' / ' + format(data.capacity) + ' · ' + text;
      const layerLabels = [
        translate('系统规则', 'System'), translate('对话轮次', 'Conversation'), translate('工具与子代理', 'Tools and subagents'),
      ];
      rows.forEach(({ label, output }, index) => {
        label.textContent = layerLabels[index];
        output.textContent = data.layers[index] === null ? '—' : '≈ ' + format(data.layers[index]);
      });
      const shownRatios = sum(...data.ratios) > 0 ? data.ratios : [0, data.occupied || 0, 0];
      shownRatios.forEach((part, index) => { layerFills[index].style.width = part * 100 + '%'; });
      const projected = {
        speed: [translate('生成速度', 'Decode rate'), data.tps === null ? null : format(data.tps) + ' t/s'],
        ttft: [translate('首字延迟', 'First token'), data.ttft === null ? null : (data.ttft / 1000).toFixed(2) + ' s'],
        cache: [translate('缓存命中', 'Cache hit'), data.cache === null ? null : (data.cache * 100).toFixed(1) + '%'],
        tokens: [translate('会话 Token', 'Session tokens'), data.total === null ? null : format(data.total)],
      };
      const requested = (cfg.telemetryMetrics || 'speed,ttft,cache,tokens').split(',');
      const keys = [...new Set(requested.flatMap(key => key === 'auto' ? ['speed', 'ttft', 'cache', 'tokens'] : [key]))];
      const cards = cfg.telemetryModule === 'off' ? [] : keys.filter(key => projected[key] && projected[key][1] !== null);
      perf.hidden = !cards.length;
      perf.replaceChildren(...cards.map(key => {
        const [label, output] = projected[key];
        const cell = node('div', 'prism-vial-metric');
        cell.append(node('dt', '', label), node('dd', '', output));
        return cell;
      }));
      const hasReadings = data.occupied !== null || data.layers.some(value => value !== null && value > 0);
      unavailable.hidden = hasReadings;
      unavailable.textContent = translate('等待 DSH 返回此会话的上下文用量。', 'Waiting for DSH to report this session’s context usage.');
      warning.hidden = !(critical && cfg.contextGuard === 'on');
      warning.textContent = translate('上下文达到设定阈值。可使用 /compact 压缩。', 'Context reached the configured threshold. Use /compact to condense it.');
      instance?.wake();
      scheduleLayout();
    }

    function show() {
      window.clearTimeout(hoverTimer);
      if (open || root.hidden) return;
      open = true;
      trigger.setAttribute('aria-expanded', 'true');
      (modelPanel instanceof HTMLDialogElement ? modelPanel : document.body).append(panel);
      panel.toggleAttribute('data-model-linked', Boolean(modelPanel));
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
      if (!open) return;
      open = false;
      pinned = false;
      openedForModel = false;
      overPanel = false;
      drag = null;
      window.clearTimeout(leaveTimer);
      trigger.setAttribute('aria-expanded', 'false');
      window.cancelAnimationFrame(layoutId);
      layoutId = 0;
      destroyCanvas();
      panel.remove();
      if (focus) trigger.focus();
    }

    function closeIfLeft() {
      window.clearTimeout(leaveTimer);
      leaveTimer = window.setTimeout(() => {
        if (!pinned && !overTrigger && !overPanel && !modelPanel && !panel.contains(document.activeElement)) close();
      }, 220);
    }

    function setModelPanel(next) {
      if (modelPanel === next) return;
      pickerResize.disconnect();
      modelPanel = next;
      if (next && !root.hidden) {
        if (next.classList.contains('prism-dsh-models')) {
          for (const child of next.querySelectorAll('.prism-dsh-models-filter,.prism-dsh-models-chassis')) pickerResize.observe(child);
          pickerResize.observe(panel);
        }
        if (open) {
          const host = next instanceof HTMLDialogElement ? next : document.body;
          if (panel.parentElement !== host) host.append(panel);
          panel.setAttribute('data-model-linked', '');
          scheduleLayout();
        } else {
          openedForModel = true;
          show();
        }
      } else if (open) {
        if (openedForModel) {
          close();
          return;
        }
        panel.removeAttribute('data-model-linked');
        panel.removeAttribute('data-model-inline');
        if (panel.parentElement !== document.body) document.body.append(panel);
        scheduleLayout();
        closeIfLeft();
      }
    }

    trigger.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      overTrigger = true;
      window.clearTimeout(leaveTimer);
      window.clearTimeout(hoverTimer);
      if (!open) hoverTimer = window.setTimeout(show, 180);
    }, { signal });
    trigger.addEventListener('pointerleave', () => {
      overTrigger = false;
      window.clearTimeout(hoverTimer);
      closeIfLeft();
    }, { signal });
    panel.addEventListener('pointerenter', () => { overPanel = true; window.clearTimeout(leaveTimer); }, { signal });
    panel.addEventListener('pointerleave', () => { overPanel = false; closeIfLeft(); }, { signal });
    panel.addEventListener('pointerdown', () => { if (!modelPanel) pinned = true; }, { signal });
    panel.addEventListener('focusout', closeIfLeft, { signal });

    trigger.addEventListener('click', event => {
      if (pinned) close();
      else {
        pinned = true;
        show();
        if (event.detail === 0 && !mode.hidden) mode.focus();
      }
    }, { signal });
    mode.addEventListener('click', () => void setConfig?.({ contextVialMode: displayMode() === 'physical' ? 'compact' : 'physical' }), { signal });
    document.addEventListener('pointerdown', event => {
      if (open && !root.contains(event.target) && !panel.contains(event.target) && !modelPanel?.contains(event.target)) close();
    }, { capture: true, signal });
    document.addEventListener('keydown', event => {
      if (!open || event.key !== 'Escape') return;
      if (modelPanel && !panel.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      close(!modelPanel);
    }, { capture: true, signal });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); }, { signal });
    window.addEventListener('scroll', scheduleLayout, { capture: true, passive: true, signal });
    window.addEventListener('resize', scheduleLayout, { signal });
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
      root, setModelPanel,
      syncPhase() {
        const hidden = root.hidden;
        draw();
        if (hidden && !root.hidden) requestQuota();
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
      dispose() { ++quotaRequest; close(); window.clearTimeout(leaveTimer); controller.abort(); appearance.disconnect(); pickerResize.disconnect(); root.remove(); },
    };
  }

  function register(ctx, React, getConfig, subscribe, setConfig) {
    const liveViews = new Set();
    const noop = () => false;
    let linkedView;
    let explicitPicker;
    let pending = 0;

    function scanModelPicker() {
      pending = 0;
      if (explicitPicker && (!explicitPicker.element.isConnected ||
          (explicitPicker.element instanceof HTMLDialogElement && !explicitPicker.element.open))) explicitPicker = null;
      const element = explicitPicker?.element || document.querySelector('[data-model-menu]');
      const opener = explicitPicker?.opener || (element?.id && document.querySelector(`[aria-controls="${CSS.escape(element.id)}"]`));
      const scope = opener?.closest?.('[data-conversation-content]');
      const eligible = element ? [...liveViews].filter(view => view.root.isConnected && !view.root.hidden && view.root.getClientRects().length) : [];
      const selected = scope ? eligible.find(view => view.root.closest('[data-conversation-content]') === scope)
        : eligible.find(view => view.root.closest('[data-conversation-variant="main"]')) || eligible[0];
      if (linkedView && linkedView !== selected) linkedView.setModelPanel(null);
      linkedView = selected;
      linkedView?.setModelPanel(element);
    }

    function scheduleModelPicker() {
      if (!pending) pending = window.requestAnimationFrame(scanModelPicker);
    }

    function setModelPicker(open, element, opener) {
      if (open && element instanceof HTMLElement) explicitPicker = { element, opener };
      else if (!element || explicitPicker?.element === element) explicitPicker = null;
      scheduleModelPicker();
    }
    syncModelPicker = setModelPicker;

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
        const current = mount(ref.current, getConfig, setConfig);
        view.current = current;
        liveViews.add(current);
        scheduleModelPicker();
        return () => {
          if (linkedView === current) linkedView = null;
          current.dispose();
          liveViews.delete(current);
          view.current = null;
        };
      }, []);
      React.useLayoutEffect(() => {
        view.current?.update({ context, breakdown, usage, stats, running, modelSelection });
        scheduleModelPicker();
      }, [config, context, breakdown, usage, stats, running, modelSelection]);
      return React.createElement('span', { ref, className: 'prism-vial-host',
        'data-prism-vial-host': 'session', hidden: config.contextVialMode === 'off' });
    }

    const StatSeat = props => typeof props.useProjection === 'function'
      ? React.createElement(ProjectionSeat, props) : null;

    ctx.slots.inject(nativeSlot, () => ctx.slots.register({ name: nativeSlot, id: 'prism-local-session-stats', order: 12 }, StatSeat));
    const observer = new MutationObserver(records => {
      const selector = '[data-model-menu], #prism-dsh-model-picker';
      if (records.some(record => record.attributeName === 'data-content-phase')) {
        for (const view of liveViews) view.syncPhase();
        scheduleModelPicker();
      }
      if (records.some(record => record.target.matches?.(selector) ||
          [...record.addedNodes, ...record.removedNodes].some(item => item.matches?.(selector) || item.querySelector?.(selector)))) {
        scheduleModelPicker();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'data-content-phase'] });
    const stop = () => {
      observer.disconnect();
      window.cancelAnimationFrame(pending);
      for (const view of liveViews) view.dispose();
      liveViews.clear();
      linkedView = null;
      explicitPicker = null;
      if (syncModelPicker === setModelPicker) syncModelPicker = null;
    };
    if (typeof ctx.effect === 'function') ctx.effect(() => stop);
    return stop;
  }

  window.PrismDshStats = Object.freeze({ register, setModelPicker: (...args) => syncModelPicker?.(...args) });
})();
