/* Obsidian Prism, Copyright (C) 2026 RMvdesi. SPDX-License-Identifier: GPL-3.0-only */
(() => {
  'use strict';

  const providers = new Set(['our-free-model', 'our-free-model-region']);
  const subscriptionRoute = /^subscription:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([a-zA-Z0-9][a-zA-Z0-9._:/-]*)$/;
  const isPercent = value => Number.isFinite(value) && value >= 0 && value <= 100;

  function instant(value) {
    const time = typeof value === 'string' ? Date.parse(value) : NaN;
    return Number.isFinite(time) && new Date(time).toISOString() === value ? time : NaN;
  }

  function windowValue(value, spec, checked, now) {
    if (value?.id !== spec.id || value.kind !== spec.kind || value.windowSeconds !== spec.seconds) return null;
    const { usedPercent, remainingPercent, resetsAt } = value;
    if (!isPercent(usedPercent) || !isPercent(remainingPercent) ||
      Math.abs(usedPercent + remainingPercent - 100) > 0.001) return null;
    const reset = instant(resetsAt);
    if (!Number.isFinite(reset) || reset <= checked || reset <= now) return null;
    return { usedPercent, remainingPercent, resetsAt };
  }

  async function read(target) {
    if (!providers.has(target?.provider) || typeof target.model !== 'string') return null;
    const route = subscriptionRoute.exec(target.model);
    if (!route) return null;

    try {
      const url = new URL('api/our-free-model/subscriptions', document.baseURI);
      if (url.origin !== location.origin) return null;
      const response = await fetch(url, {
        method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) return null;
      const { accounts } = await response.json();
      if (!Array.isArray(accounts)) return null;
      const accountsForRoute = accounts.filter(row => row?.id === route[1]);
      const account = accountsForRoute[0];
      if (accountsForRoute.length !== 1 || account.enabled !== true ||
        !['codex', 'claude'].includes(account.provider) ||
        !Array.isArray(account.models) || !account.models.includes(route[2])) return null;

      const quota = account.quota;
      if (quota?.status !== 'ok') return null;
      const now = Date.now();
      const checkedAt = quota.checkedAt;
      const checked = instant(checkedAt);
      if (!Number.isFinite(checked) || checked > now) return null;

      const fiveHour = windowValue(quota.fiveHour, { id: 'five_hour', kind: 'five_hour', seconds: 18000 }, checked, now);
      const weekly = windowValue(quota.weekly, {
        id: account.provider === 'claude' ? 'seven_day' : 'weekly', kind: 'weekly', seconds: 604800,
      }, checked, now);
      return fiveHour || weekly ? { fiveHour, weekly, checkedAt } : null;
    } catch {
      return null;
    }
  }

  window.PrismDshVialQuotas = Object.freeze({ read });
})();
