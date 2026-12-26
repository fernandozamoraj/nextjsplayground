# Decisions

Newest first.

## 2026-12-26 — Flash Cards: static app in an iframe
- Same pattern as DesktopBeats: `public/flash-cards/index.html` shown by `pages/flashCards.js`.
  The source lives in this repo. Emoji, inline SVG and browser speech mean no asset files.

## 2026-12-05 — DesktopBeats: plain static app in an iframe, source kept in fzcode
- **Context:** DesktopBeats is a vanilla HTML/JS/Web Audio app (no build) that lives in
  `fzcode/src/desktop-beats` with its own versions and docs.
- **Decision:** copy its five runtime files into `public/desktop-beats/` and show them in an iframe
  on `/desktopBeats`, like Chongie. A React port would be a rewrite with nothing gained; the iframe
  keeps its keyboard handling and audio isolated, and leaving the page stops it cleanly.
- **One source:** `publish-to-site.sh` in fzcode does the copy, so the site's copy is never edited by
  hand. Beats autosave per origin, so the site and the local file keep separate autosaves (Download /
  Upload moves beats between them).

## 2026-11-17 — Chongie touch controls: our own pad, driven through simulateInput
- **Context:** on phones EmulatorJS 4.2.3 draws its virtual pad on top of the game, hiding it.
- **Decision:** a separate page (`/chongieMobile`) draws a SNES pad below the game and presses
  buttons with `EJS_emulator.gameManager.simulateInput(0, retropadId, 1|0)` on the same-origin
  iframe; `play.html?touch=1` sets `EJS_defaultOptions["virtual-gamepad"] = "disabled"`.
  Faking keyboard events was the alternative, but EmulatorJS reads `keyCode`, which synthetic
  events can't set reliably, and remapped keys would break it.
- **Only the A/B/SELECT/START/D-pad buttons:** Chongie doesn't use X, Y, L or R.
- **Styles in a CSS module**, not `<style jsx>`: the repo's eslint config flags `jsx`/`global`
  as unknown props, and `next build` fails on lint errors.
