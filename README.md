# Universal YouTube Ad Blocker

A Manifest V3 extension that removes YouTube advertising before it reaches the page. It combines declarative network blocking, removal of ad placement data from player responses, and cosmetic filtering of ad containers. It does not click or automate the Skip button.

## Architecture

| Layer | Mechanism | Location |
| --- | --- | --- |
| Network filtering | `declarativeNetRequest` static rulesets plus dynamic rules built from enabled filter lists | `src/shared/rules/`, `src/shared/lib/rules.js` |
| Ad payload removal | Page-context filter that strips `adPlacements`, `playerAds` and `adSlots` from player responses | `src/shared/inject/player-response.js` |
| Cosmetic filtering | One style rule per selector, applied by a content script | `src/shared/content/cosmetic.js` |
| Dynamic monitoring | `MutationObserver` with batched scans, YouTube navigation events, and re-validation of hidden elements | `src/shared/content/cosmetic.js` |
| Filter management | Download, validation, parsing and storage of public filter lists | `src/shared/lib/lists.js`, `src/shared/lib/filter-parser.js` |

YouTube delivers most video advertising inside the same responses and streams as regular content, so network rules alone cannot remove it. The payload filter addresses that case; the network rules cover the separate ad-serving hosts and tracking endpoints that remain.

### Safeguards

- No downloaded content is executed. Filter lists are parsed into data and stored locally.
- Only rules explicitly scoped to YouTube are imported from filter lists. Generic rules, exceptions, scriptlets and procedural selectors are discarded.
- Patterns that target playback, imagery or authentication hosts and paths are rejected at import and again when rules are applied.
- Downloads are limited to HTTPS, a fixed host list, a size cap and a 30 second timeout. Responses must carry a recognisable filter-list header, and an update that removes most existing rules is rejected.
- Messages are accepted only from the extension's own pages and from YouTube frames, and each message type is restricted to its expected sender.
- The extension does not read browsing history and sends no user data anywhere. The only outbound requests are filter-list downloads, and only for lists the user enables.

### Permissions

| Permission | Purpose |
| --- | --- |
| `storage` | Settings, filter data and statistics |
| `declarativeNetRequest` | Network blocking rules |
| `webRequest` | Observing blocked requests for the counter (observation only) |
| `alarms` | Daily filter-list refresh |
| Host access: YouTube, two ad hosts, three list hosts | Content scripts, counter, list download |

## Browser support

| Browser | Build | Minimum version |
| --- | --- | --- |
| Google Chrome | `dist/chrome` | 111 |
| Microsoft Edge | `dist/chrome` | 111 (Chromium) |
| Brave | `dist/chrome` | Chromium 111 equivalent |
| Opera | `dist/chrome` | Chromium 111 equivalent |
| Mozilla Firefox | `dist/firefox` | 128 |

Only the Chrome and Firefox builds exist as separate packages. Edge, Brave and Opera run the Chromium build; see [docs/BROWSERS.md](docs/BROWSERS.md).

## Loading the extension

The repository contains ready-to-load builds. Select `dist/chrome` in Chrome, Edge, Brave or Opera (Load unpacked), or `dist/firefox/manifest.json` in Firefox (Load Temporary Add-on). Details are in [docs/INSTALL.md](docs/INSTALL.md).

## Development

Requires Node.js 20.15 or later. There are no runtime or development dependencies.

```
npm run icons      # regenerate icon PNGs
npm test           # unit tests
npm run build      # assemble dist/chrome and dist/firefox
npm run validate   # check manifests, referenced files and static rules
npm run package    # write release/*.zip
npm run release    # all of the above, in order
```

## Documentation

- [Installation](docs/INSTALL.md)
- [Browser notes: Edge, Brave, Opera](docs/BROWSERS.md)
- [Testing](docs/TESTING.md)
- [Known limitations](docs/LIMITATIONS.md)

## License

MIT. See [LICENSE](LICENSE).
