/**
 * Filter-list download and validation. Lists are fetched over HTTPS, parsed
 * into data and stored locally; no downloaded content is ever executed.
 */
import { BUILTIN_LISTS, LIMITS } from './defaults.js';
import { parseFilterList, validateListText } from './filter-parser.js';

/** Reads a response body while enforcing a hard size limit. */
async function readLimited(response, maxBytes) {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw new Error('The list exceeds the size limit');

  if (!response.body) {
    const text = await response.text();
    if (text.length > maxBytes) throw new Error('The list exceeds the size limit');
    return text;
  }

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error('The list exceeds the size limit');
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(merged);
}

/**
 * Downloads and parses one built-in list.
 * @param {string} id
 * @returns {Promise<{network: object[], cosmetic: string[], skipped: number}>}
 */
export async function downloadList(id) {
  const definition = BUILTIN_LISTS.find((entry) => entry.id === id);
  if (!definition) throw new Error('Unknown filter list');

  const url = new URL(definition.url);
  if (url.protocol !== 'https:') throw new Error('Filter lists must use HTTPS');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIMITS.fetchTimeoutMs);
  try {
    const response = await fetch(url.href, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
      headers: { Accept: 'text/plain' },
    });
    if (!response.ok) throw new Error(`The server responded with status ${response.status}`);

    const finalUrl = new URL(response.url || url.href);
    if (finalUrl.protocol !== 'https:' || !definition.hosts.includes(finalUrl.hostname)) {
      throw new Error('The download was redirected to an untrusted host');
    }

    const text = await readLimited(response, LIMITS.maxListBytes);
    validateListText(text);
    const parsed = parseFilterList(text, {
      maxNetwork: LIMITS.maxNetworkRulesPerList,
      maxCosmetic: LIMITS.maxCosmeticPerList,
    });
    return { network: parsed.network, cosmetic: parsed.cosmetic, skipped: parsed.skipped };
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('The download timed out');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Guards against a download that would silently discard most of the
 * previously stored rules.
 */
export function isSuspiciousShrink(previousCount, nextCount) {
  return previousCount >= 10 && nextCount < previousCount * 0.2;
}
