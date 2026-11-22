import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isSafeNetworkPattern,
  isSafeSelector,
  parseFilterList,
  validateListText,
} from '../src/shared/lib/filter-parser.js';

const HEADER = '[Adblock Plus 2.0]\n! Title: Test list\n! Version: 1\n' + '! padding line for length\n'.repeat(10);
const parse = (body) => parseFilterList(`${HEADER}${body}`);

test('keeps cosmetic rules scoped to YouTube', () => {
  const result = parse('youtube.com##ytd-ad-slot-renderer\nwww.youtube.com,example.org##.promo-banner\n');
  assert.deepEqual(result.cosmetic, ['ytd-ad-slot-renderer', '.promo-banner']);
});

test('discards generic, excepted and foreign cosmetic rules', () => {
  const result = parse('##.ad\nexample.com##.ad\nyoutube.com#@#.ad\n~youtube.com,example.com##.ad\nyoutube.com,~youtube.com##.ad\n');
  assert.deepEqual(result.cosmetic, []);
});

test('discards procedural and injection-prone selectors', () => {
  const result = parse(
    'youtube.com##div:has-text(Sponsored)\nyoutube.com##div:-abp-has(a)\nyoutube.com##a{color:red}\nyoutube.com##+js(set-constant, a, b)\nyoutube.com##div:xpath(//a)\nyoutube.com##div:style(display:none)\n',
  );
  assert.deepEqual(result.cosmetic, []);
});

test('keeps :has() selectors that are plain CSS', () => {
  assert.equal(isSafeSelector('ytd-reel-video-renderer:has(ytd-ad-slot-renderer)'), true);
  assert.equal(isSafeSelector(''), false);
  assert.equal(isSafeSelector('a'.repeat(501)), false);
});

test('converts scoped network rules', () => {
  const [rule] = parse('||ads.example.net^$script,domain=youtube.com\n').network;
  assert.deepEqual(rule.condition, {
    urlFilter: '||ads.example.net^',
    initiatorDomains: ['youtube.com'],
    resourceTypes: ['script'],
  });
});

test('maps option aliases and third-party constraints', () => {
  const [rule] = parse('||ads.example.net^$xhr,subdocument,third-party,domain=youtube.com|~music.youtube.com\n').network;
  assert.deepEqual(rule.condition.resourceTypes, ['sub_frame', 'xmlhttprequest']);
  assert.equal(rule.condition.domainType, 'thirdParty');
  assert.deepEqual(rule.condition.excludedInitiatorDomains, ['music.youtube.com']);
});

test('rejects network rules without YouTube scope or with unsupported options', () => {
  const result = parse(
    '||ads.example.net^\n||ads.example.net^$domain=example.com\n||ads.example.net^$important,domain=youtube.com\n||ads.example.net^$redirect=noop.js,domain=youtube.com\n@@||ads.example.net^$domain=youtube.com\n/banner\\d+/$domain=youtube.com\n',
  );
  assert.deepEqual(result.network, []);
});

test('never targets playback, imagery or authentication traffic', () => {
  for (const pattern of [
    '||googlevideo.com^',
    '||rr1---sn.googlevideo.com/videoplayback',
    '||i.ytimg.com^',
    '||youtube.com^',
    '||youtube.com/youtubei/v1/player',
    '||youtube.com/api/timedtext',
    '||youtube.com/s/player/base.js',
    '||www.youtube.com/watch',
    '||accounts.google.com^',
    '||google.com^',
    '||fonts.gstatic.com^',
  ]) {
    assert.equal(isSafeNetworkPattern(pattern), false, pattern);
  }
});

test('accepts specific advertising patterns', () => {
  for (const pattern of [
    '||googleads.g.doubleclick.net^',
    '||youtube.com/pagead/',
    '||youtube.com/api/stats/ads',
    '||pagead2.googlesyndication.com^',
  ]) {
    assert.equal(isSafeNetworkPattern(pattern), true, pattern);
  }
});

test('rejects non-ASCII and oversized patterns', () => {
  assert.equal(isSafeNetworkPattern('||ads.exämple.net^'), false);
  assert.equal(isSafeNetworkPattern(`||example.net/${'a'.repeat(400)}`), false);
});

test('deduplicates rules and honours limits', () => {
  const body = Array.from({ length: 20 }, (_, i) => `||ads${i % 5}.example.net^$domain=youtube.com`).join('\n');
  assert.equal(parse(body).network.length, 5);
  assert.equal(parseFilterList(`${HEADER}${body}`, { maxNetwork: 3 }).network.length, 3);
});

test('list validation accepts real headers and rejects other payloads', () => {
  assert.doesNotThrow(() => validateListText(HEADER));
  assert.throws(() => validateListText('<!DOCTYPE html><html>' + 'x'.repeat(300)));
  assert.throws(() => validateListText('x'.repeat(300)));
  assert.throws(() => validateListText(''));
  assert.throws(() => validateListText(`${HEADER}\u0000`));
});
