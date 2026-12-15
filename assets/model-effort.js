/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/blob/f7568ce/vendor/effort-slider/upstream-client.js
 * SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-12-11: use the native DeepSeek Harness model options slot.
 */
(() => {
  'use strict';
  if (window.PrismDshEffort) return;
  const slot = 'conversation.input.model.options';
  const hiddenOffProviders = new Set(['deepseek-account', 'deepseek-official']);
  const emptyStore = { subscribe: () => () => {}, getSnapshot: () => null };
  const noop = () => {};
  let getSettings = () => ({});
  let saveSettings = noop;
  let active = false;

  const keyOf = (provider, model) => JSON.stringify([provider, model]);
  const sameModel = (a, b) => a?.provider === b?.provider && a?.model === b?.model;
  const levelList = (provider, model) => {
    const reasoning = model?.reasoning;
    if (!Array.isArray(reasoning?.efforts)) return [];
    const available = new Map();
    for (const level of reasoning.efforts) {
      const id = level?.id;
      if (typeof id !== 'string' || !id || available.has(id)) continue;
      if (id === 'off' && hiddenOffProviders.has(provider) && reasoning.defaultEffort !== id) continue;
      available.set(id, { id, name: level.name || id });
    }
    return [...available.values()];
  };

  function remembered(provider, model) {
    if (!active || getSettings().effortMemory === 'off' || !model?.id) return undefined;
    const effort = getSettings().effortEntries?.[keyOf(provider, model.id)];
    return levelList(provider, model).some(level => level.id === effort) ? effort : undefined;
  }

  async function remember(provider, model, effort) {
    if (!active || getSettings().effortMemory === 'off' || !model?.id) return;
    if (effort != null && !levelList(provider, model).some(level => level.id === effort)) return;
    const entries = { ...getSettings().effortEntries };
    const key = keyOf(provider, model.id);
    if (entries[key] === effort || (effort == null && !Object.hasOwn(entries, key))) return;
    if (effort == null) delete entries[key];
    else entries[key] = effort;
    await saveSettings({ effortEntries: entries }, { rerender: false, presentation: false });
  }

  function register(ctx, React, getConfig, save) {
    if (active) return;
    active = true;
    getSettings = getConfig;
    saveSettings = save;
    const h = React.createElement;
    const getMode = () => active ? getSettings().effortSliderModule ?? 'auto' : 'off';
    const subscribeMode = listener => window.__agPrismDockStore?.subscribe(listener) || noop;

    function EffortOptions({ directory, selectable, locked, reportFailure }) {
      const store = directory?.store || emptyStore;
      const snapshot = React.useSyncExternalStore(listener => store.subscribe(listener), () => store.getSnapshot());
      const mode = React.useSyncExternalStore(subscribeMode, getMode);
      const [draft, setDraft] = React.useState(null);
      const dragging = React.useRef(false);
      const committing = React.useRef(false);
      const current = snapshot?.current;
      const provider = snapshot?.groups?.find(group => group.id === current?.provider);
      const model = provider?.models?.find(option => option.id === current?.model);
      const lang = document.documentElement.getAttribute('data-ag-cs-language') || document.documentElement.lang;
      const L = (zh, en) => lang.startsWith('zh') ? zh : en;
      const steps = levelList(current?.provider, model);
      const initial = model?.reasoning?.defaultEffort;
      if (steps.length && initial === undefined) steps.unshift({ id: null, name: L('提供方默认', 'Provider default') });
      const applied = current?.reasoningEffort ?? initial ?? null;
      const selected = steps.findIndex(level => level.id === applied);
      const signature = current ? keyOf(current.provider, current.model) : '';
      const cursor = draft?.signature === signature ? draft.index : selected;
      const stored = remembered(current?.provider, model);
      const savedIndex = steps.findIndex(level => level.id === stored);
      const busy = locked || snapshot?.pending != null || snapshot?.status === 'selecting';
      if (!directory || !selectable() || mode === 'off' || !model || steps.length < 2 || selected < 0 ||
          (!busy && snapshot?.status !== 'ready')) return null;

      const disabled = Boolean(busy || committing.current);
      const index = Math.max(0, Math.min(steps.length - 1, cursor));
      const ratio = index / (steps.length - 1);
      const rangeValue = event => Number(event.currentTarget.value);
      const label = L('棱镜推理强度', 'Prism reasoning effort');
      function preview(next) { setDraft({ signature, index: next }); }
      function fail() { reportFailure?.(L('无法切换推理强度', 'Could not change reasoning effort')); }
      async function commit(next) {
        const level = steps[next];
        const latest = store.getSnapshot();
        setDraft(null);
        if (!active || getMode() === 'off' || !level || next === selected || disabled || !selectable() ||
            !sameModel(latest?.current, current) || latest?.status !== 'ready' || latest?.pending != null) return;
        committing.current = true;
        try {
          const result = await directory.select({ provider: current.provider, model: current.model,
            ...(level.id === null ? {} : { reasoningEffort: level.id }) });
          if (!result?.ok) { fail(); return; }
          if (sameModel(store.getSnapshot()?.current, current)) await remember(current.provider, model, level.id);
        } catch { fail(); }
        finally { committing.current = false; }
      }
      function endDrag(event) {
        if (!dragging.current) return;
        dragging.current = false;
        void commit(rangeValue(event));
      }
      function onKeyDown(event) {
        const movement = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 2, PageDown: -2 };
        if (!Object.hasOwn(movement, event.key) && event.key !== 'Home' && event.key !== 'End') return;
        event.preventDefault();
        event.stopPropagation();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? steps.length - 1
          : Math.max(0, Math.min(steps.length - 1, index + movement[event.key]));
        void commit(next);
      }

      return h('section', { className: 'prism-effort', 'aria-label': label,
        style: { '--prism-effort-percent': `${ratio * 100}%`, '--prism-effort-energy': ratio.toFixed(3) },
        'data-prism-effort-locked': disabled ? '' : undefined },
      h('div', { className: 'prism-effort-caption' },
        h('span', null, label), h('output', null, steps[index].name)),
      h('div', { className: 'prism-effort-slider' },
        h('span', { className: 'prism-effort-rail', 'aria-hidden': true },
          h('span', { className: 'prism-effort-fill' }),
          steps.map((level, i) => h('span', { key: level.id ?? 'provider-default', className: 'prism-effort-tick',
            style: { left: `${i / (steps.length - 1) * 100}%` }, 'data-reached': i <= index ? '' : undefined })),
          h('span', { className: 'prism-effort-crystal' })),
        h('input', { type: 'range', 'aria-label': label, 'aria-valuetext': steps[index].name,
          min: 0, max: steps.length - 1, value: index, step: 1, disabled,
          onKeyDown, onPointerDown(event) {
            dragging.current = true;
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }, onPointerUp: endDrag, onLostPointerCapture: endDrag,
          onPointerCancel() { dragging.current = false; setDraft(null); },
          onChange(event) {
            const next = rangeValue(event);
            if (dragging.current) preview(next);
            else void commit(next);
          } })),
      savedIndex >= 0 && savedIndex !== selected ? h('button', { type: 'button', role: 'menuitem',
        className: 'prism-effort-restore', disabled, onClick: () => void commit(savedIndex) },
      L(`恢复已记忆档位 · ${steps[savedIndex].name}`, `Restore saved effort · ${steps[savedIndex].name}`)) : null);
    }

    ctx.inject(['slots', 'modelDirectories', 'sessions'], scope => {
      scope.slots.inject(slot, () => scope.slots.register({ name: slot, id: 'obsidian-prism-effort', order: 35,
        inject: sessionId => {
          const selectable = () => {
            const address = scope.sessions.subagentAddress(sessionId);
            return address === undefined || address.mode === 'continuable';
          };
          return { directory: selectable() ? scope.modelDirectories.directoryFor(sessionId) : null, selectable };
        },
      }, EffortOptions));
    });
  }

  function dispose() {
    active = false;
    getSettings = () => ({});
    saveSettings = noop;
    delete window.PrismDshEffort;
  }

  window.PrismDshEffort = Object.freeze({ register, remembered, remember, dispose });
})();
