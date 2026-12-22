# Dipple

A sand-and-ripples piano visualiser that runs in the browser.

## Build it with Claude Code
Open this folder in the Code tab of the Claude desktop app and paste everything in `PROMPT.md`. You need Node 20 or newer and Git.

## Run it
`npm run dev`, then open http://localhost:5173 in Chrome.

Keys: `A W S E D F T G Y H U J K O L P ; '` play from C, `Z` / `X` change octave, `Space` sustains.
Add `?stats` to the address to see frame rate, grain count and delay.

## Check it
- `npm test`: unit tests
- `node scripts/shot.mjs [name ...]`: screenshots in `shots/`
- `node scripts/check.mjs`: moving grain, odd setups, simulated MIDI and phone sizes in a real browser
- `node scripts/live.mjs`: plays the page with real key events and measures key to sound
- `node scripts/bench.mjs`: GPU cost of a frame

## Publish it
1. Create an empty GitHub repository.
2. In its Settings, under Pages, set Source to "GitHub Actions".
3. Push this folder to the `main` branch. Every later push publishes again.

## Fonts
The site loads Satoshi from Fontshare. Don't add Satoshi files to a public repository.
To redraw the reference images in Satoshi, put `Satoshi-Medium.otf` in `reference/fonts/`; Git ignores it.
`reference/fonts/texgyreheros-regular.otf` is TeX Gyre Heros, under the GUST Font License.
