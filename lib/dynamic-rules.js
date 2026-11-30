/**
 * Conversion of stored filter-list rules into declarativeNetRequest rules.
 * This module has no browser dependencies.
 */
import { DYNAMIC_RULE_ID_BASE, LIMITS } from './defaults.js';
import { isSafeNetworkPattern } from './filter-parser.js';

/**
 * Converts stored list rules into dynamic rules, re-validating each entry.
 * @param {object} listData
 * @param {Record<string, {enabled: boolean}>} meta
 */
export function buildDynamicRules(listData, meta) {
  const seen = new Set();
  const rules = [];

  for (const [id, state] of Object.entries(meta)) {
    if (!state.enabled || !Array.isArray(listData[id]?.network)) continue;
    for (const entry of listData[id].network) {
      const condition = entry?.condition;
      if (!condition || !isSafeNetworkPattern(condition.urlFilter)) continue;
      if (!Array.isArray(condition.initiatorDomains) || condition.initiatorDomains.length === 0) continue;

      const key = JSON.stringify(condition);
      if (seen.has(key)) continue;
      seen.add(key);

      rules.push({
        id: DYNAMIC_RULE_ID_BASE + rules.length,
        priority: 1,
        action: { type: 'block' },
        condition,
      });
      if (rules.length >= LIMITS.maxDynamicRules) return rules;
    }
  }
  return rules;
}
