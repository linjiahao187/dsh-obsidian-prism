/* Obsidian Prism — Copyright (C) 2026 RMvdesi. GPL-3.0-only.
 * Modified 2026-12-14. Adapt the AGY single-click menu to Alpha 4's
 * session-scoped model directory, original effort renderer and local quotas.
 */
(() => {
  'use strict';
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  const button = (cls, text) => {
    const el = node('button', cls, text);
    el.type = 'button';
    return el;
  };
  const keyOf = choice => JSON.stringify([choice.provider, choice.model.id]);
  const currentOf = (rows, state) => rows.find(row => row.provider === state.current?.provider && row.model.id === state.current.model);
  const brand = name => /claude|anthropic/i.test(name) ? 'claude' : /deepseek/i.test(name) ? 'deepseek'
    : /gpt|codex|openai/i.test(name) ? 'openai' : 'spark';
  const busy = state => state.pending != null || state.status === 'selecting';
  const noEffort = value => ['disabled','off','none'].includes(value);

  function open({ directory, anchor, canOpen, choicesOf, defaultEffort, L, team, onClose, openNative, openPeriodic }) {
    const controller = new AbortController();
    const opts = { signal: controller.signal };
    const capture = { ...opts, capture: true };
    const dialog = node('dialog', 'prism-model-popover');
    dialog.id = 'prism-dsh-model-picker';
    dialog.setAttribute('aria-label', L('选择模型', 'Select model'));
    const panel = node('section', 'prism-model-list');
    panel.dataset.testid = 'model-selector-panel';
    const head = node('div', 'prism-model-heading');
    const heading = node('span', '', 'Model');
    const search = node('input', 'prism-model-query');
    search.type = 'search';
    search.placeholder = L('搜索模型或提供方', 'Search models or providers');
    search.setAttribute('aria-label', search.placeholder);
    search.hidden = true;
    const find = button('prism-model-find');
    find.title = search.placeholder;
    find.setAttribute('aria-label', search.placeholder);
    head.append(heading, search, find);
    const list = node('div', 'prism-model-rows');
    list.setAttribute('role', 'menu');
    list.setAttribute('aria-label', 'Model');
    const note = node('div', 'prism-model-note');
    note.setAttribute('role', 'status');
    const effort = node('div', 'prism-model-level');
    const label = node('div', 'prism-model-caption');
    const title = L('推理等级', 'Reasoning Effort');
    const value = node('span', 'ces-ag-effort-value');
    label.append(node('span', '', title), value);
    const mount = node('div', 'prism-model-track');
    effort.append(label, mount);
    const usage = button('prism-model-usage');
    usage.dataset.testid = 'prism-model-usage';
    usage.setAttribute('aria-haspopup', 'dialog');
    usage.setAttribute('aria-expanded', 'false');
    usage.append(node('span','prism-model-meter'),node('span','','View Usage'),node('span','prism-model-arrow'));
    const usageBox = node('section', 'prism-model-usage-box');
    usageBox.dataset.testid = 'prism-model-usage-panel';
    usageBox.setAttribute('role','dialog');
    usageBox.setAttribute('aria-label',L('查看用量','Usage'));
    usageBox.hidden = true;
    const footer = node('div', 'prism-model-footer');
    const account = node('div', 'prism-model-provider');
    const provider = node('strong');
    const name = node('span');
    account.append(provider, name);
    const keyboard = button('prism-model-shortcut');
    keyboard.title = L('长按模型按钮也可打开', 'You can also hold the model button');
    footer.append(account, keyboard);
    panel.append(head, list, note, effort, usage, footer);
    dialog.append(panel, usageBox);
    team?.mount(usage, anchor, controller.signal);

    let dead = false, pending = false, rows = [], error = '', selection = '', slider, sliderKey = '';
    let usageId = 0, showTimer, hideTimer, placeFrame, placedOnce = false, renderedRowsKey = '', renderedMap = new Map();
    const seat = {
      effortLevels: [], currentEffort: null, locked: false, baseName: '',
      selectEffort(item) {
        const active = currentOf(rows, directory.store.getSnapshot());
        if (active && !seat.locked && item.effort !== seat.currentEffort) void choose(active, item.effort);
      },
    };
    const conversation = anchor.closest('[data-conversation-content][data-content-phase="active"]');
    const stats = conversation ? window.PrismDshStats : null;
    const clamp = (n, low, high) => Math.max(low, Math.min(n, high));

    function layout() {
      if (dead) return;
      if (!anchor.isConnected || !anchor.getClientRects().length || (!canOpen() && !pending)) return close(false);
      const b = anchor.getBoundingClientRect();
      const zoom = dialog.currentCSSZoom || 1;
      const w = innerWidth / zoom, h = innerHeight / zoom;
      const above = b.top / zoom - 4, below = b.bottom / zoom + 4;
      const up = above >= Math.min(400, h * .46) || above >= h - below;
      const room = Math.max(180, (up ? above : h - below) - 10);
      const linked = dialog.querySelector('.prism-vial-panel');
      const stack = !!linked && w < 560;
      dialog.toggleAttribute('data-stack', stack);
      dialog.style.width = Math.min(368, w - 16, linked && !stack ? w - 312 : Infinity) + 'px';
      panel.style.maxHeight = Math.min(450, room, stack ? h * .5 : Infinity) + 'px';
      const width = panel.offsetWidth;
      let x = clamp(b.left / zoom, 8, w - width - 8);
      if (linked && !stack) {
        const vial = Math.min(linked.dataset.vialMode === 'bar' ? 316 : 408, Math.floor(w - width - 26));
        dialog.style.setProperty('--prism-max-vial', vial + 'px');
        const space = vial + 17;
        if (x < space && w - x - width < space) x = x >= (w - width) / 2 ? space : w - width - space;
        dialog.dataset.vialSide = w - x - width >= space ? 'right' : 'left';
      }
      dialog.style.left = x + 'px';
      const top = clamp(up ? above - dialog.offsetHeight : below, 8, h - dialog.offsetHeight - 8);
      dialog.style.top = top + 'px';
      if (linked && !stack) {
        const y = clamp(up ? top + panel.offsetHeight - linked.offsetHeight : top, 8, h - linked.offsetHeight - 8);
        dialog.style.setProperty('--prism-vial-y', (y - top) + 'px');
      }
      dialog.dataset.side = up ? 'above' : 'below';
      if (!usageBox.hidden) {
        const y = usage.offsetTop;
        const showAbove = y + dialog.offsetTop > usageBox.offsetHeight + 12;
        usageBox.style.top = clamp(showAbove ? y - 4 - usageBox.offsetHeight : y + usage.offsetHeight + 4,
          8 - dialog.offsetTop, h - usageBox.offsetHeight - dialog.offsetTop - 8) + 'px';
      }
    }
    const schedule = () => {
      if (!dead && !placeFrame) placeFrame = requestAnimationFrame(() => { placeFrame = 0; layout(); });
    };
    const size = new ResizeObserver(schedule);
    const observer = new MutationObserver(records => {
      if (records.every(record => record.target === dialog)) {
        for (const record of records) {
          for (const child of record.removedNodes) if (child instanceof Element) size.unobserve(child);
          for (const child of record.addedNodes) if (child instanceof Element) size.observe(child);
        }
        schedule();
      }
      else render();
    });
    const unsubscribe = directory.store.subscribe(() => render());

    function hideUsage() {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      ++usageId;
      usageBox.hidden = true;
      usage.setAttribute('aria-expanded', 'false');
    }
    async function showUsage() {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      if (dead || !usageBox.hidden) return;
      const target = directory.store.getSnapshot().current;
      const token = ++usageId;
      usage.setAttribute('aria-expanded', 'true');
      usageBox.hidden = false;
      const content = node('div', 'prism-model-quota');
      usageBox.replaceChildren(node('div', 'prism-model-usage-title', 'Usage'),
        node('strong', '', name.textContent), content);
      content.textContent = L('读取本地用量…', 'Reading local usage…');
      layout();
      const info = await window.PrismDshVialQuotas?.read(target).catch(() => null);
      if (dead || token !== usageId) return;
      content.replaceChildren();
      for (const [caption, entry] of [[L('周额度', 'Weekly limit'), info?.weekly], [L('5 小时额度', '5h limit'), info?.fiveHour]]) {
        const row = node('div', 'prism-model-quota-line');
        const percent = entry?.remainingPercent;
        const amount = Number.isFinite(percent) ? Math.round(percent) + '%' : '—';
        const ring = node('span','prism-model-quota-ring');
        if (amount !== '—') {
          ring.style.setProperty('--pct', percent + '%');
          ring.style.setProperty('--tint', percent < 10 ? '#ef6f5f' : percent < 30 ? '#ebba46' : '#649858');
        }
        row.append(node('span', '', caption), node('span', '', amount === '—' ? amount : L('剩余 ', '') + amount + L('', ' left')), ring);
        content.append(row);
        if (entry?.resetsAt) content.append(node('small','',L('重置时间 ', 'Resets ') + new Date(entry.resetsAt).toLocaleString()));
      }
      content.append(node('small','prism-model-cache',info ? L('来自 Our Free Model 本地缓存', 'From Our Free Model local cache')
        : L('当前模型没有可用的本地额度记录。', 'No cached quota for this model.')));
      if (!placedOnce) { placedOnce = true; layout(); }
      else schedule();
    }

    function rowEffort(row, state) {
      const levels = choicesOf(row);
      const selected = currentOf([row], state);
      const actual = (selected ? state.current.reasoningEffort : window.PrismDshEffort?.remembered(row.provider, row.model))
        ?? row.model.reasoning?.defaultEffort ?? defaultEffort;
      const level = levels.find(item => item.effort === actual);
      const enabled = levels.filter(item => item.effort !== defaultEffort && !noEffort(item.effort));
      const index = enabled.indexOf(level);
      const color = index < 0 ? '' : window.PrismDshSlider.valueColorFor(level.label, index, enabled.length,
        false, false, false, document.body.dataset.prismAccent);
      return { levels, actual, level, color };
    }

    function drawRows(state, focus) {
      const query = search.value.trim().toLocaleLowerCase();
      const matches = rows.filter(row => [row.model.name, row.providerName, row.model.id].join(' ').toLocaleLowerCase().includes(query));
      const duplicates = new Set(), seen = new Set();
      for (const row of rows) {
        if (seen.has(row.model.name)) duplicates.add(row.model.name);
        seen.add(row.model.name);
      }
      const disabled = String(pending || busy(state));
      const rowsKey = JSON.stringify([
        query,
        selection,
        matches.map(r => [r.provider, r.model.id, r.model.name, duplicates.has(r.model.name) ? r.providerName : (r.model.badge?.text ?? ''), Boolean(r.model.description)]),
      ]);
      if (rowsKey === renderedRowsKey && renderedMap.size === matches.length) {
        for (const row of matches) {
          const entry = renderedMap.get(keyOf(row));
          if (!entry) continue;
          entry.el.setAttribute('aria-disabled', disabled);
          const { level, color } = rowEffort(row, state);
          if (level) {
            if (!entry.tier) {
              entry.tier = node('span', 'prism-model-tier', level.label);
              entry.nameEl.after(entry.tier);
            } else if (entry.tier.textContent !== level.label) {
              entry.tier.textContent = level.label;
            }
            if (entry.tier.style.color !== (color || '')) entry.tier.style.color = color || '';
          } else if (entry.tier) {
            entry.tier.remove();
            entry.tier = null;
          }
        }
        note.textContent = error || (matches.length ? '' : query ? L('没有匹配的模型','No matching models')
          : state.status === 'loading' ? L('正在读取模型…','Loading models…') : L('当前没有可用的模型','No available models'));
        note.hidden = !note.textContent;
        list.hidden = !matches.length;
        return;
      }
      const y = list.scrollTop;
      const nextMap = new Map();
      const nodes = matches.map(row => {
        const selected = keyOf(row) === selection;
        const el = button('prism-model-item');
        el.setAttribute('role', 'menuitemradio');
        el.setAttribute('aria-checked', String(selected));
        el.setAttribute('aria-disabled', disabled);
        el.tabIndex = -1;
        el.title = [row.model.name, row.providerName, row.model.description].filter(Boolean).join(' · ');
        const icon = node('span', 'prism-model-mark');
        icon.dataset.brand = brand(row.model.name);
        const { level, color } = rowEffort(row, state);
        const badge = row.model.badge?.text;
        const nameEl = node('span', 'prism-model-name', row.model.name);
        el.append(icon, nameEl);
        let tier = null;
        if (level) {
          tier = node('span', 'prism-model-tier', level.label);
          if (color) tier.style.color = color;
          el.append(tier);
        }
        if (duplicates.has(row.model.name) || typeof badge === 'string') {
          el.append(node('span','prism-model-tag',duplicates.has(row.model.name) ? row.providerName : badge));
        }
        if (row.model.description) {
          const details = node('span', 'prism-model-info', 'i');
          details.title = row.model.description;
          details.setAttribute('aria-hidden', 'true');
          el.append(details);
        }
        if (selected) el.append(node('span', 'prism-model-check'));
        el.onclick = () => void choose(row);
        nextMap.set(keyOf(row), { el, nameEl, tier });
        return el;
      });
      renderedRowsKey = rowsKey;
      renderedMap = nextMap;
      const cursor = nodes.find(item => item.getAttribute('aria-checked') === 'true') || nodes[0];
      if (cursor) cursor.tabIndex = 0;
      const oldFocus = list.contains(document.activeElement);
      list.replaceChildren(...nodes);
      list.scrollTop = y;
      if (cursor && (focus || oldFocus)) cursor.focus({ preventScroll:true });
      note.textContent = error || (matches.length ? '' : query ? L('没有匹配的模型','No matching models')
        : state.status === 'loading' ? L('正在读取模型…','Loading models…') : L('当前没有可用的模型','No available models'));
      note.hidden = !note.textContent;
      list.hidden = !matches.length;
    }

    function render(focus = false) {
      if (dead) return;
      if ((!canOpen() && !pending) || !anchor.isConnected) return close(false);
      const state = directory.store.getSnapshot();
      rows = (state.groups ?? []).flatMap(group => group.models.map(model => ({
        provider: group.id, providerName: group.name || group.id, model,
      })));
      const active = currentOf(rows, state);
      const key = active ? keyOf(active) : '';
      if (selection !== key) hideUsage();
      selection = key;
      if (active) rows.unshift(...rows.splice(rows.indexOf(active), 1));
      keyboard.textContent = document.body.dataset.prismModelPicker === 'keyboard3d' ? L('3D 键盘','3D Keyboard') : L('周期表','Periodic Table');
      provider.textContent = active?.providerName || 'DeepSeek Harness';
      name.textContent = active?.model.name || L('尚未选择模型', 'No model selected');
      find.hidden = rows.length <= 6 && search.hidden;
      drawRows(state, focus);
      const details = active && rowEffort(active, state);
      const show = details && details.level && details.levels.length > 1 && document.body.dataset.prismEffortSlider !== 'off';
      const newKey = show ? JSON.stringify([key, details.levels]) : '';
      if (newKey !== sliderKey) {
        slider?.unmount();
        slider = null;
        sliderKey = newKey;
      }
      effort.hidden = !show;
      if (show) {
        Object.assign(seat, { currentEffort: details.actual, effortLevels: details.levels, baseName: active.model.name,
          locked: pending || busy(state) });
        if (slider) slider.refresh();
        else slider = window.PrismDshSlider.mount({ container:mount, row:effort, valueElement:value, seat, title, document, window });
      }
      if (!placedOnce) { placedOnce = true; layout(); }
      else schedule();
    }

    async function choose(row, effortId) {
      const state = directory.store.getSnapshot();
      if (dead || pending || busy(state) || !canOpen() || anchor.getAttribute('aria-busy') === 'true') return;
      const model = state.groups?.find(g => g.id === row.provider)?.models.find(m => m.id === row.model.id);
      if (!model) return render();
      const same = Boolean(currentOf([row], state));
      if (effortId === undefined && same) return close();
      if (effortId !== undefined && (!same || !choicesOf({provider:row.provider, model}).some(item => item.effort === effortId))) return;
      const desired = effortId === defaultEffort ? undefined : effortId ?? window.PrismDshEffort?.remembered(row.provider, model)
        ?? model.reasoning?.defaultEffort;
      error = '';
      pending = true;
      try {
        const result = await directory.select({ provider:row.provider, model:model.id,
          ...(desired === undefined ? {} : { reasoningEffort:desired }) });
        if (!result?.ok) throw new Error('selection');
        if (effortId === undefined) return close();
        // DSH has committed the level. The preference store already queues its
        // writes, so do not lock the slider during the disk write.
        void window.PrismDshEffort?.remember(row.provider, model, desired).catch(() => {});
      } catch {
        error = L('切换失败，可按 ⌥↓ 打开原生菜单检查。','Could not switch. Try the native menu with Alt+↓.');
      } finally { pending = false; render(); }
    }

    function toggleSearch(show) {
      search.hidden = !show;
      heading.hidden = show;
      find.toggleAttribute('data-clear', show);
      search.value = '';
      drawRows(directory.store.getSnapshot(), !show);
      if (show) search.focus();
    }
    function close(focus = true) {
      if (dead) return;
      dead = true;
      controller.abort();
      hideUsage();
      cancelAnimationFrame(placeFrame);
      observer.disconnect();
      size.disconnect();
      unsubscribe();
      slider?.unmount();
      stats?.setModelPicker?.(false, dialog, anchor);
      dialog.remove();
      if (anchor.getAttribute('aria-controls') === dialog.id) {
        anchor.removeAttribute('aria-controls');
        anchor.setAttribute('aria-expanded', 'false');
      }
      onClose(close);
      if (focus && anchor.isConnected) anchor.focus({preventScroll:true});
    }
    function keydown(event) {
      if (event.isComposing || event.ctrlKey || event.metaKey || dialog.querySelector('.prism-team-confirm[open]')) return;
      const key = event.key;
      if (key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!usageBox.hidden) { hideUsage(); usage.focus({preventScroll:true}); }
        else if (!search.hidden) toggleSearch(false);
        else close();
      } else if (key === 'ArrowDown' && event.altKey) {
        event.preventDefault(); event.stopImmediatePropagation(); close(); openNative();
      } else if (!event.altKey && event.target.closest?.('[role="slider"],[role="switch"]')) return;
      else if (key === 'ArrowRight' && event.target === usage) {
        event.preventDefault(); void showUsage();
      } else if (key === 'ArrowLeft' && !usageBox.hidden) hideUsage();
      else if (key === 'ArrowUp' || key === 'ArrowDown') {
        event.preventDefault(); event.stopImmediatePropagation();
        const items = [...list.children];
        if (!items.length) return;
        const i = items.indexOf(document.activeElement);
        const next = items[(i + (key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
        for (const item of items) item.tabIndex = item === next ? 0 : -1;
        next.focus({preventScroll:true});
        next.scrollIntoView({block:'nearest'});
      } else if (key === 'Enter' && event.target === search) list.firstElementChild?.click();
      else if (event.target !== search && key.length === 1 && key.trim() && !event.altKey) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (search.hidden) toggleSearch(true);
        search.value += key;
        drawRows(directory.store.getSnapshot());
      }
    }
    const leave = () => {
      clearTimeout(showTimer);
      hideTimer = setTimeout(hideUsage, 220);
    };
    usage.onpointerenter = event => {
      if (event.pointerType === 'touch') return;
      clearTimeout(hideTimer);
      showTimer = setTimeout(showUsage, 180);
    };
    usageBox.onpointerenter = () => clearTimeout(hideTimer);
    usage.onpointerleave = usageBox.onpointerleave = leave;
    usage.onclick = showUsage;
    keyboard.onclick = () => { close(); openPeriodic(); };
    find.onclick = () => toggleSearch(search.hidden);
    search.oninput = () => drawRows(directory.store.getSnapshot());
    document.addEventListener('keydown', keydown, capture);
    document.addEventListener('pointerdown', e => {
      if (!dialog.contains(e.target) && !anchor.contains(e.target)) close(false);
      else if (!usageBox.contains(e.target) && !usage.contains(e.target)) hideUsage();
    }, capture);
    document.addEventListener('focusin', e => {
      if (!dialog.contains(e.target) && !anchor.contains(e.target)) close(false);
    }, capture);
    window.addEventListener('resize', schedule, opts);
    window.addEventListener('scroll', schedule, capture);
    window.addEventListener('blur', () => close(false), opts);
    observer.observe(document.body, {attributes:true, attributeFilter:['data-prism-model-picker', 'data-prism-effort-slider','data-prism-accent']});
    observer.observe(anchor, {attributes:true, attributeFilter:['disabled']});
    observer.observe(dialog, {childList:true});
    document.body.append(dialog);
    dialog.show();
    anchor.setAttribute('aria-expanded', 'true');
    anchor.setAttribute('aria-controls', dialog.id);
    try {
      render(true);
      size.observe(anchor);
      size.observe(panel);
      size.observe(dialog);
      stats?.setModelPicker?.(true, dialog, anchor);
    } catch (err) { close(); throw err; }
    if (['idle','error'].includes(directory.store.getSnapshot().status)) {
      void Promise.resolve().then(() => directory.load()).catch(() => {
        error = L('读取会话模型失败','Could not load models'); render();
      });
    }
    return close;
  }

  window.PrismDshModelMenu = Object.freeze({open});
})();
