/* SPDX-License-Identifier: GPL-3.0-only */
/* Modified 2026-12-14: inline the two OFL font subsets for offline model controls. */
import { readFile, writeFile } from 'node:fs/promises'

const read = file => readFile(new URL(file, import.meta.url), 'utf8')
const vendor = name => `assets/vendor/dock/${name}`
const join = async (files, separator = '\n;\n') => (await Promise.all(files.map(read))).join(separator)
const dock = await join([...['dock-tokens.css', 'dock-layout.css', 'dock-components.css', 'dock-swiss.css'].map(vendor),
  'assets/ai-dock.css', 'assets/wallpaper-dock.css', 'assets/mascot-dock.css', 'assets/system-dock.css',
  'assets/workspace-effects.css', 'assets/workspace-partitions.css'], '\n')
const modelFonts = await Promise.all(['googlesansflex', 'googlesanscode'].map(async face => {
  const bytes = await readFile(new URL(`assets/vendor/fonts/${face}.woff2`, import.meta.url))
  return `@font-face{font-family:prism-${face};font-weight:400 700;font-display:swap;src:url(data:font/woff2;base64,${bytes.toString('base64')}) format("woff2")}`
}))
const surface = modelFonts.join('\n') + '\n' + await join(['assets/palettes.css', 'assets/harness.css', 'assets/composer.css',
  'assets/visual-accents.css', 'assets/wallpaper.css', 'assets/mascot.css', 'assets/models.css',
  'assets/conversation.css', 'assets/codex-flow.css', 'assets/home-studio.css', 'assets/native-skin.css',
  'assets/ai-dock.css', 'assets/workspace-effects.css', 'assets/model-effort.css',
  'assets/workspace-partitions.css', 'assets/vial.css', 'assets/vendor/models/model-marks.css',
  'assets/vendor/models/effort-renderer.css', 'assets/model-menu.css'], '\n')
const sources = await join([
  ...['dock-i18n-cjk.js', 'dock-i18n-latin.js', 'dock-i18n-v2-cjk.js', 'dock-i18n-v2-latin.js',
    'dock-i18n-v2-vi.js', 'dock-i18n-v2-pt-br.js', 'dock-i18n-v3-cjk.js', 'dock-i18n-v3-latin.js',
    'dock-bridges.js', 'dock-ui-kit.js', 'dock-specimen.js', 'dock-store.js', 'dock-host-trigger.js',
    'dock-tab-appearance.js', 'dock-tab-workspace.js', 'dock-tab-system-modules.js',
    'dock-tab-system-about.js', 'dock-tab-system.js'].map(vendor),
  'assets/vendor/ripple/ripple-core.js', 'assets/vendor/ripple/home-ripple-host.js',
  'assets/vendor/wallpaper/master-shaders.js', 'assets/vendor/wallpaper/wallpaper-procedural.js',
  'assets/vendor/wallpaper/webgl-stage.js',
  'assets/vendor/models/periodic-2d-style.js', 'assets/vendor/models/periodic-2d-view.js', 'assets/vendor/models/elements.js',
  ...['mascot-bond-core', 'mascot-bond-i18n', 'mascot-codex-ui', 'mascot-winter-decor', 'mascot-hop-transition',
    'dual-mascot-rig', 'tavern-atlas-data', 'octopath-stage-webgl', 'dock-mascot-stage', 'dock-tab-mascot']
    .map(name => `assets/vendor/mascot/${name}.js`),
  'assets/mascot-dock.js', 'assets/wallpaper-dock.js', 'assets/ai-dock.js', 'assets/system-dock.js',
  'assets/workspace-partitions.js', 'assets/vial-quotas.js',
])
const effects = await join(['assets/composer.js', 'assets/visual-accents.js', 'assets/wallpaper.js',
  'assets/mascot.js', 'assets/model-keyboard.js', 'assets/vendor/models/hold-ring.js',
  'assets/vendor/models/effort-renderer.js', 'assets/model-team.js', 'assets/model-menu.js', 'assets/models.js', 'assets/model-effort.js',
  'assets/conversation.js', 'assets/codex-flow.js', 'assets/home-studio.js', 'assets/workspace-effects.js', 'assets/vendor/vial/capsule-skin.js',
  'assets/vendor/vial/vial-core.js', 'assets/workspace-stats.js'])
const shell = await read(vendor('dock-shell.js'))
const adapter = await read('client.source.js')
const compact = value => JSON.stringify(value)

await writeFile(new URL('client.js', import.meta.url),
  `/* Obsidian Prism DSH client built from the accompanying GPL-3.0-only sources. */
window.__ModuleLoader__.load({
  id: 'dsh-obsidian-prism',
  factory(require) {
    const React = require('react');
    const dockCss = ${compact(dock)};
    const surfaceCss = ${compact(surface)};
    const installVendor = () => {\n${sources}\n};
    const installEffects = () => {\n${effects}\n};
    const installShell = () => {\n${shell}\n};
    ${adapter}
    return { inject: ['slots', 'configForms'], apply };
  }
});
`)
