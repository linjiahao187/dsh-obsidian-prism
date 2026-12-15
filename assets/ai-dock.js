/* Obsidian Prism — AI Dock adapted for native DeepSeek Harness model access.
 * Upstream UI concepts and preference names Copyright (C) 2026 RMvdesi.
 * Modified 2026-12-15: enable on-expand AI thought translation by default.
 * SPDX-License-Identifier: GPL-3.0-only */
(() => {
  'use strict';
  const languages = [
    ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'], ['en', 'English'], ['ja', '日本語'],
    ['ko', '한국어'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['tr', 'Türkçe'],
    ['vi', 'Tiếng Việt'], ['pt-BR', 'Português (Brasil)'],
  ];
  const browserLanguages = { 'zh-CN': 'zh-Hans', 'zh-TW': 'zh-Hant' };
  const defaults = {
    thoughtTranslate: 'ai', thoughtView: 'immersive', thoughtTrigger: 'expand',
    translateTitles: false, translateToolSummaries: false, aiShowThinking: true, thoughtAutoOnExpand: false,
    stylePreset: 'technical', customPrompt: '', translationSource: 'en', translationTarget: 'zh-CN',
    suggester: false, promptEnhancer: false, suggesterTtl: 15,
    thoughtProvider: '', thoughtModel: '', suggesterProvider: '', suggesterModel: '', enhancerProvider: '', enhancerModel: '',
  };
  const choices = {
    thoughtTranslate: ['off', 'machine', 'ai'], thoughtView: ['immersive', 'bilingual'],
    thoughtTrigger: ['preload', 'expand'], stylePreset: ['technical', 'concise', 'custom'],
    translationSource: languages.map(([key]) => key), translationTarget: languages.map(([key]) => key),
    suggesterTtl: [5, 15, 30, 60],
  };
  const listeners = new Set();
  const translations = new Map();
  const suggestions = new Map();
  const running = new Map();
  const drafts = { source: '', result: '', status: '', mode: '', choices: [] };
  let config = { ...defaults };
  let locale = navigator.language || 'zh-CN';
  let revision = 0;
  let cacheEpoch = 0;
  let catalog = null;
  const modelLists = new Map();
  let runDock = null;

  function clean(raw = {}) {
    const output = { ...defaults };
    for (const [key, fallback] of Object.entries(defaults)) {
      const value = raw?.[key];
      if (choices[key]) { if (choices[key].includes(value)) output[key] = value; }
      else if (typeof fallback === 'boolean') { if (typeof value === 'boolean') output[key] = value; }
      else if (typeof value === 'string') output[key] = value.trim().slice(0, key === 'customPrompt' ? 2000 : 240);
    }
    return output;
  }

  function bump() { ++revision; for (const listener of listeners) listener(); }
  function sync(raw = {}) {
    const next = clean(raw);
    for (const [operation, mode] of running) {
      if ((mode === 'translate' && next.thoughtTranslate === 'off') ||
          (mode === 'enhance' && !next.promptEnhancer) || (mode === 'suggest' && !next.suggester)) operation.abort();
    }
    config = next;
    locale = raw.language && raw.language !== 'auto' ? raw.language : navigator.language || 'zh-CN';
    bump();
  }
  const textChoice = (zh, en) => locale.startsWith('zh') ? zh : en;
  const api = path => new URL(`api/obsidian-prism/ai/${path}`, document.baseURI);
  function element(doc, tag, text = '', className = '') {
    const value = doc.createElement(tag);
    if (text) value.textContent = text;
    if (className) value.className = className;
    return value;
  }

  class AiError extends Error {
    constructor(code) { super(code); this.code = code; }
  }
  function errorText(error, L) {
    if (error?.name === 'AbortError') return L('已取消。', 'Cancelled.');
    const labels = {
      'machine-unavailable': ['这台设备的浏览器没有可用的离线翻译。可切换为 DSH 已配置模型。', 'Device translation is unavailable in this browser. You can select a configured DSH model.'],
      'provider-unavailable': ['未找到所选 DSH 模型。请在 DSH 模型设置中确认路由后重试。', 'The selected DSH model is unavailable. Check its route in DSH model settings.'],
      'catalog-unavailable': ['暂时无法读取所选模型目录。', 'Could not load the selected model catalog.'],
      'model-failed': ['模型没有返回可用文字。请检查所选 DSH 模型。', 'The model returned no usable text. Check the selected DSH model.'],
      'output-truncated': ['模型已达到本次输出上限，下面仅是部分结果。', 'The model reached the response limit. The text below is partial.'],
      'request-aborted': ['请求已取消或超过 45 秒。', 'The request was cancelled or reached 45 seconds.'],
      'text-required': ['请填写 1–12,000 字符的内容。', 'Enter 1 to 12,000 characters.' ],
      'host-unavailable': ['Prism AI 后端未连接。请重新加载 DSH 插件。', 'Prism AI backend is unavailable. Reload the DSH plugin.'],
    };
    return L(...(labels[error?.code] ?? ['本次处理未完成。请重试。', 'This request did not complete. Try again.']));
  }

  async function getCatalog(provider) {
    const path = provider ? `catalog?${new URLSearchParams({ provider })}` : 'catalog';
    const response = await fetch(api(path), { credentials: 'same-origin', cache: 'no-store' });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new AiError(payload.error || 'host-unavailable');
    return payload;
  }

  function route(mode, options) {
    const prefix = mode === 'enhance' ? 'enhancer' : mode === 'suggest' ? 'suggester' : 'thought';
    return { provider: options[`${prefix}Provider`], model: options[`${prefix}Model`] };
  }

  function recall(cache, key) {
    const cached = cache.get(key);
    if (cached && cached.until > Date.now()) return cached.text;
    if (cached) cache.delete(key);
    return '';
  }
  function remember(cache, key, text, minutes) {
    if (cache.size >= 64) cache.delete(cache.keys().next().value);
    cache.set(key, { text, until: Date.now() + minutes * 60000 });
  }
  function clearCache(cache) { ++cacheEpoch; cache.clear(); bump(); }

  async function machineTranslate(text, options, signal) {
    const translator = window.Translator;
    if (typeof translator?.create !== 'function') throw new AiError('machine-unavailable');
    const sourceLanguage = browserLanguages[options.translationSource] || options.translationSource;
    const targetLanguage = browserLanguages[options.translationTarget] || options.translationTarget;
    if (sourceLanguage === targetLanguage) return text;
    if (typeof translator.availability === 'function' && await translator.availability({ sourceLanguage, targetLanguage }) === 'unavailable') {
      throw new AiError('machine-unavailable');
    }
    const device = await translator.create({ sourceLanguage, targetLanguage, signal });
    try { return await device.translate(text, { signal }); }
    finally { device.destroy?.(); }
  }

  async function modelText(mode, text, options, signal, update) {
    const response = await fetch(api('run'), {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, text, ...route(mode, options),
        language: options.translationTarget, style: options.stylePreset, custom: options.customPrompt }),
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      throw new AiError(failure.error || 'host-unavailable');
    }
    if (!response.headers.get('content-type')?.startsWith('application/x-ndjson') || !response.body) {
      throw new AiError('host-unavailable');
    }
    let pending = '';
    let result = '';
    let done = false;
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      pending += chunk;
      let boundary = pending.indexOf('\n');
      while (boundary >= 0) {
        const line = pending.slice(0, boundary);
        pending = pending.slice(boundary + 1);
        if (line) {
          const event = JSON.parse(line);
          if (event.error) throw new AiError(event.error);
          if (event.text) { result += event.text; update?.(result); }
          if (event.done) done = true;
        }
        boundary = pending.indexOf('\n');
      }
    }
    if (!done || !result.trim()) throw new AiError('model-failed');
    return result.trim();
  }

  async function processText(mode, source, option, signal, update) {
    const text = String(source ?? '').trim();
    if (mode !== 'diagnose' && (!text || text.length > 12000)) throw new AiError('text-required');
    const cache = mode === 'translate' ? translations : mode === 'suggest' ? suggestions : null;
    const key = JSON.stringify([mode, text, route(mode, option), option.thoughtTranslate,
      option.translationSource, option.translationTarget, option.stylePreset, option.customPrompt]);
    const cached = cache && recall(cache, key);
    if (cached) { update?.(cached); return cached; }
    const requestEpoch = cacheEpoch;
    const result = mode === 'translate' && option.thoughtTranslate === 'machine'
      ? await machineTranslate(text, option, signal)
      : await modelText(mode, text, option, signal, update);
    if (cache && requestEpoch === cacheEpoch) remember(cache, key, result, mode === 'suggest' ? option.suggesterTtl : 60);
    update?.(result);
    return result;
  }

  function reasoningComponent(React, props) {
    const { createElement: h, useEffect, useRef, useState, useSyncExternalStore } = React;
    useSyncExternalStore(handler => { listeners.add(handler); return () => listeners.delete(handler); }, () => revision);
    const [output, setOutput] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const request = useRef(null);
    const usedAuto = useRef(false);
    const source = props.text || '';
    const original = () => props.renderFactorySlot('conversation.chat.reasoning.content', { text: source, running: props.running });
    async function translate() {
      if (request.current || !source || props.running) return;
      const operation = new AbortController();
      request.current = operation;
      running.set(operation, 'translate');
      setBusy(true); setError(''); setOutput('');
      const preferences = config;
      try {
        const result = await processText('translate', source, preferences, operation.signal,
          preferences.thoughtTrigger === 'preload' ? setOutput : undefined);
        if (!operation.signal.aborted) setOutput(result);
      }
      catch (cause) { if (!operation.signal.aborted) setError(errorText(cause, textChoice)); }
      finally { running.delete(operation); if (request.current === operation) { request.current = null; setBusy(false); } }
    }
    useEffect(() => () => { request.current?.abort(); request.current = null; }, []);
    useEffect(() => {
      if (!config.thoughtAutoOnExpand || config.thoughtTranslate !== 'ai' || props.running || !source || usedAuto.current) return;
      usedAuto.current = true;
      void translate();
    }, [config.thoughtAutoOnExpand, config.thoughtTranslate, source, props.running]);
    if (!config.aiShowThinking) return h('p', { className: 'prism-ai-note' }, textChoice('思考正文已在 Prism 中隐藏。', 'Prism is hiding the reasoning body.'));
    if (config.thoughtTranslate === 'off' || !source) return original();
    const translated = output ? h('p', { className: 'prism-ai-inline-result', role: 'status' }, output) : null;
    const content = output && config.thoughtView === 'immersive'
      ? h('details', null, h('summary', null, textChoice('查看原文', 'Show original')), original()) : original();
    return h('div', { className: 'prism-ai-reasoning' },
      translated, content,
      h('button', { type: 'button', className: 'prism-ai-inline', disabled: busy || props.running, onClick: translate },
        busy ? textChoice('正在翻译…', 'Translating…') : textChoice('翻译这段已显示思考', 'Translate this visible reasoning')),
      error && h('p', { className: 'prism-ai-note', role: 'status' }, error));
  }

  function mountReasoning(ctx, React) {
    ctx.slots.inject('conversation.chat.reasoning.body', () => ctx.slots.register({
      name: 'conversation.chat.reasoning.body', priority: 80,
    }, props => reasoningComponent(React, props)));
    ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
      name: 'conversation.input.right', id: 'prism-ai-composer', order: 30,
    }, () => composerComponent(React)));
  }

  function setComposer(text, editor = document.querySelector('[data-composer-input][contenteditable="true"]')) {
    if (!editor) return false;
    editor.focus({ preventScroll: true });
    const selection = document.getSelection();
    if (!selection) return false;
    const range = document.createRange();
    range.selectNodeContents(editor);
    selection.removeAllRanges(); selection.addRange(range);
    return document.execCommand('insertText', false, text);
  }

  function splitSuggestions(value) {
    return value.split(/\r?\n/).map(item => item.replace(/^\s*[•*\d.)-]+\s*/, '').trim()).filter(Boolean).slice(0, 3);
  }

  function composerComponent(React) {
    const { createElement: h, useEffect, useRef, useState, useSyncExternalStore } = React;
    useSyncExternalStore(handler => { listeners.add(handler); return () => listeners.delete(handler); }, () => revision);
    const [result, setResult] = useState(null);
    const [status, setStatus] = useState('');
    const [busy, setBusy] = useState(false);
    const operationRef = useRef(null);
    useEffect(() => () => { operationRef.current?.abort(); operationRef.current = null; }, []);
    if (!config.promptEnhancer && !config.suggester) return null;

    async function run(mode, element) {
      if (operationRef.current) return;
      const editor = element.closest('[data-composer-card]')?.querySelector('[data-composer-input][contenteditable="true"]');
      const source = editor?.innerText || '';
      if (!source.trim()) return setStatus(textChoice('请先输入草稿。', 'Enter a draft first.'));
      const op = new AbortController(); operationRef.current = op; running.set(op, mode);
      setResult(null); setBusy(true); setStatus(textChoice('正在生成预览…', 'Generating preview…'));
      try {
        const value = await processText(mode, source, config, op.signal);
        if (op.signal.aborted) return;
        setResult({ mode, value, editor, source }); setStatus('');
      } catch (error) {
        if (operationRef.current === op) setStatus(errorText(error, textChoice));
      } finally {
        running.delete(op);
        if (operationRef.current === op) { operationRef.current = null; setBusy(false); }
      }
    }
    function accept(value) {
      if (!result.editor?.isConnected || result.editor.innerText !== result.source) {
        return setStatus(textChoice('草稿已变化，请再次生成。', 'The draft changed. Generate a new preview.'));
      }
      if (setComposer(value, result.editor)) { setStatus(''); setResult(null); }
    }
    const control = (label, action, title) => h('button', { type: 'button', title, 'aria-label': title, className: 'prism-ai-inline', disabled: busy,
      onClick: action }, label);
    const enabledResult = (result?.mode === 'enhance' && config.promptEnhancer) || (result?.mode === 'suggest' && config.suggester);
    return h('div', { className: 'prism-ai-composer-actions' },
      config.promptEnhancer && control(textChoice('增强', 'Enhance'), event => void run('enhance', event.currentTarget), textChoice('使用 DSH 模型增强当前草稿', 'Enhance the current draft with a DSH model')),
      config.suggester && control(textChoice('建议', 'Suggest'), event => void run('suggest', event.currentTarget), textChoice('使用 DSH 模型为当前草稿生成建议', 'Suggest follow-ups from the current draft with a DSH model')),
      (enabledResult || status) && h('div', { className: 'prism-ai-composer-preview', role: 'region', 'aria-label': textChoice('Prism AI 预览', 'Prism AI preview') },
        status && h('p', { role: 'status', className: 'prism-ai-note' }, status),
        enabledResult && (result.mode === 'enhance' ? h('div', null,
          h('p', { className: 'prism-ai-inline-result' }, result.value),
          control(textChoice('将增强稿放入输入框', 'Insert revised draft'), () => accept(result.value), textChoice('将增强稿放入输入框', 'Insert revised draft')))
          : h('div', { className: 'prism-ai-suggestions' }, ...splitSuggestions(result.value).map(value => h('button', {
            key: value, className: 'prism-ai-inline', type: 'button', onClick: () => accept(value),
          }, value)))),
        h('button', { type: 'button', className: 'prism-ai-inline', onClick: () => { operationRef.current?.abort(); setResult(null); setStatus(''); } }, textChoice('关闭', 'Close'))));
  }

  function render(host, options) {
    const { x, k, L, section, segment, toggle, getConfig, save } = options;
    const doc = host.ownerDocument;
    const cfg = clean(getConfig());
    const status = element(doc, 'p', drafts.status, 'dock-muted prism-ai-note'); status.setAttribute('role', 'status');
    const notify = value => { drafts.status = value; status.textContent = value; };
    const commit = values => void save(values);
    const select = (label, value, entries, changed) => {
      const input = element(doc, 'select', '', 'dock-input prism-select');
      input.setAttribute('aria-label', label);
      for (const [key, name] of entries) {
        const option = element(doc, 'option', name); option.value = key; input.append(option);
      }
      input.value = value;
      input.addEventListener('change', () => changed(input.value));
      return input;
    };
    const row = (label, widget) => {
      const container = element(doc, 'label', '', 'dock-row prism-ai-row');
      container.append(element(doc, 'span', label, 'dock-row-label'), widget); return container;
    };
    function button(name, action, attrs = {}) {
      const node = element(doc, 'button', name, 'dock-btn dock-btn-sm'); node.type = 'button';
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      node.addEventListener('click', event => { void Promise.resolve().then(() => action(event)).catch(error => notify(errorText(error, L))); });
      return node;
    }
    const block = (...children) => { const group = element(doc, 'div', '', 'prism-ai-actions'); group.append(...children); return group; };
    function binding(prefix, zh, en) {
      const summary = element(doc, 'details', '', 'dock-fold prism-ai-binding');
      summary.append(element(doc, 'summary', L(zh, en), 'dock-fold-summary'));
      const providerName = `${prefix}Provider`, modelName = `${prefix}Model`;
      const holder = element(doc, 'div', '', 'dock-fold-body');
      const providers = [['', L('使用 DSH 默认模型', 'Use the DSH default')], ...(catalog?.providers ?? []).map(item => [item.id, item.name || item.id])];
      if (cfg[providerName] && !providers.some(([id]) => id === cfg[providerName])) providers.push([cfg[providerName], cfg[providerName]]);
      const modelInput = element(doc, 'input', '', 'dock-input'); modelInput.value = cfg[modelName];
      modelInput.placeholder = catalog?.default?.model || L('模型 ID，可留空使用默认值', 'Model ID, blank for default'); modelInput.maxLength = 240;
      modelInput.addEventListener('change', () => commit({ [modelName]: modelInput.value }));
      holder.append(row(L('DSH 供应商', 'DSH provider'), select(L('DSH 供应商', 'DSH provider'), cfg[providerName], providers,
        value => commit({ [providerName]: value, [modelName]: '' }))), row(L('模型覆盖', 'Model override'), modelInput));
      const models = modelLists.get(cfg[providerName]);
      if (models?.length) holder.append(row(L('已读取模型', 'Available models'), select(L('已读取模型', 'Available models'), cfg[modelName],
        [['', L('选择模型', 'Select a model')], ...models.map(item => [item.id, item.name || item.id])], value => commit({ [modelName]: value }))));
      holder.append(block(button(L('读取供应商', 'Load providers'), async () => {
        catalog = await getCatalog(); render(host, options);
      }), button(L('读取所选模型目录', 'Load provider models'), async () => {
        catalog ||= await getCatalog();
        const provider = clean(getConfig())[providerName] || catalog.default?.provider;
        if (!provider) throw new AiError('provider-unavailable');
        const value = await getCatalog(provider);
        modelLists.set(clean(getConfig())[providerName], value.models || []); render(host, options);
      })));
      summary.append(holder); return summary;
    }

    const input = element(doc, 'textarea', '', 'dock-textarea prism-ai-textarea');
    input.value = drafts.source; input.rows = 4; input.maxLength = 12000;
    input.placeholder = L('粘贴要翻译的已显示文本，或读取当前输入框。', 'Paste visible text to translate, or load the current composer draft.');
    input.setAttribute('aria-label', L('处理文字', 'Text to process'));
    input.addEventListener('input', () => { drafts.source = input.value; });
    const output = element(doc, 'textarea', '', 'dock-textarea prism-ai-textarea');
    output.readOnly = true; output.rows = 4; output.value = drafts.result;
    output.setAttribute('aria-label', L('处理结果', 'Result'));
    const suggested = element(doc, 'div', '', 'prism-ai-suggestions');
    const put = text => { drafts.source = text.slice(0, 12000); input.value = drafts.source; };
    const openInsert = text => { if (!setComposer(text)) notify(L('请先打开一个会话的输入框。', 'Open a conversation composer first.')); };
    function paintSuggestions() {
      suggested.replaceChildren(...drafts.choices.map(text => button(text, () => openInsert(text))));
    }
    paintSuggestions();
    const selection = button(L('读取选中文字', 'Use selected text'), () => {
      const text = selection.dataset.selected || document.getSelection()?.toString() || '';
      if (text.trim()) put(text); else notify(L('请先选中文字，或直接粘贴。', 'Select visible text first, or paste it here.'));
    });
    selection.addEventListener('pointerdown', () => { selection.dataset.selected = document.getSelection()?.toString().slice(0, 12000) || ''; });
    const fromComposer = button(L('读取当前草稿', 'Load composer draft'), () => {
      const value = document.querySelector('[data-composer-input][contenteditable="true"]')?.innerText || '';
      if (value.trim()) put(value); else notify(L('当前输入框没有草稿。', 'The current composer has no draft.'));
    });
    async function action(mode) {
      if (runDock) return;
      const current = clean(getConfig());
      if (mode === 'translate' && current.thoughtTranslate === 'off') return notify(L('请先选择翻译模式。', 'Select a translation mode first.'));
      if ((mode === 'suggest' && !current.suggester) || (mode === 'enhance' && !current.promptEnhancer)) return;
      const controller = new AbortController(); runDock = controller; running.set(controller, mode);
      const start = performance.now();
      if (mode !== 'diagnose') {
        drafts.mode = mode; drafts.result = ''; drafts.choices = []; output.value = ''; paintSuggestions();
      }
      notify(L('正在处理…', 'Working…'));
      try {
        const diagnostic = mode === 'diagnose';
        const update = diagnostic ? undefined : text => { drafts.result = text; if (output.isConnected) output.value = text; };
        const value = await processText(mode, diagnostic ? '' : drafts.source, current, controller.signal, update);
        if (mode === 'suggest') {
          drafts.choices = splitSuggestions(value);
          paintSuggestions();
        }
        notify(mode === 'diagnose' && !/\bREADY\b/i.test(value)
          ? L('模型已响应，但未返回预期的 READY。', 'The model responded but did not return READY.')
          : L(`已完成 · ${Math.round(performance.now() - start)} 毫秒`, `Done · ${Math.round(performance.now() - start)} ms`));
      } catch (error) { notify(errorText(error, L)); }
      finally { running.delete(controller); if (runDock === controller) runDock = null; }
    }
    const operations = [button(L('翻译', 'Translate'), () => action('translate'))];
    function translateSelected(zh, en) {
      let selected = '';
      const control = button(L(zh, en), () => {
        const text = selected || document.getSelection()?.toString() || '';
        if (!text.trim()) return notify(L('先选中对应文字，再点击此操作。', 'Select the visible text before using this action.'));
        put(text);
        return action('translate');
      });
      control.addEventListener('pointerdown', () => { selected = document.getSelection()?.toString() || ''; });
      return control;
    }
    if (cfg.translateTitles) operations.push(translateSelected('翻译选中的会话标题', 'Translate the selected session title'));
    if (cfg.translateToolSummaries) operations.push(translateSelected('翻译选中的工具摘要', 'Translate the selected tool summary'));
    if (cfg.promptEnhancer) operations.push(button(L('增强草稿', 'Enhance draft'), () => action('enhance')));
    if (cfg.suggester) operations.push(button(L('生成追问建议', 'Suggest follow-up prompts'), () => action('suggest')));
    operations.push(button(L('取消', 'Cancel'), () => runDock?.abort()));

    const style = [];
    if (cfg.thoughtTranslate !== 'off') {
      style.push(
        toggle('translateToolSummaries', '工具摘要翻译入口', 'Tool summary translation action'),
        toggle('translateTitles', '会话标题翻译入口', 'Session title translation action'),
        segment('thoughtView', '译文视图', 'Translation view', [['immersive', L('沉浸', 'Immersive')], ['bilingual', L('双语', 'Bilingual')]]),
        row(L('翻译目标语言', 'Target language'), select(L('翻译目标语言', 'Target language'), cfg.translationTarget, languages, value => commit({ translationTarget: value }))));
    }
    if (cfg.thoughtTranslate === 'machine') style.push(row(L('源语言', 'Source language'),
      select(L('源语言', 'Source language'), cfg.translationSource, languages, value => commit({ translationSource: value }))));
    if (cfg.thoughtTranslate === 'ai') {
      style.push(segment('thoughtTrigger', '译文刷新方式', 'Translation display', [['preload', L('逐帧显示', 'Stream preview')], ['expand', L('完成后显示', 'Show on completion')]]),
        toggle('thoughtAutoOnExpand', '主动展开思考时自动发送该段', 'Translate only when I open the reasoning'),
        segment('stylePreset', '翻译风格', 'Translation style', [['technical', L('技术', 'Technical')], ['concise', L('简洁', 'Concise')], ['custom', L('自定义', 'Custom')]]),
        binding('thought', '思考翻译模型绑定', 'Reasoning model binding'));
      if (cfg.stylePreset === 'custom') {
        const custom = element(doc, 'textarea', '', 'dock-textarea prism-ai-textarea');
        custom.maxLength = 2000; custom.value = cfg.customPrompt; custom.rows = 3;
        custom.setAttribute('aria-label', L('自定义翻译提示', 'Custom translation style'));
        style.push(custom, block(button(L('保存提示', 'Save prompt'), () => commit({ customPrompt: custom.value }))));
      }
    }

    host.replaceChildren(
      section('ai-host-thinking', '原生思考显示', 'Native thinking display', [toggle('aiShowThinking', '显示 DSH 已提供的思考正文', 'Show reasoning provided by DSH')]),
      section('ai-profiles', '模型配置', 'Model configuration', [element(doc, 'p', L('使用 DSH 已配置的模型和权限。供应商账号、代理及凭据在 DSH 中管理。', 'Uses your DSH model routes. Manage provider accounts, proxy settings, and credentials in DSH.'), 'dock-muted'),
        block(button(L('读取已配置供应商', 'Load configured providers'), async () => { catalog = await getCatalog(); notify(L(`已读取 ${catalog.providers?.length || 0} 个 DSH 路由。`, `Loaded ${catalog.providers?.length || 0} DSH routes.`)); render(host, options); }),
          button(L('清除 Prism 模型绑定', 'Clear Prism model bindings'), () => commit({ thoughtProvider: '', thoughtModel: '', suggesterProvider: '', suggesterModel: '', enhancerProvider: '', enhancerModel: '' })))]),
      section('ai-thought-translate', '思考转译', 'Reasoning translation', [
        segment('thoughtTranslate', '思考转译', 'Reasoning translation', [['off', L('关闭', 'Off')], ['machine', L('设备机翻', 'On-device')], ['ai', L('DSH 模型', 'DSH model')]]),
        ...style,
        block(element(doc, 'span', L(`本页翻译缓存 ${translations.size} 条`, `${translations.size} cached translations`), 'dock-muted'),
          button(L('清除缓存', 'Clear cache'), () => { clearCache(translations); render(host, options); }),
          button(L('一键诊断', 'Run diagnostic'), async () => {
            const current = clean(getConfig());
            if (current.thoughtTranslate === 'machine') {
              if (typeof window.Translator?.availability !== 'function') throw new AiError('machine-unavailable');
              const from = browserLanguages[current.translationSource] || current.translationSource;
              const to = browserLanguages[current.translationTarget] || current.translationTarget;
              const state = await window.Translator.availability({ sourceLanguage: from, targetLanguage: to });
              notify(state === 'unavailable' ? errorText(new AiError('machine-unavailable'), L) : L(`浏览器设备翻译状态：${state}`, `Browser on-device state: ${state}`));
            } else if (current.thoughtTranslate === 'ai') await action('diagnose');
            else notify(L('思考转译已关闭。', 'Reasoning translation is off.'));
          }))]),
      section('ai-suggester', '追问建议', 'Follow-up suggestions', [toggle('suggester', '显示追问建议操作', 'Enable follow-up suggestions'),
        ...(cfg.suggester ? [binding('suggester', '追问建议模型绑定', 'Suggestion model binding'),
          row(L('建议缓存时长', 'Suggestion cache lifetime'), select(L('建议缓存时长', 'Suggestion cache lifetime'), String(cfg.suggesterTtl), [5, 15, 30, 60].map(number => [String(number), `${number} min`]), value => commit({ suggesterTtl: Number(value) }))),
          block(element(doc, 'span', L(`本页建议缓存 ${suggestions.size} 条`, `${suggestions.size} cached suggestions`), 'dock-muted'),
            button(L('清除建议缓存', 'Clear suggestion cache'), () => { clearCache(suggestions); render(host, options); }))] : [])]),
      section('ai-prompt-enhancer', '提示词增强', 'Prompt enhancer', [toggle('promptEnhancer', '显示提示词增强操作', 'Enable prompt enhancement'),
        ...(cfg.promptEnhancer ? [binding('enhancer', '提示词增强模型绑定', 'Enhancer model binding')] : [])]),
      section('ai-workbench', '手动处理', 'Manual actions', [input, block(selection, fromComposer), block(...operations),
        output, suggested, status, block(button(L('将结果放入输入框', 'Insert result into composer'), () => {
          if (drafts.result.trim()) openInsert(drafts.result);
        }), button(L('复制结果', 'Copy result'), async () => { if (drafts.result) await navigator.clipboard.writeText(drafts.result); }))]));
  }

  function dispose() {
    for (const operation of running.keys()) operation.abort();
    running.clear(); translations.clear(); suggestions.clear(); modelLists.clear();
    Object.assign(drafts, { source: '', result: '', status: '', mode: '', choices: [] });
    catalog = null; runDock = null; listeners.clear();
  }

  window.PrismDshAI = { clean, sync, render, mountReasoning, dispose, defaults };
})();
