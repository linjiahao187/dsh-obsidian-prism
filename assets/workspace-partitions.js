/* Obsidian Prism, Copyright (C) 2026 RMvdesi. SPDX-License-Identifier: GPL-3.0-only */
(() => {
  'use strict';
  const headerSelector = '[data-sidebar-workspace-header]';
  const listSelector = '[data-sidebar-list-area]';
  const groupSelector = '[style*="--dsh-workspace-indent"]';
  const rowSelector = '[data-row-key^="workspace:"]';
  const hideAttr = 'data-prism-partition-hidden';
  const viewLabels = new Set(['视图选项', 'View options', '表示オプション', 'Ver opciones',
    'Afficher les options', 'Optionen anzeigen', 'Посмотреть варианты']);
  const isWorkspaceId = value => typeof value === 'string' && /^[a-zA-Z0-9_:\-.]{1,200}$/.test(value);
  const cut = value => typeof value === 'string' ? value.trim().slice(0, 64) : '';

  let config = {};
  let observer;
  let frame;
  let active = '';
  let strip;
  let stripKey;

  function clean(values) {
    if (!Array.isArray(values)) return [];
    const seen = new Set();
    const used = new Set();
    return values.slice(0, 32).flatMap(item => {
      if (!/^[0-9a-f-]{36}$/.test(item?.id ?? '') || seen.has(item.id) || !cut(item.name)) return [];
      seen.add(item.id);
      const members = Array.isArray(item.workspaces) ? item.workspaces.slice(0, 128).filter(value => {
        if (!isWorkspaceId(value) || used.has(value)) return false;
        used.add(value);
        return true;
      }) : [];
      return [{ id: item.id, name: cut(item.name), workspaces: members }];
    });
  }

  function groups() { return clean(config.projectPartitionGroups); }
  function lang(ctx) {
    return String(ctx?.lang || (config.language === 'auto' ? navigator.language : config.language) || navigator.language)
      .startsWith('zh');
  }
  function ui(zh, en, ctx) { return lang(ctx) ? zh : en; }
  function listElement() { return document.querySelector(listSelector); }

  function clearHidden() {
    document.querySelectorAll('[' + hideAttr + ']').forEach(node => node.removeAttribute(hideAttr));
  }

  function projectRows(list) {
    if (!list) return [];
    return Array.from(list.querySelectorAll(rowSelector)).map(node => ({
      node, id: node.dataset.rowKey.slice('workspace:'.length), section: node.closest(groupSelector),
    })).filter(row => row.section);
  }

  function openViewOptions() {
    const header = document.querySelector(headerSelector);
    const button = Array.from(header?.querySelectorAll('button[aria-label]') ?? [])
      .find(el => viewLabels.has(el.getAttribute('aria-label')));
    if (!button) return false;
    if (button.getAttribute('aria-expanded') !== 'true') button.click();
    return true;
  }

  function paint() {
    frame = undefined;
    const list = listElement();
    const named = groups();
    if (!named.some(group => group.id === active)) active = '';
    const rows = config.projectPartitions === 'on' ? projectRows(list) : [];
    clearHidden();
    if (!rows.length || !named.length) {
      strip?.remove();
      strip = undefined;
      return;
    }
    const selected = named.find(group => group.id === active);
    if (selected) {
      const ids = new Set(selected.workspaces);
      const keep = new Set();
      for (const row of rows) {
        if (!ids.has(row.id)) continue;
        let section = row.section;
        while (section && list.contains(section)) {
          keep.add(section);
          section = section.parentElement?.closest(groupSelector);
        }
      }
      for (const row of rows) {
        if (!keep.has(row.section)) row.section.setAttribute(hideAttr, '');
      }
    }
    const key = JSON.stringify([lang(), named.map(({ id, name }) => [id, name]), active]);
    if (!strip?.isConnected || strip.nextElementSibling !== list) {
      strip?.remove();
      strip = document.createElement('div');
      strip.className = 'prism-dsh-partition-filter';
      list.before(strip);
      stripKey = '';
    }
    if (stripKey !== key) {
      const select = document.createElement('select');
      select.setAttribute('aria-label', ui('工作区分区', 'Workspace partition'));
      select.append(new Option(ui('全部工作区', 'All workspaces'), ''));
      for (const { id, name } of named) select.append(new Option(name, id));
      select.value = active;
      select.addEventListener('change', () => { active = select.value; schedule(); });
      strip.replaceChildren(select);
      stripKey = key;
    }
  }

  function schedule() {
    if (frame === undefined) frame = requestAnimationFrame(paint);
  }

  function sync(next) {
    config = next;
    if (config.projectPartitions !== 'on') {
      observer?.disconnect();
      observer = undefined;
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      active = '';
      clearHidden();
      strip?.remove();
      strip = undefined;
      return;
    }
    if (!observer) {
      observer = new MutationObserver(schedule);
      observer.observe(document.body, { subtree: true, childList: true });
    }
    schedule();
  }

  function render(host, { ctx, config: settings, update, workspaces }) {
    const partitions = host.querySelector('[data-prism-control="projectPartitions"]');
    const kit = ctx.uiKit || window.__agPrismDockUiKit;
    const t = (zh, en) => ui(zh, en, ctx);
    const mk = (tag, attrs, children) => kit.mk(ctx, tag, attrs, children);
    const note = text => mk('p', { class: 'dsh-prism-host-limitation', text });
    if (!partitions || settings.projectPartitions !== 'on') return;
    const makeButton = (text, click, attributes) => mk('button', {
      class: 'dock-btn dock-btn-sm', text, type: 'button', ...attributes, on: { click },
    });
    const box = mk('div', { class: 'prism-dsh-partition-editor', 'data-field-id': 'projectPartitions' });
    const status = mk('p', { role: 'status', class: 'dock-muted' });
    const name = mk('input', { class: 'dock-input', type: 'text', maxlength: 64,
      placeholder: t('分区名称', 'Partition name'), 'aria-label': t('分区名称', 'Partition name') });
    let values = clean(settings.projectPartitionGroups);
    const dictionary = () => {
      const provided = workspaces?.getSnapshot?.()?.items;
      return Array.isArray(provided) ? provided.map(item => [item.workspaceId, item.title || item.workspaceId]) :
        projectRows(listElement()).map(({ id, node }) => [id, node.querySelector('[class*="_projectText"]')?.textContent || id]);
    };
    async function commit(next) {
      if (busy) return;
      busy = true;
      try {
        if (!(await update({ projectPartitionGroups: clean(next) }))?.ok) throw new Error();
        values = clean(next);
        renderRows();
      } catch {
        status.textContent = t('无法保存工作区分区。', 'Could not save workspace partitions.');
        renderRows();
      } finally {
        busy = false;
      }
    }
    const names = mk('div', { class: 'prism-dsh-partition-names' });
    const assignments = mk('div', { class: 'prism-dsh-partition-assignments' });
    let busy = false;
    const add = makeButton(t('创建', 'Create'), () => {
      const label = cut(name.value);
      if (!label || values.length >= 32) return;
      void commit([...values, { id: crypto.randomUUID(), name: label, workspaces: [] }]);
      name.value = '';
    });
    name.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); add.click(); } });
    function renderRows() {
      names.replaceChildren(...values.map(({ id, name: label }) => {
        const input = mk('input', { class: 'dock-input', type: 'text', maxlength: 64,
          'aria-label': t('重命名 ' + label, 'Rename ' + label), value: label });
        const rename = () => {
          const next = cut(input.value);
          if (next && next !== label) void commit(values.map(group => group.id === id ? { ...group, name: next } : group));
        };
        return mk('div', { class: 'dock-inline-group' }, [
          input, makeButton(t('重命名', 'Rename'), rename),
          makeButton(t('移除分区', 'Remove partition'), () => void commit(values.filter(group => group.id !== id))),
        ]);
      }));
      assignments.replaceChildren(...(values.length ? dictionary().map(([id, title]) => {
        const current = values.find(group => group.workspaces.includes(id));
        const options = [{ id: '', name: t('未分区', 'Unassigned') }, ...values];
        const select = mk('select', { class: 'prism-select', 'aria-label': t(title + ' 的分区', title + ' partition') },
          options.map(group => mk('option', { value: group.id, text: group.name })));
        select.value = current?.id ?? '';
        select.addEventListener('change', () => {
          const selected = select.value;
          void commit(values.map(group => ({ ...group, workspaces: group.id === selected
            ? [...group.workspaces.filter(member => member !== id), id] : group.workspaces.filter(member => member !== id) })));
        });
        return mk('label', { class: 'dock-row' }, [mk('span', { class: 'dock-row-label', text: title }), select]);
      }) : []));
    }
    renderRows();
    box.append(note(t(
      '将工作区归入自定义分区，在侧栏筛选。可随时切回「全部工作区」。',
      'Assign workspaces to named partitions and filter them in the sidebar. Select All workspaces to clear the filter.',
    )), mk('div', { class: 'dock-inline-group' }, [name, add]), names, assignments,
    makeButton(t('打开工作区视图选项', 'Open workspace view options'), () => {
      status.textContent = openViewOptions() ? t(
        '可在侧栏菜单切换「按工作区树」。', 'Choose Workspace Tree from the sidebar menu.',
      ) : t('请先展开工作区侧栏。', 'Expand the workspace sidebar first.');
    }), status);
    partitions.after(box);
  }

  function dispose() {
    sync({});
    delete window.PrismDshPartitions;
  }
  window.PrismDshPartitions = Object.freeze({ clean, sync, render, dispose });
})();
