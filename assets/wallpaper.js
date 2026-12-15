/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/tree/v1.0.9
 * SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-12-11: mount Ch7 optical worlds in DeepSeek Harness.
 */

(() => {
  'use strict';

  if (window.PrismDshWallpaper || !document.body) return;
  const body = document.body;
  const paths = {
    daylight: '/api/obsidian-prism/assets/daylight-blinds.avif',
    daylightDepth: '/api/obsidian-prism/assets/daylight-blinds-depth.png',
    meta: '/api/obsidian-prism/wallpaper/meta',
    file: '/api/obsidian-prism/wallpaper/file',
    clear: '/api/obsidian-prism/wallpaper/clear',
  };
  const choices = new Set([
    'obsidian-caustics', 'daylight-blinds', 'liquid-mica', 'obsidian-facets', 'monolith-meridian', 'local',
  ]);
  const themeOptions = {
    obsidian: { theme: 'dark', palette: 'obsidian', lightPreset: 'crystal' },
    warm: { theme: 'dark', palette: 'warm', lightPreset: 'crystal' },
    crystal: { theme: 'light', palette: 'obsidian', lightPreset: 'crystal' },
    alabaster: { theme: 'light', palette: 'obsidian', lightPreset: 'alabaster' },
  };
  const motionOptions = new Set(['off', 'subtle', 'standard', 'ultra']);
  const moods = new Set(['auto', 'editorial', 'focus', 'immersive']);
  const stages = new Set(['melt', 'island', 'aperture']);
  const tintOptions = { cobalt: 'blue', iris: 'violet', amber: 'amber' };
  const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
  const videoTypes = new Set(['video/mp4', 'video/webm']);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const forcedColors = window.matchMedia('(forced-colors: active)');
  const events = new AbortController();
  const layer = document.createElement('div');
  layer.className = 'prism-dsh-wallpaper';
  layer.setAttribute('aria-hidden', 'true');
  layer.hidden = true;

  let mode = 'off';
  let item = '';
  let generation = 0;
  let media = null;
  let staticImage = null;
  let renderer = null;
  let depthRenderer = null;
  let pendingPicker = null;
  let disposed = false;
  let tintFrame = 0;
  let sampledMedia = null;
  let sampledColor = null;

  const isOff = value => value === 'off' || value === 'false' || value === '0';

  function motion() {
    if (isOff(body.dataset.prismWallpaperMotion)) return 'off';
    const value = body.dataset.prismMotion;
    return motionOptions.has(value) ? value : 'standard';
  }

  function wallpaperPaused() {
    return !isOff(body.dataset.prismWallpaperPauseOnBlur) &&
      (document.hidden || !document.hasFocus());
  }

  function animate() {
    return !wallpaperPaused() && !reduceMotion.matches && !forcedColors.matches && motion() !== 'off';
  }

  function boundSetting(key, fallback, max = 100) {
    const value = body.dataset[key];
    if (value === undefined || value === '' || !Number.isFinite(Number(value))) return fallback;
    return Math.max(0, Math.min(max, Number(value)));
  }

  function refreshOptics() {
    layer.style.setProperty('--prism-wallpaper-opacity', boundSetting('prismWallpaperOpacity', 36) / 100);
    layer.style.setProperty('--prism-wallpaper-blur', `${boundSetting('prismWallpaperBlur', 0, 24)}px`);
    layer.style.setProperty('--prism-wallpaper-dim', `${boundSetting('prismWallpaperDim', 48)}%`);
    const { prismWallpaperMood: mood, prismWallpaperStage: stage, prismWallpaperFit: fit,
      prismWallpaperBottomAura: aura, prismWallpaperAdaptiveTint: tint } = body.dataset;
    layer.dataset.stage = stages.has(stage) ? stage : 'melt';
    layer.dataset.mood = moods.has(mood) ? mood : 'auto';
    layer.dataset.fit = fit === 'contain' && mode === 'local' ? 'contain' : 'cover';
    layer.dataset.aura = isOff(aura) ? 'off' : 'on';
    layer.dataset.tint = isOff(tint) ? 'off' : 'on';
    body.dataset.prismWallpaperOpticsStage = layer.dataset.stage;
    body.dataset.prismWallpaperOpticsMood = layer.dataset.mood;
  }

  function applyTint(source, force = false) {
    const enabled = layer.dataset.tint !== 'off';
    if (!enabled) {
      body.style.removeProperty('--prism-wallpaper-tint');
      return;
    }
    if (source && (sampledMedia !== source || force)) {
      try {
        const sample = document.createElement('canvas');
        sample.width = 16;
        sample.height = 10;
        const picker = sample.getContext('2d', { willReadFrequently: true });
        picker.drawImage(source, 0, 0, sample.width, sample.height);
        const pixels = picker.getImageData(0, 0, sample.width, sample.height).data;
        const sums = [0, 0, 0];
        let total = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          const [red, green, blue, alpha] = pixels.subarray(index, index + 4);
          const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
          const weight = alpha / 255 * (0.2 + chroma / 255);
          sums[0] += red * weight;
          sums[1] += green * weight;
          sums[2] += blue * weight;
          total += weight;
        }
        if (total > 0) {
          sampledMedia = source;
          sampledColor = `rgb(${sums.map(sum => Math.round(sum / total)).join(' ')})`;
        }
      } catch {
        // An unready frame cannot supply a tint.
      }
    }
    if (sampledColor) body.style.setProperty('--prism-wallpaper-tint', sampledColor);
  }

  function reveal(type) {
    layer.dataset.kind = type;
    layer.hidden = false;
    body.setAttribute('data-prism-wallpaper-active', '');
  }

  function resetLayer() {
    window.cancelAnimationFrame(tintFrame);
    if (renderer) renderer.destroy();
    depthRenderer?.destroy();
    renderer = null;
    depthRenderer = null;
    if (media instanceof HTMLVideoElement) {
      media.pause();
      media.removeAttribute('src');
      media.load();
    }
    media = null;
    staticImage = null;
    sampledMedia = null;
    sampledColor = null;
    layer.replaceChildren();
    delete layer.dataset.depth;
    layer.hidden = true;
    layer.style.removeProperty('--prism-wallpaper-parallax-x');
    layer.style.removeProperty('--prism-wallpaper-parallax-y');
    body.removeAttribute('data-prism-wallpaper-active');
    body.style.removeProperty('--prism-wallpaper-tint');
  }

  function configureWorld(redraw = false) {
    if (!renderer) return;
    renderer.configure({
      ...(themeOptions[body.dataset.prismPalette] ?? themeOptions.obsidian),
      useBuiltin: true,
      builtinId: mode,
      accentKey: tintOptions[body.dataset.prismAccent] ?? '',
      motion: motion(),
      vibe: 'ambient',
      disableParticles: motion() === 'off',
      maxDpr: 1.25,
      paused: wallpaperPaused(),
      reducedMotion: reduceMotion.matches,
      forceRedraw: redraw && !document.hidden,
    });
  }

  function showWorld() {
    const library = window.__agPrismWallpaperProcedural;
    if (!library?.createProceduralEngine) return;
    const background = document.createElement('canvas');
    background.className = 'prism-wallpaper-media';
    const atmosphere = document.createElement('canvas');
    atmosphere.className = 'prism-wallpaper-atmosphere';
    layer.replaceChildren(background, atmosphere);
    renderer = library.createProceduralEngine({ window, document, reducedMotion: reduceMotion.matches });
    renderer.attach(background, atmosphere);
    configureWorld(true);
    reveal('world');
    tintFrame = window.requestAnimationFrame(() => applyTint(background));
  }

  function configureDepth(redraw = false) {
    if (!depthRenderer) return;
    const moving = animate();
    if (!moving) depthRenderer.setPointer(0, 0);
    const exposure = boundSetting('prismWallpaperOpacity', 36) / 100;
    const editorial = layer.dataset.mood === 'editorial';
    depthRenderer.setParams({
      focalX: editorial ? 0.62 : 0.5,
      focalY: 0.42,
      agxMix: 0.68,
      exposure: 0.66 + (exposure - 0.05) / 0.9 * 0.56,
      blurPx: boundSetting('prismWallpaperBlur', 0, 18),
      parallaxStrength: moving ? 0.018 : 0,
      reducedMotion: !moving,
      paused: wallpaperPaused(),
      immediate: !moving,
    });
    if (redraw) depthRenderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    if (!document.hidden && (redraw || !moving)) depthRenderer.renderOnce();
  }

  function showDaylightDepth(beauty, attempt) {
    const shaders = window.__agPrismWpWebglStage;
    const performanceMode = document.documentElement.dataset.agCsPerfMode;
    if (!shaders?.createWebglStageRenderer || performanceMode === 'performance') return;

    const depth = new Image();
    depth.addEventListener('load', () => {
      if (attempt !== generation || disposed) return;
      const canvas = document.createElement('canvas');
      canvas.className = 'prism-wallpaper-media prism-wallpaper-optical';
      const stage = shaders.createWebglStageRenderer(canvas, { window, maxDpr: 1.25, performanceMode });
      if (!stage.supported || !stage.setImage(beauty, { immediate: true }) || !stage.setDepthMap(depth)) {
        stage.destroy();
        return;
      }
      depthRenderer = stage;
      configureDepth(true);
      canvas.addEventListener('webglcontextlost', () => {
        canvas.hidden = true;
        beauty.hidden = false;
        delete layer.dataset.depth;
      });
      canvas.addEventListener('webglcontextrestored', () => {
        if (!stage.isAlive()) return;
        configureDepth(true);
        canvas.hidden = false;
        beauty.hidden = true;
        layer.dataset.depth = 'on';
      });
      layer.append(canvas);
      beauty.hidden = true;
      layer.dataset.depth = 'on';
    }, { once: true });
    depth.src = paths.daylightDepth;
  }

  function syncMediaMotion() {
    if (media instanceof HTMLVideoElement) {
      if (animate()) void media.play().catch(() => {});
      else media.pause();
    }
    if (staticImage && media instanceof HTMLImageElement) {
      const still = !animate();
      if (still && !media.hidden && media.complete && media.naturalWidth) {
        staticImage.width = Math.min(1600, media.naturalWidth);
        staticImage.height = Math.round(staticImage.width * media.naturalHeight / media.naturalWidth);
        staticImage.getContext('2d')?.drawImage(media, 0, 0, staticImage.width, staticImage.height);
      }
      media.hidden = still;
      staticImage.hidden = !still;
    }
  }

  function showImage(url, type, attempt) {
    const picture = document.createElement('img');
    picture.className = 'prism-wallpaper-media';
    picture.alt = '';
    picture.draggable = false;
    picture.addEventListener('load', () => {
      if (attempt !== generation || disposed) return;
      media = picture;
      layer.replaceChildren(picture);
      if (type === 'image/gif') {
        staticImage = document.createElement('canvas');
        staticImage.className = 'prism-wallpaper-media';
        layer.append(staticImage);
      }
      syncMediaMotion();
      reveal(mode === 'daylight-blinds' ? 'daylight' : 'image');
      applyTint(picture);
      if (mode === 'daylight-blinds') showDaylightDepth(picture, attempt);
    }, { once: true });
    picture.addEventListener('error', () => {
      if (attempt === generation && mode === 'daylight-blinds') showWorld();
    }, { once: true });
    picture.src = url;
  }

  function showVideo(url, attempt) {
    const video = document.createElement('video');
    video.className = 'prism-wallpaper-media';
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.addEventListener('loadeddata', () => {
      if (attempt === generation && !disposed) {
        reveal('video');
        syncMediaMotion();
        applyTint(video);
      }
    }, { once: true });
    layer.replaceChildren(video);
    media = video;
    video.src = url;
    // Metadata preloading alone may not decode a frame if playback is paused.
    if (animate()) syncMediaMotion();
    else video.preload = 'auto';
  }

  function itemQuery(path, id = '', version = '') {
    const query = new URLSearchParams();
    if (id) query.set('item', id);
    if (version) query.set('v', version);
    return query.size ? `${path}?${query}` : path;
  }

  async function readMetadata(url) {
    const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', signal: events.signal });
    if (!response.ok) throw new Error('暂时无法读取本地壁纸');
    return response.json();
  }

  function fetchMetadata(id = '') {
    return readMetadata(itemQuery(paths.meta, id));
  }

  function list() {
    return readMetadata(`${paths.meta}?all=1`).then(result => result.items);
  }

  function mediaUrl(data) {
    return itemQuery(paths.file, data.item, data.version);
  }

  async function showLocal(attempt) {
    try {
      const data = await fetchMetadata(item);
      if (attempt !== generation || disposed || !data.exists) return;
      const url = mediaUrl(data);
      if (imageTypes.has(data.type)) showImage(url, data.type, attempt);
      else if (videoTypes.has(data.type)) showVideo(url, attempt);
    } catch {
      // A missing or inaccessible upload leaves Harness's usual background visible.
    }
  }

  function refresh(reload = false) {
    if (disposed) return;
    if (!animate()) {
      layer.style.removeProperty('--prism-wallpaper-parallax-x');
      layer.style.removeProperty('--prism-wallpaper-parallax-y');
    }
    const selected = body.dataset.prismWallpaper;
    const next = choices.has(selected) && !forcedColors.matches ? selected : 'off';
    const nextItem = next === 'local' ? body.dataset.prismWallpaperItem || '' : '';
    if (!reload && next === mode && nextItem === item) {
      refreshOptics();
      configureWorld();
      configureDepth();
      syncMediaMotion();
      applyTint(media || layer.querySelector('canvas'));
      return;
    }

    const attempt = ++generation;
    resetLayer();
    mode = next;
    item = nextItem;
    refreshOptics();
    if (mode === 'off') return;
    if (mode === 'local') void showLocal(attempt);
    else if (mode === 'daylight-blinds') showImage(paths.daylight, 'image/avif', attempt);
    else showWorld();
  }

  async function upload(file, { keep = false, source } = {}) {
    const type = file?.type;
    const limit = (videoTypes.has(type) ? 60 : 20) * 1024 * 1024;
    if (!imageTypes.has(type) && !videoTypes.has(type)) throw new Error('请选择常见格式的图片或 MP4、WebM 视频');
    if (!file.size || file.size > limit) throw new Error(`壁纸文件必须大于 0 MB 且不超过 ${limit / 1024 / 1024} MB`);
    const response = await fetch(keep ? `${paths.file}?keep=1` : paths.file, {
      method: 'POST',
      body: file,
      credentials: 'same-origin',
      signal: events.signal,
      headers: { 'Content-Type': type, 'X-Prism-Wallpaper-Name': encodeURIComponent(file.name),
        ...(source === 'steam' && { 'X-Prism-Wallpaper-Source': 'steam' }) },
    });
    if (response.status === 409 && keep) throw new Error('本地壁纸库已满，请移除一项再导入');
    if (!response.ok) throw new Error('壁纸保存失败，请确认文件格式和大小');
    const result = await response.json();
    if (!keep && mode === 'local' && !item) refresh(true);
    return result;
  }

  function pickFiles(directory = false) {
    if (disposed || pendingPicker) return Promise.resolve(null);
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file';
      if (directory) input.setAttribute('webkitdirectory', '');
      else input.accept = [...imageTypes, ...videoTypes].join(',');
      input.hidden = true;
      body.append(input);

      const cleanup = () => {
        input.remove();
        pendingPicker = null;
      };
      pendingPicker = () => { cleanup(); resolve(null); };
      input.addEventListener('cancel', pendingPicker, { once: true });
      input.addEventListener('change', () => {
        const files = Array.from(input.files || []);
        cleanup();
        resolve(files.length ? files : null);
      }, { once: true });
      input.click();
    });
  }

  async function pickFile(options) {
    const files = await pickFiles();
    return files ? upload(files[0], options) : null;
  }

  async function pickWorkshop() {
    const files = await pickFiles(true);
    if (!files || disposed) return null;
    const manifest = files.find(file => /^[^/]+\/project\.json$/.test(file.webkitRelativePath));
    const invalid = new Error('manifest');
    if (!manifest || manifest.size > 256 * 1024) throw invalid;
    let project;
    try { project = JSON.parse((await manifest.text()).replace(/^\uFEFF/, '')); }
    catch { throw invalid; }
    const type = String(project?.type ?? '').toLowerCase();
    if (!['video', 'image'].includes(type)) throw new Error('unsupported-project');
    const parts = typeof project?.file === 'string' ? project.file.replaceAll('\\', '/').split('/') : [];
    if (!parts.length || parts.some(part => !part || part === '.' || part === '..' || part.includes(':'))) throw invalid;
    const root = manifest.webkitRelativePath.split('/')[0];
    const source = files.find(file => file.webkitRelativePath === [root, ...parts].join('/'));
    if (!source || !(type === 'video' ? videoTypes : imageTypes).has(source.type)) throw new Error('unsupported-media');
    const title = typeof project.title === 'string' ? Array.from(project.title.trim()).slice(0, 140).join('') : '';
    const media = new File([source], title || source.name, { type: source.type });
    return upload(media, { keep: true, source: 'steam' });
  }

  async function clear(id = '') {
    const response = await fetch(itemQuery(paths.clear, id), { method: 'POST', credentials: 'same-origin', signal: events.signal });
    if (!response.ok) throw new Error('壁纸删除失败');
    const result = await response.json();
    if (mode === 'local' && item === id) refresh(true);
    return result;
  }

  const observer = new MutationObserver(() => refresh());
  observer.observe(body, { attributes: true, attributeFilter: [
    'data-prism-wallpaper', 'data-prism-wallpaper-opacity', 'data-prism-wallpaper-blur',
    'data-prism-wallpaper-dim', 'data-prism-palette', 'data-prism-motion', 'data-prism-accent',
    'data-prism-wallpaper-item', 'data-prism-wallpaper-motion', 'data-prism-wallpaper-stage',
    'data-prism-wallpaper-mood', 'data-prism-wallpaper-fit', 'data-prism-wallpaper-adaptive-tint',
    'data-prism-wallpaper-bottom-aura', 'data-prism-wallpaper-pause-on-blur',
  ] });
  const performanceObserver = new MutationObserver(() => {
    if (mode === 'daylight-blinds') refresh(true);
  });
  performanceObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ag-cs-perf-mode'] });
  const signal = events.signal;
  for (const query of [reduceMotion, forcedColors]) query.addEventListener('change', () => refresh(), { signal });
  document.addEventListener('visibilitychange', () => refresh(), { signal });
  window.addEventListener('focus', () => refresh(), { signal });
  window.addEventListener('blur', () => refresh(), { signal });
  window.addEventListener('resize', () => { configureWorld(true); configureDepth(true); }, { signal, passive: true });
  document.addEventListener('pointermove', (event) => {
    if (!animate() || event.pointerType === 'touch' || motion() === 'subtle') return;
    const x = 2 * event.clientX / Math.max(1, window.innerWidth) - 1;
    const y = 2 * event.clientY / Math.max(1, window.innerHeight) - 1;
    if (renderer) renderer.setPointer(x, y);
    else if (depthRenderer?.isAlive()) depthRenderer.setPointer(x, y);
    else if (layer.dataset.kind === 'daylight' && !layer.hidden) {
      layer.style.setProperty('--prism-wallpaper-parallax-x', `${x * -6}px`);
      layer.style.setProperty('--prism-wallpaper-parallax-y', `${y * -4}px`);
    }
  }, { signal, passive: true });

  function dispose() {
    if (disposed) return;
    disposed = true;
    generation++;
    observer.disconnect();
    performanceObserver.disconnect();
    events.abort();
    pendingPicker?.();
    resetLayer();
    delete body.dataset.prismWallpaperOpticsStage;
    delete body.dataset.prismWallpaperOpticsMood;
    layer.remove();
    delete window.PrismDshWallpaper;
  }

  body.prepend(layer);
  window.PrismDshWallpaper = Object.freeze({ pickFile, pickWorkshop, upload, clear, metadata: fetchMetadata, list, mediaUrl, dispose });
  refresh();
})();
