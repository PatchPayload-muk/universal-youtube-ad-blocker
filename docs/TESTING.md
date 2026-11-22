# Testing

## Status summary

| Area | Status |
| --- | --- |
| Unit tests (parser, rule builder, settings, payload filter) | 24 of 24 passing |
| Build and manifest validation, Chrome and Firefox | Passing |
| Syntax check of every script | Passing |
| Live testing on YouTube in a browser | **Not performed** |
| Advertisement blocking effectiveness | **Not measured** |

No browser session was available while the extension was written. Nothing in this document claims that a particular advertisement was blocked or displayed. The manual matrix below is the procedure for producing those results, and every outcome is recorded as not executed until it has been run.

## Automated checks

Run with `npm test`, `npm run build` and `npm run validate`.

| Suite | Covers |
| --- | --- |
| `tests/parser.test.mjs` | Scoping to YouTube, rejection of generic, exception, scriptlet and procedural rules, option mapping, protected hosts and paths, deduplication and limits, list header validation |
| `tests/rules.test.mjs` | Dynamic rule generation and re-validation, bundled rules are scoped and avoid essential traffic, settings normalisation, update shrink guard |
| `tests/response-filter.test.mjs` | Removal of `adPlacements`, `playerAds` and `adSlots` through `JSON.parse`, the initial player response and `fetch`; pass-through of unrelated payloads and failed responses; behaviour when disabled |

`scripts/validate.mjs` confirms that every file referenced by each manifest exists, that rule identifiers are unique, that static rules are scoped to initiators, and that no rule targets playback hosts.

The content script, popup, options page and background worker are not covered by automated tests because they require a browser DOM and the extension APIs.

## Manual test matrix

Environment: Chrome 111 or later and Firefox 128 or later, a clean profile, no other ad blockers, and the browser's built-in ad blocking disabled for YouTube. Record the browser version and the date for every run.

| # | Scenario | Expected behaviour | Chrome | Firefox |
| --- | --- | --- | --- | --- |
| 1 | Homepage | No feed ad slots or masthead ads; thumbnails, titles and recommendations unaffected | Not executed | Not executed |
| 2 | Normal video playback | Video, audio, captions, quality selection, seeking, comments and recommendations work | Not executed | Not executed |
| 3 | Pre-roll | Video starts without an ad, or the ad remains and the outcome is recorded | Not executed | Not executed |
| 4 | Mid-roll | Playback continues through the usual mid-roll points | Not executed | Not executed |
| 5 | Post-roll | Playback ends without a trailing ad | Not executed | Not executed |
| 6 | Shorts | Scrolling through Shorts shows no sponsored items; swiping and playback are unaffected | Not executed | Not executed |
| 7 | Navigation | Moving between home, watch, search and channel pages keeps filtering active without reload | Not executed | Not executed |
| 8 | Browser restart | Protection state, statistics, enabled lists and rulesets persist | Not executed | Not executed |
| 9 | Filter-list update | Enabling a list downloads it; counts appear; a failed download shows an error and keeps previous data | Not executed | Not executed |
| 10 | Extension disabled | With protection off, no rules apply, no elements are hidden, and the badge reads OFF | Not executed | Not executed |

### Additional checks

- Disable a single static rule and a single cosmetic selector from the settings page and confirm that the behaviour changes.
- Confirm that disabling cosmetic filtering restores previously hidden elements.
- Confirm that the request counter increases when ad requests are terminated, and note whether it increases for requests blocked by another extension.
- Open the browser's extension error log during the run and record any errors.

## Advertisement outcome report

| Advertisement type | Blocked | Not blocked | Evidence |
| --- | --- | --- | --- |
| Pre-roll video | Not measured | Not measured | |
| Mid-roll video | Not measured | Not measured | |
| Post-roll video | Not measured | Not measured | |
| Overlay banner | Not measured | Not measured | |
| Home feed ad slot | Not measured | Not measured | |
| Masthead | Not measured | Not measured | |
| Companion / sidebar | Not measured | Not measured | |
| Shorts sponsored item | Not measured | Not measured | |
