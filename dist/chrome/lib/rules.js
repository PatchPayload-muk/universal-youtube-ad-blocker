/**
 * Synchronises declarativeNetRequest state and the compiled cosmetic
 * selector set with the stored settings and filter-list data.
 */
import { api } from './api.js';
import { buildDynamicRules } from './dynamic-rules.js';
import { COSMETIC_SELECTORS, STATIC_RULESETS } from './defaults.js';
import { getListData, getListMeta, getSettings } from './storage.js';

const dnr = api.declarativeNetRequest;
const MAX_REPAIR_CALLS = 200;

export const supportsPerRuleControl = () =>
  typeof dnr.updateStaticRules === 'function' && typeof dnr.getDisabledRuleIds === 'function';

/**
 * Adds rules in bulk and, when the browser rejects the batch, bisects the
 * batch so that one malformed rule cannot discard the others.
 */
async function addRules(rules, budget = { calls: 0 }) {
  if (rules.length === 0) return { added: 0, rejected: 0 };
  if (budget.calls >= MAX_REPAIR_CALLS) return { added: 0, rejected: rules.length };

  budget.calls += 1;
  try {
    await dnr.updateDynamicRules({ addRules: rules });
    return { added: rules.length, rejected: 0 };
  } catch {
    if (rules.length === 1) return { added: 0, rejected: 1 };
    const middle = rules.length >> 1;
    const first = await addRules(rules.slice(0, middle), budget);
    const second = await addRules(rules.slice(middle), budget);
    return { added: first.added + second.added, rejected: first.rejected + second.rejected };
  }
}

async function syncStaticRulesets(settings, active) {
  const desired = active
    ? STATIC_RULESETS.filter(({ id }) => settings.rulesets[id]).map(({ id }) => id)
    : [];
  const current = await dnr.getEnabledRulesets();
  const enableRulesetIds = desired.filter((id) => !current.includes(id));
  const disableRulesetIds = current.filter((id) => !desired.includes(id));
  if (enableRulesetIds.length > 0 || disableRulesetIds.length > 0) {
    await dnr.updateEnabledRulesets({ enableRulesetIds, disableRulesetIds });
  }

  if (!supportsPerRuleControl()) return desired;
  for (const rulesetId of desired) {
    const wanted = new Set(settings.disabledRules[rulesetId] ?? []);
    const present = new Set(await dnr.getDisabledRuleIds({ rulesetId }));
    const disableRuleIds = [...wanted].filter((id) => !present.has(id));
    const enableRuleIds = [...present].filter((id) => !wanted.has(id));
    if (disableRuleIds.length === 0 && enableRuleIds.length === 0) continue;
    try {
      await dnr.updateStaticRules({ rulesetId, disableRuleIds, enableRuleIds });
    } catch (error) {
      console.warn(`Unable to update static rules for ${rulesetId}:`, error);
    }
  }
  return desired;
}

/** Applies network blocking according to the current settings. */
export async function syncNetworkRules() {
  const [settings, meta, listData] = await Promise.all([getSettings(), getListMeta(), getListData()]);
  const active = settings.enabled && settings.network;

  const rulesets = await syncStaticRulesets(settings, active);

  const existing = await dnr.getDynamicRules();
  const removeRuleIds = existing.map((rule) => rule.id);
  const rules = active ? buildDynamicRules(listData, meta) : [];

  let outcome = { added: 0, rejected: 0 };
  try {
    await dnr.updateDynamicRules({ removeRuleIds, addRules: rules });
    outcome = { added: rules.length, rejected: 0 };
  } catch {
    if (removeRuleIds.length > 0) await dnr.updateDynamicRules({ removeRuleIds });
    outcome = await addRules(rules);
  }

  await api.storage.local.set({
    status: {
      rulesets,
      dynamicRules: outcome.added,
      rejectedRules: outcome.rejected,
      perRuleControl: supportsPerRuleControl(),
      appliedAt: Date.now(),
    },
  });

  await api.action.setBadgeText({ text: settings.enabled ? '' : 'OFF' });
  if (!settings.enabled) await api.action.setBadgeBackgroundColor({ color: '#5b6472' });
}

/** Publishes the selector set consumed by the content script. */
export async function compileCosmetic() {
  const [settings, meta, listData] = await Promise.all([getSettings(), getListMeta(), getListData()]);
  const disabled = new Set(settings.disabledSelectors);

  const selectors = COSMETIC_SELECTORS.map(({ selector }) => selector);
  for (const [id, state] of Object.entries(meta)) {
    if (state.enabled && Array.isArray(listData[id]?.cosmetic)) selectors.push(...listData[id].cosmetic);
  }

  const compiled = [...new Set(selectors)]
    .filter((selector) => typeof selector === 'string' && !disabled.has(selector))
    .slice(0, 1500);
  await api.storage.local.set({ compiled: { selectors: compiled, builtAt: Date.now() } });
}

export async function applyState() {
  await syncNetworkRules();
  await compileCosmetic();
}
