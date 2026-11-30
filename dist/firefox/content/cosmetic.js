/**
 * Cosmetic filtering for YouTube pages.
 *
 * Reads the compiled selector set from storage, installs one style rule per
 * valid selector, and watches the document for dynamically inserted
 * advertising containers. Elements that carry the marker attribute are
 * re-validated on every pass so that recycled components are restored.
 */
(() => {
  'use strict';

  const api = typeof browser !== 'undefined' ? browser : chrome;

  const STYLE_ID = 'uyab-cosmetic-style';
  const HIDDEN_ATTR = 'data-uyab-hidden';
  const PRUNE_ATTR = 'data-uyab-prune';
  const PRUNED_EVENT = 'uyab-pruned';
  const SCAN_DELAY_MS = 120;
  const FLUSH_DELAY_MS = 1000;
  const MAX_PENDING_ROOTS = 150;

  /** Grid containers that may be hidden together with the ad slot they hold. */
  const WRAPPER_SELECTOR = 'ytd-rich-item-renderer, ytd-rich-section-renderer';
  const PROMOTABLE = new Set(['ytd-ad-slot-renderer', 'ytd-in-feed-ad-layout-renderer']);
  const CONTENT_SELECTOR =
    'ytd-rich-grid-media, ytd-rich-grid-slim-media, ytd-video-renderer, ytd-reel-item-renderer, ytd-compact-video-renderer';

  const state = { cosmetic: false, pruning: false, selectors: [], combined: '' };
  const counted = new WeakSet();
  const pendingRoots = new Set();

  let observer = null;
  let styleElement = null;
  let scanTimer = 0;
  let flushTimer = 0;
  let fullScan = false;
  let hiddenTotal = 0;
  let hiddenUnsent = 0;
  let prunedUnsent = 0;
  let detached = false;

  const fragment = document.createDocumentFragment();

  function isValidSelector(selector) {
    try {
      fragment.querySelector(selector);
      return true;
    } catch {
      return false;
    }
  }

  function send(message) {
    if (detached) return;
    if (!api.runtime?.id) {
      shutdown();
      return;
    }
    try {
      const result = api.runtime.sendMessage(message);
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      shutdown();
    }
  }

  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = 0;
      if (hiddenUnsent > 0) send({ type: 'hidden', count: hiddenUnsent });
      if (prunedUnsent > 0) send({ type: 'pruned', count: prunedUnsent });
      hiddenUnsent = 0;
      prunedUnsent = 0;
    }, FLUSH_DELAY_MS);
  }

  /* ---------------------------- styles ---------------------------- */

  function installStyle() {
    const css = [`[${HIDDEN_ATTR}]{display:none !important}`]
      .concat(state.selectors.map((selector) => `${selector}{display:none !important}`))
      .join('\n');

    if (!styleElement || !styleElement.isConnected) {
      styleElement = document.createElement('style');
      styleElement.id = STYLE_ID;
      (document.head ?? document.documentElement).appendChild(styleElement);
    }
    if (styleElement.textContent !== css) styleElement.textContent = css;
  }

  function removeStyle() {
    styleElement?.remove();
    styleElement = null;
  }

  /* ----------------------------- hiding ---------------------------- */

  function promoteTarget(element) {
    if (!PROMOTABLE.has(element.localName)) return element;
    const wrapper = element.parentElement?.closest(WRAPPER_SELECTOR);
    if (!wrapper) return element;
    const containsOtherContent = [...wrapper.querySelectorAll(CONTENT_SELECTOR)].some(
      (node) => !element.contains(node),
    );
    return containsOtherContent ? element : wrapper;
  }

  function hide(element) {
    const target = promoteTarget(element);
    if (target.hasAttribute(HIDDEN_ATTR)) return;
    target.setAttribute(HIDDEN_ATTR, '1');
    if (counted.has(target)) return;
    counted.add(target);
    hiddenTotal += 1;
    hiddenUnsent += 1;
    scheduleFlush();
  }

  function processRoot(root) {
    if (!(root instanceof Element) || !root.isConnected) return;
    if (root.matches(state.combined)) hide(root);
    for (const match of root.querySelectorAll(state.combined)) hide(match);
  }

  function isStillAdvertisement(element) {
    return element.matches(state.combined) || element.querySelector(state.combined) !== null;
  }

  function revalidate() {
    for (const element of document.querySelectorAll(`[${HIDDEN_ATTR}]`)) {
      if (!isStillAdvertisement(element)) {
        element.removeAttribute(HIDDEN_ATTR);
        counted.delete(element);
      }
    }
  }

  function clearMarks() {
    for (const element of document.querySelectorAll(`[${HIDDEN_ATTR}]`)) {
      element.removeAttribute(HIDDEN_ATTR);
      counted.delete(element);
    }
  }

  /* ---------------------------- scanning --------------------------- */

  function runScan() {
    scanTimer = 0;
    if (!state.cosmetic || !state.combined) return;
    try {
      if (fullScan || pendingRoots.size > MAX_PENDING_ROOTS) processRoot(document.documentElement);
      else pendingRoots.forEach(processRoot);
    } finally {
      pendingRoots.clear();
      fullScan = false;
    }
    revalidate();
    installStyle();
  }

  function scheduleScan(full = false) {
    if (full) fullScan = true;
    if (scanTimer) return;
    scanTimer = setTimeout(runScan, SCAN_DELAY_MS);
  }

  function startObserver() {
    if (observer || !document.documentElement) return;
    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) pendingRoots.add(node);
        }
      }
      if (pendingRoots.size > 0 || mutations.some((m) => m.removedNodes.length > 0)) scheduleScan();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  function stopObserver() {
    observer?.disconnect();
    observer = null;
    pendingRoots.clear();
    clearTimeout(scanTimer);
    scanTimer = 0;
  }

  function shutdown() {
    detached = true;
    stopObserver();
  }

  /* ----------------------------- config ---------------------------- */

  function render() {
    document.documentElement?.setAttribute(PRUNE_ATTR, state.pruning ? '1' : '0');

    if (state.cosmetic && state.selectors.length > 0) {
      installStyle();
      startObserver();
      scheduleScan(true);
    } else {
      removeStyle();
      stopObserver();
      clearMarks();
    }
  }

  function applyConfig(settings, compiled) {
    const enabled = settings?.enabled !== false;
    state.cosmetic = enabled && settings?.cosmetic !== false;
    state.pruning = enabled && settings?.responsePruning !== false;

    const candidates = Array.isArray(compiled?.selectors) ? compiled.selectors : [];
    state.selectors = [...new Set(candidates)].filter(
      (selector) => typeof selector === 'string' && selector.length <= 500 && isValidSelector(selector),
    );
    state.combined = state.selectors.join(',');
    render();
  }

  async function loadConfig() {
    if (detached) return;
    try {
      const { settings, compiled } = await api.storage.local.get(['settings', 'compiled']);
      applyConfig(settings, compiled);
    } catch {
      shutdown();
    }
  }

  /* ----------------------------- wiring ---------------------------- */

  api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.settings || changes.compiled)) loadConfig();
  });

  api.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== api.runtime.id || !message || message.type !== 'uyab:status') return false;
    sendResponse({
      cosmetic: state.cosmetic,
      pruning: state.pruning,
      hidden: hiddenTotal,
      selectors: state.selectors.length,
    });
    return false;
  });

  window.addEventListener(PRUNED_EVENT, () => {
    prunedUnsent += 1;
    scheduleFlush();
  });

  const rescan = () => scheduleScan(true);
  for (const name of ['yt-navigate-finish', 'yt-page-data-updated']) {
    document.addEventListener(name, rescan, true);
  }
  window.addEventListener('popstate', rescan);

  loadConfig();
})();
