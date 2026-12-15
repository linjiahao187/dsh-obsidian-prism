// SPDX-License-Identifier: GPL-3.0-only
// Modified 2026-12-15: guard schemastery.volatile() and settings.configure() for DSH 0.2.2-rc.x compatibility; remove unused Prism Chat preset registration.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import Schema from '@deepseek-ai/schemastery';
import { createWallpaperStore } from './wallpaper-store.js';
import { createSystemStore } from './system-store.js';
import { createUsageStore } from './usage-store.js';
import { installAiRoutes } from './assets/vendor/ai/host.js';

export const name = 'obsidian-prism';

const preferencesSchema = Schema.dict(Schema.any()).default({});
export const Config = Schema.object({
  preferences: typeof preferencesSchema.volatile === 'function' ? preferencesSchema.volatile() : preferencesSchema,
});

const prefix = '/api/obsidian-prism';
const daylight = new URL('./assets/daylight-blinds.avif', import.meta.url);

export function apply(ctx) {
  installAiRoutes(ctx);
  ctx.inject(['settings'], scoped => {
    if (typeof scoped.settings?.configure === 'function') {
      scoped.effect(() => scoped.settings.configure({ auto: false }, ctx.fiber));
    }
  });

  ctx.inject(['configEditor', 'connection'], scoped => {
    const directory = join(dirname(scoped.configEditor.documentPath), 'obsidian-prism');
    const store = createWallpaperStore(directory);
    const system = createSystemStore(directory, scoped.configEditor.documentPath, () => ctx.get?.('pluginManager'));
    const usage = createUsageStore(scoped.configEditor.documentPath);
    const register = (name, methods, fetch, requestBody = 'buffered') => {
      scoped.effect(() => scoped.connection.fetch.register({
        path: `${prefix}/${name}`, methods, requestBody, fetch,
      }));
    };

    const asset = (name, source, type) => register(name, ['GET', 'HEAD'], async request => {
      const bytes = await readFile(source);
      return new Response(request.method === 'HEAD' ? null : bytes, { headers: {
        'Content-Type': type, 'Content-Length': String(bytes.length),
        'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff',
      } });
    });
    asset('assets/daylight-blinds.avif', daylight, 'image/avif');
    asset('assets/daylight-blinds-depth.png', new URL('./assets/daylight-blinds-depth.png', import.meta.url), 'image/png');
    for (const file of ['keyboard-3d-gl.js', 'oled-cyber-screen.js', 'audio-fx.js', 'pbr-grain-assets.js']) {
      asset('keyboard/' + file, new URL('./assets/vendor/models/keyboard/' + file, import.meta.url), 'application/javascript; charset=utf-8');
    }
    register('system', ['GET', 'POST'], system.action);
    register('usage', ['GET'], usage.action);
    register('wallpaper/meta', ['GET'], store.meta);
    register('wallpaper/file', ['GET', 'HEAD', 'POST'], store.file, 'streaming');
    register('wallpaper/clear', ['POST'], store.clear);
  });
}
