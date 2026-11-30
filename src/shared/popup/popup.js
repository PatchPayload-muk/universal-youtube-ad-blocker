/**
 * Toolbar popup: protection switch, status overview, statistics and
 * filter-list management.
 */
import { api } from '../lib/api.js';
import { applyTheme, createSwitch, formatNumber, formatRelative, h, send } from '../ui/common.js';

const app = document.getElementById('app');
const YOUTUBE_HOST = /(?:^|\.)(?:youtube\.com|youtube-nocookie\.com)$/;
const EXCLUDED_HOSTS = new Set(['music.youtube.com', 'studio.youtube.com']);

const statRefs = {};
let refreshTimer = 0;
const updating = new Set();

const supportedYouTubeUrl = (value) => {
  try {
    const { protocol, hostname } = new URL(value);
    return protocol === 'https:' && YOUTUBE_HOST.test(hostname) && !EXCLUDED_HOSTS.has(hostname);
  } catch {
    return false;
  }
};

async function inspectActiveTab() {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !supportedYouTubeUrl(tab.url)) return null;
    try {
      return await api.tabs.sendMessage(tab.id, { type: 'uyab:status' }, { frameId: 0 });
    } catch {
      return { unreachable: true };
    }
  } catch {
    return null;
  }
}

function statusRow(kind, name, value) {
  return h('li', {}, h('span', { className: `dot ${kind}` }), h('span', { className: 'name', text: name }), h('span', { className: 'value', text: value }));
}

function describeStatus(state, page) {
  const { settings, status } = state;
  const active = settings.enabled;

  let youtube = ['off', 'Paused'];
  if (active && page === null) youtube = ['idle', 'Not a YouTube page'];
  else if (active && page?.unreachable) youtube = ['warn', 'Reload the tab'];
  else if (active) youtube = ['on', 'Active on this page'];

  const networkOn = active && settings.network;
  const rulesets = status.rulesets?.length ?? 0;
  const network = networkOn
    ? ['on', `${rulesets} ${rulesets === 1 ? 'ruleset' : 'rulesets'}, ${formatNumber(status.dynamicRules)} list rules`]
    : ['off', 'Off'];

  const cosmeticOn = active && settings.cosmetic;
  let cosmetic = ['off', 'Off'];
  if (cosmeticOn) cosmetic = page && !page.unreachable ? ['on', `${formatNumber(page.hidden)} hidden on this page`] : ['on', 'Enabled'];

  return {
    protection: active ? ['on', 'On'] : ['off', 'Off'],
    youtube,
    network,
    cosmetic,
  };
}

function statCell(key, value, label) {
  const valueNode = h('span', { className: 'value num', text: formatNumber(value) });
  statRefs[key] = valueNode;
  return h('div', { className: 'stat' }, valueNode, h('span', { className: 'label', text: label }));
}

function listRow(list, protectionOn, reload) {
  const busy = updating.has(list.id);
  const meta = list.error ?? (list.lastUpdated ? `${formatRelative(list.lastUpdated)}, ${formatNumber(list.network)} network, ${formatNumber(list.cosmetic)} cosmetic` : 'Not downloaded');

  return h(
    'li',
    {},
    createSwitch({
      checked: list.enabled,
      label: `Enable ${list.name}`,
      disabled: busy,
      onChange: async (checked) => {
        updating.add(list.id);
        await send('setListEnabled', { id: list.id, enabled: checked }).catch(() => {});
        updating.delete(list.id);
        reload();
      },
    }),
    h('div', { className: 'info' }, h('span', { className: 'title', text: list.name }), h('span', { className: `meta${list.error ? ' error' : ''}`, text: busy ? 'Updating' : meta })),
    h('button', {
      className: 'btn',
      type: 'button',
      text: busy ? 'Updating' : 'Update',
      disabled: busy || !list.enabled || !protectionOn,
      onClick: async () => {
        updating.add(list.id);
        reload();
        await send('updateLists', { id: list.id }).catch(() => {});
        updating.delete(list.id);
        reload();
      },
    }),
  );
}

function render(state, page) {
  const view = describeStatus(state, page);
  const reload = () => load();

  const master = createSwitch({
    checked: state.settings.enabled,
    label: 'Protection',
    onChange: async (checked) => {
      await send('setSettings', { patch: { enabled: checked } }).catch(() => {});
      reload();
    },
  });

  const header = h(
    'header',
    { className: 'header' },
    h('div', { className: 'brand' }, h('img', { src: '../icons/icon48.png', alt: '' }), h('div', {}, h('h1', { text: 'YouTube Ad Blocker' }), h('p', { className: 'muted', text: `Protection ${view.protection[1].toLowerCase()}` }))),
    master,
  );

  const status = h(
    'ul',
    { className: 'panel status' },
    statusRow(view.protection[0], 'Protection', view.protection[1]),
    statusRow(view.youtube[0], 'YouTube', view.youtube[1]),
    statusRow(view.network[0], 'Network blocking', view.network[1]),
    statusRow(view.cosmetic[0], 'Cosmetic filtering', view.cosmetic[1]),
  );

  const stats = h(
    'div',
    { className: 'panel stats' },
    statCell('blocked', state.stats.blocked, 'Requests blocked'),
    statCell('hidden', state.stats.hidden, 'Elements hidden'),
    statCell('cleaned', state.stats.cleaned, 'Ad payloads removed'),
  );

  const lists = h(
    'section',
    {},
    h('div', { className: 'section-title' }, h('h2', { text: 'Filter lists' }), h('button', {
      className: 'btn',
      type: 'button',
      text: 'Update all',
      disabled: !state.settings.enabled || !state.lists.some((list) => list.enabled) || updating.size > 0,
      onClick: async () => {
        state.lists.filter((list) => list.enabled).forEach((list) => updating.add(list.id));
        reload();
        await send('updateLists').catch(() => {});
        updating.clear();
        reload();
      },
    })),
    h('ul', { className: 'panel lists' }, state.lists.map((list) => listRow(list, state.settings.enabled, reload))),
  );

  const footer = h(
    'footer',
    { className: 'footer' },
    h('button', {
      className: 'btn',
      type: 'button',
      text: 'Reset statistics',
      onClick: async () => {
        await send('resetStats').catch(() => {});
        reload();
      },
    }),
    h('button', { className: 'btn', type: 'button', text: 'Settings', onClick: () => api.runtime.openOptionsPage() }),
    h('span', { className: 'version muted num', text: `v${state.version}` }),
  );

  app.replaceChildren(header, status, stats, lists, footer);
}

async function load() {
  try {
    const [state, page] = await Promise.all([send('getState'), inspectActiveTab()]);
    applyTheme(state.settings.theme);
    render(state, page);
  } catch (error) {
    app.replaceChildren(h('p', { className: 'panel notice', text: 'The extension is not responding. Reload it from the browser extensions page.' }));
  }
}

api.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.stats?.newValue && Object.keys(changes).length === 1) {
    for (const key of ['blocked', 'hidden', 'cleaned']) {
      if (statRefs[key]) statRefs[key].textContent = formatNumber(changes.stats.newValue[key]);
    }
    return;
  }
  if (updating.size > 0) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(load, 150);
});

load();
