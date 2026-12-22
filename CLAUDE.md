# Dipple

A browser piano visualiser: a zero-gravity pool of sand that ripples and morphs with what is played.
Read `docs/spec.md` before writing code, and look at every image in `reference/`.

## Rules
- Static site in `site/`, plain ES modules, WebGL2. No build step and no runtime dependencies.
  The only outside request allowed is the Satoshi stylesheet from Fontshare.
- Relative URLs only: GitHub Pages serves the site from `/<repo>/`.
- Never commit Satoshi font files. Its licence doesn't allow hosting them publicly, and the repo may be public.
- `site/src/color.js` is finished. Use it for every colour; don't replace it with a palette.
- Low delay comes first. MIDI and key handlers start the sound immediately and only queue visual changes.
- Grain is never static and never clean, anywhere: logo, prompts, chord names, pool. Ripples are always soft.
- Do not add: a chord history or progression list, key names on the piano, gravity, hard outlines, preset chord colours.

## Commands
- `npm run dev` serves `site/` at http://localhost:5173
- `npm test` runs the unit tests
- `node scripts/shot.mjs` (to be written, see spec) saves screenshots to `shots/`

## Checking visual work
Take screenshots, open them, and compare them with `reference/`. Port the maths from `reference/motion.py`
and `reference/look.py` rather than guessing. For motion, take several frames 100 ms apart and confirm the grain
differs between them. Headless Chromium renders in software, so never judge frame rate there.
