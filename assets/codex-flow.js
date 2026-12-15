/*
 * Obsidian Prism — DeepSeek Harness Codex Flow (Step Noise Reduction & Frosted Glass HD Lightbox)
 * Adapted from RMvdesi/obsidian-prism Ch27 concepts for DeepSeek Harness DOM.
 * SPDX-License-Identifier: GPL-3.0-only
 */
(() => {
  'use strict';
  const KEY = Symbol.for('obsidian-prism-dsh.codex-flow');
  if (window[KEY] || !document.body) return;

  const body = document.body;
  const FLOW_SEL = '[data-chat-flow]';
  const STEP_SEL = '[data-step-process], [data-chat-flow-kind="tool-call"]';
  const lifecycle = new AbortController();
  const { signal } = lifecycle;

  const isEnabled = () => body.dataset.prismCodexFlow !== 'off';
  const isZh = () => String(
    document.documentElement.getAttribute('data-ag-cs-language') ||
    document.documentElement.lang ||
    navigator.language
  ).toLowerCase().startsWith('zh');
  const L = (zh, en) => (isZh() ? zh : en);

  // ── 1. Step Aggregation / Folding Noise Reduction ──────────────────────────
  const turnBars = new Map(); // turnKey -> { bar, nodes, folded }
  let scanFrame = 0;

  function isEligibleImage(img) {
    if (!(img instanceof HTMLImageElement)) return false;
    if (!img.isConnected || !img.src) return false;
    if (img.closest('#prism-dsh-lightbox, .prism-dsh-models, .prism-vial-panel, [data-avatar-status], button[aria-haspopup]')) return false;
    const w = img.naturalWidth || img.clientWidth || img.width || 0;
    const h = img.naturalHeight || img.clientHeight || img.height || 0;
    if ((w > 0 && w < 36) || (h > 0 && h < 36)) return false;
    return true;
  }

  function markFlowImages(flow) {
    for (const img of flow.querySelectorAll('img')) {
      if (isEligibleImage(img)) {
        if (img.dataset.prismLightboxReady !== '1') {
          img.dataset.prismLightboxReady = '1';
          if (!img.title) img.title = L('点击打开高清灯箱预览', 'Click to open HD lightbox');
        }
      } else if (img.dataset.prismLightboxReady === '1') {
        delete img.dataset.prismLightboxReady;
      }
    }
  }

  function syncStepFolding(flow) {
    const byTurn = new Map();
    for (const step of flow.querySelectorAll(STEP_SEL)) {
      if (!step.isConnected) continue;
      // Only fold non-running, settled step nodes inside a turn
      const seat = step.closest('[data-chat-turn]');
      if (!seat) continue;
      const turn = seat.getAttribute('data-chat-turn');
      if (!turn) continue;
      // Never fold a turn that is actively streaming / running
      if (seat.querySelector('[data-streaming="true"], [data-chat-running="true"]')) continue;
      // Keep the user message & final assistant answer untouched; only collect tool/process seats
      if (seat.getAttribute('data-chat-flow-kind') === 'input-message') continue;
      if (!byTurn.has(turn)) byTurn.set(turn, []);
      byTurn.get(turn).push(seat);
    }

    const activeKeys = new Set();
    for (const [turn, rawSeats] of byTurn.entries()) {
      // Deduplicate seats in DOM order
      const seats = [...new Set(rawSeats)];
      if (seats.length < 3) continue;
      const key = `${flow.dataset.chatFlow || 'main'}:${turn}`;
      activeKeys.add(key);

      let entry = turnBars.get(key);
      if (!entry || !entry.bar.isConnected) {
        const bar = document.createElement('button');
        bar.type = 'button';
        bar.className = 'prism-cf-bar';
        bar.dataset.prismCfTurn = key;
        bar.setAttribute('data-text-interaction-exclude', '');
        const dot = document.createElement('span');
        dot.className = 'prism-cf-bar-dot';
        const label = document.createElement('span');
        label.className = 'prism-cf-bar-label';
        const chev = document.createElement('span');
        chev.className = 'prism-cf-bar-chev';
        chev.textContent = '▾';
        bar.append(dot, label, chev);

        entry = { bar, label, seats, folded: false };
        bar.addEventListener('click', () => {
          entry.folded = !entry.folded;
          applyFoldState(entry);
        });
        seats[0].parentElement?.insertBefore(bar, seats[0]);
        turnBars.set(key, entry);
      }
      entry.seats = seats;
      applyFoldState(entry);
    }

    for (const [key, entry] of turnBars.entries()) {
      if (!activeKeys.has(key) || !entry.bar.isConnected) {
        for (const s of entry.seats) s.removeAttribute('data-prism-cf-folded');
        entry.bar.remove();
        turnBars.delete(key);
      }
    }
  }

  function applyFoldState(entry) {
    const count = entry.seats.length;
    entry.bar.setAttribute('aria-expanded', String(!entry.folded));
    entry.label.textContent = entry.folded
      ? L(`已收起 ${count} 个执行步骤 · 点击展开`, `${count} steps folded · Click to expand`)
      : L(`收起本轮 ${count} 个执行步骤`, `Fold ${count} steps in this turn`);
    for (const seat of entry.seats) {
      if (entry.folded) seat.setAttribute('data-prism-cf-folded', '1');
      else seat.removeAttribute('data-prism-cf-folded');
    }
  }

  function clearAllFlowDecorations() {
    for (const entry of turnBars.values()) {
      for (const s of entry.seats) s.removeAttribute('data-prism-cf-folded');
      entry.bar.remove();
    }
    turnBars.clear();
    body.querySelectorAll('[data-prism-cf-folded]').forEach(n => n.removeAttribute('data-prism-cf-folded'));
    body.querySelectorAll('.prism-cf-bar').forEach(n => n.remove());
    body.querySelectorAll('img[data-prism-lightbox-ready]').forEach(n => delete n.dataset.prismLightboxReady);
  }

  function flushScan() {
    scanFrame = 0;
    if (!isEnabled()) {
      clearAllFlowDecorations();
      return;
    }
    for (const flow of body.querySelectorAll(FLOW_SEL)) {
      if (!flow.isConnected) continue;
      markFlowImages(flow);
      syncStepFolding(flow);
    }
  }

  function scheduleScan() {
    if (!scanFrame) scanFrame = window.requestAnimationFrame(flushScan);
  }

  // ── 2. Frosted Glass HD Lightbox (Zoom / Pan / Gallery / Side-by-Side) ────
  let activeLightbox = null;

  function collectGalleryImages(originImg) {
    const flow = originImg.closest(FLOW_SEL) || document;
    const seen = new Set();
    const list = [];
    for (const img of flow.querySelectorAll('img[data-prism-lightbox-ready="1"]')) {
      if (!isEligibleImage(img)) continue;
      const src = img.currentSrc || img.src;
      if (!src || seen.has(src)) continue;
      seen.add(src);
      list.push({
        src,
        alt: img.alt || '',
        width: img.naturalWidth || 0,
        height: img.naturalHeight || 0,
      });
    }
    const originSrc = originImg.currentSrc || originImg.src;
    if (originSrc && !seen.has(originSrc)) {
      list.unshift({
        src: originSrc,
        alt: originImg.alt || '',
        width: originImg.naturalWidth || 0,
        height: originImg.naturalHeight || 0,
      });
    }
    const index = Math.max(0, list.findIndex(item => item.src === originSrc));
    return { list, index };
  }

  function closeLightbox() {
    if (!activeLightbox) return;
    activeLightbox.abort.abort();
    activeLightbox.root.remove();
    activeLightbox = null;
  }

  function openLightbox(originImg) {
    closeLightbox();
    const { list, index: startIndex } = collectGalleryImages(originImg);
    if (!list.length) return;

    const lbAbort = new AbortController();
    const lbSig = lbAbort.signal;
    let index = startIndex;
    let scale = 1;
    let tx = 0;
    let ty = 0;
    let compare = false;
    let drag = null;

    const root = document.createElement('div');
    root.id = 'prism-dsh-lightbox';
    root.className = 'prism-lb-backdrop';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', L('高清图片预览', 'HD Image Preview'));

    const header = document.createElement('div');
    header.className = 'prism-lb-header';
    const meta = document.createElement('div');
    meta.className = 'prism-lb-meta';
    const titleEl = document.createElement('span');
    titleEl.className = 'prism-lb-title';
    const dimBadge = document.createElement('span');
    dimBadge.className = 'prism-lb-badge';
    const zoomBadge = document.createElement('span');
    zoomBadge.className = 'prism-lb-badge';
    meta.append(titleEl, dimBadge, zoomBadge);

    const controls = document.createElement('div');
    controls.className = 'prism-lb-controls';
    const mkBtn = (label, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'prism-lb-btn';
      b.textContent = label;
      b.addEventListener('click', onClick, { signal: lbSig });
      return b;
    };

    const zoomOutBtn = mkBtn('−', () => setZoom(scale / 1.25));
    const zoomResetBtn = mkBtn('100%', () => resetTransform());
    const zoomInBtn = mkBtn('+', () => setZoom(scale * 1.25));
    const compareBtn = mkBtn(L('双图对照', 'Compare'), () => {
      if (list.length < 2) return;
      compare = !compare;
      renderStage();
    });
    compareBtn.hidden = list.length < 2;
    const downloadBtn = mkBtn(L('下载', 'Download'), () => {
      const item = list[index];
      if (!item) return;
      const a = document.createElement('a');
      a.href = item.src;
      a.download = item.alt ? item.alt.replace(/[^\w.-]+/g, '_').slice(0, 48) : `prism-image-${index + 1}.png`;
      document.body.append(a);
      a.click();
      a.remove();
    });
    const closeBtn = mkBtn(L('关闭 (Esc)', 'Close (Esc)'), closeLightbox);
    controls.append(zoomOutBtn, zoomResetBtn, zoomInBtn, compareBtn, downloadBtn, closeBtn);
    header.append(meta, controls);

    const stage = document.createElement('div');
    stage.className = 'prism-lb-stage';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'prism-lb-nav is-prev';
    prevBtn.textContent = '‹';
    prevBtn.setAttribute('aria-label', L('上一张', 'Previous image'));
    prevBtn.addEventListener('click', e => { e.stopPropagation(); step(-1); }, { signal: lbSig });

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'prism-lb-nav is-next';
    nextBtn.textContent = '›';
    nextBtn.setAttribute('aria-label', L('下一张', 'Next image'));
    nextBtn.addEventListener('click', e => { e.stopPropagation(); step(1); }, { signal: lbSig });

    const singleWrap = document.createElement('div');
    singleWrap.className = 'prism-lb-single';
    const mainImg = document.createElement('img');
    mainImg.className = 'prism-lb-img';
    mainImg.draggable = false;
    singleWrap.append(mainImg);

    const compareWrap = document.createElement('div');
    compareWrap.className = 'prism-lb-compare';

    stage.append(prevBtn, singleWrap, compareWrap, nextBtn);

    const strip = document.createElement('div');
    strip.className = 'prism-lb-strip';
    strip.hidden = list.length < 2;
    const thumbs = list.map((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'prism-lb-thumb';
      const ti = document.createElement('img');
      ti.src = item.src;
      ti.alt = '';
      ti.loading = 'lazy';
      btn.append(ti);
      btn.addEventListener('click', () => { index = idx; resetTransform(); renderStage(); }, { signal: lbSig });
      strip.append(btn);
      return btn;
    });

    function applyTransform() {
      mainImg.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
      zoomBadge.textContent = `${Math.round(scale * 100)}%`;
      zoomResetBtn.textContent = `${Math.round(scale * 100)}%`;
    }

    function resetTransform() {
      scale = 1;
      tx = 0;
      ty = 0;
      applyTransform();
    }

    function setZoom(next) {
      scale = Math.max(0.5, Math.min(4, Number(next.toFixed(3))));
      if (scale <= 1) { tx = 0; ty = 0; }
      applyTransform();
    }

    function step(delta) {
      if (list.length < 2) return;
      index = (index + delta + list.length) % list.length;
      resetTransform();
      renderStage();
    }

    function renderStage() {
      const item = list[index];
      if (!item) return;
      const counter = list.length > 1 ? ` (${index + 1}/${list.length})` : '';
      titleEl.textContent = (item.alt || L('会话图像', 'Conversation image')) + counter;
      dimBadge.textContent = item.width && item.height ? `${item.width} × ${item.height}` : L('高清原图', 'HD');
      compareBtn.setAttribute('aria-pressed', String(compare));
      prevBtn.hidden = list.length < 2;
      nextBtn.hidden = list.length < 2;
      zoomOutBtn.disabled = compare;
      zoomResetBtn.disabled = compare;
      zoomInBtn.disabled = compare;

      if (compare && list.length >= 2) {
        singleWrap.hidden = true;
        compareWrap.hidden = false;
        const nextIdx = (index + 1) % list.length;
        const pair = [
          { item, idx: index },
          { item: list[nextIdx], idx: nextIdx },
        ];
        compareWrap.replaceChildren(...pair.map(({ item: p, idx: pi }) => {
          const pane = document.createElement('div');
          pane.className = 'prism-lb-compare-pane';
          const im = document.createElement('img');
          im.src = p.src;
          im.alt = p.alt || '';
          im.draggable = false;
          const cap = document.createElement('span');
          cap.className = 'prism-lb-compare-label';
          cap.textContent = `#${pi + 1} ${p.alt || ''}`.trim();
          pane.append(im, cap);
          return pane;
        }));
      } else {
        compareWrap.hidden = true;
        singleWrap.hidden = false;
        mainImg.src = item.src;
        mainImg.alt = item.alt || '';
        mainImg.onload = () => {
          if (mainImg.naturalWidth && mainImg.naturalHeight) {
            item.width = mainImg.naturalWidth;
            item.height = mainImg.naturalHeight;
            dimBadge.textContent = `${item.width} × ${item.height}`;
          }
        };
        applyTransform();
      }
      thumbs.forEach((b, i) => b.classList.toggle('is-active', i === index));
    }

    stage.addEventListener('wheel', event => {
      if (compare) return;
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.14 : 1 / 1.14;
      setZoom(scale * factor);
    }, { passive: false, signal: lbSig });

    mainImg.addEventListener('dblclick', event => {
      event.stopPropagation();
      if (scale > 1.05) resetTransform();
      else setZoom(2);
    }, { signal: lbSig });

    mainImg.addEventListener('pointerdown', event => {
      if (event.button !== 0 || compare) return;
      drag = { id: event.pointerId, sx: event.clientX, sy: event.clientY, ox: tx, oy: ty };
      mainImg.classList.add('is-dragging');
      mainImg.setPointerCapture?.(event.pointerId);
    }, { signal: lbSig });

    mainImg.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      tx = drag.ox + (event.clientX - drag.sx);
      ty = drag.oy + (event.clientY - drag.sy);
      applyTransform();
    }, { signal: lbSig });

    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      mainImg.addEventListener(ev, () => {
        drag = null;
        mainImg.classList.remove('is-dragging');
      }, { signal: lbSig });
    }

    stage.addEventListener('click', event => {
      if (event.target === stage || event.target === singleWrap) closeLightbox();
    }, { signal: lbSig });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeLightbox(); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
      else if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom(scale * 1.2); }
      else if (event.key === '-') { event.preventDefault(); setZoom(scale / 1.2); }
      else if (event.key === '0') { event.preventDefault(); resetTransform(); }
    }, { capture: true, signal: lbSig });

    root.append(header, stage, strip);
    document.body.append(root);
    activeLightbox = { root, abort: lbAbort };
    renderStage();
  }

  // Click delegation on conversation images
  document.addEventListener('click', event => {
    if (!isEnabled()) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const target = event.target;
    if (!(target instanceof HTMLImageElement)) return;
    if (!target.closest(FLOW_SEL)) return;
    if (!isEligibleImage(target)) return;
    event.preventDefault();
    event.stopPropagation();
    openLightbox(target);
  }, { capture: true, signal });

  const domObserver = new MutationObserver(records => {
    if (!isEnabled()) return;
    for (const r of records) {
      const t = r.target instanceof Element ? r.target : r.target.parentElement;
      if (!t || t.closest('#prism-dsh-lightbox, .prism-cf-bar')) continue;
      if (t.closest(FLOW_SEL) || [...r.addedNodes].some(n => n instanceof Element && (n.matches?.(FLOW_SEL) || n.querySelector?.(FLOW_SEL)))) {
        scheduleScan();
        return;
      }
    }
  });
  domObserver.observe(body, { childList: true, subtree: true });

  const attrObserver = new MutationObserver(() => scheduleScan());
  attrObserver.observe(body, { attributes: true, attributeFilter: ['data-prism-codex-flow'] });

  scheduleScan();

  window[KEY] = Object.freeze({
    openLightbox,
    closeLightbox,
    sync: scheduleScan,
    dispose() {
      lifecycle.abort();
      domObserver.disconnect();
      attrObserver.disconnect();
      if (scanFrame) window.cancelAnimationFrame(scanFrame);
      closeLightbox();
      clearAllFlowDecorations();
      delete window[KEY];
    },
  });
})();
