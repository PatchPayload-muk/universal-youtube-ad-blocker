import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/shared/inject/player-response.js', import.meta.url), 'utf8');

function createContext() {
  const attributes = new Map();
  const events = [];
  const window = {
    fetch: async () => {
      throw new Error('fetch must be stubbed per test');
    },
    dispatchEvent: (event) => events.push(event.type),
  };
  const context = {
    window,
    document: { documentElement: { getAttribute: (name) => attributes.get(name) ?? null, setAttribute: (n, v) => attributes.set(n, v) } },
    location: { href: 'https://www.youtube.com/watch?v=test' },
    CustomEvent: class { constructor(type) { this.type = type; } },
    Request: class { constructor(url) { this.url = url; } },
    Response,
    Headers,
    URL,
  };
  window.window = window;
  vm.createContext(context);
  const parse = (text) => vm.runInContext(`JSON.parse(${JSON.stringify(text)})`, context);
  return { context, window, events, attributes, parse };
}

const playerPayload = () => ({
  playabilityStatus: { status: 'OK' },
  streamingData: { formats: [] },
  adPlacements: [{ id: 1 }],
  playerAds: [{ id: 2 }],
  adSlots: [{ id: 3 }],
});

test('JSON.parse results lose advertising keys', () => {
  const { context, events, parse } = createContext();
  vm.runInContext(source, context);
  const parsed = parse(JSON.stringify(playerPayload()));
  assert.equal('adPlacements' in parsed, false);
  assert.equal('playerAds' in parsed, false);
  assert.equal('adSlots' in parsed, false);
  assert.ok(parsed.streamingData);
  assert.equal(JSON.stringify(events), '["uyab-pruned"]');
});

test('unrelated JSON is returned untouched', () => {
  const { context, events, parse } = createContext();
  vm.runInContext(source, context);
  const parsed = parse('{"adPlacements":[1],"title":"not a player response"}');
  assert.equal(JSON.stringify(parsed.adPlacements), '[1]');
  assert.equal(events.length, 0);
});

test('the filter is inert when the toggle attribute is 0', () => {
  const { context, attributes, parse } = createContext();
  vm.runInContext(source, context);
  attributes.set('data-uyab-prune', '0');
  const parsed = parse(JSON.stringify(playerPayload()));
  assert.ok(parsed.adPlacements);
});

test('initial player response is cleaned when assigned', () => {
  const { context, window } = createContext();
  vm.runInContext(source, context);
  window.ytInitialPlayerResponse = playerPayload();
  assert.equal('adPlacements' in window.ytInitialPlayerResponse, false);
});

test('player endpoint responses are rewritten and others are passed through', async () => {
  const { context, window } = createContext();
  const original = async (input) => new Response(JSON.stringify(input.includes('/player') ? playerPayload() : { adPlacements: [1] }), { status: 200, headers: { 'content-type': 'application/json' } });
  window.fetch = original;
  vm.runInContext(source, context);

  const player = await window.fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false');
  const playerBody = await player.json();
  assert.equal('adPlacements' in playerBody, false);
  assert.equal(player.status, 200);

  const other = await window.fetch('https://www.youtube.com/youtubei/v1/browse');
  assert.deepEqual(await other.json(), { adPlacements: [1] });
});

test('failed requests are returned unchanged', async () => {
  const { context, window } = createContext();
  window.fetch = async () => new Response('nope', { status: 500 });
  vm.runInContext(source, context);
  const response = await window.fetch('https://www.youtube.com/youtubei/v1/player');
  assert.equal(response.status, 500);
  assert.equal(await response.text(), 'nope');
});
