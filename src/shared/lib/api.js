/**
 * Resolves the WebExtensions namespace for the current runtime.
 * Gecko exposes a promise-based `browser` object; Chromium exposes `chrome`,
 * which returns promises for every API used by this extension (Manifest V3).
 */
export const api = globalThis.browser ?? globalThis.chrome;
