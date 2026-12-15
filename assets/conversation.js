/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/blob/f7568ce/host-workbench-enhancer.js
 * SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-12-11: bind the original manual fold and outline behavior
 * to DeepSeek Harness Alpha 4's chat DOM and native scrollport.
 */
(() => {
  'use strict';
  const key = Symbol.for('obsidian-prism-dsh.conversation');
  const body = document.body;
  if (window[key] || !body) return;

  const viewportSelector = '[data-conversation-scroll]';
  const flowSelector = '[data-chat-flow]';
  const codeSelector = '.md-code-block';
  const turnSelector = '[data-chat-flow-kind="input-message"][data-chat-turn]';
  const controls = new Map();
  const dirty = new Set();
  const lifecycle = new AbortController();
  const listen = { signal: lifecycle.signal, passive: true };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let codeId = 0;
  let activeViewport = null;
  let outline = null;

  const foldEnabled = () => body.dataset.prismCodeFold === 'on';
  const outlineEnabled = () => body.dataset.prismTurnOutline === 'on';
  const zh = () => (document.documentElement.getAttribute('data-ag-cs-language') || document.documentElement.lang || navigator.language).startsWith('zh');
  const visible = node => Boolean(node && node.isConnected && node.getClientRects().length);

  function lineCount(content) {
    const code = content.querySelector('pre > code');
    if (!code) return 0;
    const lines = code.querySelectorAll(':scope > .line').length;
    if (lines) return lines;
    const value = code.textContent || '';
    const end = value.endsWith('\n') ? value.length - 1 : value.length;
    let count = end > 0 ? 1 : 0;
    for (let pos = value.indexOf('\n'); pos >= 0 && pos < end; pos = value.indexOf('\n', pos + 1)) count += 1;
    return count;
  }

  function setFoldLabel(state) {
    const folded = state.card.hasAttribute('data-prism-code-folded');
    const label = zh() ? `${folded ? '展开' : '折叠'} · ${state.lines} 行` : `${folded ? 'Expand' : 'Fold'} · ${state.lines} lines`;
    if (state.button.textContent !== label) state.button.textContent = label;
    state.button.setAttribute('aria-expanded', String(!folded));
  }

  function toggleFold(state) {
    const { card } = state;
    const folded = !card.hasAttribute('data-prism-code-folded');
    const viewport = card.closest(viewportSelector);
    const panel = viewport?.getBoundingClientRect();
    const align = folded && panel && card.getBoundingClientRect().top < panel.top;
    const previousAnchor = align ? viewport.style.getPropertyValue('overflow-anchor') : '';
    const priority = align ? viewport.style.getPropertyPriority('overflow-anchor') : '';
    if (align) viewport.style.setProperty('overflow-anchor', 'none');

    card.toggleAttribute('data-prism-code-folded', folded);
    setFoldLabel(state);
    if (align) {
      // Following upstream: if the sticky banner was already in the scrolled
      // past-top segment, bring the collapsed card back into the panel.
      const delta = card.getBoundingClientRect().top - panel.top - 12;
      viewport.scrollTo({ top: Math.max(0, viewport.scrollTop + delta), behavior: 'instant' });
      if (previousAnchor) viewport.style.setProperty('overflow-anchor', previousAnchor, priority);
      else viewport.style.removeProperty('overflow-anchor');
    }
  }

  function removeControl(card) {
    const state = controls.get(card);
    if (!state) return;
    state.button.remove();
    if (state.localId && state.content.id === state.localId) state.content.removeAttribute('id');
    card.removeAttribute('data-prism-code-folded');
    controls.delete(card);
  }

  function syncCode(card) {
    if (!card.isConnected || !card.closest(flowSelector)) return;
    const banner = card.querySelector(':scope > :first-child > [data-code-block-banner], :scope > [data-code-block-banner]');
    const content = card.querySelector(':scope > [data-code-block-content]');
    const count = content ? lineCount(content) : 0;
    if (!banner || count < 48) {
      removeControl(card);
      return;
    }
    let state = controls.get(card);
    if (state && (state.banner !== banner || state.content !== content || !state.button.isConnected)) {
      const priorFold = card.hasAttribute('data-prism-code-folded');
      removeControl(card);
      card.toggleAttribute('data-prism-code-folded', priorFold);
      state = null;
    }
    if (!state) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.prismCodeFoldButton = '';
      button.setAttribute('data-text-interaction-exclude', '');
      const localId = content.id ? '' : `prism-code-content-${++codeId}`;
      if (localId) content.id = localId;
      button.setAttribute('aria-controls', content.id);
      state = { card, banner, content, button, localId, lines: count };
      button.addEventListener('click', () => toggleFold(state));
      const actionGroup = banner.lastElementChild;
      (actionGroup?.tagName !== 'BUTTON' && actionGroup?.querySelector('button') ? actionGroup : banner).append(button);
      controls.set(card, state);
    }
    state.lines = count;
    setFoldLabel(state);
  }

  function collect(node) {
    if (!(node instanceof Element)) return;
    if (node.matches(codeSelector)) dirty.add(node);
    node.querySelectorAll(codeSelector).forEach(card => dirty.add(card));
  }

  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(flush);
  }

  function flush() {
    frame = 0;
    for (const card of controls.keys()) if (!card.isConnected || !foldEnabled()) removeControl(card);
    if (foldEnabled()) for (const card of dirty) syncCode(card);
    dirty.clear();
    syncOutline();
  }

  function nearbyTurns(viewport) {
    const known = new Map();
    for (const node of viewport.querySelectorAll(turnSelector)) {
      const turn = Number(node.dataset.chatTurn);
      if (Number.isSafeInteger(turn) && turn > 0 && !known.has(turn)) known.set(turn, node);
    }
    return known;
  }

  function makeOutline() {
    const root = document.createElement('details');
    root.dataset.prismTurnOutlineUi = '';
    const title = document.createElement('summary');
    const panel = document.createElement('div');
    panel.dataset.prismTurnOutlinePanel = '';
    const search = document.createElement('input');
    search.type = 'search';
    search.inputMode = 'numeric';
    search.dataset.prismTurnSearch = '';
    const list = document.createElement('div');
    list.dataset.prismTurnList = '';
    panel.append(search, list);
    root.append(title, panel);
    const expanded = new MutationObserver(() => { if (root.open) renderTurns(); });
    expanded.observe(root, { attributes: true, attributeFilter: ['open'] });
    search.addEventListener('input', renderTurns);
    root.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        root.open = false;
        title.focus();
      } else if (event.target === search && event.key === 'Enter') {
        event.preventDefault();
        list.querySelector('button')?.click();
      }
    });
    body.append(root);
    return { root, title, search, list, expanded, viewport: null, turns: new Map(), signature: '', active: 0 };
  }

  function removeOutline() {
    outline?.expanded.disconnect();
    outline?.root.remove();
    outline = null;
  }

  function clearCodeControls() {
    for (const card of [...controls.keys()]) removeControl(card);
    // A host rerender can move or replace the marked banner before the next
    // scheduled scan. Clear any remaining owned presentation markers on exit.
    body.querySelectorAll('[data-prism-code-fold-button]').forEach(button => button.remove());
    body.querySelectorAll('[data-prism-code-folded]').forEach(card => card.removeAttribute('data-prism-code-folded'));
  }

  function syncOutline() {
    if (!outlineEnabled()) { removeOutline(); return; }
    const viewport = visible(activeViewport) ? activeViewport : [...body.querySelectorAll(viewportSelector)].find(visible);
    const turns = viewport ? nearbyTurns(viewport) : new Map();
    if (turns.size < 2) { removeOutline(); return; }
    if (!outline) outline = makeOutline();
    if (outline.viewport !== viewport) {
      outline.root.open = false;
      outline.search.value = '';
    }
    const rect = viewport.getBoundingClientRect();
    outline.viewport = viewport;
    outline.turns = turns;
    outline.root.style.setProperty('--prism-outline-right', `${Math.max(10, window.innerWidth - rect.right + 10)}px`);
    outline.root.style.setProperty('--prism-outline-top', `${Math.max(50, rect.top + 10)}px`);
    outline.title.textContent = zh() ? `对话目录 · ${turns.size}` : `Turns · ${turns.size}`;
    outline.search.placeholder = zh() ? '查找轮次' : 'Find a turn';
    outline.search.setAttribute('aria-label', outline.search.placeholder);
    if (outline.root.open || !outline.signature) renderTurns();
  }

  function renderTurns() {
    if (!outline?.viewport?.isConnected) return;
    const { viewport, turns, search, list } = outline;
    const rect = viewport.getBoundingClientRect();
    const line = rect.top + Math.min(160, rect.height * .34);
    let active = turns.keys().next().value;
    for (const [turn, node] of turns) {
      if (node.getBoundingClientRect().top > line) break;
      active = turn;
    }
    const query = search.value.trim();
    const visibleTurns = [...turns.keys()].filter(turn => !query || String(turn).includes(query));
    const signature = `${zh()}|${visibleTurns.join(',')}`;
    if (signature !== outline.signature) {
      outline.signature = signature;
      list.replaceChildren(...visibleTurns.map(turn => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.prismTurnTarget = String(turn);
        b.textContent = zh() ? `第 ${turn} 轮` : `Turn ${turn}`;
        b.addEventListener('click', () => {
          const current = outline?.turns.get(turn);
          const viewer = outline?.viewport;
          if (!current?.isConnected || !viewer) return;
          const smooth = !reduced.matches && body.dataset.prismMotion !== 'off';
          const delta = current.getBoundingClientRect().top - viewer.getBoundingClientRect().top - 12;
          viewer.scrollTo({ top: Math.max(0, viewer.scrollTop + delta), behavior: smooth ? 'smooth' : 'instant' });
          outline.root.open = false;
          outline.title.focus({ preventScroll: true });
        });
        return b;
      }));
    }
    if (outline.active !== active || list.querySelector('[aria-current="true"]') === null) {
      outline.active = active;
      for (const b of list.children) b.setAttribute('aria-current', String(b.dataset.prismTurnTarget === String(active)));
    }
  }

  const structure = new MutationObserver(records => {
    let changed = false;
    for (const entry of records) {
      const target = entry.target instanceof Element ? entry.target : entry.target.parentElement;
      if (!target || outline?.root.contains(target) || target.closest('[data-prism-code-fold-button]')) continue;
      if (foldEnabled()) {
        const current = target.closest(codeSelector);
        if (current) dirty.add(current);
        for (const node of entry.addedNodes) collect(node);
      }
      if (dirty.size || entry.removedNodes.length || (outlineEnabled() && entry.type === 'childList')) changed = true;
    }
    if (changed) schedule();
  });

  function configure() {
    structure.disconnect();
    if (foldEnabled() || outlineEnabled()) {
      structure.observe(body, { subtree: true, childList: true, characterData: foldEnabled() });
    }
    if (foldEnabled()) body.querySelectorAll(`${flowSelector} ${codeSelector}`).forEach(card => dirty.add(card));
    else clearCodeControls();
    if (!outlineEnabled()) removeOutline();
    if (frame) window.cancelAnimationFrame(frame);
    flush();
  }

  const settings = new MutationObserver(configure);
  settings.observe(body, { attributes: true, attributeFilter: ['data-prism-code-fold', 'data-prism-turn-outline'] });
  document.addEventListener('focusin', event => {
    const viewport = event.target instanceof Element ? event.target.closest(viewportSelector) : null;
    if (outlineEnabled() && viewport && viewport !== activeViewport) { activeViewport = viewport; schedule(); }
  }, listen);
  document.addEventListener('scroll', event => {
    if (event.target === outline?.viewport && outline?.root.open) renderTurns();
  }, { ...listen, capture: true });
  document.addEventListener('pointerdown', event => {
    if (outline?.root.open && !outline.root.contains(event.target)) outline.root.open = false;
  }, listen);
  window.addEventListener('resize', () => { if (outlineEnabled()) schedule(); }, listen);
  window[key] = { dispose() {
    lifecycle.abort();
    structure.disconnect();
    settings.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
    clearCodeControls();
    dirty.clear();
    removeOutline();
    body.querySelectorAll('[data-prism-turn-outline-ui]').forEach(root => root.remove());
    delete window[key];
  } };
  configure();
})();
