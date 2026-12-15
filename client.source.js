/* Obsidian Prism — Copyright (C) 2026 RMvdesi
 * SPDX-License-Identifier: GPL-3.0-only
 * Unofficial DeepSeek Harness plugin adaptation of RMvdesi/obsidian-prism.
 * Modified 2026-12-14: model selector integration release.
 * Modified 2026-12-15: DeepSeek Harness 0.3.0-rc.1+ compatibility & tuned out-of-the-box visual defaults.
 */
const MODES = {
  themeOverride: ['auto', 'dark', 'light'], palette: ['obsidian', 'warm', 'host'],
  lightPreset: ['crystal', 'alabaster'], darkAuraStyle: ['prism', 'neon'],
  darkAura: ['subtle', 'balanced', 'vivid'], accentTone: ['follow', 'cobalt', 'iris', 'amber', 'mono'],
  ambientIntensity: ['0', '35', '70', '100'], cornerStyle: ['sharp', 'balanced', 'soft'],
  logoInk: ['accent', 'foreground'], userBubbleStyle: ['classic', 'prism', 'aura'],
  permissionIconTone: ['off', 'duotone'], uiFontSize: ['default', '12px', '14px', '16px'],
  chatFont: ['default', 'system-sans', 'noto-sans', 'inter', 'harmony', 'custom'],
  uiFont: ['default', 'system-sans', 'noto-sans', 'inter', 'harmony', 'custom'],
  codeFont: ['default', 'jetbrains', 'cascadia', 'sfmono', 'custom'],
  terminalFont: ['default', 'jetbrains', 'cascadia', 'sfmono', 'nerd-mono', 'custom'],
  homeLayout: ['studio', 'classic', 'off'], motionLevel: ['off', 'subtle', 'standard', 'ultra'],
  convRipple: ['off', 'subtle', 'medium', 'full'], performanceMode: ['performance', 'balanced', 'quality'],
  targetFps: ['60', '120', '180', 'native'], customCss: ['on', 'off'], batterySaver: ['on', 'off'],
  wallpaper: ['off', 'obsidian-caustics', 'daylight-blinds', 'liquid-mica', 'obsidian-facets', 'monolith-meridian', 'local'],
  mascot: ['off', 'crab', 'minis', 'quad', 'quad-minis'],
  periodicModelPicker: ['off', 'standard', 'keyboard3d'],
  contextVialMode: ['physical', 'compact', 'off'],
  telemetryModule: ['auto', 'on', 'off'], telemetryQuotaMode: ['compact', 'both'],
  contextGuard: ['off', 'on'], compactThreshold: ['75', '80', '85', '90', 'off'],
  effortSliderModule: ['auto', 'on', 'off'], effortMemory: ['on', 'off'],
  composerDrafts: ['on', 'off'], placeholderStyle: ['studio', 'host'], scrollBottomMotion: ['smooth', 'instant'],
  inlineDiff: ['on', 'off'], strictInputFocus: ['on', 'off'], sidebarNavFold: ['on', 'off'],
  projectPartitions: ['on', 'off'], omniModule: ['on', 'off'], linkTarget: ['builtin', 'external'],
  sidePanelVerticalTabs: ['on', 'off'], codexFlow: ['on', 'off'], nativeSkin: ['on', 'off'],
  hostLocalization: ['auto', 'on', 'off'], hostPerf: ['on', 'off'], updateChannel: ['stable', 'beta'],
  language: ['auto', 'en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'es', 'fr', 'de', 'tr', 'vi', 'pt-BR'],
}
const DEFAULTS = {
  configVersion: 1, themeOverride: 'dark', palette: 'obsidian', lightPreset: 'alabaster',
  darkAuraStyle: 'prism', darkAura: 'vivid', accentTone: 'follow', cornerStyle: 'soft',
  ambientIntensity: '100', logoInk: 'accent', userBubbleStyle: 'aura', permissionIconTone: 'duotone',
  uiFont: 'default', chatFont: 'default', codeFont: 'default', terminalFont: 'default',
  uiFontSize: 'default', uiFontCustom: '', chatFontCustom: '', codeFontCustom: '', terminalFontCustom: '',
  customCss: 'off', customStyle: '', codeLigatures: true, ignoreReducedMotion: true,
  homeLayout: 'studio', motionLevel: 'ultra', performanceMode: 'quality', targetFps: 'native',
  homeGlow: true, homeRipple: true, convRipple: 'full', smoothCaret: true, composerRestyle: true,
  sidebarCompact: false, turnNavigation: true, foldCode: true, turnOutline: true, wallpaper: 'off', wallpaperOpacity: 80,
  mascot: 'quad-minis', periodicModelPicker: 'keyboard3d',
  keyboardDlc: true, showDownloadableContent: true, contextVialMode: 'physical',
  telemetryModule: 'auto', telemetryQuotaMode: 'compact',
  telemetrySpeedCard: true, telemetryMetrics: '', telemetryCardOrder: '',
  contextGuard: 'on', compactThreshold: '90', effortSliderModule: 'on', effortMemory: 'on', effortEntries: {},
  composerDrafts: 'off', placeholderStyle: 'studio', scrollBottomMotion: 'smooth',
  contextMenu: true, inlineDiff: 'on', strictInputFocus: 'on', sidebarRestyle: true, sidebarNavFold: 'off',
  projectPartitions: 'off', omniModule: 'on', linkTarget: 'builtin', sidePanelVerticalTabs: 'off',
  codexFlow: 'on', nativeSkin: 'on',
  hostLocalization: 'auto', hostPerf: 'on', updateChannel: 'stable',
  wallpaperLast: 'obsidian-caustics', wallpaperItem: '', wallpaperMood: 'auto', wallpaperStage: 'melt', wallpaperFit: 'cover',
  wallpaperAdaptiveTint: true, wallpaperBottomAura: true, wallpaperPauseOnBlur: true,
  wallpaperPresets: {}, wallpaperRecents: [], wallpaperFavorites: [], pollIntervalMs: 2500, zoom: 100, projectPartitionGroups: [],
  wallpaperBlur: 0, wallpaperDim: 20, wallpaperMotion: true, language: 'auto',
  batterySaver: 'on', prismDockPinned: false, features: { dockWidthPx: 420 },
  hiddenDockTabs: '', autoCheckUpdates: true, dismissedUpdateVersion: '',
}
const NON_VISUAL_KEYS = new Set(['effortEntries', 'autoCheckUpdates', 'dismissedUpdateVersion'])
const FONTS = {
  'system-sans': 'system-ui, sans-serif', 'noto-sans': '"Noto Sans", system-ui, sans-serif',
  inter: 'Inter, system-ui, sans-serif', harmony: '"HarmonyOS Sans", system-ui, sans-serif',
  jetbrains: '"JetBrains Mono", ui-monospace, monospace', cascadia: '"Cascadia Code", ui-monospace, monospace',
  sfmono: '"SF Mono", ui-monospace, monospace', 'nerd-mono': '"JetBrainsMono Nerd Font Mono", ui-monospace, monospace',
}
const TABS = { appearance: ['外观', 'Appearance'], wallpaper: ['壁纸', 'Wallpaper'],
  workspace: ['工作区', 'Workspace'], mascot: ['像素伙伴', 'Mascot'], ai: ['AI', 'AI'], system: ['系统', 'System'] }
const MODULE_TABS = ['wallpaper', 'mascot', 'ai']
const PRISM_VERSION = '1.2.0-dsh.6'
const bool = value => typeof value === 'boolean'
const setAttr = (node, key, value) => {
  const text = String(value)
  if (node?.getAttribute(key) !== text) node?.setAttribute(key, text)
}
const limit = (value, low, high, fallback) => Number.isFinite(value)
  ? Math.min(high, Math.max(low, Math.round(value))) : fallback
const present = (value, max) => typeof value === 'string' ? value.slice(0, max) : ''
function clean(raw = {}) {
  const value = { ...DEFAULTS }
  for (const [key, choices] of Object.entries(MODES)) {
    if (choices.includes(raw[key])) value[key] = raw[key]
  }
  for (const [key, defaultValue] of Object.entries(DEFAULTS)) {
    if (bool(defaultValue) && bool(raw[key])) value[key] = raw[key]
  }
  for (const key of ['uiFontCustom','chatFontCustom','codeFontCustom','terminalFontCustom']) {
    value[key] = present(raw[key], 160)
  }
  value.wallpaperOpacity = limit(raw.wallpaperOpacity, 0, 100, DEFAULTS.wallpaperOpacity)
  value.wallpaperDim = limit(raw.wallpaperDim, 0, 100, DEFAULTS.wallpaperDim)
  value.wallpaperBlur = limit(raw.wallpaperBlur, 0, 24, DEFAULTS.wallpaperBlur)
  value.features = { dockWidthPx: limit(raw.features?.dockWidthPx, 380, 560, 420) }
  value.customStyle = present(raw.customStyle, 12000)
  value.dismissedUpdateVersion = present(raw.dismissedUpdateVersion, 60)
  value.pollIntervalMs = limit(raw.pollIntervalMs, 500, 60000, 2500)
  value.zoom = limit(raw.zoom, 80, 140, 100)
  for (const [key, choices] of [['telemetryMetrics', ['auto', 'five', 'week', 'speed', 'ttft', 'cache', 'tokens', 'context']],
    ['telemetryCardOrder', ['ctx', 'perf', 'quota']], ['hiddenDockTabs', MODULE_TABS]]) {
    value[key] = [...new Set(present(raw[key], 150).split(',').filter(piece => choices.includes(piece)))].join(',')
  }
  const entries = raw.effortEntries && typeof raw.effortEntries === 'object' ? Object.entries(raw.effortEntries) : []
  value.effortEntries = Object.fromEntries(entries.filter(([key, effort]) => key.length > 0 && key.length <= 320 &&
    !['__proto__', 'constructor', 'prototype'].includes(key) && typeof effort === 'string' && effort.length <= 60).slice(-100))
  if (window.__agPrismDshMascotDock) value.mascot = window.__agPrismDshMascotDock.normalizeRoster(raw.mascot ?? value.mascot)
  value.projectPartitionGroups = window.PrismDshPartitions?.clean(raw.projectPartitionGroups) || []
  if (!value.keyboardDlc && value.periodicModelPicker === 'keyboard3d') value.periodicModelPicker = 'standard'
  return Object.assign(value, window.PrismDshWallpaperDock?.clean(raw), window.PrismDshAI?.clean(raw))
}
const translated = (ctx, zh, en) => ctx.lang?.startsWith('zh') ? zh : en
const themeMatch = window.matchMedia('(prefers-color-scheme: dark)')
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

function apply(ctx) {
  const form = ctx.configForms.get('obsidian-prism')
  const nativeTheme = () => ctx.get?.('theme')
  const nativeWorkspaces = () => ctx.get?.('workspaces')
  const h = React.createElement
  const root = document.documentElement
  const body = document.body
  const disposers = []
  const subscribers = new Set()
  const kit = () => window.__agPrismDockUiKit
  const style = document.createElement('style')
  style.dataset.dshPrismStyle = ''
  style.textContent = surfaceCss
  const localStyle = document.createElement('style')
  localStyle.dataset.dshPrismCustomCss = ''
  const savedTheme = body.getAttribute('data-ds-dark-theme')
  let hostTheme = savedTheme
  let darkBit
  let disposed = false
  let draft = clean(form.getSnapshot().value?.preferences)
  let pending = 0
  let writes = Promise.resolve(true)
  let refreshQueued = false
  let latestWrite = 0
  let epoch = 0
  let ripple
  let dock
  let trigger
  let dockRuntime
  let dismissPanelMenu
  let home
  let homeBrand
  let conversation
  let sidebar
  let battery
  let saveState = 'ready'
  const bgAttributes = new Set()
  const prismAttributes = new Set()
  const rootAttributes = new Set()
  const fontProperties = new Set()
  const events = new AbortController()
  const subTabs = {}
  const moduleUndo = new Map()

  function notify() {
    if (disposed) return
    epoch += 1
    for (const listen of subscribers) listen()
  }
  function usePreferences() {
    React.useSyncExternalStore(fn => { subscribers.add(fn); return () => subscribers.delete(fn) }, () => epoch)
  }
  let lastRippleSig = ''
  function applyDraft({ redraw = true, presentation = true } = {}) {
    if (presentation) {
      syncPresentation()
      window.PrismDshWorkspace?.sync(draft)
      window.PrismDshPartitions?.sync(draft)
      window.PrismDshAI?.sync(moduleEnabled('ai') ? draft : window.PrismDshAI.clean({}))
    }
    window.__agPrismDockStore.syncFromShell({ config: draft, lang: resolvedLanguage() })
    if (redraw) { dock?.sync(draft); notify() }
  }
  function save(patch, options = {}) {
    const next = clean({ ...draft, ...patch })
    if (JSON.stringify(draft) === JSON.stringify(next)) return Promise.resolve({ ok: true, config: draft })
    const previous = draft
    const sequence = ++latestWrite
    draft = next
    saveState = 'saving'
    pending += 1
    const visualChange = options.presentation !== false && Object.keys(patch).some(key => !NON_VISUAL_KEYS.has(key))
    applyDraft({ redraw: options.rerender !== false, presentation: visualChange })
    const persisted = { ...next }
    delete persisted.configVersion
    const done = writes.then(async () => {
      if (disposed) return false
      const ok = await form.set('preferences', persisted)
      if (ok && ('linkTarget' in patch || 'omniModule' in patch || 'telemetrySpeedCard' in patch || 'telemetryQuotaMode' in patch)) {
        const chat = ctx.configForms.get('ui-chat')
        if ('linkTarget' in patch || 'omniModule' in patch) {
          await chat.set('linkOpening', next.omniModule === 'off' || next.linkTarget === 'external' ? 'new-tab' : 'sidebar')
        }
        if ('telemetrySpeedCard' in patch || 'telemetryQuotaMode' in patch) {
          await chat.set('performanceUsage', next.telemetrySpeedCard || next.telemetryQuotaMode === 'both' ? 'detailed' : 'compact')
        }
      }
      if (ok && ('terminalFont' in patch || 'terminalFontCustom' in patch)) {
        const family = next.terminalFont === 'custom' ? next.terminalFontCustom : FONTS[next.terminalFont] || ''
        nativeTheme()?.setFontFamily?.('terminal', family)
      }
      return ok
    }, () => false).then(ok => ok === true, () => false)
    writes = done
    return done.then(ok => {
      pending -= 1
      if (!disposed && sequence === latestWrite) {
        saveState = ok ? 'saved' : 'failed'
        if (!ok) {
          draft = clean(form.getSnapshot().value?.preferences ?? previous)
          applyDraft()
        } else if (options.rerender !== false) notify()
      }
      return { ok, ...(ok ? { config: next } : { code: 'config_write_failed' }) }
    })
  }
  function reload() {
    if (disposed || pending) return
    const value = form.getSnapshot().value?.preferences
    if (!value) return
    const next = clean(value)
    if (JSON.stringify(next) !== JSON.stringify(draft)) {
      draft = next
      applyDraft()
    }
  }

  const effectiveTheme = () => draft.themeOverride === 'auto'
    ? (hostTheme === null ? (themeMatch.matches ? 'dark' : 'light') : hostTheme === 'true' ? 'dark' : 'light')
    : draft.themeOverride
  const effectiveMotion = () => draft.motionLevel !== 'off' &&
    (!reducedMotion.matches || draft.ignoreReducedMotion) &&
    !(draft.batterySaver === 'on' && battery && !battery.charging)
  function resolvedLanguage() {
    return window.__agPrismDockBridges.normalizeLang(draft.language, document, window)
  }
  function bg(name, value) { bgAttributes.add(name); setAttr(body, name, value) }
  function rootData(name, value) { rootAttributes.add(name); setAttr(root, name, value) }
  function font(name, role) {
    const value = draft[role] === 'custom' ? draft[role + 'Custom'] : FONTS[draft[role]]
    fontProperties.add(name)
    if (value) body.style.setProperty(name, value)
    else body.style.removeProperty(name)
  }
  const moduleEnabled = key => !draft.hiddenDockTabs.split(',').includes(key)
  function syncPresentation() {
    const mode = effectiveTheme()
    const palette = draft.palette === 'host' ? 'host' : mode === 'light' ? draft.lightPreset : draft.palette
    darkBit = String(mode === 'dark')
    bg('data-prism-palette', palette)
    setAttr(body, 'data-ds-dark-theme', darkBit)
    bg('data-prism-accent', draft.accentTone)
    bg('data-prism-corner', draft.cornerStyle)
    bg('data-prism-ligatures', draft.codeLigatures)
    bg('data-prism-logo', draft.logoInk)
    bg('data-prism-layout', draft.homeLayout)
    bg('data-prism-sidebar-compact', draft.sidebarCompact)
    bg('data-prism-composer', draft.composerRestyle ? 'on' : 'off')
    bg('data-prism-caret-enabled', draft.smoothCaret)
    bg('data-prism-bubble', draft.userBubbleStyle)
    bg('data-prism-icons', draft.permissionIconTone === 'duotone' ? 'on' : 'off')
    bg('data-prism-motion', effectiveMotion() ? draft.motionLevel : 'off')
    const wallpaper = moduleEnabled('wallpaper') ? draft.wallpaper : 'off'
    bg('data-prism-wallpaper', wallpaper)
    bg('data-prism-wallpaper-item', draft.wallpaperItem)
    for (const [prop, key] of [['mood','wallpaperMood'], ['stage','wallpaperStage'], ['fit','wallpaperFit'],
      ['adaptive-tint','wallpaperAdaptiveTint'], ['bottom-aura','wallpaperBottomAura'], ['pause-on-blur','wallpaperPauseOnBlur']]) {
      bg('data-prism-wallpaper-' + prop, draft[key])
    }
    bg('data-prism-wallpaper-opacity', draft.wallpaperOpacity)
    bg('data-prism-wallpaper-blur', draft.wallpaperBlur)
    bg('data-prism-wallpaper-dim', draft.wallpaperDim)
    bg('data-prism-wallpaper-motion', draft.wallpaperMotion && effectiveMotion() ? 'on' : 'off')
    bg('data-prism-mascot', moduleEnabled('mascot') ? draft.mascot : 'off')
    bg('data-prism-model-picker', draft.periodicModelPicker)
    bg('data-prism-fps', draft.targetFps)
    bg('data-prism-effort-slider', draft.effortSliderModule)
    bg('data-prism-placeholder-style', draft.placeholderStyle)
    bg('data-prism-inline-diff', draft.inlineDiff)
    bg('data-prism-sidebar-restyle', draft.sidebarRestyle)
    bg('data-prism-vertical-tabs', draft.sidePanelVerticalTabs)
    bg('data-prism-telemetry', draft.telemetryModule)
    bg('data-prism-telemetry-speed', draft.telemetrySpeedCard)
    bg('data-prism-telemetry-mode', draft.telemetryQuotaMode)
    bg('data-prism-telemetry-metrics', draft.telemetryMetrics)
    bg('data-prism-telemetry-order', draft.telemetryCardOrder)
    rootData('data-prism-localized-host', draft.hostLocalization === 'on' ? resolvedLanguage() : 'native')
    rootData('data-prism-host-perf', draft.hostPerf)
    bg('data-prism-code-fold', draft.foldCode ? 'on' : 'off')
    bg('data-prism-turn-outline', draft.turnOutline ? 'on' : 'off')
    bg('data-prism-codex-flow', draft.codexFlow)
    bg('data-prism-native-skin', draft.nativeSkin)
    rootData('data-dsh-prism', '')
    rootData('data-prism-scheme', mode)
    rootData('data-ag-cs-theme', mode)
    rootData('data-ag-cs-language', resolvedLanguage())
    rootData('data-ag-cs-palette', draft.palette)
    rootData('data-ag-cs-light-preset', draft.lightPreset)
    rootData('data-ag-cs-dark-aura', draft.darkAura)
    rootData('data-ag-cs-dark-aura-style', draft.darkAuraStyle)
    rootData('data-ag-cs-perf-mode', draft.performanceMode)
    rootData('data-ag-cs-motion', effectiveMotion() ? draft.motionLevel : 'off')
    font('--prism-ui-font', 'uiFont')
    font('--prism-chat-font', 'chatFont')
    font('--prism-code-font', 'codeFont')
    font('--prism-terminal-font', 'terminalFont')
    fontProperties.add('--prism-ui-size')
    fontProperties.add('--prism-zoom')
    body.style.setProperty('--prism-zoom', String(draft.zoom / 100))
    if (draft.uiFontSize === 'default') {
      body.removeAttribute('data-prism-ui-size')
      body.style.removeProperty('--prism-ui-size')
    } else {
      bg('data-prism-ui-size', draft.uiFontSize)
      body.style.setProperty('--prism-ui-size', draft.uiFontSize)
    }
    const custom = draft.customCss === 'on' ? draft.customStyle : ''
    if (localStyle.textContent !== custom) localStyle.textContent = custom
    setAttr(root, 'data-ag-prism-wallpaper', wallpaper === 'off' ? 'off' : 'on')
    const rippleSig = [
      mode, palette, draft.lightPreset, draft.darkAura, draft.darkAuraStyle, draft.accentTone,
      draft.ambientIntensity, draft.homeRipple, draft.convRipple, draft.homeGlow,
      effectiveMotion(), draft.motionLevel, draft.performanceMode, wallpaper,
    ].join('|')
    if (rippleSig !== lastRippleSig) {
      lastRippleSig = rippleSig
      ripple?.refreshTheme()
    }
    scheduleSurface()
  }
  function track(old, current, attr) {
    if (old !== current) old?.removeAttribute(attr)
    if (current) { setAttr(current, attr, ''); prismAttributes.add(attr) }
    return current
  }
  function scanSurface() {
    refreshQueued = false
    if (disposed) return
    const composer = body.querySelector('[data-composer-card]')
    const homeSurface = composer?.closest('[data-conversation-content][data-content-phase="hero"]')
    const heading = homeSurface?.querySelector('[data-slot="conversation.hero.brand.mark"]')
    const scroller = composer?.closest('[data-conversation-content]:not([data-content-phase="hero"])')
    home = track(home, homeSurface, 'data-dsh-prism-home')
    homeBrand = track(homeBrand, heading, 'data-dsh-prism-home-brand')
    conversation = track(conversation, scroller, 'data-dsh-prism-conversation')
    sidebar = track(sidebar, body.querySelector('[data-sidebar-panel], [data-session-sidebar], [data-shell-sidebar], nav'), 'data-dsh-prism-sidebar')
    ripple?.sync()
  }
  function scheduleSurface() {
    if (refreshQueued || disposed) return
    refreshQueued = true
    window.requestAnimationFrame(scanSurface)
  }
  function goBetweenTurns(event) {
    if (!draft.turnNavigation || !event.altKey || event.ctrlKey || event.metaKey ||
      !['ArrowUp', 'ArrowDown'].includes(event.key) || event.target?.isContentEditable ||
      event.target?.closest?.('input,textarea,select,[data-testid="ag-prism-dock-host"]')) return
    const turns = [...body.querySelectorAll('[data-message-role="user"], [data-message-bubble="user"]')]
      .filter(node => node.getClientRects().length)
    const boundary = (conversation?.getBoundingClientRect().top || 0) + 104
    const target = event.key === 'ArrowDown'
      ? turns.find(node => node.getBoundingClientRect().top > boundary)
      : turns.findLast(node => node.getBoundingClientRect().top < boundary - 55)
    if (!target) return
    event.preventDefault()
    target.scrollIntoView({ block: 'start', behavior: effectiveMotion() ? 'smooth' : 'instant' })
  }
  function actionLanguage(ctx) { return ctx.lang || resolvedLanguage() }
  function schemaCtx(ctx) {
    return { ...ctx, doc: document, win: window, state: { ...ctx.state, config: draft },
      getConfig: () => draft, lang: actionLanguage(ctx), patchConfig: save, defaultConfig: DEFAULTS,
      callDock: dispatchDock, callRepo: dispatchDock }
  }
  function openHostSettings(section) {
    dock?.close({ immediate: true, restoreFocus: false })
    const pluginNavigation = ctx.get?.('pluginNavigation')
    if (section === 'plugins' && pluginNavigation?.openList) { pluginNavigation.openList(); return { ok: true } }
    const selector = '[data-shortcut-modal="settings"]'
    if (!document.querySelector(selector)) {
      const button = document.querySelector('[data-slot="sidebar.settings"] button[aria-haspopup="dialog"]')
      if (button) button.click()
      else window.dispatchEvent(new KeyboardEvent('keydown', { key: ',', code: 'Comma', metaKey: true, altKey: true, bubbles: true }))
    }
    if (section) window.setTimeout(() => {
      const modal = document.querySelector(selector)
      if (!modal) return
      const match = section === 'appearance' ? /通用设置|General/ : /插件管理|Plugins/
      const item = [...modal.querySelectorAll('nav button')].find(button => match.test(button.textContent))
      item?.click()
    }, 70)
    return { ok: true, openedSettings: true }
  }
  async function dispatchDock(action, payload = {}) {
    if (action === 'get-state') return { ok: true, config: draft }
    if (action === 'config-patch') return save(payload.entries || {})
    if (action === 'dock-set-width') return save({ features: { dockWidthPx: payload.widthPx } })
    const keyboard = { id: 'periodic-keyboard-3d', installed: draft.keyboardDlc, verified: true,
      enabled: draft.keyboardDlc && draft.periodicModelPicker === 'keyboard3d',
      version: '1.0.9', description: 'Prism 原版 WebGL2 键盘。渲染器随包提供，按需加载。' }
    if (action === 'dlc-state') return { ok: true, packs: [keyboard], installed: keyboard.installed ? [keyboard] : [] }
    if (action === 'modules-catalog') return { ok: true, modules: MODULE_TABS.map(id => ({ id,
      group: 'standalone', enabled: moduleEnabled(id), attachedDlcs: [] })) }
    if (action === 'module-enable' || action === 'module-disable' || action === 'module-undo') {
      const undo = action === 'module-undo' ? moduleUndo.get(payload.undoToken || payload.token) : null
      const id = undo?.id ?? payload.moduleId
      if (!MODULE_TABS.includes(id) || (action === 'module-undo' && (!undo || undo.expires < Date.now()))) return { ok: false, code: 'unknown_error' }
      const hidden = new Set(draft.hiddenDockTabs.split(',').filter(Boolean))
      if (action === 'module-disable') hidden.add(id)
      else hidden.delete(id)
      const result = await save({ hiddenDockTabs: [...hidden].join(',') })
      if (!result.ok || action !== 'module-disable') return result
      const undoToken = crypto.randomUUID()
      moduleUndo.set(undoToken, { id, expires: Date.now() + 6500 })
      for (const [key, value] of moduleUndo) if (value.expires < Date.now()) moduleUndo.delete(key)
      return { ...result, undoToken }
    }
    if (['dlc-install', 'dlc-uninstall', 'dlc-set-enabled'].includes(action) &&
      (payload.packId || payload.id) === keyboard.id) {
      const installed = action !== 'dlc-uninstall'
      const enabled = installed && payload.enabled !== false
      return save({ keyboardDlc: installed, periodicModelPicker: enabled ? 'keyboard3d' : 'standard' })
    }
    if (action === 'host-bridge-open-settings' || action === 'host-bridge-open-appearance') {
      return openHostSettings(action.endsWith('appearance') ? 'appearance' : null)
    }
    if (action === 'update-status') return { ok: true, hasUpdate: false }
    return { ok: false, code: 'unsupported_dsh_command' }
  }
  function settings(ctx) {
    const x = schemaCtx(ctx)
    const k = kit()
    const L = (zh, en) => translated(x, zh, en)
    const common = (key, zh, en) => ({ key, title: L(zh, en), value: draft[key],
      defaultValue: DEFAULTS[key], onChange: value => void save({ [key]: value }) })
    return { x, k, L, common,
      section: (id, zh, en, children) => k.section(x, { id, title: L(zh, en), children }),
      segment: (key, zh, en, options) => k.segmentRow(x, { ...common(key, zh, en), options }),
      toggle: (key, zh, en) => k.toggleRow(x, { ...common(key, zh, en), checked: draft[key] }),
      slider: (key, zh, en, max, unit) => k.sliderRow(x, { ...common(key, zh, en), min: 0, max,
        format: n => `${n}${unit}`, onInput: value => setAttr(body,
          'data-' + key.replace(/[A-Z]/g, s => '-' + s.toLowerCase()).replace(/^wallpaper-/, 'prism-wallpaper-'), value),
        onCommit: value => void save({ [key]: value }), }),
    }
  }
  function renderWallpaper(host, ctx) {
    const x = schemaCtx(ctx)
    window.PrismDshWallpaperDock.render(host, {
      settings: draft, update: save, ctx: x, t: (zh, en) => translated(x, zh, en),
      disable: () => dispatchDock('module-disable', { moduleId: 'wallpaper' }),
    })
  }
  function renderAppearance(host, ctx) {
    const state = { ...ctx.state, config: draft, resolvedTheme: effectiveTheme(), theme: effectiveTheme() }
    const native = schemaCtx(ctx)
    originalAppearance.render(host, { ...native, state,
      zoomHost: {
        getZoomLevel: () => Math.log(draft.zoom / 100) / Math.log(1.2),
        zoomIn: () => save({ zoom: draft.zoom + 10 }), zoomOut: () => save({ zoom: draft.zoom - 10 }),
        resetZoom: () => save({ zoom: 100 }),
      },
      t: (key, fallback) => key === 'appPaletteHostHint'
        ? translated(native, '选择「原版色板」后使用 Harness 的配色。', 'Host palette uses the Harness colors.')
        : native.t(key, fallback),
      setThemeMode: mode => save({ themeOverride: mode }) })
    // Embed compact Home Studio local usage card right at the top of Appearance (the default Settings/Dock landing tab)
    window.PrismDshHomeStudio?.mount(host, { prepend: true, lang: native.lang })
    // The editor lives in Prism’s settings rather than an Antigravity-only native file bridge.
    host.querySelector('[data-prism-control="customCssActions"]')?.remove()
    if (!nativeTheme()?.setFontFamily) {
      annotate(host, 'terminalFont', '当前客户端缺少终端字体设置接口。', true)
      annotate(host, 'terminalFontCustom', '当前客户端缺少终端字体设置接口。', true)
    }
    const { k, x, L, section, toggle } = settings(ctx)
    const areas = [toggle('composerRestyle', '输入框棱镜与聚焦光效', 'Composer prism and focus glow'),
      toggle('smoothCaret', '平滑光标', 'Smooth caret')]
    host.append(section('composer', '输入框', 'Composer', areas))
    if (draft.customCss === 'on') {
      const editor = k.mk(x, 'textarea', { class: 'prism-input is-full', rows: 6,
        'aria-label': 'CSS', maxlength: '12000', placeholder: '[data-composer-card] { ... }',
        props: { value: draft.customStyle } })
      host.append(section('css-editor', '自定义 CSS', 'Custom CSS', [editor,
        k.actionRow(x, { title: L('应用到当前窗口', 'Apply to this window'),
          buttonLabel: L('保存 CSS', 'Save CSS'), onClick: () => void save({ customStyle: editor.value }) })]))
    }
  }
  function renderWorkspace(host, ctx) {
    const x = schemaCtx(ctx)
    originalWorkspace.render(host, x)
    // Remove controls that do not apply to DSH (Antigravity-only passive quota toggle & removed Prism Chat mode).
    host.querySelector('[data-prism-control="telemetryPassiveQuotaOnly"]')?.remove()
    host.querySelector('[data-prism-control="sidebarStudio"]')?.remove()
    host.querySelector('[data-ws-subparams="sidebarStudio"]')?.remove()
    annotate(host, 'composerDrafts', translated(x, '草稿由 DSH 自己跨会话保存。',
      'DSH handles draft persistence itself.'), true)
    annotate(host, 'contextGuard', translated(x, '使用 DSH 原生上下文读数，超过阈值时提示运行 /compact。',
      'Uses the native context reading and offers a /compact reminder at the threshold.'))
    window.PrismDshPartitions?.render(host, { ctx: x, config: draft, update: save,
      workspaces: nativeWorkspaces()?.list, openHostSettings })
    const interactCard = host.querySelector('[data-dock-section="interact"]')
    if (interactCard) {
      const k = x.uiKit || window.__agPrismDockUiKit
      const onOffToggle = (key, zh, en, descZh, descEn) => k.toggleRow(x, {
        rowClass: 'prism-row', labelWrapClass: 'prism-row-meta', labelLineClass: 'prism-row-title-line',
        labelClass: 'prism-row-title', ctrlClass: 'prism-row-ctrl',
        key, prismKey: key, fieldId: key, title: translated(x, zh, en), desc: translated(x, descZh, descEn),
        checked: draft[key] !== 'off', defaultValue: 'on', value: draft[key],
        onChange: on => void save({ [key]: on ? 'on' : 'off' }),
      })
      interactCard.append(
        onOffToggle('codexFlow', '步骤降噪与毛玻璃高清灯箱', 'Step folding & HD glass lightbox',
          '为多步工具调用提供一键收起，点击对话图片可缩放、翻页与双图对照。',
          'Offers one-click step folding for busy turns and a frosted-glass HD lightbox with zoom and side-by-side compare.'),
        onOffToggle('nativeSkin', '原生审批卡与设置页克制换肤', 'Restrained native approval & settings skin',
          '为 DSH 原生权限审批卡、设置弹窗与菜单增加轻度棱镜光学质感；选择宿主配色时自动礼让。',
          'Adds subtle optical styling to native DSH approval cards, dialogs, and menus; automatically yields to Host palette.'),
      )
    }
    const telemetryPane = host.querySelector('[data-ws-subtab="telemetry"]')
    if (telemetryPane) window.PrismDshHomeStudio?.mount(telemetryPane, { prepend: true, lang: x.lang })
    const stats = host.querySelector('[data-dock-section="telemetry"]')
    if (stats) {
      const { segment } = settings(ctx)
      const vial = segment('contextVialMode', '上下文试管', 'Context vial', [
        ['physical', translated(x, '实体试管', 'Physical vial')],
        ['compact', translated(x, '长条', 'Compact bar')],
        ['off', translated(x, '关闭', 'Off')],
      ])
      stats.querySelector('h3')?.after(vial)
      const info = document.createElement('p')
      info.className = 'dsh-prism-host-limitation'
      info.textContent = translated(x,
        '遥测条内嵌于输入框底部工具栏内，不改变输入框尺寸；关闭遥测模块后恢复 DSH 原生底部统计。',
        'Telemetry strip sits inside the composer toolbar without altering composer size; turn off Telemetry Module to restore native DSH bottom stats.')
      stats.append(info)
    }
  }
  function annotate(host, field, text, disable = false) {
    const row = host.querySelector(`[data-prism-control="${field}"]`)
    if (!row) return
    const note = document.createElement('p')
    note.className = 'dsh-prism-host-limitation'
    note.textContent = text
    row.append(note)
    if (disable) for (const control of row.querySelectorAll('button,input,select')) control.disabled = true
  }
  function renderMascot(host, ctx) {
    window.__agPrismDshMascotDock.render(host, schemaCtx(ctx))
  }
  function renderAI(host, ctx) {
    window.PrismDshAI.render(host, { ...settings(ctx), getConfig: () => draft, save, settings: draft })
  }
  function renderSystem(host, ctx) {
    const x = schemaCtx(ctx)
    window.PrismDshSystem?.render(host, { ctx: x, config: draft, getCurrent: () => draft, update: save,
      clean, call: dispatchDock, openHostSettings, version: PRISM_VERSION })
  }
  function searchItems(render, tab, ctx) {
    const sample = document.createElement('div')
    render(sample, ctx)
    return Array.from(sample.querySelectorAll('[data-prism-control]')).flatMap(node => {
      const key = node.dataset.prismControl
      const name = node.querySelector('.ctrl-label, .prism-row-label')?.textContent
      return name && key ? [{ id: tab + ':' + key, key, fieldId: key, tab, title: name, label: name }] : []
    })
  }

  const globalsBefore = new Map(Object.getOwnPropertyNames(window).filter(k => k.startsWith('__ag')).map(k => [k, window[k]]))
  document.head.append(style, localStyle)
  installVendor()
  const originalAppearance = window.__agPrismDockModules.appearance
  const originalWorkspace = window.__agPrismDockModules.workspace
  const originalHostTrigger = window.__agPrismDockHostTrigger
  const tabs = { appearance: renderAppearance, wallpaper: renderWallpaper,
    workspace: renderWorkspace, mascot: renderMascot, ai: renderAI, system: renderSystem }
  const sources = { appearance: originalAppearance, workspace: originalWorkspace,
    wallpaper: window.PrismDshWallpaperDock, mascot: window.__agPrismDshMascotDock, system: window.PrismDshSystem,
    ai: window.PrismDshAI }
  for (const [key, render] of Object.entries(tabs)) {
    window.__agPrismDockModules[key] = { render, getSearchItems: native => {
      const mod = sources[key]
      const items = mod?.getSearchItems ? mod.getSearchItems(schemaCtx(native)) : searchItems(render, key, native)
      if (key === 'appearance') {
        const ax = schemaCtx(native)
        const hsTitle = translated(ax, 'Home Studio 本机用量', 'Home Studio Local Usage')
        return [{ id: 'appearance:home-studio-usage', key: 'home-studio-usage', fieldId: 'home-studio-usage',
          tab: key, sectionId: 'home-studio-usage', title: hsTitle, label: hsTitle,
          keywords: 'Home Studio 用量 token 统计 仪表盘 缓存 模型' }, ...items]
      }
      if (key !== 'workspace') return items
      const filtered = items.filter(item => item?.key !== 'telemetryPassiveQuotaOnly' && item?.key !== 'sidebarStudio')
      const wx = schemaCtx(native)
      const title = translated(wx, '上下文试管', 'Context vial')
      const cfTitle = translated(wx, '步骤降噪与毛玻璃高清灯箱', 'Step folding & HD glass lightbox')
      const nsTitle = translated(wx, '原生审批卡与设置页克制换肤', 'Restrained native approval & settings skin')
      return [...filtered,
        { id: 'workspace:contextVialMode', key: 'contextVialMode', fieldId: 'contextVialMode',
          tab: key, subTab: 'telemetry', sectionId: 'telemetry', title, label: title },
        { id: 'workspace:codexFlow', key: 'codexFlow', fieldId: 'codexFlow',
          tab: key, subTab: 'models', sectionId: 'interact', title: cfTitle, label: cfTitle, keywords: 'codexFlow lightbox 灯箱 步骤折叠' },
        { id: 'workspace:nativeSkin', key: 'nativeSkin', fieldId: 'nativeSkin',
          tab: key, subTab: 'models', sectionId: 'interact', title: nsTitle, label: nsTitle, keywords: 'nativeSkin 审批卡 设置换肤' }]
    } }
  }
  window.__agPrismDockCssText = dockCss + `
    :host { --dock-titlebar-inset: 32px; }
    :host([data-dock-layout=pinned]) { position:fixed; inset:32px 0 0 auto; height:calc(100vh - 32px); z-index:9992; pointer-events:auto; }
    :host([data-dock-layout=pinned]) .prism-dock { height:100%; --dock-pin-inset:0px; }
  `
  window.__agPrismSetting = raw => {
    const command = JSON.parse(raw)
    return save(command.entries || { [command.key]: command.value })
  }
  window.__agPrismDockCall = raw => {
    const command = JSON.parse(raw)
    return dispatchDock(command.action, command.payload || {})
  }
  // Harness owns sidebar geometry, title, tooltip and pinning. The action
  // toggles the existing overlay instead of replacing the main conversation.
  const syncLauncher = () => {
    if (!trigger || !dockRuntime) return false
    setAttr(trigger, 'aria-expanded', dockRuntime.S.open)
    setAttr(trigger, 'aria-label', 'Prism Dock')
    setAttr(trigger, 'aria-keyshortcuts', 'Alt+Shift+P')
    return true
  }
  function PrismIcon({ size = 17, iconRef }) {
    return h('svg', { ref: iconRef, viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
      stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    ...originalHostTrigger.ICONS.prism.split('|').map(d => h('path', { d, key: d })))
  }
  function SidebarDockIcon({ size }) {
    const icon = React.useRef(null)
    React.useLayoutEffect(() => {
      const button = icon.current?.closest('button')
      if (!button) return
      const inMenu = button.getAttribute('role') === 'menuitem'
      trigger = button
      button.dataset.dshPrismTrigger = ''
      syncLauncher()
      const activate = event => {
        // DSH panel rows normally navigate on the delegated click. A Dock
        // is an overlay, so consume only this launcher's activation.
        event.preventDefault()
        event.stopPropagation()
        if (inMenu) dismissPanelMenu?.()
        if (button.closest('[data-shortcut-modal="sidebar"][aria-modal=true]')) ctx.get('layout')?.toggleSidebar()
        dockRuntime?.tg()
      }
      button.addEventListener('click', activate)
      return () => {
        button.removeEventListener('click', activate)
        if (trigger === button) trigger = null
      }
    }, [])
    return h(PrismIcon, { size, iconRef: icon })
  }
  function SidebarMoreBridge({ onDismiss }) {
    React.useLayoutEffect(() => {
      dismissPanelMenu = onDismiss
      return () => { if (dismissPanelMenu === onDismiss) dismissPanelMenu = null }
    }, [onDismiss])
    return null
  }
  window.__agPrismDockHostTrigger = {
    ...originalHostTrigger,
    createDockHostTrigger(runtime) {
      const native = originalHostTrigger.createDockHostTrigger(runtime)
      dockRuntime = runtime
      return { ...native, trig: syncLauncher, getTriggerBtn: () => trigger,
        bindObservers() { native.bindObservers(); syncLauncher() },
        syncInset() {
          runtime.h?.style.setProperty('--dock-titlebar-inset', '32px')
          return 32
        },
        lay() {
          native.lay()
          runtime.h?.style.setProperty('--dock-titlebar-inset', '32px')
        } }
    },
  }
  draft = clean(form.getSnapshot().value?.preferences)
  applyDraft()
  installShell()
  dock = window.__agPrismDock
  dock.sync(draft)
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: 'obsidian-prism', order: 11, label: 'Prism Dock',
  }, SidebarDockIcon))
  ctx.slots.inject('sidebar.panellist.actions', () => ctx.slots.register({
    name: 'sidebar.panellist.actions', id: 'obsidian-prism-menu',
  }, SidebarMoreBridge))
  installEffects()
  window.PrismDshWorkspace?.sync(draft)
  window.PrismDshPartitions?.sync(draft)
  window.PrismDshModels?.register(ctx, React)
  window.PrismDshEffort?.register(ctx, React, () => draft, save)
  const stopStats = window.PrismDshStats?.register(ctx, React, () => draft,
    fn => { subscribers.add(fn); return () => subscribers.delete(fn) }, save)
  if (stopStats) disposers.push(stopStats)
  window.PrismDshAI?.mountReasoning(ctx, React)
  const installedGlobals = new Map(Object.getOwnPropertyNames(window)
    .filter(key => key.startsWith('__ag') && window[key] !== globalsBefore.get(key))
    .map(key => [key, window[key]]))

  ripple = window.__agPrismHomeRippleHost.createHomeRippleController({
    rippleCore: window.__agCsRippleCore,
    isDestroyed: () => disposed,
    isAllowed: () => effectiveMotion() && draft.homeLayout === 'studio' && draft.homeRipple,
    isGlowAllowed: () => effectiveMotion() && draft.homeLayout === 'studio' && draft.homeGlow,
    isConvAllowed: effectiveMotion,
    getConvLevel: () => draft.convRipple,
    isConvRunning: () => Boolean(body.querySelector('[data-streaming="true"]')),
    isDarkTheme: () => effectiveTheme() === 'dark',
    motionReduced: () => !effectiveMotion(),
    getMinFrameGapMs: () => 1000 / (draft.performanceMode === 'performance' ? 60 : Number(draft.targetFps) || 180),
    getAmbientIntensity: () => Number(draft.ambientIntensity),
    getAccentTone: () => draft.accentTone,
    setAttrIfChanged: setAttr,
  })
  const dom = new MutationObserver(scheduleSurface)
  dom.observe(body, { subtree: true, childList: true })
  const hostMode = new MutationObserver(() => {
    const current = body.getAttribute('data-ds-dark-theme')
    if (current === darkBit) return
    hostTheme = current
    applyDraft()
  })
  hostMode.observe(body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
  for (const query of [themeMatch, reducedMotion]) query.addEventListener('change', applyDraft, { signal: events.signal })
  document.addEventListener('keydown', goBetweenTurns, { signal: events.signal })
  if (navigator.getBattery) navigator.getBattery().then(result => {
    if (disposed) return
    battery = result
    battery.addEventListener('chargingchange', applyDraft, { signal: events.signal })
    applyDraft()
  }).catch(() => {})
  disposers.push(form.subscribe(reload))
  scheduleSurface()

  function SettingsPage({ close }) {
    const frame = React.useRef(null)
    const [tab, setTab] = React.useState('appearance')
    usePreferences()
    React.useLayoutEffect(() => {
      const element = frame.current
      if (!element) return
      const shadow = element.shadowRoot || element.attachShadow({ mode: 'open' })
      const shadowStyle = document.createElement('style')
      shadowStyle.textContent = dockCss + `
        :host { display:block; width:100%; min-width:0; }
        .dsh-prism-page { min-height:380px; border:1px solid var(--hairline); border-radius:12px; overflow:hidden;
          background:var(--dock-bg); }
        .dsh-prism-page .dock-main { padding:12px; max-height: min(68vh, 850px); }
        .dsh-prism-page .dock-subtabs { margin:0; padding:10px 12px; border-bottom:1px solid var(--hairline); }
        .dsh-prism-page .dock-footer-quiet { padding:8px 12px; display:flex; align-items:center; gap:10px;
          border-top:1px solid var(--hairline); }
      `
      setAttr(element, 'data-theme', effectiveTheme())
      setAttr(element, 'data-accent', draft.accentTone)
      setAttr(element, 'data-dark-tone', draft.palette)
      setAttr(element, 'data-light-paper', draft.lightPreset)
      const lang = resolvedLanguage()
      const t = window.__agPrismDockBridges.createTranslator({ lang }, { win: window, doc: document })
      const view = { doc: document, win: window, lang, t, state: { config: draft, resolvedTheme: effectiveTheme() },
        defaultConfig: DEFAULTS, patchConfig: save, uiKit: kit(), setThemeMode: mode => save({ themeOverride: mode }) }
      const k = kit()
      const oldTop = shadow.querySelector('.dock-main')?.scrollTop || 0
      const page = k.mk(view, 'div', { class: 'dsh-prism-page' })
      const nav = k.createSubTabs(view, Object.entries(TABS).filter(([id]) => moduleEnabled(id)).map(([id, label]) => ({
        id, label: translated(view, ...label) })), tab, setTab)
      const panel = k.mk(view, 'div', { class: 'dock-main', role: 'tabpanel' })
      const active = moduleEnabled(tab) ? tab : 'appearance'
      view.state.activeSubtab = subTabs[active] || ''
      view.onSubtabChange = value => { subTabs[active] = value }
      view.openModal = options => window.__agPrismDockBridges.openModal(layer, options, view)
      view.toast = message => { status.textContent = String(message || '') }
      const layer = k.mk(view, 'div', { class: 'dock-modal-layer', hidden: true })
      tabs[active](panel, view)
      const button = k.mk(view, 'button', { class: 'btn-subtle', type: 'button',
        text: translated(view, '打开 Prism Dock', 'Open Prism Dock'), onClick: () => {
          close?.()
          window.requestAnimationFrame(() => dock.open({ tab }))
        } })
      const status = k.mk(view, 'span', { class: 'dock-muted', role: 'status',
        text: saveState === 'failed' ? translated(view, '保存失败', 'Save failed') : '' })
      page.append(nav, panel, k.mk(view, 'div', { class: 'dock-footer-quiet' }, [button, status]), layer)
      shadow.replaceChildren(shadowStyle, page)
      panel.scrollTop = oldTop
    }, [tab, epoch, close])
    return h('div', { ref: frame, 'data-prism-dsh-settings': '' })
  }

  window.PrismDshSystem?.startAutoUpdateCheck?.({
    getConfig: () => draft,
    save,
    version: PRISM_VERSION,
    signal: events.signal,
  })
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section', id: 'obsidian-prism', label: 'Obsidian Prism', order: 36,
  }, SettingsPage))
  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
    name: 'settings.section.icon', id: 'obsidian-prism',
  }, () => h(PrismIcon)))
  ctx.effect(() => () => {
    disposed = true
    events.abort()
    dom.disconnect()
    hostMode.disconnect()
    for (const off of disposers) off()
    dock.destroy()
    dockRuntime = null
    ripple.unmount()
    window.PrismDshWallpaper?.dispose?.()
    window.PrismDshModels?.dispose?.()
    window.PrismDshEffort?.dispose?.()
    window.PrismDshAI?.dispose?.()
    window.PrismDshWorkspace?.dispose?.()
    window.PrismDshPartitions?.dispose?.()
    delete window.PrismDshVialQuotas
    delete window.PrismDshStats
    window.__agPrismDshMascotDock?.dispose?.()
    window[Symbol.for('prism-harness.composer-motion')]?.dispose?.()
    window[Symbol.for('obsidian-prism-dsh.visual-accents')]?.dispose?.()
    window[Symbol.for('obsidian-prism-dsh.mascot')]?.dispose?.()
    window[Symbol.for('obsidian-prism-dsh.conversation')]?.dispose?.()
    window[Symbol.for('obsidian-prism-dsh.codex-flow')]?.dispose?.()
    window.PrismDshHomeStudio?.dispose?.()
    delete window.PrismDshHomeStudio
    for (const name of bgAttributes) body.removeAttribute(name)
    for (const name of rootAttributes) root.removeAttribute(name)
    root.removeAttribute('data-ag-prism-wallpaper')
    for (const key of fontProperties) body.style.removeProperty(key)
    for (const name of prismAttributes) for (const node of body.querySelectorAll(`[${name}]`)) node.removeAttribute(name)
    if (hostTheme === null) body.removeAttribute('data-ds-dark-theme')
    else setAttr(body, 'data-ds-dark-theme', hostTheme)
    for (const [key, active] of installedGlobals) {
      if (window[key] !== active) continue
      if (globalsBefore.has(key)) window[key] = globalsBefore.get(key)
      else delete window[key]
    }
    document.getElementById('ag-prism-overlay-portal')?.remove()
    document.getElementById('ag-prism-dock-trigger-css')?.remove()
    style.remove()
    localStyle.remove()
  }, 'Obsidian Prism host lifecycle')
}
