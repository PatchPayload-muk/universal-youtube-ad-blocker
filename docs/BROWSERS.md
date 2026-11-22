# Edge, Brave and Opera

All three are Chromium-based and use the Chrome build (`dist/chrome` or `release/universal-youtube-ad-blocker-chrome-1.0.0.zip`). The build declares Chromium 111 as the minimum version; confirm that the installed browser is at that level or newer.

| Browser | Extensions page | Load steps |
| --- | --- | --- |
| Microsoft Edge | `edge://extensions` | Enable **Developer mode**, select **Load unpacked**, choose `dist/chrome` |
| Brave | `brave://extensions` | Enable **Developer mode**, select **Load unpacked**, choose `dist/chrome` |
| Opera | `opera://extensions` | Enable **Developer mode**, select **Load unpacked**, choose `dist/chrome` |

## Notes

- **Brave.** Brave Shields blocks advertising independently of this extension. Request counts and hidden-element counts may be lower because Shields can act on a request first. Shields can be set to **Allow all ads** for YouTube when the extension is evaluated on its own.
- **Opera.** Opera's built-in ad blocker has the same effect on counters. Disable it for YouTube when evaluating the extension on its own.
- **Edge.** Edge may display a warning for extensions that are not installed from its store. This applies to unpacked installs.
- Other installed ad blockers act on the same requests. The blocked-request counter counts any request terminated by an extension that matches an advertising path, so it can include blocks performed by another extension.

These browsers have not been tested individually; the build is shared with Chrome.
