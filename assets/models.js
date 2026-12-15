/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/tree/v1.0.9
 * SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-12-11: open the original picker from the stock DSH model button.
 * Modified 2026-12-14: bind the Prism keycap and effort tint to the native selection.
 * Single click opens the anchored AGY list. Hold to invoke the periodic picker.
 */

(() => {
  'use strict';

  if (window.PrismDshModels || !document.body || !window.PrismDshElements) return;
  const visual = window.__agPeriodic2dView;
  const styles = window.__agPeriodic2dStyle;
  if (!visual || !styles) return;
  const body = document.body;
  const elements = window.PrismDshElements;
  const byNumber = new Map(elements.map(element => [element.z, element]));
  const prominent = [1, 6, 10, 18];
  const order = [...prominent, ...elements.map(element => element.z).filter(z => !prominent.includes(z))];
  const namedKeys = new Map(prominent.map(z => [byNumber.get(z).name.toLowerCase(), z]));
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const composerSlot = 'conversation.input.right';
  const nativeSlot = '[data-slot="conversation.input.model"]';
  const composerSelector = '[data-composer-card]';
  const nativeTrigger = `${nativeSlot} button[aria-haspopup="menu"]`;
  const nativeOffHidden = new Set(['deepseek-official', 'deepseek-account']);
  const defaultEffort = '__dsh-provider-default__';
  const passNative = new WeakSet();
  const cardDisposers = new Set();
  const enabled = () => ['standard', 'keyboard3d'].includes(body.dataset.prismModelPicker);
  const locale = () => document.documentElement.dataset.agCsLanguage || document.documentElement.lang || 'zh-CN';
  const L = (zh, en) => locale().startsWith('zh') ? zh : en;
  let closeOpen = null;
  let registered = false;

  const nativeLocked = trigger => trigger.disabled || trigger.getAttribute('aria-busy') === 'true';
  function openNative(trigger) {
    if (!trigger.isConnected || nativeLocked(trigger)) return;
    passNative.add(trigger);
    try { trigger.click(); } finally { passNative.delete(trigger); }
  }

  function choicesOf(choice) {
    const reasoning = choice?.model.reasoning;
    if (!Array.isArray(reasoning?.efforts) || !reasoning.efforts.length) return [];
    const labels = new Map();
    for (const level of reasoning.efforts) {
      if (typeof level.id !== 'string' || !level.id || labels.has(level.id)) continue;
      if (level.id === 'off' && nativeOffHidden.has(choice.provider) && reasoning.defaultEffort !== 'off') continue;
      labels.set(level.id, { effort: level.id, label: level.name || level.id });
    }
    if (reasoning.defaultEffort === undefined && labels.size) labels.set(defaultEffort,
      { effort: defaultEffort, label: L('提供方默认', 'Provider default') });
    return [...labels.values()];
  }

  const isCurrent = (choice, current) => choice.provider === current?.provider && choice.model.id === current?.model;

  // Allocate before filtering, so search, the keyboard and the collapsed chip agree.
  function modelSeats(state, query = '') {
    const rows = (state.groups ?? []).flatMap(group => group.models.map(model => ({
      provider: group.id, providerName: group.name ?? group.id, model,
    })));
    const reserved = new Set();
    for (const row of rows) {
      const words = `${row.model.name} ${row.model.id}`.toLowerCase().split(/[^a-z0-9]+/);
      const key = namedKeys.get(words.find(word => namedKeys.has(word)));
      if (key && !reserved.has(key)) {
        row.z = key;
        reserved.add(key);
      }
    }
    const free = order.filter(z => !reserved.has(z));
    let next = 0;
    for (const row of rows) row.z ??= free[next++];
    // Keep the selected model visible even with more models than physical keys.
    const active = rows.find(row => isCurrent(row, state.current));
    if (active && !active.z) {
      const last = free.at(-1);
      rows.find(row => row.z === last).z = undefined;
      active.z = last;
    }
    const visible = query ? rows.filter(({ model, providerName }) =>
      `${model.name} ${providerName}`.toLocaleLowerCase().includes(query)) : rows;
    const seats = new Map(visible.filter(row => row.z).map(row => [row.z, row]));
    if (query && visible.length > seats.size) {
      const overflow = visible.filter(row => !row.z);
      let i = 0;
      for (const z of order) {
        if (i === overflow.length) break;
        if (!seats.has(z)) seats.set(z, overflow[i++]);
      }
    }
    return { active, seats, count: visible.length };
  }

  // Only the decorative keycap is ours. DSH owns the label, loading indicator,
  // accessibility text, effort names and all selection actions.
  function bindModelPill(card, directory) {
    let button = null;
    const badge = document.createElement('span');
    badge.className = 'ag-pp-mini-keycap';
    badge.setAttribute('aria-hidden', 'true');
    const number = document.createElement('span');
    number.className = 'ag-pp-mk-z';
    const symbol = document.createElement('span');
    symbol.className = 'ag-pp-mk-sym';
    badge.append(number, symbol);

    function reset() {
      badge.remove();
      if (!button) return;
      delete button.dataset.prismModelPill;
      delete button.dataset.prismElement;
      button.style.removeProperty('--prism-effort-color');
      button = null;
    }

    function sync() {
      const target = enabled() ? card.querySelector(`${nativeSlot} button:is([aria-haspopup="menu"], [aria-haspopup="dialog"])`) : null;
      if (button !== target) { reset(); button = target; }
      if (!button) return;
      const state = directory.store.getSnapshot();
      const { active } = modelSeats(state);
      const element = byNumber.get(active?.z);
      const label = button.querySelector(':scope > [class*="triggerLabel"]');
      button.dataset.prismModelPill = /claude/i.test(active?.model.name ?? '') ? 'claude' : 'standard';
      if (element && label) {
        const key = element.numLabel + element.symbol;
        if (button.dataset.prismElement !== key) {
          button.dataset.prismElement = key;
          badge.dataset.z = String(element.z);
          number.textContent = element.numLabel;
          symbol.textContent = element.symbol;
        }
        if (badge.nextSibling !== label) label.before(badge);
      } else {
        delete button.dataset.prismElement;
        badge.remove();
      }
      const effort = state.current?.reasoningEffort ?? active?.model.reasoning?.defaultEffort;
      const levels = choicesOf(active).filter(level => ![defaultEffort, 'off', 'disabled', 'none'].includes(level.effort));
      const index = levels.findIndex(level => level.effort === effort);
      if (index >= 0 && levels.length > 1) {
        const mix = index * 100 / (levels.length - 1);
        button.style.setProperty('--prism-effort-color', `color-mix(in srgb, var(--pill-low), var(--pill-high) ${mix}%)`);
      } else button.style.removeProperty('--prism-effort-color');
    }

    const unsubscribe = directory.store.subscribe(sync);
    const changes = new MutationObserver(records => {
      // A card can mount before its model slot, or replace that slot on resume.
      if (records.some(record => record.target === body) || (enabled() && (!button || !card.contains(button) ||
          records.some(record => record.target === button)))) sync();
    });
    changes.observe(card, { childList: true, subtree: true });
    changes.observe(body, { attributes: true, attributeFilter: ['data-prism-model-picker'] });
    sync();
    return () => { changes.disconnect(); unsubscribe(); reset(); };
  }

  function open(directory, anchor, isModelSelectable, team) {
    if (!enabled() || !directory || nativeLocked(anchor)) return false;
    closeOpen?.();
    const monitor = new AbortController();
    const listener = { signal: monitor.signal };
    const dialog = document.createElement('dialog');
    dialog.className = 'prism-dsh-models';
    dialog.setAttribute('aria-label', L('元素周期表模型选择器', 'Periodic model picker'));
    const filters = document.createElement('div');
    filters.className = 'prism-dsh-models-filter';
    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = L('按模型或提供方筛选', 'Filter models or providers');
    search.setAttribute('aria-label', L('筛选会话模型', 'Filter session models'));
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    const native = document.createElement('button');
    native.type = 'button';
    native.className = 'prism-dsh-models-native';
    native.textContent = L('原生菜单', 'Native menu');
    native.title = L('打开 Harness 原生模型菜单（⌥↓）', 'Open Harness model menu (Alt+↓)');
    const chassis = document.createElement('div');
    chassis.className = 'prism-dsh-models-chassis';
    filters.append(search, status, native);
    dialog.append(filters, chassis);
    team?.mount(native, anchor, monitor.signal);

    let hovering = null;
    let results = new Map();
    let dead = false;
    let failure = '';
    let pending = false;
    let keyboard = null;
    let statsUi = null;
    const picker = visual.createPeriodic2dView({
      doc: document,
      root: window,
      catalog: { ELEMENTS_90: elements, SLOT_BY_Z: byNumber },
      styleApi: styles,
      callbacks: {
        onElementHover(z) { hovering = z; update(); },
        onHoverClear() { hovering = null; update(); },
        onElementClick(z) { void choose(z); },
        onEffortClick(effort) { void choose(results.has(hovering) ? hovering : activeNumber(), effort); },
        onClose: close,
      },
    });
    picker.rootEl.setAttribute('data-in-flow', '1');
    picker.rootEl.setAttribute('data-open', '1');
    chassis.append(picker.rootEl);

    function showNative() { close(); openNative(anchor); }
    native.addEventListener('click', showNative, listener);
    dialog.addEventListener('keydown', event => {
      if (event.target.closest('.prism-team-confirm')) return;
      if (event.key !== 'ArrowDown' || !event.altKey || event.isComposing) return;
      event.preventDefault();
      showNative();
    }, listener);

    function activeNumber() {
      const { current } = directory.store.getSnapshot();
      for (const [z, choice] of results) {
        if (isCurrent(choice, current)) return z;
      }
      return null;
    }

    function update() {
      if (dead) return;
      if (!enabled() || !anchor.isConnected || anchor.disabled || !isModelSelectable()) return close();
      const state = directory.store.getSnapshot();
      const query = search.value.trim().toLocaleLowerCase();
      const { seats, count } = modelSeats(state, query);
      results = seats;
      const palette = body.dataset.prismPalette;
      const kit = { obsidian: 'obsidian-dark', warm: 'warm-dark', crystal: 'crystal-light', alabaster: 'alabaster-light' }[palette]
        ?? (document.documentElement.dataset.prismScheme === 'light' ? 'crystal-light' : 'obsidian-dark');
      const busy = pending || state.pending != null || state.status === 'selecting';
      const selected = activeNumber();
      const view = {
        lang: locale(),
        profile: {
          id: kit, theme: kit.endsWith('-light') ? 'light' : 'dark',
          accent: body.dataset.prismAccent || 'follow',
          corners: body.dataset.prismCorner || 'balanced',
        },
        motionTier: body.dataset.prismMotion || (media.matches ? 'off' : 'standard'),
        compactTier: dialog.clientWidth < 520 ? 'xs' : dialog.clientWidth < 850 ? 'narrow' : 'wide',
        shortViewport: innerHeight < 510,
        hoveredZ: results.has(hovering) ? hovering : null,
        selectedZ: selected,
        hoveredAuxIndex: null,
        selectedAuxIndex: null,
        availableByZ: new Map([...results].map(([z, choice]) => [z, {
          baseName: choice.model.name, name: choice.model.name, symbol: byNumber.get(z).symbol,
          levels: choicesOf(choice),
        }])),
        effectiveAuxAll: [],
        getEffortForZ(z) {
          const choice = results.get(z);
          if (!choice?.model.reasoning) return undefined;
          return (z === selected ? state.current?.reasoningEffort : window.PrismDshEffort?.remembered(choice.provider, choice.model))
            ?? choice.model.reasoning.defaultEffort ?? defaultEffort;
        },
      };
      picker.sync(view);
      if (body.dataset.prismModelPicker === 'keyboard3d' && !keyboard) {
        keyboard = window.PrismDshKeyboard?.create({ container: chassis, before: picker.rootEl, slots: elements,
          onHover(z) { if (z !== hovering) { hovering = z; update(); } }, onSelect: choose,
          onEffort(effort) { void choose(results.has(hovering) ? hovering : activeNumber(), effort); } });
      } else if (body.dataset.prismModelPicker !== 'keyboard3d' && keyboard) {
        keyboard.dispose();
        keyboard = null;
      }
      const key = results.has(hovering) ? hovering : selected;
      const model = results.get(key);
      const element = byNumber.get(key);
      keyboard?.sync({ ...view, busy, targetFps: body.dataset.prismFps,
        deckInfo: { z: element?.z, symbol: element?.symbol || 'DSH', numLabel: element?.numLabel || '–',
          title: model?.model.name ?? 'DeepSeek Harness', subtitle: model?.providerName ?? '',
          mass: element?.mass, isAvailable: Boolean(model), unreleasedText: L('请从点亮的键选择模型', 'Select a lit model key'),
          effortTitle: L('推理强度', 'Reasoning effort'), activeEffort: view.getEffortForZ(key),
          levels: choicesOf(model).map(level => ({ ...level, active: level.effort === view.getEffortForZ(key) })) } });
      for (const [z, cell] of picker.cellByZ) {
        const choice = results.get(z);
        cell.disabled = !choice || busy;
        if (choice) {
          const label = `${choice.providerName} · ${choice.model.name}`;
          cell.title = label;
          cell.setAttribute('aria-label', label);
          cell.removeAttribute('aria-hidden');
        } else {
          cell.removeAttribute('title');
          cell.setAttribute('aria-hidden', 'true');
        }
      }
      const displayed = results.get(hovering) ?? results.get(selected);
      picker.wellEl.querySelector('[data-testid="ag-pp-well-sub"]').textContent = displayed?.providerName ??
        L('亮起的格子对应当前会话可选的模型', 'Lit cells are available in this conversation');
      for (const effort of picker.wellEl.querySelectorAll('button')) effort.disabled = busy;
      status.textContent = failure || (state.status === 'idle' || state.status === 'loading'
        ? L('正在读取会话模型', 'Loading models') : count ? L(`${results.size} / ${count} 个模型`, `${results.size} / ${count} models`)
          : query ? L('没有匹配的模型', 'No matching models') : L('没有可选模型', 'No available models'));
      native.disabled = busy;
    }

    async function choose(z, effort) {
      const choice = results.get(z);
      const state = directory.store.getSnapshot();
      if (!choice || pending || !isModelSelectable() || nativeLocked(anchor) || state.pending != null || state.status === 'selecting') return;
      const liveModel = state.groups?.find(group => group.id === choice.provider)?.models.find(model => model.id === choice.model.id);
      if (!liveModel) return;
      if (effort === undefined && activeNumber() === z) { close(); return; }
      if (effort !== undefined && !choicesOf({ provider: choice.provider, model: liveModel }).some(item => item.effort === effort)) return;
      const chosenEffort = effort === defaultEffort ? undefined :
        effort ?? window.PrismDshEffort?.remembered(choice.provider, liveModel) ?? liveModel.reasoning?.defaultEffort;
      failure = '';
      pending = true;
      picker.triggerSelectFx('cell', z);
      update();
      try {
        const result = await directory.select({
          provider: choice.provider, model: choice.model.id,
          ...(chosenEffort === undefined ? {} : { reasoningEffort: chosenEffort }),
        });
        if (!result?.ok) failure = L('模型切换失败，请在原生菜单检查会话状态', 'Model change failed. Check the session in the native menu.');
        else if (effort !== undefined) await window.PrismDshEffort?.remember(choice.provider, liveModel, chosenEffort);
      } catch {
        failure = L('模型切换失败，请在原生菜单检查会话状态', 'Model change failed. Check the session in the native menu.');
      } finally {
        pending = false;
        update();
      }
    }

    const unsubscribe = directory.store.subscribe(update);
    const observer = new MutationObserver(update);
    observer.observe(body, { attributes: true, attributeFilter: [
      'data-prism-model-picker', 'data-prism-palette', 'data-prism-motion', 'data-prism-accent', 'data-prism-corner',
    ] });
    observer.observe(anchor, { attributes: true, attributeFilter: ['disabled', 'aria-busy'] });
    search.addEventListener('input', () => { hovering = null; update(); }, listener);
    media.addEventListener('change', update, listener);
    window.addEventListener('resize', update, listener);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); }, listener);
    dialog.addEventListener('close', close, listener);
    dialog.addEventListener('click', event => { if (event.target === dialog) close(); }, listener);

    function syncVial(open) {
      // Optional telemetry must keep the stock model action available.
      try { statsUi?.setModelPicker(open, dialog, anchor); } catch { /* Keep the picker usable. */ }
    }

    function close() {
      if (dead) return;
      dead = true;
      unsubscribe();
      observer.disconnect();
      monitor.abort();
      syncVial(false);
      keyboard?.dispose();
      picker.destroy();
      dialog.remove();
      if (anchor.isConnected) {
        if (anchor.getAttribute('aria-expanded') === 'true') anchor.setAttribute('aria-expanded', 'false');
        if (anchor.getAttribute('aria-controls') === dialog.id) anchor.removeAttribute('aria-controls');
        if (anchor.getAttribute('aria-haspopup') === 'dialog') anchor.setAttribute('aria-haspopup', 'menu');
        anchor.focus({ preventScroll: true });
      }
      if (closeOpen === close) closeOpen = null;
    }

    closeOpen = close;
    dialog.id = 'prism-dsh-model-picker';
    body.append(dialog);
    try { dialog.showModal(); } catch { close(); return false; }
    anchor.setAttribute('aria-haspopup', 'dialog');
    anchor.setAttribute('aria-expanded', 'true');
    anchor.setAttribute('aria-controls', dialog.id);
    search.focus();
    if (anchor.closest('[data-conversation-content][data-content-phase="active"]')) {
      statsUi = typeof window.PrismDshStats?.setModelPicker === 'function' ? window.PrismDshStats : null;
      syncVial(true);
    }
    update();
    picker.triggerEnterFx();
    void Promise.resolve().then(() => directory.load()).catch(() => {
      failure = L('读取当前会话的模型失败', 'Could not load session models'); update();
    });
    return true;
  }

  function openMenu(directory, anchor, isModelSelectable, team) {
    if (anchor.getAttribute('aria-controls') === 'prism-dsh-model-picker') {
      closeOpen?.();
      return true;
    }
    if (anchor.getAttribute('aria-expanded') === 'true' || !window.PrismDshModelMenu) return false;
    closeOpen?.(false);
    const canOpen = () => enabled() && isModelSelectable() && !anchor.disabled;
    closeOpen = window.PrismDshModelMenu.open({
      directory, anchor, canOpen, choicesOf, defaultEffort, L, team,
      onClose: fn => { if (closeOpen === fn) closeOpen = null; },
      openNative: () => openNative(anchor),
      openPeriodic: () => open(directory, anchor, isModelSelectable, team),
    });
    return true;
  }

  function register(ctx, React) {
    if (registered) return;
    registered = true;
    styles.ensureStyles(document);

    function ComposerModelSeat({ directory, isModelSelectable, team, useSession, useSessions, sessionId, useProjection }) {
      const marker = React.useRef(null);
      const addressedChild = useSession?.(snapshot => snapshot.subagent != null);
      const listedChild = useSessions?.(state => state.byId[sessionId]?.origin === 'subagent');
      const teamMode = useProjection?.('agentTeam');
      const modelSelection = useProjection?.('modelSelection');
      React.useLayoutEffect(() => {
        team?.sync(teamMode, modelSelection, addressedChild || listedChild);
      }, [team, teamMode, modelSelection, addressedChild, listedChild]);
      React.useLayoutEffect(() => {
        const card = marker.current?.closest(composerSelector);
        if (!card || !directory) return;
        const unbindPill = bindModelPill(card, directory);
        const scopedTrigger = target => {
          const trigger = target.closest?.(nativeTrigger);
          return trigger?.closest(composerSelector) === card ? trigger : null;
        };
        let hold, suppress;
        const cancelHold = () => {
          if (!hold) return;
          clearTimeout(hold.feedback);
          clearTimeout(hold.open);
          hold.ring?.remove();
          hold.events.abort();
          hold = null;
        };
        const onPress = event => {
          cancelHold();
          suppress = null;
          if (!enabled() || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
          const trigger = scopedTrigger(event.target);
          if (!trigger || nativeLocked(trigger) || !isModelSelectable()) return;
          const { clientX, clientY, pointerId } = event;
          const events = new AbortController();
          const options = { capture:true, signal:events.signal };
          hold = { events };
          const valid = () => trigger.isConnected && !nativeLocked(trigger) && enabled() && isModelSelectable();
          hold.feedback = setTimeout(() => {
            if (!valid()) return cancelHold();
            hold.ring = window.PrismDshHoldRing?.(document, window, styles, trigger, requestAnimationFrame.bind(window), 420, 110);
          }, 110);
          hold.open = setTimeout(() => {
            cancelHold();
            if (!valid()) return;
            closeOpen?.(false);
            if (open(directory, trigger, isModelSelectable, team)) suppress = trigger;
          }, 420);
          window.addEventListener('pointermove', e => {
            if (e.pointerId === pointerId && Math.hypot(e.clientX-clientX, e.clientY-clientY) > 12) cancelHold();
          }, options);
          for (const type of ['pointerup', 'pointercancel', 'blur', 'scroll']) window.addEventListener(type, cancelHold, options);
          window.addEventListener('keydown', cancelHold, options);
        };
        const onClick = event => {
          if (!enabled() || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
          const trigger = scopedTrigger(event.target);
          if (suppress && suppress.contains(event.target) && event.detail > 0) {
            event.preventDefault();
            event.stopImmediatePropagation();
            suppress = null;
            return;
          }
          if (!trigger || passNative.has(trigger) || nativeLocked(trigger) || !isModelSelectable()) return;
          if (!openMenu(directory, trigger, isModelSelectable, team)) return;
          event.preventDefault();
          event.stopImmediatePropagation();
        };
        const onKeyDown = event => {
          if (!enabled() || event.key !== 'ArrowDown' || event.isComposing || event.ctrlKey || event.metaKey || event.shiftKey) return;
          const trigger = scopedTrigger(event.target);
          if (!trigger || nativeLocked(trigger) || trigger.getAttribute('aria-expanded') === 'true' || !isModelSelectable()) return;
          if (event.altKey) openNative(trigger);
          else if (!openMenu(directory, trigger, isModelSelectable, team)) return;
          event.preventDefault();
          event.stopImmediatePropagation();
        };
        const cleanup = () => {
          cancelHold();
          unbindPill();
          card.removeEventListener('pointerdown', onPress, true);
          card.removeEventListener('click', onClick, true);
          card.removeEventListener('keydown', onKeyDown, true);
          cardDisposers.delete(cleanup);
          if (card.contains(document.querySelector('[aria-controls="prism-dsh-model-picker"]'))) closeOpen?.();
        };
        card.addEventListener('pointerdown', onPress, true);
        card.addEventListener('click', onClick, true);
        card.addEventListener('keydown', onKeyDown, true);
        cardDisposers.add(cleanup);
        return cleanup;
      }, [directory, isModelSelectable, team]);
      return React.createElement('span', { ref: marker, hidden: true, 'aria-hidden': true,
        'data-prism-native-model-seat': '' });
    }

    ctx.inject(['slots', 'modelDirectories', 'sessions'], scope => {
      scope.slots.inject(composerSlot, () => scope.slots.register({
        name: composerSlot, id: 'obsidian-prism-model-seat', order: 40,
        inject: sessionId => {
          const isModelSelectable = () => {
            const address = scope.sessions.subagentAddress(sessionId);
            return address === undefined || address.mode === 'continuable';
          };
          const directory = scope.sessions.binding(sessionId)?.session && isModelSelectable()
            ? scope.modelDirectories.directoryFor(sessionId) : null;
          const team = directory && window.PrismDshTeam?.create({
            directory, sessionId, L, api: () => scope.get?.('remote.agentTeams'),
            isRoot: () => scope.sessions.subagentAddress(sessionId) === undefined,
          });
          return { directory, isModelSelectable, team };
        },
      }, ComposerModelSeat));
    });
  }

  function dispose() {
    closeOpen?.();
    for (const cleanup of cardDisposers) cleanup();
    document.getElementById('ag-prism-periodic-picker-css')?.remove();
    delete window.PrismDshHoldRing;
    delete window.PrismDshSlider;
    delete window.PrismDshTeam;
    delete window.PrismDshModelMenu;
    delete window.PrismDshModels;
  }

  window.PrismDshModels = Object.freeze({ register, dispose });
})();
