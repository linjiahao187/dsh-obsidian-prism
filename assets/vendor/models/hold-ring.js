/* Obsidian Prism v1.0.9 — Copyright (C) 2026 RMvdesi, GPL-3.0-only.
 * Modified 2026-12-14. Extracted the long press indicator from
 * vendor/periodic-picker/periodic-2d-sync.js for the native DSH trigger.
 */
(() => {
  'use strict';
  const isFn = value => typeof value === 'function';
  function resolveHoldRingStops(p) {
    if (p.accent === 'cobalt') return { track: p.isLight ? 'rgba(37,99,235,0.16)' : 'rgba(102,157,246,0.20)', stops: p.isLight ? [['0%', '#3B82F6'], ['100%', '#1D4ED8']] : [['0%', '#8AC4FF'], ['100%', '#4F8BFF']] };
    if (p.accent === 'iris') return { track: p.isLight ? 'rgba(124,58,237,0.16)' : 'rgba(165,138,248,0.20)', stops: p.isLight ? [['0%', '#8B5CF6'], ['100%', '#5B21B6']] : [['0%', '#C4B5FD'], ['100%', '#8B5CF6']] };
    if (p.accent === 'amber') return { track: p.isLight ? 'rgba(180,83,9,0.18)' : 'rgba(242,184,75,0.20)', stops: p.isLight ? [['0%', '#D97706'], ['100%', '#B45309']] : [['0%', '#FDE68A'], ['100%', '#D97706']] };
    if (p.accent === 'mono') return { track: p.isLight ? 'rgba(15,23,42,0.15)' : 'rgba(212,215,224,0.18)', stops: p.isLight ? [['0%', '#475569'], ['100%', '#0F172A']] : [['0%', '#F2F4F8'], ['100%', '#9BA3B4']] };
    if (p.id === 'warm-dark') return { track: 'rgba(245,232,212,0.18)', stops: [['0%', '#F2B18C'], ['100%', '#D97757']] };
    if (p.id === 'alabaster-light') return { track: 'rgba(52,40,26,0.15)', stops: [['0%', '#D97757'], ['100%', '#A8431E']] };
    if (p.isLight) return { track: 'rgba(15,23,42,0.14)', stops: [['0%', '#3B82F6'], ['100%', '#1D4ED8']] };
    return { track: 'rgba(218,228,255,0.16)', stops: [['0%', '#8AC4FF'], ['100%', '#669DF6']] };
  }

  function spawnHoldRing(doc, rt, sty, btn, reqRaf, holdOpenDelayMs, holdRingDelayMs) {
    if (!doc || !doc.body || !btn || !isFn(btn.getBoundingClientRect)) return null;
    var rect = btn.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    var spec = resolveHoldRingStops(sty.resolvePrismThemeProfile(doc, rt));
    var pad = 2, w = Math.round(rect.width + pad * 2), h = Math.round(rect.height + pad * 2);
    var rw = Math.max(2, w - 2), rh = Math.max(2, h - 2), maxR = Math.min(rw, rh) / 2, r = maxR;
    try {
      if (rt && isFn(rt.getComputedStyle)) {
        var parsedR = parseFloat((rt.getComputedStyle(btn) || {}).borderRadius);
        if (Number.isFinite(parsedR) && parsedR >= 0) r = Math.min(maxR, parsedR + pad - 1);
      }
    } catch (e) {}
    var rStr = r.toFixed(2);
    var wrap = sty.markPeriodicOwnedRoot(sty.mkEl(doc, 'div', 'ag-pp-hold-ring'));
    sty.setStyleVar(wrap, 'left', Math.round(rect.left - pad) + 'px');
    sty.setStyleVar(wrap, 'top', Math.round(rect.top - pad) + 'px');
    sty.setStyleVar(wrap, 'width', w + 'px');
    sty.setStyleVar(wrap, 'height', h + 'px');
    var svg = sty.mkSvg(doc, 'svg', { viewBox: '0 0 ' + w + ' ' + h, fill: 'none', 'aria-hidden': 'true' }), defs = sty.mkSvg(doc, 'defs');
    var grad = sty.mkSvg(doc, 'linearGradient', { id: 'ag-pp-ring-grad', x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
    for (var i = 0; i < spec.stops.length; i += 1) grad.appendChild(sty.mkSvg(doc, 'stop', { offset: spec.stops[i][0], 'stop-color': spec.stops[i][1] }));
    defs.appendChild(grad); svg.appendChild(defs);
    svg.appendChild(sty.mkSvg(doc, 'rect', { x: '1', y: '1', width: String(rw), height: String(rh), rx: rStr, ry: rStr, stroke: spec.track, 'stroke-width': '0.9' }));
    var prog = sty.mkSvg(doc, 'rect', { x: '1', y: '1', width: String(rw), height: String(rh), rx: rStr, ry: rStr, pathLength: '1', stroke: 'url(#ag-pp-ring-grad)', 'stroke-width': '1.4', 'stroke-linecap': 'round', 'stroke-dasharray': '1' });
    svg.appendChild(prog); wrap.appendChild(svg); doc.body.appendChild(wrap);
    var reduced = Boolean(sty && isFn(sty.isReducedMotion) && sty.isReducedMotion(doc, rt));
    var cRaf = rt && isFn(rt.cancelAnimationFrame) ? rt.cancelAnimationFrame.bind(rt) : null;
    var stopped = false, anim = null;
    var handle = {
      el: wrap,
      raf: 0,
      anim: null,
      stop: function () {
        stopped = true;
        if (anim) {
          try { if (isFn(anim.cancel)) anim.cancel(); } catch (e2) {}
          anim = null;
          handle.anim = null;
        }
        if (handle.raf && cRaf) cRaf(handle.raf);
        handle.raf = 0;
      },
      remove: function () {
        handle.stop();
        sty.safeRemove(wrap);
      },
    };
    if (reduced) {
      prog.setAttribute('stroke-dashoffset', '0');
      prog.setAttribute('opacity', '0.78');
      return handle;
    }
    prog.setAttribute('stroke-dashoffset', '1');
    var remainMs = Math.max(80, (Number(holdOpenDelayMs) || 420) - (Number(holdRingDelayMs) || 110));
    if (isFn(prog.animate)) {
      try {
        anim = prog.animate([{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }], { duration: remainMs, easing: 'linear', fill: 'forwards' });
      } catch (e3) { anim = null; }
      if (anim) {
        handle.anim = anim;
        return handle;
      }
    }
    var nowMs = function () { return rt && rt.performance && isFn(rt.performance.now) ? rt.performance.now() : Date.now(); };
    var startMs = nowMs();
    var step = function () {
      handle.raf = 0;
      if (stopped || (doc && doc.hidden) || wrap.isConnected === false) return;
      var p = Math.max(0, Math.min(1, (nowMs() - startMs) / remainMs));
      prog.setAttribute('stroke-dashoffset', p >= 1 ? '0' : (1 - p).toFixed(4));
      if (p < 1 && reqRaf) handle.raf = reqRaf(step);
    };
    if (reqRaf) handle.raf = reqRaf(step);
    else prog.setAttribute('stroke-dashoffset', '0');
    return handle;
  }
  window.PrismDshHoldRing = spawnHoldRing;
})();
