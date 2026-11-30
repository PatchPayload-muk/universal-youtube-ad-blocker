/**
 * Background entry point. Owns persistent state, network rules, filter-list
 * updates and usage statistics, and answers messages from the extension pages
 * and the YouTube content script.
 */
import { api } from '../lib/api.js';
import {
  BUILTIN_LISTS,
  COSMETIC_SELECTORS,
  LIMITS,
  REFRESH_ALARM,
  STATIC_RULESETS,
} from '../lib/defaults.js';
import { downloadList, isSuspiciousShrink } from '../lib/lists.js';
import { applyState, supportsPerRuleControl } from '../lib/rules.js';
import {
  getListData,
  getListMeta,
  getSettings,
  getStats,
  resetStats,
  saveListData,
  saveListMeta,
  saveSettings,
  saveStats,
  serialize,
} from '../lib/storage.js';

const EXTENSION_ORIGIN = api.runtime.getURL('');
const YOUTUBE_ORIGIN = /^https:\/\/(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com)\//;
const BLOCK_ERRORS = new Set(['net::ERR_BLOCKED_BY_CLIENT', 'NS_ERROR_ABORT']);
const AD_REQUEST_PATH = /\/pagead\/|\/api\/stats\/ads|\/ptracking/;
const SETTING_KEYS = ['enabled', 'network', 'cosmetic', 'responsePruning', 'theme'];

/* ------------------------------------------------------------------ */
/* Usage statistics                                                    */
/* ------------------------------------------------------------------ */

const pending = { blocked: 0, hidden: 0, cleaned: 0 };
let flushTimer = null;

function recordStat(kind, amount = 1) {
  pending[kind] += amount;
  if (flushTimer !== null) return;
  flushTimer = setTimeout(flushStats, LIMITS.statsFlushDelayMs);
}

async function flushStats() {
  flushTimer = null;
  const delta = { ...pending };
  pending.blocked = pending.hidden = pending.cleaned = 0;
  if (delta.blocked + delta.hidden + delta.cleaned === 0) return;

  await serialize(async () => {
    const stats = await getStats();
    stats.blocked += delta.blocked;
    stats.hidden += delta.hidden;
    stats.cleaned += delta.cleaned;
    await saveStats(stats);
  });
}

/**
 * Counts requests terminated by an extension. Requests to YouTube origins are
 * only counted when they match a known advertising path.
 */
function observeBlockedRequests() {
  if (!api.webRequest?.onErrorOccurred) return;
  const filter = {
    urls: [
      '*://*.youtube.com/*',
      '*://googleads.g.doubleclick.net/*',
      '*://pagead2.googlesyndication.com/*',
    ],
  };
  api.webRequest.onErrorOccurred.addListener((details) => {
    if (!BLOCK_ERRORS.has(details.error)) return;
    const { hostname, pathname } = new URL(details.url);
    if (hostname.endsWith('youtube.com') && !AD_REQUEST_PATH.test(pathname)) return;
    recordStat('blocked');
  }, filter);
}

/* ------------------------------------------------------------------ */
/* Filter lists                                                        */
/* ------------------------------------------------------------------ */

async function refreshList(id) {
  let result = null;
  let failure = null;
  try {
    result = await downloadList(id);
  } catch (error) {
    failure = error instanceof Error ? error.message : 'The update failed';
  }

  await serialize(async () => {
    const [meta, data] = await Promise.all([getListMeta(), getListData()]);
    const entry = meta[id];

    if (result) {
      const previous = entry.network + entry.cosmetic;
      const next = result.network.length + result.cosmetic.length;
      if (isSuspiciousShrink(previous, next)) {
        failure = 'The update was rejected because it removed most existing rules';
      } else {
        data[id] = { network: result.network, cosmetic: result.cosmetic };
        entry.network = result.network.length;
        entry.cosmetic = result.cosmetic.length;
        entry.skipped = result.skipped;
        entry.lastUpdated = Date.now();
      }
    }
    entry.error = failure;

    await saveListData(data);
    await saveListMeta(meta);
    await applyState();
  });
}

async function refreshDueLists() {
  const meta = await getListMeta();
  const threshold = Date.now() - (LIMITS.refreshPeriodMinutes - 60) * 60 * 1000;
  for (const { id } of BUILTIN_LISTS) {
    const entry = meta[id];
    if (entry.enabled && (entry.lastUpdated === null || entry.lastUpdated < threshold)) {
      await refreshList(id);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Initialisation                                                      */
/* ------------------------------------------------------------------ */

async function ensureAlarm() {
  const existing = await api.alarms.get(REFRESH_ALARM);
  if (!existing) {
    api.alarms.create(REFRESH_ALARM, {
      delayInMinutes: 30,
      periodInMinutes: LIMITS.refreshPeriodMinutes,
    });
  }
}

async function initialize() {
  await serialize(async () => {
    await saveSettings({});
    await saveListMeta(await getListMeta());
    await saveStats(await getStats());
    await applyState();
  });
  await ensureAlarm();
}

/* ------------------------------------------------------------------ */
/* Messaging                                                           */
/* ------------------------------------------------------------------ */

const fromExtensionPage = (sender) =>
  sender.id === api.runtime.id && typeof sender.url === 'string' && sender.url.startsWith(EXTENSION_ORIGIN);

const fromYouTubeFrame = (sender) =>
  sender.id === api.runtime.id &&
  Boolean(sender.tab) &&
  typeof sender.url === 'string' &&
  YOUTUBE_ORIGIN.test(sender.url);

const clampCount = (value) => (Number.isInteger(value) ? Math.min(Math.max(value, 0), 1000) : 0);

async function buildState() {
  const [settings, lists, stats, { status }] = await Promise.all([
    getSettings(),
    getListMeta(),
    getStats(),
    api.storage.local.get('status'),
  ]);
  const disabledSelectors = new Set(settings.disabledSelectors);
  return {
    version: api.runtime.getManifest().version,
    settings,
    stats,
    status: status ?? { rulesets: [], dynamicRules: 0, rejectedRules: 0, perRuleControl: supportsPerRuleControl() },
    rulesets: STATIC_RULESETS.map(({ id, label, description, path }) => ({
      id,
      label,
      description,
      path,
      enabled: settings.rulesets[id],
    })),
    selectors: COSMETIC_SELECTORS.map(({ id, label, selector }) => ({
      id,
      label,
      selector,
      disabled: disabledSelectors.has(selector),
    })),
    lists: BUILTIN_LISTS.map(({ id, name, url }) => ({ id, name, url, ...lists[id] })),
  };
}

const mutate = (change) =>
  serialize(async () => {
    await change();
    await applyState();
  });

const pageHandlers = {
  getState: () => buildState(),

  setSettings: async ({ patch }) => {
    const safe = {};
    for (const key of SETTING_KEYS) {
      if (patch && Object.hasOwn(patch, key)) safe[key] = patch[key];
    }
    await mutate(() => saveSettings(safe));
  },

  setRuleset: async ({ id, enabled }) => {
    if (!STATIC_RULESETS.some((ruleset) => ruleset.id === id) || typeof enabled !== 'boolean') {
      throw new Error('Invalid ruleset');
    }
    await mutate(async () => {
      const settings = await getSettings();
      await saveSettings({ rulesets: { ...settings.rulesets, [id]: enabled } });
    });
  },

  setRuleDisabled: async ({ rulesetId, ruleId, disabled }) => {
    if (!STATIC_RULESETS.some((ruleset) => ruleset.id === rulesetId)) throw new Error('Invalid ruleset');
    if (!Number.isInteger(ruleId) || ruleId <= 0 || typeof disabled !== 'boolean') throw new Error('Invalid rule');
    await mutate(async () => {
      const settings = await getSettings();
      const current = new Set(settings.disabledRules[rulesetId]);
      if (disabled) current.add(ruleId);
      else current.delete(ruleId);
      await saveSettings({ disabledRules: { ...settings.disabledRules, [rulesetId]: [...current] } });
    });
  },

  setSelectorDisabled: async ({ selector, disabled }) => {
    if (typeof selector !== 'string' || selector.length === 0 || selector.length > 500) throw new Error('Invalid selector');
    if (typeof disabled !== 'boolean') throw new Error('Invalid value');
    await mutate(async () => {
      const settings = await getSettings();
      const current = new Set(settings.disabledSelectors);
      if (disabled) current.add(selector);
      else current.delete(selector);
      await saveSettings({ disabledSelectors: [...current] });
    });
  },

  setListEnabled: async ({ id, enabled }) => {
    if (!BUILTIN_LISTS.some((list) => list.id === id) || typeof enabled !== 'boolean') throw new Error('Invalid list');
    let needsDownload = false;
    await mutate(async () => {
      const meta = await getListMeta();
      meta[id].enabled = enabled;
      needsDownload = enabled && meta[id].lastUpdated === null;
      await saveListMeta(meta);
    });
    if (needsDownload) await refreshList(id);
  },

  updateLists: async ({ id }) => {
    if (id === undefined) {
      const meta = await getListMeta();
      for (const list of BUILTIN_LISTS) if (meta[list.id].enabled) await refreshList(list.id);
      return;
    }
    if (!BUILTIN_LISTS.some((list) => list.id === id)) throw new Error('Invalid list');
    await refreshList(id);
  },

  resetStats: () => serialize(() => resetStats()),

  resetSettings: () =>
    mutate(async () => {
      await api.storage.local.remove('settings');
      await saveSettings({});
    }),
};

const contentHandlers = {
  hidden: ({ count }) => recordStat('hidden', clampCount(count)),
  pruned: ({ count }) => recordStat('cleaned', clampCount(count)),
};

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  let handler = null;
  if (fromExtensionPage(sender) && Object.hasOwn(pageHandlers, message.type)) handler = pageHandlers[message.type];
  else if (fromYouTubeFrame(sender) && Object.hasOwn(contentHandlers, message.type)) handler = contentHandlers[message.type];
  if (!handler) return false;

  Promise.resolve()
    .then(() => handler(message))
    .then(
      (data) => sendResponse({ ok: true, data: data ?? null }),
      (error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Request failed' }),
    );
  return true;
});

/* ------------------------------------------------------------------ */
/* Event registration                                                  */
/* ------------------------------------------------------------------ */

api.runtime.onInstalled.addListener(() => {
  initialize().catch((error) => console.error('Initialisation failed:', error));
});

api.runtime.onStartup.addListener(() => {
  initialize().catch((error) => console.error('Start-up failed:', error));
});

api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REFRESH_ALARM) {
    refreshDueLists().catch((error) => console.error('Scheduled update failed:', error));
  }
});

observeBlockedRequests();
