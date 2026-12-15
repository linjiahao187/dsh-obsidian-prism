/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/blob/f7568ce/dual-mascot-rig.js
 * SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-12-11: export original pixel frames for a local Harness compositor.
 */
'use strict';

// Usage: node extract-frames.cjs /path/to/f7568ce/dual-mascot-rig.js
const fs = require('node:fs');
const path = require('node:path');

const upstream = process.argv[2];
if (!upstream) throw new Error('Pass the source path to Obsidian Prism f7568ce dual-mascot-rig.js.');
const { mascotArt } = require(path.resolve(upstream));
const colors = [];
const colorIds = new Map();
const frames = [];
const frameIds = new Map();

function frame(draw, width, height) {
  const runs = [];
  const ctx = {
    fillStyle: '',
    fillRect(x, y, length, unit) {
      // Each record paints one contiguous palette run, in original layer order.
      if (unit !== 1 || x < 0 || y < 0 || x + length > width || y >= height) {
        throw new Error(`Pixel run outside ${width}x${height}: ${x},${y},${length},${unit}`);
      }
      if (!colorIds.has(this.fillStyle)) {
        colorIds.set(this.fillStyle, colors.length);
        colors.push(this.fillStyle);
      }
      const colorId = colorIds.get(this.fillStyle);
      if (colorId > 255) throw new Error('Pixel palette exceeds one byte.');
      runs.push(colorId, x, y, length);
    },
  };
  draw(ctx);
  if (runs.length === 0) throw new Error('Source returned an empty mascot frame.');
  const encoded = Buffer.from(runs).toString('base64');
  if (!frameIds.has(encoded)) {
    frameIds.set(encoded, frames.length);
    frames.push(encoded);
  }
  return frameIds.get(encoded);
}

const actors = {};
for (const [kind, trick, symbol] of [
  ['clawd', 'happy', 'spark'], ['cat', 'groom', 'heart'], ['dragon', 'dragonFlame', 'spark'], ['whale', 'whaleSpout', 'heart'],
]) {
  const draw = (pose, count, extra = {}) => Array.from({ length: count }, (_, tick) => frame(ctx => {
    mascotArt.drawMainActor(ctx, kind, pose, tick, 8, 17, 1, { clipTick: tick, ...extra });
  }, 32, 30));
  actors[kind] = {
    width: 32, height: 30,
    idle: draw('idle', 8), blink: draw('idle', 1, { blink: true }), hover: draw('peek', 4),
    trick: draw(trick, kind === 'dragon' || kind === 'whale' ? 14 : 8, { sym: symbol }),
    repeat: draw('jiggle', 9, { sym: 'note' }),
  };
}

for (const kind of ['cowboy', 'shades', 'wizard']) {
  const draw = name => frame(ctx => mascotArt.drawMiniCrab(ctx, kind, name, 2, 5, 1), 20, 16);
  const idle = draw('idle');
  const trick = draw('trick');
  const walk = draw('walkB');
  actors[kind] = {
    width: 20, height: 16,
    idle: [idle], blink: [idle], hover: [walk, idle],
    trick: [trick, walk, trick, idle, trick, idle], repeat: [walk, trick, walk, idle],
  };
}

const header = `/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * https://github.com/RMvdesi/obsidian-prism/blob/f7568ce/dual-mascot-rig.js
 * SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-12-11: binary row runs exported from the original mascotArt.
 * Regenerate using extract-frames.cjs and the source revision above.
 */`;
const data = { revision: 'f7568ce', colors, frames, actors };
fs.writeFileSync(path.join(__dirname, 'frames.js'), `${header}\n(() => {\n  'use strict';\n  globalThis[Symbol.for('obsidian-prism-dsh.mascot-art')] = ${JSON.stringify(data)};\n})();\n`);
console.log(`${Object.keys(actors).length} original actors, ${frames.length} distinct poses, ${colors.length} palette colors.`);
