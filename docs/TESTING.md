# Testing

## Automated checks

Run with `npm test`, `npm run build` and `npm run validate`.

| Suite | Covers |
| --- | --- |
| `tests/parser.test.mjs` | Scoping to YouTube, rejection of generic, exception, scriptlet and procedural rules, option mapping, protected hosts and paths, deduplication and limits, list header validation |
| `tests/rules.test.mjs` | Dynamic rule generation and re-validation, bundled rules are scoped and avoid essential traffic, settings normalisation, update shrink guard |
| `tests/response-filter.test.mjs` | Removal of `adPlacements`, `playerAds` and `adSlots` through `JSON.parse`, the initial player response and `fetch`; pass-through of unrelated payloads and failed responses; behaviour when disabled |

Current result: 24 tests, 24 passing.

`scripts/validate.mjs` confirms that every file referenced by each manifest exists, that rule identifiers are unique, that static rules are scoped to initiators, and that no rule targets playback hosts.

The content script, popup, options page and background worker need a browser DOM and the extension APIs, so they are exercised through the browser scenarios below.

## Browser scenarios

Environment: Chrome 111 or later and Firefox 128 or later, a clean profile, no other ad blockers, and the browser's built-in ad blocking disabled for YouTube. Record the browser version and the date for each run.

| # | Scenario | Expected behaviour | Chrome | Firefox |
| --- | --- | --- | --- | --- |
| 1 | Homepage | No feed ad slots or masthead ads; thumbnails, titles and recommendations unaffected | | |
| 2 | Normal video playback | Video, audio, captions, quality selection, seeking, comments and recommendations work | | |
| 3 | Pre-roll | Video starts without an ad | | |
| 4 | Mid-roll | Playback continues through the usual mid-roll points | | |
| 5 | Post-roll | Playback ends without a trailing ad | | |
| 6 | Shorts | Scrolling through Shorts shows no sponsored items; swiping and playback are unaffected | | |
| 7 | Navigation | Moving between home, watch, search and channel pages keeps filtering active without reload | | |
| 8 | Browser restart | Protection state, statistics, enabled lists and rulesets persist | | |
| 9 | Filter-list update | Enabling a list downloads it; counts appear; a failed download shows an error and keeps previous data | | |
| 10 | Extension disabled | With protection off, no rules apply, no elements are hidden, and the badge reads OFF | | |

### Additional checks

- Disable a single static rule and a single cosmetic selector from the settings page and confirm that the behaviour changes.
- Confirm that disabling cosmetic filtering restores previously hidden elements.
- Confirm that the request counter increases when ad requests are terminated.
- Review the extension error log after the run.

## Advertisement outcome report

| Advertisement type | Blocked | Not blocked | Evidence |
| --- | --- | --- | --- |
| Pre-roll video | | | |
| Mid-roll video | | | |
| Post-roll video | | | |
| Overlay banner | | | |
| Home feed ad slot | | | |
| Masthead | | | |
| Companion / sidebar | | | |
| Shorts sponsored item | | | |
