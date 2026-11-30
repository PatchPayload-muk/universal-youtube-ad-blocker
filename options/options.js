/**
 * Settings page: appearance, protection layers, static rule control,
 * cosmetic selectors and filter-list management.
 */
import { api } from '../lib/api.js';
import { applyTheme, createSwitch, formatNumber, formatRelative, h, send } from '../ui/common.js';

const app = document.getElementById('app');
const busy = new Set();
const ruleCache = new Map();

async function loadRules(path) {
  if (ruleCache.has(path)) return ruleCache.get(path);
  const response = await fetch(api.runtime.getURL(path));
  const rules = await response.json();
  ruleCache.set(path, rules);
  return rules;
}

const describeRule = (rule) => {
  const types = rule.condition.resourceTypes?.join(', ');
  return { pattern: rule.condition.urlFilter, types: types ?? 'all types' };
};

const toggleRow = (title, description, checked, onChange, disabled = false) =>
  h(
    'li',
    {},
    h(
      'div',
      { className: 'row' },
      h('div', { className: 'info' }, h('span', { className: 'title', text: title }), description && h('span', { className: 'meta', text: description })),
      createSwitch({ checked, label: title, disabled, onChange }),
    ),
  );

async function rulesetRow(state, ruleset, reload) {
  const disabledIds = new Set(state.settings.disabledRules[ruleset.id] ?? []);
  const rules = await loadRules(ruleset.path).catch(() => []);
  const perRule = state.status.perRuleControl === true;

  const row = toggleRow(
    ruleset.label,
    ruleset.description,
    ruleset.enabled,
    async (checked) => {
      await send('setRuleset', { id: ruleset.id, enabled: checked }).catch(() => {});
      reload();
    },
    !state.settings.enabled || !state.settings.network,
  );

  if (rules.length > 0) {
    const items = rules.map((rule) => {
      const { pattern, types } = describeRule(rule);
      const label = h('span', { className: 'info' }, h('span', { className: 'code', text: pattern }), h('span', { className: 'meta', text: types }));
      return h(
        'li',
        {},
        label,
        createSwitch({
          checked: !disabledIds.has(rule.id),
          label: `Rule ${pattern}`,
          disabled: !perRule || !ruleset.enabled,
          onChange: async (checked) => {
            await send('setRuleDisabled', { rulesetId: ruleset.id, ruleId: rule.id, disabled: !checked }).catch(() => {});
            reload();
          },
        }),
      );
    });
    const summary = perRule ? `${rules.length} rules` : `${rules.length} rules (individual control is not available in this browser)`;
    row.append(h('details', { className: 'rules' }, h('summary', { text: summary }), h('ul', {}, items)));
  }
  return row;
}

function listRow(list, protectionOn, reload) {
  const working = busy.has(list.id);
  const summary = list.lastUpdated
    ? `${formatRelative(list.lastUpdated)}. ${formatNumber(list.network)} network rules, ${formatNumber(list.cosmetic)} cosmetic rules; ${formatNumber(list.skipped)} entries outside YouTube scope skipped.`
    : 'Not downloaded';

  return h(
    'li',
    {},
    h(
      'div',
      { className: 'row' },
      createSwitch({
        checked: list.enabled,
        label: `Enable ${list.name}`,
        disabled: working,
        onChange: async (checked) => {
          busy.add(list.id);
          reload();
          await send('setListEnabled', { id: list.id, enabled: checked }).catch(() => {});
          busy.delete(list.id);
          reload();
        },
      }),
      h(
        'div',
        { className: 'info' },
        h('span', { className: 'title', text: list.name }),
        h('span', { className: 'meta code', text: list.url }),
        h('span', { className: `meta${list.error ? ' error' : ''}`, text: working ? 'Updating' : (list.error ?? summary) }),
      ),
      h('button', {
        className: 'btn',
        type: 'button',
        text: working ? 'Updating' : 'Update',
        disabled: working || !list.enabled || !protectionOn,
        onClick: async () => {
          busy.add(list.id);
          reload();
          await send('updateLists', { id: list.id }).catch(() => {});
          busy.delete(list.id);
          reload();
        },
      }),
    ),
  );
}

async function render(state) {
  const reload = () => load();
  const { settings } = state;

  const theme = h(
    'select',
    {
      className: 'select',
      'aria-label': 'Theme',
      onChange: async (event) => {
        await send('setSettings', { patch: { theme: event.target.value } }).catch(() => {});
        reload();
      },
    },
    [['system', 'Match system'], ['light', 'Light'], ['dark', 'Dark']].map(([value, label]) => h('option', { value, text: label, selected: settings.theme === value })),
  );

  const appearance = h(
    'section',
    {},
    h('h2', { text: 'Appearance' }),
    h('div', { className: 'panel' }, h('ul', { className: 'rows' }, h('li', {}, h('div', { className: 'row' }, h('div', { className: 'info' }, h('span', { className: 'title', text: 'Theme' })), theme)))),
  );

  const patchToggle = (key) => async (checked) => {
    await send('setSettings', { patch: { [key]: checked } }).catch(() => {});
    reload();
  };

  const protection = h(
    'section',
    {},
    h('h2', { text: 'Protection' }),
    h(
      'div',
      { className: 'panel' },
      h(
        'ul',
        { className: 'rows' },
        toggleRow('Protection', 'Turns every layer on or off.', settings.enabled, patchToggle('enabled')),
        toggleRow('Network blocking', 'Blocks advertising requests with declarative rules.', settings.network, patchToggle('network'), !settings.enabled),
        toggleRow('Ad payload removal', 'Removes ad placement data from player responses before playback.', settings.responsePruning, patchToggle('responsePruning'), !settings.enabled),
        toggleRow('Cosmetic filtering', 'Hides advertising containers in the page.', settings.cosmetic, patchToggle('cosmetic'), !settings.enabled),
      ),
    ),
  );

  const rulesetRows = await Promise.all(state.rulesets.map((ruleset) => rulesetRow(state, ruleset, reload)));
  const network = h(
    'section',
    {},
    h('h2', { text: 'Network rules' }),
    h('p', { className: 'muted', text: 'Turn off a ruleset or a single rule if a YouTube feature stops working.' }),
    h('div', { className: 'panel' }, h('ul', { className: 'rows' }, rulesetRows)),
  );

  const selectors = h(
    'section',
    {},
    h('h2', { text: 'Cosmetic selectors' }),
    h('p', { className: 'muted', text: 'Turn off a selector if it hides content that should stay visible.' }),
    h(
      'div',
      { className: 'panel' },
      h(
        'ul',
        { className: 'rows' },
        state.selectors.map((entry) =>
          h(
            'li',
            {},
            h(
              'div',
              { className: 'row' },
              h('div', { className: 'info' }, h('span', { className: 'title', text: entry.label }), h('span', { className: 'meta code', text: entry.selector })),
              createSwitch({
                checked: !entry.disabled,
                label: `Selector ${entry.label}`,
                disabled: !settings.enabled || !settings.cosmetic,
                onChange: async (checked) => {
                  await send('setSelectorDisabled', { selector: entry.selector, disabled: !checked }).catch(() => {});
                  reload();
                },
              }),
            ),
          ),
        ),
      ),
    ),
  );

  const lists = h(
    'section',
    {},
    h('h2', { text: 'Filter lists' }),
    h('p', { className: 'muted', text: 'Lists are downloaded over HTTPS and stored locally as data. Only rules scoped to YouTube are imported.' }),
    h('div', { className: 'panel' }, h('ul', { className: 'rows' }, state.lists.map((list) => listRow(list, settings.enabled, reload)))),
  );

  const maintenance = h(
    'section',
    {},
    h('h2', { text: 'Maintenance' }),
    h(
      'div',
      { className: 'panel actions' },
      h('button', {
        className: 'btn',
        type: 'button',
        text: 'Reset statistics',
        onClick: async () => {
          await send('resetStats').catch(() => {});
          reload();
        },
      }),
      h('button', {
        className: 'btn danger',
        type: 'button',
        text: 'Restore default settings',
        onClick: async () => {
          if (!window.confirm('Restore all settings to their defaults?')) return;
          await send('resetSettings').catch(() => {});
          reload();
        },
      }),
    ),
  );

  const status = state.status.rejectedRules > 0
    ? h('p', { className: 'banner', text: `${formatNumber(state.status.rejectedRules)} imported rules were rejected by the browser and are not active.` })
    : null;

  app.replaceChildren(...[status, appearance, protection, network, selectors, lists, maintenance].filter(Boolean));
}

async function load() {
  try {
    const state = await send('getState');
    applyTheme(state.settings.theme);
    document.getElementById('version').textContent = `Version ${state.version}`;
    await render(state);
  } catch {
    app.replaceChildren(h('p', { className: 'banner', text: 'The extension is not responding. Reload it from the browser extensions page.' }));
  }
}

load();
