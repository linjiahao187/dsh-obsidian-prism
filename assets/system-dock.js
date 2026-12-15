/*
 * Obsidian Prism — Copyright (C) 2026 RMvdesi
 * SPDX-License-Identifier: GPL-3.0-only
 * Adapted System controls for DeepSeek Harness.
 * Modified 2026-12-15: add in-plugin update check & one-click update, remove external repo links from UI.
 */
(() => {
  'use strict';

  const languages = [
    ['auto', 'Auto'], ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'], ['en', 'English'],
    ['ja', '日本語'], ['ko', '한국어'], ['es', 'Español'], ['fr', 'Français'],
    ['de', 'Deutsch'], ['tr', 'Türkçe'], ['vi', 'Tiếng Việt'], ['pt-BR', 'Português (Brasil)'],
  ];
  const format = 'obsidian-prism-dsh';
  const maxBackupBytes = 128 * 1024;
  const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
  const generalItems = [
    ['host-appearance-shortcut', 'host-appearance-shortcut', null, '宿主设置', 'Harness settings'],
    ['language', 'language', 'language', 'Prism 语言', 'Prism language'],
    ['storage-health', 'storage-health', null, '本地存储与内存', 'Local storage and memory'],
    ['storage-snapshots', 'storage-snapshots', null, '设置快照', 'Settings snapshots'],
    ['config-export', 'storage-snapshots', null, '导出设置', 'Export settings'],
    ['config-import', 'storage-snapshots', null, '导入设置', 'Import settings'],
    ['config-reset', 'storage-snapshots', null, '恢复默认', 'Restore defaults'],
    ['engine-advanced', 'engine-advanced', null, '高级设置', 'Advanced settings'],
    ['network-proxy', 'network-proxy', null, '网络代理', 'Network proxy'],
    ['about-version', 'about-version', null, '版本与更新', 'Version & updates'],
    ['autoCheckUpdates', 'about-version', 'autoCheckUpdates', '自动检查更新并提示', 'Auto-check updates'],
  ];
  let settingsSubtab = 'modules';
  let settingsFeedback;
  let paintSettingsFeedback;

  function localize(ctx) {
    const isChinese = String(ctx.lang || navigator.language).startsWith('zh');
    return (zh, en) => isChinese ? zh : en;
  }

  function translate(ctx, key, fallback) {
    const result = ctx.t?.(key, fallback);
    return result && result !== key ? result : fallback;
  }

  function getSearchItems(ctx = {}) {
    const l = localize(ctx);
    const group = translate(ctx, 'sysSubGeneral', l('通用', 'General'));
    const modules = window.__agPrismDockSystemModules?.getModulesSearchItems?.(ctx) ?? [];
    const compatibility = l('扩展兼容性', 'Extension compatibility');
    return [...modules.filter(item => !['dlc-offline-import', 'wallpaper-scene-engine'].includes(item.fieldId)), {
      id: 'system:extension-compatibility', tab: 'system', subTab: 'modules', subtab: 'modules',
      fieldId: 'dsh-module-availability', sectionId: 'dsh-module-availability',
      sectionLabel: translate(ctx, 'sysSubModules', l('模块', 'Modules')),
      label: compatibility, title: compatibility, keywords: 'Steam 创意工坊 Windows Scene Engine',
    }, ...generalItems.map(
      ([fieldId, sectionId, key, zh, en]) => ({
        id: 'system:' + fieldId, tab: 'system', subtab: 'general', subTab: 'general',
        key, fieldId, sectionId, sectionLabel: group, label: l(zh, en), title: l(zh, en),
        keywords: zh + ' ' + en,
      }),
    )];
  }

  async function request(doc, payload) {
    const response = await fetch(new URL('api/obsidian-prism/system', doc.baseURI), payload ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    } : undefined);
    if (!response.ok) throw new Error('System request failed: ' + response.status);
    const result = await response.json();
    if (!result?.ok) throw new Error(result?.code || 'System request failed');
    return result;
  }

  function render(host, { ctx = {}, config, update, clean, call, version, getCurrent, openHostSettings }) {
    const doc = host.ownerDocument;
    const kit = ctx.uiKit || window.__agPrismDockUiKit;
    const bridges = ctx.bridges || window.__agPrismDockBridges;
    const l = localize(ctx);
    const internal = !ctx.switchTab;
    const state = { ...ctx.state };
    state.activeSubtab = (internal ? settingsSubtab : state.activeSubtab) === 'general' ? 'general' : 'modules';
    const field = state.highlightSection || state._pendingFocus;
    if (generalItems.some(item => item[0] === field || item[1] === field)) state.activeSubtab = 'general';

    const current = () => clean(getCurrent?.() ?? config);
    const vm = { ...ctx, doc, state, uiKit: kit, bridges, patchConfig: update, callDock: call };
    const mk = (tag, attrs, children) => kit.mk(vm, tag, attrs, children);
    const div = (className, children, attrs) => mk('div', { class: className, ...attrs }, children);
    const text = (tag, className, value) => mk(tag, { class: className, text: value });
    const muted = value => text('p', 'dock-muted', value);
    const button = (label, id, action, variant = '', attributes = {}) =>
      mk('button', {
        type: 'button', class: ['dock-btn', 'dock-btn-sm', variant].filter(Boolean).join(' '), text: label,
        'data-dock-action': id, ...attributes, on: { click: action },
      });
    const info = (label, desc) => div('dock-row-info', [
      text('span', 'dock-row-label', label), desc && text('span', 'ctrl-desc', desc),
    ]);
    const card = (id, title, children) => mk('section', {
      class: 'dock-card', 'data-dock-section': id, 'data-field-id': id,
    }, [title && text('h3', 'dock-card-title', title), ...children]);

    const body = div('dock-subtab-pane');
    const status = mk('p', { class: 'dock-muted prism-system-status', role: 'status', hidden: true });
    const localModal = div('dock-modal-layer', [], { hidden: true });
    const localFeedback = div('prism-system-feedback', [status], { 'data-prism-system-feedback': '' });
    const modal = options => (ctx.openModal || (spec => bridges.openModal(localModal, spec, vm)))({
      cancelText: translate(ctx, 'dock.common.cancel', l('取消', 'Cancel')), ...options,
    });
    function paintStatus(message, tone, undo) {
      status.textContent = message;
      status.hidden = !message;
      status.classList.toggle('is-error', tone === 'error');
      localFeedback.querySelector('[data-dock-action="module-undo"]')?.remove();
      if (undo) localFeedback.append(button(translate(ctx, 'toastUndo', l('撤销', 'Undo')), 'module-undo', undo));
    }
    function report(message, tone = 'ok', undo) {
      if (ctx.toast) ctx.toast(message, undo ? {
        tone, durationMs: 6000, actions: [
          { label: translate(ctx, 'toastUndo', l('撤销', 'Undo')), primary: true, onClick: undo },
        ],
      } : tone);
      else {
        settingsFeedback = [message, tone, undo];
        paintSettingsFeedback?.(...settingsFeedback);
      }
    }
    const onError = (message, error) => report(
      error?.code === 'INVALID_UNDO_TOKEN' ? l('撤销已过期。', 'Undo has expired.') : message, 'error',
    );

    if (internal) {
      paintSettingsFeedback = paintStatus;
      if (settingsFeedback) paintStatus(...settingsFeedback);
    }
    vm.toast = ctx.toast || ((message, tone) => report(message, typeof tone === 'string' ? tone : tone?.tone));
    vm.openModal = modal;
    vm.showHumanError = error => ctx.showHumanError?.(error) ||
      onError(l('无法完成棱镜系统操作。', 'Could not complete the Prism system action.'), error);
    vm.refresh = result => {
      state.config = clean(result?.config ?? getCurrent?.() ?? config);
      return ctx.refresh?.(result);
    };

    function renderModules() {
      state.config = current();
      const modules = window.__agPrismDockSystemModules;
      if (!modules?.renderModules) {
        body.replaceChildren(muted(l('模块列表加载失败。', 'Module list could not be loaded.')));
        return;
      }
      const modulePane = div('prism-system-modules');
      body.replaceChildren(modulePane);
      vm.disableModuleWithUndo = async ({ moduleId, moduleLabel, onAfterDisable, onAfterUndo }) => {
        try {
          const result = await call('module-disable', { moduleId });
          if (!result?.ok) throw result;
          vm.refresh(result);
          onAfterDisable?.(result);
          const undo = async () => {
            try {
              const reverted = await call('module-undo', { undoToken: result.undoToken });
              if (!reverted?.ok) throw reverted;
              vm.refresh(reverted);
              onAfterUndo?.(reverted);
              report(l(moduleLabel + ' 已恢复。', moduleLabel + ' restored.'));
            } catch (error) {
              onError(l('无法恢复模块。', 'Could not restore the module.'), error);
            }
          };
          report(l(moduleLabel + ' 已停用。', moduleLabel + ' disabled.'), 'info',
            result.undoToken ? undo : undefined);
        } catch (error) {
          onError(l('无法停用模块。', 'Could not disable the module.'), error);
        }
      };
      modules.renderModules(modulePane, vm);
      modulePane.querySelector('#dlc-offline-import')?.remove();
      modulePane.append(card('dsh-module-availability', l('扩展兼容性', 'Extension compatibility'), [
        muted(l(
          '3D 模型键盘附带在 Prism 插件中，按需加载。Steam 创意工坊壁纸需要 Windows 场景引擎。',
          'The 3D model keyboard ships with Prism and loads on demand. Steam Workshop wallpapers require the Windows scene engine.',
        )),
      ]));
    }

    function renderGeneral() {
      const alive = () => host.contains(form);
      const statusRow = (label, control) => div('dock-row', [info(label), control]);
      const rowAction = (id, title, desc, label, action, variant) => div('dock-row', [
        info(title, desc), button(label, id, action, variant),
      ], { 'data-field-id': id });
      const saved = () => report(l('设置已保存。', 'Settings saved.'));
      const saveError = () => onError(l('无法保存设置。', 'Could not save settings.'));
      const asPreferences = input => {
        const settings = current();
        return isRecord(input) && Object.keys(input).some(key => Object.hasOwn(settings, key));
      };

      async function save(next) {
        if (!(await update(next))?.ok) throw new Error('config_write_failed');
      }

      async function handle(control, run, failure) {
        if (control.disabled) return;
        control.disabled = true;
        try {
          await run();
        } catch (error) {
          onError(failure, error);
        } finally {
          control.disabled = false;
        }
      }

      function preview(settings, title, description, confirmText, beforeSave, danger = false) {
        const next = clean(settings);
        let before = current();
        const diff = div('dock-diff-box prism-system-diff');
        const error = mk('p', { class: 'dock-muted prism-system-error', role: 'alert', hidden: true });
        function showDiff() {
          const changes = Object.keys(next).filter(key => JSON.stringify(before[key]) !== JSON.stringify(next[key]));
          diff.replaceChildren(...(changes.length ? changes.map(key => div('dock-diff-line', [
            text('strong', '', key),
            text('span', 'prism-system-diff-old', '− ' + JSON.stringify(before[key])),
            text('span', 'prism-system-diff-new', '+ ' + JSON.stringify(next[key])),
          ])) : [muted(l('当前设置与备份一致。', 'These preferences already match the backup.'))]));
        }
        showDiff();
        return modal({ title, confirmText, danger,
          content: div('dock-modal-stack', [muted(description), diff, error]),
          onConfirm: async () => {
            error.hidden = true;
            const latest = current();
            if (JSON.stringify(latest) !== JSON.stringify(before)) {
              before = latest;
              showDiff();
              error.textContent = l('当前设置已更改，请重新核对差异。', 'Settings changed. Review the updated comparison.');
              error.hidden = false;
              return false;
            }
            try {
              await beforeSave?.(before);
              await save(next);
            } catch {
              error.textContent = l('操作失败。请检查保存状态后重试。', 'Action failed. Check the save status and try again.');
              error.hidden = false;
              return false;
            }
            saved();
            return true;
          },
        });
      }

      function exportBackup() {
        const body = JSON.stringify({ format, version: 1, preferences: current() }, null, 2);
        const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
        const link = mk('a', { href: url, download: 'obsidian-prism-settings.json' });
        doc.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      function importBackup() {
        const input = mk('input', { type: 'file', accept: '.json,application/json' });
        input.addEventListener('change', () => {
          const file = input.files?.[0];
          if (!file) return;
          void (async () => {
            try {
              if (file.size > maxBackupBytes) throw new Error();
              const data = JSON.parse(await file.text());
              if (data?.format !== format || data.version !== 1 || !asPreferences(data.preferences)) throw new Error();
              if (alive()) void preview(
                data.preferences, l('核对要导入的设置', 'Review imported settings'), file.name, l('应用设置', 'Apply settings'),
              );
            } catch {
              onError(l('无法读取该 Prism 备份。', 'Could not read this Prism backup.'));
            }
          })();
        }, { once: true });
        input.click();
      }

      const metrics = mk('span', { class: 'dock-badge', role: 'status' });
      const snapshotList = div('dock-snapshot-list');
      let loadSequence = 0;
      async function refresh() {
        const seq = ++loadSequence;
        const results = await Promise.allSettled([request(doc), request(doc, { action: 'list' })]);
        if (seq !== loadSequence || !alive()) return;
        const [receipt, entries] = results;
        if (receipt.status === 'fulfilled') {
          const { settingsBytes, hostRss } = receipt.value;
          const bytes = size => size ? bridges.formatBytes(size) : '0 B';
          metrics.textContent = l('配置文件 ', 'Config file ') + bytes(settingsBytes) +
            ' · ' + l('服务内存 ', 'Service memory ') + bytes(hostRss);
        } else {
          metrics.textContent = l('暂时无法读取。', 'Temporarily unavailable.');
        }
        if (entries.status !== 'fulfilled') {
          snapshotList.replaceChildren(muted(l('无法读取快照。', 'Could not load snapshots.')));
          return;
        }
        const list = entries.value.snapshots;
        if (!list?.length) {
          snapshotList.replaceChildren(muted(l('暂无设置快照。', 'No settings snapshots yet.')));
          return;
        }
        const date = new Intl.DateTimeFormat(ctx.lang === 'auto' ? undefined : ctx.lang, {
          dateStyle: 'medium', timeStyle: 'short',
        });
        snapshotList.replaceChildren(...list.map(snapshot => {
          const name = snapshot.reason === 'before-reset' ? l('重置前', 'Before reset') : l('手动快照', 'Manual snapshot');
          const stamp = Date.parse(snapshot.createdAt);
          const time = Number.isFinite(stamp) ? date.format(stamp) : '';
          const view = button(l('预览恢复', 'Preview restore'), 'snapshot-diff', () => void handle(view, async () => {
            const { snapshot: stored } = await request(doc, { action: 'read', id: snapshot.id });
            if (!isRecord(stored?.settings)) throw new Error('snapshot_missing');
            if (alive()) void preview(stored.settings, l('核对要恢复的设置', 'Review settings to restore'),
              [name, time].filter(Boolean).join(' · '), l('恢复设置', 'Restore settings'));
          }, l('无法读取该快照。', 'Could not read this snapshot.')), '', { 'data-snapshot-id': snapshot.id });
          return div('dock-row dock-snapshot-row', [info(name, time), view]);
        }));
      }

      const reload = button(l('刷新', 'Refresh'), 'storage-health-refresh', () => void handle(reload, refresh,
        l('无法刷新存储信息。', 'Could not refresh storage information.')));
      const snap = button(l('创建快照', 'Create snapshot'), 'snapshot-create', () => void handle(snap, async () => {
        await request(doc, { action: 'create', reason: 'manual', settings: current() });
        report(l('设置快照已创建。', 'Settings snapshot created.'));
        await refresh();
      }, l('无法创建快照。', 'Could not create a snapshot.')), 'dock-btn-primary');
      const locale = kit.selectRow(vm, {
        key: 'language', fieldId: 'language', rowClass: 'dock-row', labelWrapClass: 'dock-row-info',
        labelClass: 'dock-row-label', title: l('Prism 语言', 'Prism language'),
        options: [[languages[0][0], l('跟随系统', 'Automatic')], ...languages.slice(1)],
        value: current().language, reset: false,
        onChange: async value => {
          try { await save({ language: value }); saved(); } catch { saveError(); }
        },
      });
      const hostButtons = [
        button(l('外观设置', 'Appearance settings'), 'host-bridge-open-appearance', () => void openHostSettings('appearance')),
        button(l('插件管理', 'Plugin manager'), 'host-bridge-open-settings', () => void openHostSettings('plugins')),
      ];
      const advancedContent = [
        card('network-proxy', l('网络代理', 'Network proxy'), [
          muted(l('网络连接由 Harness 和应用所在系统管理。', 'Harness and the operating system manage network connections.')),
        ]),
        card('host-integration', l('宿主专用选项', 'Host-specific controls'), [
          muted(l(
            '界面本地化补丁、会话归档、存储守卫、语言服务器内存上限和引擎轮询适用于 Antigravity。Harness 版由宿主管理这些能力。',
            'Host localization patches, session archiving, storage guard, language server memory limits and engine polling are Antigravity controls. Harness manages its own runtime.',
          )),
        ]),
      ];
      const updateStatus = mk('p', { class: 'dock-muted', role: 'status', text: l('点击「检查更新」获取最新版本', 'Click Check for updates to look for newer releases') });
      const checkBtn = button(l('检查更新', 'Check for updates'), 'check-update', () => void runCheckUpdate());
      const applyBtn = button(l('立即更新', 'Update now'), 'apply-update', () => void runApplyUpdate(), 'dock-btn-primary', { disabled: true });
      applyBtn.disabled = true;

      async function runCheckUpdate(silent = false) {
        if (checkBtn.disabled) return;
        checkBtn.disabled = true;
        if (!silent) updateStatus.textContent = l('正在检查更新…', 'Checking for updates…');
        try {
          const res = await request(doc, { action: 'checkUpdate', channel: current().updateChannel });
          if (!alive()) return;
          if (res.hasUpdate) {
            applyBtn.disabled = false;
            applyBtn.removeAttribute?.('disabled');
            updateStatus.textContent = l(`发现新版本 v${res.latestVersion}`, `Update available: v${res.latestVersion}`);
          } else {
            applyBtn.disabled = true;
            applyBtn.setAttribute?.('disabled', '');
            updateStatus.textContent = l(`已是最新版本 (v${res.currentVersion || version})`, `Up to date (v${res.currentVersion || version})`);
          }
        } catch (error) {
          if (!alive()) return;
          if (!silent) {
            updateStatus.textContent = l('检查更新失败，请检查网络连接。', 'Update check failed. Check your network connection.');
            onError(l('无法检查更新。', 'Could not check for updates.'), error);
          }
        } finally {
          if (alive()) checkBtn.disabled = false;
        }
      }

      async function runApplyUpdate() {
        if (applyBtn.disabled) return;
        applyBtn.disabled = true;
        checkBtn.disabled = true;
        updateStatus.textContent = l('正在下载并更新插件，请稍候…', 'Downloading and installing update…');
        try { window.sessionStorage?.setItem(UPDATING_FROM_KEY, String(version || '')); } catch {}
        try {
          const res = await request(doc, { action: 'applyUpdate', channel: current().updateChannel });
          if (!alive()) return;
          try { window.sessionStorage?.removeItem(UPDATING_FROM_KEY); } catch {}
          if (res.alreadyUpToDate) {
            updateStatus.textContent = l(`已是最新版本 (v${res.currentVersion || version})`, `Up to date (v${res.currentVersion || version})`);
            report(l('当前已是最新版本。', 'Already up to date.'));
          } else if (res.restartRequired === false) {
            updateStatus.textContent = l(`已更新至 v${res.updatedTo} 并立即生效`, `Updated to v${res.updatedTo} and applied`);
            report(l(`插件已更新至 v${res.updatedTo}。`, `Plugin updated to v${res.updatedTo}.`));
          } else {
            updateStatus.textContent = l(`已更新至 v${res.updatedTo}，重启客户端后生效`, `Updated to v${res.updatedTo}. Restart to apply.`);
            report(l(`已更新至 v${res.updatedTo}，重启 DeepSeek Harness 后生效。`, `Updated to v${res.updatedTo}. Restart DeepSeek Harness to apply.`));
          }
        } catch (error) {
          if (!alive()) return;
          try { window.sessionStorage?.removeItem(UPDATING_FROM_KEY); } catch {}
          applyBtn.disabled = false;
          applyBtn.removeAttribute?.('disabled');
          updateStatus.textContent = l('更新失败，请稍后重试。', 'Update failed. Please try again later.');
          onError(l('插件更新失败。', 'Could not update the plugin.'), error);
        } finally {
          if (alive()) checkBtn.disabled = false;
        }
      }

      const autoUpdateRow = kit.toggleRow(vm, {
        key: 'autoCheckUpdates', fieldId: 'autoCheckUpdates', rowClass: 'dock-row', labelWrapClass: 'dock-row-info',
        labelClass: 'dock-row-label', title: l('启动时自动检查更新并弹窗提示', 'Auto-check and notify on updates'),
        desc: l('发现新版时在右下角轻提示，可直接一键更新。', 'Shows a non-intrusive notice when a newer release is available.'),
        checked: current().autoCheckUpdates !== false, reset: false,
        onChange: async checked => {
          try { await save({ autoCheckUpdates: checked }); saved(); } catch { saveError(); }
        },
      });
      const about = card('about-version', l('版本与更新', 'Version & updates'), [
        statusRow(l('当前版本', 'Current version'), text('span', 'dock-badge', 'v' + String(version).replace(/^v/i, ''))),
        autoUpdateRow,
        div('dock-row', [info(l('手动更新', 'Manual update')), div('dock-btn-row', [checkBtn, applyBtn])]),
        updateStatus,
        muted(l('Obsidian Prism 适配版 · GPL-3.0-only（基于 RMvdesi/obsidian-prism）', 'Obsidian Prism Port · GPL-3.0-only (based on RMvdesi/obsidian-prism)')),
      ]);
      const form = div('prism-system-general', [
        card('host-appearance-shortcut', l('宿主设置', 'Harness settings'), [
          openHostSettings ? div('dock-btn-row', hostButtons) :
            muted(l('在 Harness 主界面打开「设置」以调整应用和外观。', 'Open Settings in the main Harness window to change application and appearance preferences.')),
        ]),
        card('language', l('语言', 'Language'), [locale]),
        card('storage-snapshots', l('存储与快照', 'Storage and snapshots'), [
          div('dock-row', [info(l('本地存储与内存', 'Local storage and memory')), reload],
            { 'data-field-id': 'storage-health' }),
          metrics,
          div('dock-row dock-snap-head', [info(l('设置快照', 'Settings snapshots')), snap]),
          snapshotList,
          rowAction('config-export', l('导出设置', 'Export settings'), null, l('导出 JSON', 'Export JSON'), exportBackup),
          rowAction('config-import', l('导入设置', 'Import settings'), null, l('选择 JSON', 'Choose JSON'), importBackup),
          rowAction('config-reset', l('恢复默认', 'Restore defaults'),
            l('重置之前会保留一份快照。', 'A snapshot is saved before resetting.'), l('重置', 'Reset'),
            () => void preview({}, l('恢复 Prism 默认设置', 'Restore Prism defaults'),
              l('会话、模型、凭据和上传的媒体会保留。', 'Sessions, models, credentials and uploaded media are kept.'),
              l('重置设置', 'Reset settings'),
              before => request(doc, { action: 'create', reason: 'before-reset', settings: before }), true), 'dock-btn-danger'),
        ]),
        card('engine-advanced', '', [
          mk('details', { class: 'dock-fold', open: field === 'network-proxy' }, [
            text('summary', 'dock-fold-summary', l('高级设置', 'Advanced settings')),
            div('dock-fold-body', advancedContent),
          ]),
        ]),
        about,
      ]);
      body.replaceChildren(form);
      metrics.textContent = l('正在读取…', 'Reading…');
      snapshotList.append(muted(l('正在读取快照…', 'Loading snapshots…')));
      void refresh();
    }

    const options = [
      { id: 'modules', label: translate(ctx, 'sysSubModules', l('模块', 'Modules')) },
      { id: 'general', label: translate(ctx, 'sysSubGeneral', l('通用', 'General')) },
    ];
    const draw = () => state.activeSubtab === 'general' ? renderGeneral() : renderModules();
    const tabs = kit.createSubTabs(vm, options, state.activeSubtab, id => {
      state.activeSubtab = id;
      state.highlightSection = '';
      state._pendingFocus = '';
      if (internal) settingsSubtab = id;
      ctx.onSubtabChange?.(id);
      draw();
    });
    host.replaceChildren(div('dock-tab-panel dock-tab-system prism-system-panel', [
      tabs, body, localFeedback, localModal,
    ], { 'data-dock-tab': 'system' }));
    draw();
  }

  const AUTO_CHECK_KEY = 'dsh-prism:last-update-check-at';
  const UPDATING_FROM_KEY = 'dsh-prism:updating-from';
  const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

  function showUpdatedNotice({ fromVersion, currentVersion, signal }) {
    if (signal?.aborted || document.getElementById('dsh-prism-update-banner')) return;
    const isZh = String(document.documentElement.dataset.agCsLanguage || document.documentElement.lang || navigator.language).startsWith('zh');
    const L = (zh, en) => isZh ? zh : en;
    const banner = document.createElement('aside');
    banner.id = 'dsh-prism-update-banner';
    banner.className = 'dsh-prism-update-banner';
    banner.setAttribute('role', 'status');
    const title = document.createElement('div');
    title.className = 'dsh-prism-update-title';
    title.textContent = L(`Prism 已更新至 v${currentVersion}`, `Prism updated to v${currentVersion}`);
    const desc = document.createElement('div');
    desc.className = 'dsh-prism-update-desc';
    desc.textContent = fromVersion
      ? L(`已从 v${fromVersion} 热更新完成并生效`, `Hot-updated from v${fromVersion} and active`)
      : L('新版本已加载并生效', 'The new version is now active');
    banner.append(title, desc);
    document.body.append(banner);
    const close = () => banner.remove();
    const timer = setTimeout(close, 5000);
    signal?.addEventListener('abort', () => { clearTimeout(timer); close(); }, { once: true });
  }

  function showUpdateBanner({ latestVersion, currentVersion, channel, save, signal }) {
    if (signal?.aborted || document.getElementById('dsh-prism-update-banner')) return;
    const isZh = String(document.documentElement.dataset.agCsLanguage || document.documentElement.lang || navigator.language).startsWith('zh');
    const L = (zh, en) => isZh ? zh : en;
    const banner = document.createElement('aside');
    banner.id = 'dsh-prism-update-banner';
    banner.className = 'dsh-prism-update-banner';
    banner.setAttribute('role', 'status');
    const title = document.createElement('div');
    title.className = 'dsh-prism-update-title';
    title.textContent = L(`发现 Prism 新版本 v${latestVersion}`, `Prism update available: v${latestVersion}`);
    const desc = document.createElement('div');
    desc.className = 'dsh-prism-update-desc';
    desc.textContent = L(`当前 v${currentVersion} · 点击即可自动更新`, `Current v${currentVersion} · Click to update in place`);
    const actions = document.createElement('div');
    actions.className = 'dsh-prism-update-actions';
    const mkBtn = (label, cls, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dsh-prism-update-btn' + (cls ? ' ' + cls : '');
      b.textContent = label;
      b.addEventListener('click', onClick);
      return b;
    };
    const close = () => banner.remove();
    const updateBtn = mkBtn(L('立即更新', 'Update now'), 'is-primary', async () => {
      updateBtn.disabled = true;
      laterBtn.disabled = true;
      ignoreBtn.disabled = true;
      desc.textContent = L('正在下载并更新插件，请稍候…', 'Downloading and installing update…');
      try { window.sessionStorage?.setItem(UPDATING_FROM_KEY, String(currentVersion || '')); } catch {}
      try {
        const res = await request(document, { action: 'applyUpdate', channel });
        if (signal?.aborted || !banner.isConnected) return;
        try { window.sessionStorage?.removeItem(UPDATING_FROM_KEY); } catch {}
        if (res.alreadyUpToDate) {
          desc.textContent = L('当前已是最新版本。', 'Already up to date.');
          laterBtn.textContent = L('关闭', 'Close');
          laterBtn.disabled = false;
        } else if (res.restartRequired === false) {
          desc.textContent = L(`已更新至 v${res.updatedTo} 并生效。`, `Updated to v${res.updatedTo} and applied.`);
          laterBtn.textContent = L('知道了', 'Done');
          laterBtn.disabled = false;
        } else {
          desc.textContent = L(`已更新至 v${res.updatedTo}，重启客户端后生效。`, `Updated to v${res.updatedTo}. Restart client to apply.`);
          laterBtn.textContent = L('知道了', 'Got it');
          laterBtn.disabled = false;
        }
      } catch {
        if (signal?.aborted || !banner.isConnected) return;
        try { window.sessionStorage?.removeItem(UPDATING_FROM_KEY); } catch {}
        desc.textContent = L('更新失败，可在「系统 → 通用 → 版本与更新」重试。', 'Update failed. Retry in System → General → Version & updates.');
        updateBtn.disabled = false;
        laterBtn.disabled = false;
        ignoreBtn.disabled = false;
      }
    });
    const laterBtn = mkBtn(L('稍后', 'Later'), '', close);
    const ignoreBtn = mkBtn(L('忽略此版本', 'Skip version'), 'is-quiet', () => {
      close();
      void save({ dismissedUpdateVersion: latestVersion }, { rerender: false, presentation: false });
    });
    actions.append(updateBtn, laterBtn, ignoreBtn);
    banner.append(title, desc, actions);
    document.body.append(banner);
    signal?.addEventListener('abort', close, { once: true });
  }

  function startAutoUpdateCheck({ getConfig, save, version, signal }) {
    if (signal?.aborted) return;
    try {
      const fromVersion = window.sessionStorage?.getItem(UPDATING_FROM_KEY);
      if (fromVersion && fromVersion !== String(version || '')) {
        window.sessionStorage.removeItem(UPDATING_FROM_KEY);
        showUpdatedNotice({ fromVersion, currentVersion: version, signal });
      }
    } catch {}
    const timer = setTimeout(() => {
      if (signal?.aborted) return;
      const cfg = getConfig?.() || {};
      if (cfg.autoCheckUpdates === false) return;
      try {
        const last = Number(window.localStorage?.getItem(AUTO_CHECK_KEY) || 0);
        if (Number.isFinite(last) && Date.now() - last < AUTO_CHECK_INTERVAL_MS) return;
        window.localStorage?.setItem(AUTO_CHECK_KEY, String(Date.now()));
      } catch {}
      const channel = cfg.updateChannel === 'beta' ? 'beta' : 'stable';
      void request(document, { action: 'checkUpdate', channel }).then(res => {
        if (signal?.aborted || !res?.hasUpdate || !res.latestVersion) return;
        const latestCfg = getConfig?.() || {};
        if (latestCfg.autoCheckUpdates === false) return;
        if (latestCfg.dismissedUpdateVersion === res.latestVersion) return;
        showUpdateBanner({
          latestVersion: res.latestVersion,
          currentVersion: res.currentVersion || version,
          channel,
          save,
          signal,
        });
      }).catch(() => {});
    }, 8000);
    signal?.addEventListener('abort', () => clearTimeout(timer), { once: true });
  }

  window.PrismDshSystem = Object.freeze({ render, getSearchItems, startAutoUpdateCheck });
})();
