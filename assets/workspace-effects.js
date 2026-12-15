/* Obsidian Prism, Copyright (C) 2026 RMvdesi. SPDX-License-Identifier: GPL-3.0-only */
(() => {
  'use strict';
  const root = document.documentElement;
  const body = document.body;
  const PANE = '[data-conversation-content]';
  const INPUT = '[data-composer-input][contenteditable="true"]';
  const SIDEBAR = '[class*="_panelList"]';
  const NEXT = 'button[class*="_toBottom"]';
  const events = new AbortController();
  const hooks = { signal: events.signal };
  const focusDelay = 500;
  let config = {};
  let extra;
  let folded = true;
  let sidebar;
  let contextMenu;
  let started;
  let guard = { input: null, deadline: 0 };
  let lastInteraction = 0;
  let pending = false;

  function workspaceAttribute() {
    root.dataset.prismWorkspaceNav = config.sidebarRestyle && config.sidebarNavFold === 'on'
      ? folded ? 'folded' : 'expanded' : 'native';
  }
  function scan() {
    pending = false;
    const candidate = body.querySelector(SIDEBAR);
    if (sidebar !== candidate) {
      sidebar?.removeAttribute('data-prism-nav-group');
      extra?.remove();
      extra = null;
      sidebar = candidate;
    }
    if (!sidebar || config.sidebarNavFold !== 'on' || !config.sidebarRestyle) {
      extra?.remove();
      extra = null;
      return;
    }
    if (extra?.isConnected) return;
    sidebar.dataset.prismNavGroup = '';
    extra = document.createElement('button');
    extra.type = 'button';
    extra.className = 'prism-dsh-nav-fold';
    extra.textContent = '工作区导航';
    extra.setAttribute('aria-expanded', String(!folded));
    extra.addEventListener('click', () => {
      folded = !folded;
      extra.setAttribute('aria-expanded', String(!folded));
      workspaceAttribute();
    }, hooks);
    sidebar.before(extra);
  }
  function schedule() {
    if (pending) return;
    pending = true;
    window.requestAnimationFrame(scan);
  }
  function distantFocus(event) {
    const current = event.target;
    if (config.strictInputFocus !== 'on' || !guard.input?.isConnected || performance.now() > guard.deadline
      || performance.now() - lastInteraction < 125 || current === guard.input
      || !guard.input.closest(PANE)?.contains(current) || current.closest?.('button, input, select, textarea, [role="dialog"]')) return;
    if (current.matches?.('[tabindex="-1"], [data-focus-sentinel]')) {
      guard.input.focus({ preventScroll: true });
      guard.deadline = 0;
    }
  }
  function onPointer(e) {
    lastInteraction = performance.now();
    const target = e.target instanceof Element ? e.target : null;
    guard.input = target?.closest(INPUT) ?? null;
    guard.deadline = lastInteraction + focusDelay;
    closeContext();
  }
  function onInput(e) {
    if (e.target?.matches(INPUT)) {
      guard.input = e.target;
      lastInteraction = performance.now();
      guard.deadline = lastInteraction + focusDelay;
    }
  }
  function goBottom(e) {
    if (config.scrollBottomMotion !== 'instant') return;
    const target = e.target instanceof Element ? e.target.closest(NEXT) : null;
    const pane = target?.closest(PANE);
    const scroller = pane?.querySelector('[data-conversation-scroll]');
    if (!scroller) return;
    queueMicrotask(() => scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'instant' }));
  }
  function closeContext() {
    contextMenu?.remove();
    contextMenu = null;
  }
  function rightClick(e) {
    if (config.contextMenu !== true || e.defaultPrevented || !(e.target instanceof Element)
      || e.target.closest('a, button, input, textarea, [contenteditable], [role="dialog"]')) return;
    const pane = e.target.closest(PANE);
    const selection = window.getSelection();
    if (!pane || !selection || selection.isCollapsed || !pane.contains(selection.anchorNode) ||
      !pane.contains(selection.focusNode)) return;
    e.preventDefault();
    closeContext();
    const menu = document.createElement('div');
    menu.className = 'prism-dsh-local-menu';
    menu.role = 'menu';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.role = 'menuitem';
    copy.textContent = '复制选中文本';
    const chosen = selection.toString();
    copy.addEventListener('pointerdown', ev => ev.stopPropagation(), hooks);
    copy.addEventListener('click', () => {
      void navigator.clipboard.writeText(chosen).catch(() => {});
      closeContext();
    }, hooks);
    menu.append(copy);
    body.append(menu);
    menu.style.left = Math.min(e.clientX, innerWidth - menu.offsetWidth - 8) + 'px';
    menu.style.top = Math.min(e.clientY, innerHeight - menu.offsetHeight - 8) + 'px';
    copy.focus({ preventScroll: true });
    contextMenu = menu;
  }

  function sync(values) {
    config = values;
    workspaceAttribute();
    if (!started) {
      started = new MutationObserver(schedule);
      started.observe(body, { childList: true, subtree: true });
      document.addEventListener('pointerdown', onPointer, { capture: true, ...hooks });
      document.addEventListener('input', onInput, { capture: true, ...hooks });
      document.addEventListener('focusin', distantFocus, hooks);
      document.addEventListener('click', goBottom, hooks);
      document.addEventListener('contextmenu', rightClick, hooks);
      document.addEventListener('keydown', e => { if (e.key === 'Escape') closeContext(); }, hooks);
    }
    schedule();
  }
  function dispose() {
    events.abort();
    started?.disconnect();
    extra?.remove();
    sidebar?.removeAttribute('data-prism-nav-group');
    closeContext();
    root.removeAttribute('data-prism-workspace-nav');
    delete window.PrismDshWorkspace;
  }
  window.PrismDshWorkspace = Object.freeze({ sync, dispose });
})();
