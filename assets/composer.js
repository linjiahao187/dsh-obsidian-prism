/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/tree/v1.0.9
 * SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-12-11: adapt the original pointer rim and smooth-caret
 * behavior to the DeepSeek Harness Alpha composer. Presentation only.
 */

(() => {
  'use strict';

  const installKey = Symbol.for('prism-harness.composer-motion');
  if (window[installKey] || !document.body) return;

  // These are published input-surface DOM markers in dsh-v0.2.3-alpha.4.
  const cardSelector = '[data-composer-card]';
  const editorSelector = '[data-composer-input][contenteditable="true"]';
  const root = document.documentElement;
  const body = document.body;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const forcedColors = window.matchMedia('(forced-colors: active)');
  const finePointer = window.matchMedia('(any-hover: hover) and (any-pointer: fine)');
  const events = new AbortController();
  const passive = { passive: true, signal: events.signal };

  let editor = null;
  let marker = null;
  let previousCaret = null;
  let hoverCard = null;
  let pointer = null;
  let frame = 0;
  let idleTimer = 0;

  const geometry = new ResizeObserver(schedule);
  const editingState = new MutationObserver(() => {
    if (editor?.hasAttribute('data-composer-composing')) hideCaret();
    else schedule();
  });

  function motionAllowed() {
    return body.dataset.prismComposer !== 'off' && body.dataset.prismMotion !== 'off'
      && !document.hidden && !reduceMotion.matches && !forcedColors.matches;
  }

  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(update);
  }

  function update() {
    frame = 0;
    updatePointer();
    updateCaret();
  }

  function clearHover() {
    if (!hoverCard) return;
    hoverCard.removeAttribute('data-prism-composer-hover');
    hoverCard.style.removeProperty('--prism-composer-pointer-x');
    hoverCard.style.removeProperty('--prism-composer-pointer-y');
    hoverCard = null;
  }

  function queuePointer(event) {
    const card = event.target instanceof Element ? event.target.closest(cardSelector) : null;
    if (!card || (event.pointerType !== 'mouse' && event.pointerType !== 'pen')) return;
    if (!motionAllowed() || !finePointer.matches) return;
    pointer = { card, x: event.clientX, y: event.clientY };
    schedule();
  }

  function leavePointer(event) {
    const card = event.target instanceof Element ? event.target.closest(cardSelector) : null;
    if (!card || (event.relatedTarget instanceof Node && card.contains(event.relatedTarget))) return;
    if (pointer?.card === card) pointer = null;
    if (hoverCard === card) clearHover();
  }

  function updatePointer() {
    if (!pointer) return;
    const { card, x, y } = pointer;
    pointer = null;
    if (!motionAllowed() || !finePointer.matches || !card.isConnected) {
      clearHover();
      return;
    }
    const rect = card.getBoundingClientRect();
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
      clearHover();
      return;
    }
    if (card !== hoverCard) clearHover();
    hoverCard = card;
    card.style.setProperty('--prism-composer-pointer-x', `${Math.round(x - rect.left)}px`);
    card.style.setProperty('--prism-composer-pointer-y', `${Math.round(y - rect.top)}px`);
    if (!card.hasAttribute('data-prism-composer-hover')) card.setAttribute('data-prism-composer-hover', '');
  }

  function hideCaret() {
    clearTimeout(idleTimer);
    idleTimer = 0;
    previousCaret = null;
    if (editor?.hasAttribute('data-prism-drawn-caret')) editor.removeAttribute('data-prism-drawn-caret');
    if (marker) {
      if (!marker.hidden) marker.hidden = true;
      marker.removeAttribute('data-prism-caret-idle');
    }
  }

  function useEditor(next) {
    if (next === editor) return;
    hideCaret();
    geometry.disconnect();
    editingState.disconnect();
    editor = next;
    if (!editor) return;
    geometry.observe(editor);
    const scrollport = editor.closest('[data-input-scroll]');
    if (scrollport) geometry.observe(scrollport);
    editingState.observe(editor, {
      attributes: true,
      attributeFilter: ['aria-disabled', 'contenteditable', 'data-composer-composing'],
    });
  }

  function updateCaret() {
    if (body.dataset.prismComposer === 'off') {
      useEditor(null);
      hideCaret();
      return;
    }
    const active = document.activeElement;
    const current = active instanceof Element && active.closest(cardSelector)
      ? active.closest(editorSelector)
      : null;
    useEditor(current);

    if (!motionAllowed() || body.dataset.prismCaretEnabled === 'false' || !finePointer.matches || !editor || !document.hasFocus()
      || editor.hasAttribute('data-composer-composing') || editor.getAttribute('aria-disabled') === 'true') {
      hideCaret();
      return;
    }

    // Selection is used only for the collapsed caret's rectangle. No extraction
    // of text, key data, input values, or selection offsets is needed.
    const selection = document.getSelection();
    if (!selection?.isCollapsed || selection.rangeCount !== 1 || !editor.contains(selection.focusNode)) {
      hideCaret();
      return;
    }
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    const limits = (editor.closest('[data-input-scroll]') || editor).getBoundingClientRect();
    if (!Number.isFinite(rect.x) || rect.height < 8 || rect.height > 65
      || rect.left < Math.max(0, limits.left) - 1 || rect.left > Math.min(window.innerWidth, limits.right) + 1
      || rect.top < Math.max(0, limits.top) - 1 || rect.bottom > Math.min(window.innerHeight, limits.bottom) + 1) {
      hideCaret();
      return;
    }

    const dpr = window.devicePixelRatio || 1;
    const x = Math.round(rect.x * dpr) / dpr;
    const y = Math.round((rect.y + 1) * dpr) / dpr;
    const height = Math.max(8, Math.round(rect.height - 2));
    if (previousCaret?.x === x && previousCaret.y === y && previousCaret.height === height) return;

    if (!marker) {
      marker = document.createElement('span');
      marker.setAttribute('data-prism-composer-caret', '');
      marker.setAttribute('aria-hidden', 'true');
      body.append(marker);
    }
    // Reposition immediately for line jumps and scroll; interpolate only short
    // same-line moves so we don't sweep through unrelated words or controls.
    marker.toggleAttribute('data-prism-caret-jump', !previousCaret
      || Math.abs(x - previousCaret.x) > 80 || Math.abs(y - previousCaret.y) > 3);
    marker.removeAttribute('data-prism-caret-idle');
    marker.style.height = `${height}px`;
    marker.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    marker.hidden = false;
    if (!editor.hasAttribute('data-prism-drawn-caret')) editor.setAttribute('data-prism-drawn-caret', '');
    previousCaret = { x, y, height };

    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => marker?.setAttribute('data-prism-caret-idle', ''), 440);
  }

  function deactivate() {
    pointer = null;
    clearHover();
    hideCaret();
  }

  function updateMode() {
    root.toggleAttribute('data-prism-composer-motion', body.dataset.prismComposer !== 'off');
    if (!motionAllowed() || !finePointer.matches) deactivate();
    schedule();
  }

  const appearance = new MutationObserver(updateMode);
  appearance.observe(body, { attributes: true,
    attributeFilter: ['data-prism-composer', 'data-prism-motion', 'data-prism-caret-enabled'] });
  document.addEventListener('pointermove', queuePointer, passive);
  document.addEventListener('pointerout', leavePointer, passive);
  document.addEventListener('pointercancel', deactivate, passive);
  document.addEventListener('selectionchange', schedule, passive);
  document.addEventListener('focusin', schedule, passive);
  document.addEventListener('focusout', schedule, passive);
  document.addEventListener('scroll', schedule, { ...passive, capture: true });
  document.addEventListener('visibilitychange', updateMode, passive);
  window.addEventListener('blur', deactivate, passive);
  window.addEventListener('focus', schedule, passive);
  window.addEventListener('resize', schedule, passive);
  for (const preference of [reduceMotion, forcedColors, finePointer]) {
    preference.addEventListener('change', updateMode, passive);
  }
  const dispose = () => {
    events.abort();
    appearance.disconnect();
    geometry.disconnect();
    editingState.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
    deactivate();
    marker?.remove();
    root.removeAttribute('data-prism-composer-motion');
    delete window[installKey];
  };
  window[installKey] = { dispose };
  updateMode();
})();
