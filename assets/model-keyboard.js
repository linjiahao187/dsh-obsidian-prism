/* Obsidian Prism, Copyright (C) 2026 RMvdesi. GPL-3.0-only.
 * DSH adapter for the original WebGL2 keyboard, materials, and OLED painter.
 */
(() => {
  'use strict';
  const files = ['pbr-grain-assets.js', 'oled-cyber-screen.js', 'audio-fx.js', 'keyboard-3d-gl.js'];
  const L = (zh, en) => (document.documentElement.dataset.agCsLanguage || document.documentElement.lang || 'zh-CN').startsWith('zh') ? zh : en;
  let loading;
  function load() {
    if (!loading) loading = files.reduce((prev, file) => prev.then(() => new Promise((yes, no) => {
      const script = document.createElement('script');
      script.src = '/api/obsidian-prism/keyboard/' + file;
      script.onload = () => { script.remove(); yes(); };
      script.onerror = () => { script.remove(); no(new Error(file)); };
      document.head.append(script);
    })), Promise.resolve()).then(() => window.__agPrismKeyboard3D).catch(error => {
      loading = undefined;
      throw error;
    });
    return loading;
  }
  function create({ container, before, slots, onHover, onSelect, onEffort }) {
    const holder = document.createElement('section');
    holder.className = 'prism-dsh-3d';
    holder.dataset.prismKeyboardMode = 'loading';
    const canvas = document.createElement('canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'region');
    canvas.setAttribute('aria-label', L('Prism 3D 元素周期键盘。方向键定位，回车选择。', 'Prism 3D periodic keyboard. Arrows move between models. Enter selects.'));
    const toolbar = document.createElement('div');
    toolbar.className = 'prism-dsh-3d-toolbar';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = L('切到 2D', 'Switch to 2D');
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = L('重置视角', 'Reset view');
    toolbar.append(toggle, reset);
    const message = document.createElement('span');
    message.setAttribute('role', 'status');
    toolbar.prepend(message);
    holder.append(toolbar, canvas);
    container.insertBefore(holder, before);
    const events = new AbortController();
    const options = { signal: events.signal };
    let renderer;
    let stage;
    let want3d = true;
    let dead = false;
    let drag;
    let hovering = null;
    let lastWave = 0;
    function syncState(value) {
      stage = value;
      canvas.setAttribute('aria-busy', String(Boolean(stage.busy)));
      if (renderer) populateStatus();
      if (!renderer) return;
      const profile = value.profile;
      renderer.setState({
        themeProfile: profile, stageMode: 'drawer', selectedZ: value.selectedZ,
        hoveredZ: value.hoveredZ, availableByZ: value.availableByZ,
        reducedMotion: value.motionTier === 'off', motionLevel: value.motionTier,
        deckInfo: value.deckInfo, targetFps: value.targetFps,
      });
    }
    function update() {
      const ready = Boolean(renderer) && want3d;
      holder.classList.toggle('is-active', ready);
      if (ready) before.style.setProperty('display', 'none', 'important');
      else before.style.removeProperty('display');
      toggle.textContent = ready ? L('切到 2D', 'Switch to 2D') : L('切到 3D', 'Switch to 3D');
      if (ready) {
        const box = canvas.getBoundingClientRect();
        if (box.width > 2 && box.height > 2) renderer.resize(box.width, box.height, devicePixelRatio);
      }
      renderer?.setPaused(!ready || document.hidden);
    }
    function populateStatus() {
      message.textContent = stage?.deckInfo?.isAvailable && stage.deckInfo.title ? stage.deckInfo.title :
        L('拖动旋转 · 点击点亮的键', 'Drag to rotate · select a lit key');
    }
    function select(z) {
      if (stage?.busy || !stage?.availableByZ.has(z)) return;
      if (performance.now() - lastWave > 90 && stage.motionTier !== 'off') {
        lastWave = performance.now();
        renderer.triggerWaveRipple(z);
      }
      onSelect(z);
    }
    function highlight(z) {
      if (z === hovering) return;
      hovering = z;
      onHover(z);
    }
    const resize = new ResizeObserver(update);
    resize.observe(holder);
    toggle.addEventListener('click', () => { want3d = !want3d; update(); }, options);
    reset.addEventListener('click', () => renderer?.resetChassisOrbit(), options);
    document.addEventListener('visibilitychange', update, options);
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !renderer) return;
      drag = { x: event.clientX, y: event.clientY, moved: false };
      canvas.setPointerCapture(event.pointerId);
    }, options);
    canvas.addEventListener('pointermove', event => {
      if (!renderer) return;
      const { clientX: x, clientY: y } = event;
      if (drag && (Math.hypot(x - drag.x, y - drag.y) > 3 || drag.moved)) {
        renderer.dragChassisOrbitDelta(x - drag.x, y - drag.y);
        drag = { x, y, moved: true };
        return;
      }
      renderer.setPointerClient(x, y, true);
      const hit = renderer.pick(x, y);
      const z = hit?.kind === 'key' && hit.available ? hit.z : null;
      canvas.style.cursor = z === null ? 'grab' : 'pointer';
      highlight(z);
    }, options);
    canvas.addEventListener('pointerleave', () => {
      renderer?.setPointerClient(0, 0, false);
      highlight(null);
    }, options);
    canvas.addEventListener('pointerup', event => {
      if (!renderer) return;
      const moved = drag?.moved;
      drag = null;
      renderer.endChassisOrbitDrag();
      if (moved) return;
      const hit = renderer.pick(event.clientX, event.clientY);
      if (hit?.kind === 'key' && hit.available) select(hit.z);
      if (hit?.kind === 'effort' && !stage?.busy && stage?.deckInfo?.isAvailable) onEffort?.(hit.effort);
    }, options);
    canvas.addEventListener('pointercancel', () => { drag = null; renderer?.endChassisOrbitDrag(); }, options);
    canvas.addEventListener('keydown', event => {
      if (!renderer || !stage || stage.busy || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      const key = event.key;
      const zList = [...stage.availableByZ.keys()];
      if (!zList.length) return;
      if (key === 'Enter' || key === ' ') {
        event.preventDefault();
        select(hovering ?? stage.selectedZ ?? zList[0]);
        return;
      }
      const directions = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      if (!Object.hasOwn(directions, key) && key !== 'Home' && key !== 'End') return;
      event.preventDefault();
      const from = zList.indexOf(hovering ?? stage.selectedZ);
      const next = key === 'Home' ? 0 : key === 'End' ? zList.length - 1 :
        from === -1 ? (directions[key] < 0 ? zList.length - 1 : 0) : (from + directions[key] + zList.length) % zList.length;
      highlight(zList[next]);
    }, options);
    message.textContent = L('正在载入原版 3D 键盘', 'Loading the original 3D keyboard');
    toggle.disabled = reset.disabled = true;
    load().then(factory => {
      if (dead) return;
      renderer = factory?.createKeyboard3DRenderer({ canvas, doc: document, root: window,
        slots, enableAuxPad: false });
      if (!renderer || renderer.getRendererMode() !== 'webgl2') throw new Error('WebGL2');
      holder.dataset.prismKeyboardMode = 'webgl2';
      populateStatus();
      toggle.disabled = reset.disabled = false;
      if (stage) syncState(stage);
      update();
      if (stage?.motionTier !== 'off') renderer.triggerIntroWake();
    }).catch(() => {
      if (dead) return;
      renderer?.dispose();
      renderer = undefined;
      holder.dataset.prismKeyboardMode = 'fallback';
      message.textContent = L('WebGL2 暂不可用，已显示 2D 周期表', 'WebGL2 unavailable. Showing the 2D picker.');
      update();
    });
    return {
      sync: syncState,
      dispose() {
        dead = true;
        events.abort();
        resize.disconnect();
        renderer?.dispose();
        before.style.removeProperty('display');
        holder.remove();
      },
    };
  }
  window.PrismDshKeyboard = Object.freeze({ create });
})();
