/**
 * Static configuration shared by the background worker and the extension pages.
 */

export const EXTENSION_NAME = 'Universal YouTube Ad Blocker';

export const THEMES = Object.freeze(['system', 'light', 'dark']);

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  network: true,
  cosmetic: true,
  responsePruning: true,
  theme: 'system',
  rulesets: Object.freeze({ youtube_core: true, youtube_tracking: false }),
  disabledSelectors: Object.freeze([]),
  disabledRules: Object.freeze({}),
});

export const LIMITS = Object.freeze({
  maxListBytes: 12 * 1024 * 1024,
  maxNetworkRulesPerList: 2000,
  maxCosmeticPerList: 500,
  maxDynamicRules: 4500,
  maxSelectorLength: 500,
  fetchTimeoutMs: 30000,
  minRefreshIntervalMs: 60 * 60 * 1000,
  refreshPeriodMinutes: 24 * 60,
  statsFlushDelayMs: 1000,
});

export const DYNAMIC_RULE_ID_BASE = 10000;
export const REFRESH_ALARM = 'uyab-refresh-lists';

/** Static rulesets declared in the manifest (see rules/*.json). */
export const STATIC_RULESETS = Object.freeze([
  {
    id: 'youtube_core',
    path: 'rules/youtube_core.json',
    label: 'Ad delivery endpoints',
    description: 'Ad-serving hosts and YouTube ad endpoints.',
  },
  {
    id: 'youtube_tracking',
    path: 'rules/youtube_tracking.json',
    label: 'Ad tracking endpoints',
    description: 'Ad impression and conversion tracking.',
  },
]);

/**
 * Built-in cosmetic selectors. Each entry is applied as an independent CSS
 * rule so that a selector unsupported by the browser cannot invalidate others.
 */
export const COSMETIC_SELECTORS = Object.freeze([
  { id: 'feed-ad-slot', label: 'Feed ad slot', selector: 'ytd-ad-slot-renderer' },
  { id: 'in-feed-ad', label: 'In-feed ad layout', selector: 'ytd-in-feed-ad-layout-renderer' },
  { id: 'display-ad', label: 'Display ad', selector: 'ytd-display-ad-renderer' },
  { id: 'promoted-sparkles', label: 'Promoted listing', selector: 'ytd-promoted-sparkles-web-renderer' },
  { id: 'promoted-video', label: 'Promoted video', selector: 'ytd-promoted-video-renderer' },
  { id: 'banner-promo', label: 'Banner promotion', selector: 'ytd-banner-promo-renderer' },
  { id: 'masthead-ad', label: 'Masthead ad (legacy)', selector: '#masthead-ad' },
  { id: 'masthead-ad-v3', label: 'Masthead ad', selector: 'ytd-video-masthead-ad-v3-renderer' },
  { id: 'player-ads', label: 'Watch page ad container', selector: '#player-ads' },
  { id: 'watch-ads-legacy', label: 'Watch page ads (legacy)', selector: 'ytd-player-legacy-desktop-watch-ads-renderer' },
  { id: 'companion-slot', label: 'Companion slot', selector: 'ytd-companion-slot-renderer' },
  { id: 'companion-ad', label: 'Companion ad', selector: 'ytd-action-companion-ad-renderer' },
  { id: 'overlay-slot', label: 'Player overlay ad', selector: '.ytp-ad-overlay-slot' },
  { id: 'engagement-ads', label: 'Ads engagement panel', selector: 'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"]' },
  { id: 'shorts-ad', label: 'Shorts ad', selector: 'ytd-reel-video-renderer:has(ytd-ad-slot-renderer)' },
]);

/**
 * Public filter lists. Only rules scoped to YouTube are imported from them.
 * `hosts` enumerates the hostnames a download may be served from.
 */
export const BUILTIN_LISTS = Object.freeze([
  {
    id: 'ublock-filters',
    name: 'uBlock filters',
    url: 'https://ublockorigin.github.io/uAssets/filters/filters.txt',
    hosts: ['ublockorigin.github.io'],
  },
  {
    id: 'easylist',
    name: 'EasyList',
    url: 'https://easylist.to/easylist/easylist.txt',
    hosts: ['easylist.to', 'easylist-downloads.adblockplus.org'],
  },
  {
    id: 'adguard-base',
    name: 'AdGuard Base',
    url: 'https://filters.adtidy.org/extension/ublock/filters/2.txt',
    hosts: ['filters.adtidy.org'],
  },
]);
