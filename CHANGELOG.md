# Changelog

## Shooter page 1.0.1 — 2026-12-26
- Fixed: the first shot froze the game (no movement or effects, shots still audible) because
  `_drawMuzzleFlash` was missing. Restored it.
- Fixed: the render loop now passes the frame time, so reload, grenades, orbs and spinning bottles work.
- Version shown in the Controls box.

## Flash Cards page 1.0.0 — 2026-12-26
- New `/flashCards` page and home tile. App v1.0.0 in `public/flash-cards/`: 12 fruits, 10 shapes,
  previous/next, flip, spoken word.

## DesktopBeats page 1.11.0 — 2026-12-05
- `public/desktop-beats/` updated to app v0.24.0: Ramonayba gets a full accordion melody that leads the mix.

## DesktopBeats page 1.10.0 — 2026-12-05
- `public/desktop-beats/` updated to app v0.23.0: a new accordion sound (reeds instead of a synth pad).

## DesktopBeats page 1.9.0 — 2026-12-05
- `public/desktop-beats/` updated to app v0.22.0: a new Ramonayba starter beat, an old-school norteño
  ranchera waltz.

## DesktopBeats page 1.8.0 — 2026-12-05
- `public/desktop-beats/` updated to app v0.21.0: a volume slider on every layer.

## DesktopBeats page 1.7.0 — 2026-12-05
- `public/desktop-beats/` updated to app v0.20.0: change the instrument of a layer (⋯ menu) or of
  selected notes, keeping every note.

## DesktopBeats page 1.6.0 — 2026-12-05
- `public/desktop-beats/` updated to app v0.19.0: first-time visitors get the Itis Boombap beat already
  loaded and looping, so they can press Play straight away.

## DesktopBeats page 1.5.0 — 2026-12-05
- `public/desktop-beats/` updated to app v0.18.0: new 20-second "Itis Boombap" starter beat
  (early-80s drum-machine style, with a piano riff) that loads already looping.

## DesktopBeats page 1.4.0 — 2026-12-05
- `public/desktop-beats/` updated to app v0.16.0: Tap tempo (button or K) and 🎯 Fit to the beat, which
  works out the tempo you played at and lines your hits up for a seamless loop.

## DesktopBeats page 1.3.0 — 2026-12-05
- `public/desktop-beats/` updated to app v0.15.0: hold a key or pad for a long note, and drag the end
  of a note's bar to stretch it.

## DesktopBeats page 1.2.0 — 2026-12-05
- `public/desktop-beats/` updated to app v0.14.0: decluttered layout (☰ Menu, selection bar on demand,
  instrument dropdowns, no help text on the page) and 30-second beats.
- Page text says 30-second timeline and points to ☰ Menu → Tutorial.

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
