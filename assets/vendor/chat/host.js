/* Obsidian Prism, Copyright (C) 2026 RMvdesi. SPDX-License-Identifier: GPL-3.0-only */

export const CHAT_PRESET_ID = 'prism-chat';
export const name = 'prism-chat-tool-policy';
export const inject = ['tools'];

const reason = 'Tools are disabled in Prism Chat.';
let activePolicies = 0;

/** The preset scope offers no model-callable entries, including inherited tools. */
export function apply(ctx) {
  const disabled = {
    get() { return undefined; },
    getAll() { return []; },
    include() { return () => {}; },
    register() { throw new Error(reason); },
  };
  ctx.effect(function* () {
    yield ctx.tools.setRoot(disabled);
    // The inherited guard also covers tools from a later, more specific root.
    yield ctx.tools.guard(() => reason);
    activePolicies += 1;
    yield () => { activePolicies -= 1; };
  }, 'prism-chat.tool-policy');
}

export function installChatMode(ctx) {
  ctx.inject(['agentPresets'], scope => {
    let registered = false;
    scope.effect(async () => {
      const release = await scope.agentPresets.register({
        id: CHAT_PRESET_ID,
        name: 'Prism Chat',
        description: 'A conversation preset without model tool access.',
        order: 8,
        plugins: [
          { id: 'prism-tool-policy', name: import.meta.url },
          {
            id: 'persona', name: '@deepseek-ai/dsh-persona',
            config: {
              prefix: 'You are a helpful conversational assistant. This session has no tools. Use only the content supplied in the conversation. Never claim to have read files, executed commands, browsed the web, or taken external actions.',
              complete: true,
              includeRuntimeContext: false,
            },
          },
        ],
      });
      registered = true;
      return async () => {
        registered = false;
        await release();
      };
    }, 'prism-chat.register-preset');

    scope.inject(['connection'], route => {
      route.effect(() => route.connection.fetch.register({
        path: '/api/obsidian-prism/chat-mode',
        methods: ['GET'],
        async fetch() {
          const ready = registered && activePolicies > 0;
          const preset = ready && (await scope.agentPresets.list()).find(row => row.id === CHAT_PRESET_ID);
          return Response.json({ available: Boolean(preset && !preset.broken), presetId: CHAT_PRESET_ID },
            { headers: { 'Cache-Control': 'private, no-store' } });
        },
      }));
    });
  });
}
