/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/blob/f7568ce/animated-icons.js
 * SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-12-11: mount four original micro-animation glyphs on
 * equivalent DeepSeek Harness Alpha 4 actions; preserve native controls.
 */
(() => {
  'use strict';

  const installKey = Symbol.for('obsidian-prism-dsh.visual-accents');
  const body = document.body;
  if (window[installKey] || !body) return;

  const svgNS = 'http://www.w3.org/2000/svg';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const forcedColors = window.matchMedia('(forced-colors: active)');
  const actions = new AbortController();
  const passive = { passive: true, signal: actions.signal };
  // Published aria-label strings for these two Alpha 4 action ids. User
  // messages, names, credentials, and React internals never enter the adapter.
  const labels = {
    session: new Set(['新建会话', 'New session', '新規セッション', 'Nueva sesión', 'Nouvelle séance', 'Neue Sitzung', 'Новая сессия', 'Nova sessão']),
    commands: new Set(['添加文件或调用指令', 'Add files or run commands', 'ファイルを追加またはコマンドを実行', 'Agregar archivos o ejecutar comandos', 'Ajouter des fichiers ou exécuter des commandes', 'Fügen Sie Dateien hinzu oder führen Sie Befehle aus', 'Добавляйте файлы или запускайте команды', 'Adicione arquivos ou execute comandos']),
    send: new Set(['发送消息', 'Send message', 'メッセージを送信', 'Enviar mensaje', 'Envoyer le message', 'Nachricht senden', 'Отправить сообщение', 'Enviar mensagem']),
  };
  let mounted = null;

  function element(tag, attrs, ...children) {
    const node = document.createElementNS(svgNS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    if (children.length) node.append(...children);
    return node;
  }

  const path = (d, part, attrs) => element('path', { d, ...(part ? { 'data-prism-icon-part': part } : {}), ...attrs });
  const group = (part, ...children) => element('g', { 'data-prism-icon-part': part }, ...children);
  // Artwork preserved from the upstream panel-left, sparkles-pen, plus-spin,
  // and arrow-up-launch templates at f7568ce.
  const templates = {
    panel: () => [element('rect', { x: 3, y: 4, width: 18, height: 16, rx: 3 }), path('M9.2 4v16', 'rail')],
    session: () => [path('M11 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V13'),
      group('pen', path('M16.4 3.9a1.9 1.9 0 0 1 2.7 2.7L11.5 14.2l-3.4.8.8-3.4 7.5-7.7Z')),
      path('M19 2.2v2.6M17.7 3.5h2.6', 'spark', { 'stroke-width': 1.6 })],
    commands: () => [group('plus', path('M12 5v14M5 12h14'))],
    send: () => [group('arrow', path('M12 19V5'), path('m6.2 10.8 5.8-5.8 5.8 5.8'))],
  };

  function enabled() {
    return body.dataset.prismIcons === 'on' && !document.hidden && !reduced.matches && !forcedColors.matches;
  }

  function actionFor(button) {
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return null;
    if (button.hasAttribute('data-sidebar-opener')) return 'panel';
    const label = button.getAttribute('aria-label');
    if (labels.session.has(label)) return 'session';
    if (!button.closest('[data-composer-card]')) return null;
    if (button.getAttribute('aria-haspopup') === 'listbox' && labels.commands.has(label)) return 'commands';
    if (button.getAttribute('aria-busy') === 'false' && labels.send.has(label)) return 'send';
    return null;
  }

  function buttonOf(target) {
    return target instanceof Element ? target.closest('button') : null;
  }

  function detach() {
    if (!mounted) return;
    mounted.observer.disconnect();
    mounted.native.removeAttribute('data-prism-original-glyph');
    mounted.svg.remove();
    mounted = null;
  }

  function activate(button) {
    if (!enabled() || button === mounted?.button) return;
    const action = actionFor(button);
    if (!action) return;
    const native = button.querySelector(':scope > svg:not([data-prism-animated-glyph])');
    if (!native) return;
    detach();

    const width = Number(native.getAttribute('width'));
    const size = width >= 12 && width <= 32 ? width : 16;
    const svg = element('svg', {
      width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
      'aria-hidden': 'true', focusable: 'false', 'data-prism-animated-glyph': action,
    }, ...templates[action]());
    const observer = new MutationObserver(() => {
      if (actionFor(button) !== action || native.parentElement !== button || svg.parentElement !== button) detach();
    });

    native.setAttribute('data-prism-original-glyph', '');
    button.append(svg);
    mounted = { button, native, svg, observer, action };
    observer.observe(button, { childList: true, attributes: true, attributeFilter: ['aria-label', 'aria-busy', 'disabled', 'aria-disabled', 'aria-haspopup'] });
  }

  function pointerEnter(event) {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    const button = buttonOf(event.target);
    if (button && !(event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) activate(button);
  }

  function pointerLeave(event) {
    const button = mounted?.button;
    if (!button || buttonOf(event.target) !== button || button === document.activeElement) return;
    if (!(event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) detach();
  }

  function focusOut(event) {
    const button = mounted?.button;
    if (button && buttonOf(event.target) === button && !button.matches(':hover')) detach();
  }

  function startLaunch(event) {
    if (mounted?.action === 'send' && buttonOf(event.target) === mounted.button) {
      mounted.svg.setAttribute('data-prism-launching', '');
    }
  }

  const appearance = new MutationObserver(() => { if (!enabled()) detach(); });
  appearance.observe(body, { attributes: true, attributeFilter: ['data-prism-icons'] });
  document.addEventListener('pointerover', pointerEnter, passive);
  document.addEventListener('pointerout', pointerLeave, passive);
  document.addEventListener('focusin', event => activate(buttonOf(event.target)), passive);
  document.addEventListener('focusout', focusOut, passive);
  document.addEventListener('click', startLaunch, { ...passive, capture: true });
  document.addEventListener('visibilitychange', () => { if (!enabled()) detach(); }, passive);
  window.addEventListener('blur', detach, passive);
  reduced.addEventListener('change', () => { if (!enabled()) detach(); }, passive);
  forcedColors.addEventListener('change', () => { if (!enabled()) detach(); }, passive);

  window[installKey] = { dispose() {
    actions.abort();
    appearance.disconnect();
    detach();
    delete window[installKey];
  } };
})();
