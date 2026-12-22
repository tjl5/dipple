# Dipple

A sand-and-ripples piano visualiser that runs in the browser.

## Build it with Claude Code
Open this folder in the Code tab of the Claude desktop app and paste everything in `PROMPT.md`. You need Node 20 or newer and Git.

## Run it
`npm run dev`, then open http://localhost:5173 in Chrome.

## Publish it
1. Create an empty GitHub repository.
2. In its Settings, under Pages, set Source to "GitHub Actions".
3. Push this folder to the `main` branch. Every later push publishes again.

## Fonts
The site loads Satoshi from Fontshare. Don't add Satoshi files to a public repository.
To redraw the reference images in Satoshi, put `Satoshi-Medium.otf` in `reference/fonts/`; Git ignores it.
`reference/fonts/texgyreheros-regular.otf` is TeX Gyre Heros, under the GUST Font License.
