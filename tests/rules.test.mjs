import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DYNAMIC_RULE_ID_BASE } from '../src/shared/lib/defaults.js';
import { buildDynamicRules } from '../src/shared/lib/dynamic-rules.js';
import { isSafeNetworkPattern } from '../src/shared/lib/filter-parser.js';
import { isSuspiciousShrink } from '../src/shared/lib/lists.js';
import { normalizeSettings } from '../src/shared/lib/storage.js';

const entry = (urlFilter) => ({ condition: { urlFilter, initiatorDomains: ['youtube.com'] } });

test('builds sequential, unique dynamic rules from enabled lists only', () => {
  const data = {
    a: { network: [entry('||one.example.net^'), entry('||one.example.net^'), entry('||two.example.net^')] },
    b: { network: [entry('||three.example.net^')] },
  };
  const rules = buildDynamicRules(data, { a: { enabled: true }, b: { enabled: false } });
  assert.deepEqual(rules.map((rule) => rule.id), [DYNAMIC_RULE_ID_BASE, DYNAMIC_RULE_ID_BASE + 1]);
  assert.ok(rules.every((rule) => rule.action.type === 'block'));
});

test('re-validates stored rules before applying them', () => {
  const data = {
    a: {
      network: [
        entry('||googlevideo.com^'),
        { condition: { urlFilter: '||ok.example.net^' } },
        { condition: { urlFilter: '||ok.example.net^', initiatorDomains: [] } },
        null,
        entry('||fine.example.net^'),
      ],
    },
  };
  const rules = buildDynamicRules(data, { a: { enabled: true } });
  assert.equal(rules.length, 1);
  assert.equal(rules[0].condition.urlFilter, '||fine.example.net^');
});

test('bundled static rules are scoped and avoid essential traffic', () => {
  for (const file of ['youtube_core', 'youtube_tracking']) {
    const rules = JSON.parse(readFileSync(new URL(`../src/shared/rules/${file}.json`, import.meta.url), 'utf8'));
    const ids = rules.map((rule) => rule.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const rule of rules) {
      assert.equal(rule.action.type, 'block');
      assert.ok(rule.condition.initiatorDomains.length > 0);
      assert.equal(isSafeNetworkPattern(rule.condition.urlFilter), true, rule.condition.urlFilter);
    }
  }
});

test('settings normalisation rejects malformed values', () => {
  const settings = normalizeSettings({
    enabled: 'yes',
    theme: 'neon',
    rulesets: { youtube_core: false, unknown: true },
    disabledSelectors: ['ok', 5, '', 'ok'],
    disabledRules: { youtube_core: [1, -2, 'x', 3.5, 1] },
  });
  assert.equal(settings.enabled, true);
  assert.equal(settings.theme, 'system');
  assert.deepEqual(settings.rulesets, { youtube_core: false, youtube_tracking: false });
  assert.deepEqual(settings.disabledSelectors, ['ok']);
  assert.deepEqual(settings.disabledRules.youtube_core, [1]);
  assert.equal('unknown' in settings.rulesets, false);
});

test('normalisation supplies defaults for missing input', () => {
  const settings = normalizeSettings(undefined);
  assert.equal(settings.enabled, true);
  assert.equal(settings.rulesets.youtube_core, true);
  assert.equal(settings.rulesets.youtube_tracking, false);
});

test('shrink guard flags large drops only', () => {
  assert.equal(isSuspiciousShrink(100, 10), true);
  assert.equal(isSuspiciousShrink(100, 80), false);
  assert.equal(isSuspiciousShrink(5, 0), false);
});
