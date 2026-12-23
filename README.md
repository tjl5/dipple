# Dipple

**A pool of sand that ripples and changes shape with the music you play.**

### [▶ Play it now](https://tjl5.github.io/dipple/)

Works best in Chrome or Edge on a computer. No piano needed: your laptop's keyboard will do.

![The Dipple loading screen: a gold and bronze logo made of moving sand](docs/images/waiting.jpg)

## Start here

1. **Open it.** The logo gathers out of loose sand and waits for you, with a few hints underneath.
2. **Press any key, click or tap.** Your first note sinks the logo and opens the pool. The harder you play it, the faster it sinks.
3. **Hold three notes together.** Try `A`, `D` and `G` for a C major chord, and watch the round pool grow three spikes.

Turn your sound on. Dipple has its own soft electric piano.

## How to play

### Computer keyboard

The keys are laid out like a piano: the middle row is the white notes and the row above is the black ones.

```
  W  E     T  Y  U     O  P
 A  S  D  F  G  H  J  K  L  ;  '
 C  D  E  F  G  A  B  C  D  E  F
```

| Key | What it does |
|---|---|
| `Z` / `X` | Move down / up an octave |
| Hold `Space` | Sustain, like a piano pedal |

### MIDI keyboard

Plug it in, open Dipple in Chrome or Edge, and allow MIDI when the browser asks. It follows how hard you press each key and your sustain pedal, and you can plug in or unplug while it's running. If your piano makes its own sound, mute Dipple with the speaker button.

### Mouse or touch

Play the piano along the bottom. Slide across the keys, or use several fingers at once on a touch screen.

## Things to try

![A Cm9 chord as a five-pointed star, pink in the middle and blue at the tips](docs/images/chord.jpg)

- **Count the spikes.** Three different notes make three spikes, four make four, and so on. One or two notes stay round.
- **Play the same chord softly, then hard.** Soft is small and dim. Hard is bright, with long spikes and bigger waves. A MIDI keyboard shows this best; on a computer keyboard, playing faster counts as playing harder.
- **Find new colours.** There is no list of chord colours. Each one is worked out from the notes you hold, starts in the middle and spreads outwards.
- **Change chords quickly.** One shape melts into the next, and the colours layer on top of each other.
- **Go low, then high.** Low notes make wide, slow ripples on the left. High notes make tight, fine ones on the right.
- **Play short notes, then smooth ones.** Short notes flick and vanish. Overlapping notes flow together, and the pedal makes everything linger.
- **Read the chord.** Its name gathers in the top left, from a plain `C` to `Bm11`, then blows away when you let go.
- **Look closely.** Nothing is ever still. Every grain drifts, fades and is reborn somewhere else.

![Changing from C to E7: the shape and colours halfway between the two chords](docs/images/morph.jpg)

## The buttons

They sit at the top right and fade away while you play. Move the mouse to bring them back.

- **Connect MIDI** shows whether a MIDI keyboard is connected
- **Speaker** mutes Dipple, and it remembers your choice
- **Square with an arrow** pops Dipple out into its own window (Chrome and Edge on a computer)
- **Corners** go full screen
- **The faint heart** never leaves. It takes on the colours of whatever you play. Click it 🤍

## Keep it floating

Click the pop-out button and Dipple moves into a small window that stays above your other apps, with no tabs around it. Drag it anywhere and resize it. Everything still works in there.

- **MIDI** keeps playing while you use other apps. Allow MIDI first, because the browser asks in the tab.
- **The computer keyboard** plays while the floating window is selected, so click it first.
- **Keep the original tab open.** You can leave it in the background, but closing it closes the window too.
- **To put it back,** click the button again or close the window.

## If something isn't right

- **No sound?** Click or press a key once, because browsers keep pages silent until you do. Then check the speaker button.
- **It feels late?** Use wired headphones or the built-in speakers. Bluetooth adds a delay.
- **No MIDI?** Safari doesn't support it, so use Chrome or Edge. If you refused permission, allow it from the icon beside the address and reload.
- **Some chords miss a note?** Many computer keyboards can't register certain keys together. Try other keys, or a MIDI keyboard.
- **Prefer less movement?** Dipple follows your system's reduced motion setting, with gentler ripples and slower changes.

## Run it yourself

You need Node 20 or newer. There is nothing to build.

```bash
npm run dev
```

Then open http://localhost:5173. Add `?stats` to the address to see frame rate, grain count and delay.

<details>
<summary>For developers</summary>

Plain ES modules and WebGL2 in `site/`, with no runtime dependencies. Run `npm install` and `npx playwright install chromium` before the browser scripts.

- `npm test`: unit tests
- `node scripts/shot.mjs [name ...]`: screenshots in `shots/`
- `node scripts/check.mjs [part ...]`: checks the page in a real browser
- `node scripts/live.mjs`: measures the time from key to sound
- `node scripts/bench.mjs`: GPU cost of a frame

Every push to `main` publishes the site through GitHub Pages.

**Fonts:** the site loads Satoshi from Fontshare. Its licence doesn't allow hosting the files publicly, so don't add them here. `reference/fonts/texgyreheros-regular.otf` is TeX Gyre Heros, under the GUST Font License.

</details>

---

Vibe coded by Alhasan
