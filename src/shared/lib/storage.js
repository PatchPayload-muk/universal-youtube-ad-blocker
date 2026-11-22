/**
 * Persistent state: settings, filter-list metadata, downloaded list data and
 * usage statistics. All values live in storage.local.
 */
import { api } from './api.js';
import { BUILTIN_LISTS, DEFAULT_SETTINGS, STATIC_RULESETS, THEMES } from './defaults.js';

const BOOLEAN_SETTINGS = ['enabled', 'network', 'cosmetic', 'responsePruning'];
const MAX_DISABLED_SELECTORS = 500;
const MAX_DISABLED_RULES = 500;

let queue = Promise.resolve();

/**
 * Runs tasks that mutate shared state one after another.
 * @template T
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
export function serialize(task) {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

const clampStrings = (value, max) =>
  Array.isArray(value)
    ? [...new Set(value.filter((v) => typeof v === 'string' && v.length > 0 && v.length <= 500))].slice(0, max)
    : [];

/**
 * Produces a complete, type-checked settings object.
 * @param {unknown} raw
 */
export function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const settings = {
    theme: THEMES.includes(source.theme) ? source.theme : DEFAULT_SETTINGS.theme,
    rulesets: {},
    disabledSelectors: clampStrings(source.disabledSelectors, MAX_DISABLED_SELECTORS),
    disabledRules: {},
  };

  for (const key of BOOLEAN_SETTINGS) {
    settings[key] = typeof source[key] === 'boolean' ? source[key] : DEFAULT_SETTINGS[key];
  }
  for (const { id } of STATIC_RULESETS) {
    const stored = source.rulesets?.[id];
    settings.rulesets[id] = typeof stored === 'boolean' ? stored : DEFAULT_SETTINGS.rulesets[id];
    const ids = source.disabledRules?.[id];
    settings.disabledRules[id] = Array.isArray(ids)
      ? [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX_DISABLED_RULES)
      : [];
  }
  return settings;
}

export async function getSettings() {
  const { settings } = await api.storage.local.get('settings');
  return normalizeSettings(settings);
}

/** @param {object} patch */
export async function saveSettings(patch) {
  const next = normalizeSettings({ ...(await getSettings()), ...patch });
  await api.storage.local.set({ settings: next });
  return next;
}

const emptyMeta = () => ({ enabled: false, lastUpdated: null, error: null, network: 0, cosmetic: 0, skipped: 0 });

/** Returns metadata for every built-in list, keyed by list identifier. */
export async function getListMeta() {
  const { lists } = await api.storage.local.get('lists');
  const result = {};
  for (const { id } of BUILTIN_LISTS) {
    const stored = lists?.[id] ?? {};
    result[id] = {
      ...emptyMeta(),
      enabled: stored.enabled === true,
      lastUpdated: Number.isFinite(stored.lastUpdated) ? stored.lastUpdated : null,
      error: typeof stored.error === 'string' ? stored.error.slice(0, 200) : null,
      network: Number.isInteger(stored.network) ? stored.network : 0,
      cosmetic: Number.isInteger(stored.cosmetic) ? stored.cosmetic : 0,
      skipped: Number.isInteger(stored.skipped) ? stored.skipped : 0,
    };
  }
  return result;
}

export const saveListMeta = (lists) => api.storage.local.set({ lists });

export async function getListData() {
  const { listData } = await api.storage.local.get('listData');
  return listData && typeof listData === 'object' ? listData : {};
}

export const saveListData = (listData) => api.storage.local.set({ listData });

const emptyStats = () => ({ blocked: 0, hidden: 0, cleaned: 0, since: Date.now() });

export async function getStats() {
  const { stats } = await api.storage.local.get('stats');
  const base = emptyStats();
  if (!stats || typeof stats !== 'object') return base;
  for (const key of ['blocked', 'hidden', 'cleaned']) {
    if (Number.isFinite(stats[key]) && stats[key] >= 0) base[key] = Math.floor(stats[key]);
  }
  if (Number.isFinite(stats.since)) base.since = stats.since;
  return base;
}

export const saveStats = (stats) => api.storage.local.set({ stats });
export const resetStats = () => saveStats(emptyStats());
