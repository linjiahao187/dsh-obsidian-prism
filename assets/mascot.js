/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/blob/f7568ce/dual-mascot-rig.js
 * SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-12-11: attach the upstream mascot rig to DeepSeek Harness.
 */
(() => {
  'use strict';
  const key = Symbol.for('obsidian-prism-dsh.mascot');
  const rigModule = window.__agDualMascotRig;
  if (window[key] || !document.body || !rigModule) return;

  const body = document.body;
  const cardSelector = '[data-composer-card]';
  const chatSelector = '[data-conversation-content]';
  const actorSelector = '[data-mascot-id]';
  const runningSelector = '[data-chat-running]:not([data-holding]),[data-streaming="true"]';
  const signalSelector = `${cardSelector},${chatSelector},${runningSelector},[data-sending]`;
  const systemMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const forcedColors = window.matchMedia('(forced-colors: active)');
  const lifecycle = new AbortController();
  const listen = { signal: lifecycle.signal, passive: true };
  const keyboard = { signal: lifecycle.signal };
  let card = null;
  let requestedCard = null;
  let stage = null;
  let rig = null;
  let mode = 'off';
  let frame = 0;
  let running = false;
  let sending = false;
  let parked = false;

  const reduced = () => forcedColors.matches || (body.dataset.prismMotion
    ? body.dataset.prismMotion === 'off' : systemMotion.matches);
  const visible = node => Boolean(node?.isConnected && !node.closest('[hidden],[inert]') && node.getClientRects().length);
  const runSignals = next => {
    const pane = next?.closest(chatSelector);
    return {
      streaming: Boolean(pane?.querySelector(runningSelector)),
      submitting: Boolean(next?.querySelector('[data-sending]')),
    };
  };

  function syncRig() {
    if (!rig) return;
    const { streaming, submitting } = runSignals(card);
    rig.setState({ mascot: mode, streaming, reducedMotion: reduced() });
    if (submitting && !sending) rig.notify('send');
    if (running && !streaming) rig.notify('streamDone');
    running = streaming;
    sending = submitting;
    stage.dataset.prismMascotStage = mode;
    for (const actor of stage.querySelectorAll(actorSelector)) actor.setAttribute('tabindex', '0');
  }

  function detach() {
    rig?.dispose();
    stage?.remove();
    viewport.disconnect();
    rig = stage = card = requestedCard = null;
    parked = running = sending = false;
  }

  function attach(next) {
    card = next;
    requestedCard = null;
    stage = document.createElement('div');
    stage.className = 'ag-cs-dual-stage';
    stage.dataset.prismMascotStage = mode;
    stage.setAttribute('role', 'group');
    stage.setAttribute('aria-label', 'Prism Mascot');
    card.append(stage);
    const { streaming, submitting } = runSignals(card);
    running = streaming;
    sending = submitting;
    rig = rigModule.mountDualMascotStage(stage, {
      mascot: mode,
      camp: 'deepseek',
      streaming,
      reducedMotion: reduced(),
      motionReduced: reduced,
      scrollBottomScope: chatSelector,
      scrollBottomSelector: 'button[class$="_toBottom"]',
    });
    rig?.setHabitatPreview('auto');
    viewport.observe(card);
    syncRig();
  }

  function moveStage(next) {
    if (requestedCard === next) return;
    requestedCard = next;
    const from = card;
    const movingStage = stage;
    const settle = () => {
      if (requestedCard !== next || stage !== movingStage) return false;
      requestedCard = null;
      if (!visible(next)) { schedule(); return false; }
      const signals = runSignals(next);
      running = signals.streaming;
      sending = signals.submitting;
      viewport.unobserve(card);
      next.append(stage);
      card = next;
      stage.hidden = false;
      if (parked) rig.park(false);
      parked = false;
      viewport.observe(card);
      syncRig();
      return true;
    };
    const hop = window.__agPrismMascotHop?.runMascotHopTransition({
      stageEl: stage, fromAnchor: from, toAnchor: next, onCommitAnchor: settle,
      motionLevel: body.dataset.prismMotion, reducedMotion: reduced(),
    });
    if (!hop?.animated) settle();
  }

  function reconcile() {
    frame = 0;
    if (mode === 'off') return;
    const active = document.activeElement?.closest(cardSelector);
    const next = visible(active) ? active : visible(card) ? card : [...body.querySelectorAll(cardSelector)].find(visible);
    if (!next) { detach(); return; }
    if (!stage?.isConnected) { detach(); attach(next); return; }
    if (card !== next) moveStage(next);
    else if (requestedCard && requestedCard !== next) {
      requestedCard = null;
      window.__agPrismMascotHop?.cancelForStage(stage);
    }
    syncRig();
  }

  function schedule() {
    if (mode !== 'off' && !frame) frame = window.requestAnimationFrame(reconcile);
  }

  const viewport = new IntersectionObserver(entries => {
    const current = entries.find(entry => entry.target === card);
    if (!current || !rig) return;
    const hide = !current.isIntersecting;
    if (hide !== parked) {
      parked = hide;
      stage.hidden = hide;
      rig.park(hide);
    }
  });

  function affectsMascot(node) {
    return node instanceof Element && (node.matches(signalSelector) || Boolean(node.querySelector(signalSelector)));
  }
  const structure = new MutationObserver(changes => {
    if ((stage && !stage.isConnected) || changes.some(change => {
      if (change.type === 'attributes') return !stage?.contains(change.target);
      return [...change.addedNodes, ...change.removedNodes].some(affectsMascot);
    })) schedule();
  });

  function configure() {
    const requested = rigModule.normalizeMascotValue(body.dataset.prismMascot, 'off');
    if (requested !== mode) {
      if (requested === 'off') {
        structure.disconnect();
        detach();
      } else if (mode === 'off') {
        structure.observe(body, { subtree: true, childList: true, attributes: true,
          attributeFilter: ['data-sending', 'data-chat-running', 'data-streaming', 'data-holding', 'hidden', 'inert'] });
      }
      mode = requested;
    }
    schedule();
  }

  const settings = new MutationObserver(configure);
  settings.observe(body, { attributes: true, attributeFilter: ['data-prism-mascot', 'data-prism-motion'] });
  document.addEventListener('focusin', schedule, listen);
  document.addEventListener('visibilitychange', schedule, listen);
  window.addEventListener('resize', schedule, listen);
  systemMotion.addEventListener('change', schedule, listen);
  forcedColors.addEventListener('change', schedule, listen);
  document.addEventListener('input', event => {
    if (!rig || !card?.contains(event.target) || !event.target.closest?.('[data-composer-input]')) return;
    // Pass only a punctuation class to the rig. It needs no composer text.
    const end = event.data?.slice?.(-1);
    rig.onUserType(end === '?' || end === '？' ? '?' : end === '!' || end === '！' ? '!' : '');
  }, listen);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const actor = event.target.closest?.(actorSelector);
    if (!actor || !stage?.contains(actor)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) rig?.poke(actor.dataset.mascotId);
  }, { ...keyboard, capture: true });
  document.addEventListener('click', event => {
    if (stage?.contains(event.target)) event.stopPropagation();
  }, { ...keyboard, capture: true });

  window[key] = { dispose() {
    lifecycle.abort();
    settings.disconnect();
    structure.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
    detach();
    window.__agPrismMascotHop?.dispose(document);
    window.__agPrismDshMascotDock?.dispose();
    delete window[key];
  } };
  configure();
})();
