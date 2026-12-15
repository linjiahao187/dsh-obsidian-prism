/* Obsidian Prism, Copyright (C) 2026 RMvdesi. SPDX-License-Identifier: GPL-3.0-only */
(() => {
  'use strict';
  const presetId = 'prism-chat';
  let recentWorkspace = '';

  function render(host, { ctx, workspace, workspaces, sessions }) {
    const heading = host.querySelector('[data-prism-control="sidebarStudio"]');
    if (!heading) return;
    const kit = ctx.uiKit || window.__agPrismDockUiKit;
    const l = (zh, en) => ctx.lang?.startsWith('zh') ? zh : en;
    const mk = (tag, props, children) => kit.mk(ctx, tag, props, children);
    const info = mk('p', { class: 'ctrl-desc', text: l(
      '在现有工作区创建工具受限的原生会话。模型无法调用工作区、终端和联网工具。',
      'Start a tool-restricted session in an existing workspace. The model cannot invoke workspace, terminal, or network tools.',
    ) });
    const status = mk('p', { role: 'status', class: 'dock-muted prism-chat-status' });
    const location = mk('select', {
      class: 'prism-select', 'aria-label': l('Prism Chat 工作区', 'Prism Chat workspace'),
    });
    let lastList;
    function refreshWorkspaces() {
      const items = workspaces?.getSnapshot?.()?.items ?? [];
      if (items === lastList) return items;
      const selected = location.value || recentWorkspace;
      lastList = items;
      location.hidden = items.length <= 1;
      location.replaceChildren(mk('option', { value: '', text: l('选择工作区', 'Choose a workspace') }),
        ...items.map(item => mk('option', { value: item.workspaceId, text: item.title || item.workspaceId })));
      location.value = items.length === 1 ? items[0].workspaceId :
        items.some(item => item.workspaceId === selected) ? selected : '';
      return items;
    }
    async function start(button) {
      try {
        const items = refreshWorkspaces();
        if (!workspace?.openSession || !sessions?.create || !items.length) {
          status.textContent = l('请先打开或创建一个 DSH 工作区。', 'Open or create a DSH workspace first.');
          return;
        }
        const workspaceId = location.value;
        if (!items.some(item => item.workspaceId === workspaceId)) {
          status.textContent = l('请选择一个已注册的工作区。', 'Choose a registered workspace.');
          location.focus();
          return;
        }
        button.disabled = true;
        const response = await fetch(new URL('api/obsidian-prism/chat-mode', host.ownerDocument.baseURI));
        const data = response.ok ? await response.json() : null;
        if (!data?.available || data.presetId !== presetId) {
          status.textContent = l('Prism Chat 预设暂不可用。', 'The Prism Chat preset is unavailable.');
          return;
        }
        // Omit a candidate session id so even an existing blank draft is left alone.
        const sessionId = await sessions.create({ workspaceId, agentPreset: presetId });
        recentWorkspace = workspaceId;
        if (button.isConnected) {
          workspace.openSession(sessionId);
          status.textContent = l('已新建 Prism Chat。', 'Prism Chat created.');
        }
      } catch {
        status.textContent = l('无法打开 Prism Chat。', 'Could not open Prism Chat.');
      } finally {
        button.disabled = false;
      }
    }
    const button = mk('button', { type: 'button', class: 'dock-btn dock-btn-sm dock-btn-primary',
      text: l('新建 Prism Chat', 'New Prism Chat'),
      'data-dock-action': 'prism-chat-start', on: { click: () => void start(button) } });
    refreshWorkspaces();
    heading.replaceWith(mk('div', { class: 'prism-chat-mode', 'data-prism-control': 'sidebarStudio',
      'data-field-id': 'sidebarStudio' }, [mk('div', { class: 'dock-row' }, [
      mk('span', { class: 'dock-row-label', text: 'Prism Chat' }), button,
    ]), location, info, status]));
  }

  window.PrismDshChatMode = Object.freeze({ render });
})();
