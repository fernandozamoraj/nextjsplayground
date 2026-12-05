# Changelog

## DesktopBeats page 1.1.0 — 2026-12-05
- `public/desktop-beats/` updated to app v0.13.0: a floating mini player (Play, Rec, Loop, clock)
  appears at the bottom when the app's top buttons scroll out of view.

## DesktopBeats page 1.0.0 — 2026-12-05
- New `/desktopBeats` (`pages/desktopBeats.js`): DesktopBeats, a keyboard beat maker (drums, bass and
  melody layers on a 1-minute timeline, loops, WAV export), in a full-width iframe, with an
  "Open full screen" button (best on phones) and a keys table.
- The app's files are in `public/desktop-beats/` (app v0.12.1). They are copied from
  `fzcode/src/desktop-beats` by its `publish-to-site.sh`; edit them there, not here.
- Home page tile with a screenshot (`public/images/desktop-beats.png`).

## Chongie touch page 1.0.0 — 2026-11-17
- New `/chongieMobile` (`pages/chongieMobile.js`, `styles/ChongieMobile.module.css`): the Chongie
  SNES demo with an on-screen pad under the game: D-pad (slide between directions, diagonals),
  A = jump, B = catch/throw, SELECT, START. Several fingers at once; light haptic tick on Android.
  Sideways phone: D-pad left of the game, A/B right of it. No site header on this page.
  Version shown top right ("touch v1.0.0").
- `public/chongie/play.html?touch=1` turns off EmulatorJS's own overlay pad (it covered the
  whole picture on phones). Plain `play.html` is unchanged.
- `/chongie` links to the touch page.
- `_app.js`: a page can set `Page.hideHeader = true` to skip the site header.
