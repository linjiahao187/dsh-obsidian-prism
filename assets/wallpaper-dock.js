/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/tree/v1.0.9
 * SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-12-11: adapt Wallpaper Gallery and Optics to DeepSeek Harness.
 */

(() => {
  'use strict';

  const worlds = [
    ['obsidian-caustics', 'wpWorldCaustics', '深海微光', 'Obsidian Caustics', '#0f1628,#23498f 55%,#5b8ff9'],
    ['daylight-blinds', 'wpWorldBlinds', '晴日百叶', 'Daylight Blinds', '#e5ecf6,#c7d6ec 52%,#f4e6d2'],
    ['liquid-mica', 'wpWorldMica', '柔雾云母', 'Liquid Mica', '#171c2b,#3c4d73 50%,#8fa8d8'],
    ['obsidian-facets', 'wpWorldFacets', '黑曜棱面', 'Obsidian Facets', '#12131c,#2b2f45 55%,#626c94'],
    ['monolith-meridian', 'wpWorldMeridian', '暮色余晖', 'Monolith Meridian', '#161b26,#36425c 50%,#c49a6c'],
  ];
  const daylight = '/api/obsidian-prism/assets/daylight-blinds.avif';
  const defaults = {
    wallpaperMood: 'auto', wallpaperStage: 'melt', wallpaperOpacity: 36, wallpaperBlur: 0,
    wallpaperFit: 'cover', wallpaperAdaptiveTint: true, wallpaperBottomAura: true,
    wallpaperPauseOnBlur: true, wallpaperDim: 20, wallpaperMotion: true,
  };
  const mediaDefaults = {
    wallpaperMood: defaults.wallpaperMood, wallpaperStage: defaults.wallpaperStage,
    wallpaperOpacity: defaults.wallpaperOpacity, wallpaperBlur: defaults.wallpaperBlur,
    wallpaperFit: defaults.wallpaperFit, wallpaperBottomAura: defaults.wallpaperBottomAura,
  };
  const ui = { tab: 'gallery', filter: 'all', query: '', items: [], loaded: false, message: '', undo: null, showSlotPreview: false };
  const worldIds = new Set(worlds.map(([id]) => id));
  const localPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
  const statusViews = new Map();
  const itemKey = info => info.item ? `local:${info.item}` : 'local';
  let libraryLoad;
  let libraryRevision = 0;

  function clean(raw = {}) {
    if (!raw || typeof raw !== 'object') raw = {};
    const pick = (value, options, fallback) => options.includes(value) ? value : fallback;
    const bound = (value, min, max, fallback) => Number.isFinite(value)
      ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
    const bool = (value, fallback) => typeof value === 'boolean' ? value : fallback;
    const source = value => value === 'local' || worldIds.has(value);
    const known = value => source(value) || (typeof value === 'string' && value.startsWith('local:') && localPattern.test(value.slice(6)));
    const ids = values => Array.isArray(values) ? [...new Set(values.filter(known))].slice(0, 24) : [];
    function mediaValues(values) {
      return {
        wallpaperMood: pick(values.wallpaperMood, ['auto', 'editorial', 'focus', 'immersive'], mediaDefaults.wallpaperMood),
        wallpaperStage: pick(values.wallpaperStage, ['melt', 'island', 'aperture'], mediaDefaults.wallpaperStage),
        wallpaperOpacity: bound(values.wallpaperOpacity, 10, 95, mediaDefaults.wallpaperOpacity),
        wallpaperBlur: bound(values.wallpaperBlur, 0, 18, mediaDefaults.wallpaperBlur),
        wallpaperFit: pick(values.wallpaperFit, ['cover', 'contain'], mediaDefaults.wallpaperFit),
        wallpaperBottomAura: bool(values.wallpaperBottomAura, mediaDefaults.wallpaperBottomAura),
      };
    }
    const wallpaper = source(raw.wallpaper) ? raw.wallpaper : 'off';
    const wallpaperLast = wallpaper !== 'off' ? wallpaper : (source(raw.wallpaperLast) ? raw.wallpaperLast : 'obsidian-caustics');
    const wallpaperItem = wallpaperLast === 'local' && typeof raw.wallpaperItem === 'string' && localPattern.test(raw.wallpaperItem)
      ? raw.wallpaperItem : '';
    const currentKey = wallpaperLast === 'local' ? itemKey({ item: wallpaperItem }) : wallpaperLast;
    const presets = Object.entries(raw.wallpaperPresets || {}).filter(([key, value]) => known(key) && value && typeof value === 'object')
      .slice(0, 32).map(([key, value]) => [key, mediaValues(value)]);
    const wallpaperPresets = Object.fromEntries(presets);
    const optics = mediaValues({ ...raw, ...wallpaperPresets[currentKey] });
    wallpaperPresets[currentKey] = optics;
    return {
      wallpaper, wallpaperLast, wallpaperItem, wallpaperPresets,
      wallpaperRecents: ids(raw.wallpaperRecents), wallpaperFavorites: ids(raw.wallpaperFavorites),
      ...optics,
      wallpaperDim: bound(raw.wallpaperDim, 0, 100, defaults.wallpaperDim),
      wallpaperMotion: bool(raw.wallpaperMotion, defaults.wallpaperMotion),
      wallpaperAdaptiveTint: bool(raw.wallpaperAdaptiveTint, defaults.wallpaperAdaptiveTint),
      wallpaperPauseOnBlur: bool(raw.wallpaperPauseOnBlur, defaults.wallpaperPauseOnBlur),
    };
  }

  function reloadLibrary() {
    if (libraryLoad) return libraryLoad;
    const revision = libraryRevision;
    libraryLoad = window.PrismDshWallpaper.list().then(items => {
      if (revision !== libraryRevision) return;
      ui.items = Array.isArray(items) ? items : [];
      ui.loaded = true;
    }).finally(() => { libraryLoad = null; });
    return libraryLoad;
  }

  function labels(ctx = {}, t, settings) {
    const locale = ctx.lang || settings?.language || navigator.language;
    const translate = t || ((zh, en) => String(locale).startsWith('zh') ? zh : en);
    return (key, zh, en) => {
      const fallback = translate(zh, en);
      const translated = key ? ctx.t?.(key, fallback) : undefined;
      return translated && translated !== key ? translated : fallback;
    };
  }

  function getSearchItems(ctx = {}) {
    const settings = ctx.state?.config;
    const label = labels(ctx, undefined, settings);
    const gallery = label('wpSubGallery', '画廊与素材', 'Gallery');
    const optics = label('wpSubOptics', '画面调节', 'Optics');
    const scene = label('wpSubScene', '场景', 'Scene');
    const fields = [
      ['wp.enabled', 'wpMasterEnable', '启用壁纸', 'Enable wallpaper', 'gallery', 'wp-sticky'],
      ['wp.gallery', 'wpCuratedWorlds', '内置壁纸', 'Built-in wallpapers', 'gallery', 'wp-worlds'],
      ['wp.local', 'wpLocalImport', '本地图片 / 视频', 'Local images and videos', 'gallery', 'wp-local'],
      ['wp.steam', 'wpSteamTitle', 'Steam 创意工坊', 'Steam Workshop', 'gallery', 'wp-steam'],
      ['wp.scene', 'wpSubScene', '场景', 'Scene', 'scene', 'wp-scene'],
      ['wp.recent', 'wpRecentTitle', '最近使用', 'Recent', 'gallery', 'wp-recent'],
      ['wallpaperMood', 'wpOpticsMood', '显示风格', 'Display mood', 'optics', 'wp-optics-director'],
      ['wallpaperStage', 'wpOpticsStage', '画面模式', 'Stage', 'optics', 'wp-optics-director'],
      ['wallpaperOpacity', 'wpOpacity', '画面明透度', 'Exposure', 'optics', 'wp-optics-director'],
      ['wallpaperBlur', 'wpBlur', '模糊', 'Blur', 'optics', 'wp-optics-director'],
      ['wallpaperFit', 'wpFit', '填充方式', 'Media fit', 'optics', 'wp-optics-director'],
      ['wallpaperAdaptiveTint', 'wpAdaptiveTint', '自适应染色', 'Adaptive tint', 'optics', 'wp-optics-playback'],
      ['wallpaperBottomAura', 'wpBottomAura', '底部环境氛围光', 'Bottom aura', 'optics', 'wp-optics-playback'],
      ['wallpaperPauseOnBlur', 'wpPauseBlur', '窗口切到后台时暂停动态壁纸', 'Pause live wallpaper in the background', 'optics', 'wp-optics-playback'],
      ['wp.resetMediaPreset', 'wpResetMediaPreset', '重置媒体预设', 'Reset media preset', 'optics', 'wp-optics-playback'],
      ['wallpaperMotion', null, '壁纸动效', 'Wallpaper motion', 'optics', 'wp-optics-harness'],
      ['wallpaperDim', null, '遮罩浓度', 'Dim', 'optics', 'wp-optics-harness'],
    ];
    const local = clean(settings).wallpaperLast === 'local';
    return fields.filter(([key]) => key !== 'wallpaperFit' || local).map(([key, tr, zh, en, subTab, sectionId]) => {
      const title = label(tr, zh, en);
      const sectionLabel = { gallery, optics, scene }[subTab];
      return { id: `wallpaper:${key}`, key, fieldId: key, controlKey: key, tab: 'wallpaper', subTab,
        sectionId, sectionLabel, title, label: title, keywords: [zh, en] };
    });
  }

  function render(host, { settings, update, ctx = {}, t, disable } = {}) {
    const k = ctx.uiKit || window.__agPrismDockUiKit;
    if (!k || !host || typeof update !== 'function' || !window.PrismDshWallpaper) return false;
    const label = labels(ctx, t, settings);
    const translate = (zh, en) => label(null, zh, en);
    if (['gallery', 'optics', 'scene'].includes(ctx.state?.activeSubtab)) ui.tab = ctx.state.activeSubtab;
    const x = { ...ctx, doc: host.ownerDocument, win: window, patchConfig: update };
    const mk = (tag, options, children) => k.mk(x, tag, options, children);
    const group = options => k.section(x, options);
    const row = options => k.actionRow(x, options);
    const button = (title, fn, options = {}) => mk('button', {
      type: 'button', class: 'btn-subtle', text: title, ...options, on: { click: fn },
    });
    const state = clean(settings);
    const panel = mk('div', { class: 'dsh-wp-panel', attrs: { 'data-testid': 'prism-wp-settings' } });
    const content = mk('div', { class: 'dsh-wp-subtab', attrs: { role: 'tabpanel' } });
    const status = mk('div', { class: 'dsh-wp-status ctrl-desc', attrs: { role: 'status', 'aria-live': 'polite' } });
    const preview = mk('div', { class: 'wp-current-strip', attrs: { 'data-testid': 'prism-wp-current-strip' } });
    const visible = () => panel.isConnected;
    let write = 0;

    function statusMessage(message, undo = null) {
      ui.message = message;
      ui.undo = undo;
      for (const [view, draw] of statusViews) {
        if (view.isConnected) draw();
        else statusViews.delete(view);
      }
    }

    function drawStatus() {
      status.replaceChildren(ui.message);
      if (ui.undo) status.append(button(label('btnUndo', '撤销', 'Undo'), async () => {
        const undo = ui.undo;
        statusMessage('');
        await undo?.();
      }));
      status.hidden = !ui.message;
    }

    async function commit(patch) {
      const previous = { ...state };
      const id = ++write;
      Object.assign(state, patch);
      drawPreview();
      try {
        const result = await update(patch);
        if (result === false || result?.ok === false) throw new Error();
        return true;
      } catch {
        if (id === write) Object.assign(state, previous);
        drawSubtab();
        statusMessage(label(null, '保存失败，请重试。', 'Could not save. Try again.'));
        return false;
      }
    }

    function builtin(row) {
      const [id, key, zh, en, grad] = row;
      return { id, kind: 'builtin', title: label(key, zh, en), grad,
        url: id === 'daylight-blinds' ? daylight : '' };
    }

    function media(info) {
      return { id: itemKey(info), kind: 'local', title: info.name, item: info.item,
        url: window.PrismDshWallpaper.mediaUrl(info), video: info.type.startsWith('video/'), steam: info.source === 'steam' };
    }

    function selected() {
      const mode = state.wallpaperLast;
      if (mode === 'local') return state.wallpaperItem ? `local:${state.wallpaperItem}` : 'local';
      return worldIds.has(mode) ? mode : 'obsidian-caustics';
    }

    function findSelected() {
      const id = selected();
      const world = worlds.find(([key]) => key === id);
      if (world) return builtin(world);
      const info = ui.items.find(info => itemKey(info) === id);
      return info ? media(info) : { id, item: state.wallpaperItem, kind: 'local', title: label(null, '本地壁纸', 'Local wallpaper') };
    }

    function picture(item, mini = false) {
      const holder = mk('span', { class: mini ? 'wp-thumb-mini' : 'dsh-wp-card-visual',
        attrs: { 'aria-hidden': 'true' } });
      if (item.grad) holder.style.backgroundImage = `linear-gradient(135deg,${item.grad})`;
      if (item.url) {
        const visual = document.createElement(item.video ? 'video' : 'img');
        visual.className = 'wp-card-canvas';
        if (item.video) {
          visual.muted = true;
          visual.playsInline = true;
          visual.preload = 'metadata';
        } else {
          visual.alt = '';
          visual.draggable = false;
          visual.loading = mini ? 'eager' : 'lazy';
        }
        visual.src = item.url;
        holder.append(visual);
      }
      return holder;
    }

    function allSelectableItems() {
      return [...worlds.map(builtin), ...ui.items.map(media)];
    }

    async function cycleWallpaper(delta) {
      const list = allSelectableItems();
      if (!list.length) return;
      const cur = selected();
      const idx = Math.max(0, list.findIndex(item => item.id === cur));
      const next = list[(idx + delta + list.length) % list.length];
      await choose(next);
    }

    function drawPreview() {
      const item = findSelected();
      const enabled = state.wallpaper !== 'off';
      const masterSwitch = panel.querySelector('[data-testid="prism-wp-master-enabled"]');
      masterSwitch?.setAttribute('aria-checked', String(enabled));
      masterSwitch?.classList.toggle('is-on', enabled);

      const prevBtn = button('‹', () => void cycleWallpaper(-1), {
        class: 'dsh-wp-ctl-btn', title: translate('切换上一张壁纸', 'Previous wallpaper'),
        attrs: { 'aria-label': translate('切换上一张壁纸', 'Previous wallpaper'), 'data-dock-action': 'wp-prev' },
      });
      const nextBtn = button('›', () => void cycleWallpaper(1), {
        class: 'dsh-wp-ctl-btn', title: translate('切换下一张壁纸', 'Next wallpaper'),
        attrs: { 'aria-label': translate('切换下一张壁纸', 'Next wallpaper'), 'data-dock-action': 'wp-next' },
      });
      const motionBtn = button(state.wallpaperMotion ? '⏸' : '▶', () => void commit({ wallpaperMotion: !state.wallpaperMotion }), {
        class: 'dsh-wp-ctl-btn' + (state.wallpaperMotion ? ' is-active' : ''),
        title: state.wallpaperMotion ? translate('暂停壁纸动效', 'Pause wallpaper motion') : translate('恢复壁纸动效', 'Play wallpaper motion'),
        attrs: { 'aria-pressed': String(state.wallpaperMotion), 'data-dock-action': 'wp-motion-toggle' },
      });
      const blurOn = state.wallpaperBlur > 0;
      const blurBtn = button(blurOn ? `${state.wallpaperBlur}px` : translate('柔焦', 'Blur'), () => {
        const nextBlur = blurOn ? 0 : 8;
        const id = selected();
        const wallpaperPresets = { ...state.wallpaperPresets, [id]: { ...(state.wallpaperPresets[id] || mediaDefaults), wallpaperBlur: nextBlur } };
        void commit({ wallpaperBlur: nextBlur, wallpaperPresets });
      }, {
        class: 'dsh-wp-ctl-btn' + (blurOn ? ' is-active' : ''),
        title: translate('一键切换模糊柔焦 (0px / 8px)', 'Quick toggle blur (0px / 8px)'),
        attrs: { 'aria-pressed': String(blurOn), 'data-dock-action': 'wp-blur-toggle' },
      });
      const slotBtn = button(translate('深浅预览', 'Slots'), () => {
        ui.showSlotPreview = !ui.showSlotPreview;
        drawSubtab();
      }, {
        class: 'dsh-wp-ctl-btn' + (ui.showSlotPreview || !enabled ? ' is-active' : ''),
        title: translate('预览深色与浅色主题下的壁纸效果', 'Preview dark and light theme slots'),
        attrs: { 'aria-pressed': String(ui.showSlotPreview || !enabled), 'data-dock-action': 'wp-slot-preview' },
      });

      const toolbar = mk('div', { class: 'dsh-wp-toolbar', attrs: { 'data-testid': 'prism-wp-playback-bar' } }, [
        prevBtn, nextBtn, motionBtn, blurBtn, slotBtn,
      ]);

      preview.replaceChildren(
        mk('div', { class: 'dsh-wp-strip-main' }, [
          picture(item, true),
          mk('div', { class: 'wp-strip-titles' }, [
            mk('span', { class: 'wp-strip-name', text: item.title, title: item.title }),
            mk('span', { class: 'ctrl-desc', text: enabled
              ? label(null, '正在使用', 'In use') : label(null, '未开启 · 可先预览', 'Off · Preview ready') }),
          ]),
        ]),
        toolbar,
      );
    }

    async function choose(item) {
      const local = item.kind === 'local';
      const mode = local ? 'local' : item.id;
      const wallpaperRecents = [item.id, ...state.wallpaperRecents.filter(id => id !== item.id)].slice(0, 24);
      const optics = state.wallpaperPresets[item.id] || mediaDefaults;
      const wallpaperPresets = { ...state.wallpaperPresets, [item.id]: optics };
      const ok = await commit({ wallpaper: mode, wallpaperLast: mode, wallpaperItem: local ? item.item : '', wallpaperRecents,
        wallpaperPresets, ...optics });
      if (ok && visible()) drawSubtab();
    }

    async function toggleEnabled(on) {
      if (on) {
        let item = findSelected();
        if (item.kind === 'local' && !item.url && ui.loaded) item = builtin(worlds[0]);
        await choose(item);
      } else {
        await commit({ wallpaper: 'off', wallpaperLast: state.wallpaper });
      }
    }

    async function toggleFavorite(item, starred) {
      const wallpaperFavorites = starred ? state.wallpaperFavorites.filter(id => id !== item.id)
        : [item.id, ...state.wallpaperFavorites].slice(0, 24);
      if (await commit({ wallpaperFavorites }) && visible()) drawSubtab();
    }

    async function removeFromRecents(item) {
      const recents = state.wallpaperRecents;
      const next = recents.filter(id => id !== item.id);
      if (!await commit({ wallpaperRecents: next })) return;
      statusMessage(label('wpRecentRemoved', '已从最近移除', 'Removed from recent'), async () => {
        await commit({ wallpaperRecents: [...new Set([...state.wallpaperRecents, item.id])].slice(0, 24) });
        statusMessage(label('wpRecentRestored', '已恢复最近壁纸', 'Recent wallpaper restored'));
        if (visible()) drawSubtab();
      });
      if (visible()) drawSubtab();
    }

    async function removeMedia(item, control) {
      if (control.dataset.confirm !== 'true') {
        control.dataset.confirm = 'true';
        control.textContent = label(null, '确认移除', 'Confirm removal');
        return;
      }
      control.disabled = true;
      try {
        await window.PrismDshWallpaper.clear(item.item);
        ++libraryRevision;
        ui.items = ui.items.filter(info => itemKey(info) !== item.id);
        const patch = {
          wallpaperRecents: state.wallpaperRecents.filter(id => id !== item.id),
          wallpaperFavorites: state.wallpaperFavorites.filter(id => id !== item.id),
          wallpaperPresets: Object.fromEntries(Object.entries(state.wallpaperPresets).filter(([id]) => id !== item.id)),
        };
        if (selected() === item.id) Object.assign(patch, { wallpaper: 'off', wallpaperLast: 'obsidian-caustics', wallpaperItem: '',
          ...(state.wallpaperPresets['obsidian-caustics'] || mediaDefaults) });
        await commit(patch);
        statusMessage(label(null, '本地壁纸已移除', 'Local wallpaper removed'));
        if (visible()) drawSubtab();
      } catch {
        statusMessage(label(null, '无法移除本地壁纸。', 'Could not remove the local wallpaper.'));
      } finally {
        control.disabled = false;
      }
    }

    function card(item, remove) {
      const pinned = state.wallpaperFavorites.includes(item.id);
      const chosen = state.wallpaper !== 'off' && selected() === item.id;
      const kind = item.video ? label('wpTypeVideo', '视频', 'Video') : label('wpTypeImage', '图片', 'Image');
      const overlay = mk('span', { class: 'wp-card-overlay' }, [
        mk('span', { class: 'wp-card-title', text: item.title, title: item.title }),
        item.kind === 'local' ? mk('span', { class: 'wp-card-tag', text: kind }) : null,
      ]);
      const selection = mk('button', { type: 'button', class: chosen ? 'wp-card is-selected' : 'wp-card',
        attrs: { 'aria-label': item.title, 'aria-pressed': String(chosen), 'data-wp-id': item.id,
          'data-testid': `prism-wp-${item.kind === 'builtin' ? 'world-' : 'local-'}${item.id}` },
        on: { click: () => void choose(item) } }, [picture(item), overlay]);
      const favoriteTitle = pinned ? label('wpFavRemove', '取消收藏', 'Remove from favorites')
        : label('wpFavAdd', '添加收藏', 'Add to favorites');
      const favorite = button(pinned ? '★' : '☆', () => void toggleFavorite(item, pinned), {
        class: 'dsh-wp-favorite', title: favoriteTitle,
        attrs: { 'aria-label': `${favoriteTitle} ${item.title}`, 'aria-pressed': String(pinned) },
      });
      const wrap = mk('div', { class: 'dsh-wp-card-wrap' }, [selection, favorite]);
      if (remove === 'recent') wrap.append(button(label(null, '移出最近', 'Remove from recent'), () => void removeFromRecents(item),
        { class: 'dsh-wp-remove btn-ghost' }));
      if (remove === 'local') wrap.append(button(label(null, '移除壁纸', 'Remove wallpaper'),
        event => void removeMedia(item, event.currentTarget), { class: 'dsh-wp-remove btn-ghost' }));
      return wrap;
    }

    function librarySection(title, nodes, id, key, className = '') {
      return group({ id, title, className: `dock-group wp-zone ${className}`,
        attrs: { 'data-prism-control': key }, children: nodes });
    }

    function importButton(workshop = false) {
      const title = workshop ? translate('选择创意工坊项目文件夹', 'Choose a Workshop project folder')
        : label('wpPickFile', '选择媒体', 'Choose media');
      return button(title, async event => {
        const source = event.currentTarget;
        source.disabled = true;
        try {
          const api = window.PrismDshWallpaper;
          const info = await (workshop ? api.pickWorkshop() : api.pickFile({ keep: true }));
          if (!info) return;
          ++libraryRevision;
          ui.items = [info, ...ui.items.filter(entry => itemKey(entry) !== itemKey(info))];
          await choose(media(info));
        } catch (error) {
          const messages = {
            manifest: ['请选择包含有效 project.json 的单个创意工坊项目文件夹。', 'Choose one Workshop project folder with a valid project.json.'],
            'unsupported-project': ['此项目需要 Wallpaper Engine。可以先导出为 MP4 或 WebM，再从「场景」导入。',
              'This project requires Wallpaper Engine. Export it to MP4 or WebM and import it from Scene.'],
            'unsupported-media': ['未找到项目声明的兼容媒体文件。', 'The project’s supported media file was not found.'],
          };
          statusMessage(messages[error.message] ? translate(...messages[error.message])
            : translate(String(error.message), 'Could not import this image or video.'));
        } finally {
          source.disabled = false;
        }
      }, { class: 'btn-primary wp-pick-primary', attrs: {
        'data-testid': workshop ? 'prism-wp-workshop-picker' : 'prism-wp-pick-btn',
      } });
    }

    function scene() {
      const item = findSelected();
      const hasMedia = item.kind === 'local' && item.url;
      const description = translate('载入已导出的图片、MP4 或 WebM。动态场景可循环播放，画面参数在「画面调节」中设置。',
        'Load an exported image, MP4, or WebM. Videos loop and can be adjusted in Optics.');
      const nodes = [mk('p', { class: 'ctrl-desc', text: description })];
      if (hasMedia) nodes.push(card(item));
      nodes.push(importButton(), importButton(true));
      content.append(librarySection(label('wpSubScene', '场景', 'Scene'), nodes, 'wp-scene', 'wp.scene'));
    }

    function slotPreviewCard() {
      const item = findSelected();
      const enabled = state.wallpaper !== 'off';
      const makeSlot = (scheme, tagText) => {
        const box = mk('div', { class: `dsh-wp-slot is-${scheme}`, attrs: { 'data-wp-slot-preview': scheme } }, [
          picture(item),
          mk('div', { class: 'dsh-wp-slot-veil' }),
          mk('div', { class: 'dsh-wp-slot-mock' }, [
            mk('span', { class: 'dsh-wp-slot-badge', text: tagText }),
            mk('span', { class: 'dsh-wp-slot-line is-w1' }),
            mk('span', { class: 'dsh-wp-slot-line is-w2' }),
          ]),
        ]);
        return box;
      };
      const actions = mk('div', { class: 'dsh-wp-guide-actions' }, [
        !enabled ? button(translate(`立即启用「${item.title}」`, `Enable "${item.title}"`), () => void toggleEnabled(true), {
          class: 'btn-primary', attrs: { 'data-dock-action': 'wp-guide-enable' },
        }) : null,
        button(translate('深海微光', 'Obsidian Caustics'), () => void choose(builtin(worlds[0])), { class: 'btn-subtle' }),
        button(translate('晴日百叶', 'Daylight Blinds'), () => void choose(builtin(worlds[1])), { class: 'btn-subtle' }),
      ]);
      return mk('section', { class: 'dock-group dsh-wp-guide', attrs: { 'data-testid': 'prism-wp-guide-card' } }, [
        mk('div', { class: 'dsh-wp-guide-head' }, [
          mk('strong', { class: 'dsh-wp-guide-title', text: enabled
            ? translate('深 / 浅主题实时槽位预览', 'Dark / Light slot preview')
            : translate('壁纸工坊快速引导 · 开启前可先预览', 'Wallpaper Studio Guide · Preview before enabling') }),
          mk('span', { class: 'ctrl-desc', text: item.title }),
        ]),
        mk('div', { class: 'dsh-wp-slots' }, [
          makeSlot('dark', translate('深色槽位', 'Dark slot')),
          makeSlot('light', translate('浅色槽位', 'Light slot')),
        ]),
        actions,
      ]);
    }

    function gallery() {
      const grid = mk('div', { class: 'wp-gallery-host' });
      const searchLabel = label('wpSearchPh', '搜索壁纸标题或 ID…', 'Search wallpaper title or ID…');
      const search = mk('input', { class: 'prism-input wp-gallery-search-input', type: 'search',
        props: { value: ui.query, placeholder: searchLabel }, attrs: { 'aria-label': searchLabel } });
      search.addEventListener('keydown', event => {
        if (event.key === 'Escape' && (ui.query || ui.filter !== 'all')) {
          event.stopPropagation();
          clearFilter();
        }
      });
      const sourceFilters = [
        ['all', label('wpFilterAll', '全部', 'All')], ['builtin', label('wpFilterBuiltin', '内置', 'Built-in')],
        ['local', label('wpFilterLocal', '本地', 'Local')], ['steam', label('wpFilterSteam', 'Steam 媒体', 'Steam Media')],
        ['favorites', label('wpFilterFav', '★ 收藏', '★ Favorites')],
      ];
      const filters = mk('div', { class: 'wp-source-pills', attrs: { role: 'group',
        'aria-label': label(null, '壁纸来源', 'Wallpaper source') } });
      const setFilter = value => { ui.filter = value; drawGalleryContents(); };
      const filterButtons = sourceFilters.map(([id, name]) => button(name, () => setFilter(id), { class: 'seg-btn' }));
      filters.append(...filterButtons);
      function clearFilter() {
        ui.query = '';
        search.value = '';
        setFilter('all');
      }
      const clear = button(label('wpFilterClear', '清空筛选', 'Clear filters'), clearFilter, { class: 'btn-ghost wp-search-clear' });
      const bar = mk('div', { class: 'dsh-wp-search' }, [mk('div', { class: 'dock-inline-group wp-search-row' }, [search, clear]), filters]);
      search.addEventListener('input', () => { ui.query = search.value; drawGalleryContents(); });
      function cards(items, mode) {
        return mk('div', { class: 'wp-gallery-grid' }, items.map(item => card(item, mode)));
      }
      function drawGalleryContents() {
        const builtinItems = worlds.map(builtin);
        const localItems = ui.items.map(media);
        const counts = {
          all: builtinItems.length + localItems.length,
          builtin: builtinItems.length,
          local: localItems.length,
          steam: localItems.filter(i => i.steam).length,
          favorites: [...builtinItems, ...localItems].filter(i => state.wallpaperFavorites.includes(i.id)).length,
        };
        filterButtons.forEach((control, index) => {
          const [id, baseName] = sourceFilters[index];
          const chosen = id === ui.filter;
          control.textContent = counts[id] > 0 ? `${baseName} ${counts[id]}` : baseName;
          control.setAttribute('aria-pressed', String(chosen));
          control.classList.toggle('is-active', chosen);
        });
        const query = ui.query.trim().toLowerCase();
        clear.hidden = !query && ui.filter === 'all';
        const matches = item => (!query || `${item.title} ${item.id}`.toLowerCase().includes(query)) &&
          (ui.filter === 'all' || (ui.filter === 'local' && item.kind === 'local') ||
            (ui.filter === 'steam' && item.steam) || ui.filter === 'builtin' && item.kind === 'builtin' ||
            (ui.filter === 'favorites' && state.wallpaperFavorites.includes(item.id)));
        const curated = builtinItems.filter(matches);
        const local = localItems.filter(matches);
        const available = new Map([...builtinItems, ...localItems].map(item => [item.id, item]));
        const recent = state.wallpaperRecents.map(id => available.get(id)).filter(item => item && matches(item));
        const nodes = [];
        if (curated.length) nodes.push(librarySection(label('wpCuratedWorlds', '内置壁纸', 'Built-in wallpapers'),
          [cards(curated)], 'wp-worlds', 'wp.gallery'));
        if (['all', 'local'].includes(ui.filter) || local.length && ui.filter !== 'steam') {
          const localNodes = [importButton()];
          if (local.length) localNodes.push(cards(local, 'local'));
          nodes.push(librarySection(label('wpLocalImport', '本地图片 / 视频', 'Local images and videos'), localNodes, 'wp-local', 'wp.local'));
        }
        if (recent.length || (!query && ui.filter === 'all')) nodes.push(librarySection(label('wpRecentTitle', '最近使用', 'Recent'),
          [recent.length ? cards(recent, 'recent') : mk('p', { class: 'ctrl-desc', text: label('wpEmptyRecent', '暂无最近使用', 'No recent wallpapers') })], 'wp-recent', 'wp.recent'));
        if (['all', 'steam'].includes(ui.filter) && (!query || local.length)) {
          const workshop = ui.filter === 'steam' ? local : [];
          nodes.push(librarySection(label('wpSteamTitle', 'Steam 创意工坊', 'Steam Workshop'), [
            mk('p', { class: 'wp-zone-sub', text: translate('支持导入项目声明的图片或视频。实时场景、网页壁纸与录制需要 Windows 原版引擎。',
              'Imports the project’s declared image or video. Live scenes, web wallpapers, and recording require the Windows engine.') }),
            importButton(true),
            ...(workshop.length ? [cards(workshop, 'local')] : []),
          ], 'wp-steam', 'wp.steam', 'wp-zone-engine'));
        }
        if ((query && !curated.length && !local.length) || !nodes.length) nodes.push(mk('p', {
          class: 'empty-state-muted', text: label('wpFilterEmpty', '未找到匹配的壁纸', 'No matching wallpapers'),
        }));
        grid.replaceChildren(...nodes);
      }
      drawGalleryContents();
      if (state.wallpaper === 'off' || ui.showSlotPreview) content.append(slotPreviewCard());
      content.append(bar, grid);
    }

    function optics() {
      function updateOptics(values) {
        const id = selected();
        const wallpaperPresets = { ...state.wallpaperPresets, [id]: { ...(state.wallpaperPresets[id] || mediaDefaults), ...values } };
        return commit({ ...values, wallpaperPresets });
      }
      const common = (key, title) => ({ key, title, value: state[key], defaultValue: defaults[key],
        onChange: value => void change(key, value), onReset: value => void change(key, value) });
      const change = (key, value) => Object.hasOwn(mediaDefaults, key) ? updateOptics({ [key]: value }) : commit({ [key]: value });
      const segment = (key, title, options) => k.segmentRow(x, { ...common(key, title), options, stacked: true });
      const toggle = (key, title) => k.toggleRow(x, { ...common(key, title), checked: !!state[key] });
      const slider = (key, title, min, max, unit) => {
        const attr = `data-${key.replace(/[A-Z]/g, char => `-${char.toLowerCase()}`).replace(/^wallpaper-/, 'prism-wallpaper-')}`;
        return k.sliderRow(x, { ...common(key, title), min, max, format: value => `${value}${unit}`,
          value: Math.max(min, Math.min(max, state[key])),
          onInput: value => document.body.setAttribute(attr, String(value)),
          onCommit: value => void change(key, value),
        });
      };
      const mode = segment('wallpaperMood', label('wpOpticsMood', '显示风格', 'Display mood'), [
        ['auto', label('wpMoodAuto', '自动', 'Auto')], ['editorial', label('wpMoodEditorial', '柔和', 'Editorial')],
        ['focus', label('wpMoodFocus', '专注', 'Focus')], ['immersive', label('wpMoodImmersive', '沉浸', 'Immersive')],
      ]);
      const stage = segment('wallpaperStage', label('wpOpticsStage', '画面模式', 'Stage'), [
        ['melt', label('wpStageMelt', '融合', 'Melt')], ['island', label('wpStageIsland', '浮岛', 'Island')],
        ['aperture', label('wpStageAperture', '取景', 'Aperture')],
      ]);
      const fit = segment('wallpaperFit', label('wpFit', '填充方式', 'Media fit'), [
        ['cover', label('wpFitCover', '裁切填满', 'Cover')], ['contain', label('wpFitContain', '完整居中', 'Contain')],
      ]);
      const visual = group({ id: 'wp-optics-director', title: label('wallpaper.opticsDirectorTitle', '画面与构图', 'Stage and Composition'), children: [
        mode, stage, slider('wallpaperOpacity', label('wpOpacity', '画面明透度', 'Exposure'), 10, 95, '%'),
        slider('wallpaperBlur', label('wpBlur', '模糊', 'Blur'), 0, 18, ' px'),
        ...(findSelected().kind === 'local' ? [fit] : []),
      ] });
      const playback = group({ id: 'wp-optics-playback', title: label('wallpaper.opticsPlaybackTitle', '色彩与播放', 'Color and Playback'), children: [
        toggle('wallpaperAdaptiveTint', label('wpAdaptiveTint', '自适应染色', 'Adaptive tint')),
        toggle('wallpaperBottomAura', label('wpBottomAura', '底部环境氛围光', 'Bottom aura')),
        toggle('wallpaperPauseOnBlur', label('wpPauseBlur', '窗口切到后台时暂停动态壁纸', 'Pause live wallpaper in the background')),
        row({ key: 'wp.resetMediaPreset', title: label('wpResetMediaPreset', '重置媒体预设', 'Reset media preset'),
          buttonLabel: label('btnResetDefault', '恢复默认', 'Restore defaults'),
          onClick: async () => {
            if (await updateOptics(mediaDefaults)) statusMessage(label('statusSaved', '已保存并生效', 'Saved'));
            if (visible()) drawSubtab();
          } }),
      ] });
      const advanced = group({ id: 'wp-optics-harness', title: label(null, 'Harness 壁纸设置', 'Harness wallpaper settings'), children: [
        slider('wallpaperDim', label(null, '遮罩浓度', 'Dim'), 0, 100, '%'),
        toggle('wallpaperMotion', label(null, '壁纸动效', 'Wallpaper motion')),
      ] });
      content.append(visual, playback, advanced);
    }

    function drawSubtab() {
      content.replaceChildren();
      drawPreview();
      drawStatus();
      if (ui.tab === 'optics') optics();
      else if (ui.tab === 'scene') scene();
      else gallery();
    }

    const subTabs = k.createSubTabs(x, [
      { id: 'gallery', label: label('wpSubGallery', '画廊与素材', 'Gallery'), testId: 'prism-wp-subtab-gallery' },
      { id: 'optics', label: label('wpSubOptics', '画面调节', 'Optics'), testId: 'prism-wp-subtab-optics' },
      { id: 'scene', label: label('wpSubScene', '场景', 'Scene'), testId: 'prism-wp-subtab-scene' },
    ], ui.tab, tab => { ui.tab = tab; ctx.onSubtabChange?.(tab); drawSubtab(); });
    const master = k.toggleRow(x, { key: 'wp.enabled', title: label('wpMasterEnable', '启用壁纸', 'Enable wallpaper'),
      checked: state.wallpaper !== 'off', defaultValue: false, testId: 'prism-wp-master-enabled',
      onChange: toggleEnabled, onReset: toggleEnabled });
    const sticky = group({ id: 'wp-sticky', className: 'dock-group is-subdominant wp-sticky-card',
      children: [master, preview, subTabs] });
    const footer = mk('footer', { class: 'dock-footer-note', attrs: { 'data-prism-control': 'wp.disableModule' } }, [
      mk('span', { class: 'dock-footer-text', text: label('wpDisableDesc', '释放壁纸样式与媒体资源', 'Release wallpaper styles and media') }),
      button(label('wpDisableBtn', '停用壁纸', 'Disable wallpaper'), async () => {
        if (typeof disable === 'function') return disable();
        if (state.wallpaper === 'off') return;
        const previous = state.wallpaper;
        if (await commit({ wallpaper: 'off', wallpaperLast: previous })) {
          statusMessage(label(null, '已停用壁纸', 'Wallpaper disabled'), () => commit({ wallpaper: previous }));
        }
      }, { class: 'btn-danger-quiet' }),
    ]);
    panel.append(sticky, content, status, footer);
    host.replaceChildren(panel);
    for (const view of statusViews.keys()) if (!view.isConnected) statusViews.delete(view);
    statusViews.set(panel, drawStatus);
    drawSubtab();
    if (!ui.loaded) reloadLibrary().then(() => { if (visible()) drawSubtab(); }).catch(() => {
      if (visible()) statusMessage(label(null, '无法读取本地壁纸库。', 'Could not load local wallpapers.'));
    });
    return true;
  }

  window.PrismDshWallpaperDock = Object.freeze({ clean, render, getSearchItems });
})();
