/* Obsidian Prism — Copyright (C) 2026 RMvdesi. GPL-3.0-only.
 * Modified 2026-12-14: expose the Alpha 4 root session's Agent Teams mode
 * in both Prism model pickers. DSH owns the saved mode and shared board.
 */
(() => {
  'use strict';
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    node.className = cls;
    if (tag === 'button') node.type = 'button';
    if (text) node.textContent = text;
    return node;
  };

  function create({ api, L, isRoot, sessionId, directory }) {
    const row = el('div', 'prism-team');
    const toggle = el('button', 'prism-team-switch');
    const title = L('开启智能体团队协作', 'Enable agent teamwork');
    toggle.dataset.testid = 'prism-agent-team';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-label', title);
    toggle.title = L('多个智能体可以通过共享任务板协作，可能会增加 Token 用量。', 'Agents can coordinate on a shared task board. This may increase token usage.');
    toggle.setAttribute('aria-description', toggle.title);
    const label = el('span', 'prism-team-label', title);
    const status = el('span', 'prism-team-state');
    const track = el('span', 'prism-team-track');
    for (const item of [status, track]) item.setAttribute('aria-hidden', 'true');
    toggle.append(el('span', 'prism-team-icon'), label, status, track);
    const feedback = el('div', 'prism-team-feedback');
    feedback.setAttribute('role', 'alert');
    feedback.hidden = true;
    row.append(toggle, feedback);

    let enabled, hasUsedModel, child = true, pending = false, anchor, confirm;
    function available() {
      return !child && isRoot() && typeof enabled === 'boolean' && typeof api()?.setEnabled === 'function';
    }
    function locked() {
      const snapshot = directory?.store.getSnapshot();
      return !available() || !anchor?.isConnected || anchor.disabled || anchor.getAttribute('aria-busy') === 'true'
        || pending || hasUsedModel === undefined || snapshot?.pending != null || snapshot?.status === 'selecting';
    }
    function paint() {
      if (!anchor) return;
      row.hidden = !available();
      toggle.disabled = locked();
      toggle.setAttribute('aria-checked', String(enabled === true));
      toggle.setAttribute('aria-busy', String(pending));
      status.textContent = pending ? L('保存中', 'Saving') : enabled ? L('开启', 'On') : L('关闭', 'Off');
      if (row.hidden || !enabled) cancelConfirmation();
    }
    function cancelConfirmation() {
      if (!confirm) return;
      confirm.close();
      confirm.remove();
      confirm = null;
    }
    function confirmDisable() {
      if (confirm) return;
      confirm = el('dialog', 'prism-team-confirm');
      confirm.dataset.testid = 'prism-team-confirm';
      const heading = el('strong', '', L('确认关闭智能体团队协作？', 'Disable agent teamwork?'));
      confirm.setAttribute('aria-label', heading.textContent);
      const desc = el('p', '', L('关闭后，当前会话将停用共享任务工具和团队协调指令。已有任务和子智能体会保留。此操作可能影响协作和缓存复用，增加后续 Token 开销。',
        'This disables shared task tools and team instructions in this session. Existing tasks and subagents remain. Collaboration and cache reuse may be affected, increasing token costs.'));
      const actions = el('div', 'prism-team-actions');
      const cancel = el('button', '', L('取消', 'Cancel'));
      const disable = el('button', 'prism-team-disable', L('确认关闭', 'Disable'));
      cancel.onclick = cancelConfirmation;
      disable.onclick = () => { cancelConfirmation(); if (enabled) void save(false); };
      actions.append(cancel, disable);
      confirm.append(heading, desc, actions);
      confirm.addEventListener('cancel', event => { event.preventDefault(); cancelConfirmation(); });
      row.closest('dialog').append(confirm);
      confirm.showModal();
      cancel.focus({ preventScroll: true });
    }
    async function save(next) {
      if (locked() || enabled === next) return;
      pending = true;
      feedback.hidden = true;
      paint();
      try {
        const result = await api().setEnabled(sessionId, next);
        if (!result?.ok) throw new Error('team/mode');
        // Never infer the current mode from a click or from another session.
        // The session's agentTeam projection is the only source of truth.
      } catch {
        feedback.textContent = L('无法确认团队协作设置已保存，请在原生菜单中检查。', 'Could not confirm the saved team setting. Check the native menu.');
        feedback.hidden = false;
      } finally { pending = false; paint(); }
    }
    toggle.onclick = () => {
      if (locked()) return;
      if (enabled && hasUsedModel) confirmDisable();
      else void save(!enabled);
    };

    return {
      sync(mode, selection, isChild) {
        enabled = mode?.enabled;
        hasUsedModel = selection == null ? undefined : selection.lastUsed != null;
        child = isChild;
        paint();
      },
      mount(before, trigger, signal) {
        anchor = trigger;
        before.before(row);
        const unsubscribe = directory.store.subscribe(paint);
        const observer = new MutationObserver(paint);
        observer.observe(trigger, {attributes: true, attributeFilter:['disabled','aria-busy']});
        signal.addEventListener('abort', () => {
          observer.disconnect();
          unsubscribe();
          cancelConfirmation();
          row.remove();
          anchor = null;
        }, {once:true});
        paint();
      },
    };
  }
  window.PrismDshTeam = Object.freeze({ create });
})();
