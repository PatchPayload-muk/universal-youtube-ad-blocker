/**
 * Page-context filter for YouTube player responses.
 *
 * Removes advertising placement data from player payloads before the player
 * consumes them. Runs in the page's own JavaScript world so that it can wrap
 * fetch and JSON.parse; the extension toggles it through the
 * `data-uyab-prune` attribute on the document element.
 */
(() => {
  'use strict';

  const AD_KEYS = Object.freeze(['adPlacements', 'playerAds', 'adSlots']);
  const PRUNE_ATTR = 'data-uyab-prune';
  const PRUNED_EVENT = 'uyab-pruned';
  const ENDPOINT = /^\/youtubei\/v1\/(?:player|reel\/reel_item_watch)(?:\/|$)/;

  const isActive = () => document.documentElement?.getAttribute(PRUNE_ATTR) !== '0';

  const isPlayerResponse = (value) =>
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    ('playabilityStatus' in value || 'streamingData' in value);

  const hasContent = (value) => (Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null);

  /**
   * Deletes advertising keys from a player response in place.
   * @returns {boolean} true when advertising data was present.
   */
  function strip(payload) {
    if (payload === null || typeof payload !== 'object') return false;

    const targets = [payload];
    if (payload.playerResponse && typeof payload.playerResponse === 'object') targets.push(payload.playerResponse);

    let changed = false;
    for (const target of targets) {
      if (!isPlayerResponse(target)) continue;
      for (const key of AD_KEYS) {
        if (!(key in target)) continue;
        const present = hasContent(target[key]);
        try {
          delete target[key];
          changed = changed || present;
        } catch {
          /* property is not configurable */
        }
      }
    }

    if (changed) window.dispatchEvent(new CustomEvent(PRUNED_EVENT));
    return changed;
  }

  /* Initial player response embedded in the watch page. */
  try {
    let initial;
    Object.defineProperty(window, 'ytInitialPlayerResponse', {
      configurable: true,
      enumerable: true,
      get: () => initial,
      set: (value) => {
        initial = value;
        if (isActive()) strip(value);
      },
    });
  } catch {
    /* the property cannot be redefined in this context */
  }

  /* Payloads parsed from text. */
  const nativeParse = JSON.parse;
  JSON.parse = function parse(text, reviver) {
    const value = nativeParse.call(this, text, reviver);
    if (isActive()) strip(value);
    return value;
  };

  /* Player endpoints requested through fetch. */
  const nativeFetch = window.fetch;
  const targetsEndpoint = (input) => {
    try {
      const raw = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const url = new URL(raw, location.href);
      return /(?:^|\.)youtube\.com$/.test(url.hostname) && ENDPOINT.test(url.pathname);
    } catch {
      return false;
    }
  };

  if (typeof nativeFetch === 'function') {
    window.fetch = function fetch(input, init) {
      const request = nativeFetch.call(this, input, init);
      if (!isActive() || !targetsEndpoint(input)) return request;

      return request.then(async (response) => {
        try {
          if (!response.ok) return response;
          const payload = await response.clone().json();
          if (!strip(payload)) return response;

          const headers = new Headers(response.headers);
          headers.delete('content-length');
          headers.delete('content-encoding');
          return new Response(JSON.stringify(payload), {
            status: response.status,
            statusText: response.statusText,
            headers,
          });
        } catch {
          return response;
        }
      });
    };
  }
})();
