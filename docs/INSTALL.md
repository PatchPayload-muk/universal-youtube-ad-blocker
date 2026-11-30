# Installation

Build output is written to `dist/chrome` and `dist/firefox`. Prebuilt archives are in `release/`.

## Chrome

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Select **Load unpacked** and choose the `dist/chrome` directory.

## Microsoft Edge, Brave, Opera

These browsers load the Chromium build. See [BROWSERS.md](BROWSERS.md) for the page address in each browser.

## Firefox

Temporary installation, for development:

1. Open `about:debugging#/runtime/this-firefox`.
2. Select **Load Temporary Add-on**.
3. Choose `dist/firefox/manifest.json`.

The add-on is removed when Firefox closes. A permanent installation requires signing through addons.mozilla.org; the archive `release/universal-youtube-ad-blocker-firefox-1.0.0.zip` can be submitted for that purpose. Firefox may ask for site access on first run; grant access to YouTube so that the request counter and content scripts operate.

## Building from source

```
npm run release
```

The command runs the tests, builds both targets, validates them and writes the archives to `release/`.

## Filter lists

Filter lists are disabled by default. Enable them from the popup or the settings page; the first download starts immediately and lists refresh once a day afterwards.
