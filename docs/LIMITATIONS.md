# Known limitations

## Delivery of YouTube advertising

- Video advertising is frequently served from the same hosts and in the same responses as regular content. URL rules cannot separate the two, and the network layer is therefore limited to dedicated ad hosts and ad endpoints.
- Ad payload removal depends on the structure of YouTube's player responses (`adPlacements`, `playerAds`, `adSlots`). It covers the embedded initial response, `JSON.parse`, and `fetch` calls to the player and Shorts endpoints. Responses obtained any other way, including `XMLHttpRequest`, are not rewritten. A change in YouTube's format can stop it from working.
- Advertisements inserted into the media stream itself cannot be removed by any of the layers.
- Cosmetic filtering hides containers. It cannot remove an advertisement that is already playing inside the video element.
- YouTube may respond to blocked advertising with warnings or restrictions on playback. The extension does not attempt to circumvent them.

## YouTube changes

- Element names, endpoint paths and response keys used by the filters follow YouTube's structure at the time of writing. YouTube changes them without notice, and the selectors, rules and payload filter need periodic updates. The maintenance table in the project guide lists where to change each.
- The Shorts selector (`ytd-reel-video-renderer:has(ytd-ad-slot-renderer)`) depends on how YouTube marks sponsored Shorts.

## Counters

- The blocked-request counter is based on `webRequest.onErrorOccurred`. It covers hosts the extension has permission for. Blocks of other hosts imported from filter lists are not counted.
- It counts requests terminated by any extension, not only this one.
- On Firefox the termination error is not specific to blocking. Requests are counted only when they also match an advertising host or path, which reduces but does not remove the chance of over-counting.
- Statistics are written once per second. A short loss is possible if the background worker is stopped between writes.

## Filter lists

- Only a subset of the syntax is supported. Rules must be scoped to YouTube; generic rules, exception rules, scriptlets, procedural selectors, regular expressions and most options are skipped. A large share of the YouTube-specific content in public lists consists of scriptlets and is therefore not imported.
- Lists are rolling downloads and cannot be pinned to a checksum. Validation consists of the HTTPS-only fetch, host allow-list, size limit, header check, rule-level safety checks and the shrink guard.
- Each list contributes at most 2,000 network rules and 500 cosmetic selectors; the combined dynamic rule count is capped at 4,500.

## Browser differences

- Per-rule control of the bundled rulesets requires `declarativeNetRequest.updateStaticRules`. Where the browser does not provide it, the settings page offers ruleset-level control only.
- Firefox requires version 128 or later, and may ask the user to grant site access.
- Edge, Brave and Opera use the Chromium build. Built-in ad blocking in Brave and Opera acts on the same traffic and affects the counters.

## Scope

- `music.youtube.com` and `studio.youtube.com` are excluded.
- Embedded players on other sites are handled inside the player frame; the host page is not modified.
- Mobile browsers are not targeted.
