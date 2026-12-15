/* Obsidian Prism adaptation for DeepSeek Harness. SPDX-License-Identifier: GPL-3.0-only */
(() => {
  'use strict';
  const original = window.__agPrismDockModules?.mascot;
  const rig = window.__agDualMascotRig;
  if (!original || !rig) return;
  const settingsWatchers = new Set();

  // The upstream daemon installs this alias before it opens the casting stage.
  window.__agStarTavernStage = window.__agStarTavernStageWebGL;

  function contextFor(host, ctx) {
    const local = !host.getRootNode().host?.matches('[data-testid="ag-prism-dock-host"]') &&
      !host.closest('.prism-dock');
    const getConfig = () => window.__agPrismDockStore?.getState()?.config || ctx.state?.config || {};
    const state = { ...ctx.state, get config() { return getConfig(); } };
    if (local) state.open = !host.hidden;
    const callDock = (action, payload) => {
      if (ctx.callDock) return ctx.callDock(action, payload);
      return Promise.resolve(window.__agPrismDockCall?.(JSON.stringify({ action, payload })));
    };
    const native = { ...ctx, state, getConfig, callDock };
    native.disableModuleWithUndo = opts => native.bridges?.disableModuleWithUndo?.({ ctx: native, ...opts })
      ?? window.__agPrismDockBridges?.disableModuleWithUndo?.({ ctx: native, ...opts });
    if (local) {
      // Native settings embeds the same tabs in a different shadow tree.
      native.hostEl = null;
      native.shadow = null;
      native.openModal = null;
      native.onTabCleanup = cleanup => {
        let watcher;
        let cancelled = false;
        const release = () => {
          cancelled = true;
          watcher?.disconnect();
          settingsWatchers.delete(release);
        };
        queueMicrotask(() => {
          if (cancelled) return;
          if (!host.isConnected) { cleanup(); return; }
          const root = host.getRootNode();
          watcher = new MutationObserver(() => {
            if (host.isConnected) return;
            release();
            cleanup();
          });
          watcher.observe(root, { childList: true, subtree: true });
          if (root !== document) watcher.observe(document.body, { childList: true, subtree: true });
          settingsWatchers.add(release);
        });
        return release;
      };
    }
    return native;
  }

  window.__agPrismDshMascotDock = {
    normalizeRoster: raw => rig.normalizeMascotValue(raw, 'off'),
    render(host, ctx) { original.render(host, contextFor(host, ctx)); },
    getSearchItems(ctx) { return original.getSearchItems(ctx); },
    dispose() {
      for (const release of settingsWatchers) release();
      original.dispose?.();
      window.__agPrismMascotCodexUi?.dispose(document);
    },
  };
})();
