/**
 * Filter-list parsing and validation.
 *
 * The parser accepts a deliberately small subset of the Adblock Plus / uBlock
 * syntax and only keeps rules that are explicitly scoped to YouTube origins:
 *
 *   - cosmetic rules of the form `youtube.com##<css selector>`
 *   - domain-anchored network rules carrying a `domain=youtube.com` option
 *
 * Everything else (generic rules, exceptions, scriptlets, procedural
 * selectors, regular expressions, unsupported options) is discarded.
 * This module has no browser dependencies.
 */

const YOUTUBE_HOST = /(?:^|\.)(?:youtube\.com|youtube-nocookie\.com)$/;
const DOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;

const RESOURCE_TYPES = Object.freeze({
  script: 'script',
  image: 'image',
  stylesheet: 'stylesheet',
  font: 'font',
  media: 'media',
  xmlhttprequest: 'xmlhttprequest',
  xhr: 'xmlhttprequest',
  subdocument: 'sub_frame',
  frame: 'sub_frame',
  ping: 'ping',
  websocket: 'websocket',
  other: 'other',
});

/** Hosts that carry playback, imagery or authentication and are never blocked. */
const PROTECTED_HOSTS = Object.freeze([
  'googlevideo.com',
  'ytimg.com',
  'ggpht.com',
  'gstatic.com',
  'googleusercontent.com',
  'googleapis.com',
  'accounts.google.com',
]);

/** First-party hosts that may only be targeted through a specific path. */
const SCOPED_HOSTS = Object.freeze(['youtube.com', 'youtube-nocookie.com', 'google.com']);

const PROTECTED_PATHS = Object.freeze([
  '/youtubei/',
  '/api/timedtext',
  '/api/manifest',
  '/videoplayback',
  '/s/',
  '/embed',
  '/watch',
  '/iframe_api',
  '/generate_204',
  '/get_video_info',
  '/live_chat',
  '/signin',
  '/accounts',
  '/channel',
  '/feed',
  '/results',
  '/shorts',
  '/playlist',
  '/@',
]);

const UNSUPPORTED_SELECTOR =
  /:(?:-abp-|-js-|has-text|contains\(|xpath|matches-|upward|remove\(|style\(|nth-ancestor|min-text-length|watch-attr|others\(|if\(|if-not)/i;
const FORBIDDEN_SELECTOR_CHARS = /[{};@<>\\]/;

const matchesHost = (host, suffix) => host === suffix || host.endsWith(`.${suffix}`);

/** @param {string} host */
export const isYouTubeHost = (host) => YOUTUBE_HOST.test(String(host).toLowerCase());

/**
 * Checks that a cosmetic selector is a plain CSS selector that is safe to
 * embed in a style rule.
 * @param {unknown} selector
 * @returns {boolean}
 */
export function isSafeSelector(selector) {
  if (typeof selector !== 'string') return false;
  const value = selector.trim();
  if (value.length === 0 || value.length > 500) return false;
  if (FORBIDDEN_SELECTOR_CHARS.test(value)) return false;
  if (UNSUPPORTED_SELECTOR.test(value)) return false;
  return !value.startsWith('+js(');
}

/**
 * Checks that a network pattern is domain-anchored, printable ASCII and does
 * not target playback, imagery or authentication traffic.
 * @param {unknown} pattern
 * @returns {boolean}
 */
export function isSafeNetworkPattern(pattern) {
  if (typeof pattern !== 'string' || pattern.length > 300) return false;
  if (!/^[\x21-\x7e]+$/.test(pattern)) return false;
  if (/videoplayback/i.test(pattern)) return false;

  const match = /^\|\|([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(.*)$/i.exec(pattern);
  if (!match) return false;

  const host = match[1].toLowerCase();
  const tail = match[2];

  if (PROTECTED_HOSTS.some((suffix) => matchesHost(host, suffix))) return false;

  if (SCOPED_HOSTS.some((suffix) => matchesHost(host, suffix))) {
    if (!tail.startsWith('/')) return false;
    const path = tail.toLowerCase();
    if (path.length < 6) return false;
    if (PROTECTED_PATHS.some((prefix) => path.startsWith(prefix))) return false;
  }
  return true;
}

/**
 * Throws when the payload does not look like a filter list.
 * @param {string} text
 */
export function validateListText(text) {
  if (typeof text !== 'string' || text.length < 200) {
    throw new Error('The downloaded file is empty or too short');
  }
  const head = text.slice(0, 2048);
  if (/^\s*<(?:!doctype|html|\?xml)/i.test(head)) {
    throw new Error('The response is not a filter list');
  }
  const hasHeader =
    /^\[(?:adblock|ublock|adguard)/im.test(head) ||
    /^!\s*(?:title|version|homepage|expires)\s*:/im.test(head);
  if (!hasHeader) throw new Error('The filter list header is missing');
  if (text.includes('\u0000')) throw new Error('The filter list contains binary data');
}

/**
 * @param {string} line
 * @returns {{kind: 'cosmetic', selector: string} | {kind: 'network', rule: object} | null}
 */
function parseLine(line) {
  if (line.startsWith('@@')) return null;
  if (/#[@?$%]+#/.test(line)) return null;

  const cosmeticIndex = line.indexOf('##');
  if (cosmeticIndex !== -1 && /^[a-z0-9.,~*_-]*$/i.test(line.slice(0, cosmeticIndex))) {
    return parseCosmetic(line.slice(0, cosmeticIndex), line.slice(cosmeticIndex + 2));
  }
  return parseNetwork(line);
}

function parseCosmetic(domainPart, selector) {
  const domains = domainPart.split(',').filter(Boolean).map((d) => d.toLowerCase());
  if (domains.length === 0) return null;

  const included = domains.filter((d) => !d.startsWith('~'));
  const excluded = domains.filter((d) => d.startsWith('~')).map((d) => d.slice(1));
  if (!included.some(isYouTubeHost) || excluded.some(isYouTubeHost)) return null;
  if (!isSafeSelector(selector)) return null;

  return { kind: 'cosmetic', selector: selector.trim() };
}

function parseNetwork(line) {
  let pattern = line;
  let optionText = '';
  const separator = line.lastIndexOf('$');
  if (separator > 0) {
    pattern = line.slice(0, separator);
    optionText = line.slice(separator + 1);
  }
  if (!isSafeNetworkPattern(pattern)) return null;

  const resourceTypes = new Set();
  const initiators = new Set();
  const excludedInitiators = new Set();
  let domainType;

  for (const option of optionText ? optionText.split(',') : []) {
    const equals = option.indexOf('=');
    const name = (equals === -1 ? option : option.slice(0, equals)).toLowerCase();
    const value = equals === -1 ? '' : option.slice(equals + 1);

    if (name === 'domain' || name === 'from') {
      if (!value) return null;
      for (const entry of value.split('|')) {
        const negated = entry.startsWith('~');
        const domain = (negated ? entry.slice(1) : entry).toLowerCase();
        if (!DOMAIN_PATTERN.test(domain)) return null;
        (negated ? excludedInitiators : initiators).add(domain);
      }
    } else if (name === 'third-party' || name === '3p') {
      domainType = 'thirdParty';
    } else if (name === '~third-party' || name === '~3p' || name === '1p' || name === 'first-party') {
      domainType = 'firstParty';
    } else if (Object.hasOwn(RESOURCE_TYPES, name)) {
      resourceTypes.add(RESOURCE_TYPES[name]);
    } else {
      return null;
    }
  }

  const scoped = [...initiators].filter(isYouTubeHost).sort();
  if (scoped.length === 0) return null;

  const condition = { urlFilter: pattern, initiatorDomains: scoped };
  if (excludedInitiators.size > 0) condition.excludedInitiatorDomains = [...excludedInitiators].sort();
  if (resourceTypes.size > 0) condition.resourceTypes = [...resourceTypes].sort();
  if (domainType) condition.domainType = domainType;

  return { kind: 'network', rule: { condition } };
}

/**
 * Parses filter-list text into YouTube-scoped network and cosmetic rules.
 * @param {string} text
 * @param {{maxNetwork?: number, maxCosmetic?: number}} [limits]
 * @returns {{network: object[], cosmetic: string[], lines: number, skipped: number}}
 */
export function parseFilterList(text, { maxNetwork = 2000, maxCosmetic = 500 } = {}) {
  const network = new Map();
  const cosmetic = new Set();
  let lines = 0;
  let skipped = 0;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('!') || line.startsWith('[')) continue;
    lines += 1;

    const parsed = parseLine(line);
    if (!parsed) {
      skipped += 1;
    } else if (parsed.kind === 'cosmetic') {
      if (cosmetic.size < maxCosmetic) cosmetic.add(parsed.selector);
    } else {
      const key = JSON.stringify(parsed.rule);
      if (!network.has(key) && network.size < maxNetwork) network.set(key, parsed.rule);
    }
  }

  return { network: [...network.values()], cosmetic: [...cosmetic], lines, skipped };
}
