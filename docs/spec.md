# Dipple spec

## References
| File | Shows |
|---|---|
| `reference/waiting-screen.png` | logo and prompt while waiting for a key |
| `reference/motion-frames.png` | the whole opening, then one chord played softly and hard, with times |
| `reference/motion.py` | the maths for all motion: living grain, soft ripples, sinking, expression |
| `reference/full-screen.png`, `four-chords.png` | shape, feathering and colour of chords |
| `reference/look.py` | the maths for shape, feathering and faded valleys |

Where the ripples differ, `motion.py` wins: it is softer than the chord stills.
The references use a Helvetica lookalike. The real font is Satoshi.

## Font
Satoshi Medium (500), loaded from Fontshare's stylesheet (already in `index.html`), then `local("Satoshi Medium")`, then Helvetica Neue,
Helvetica, Arial. Grain text is sampled from a canvas, so wait for `document.fonts.load('500 200px Satoshi')` first, for at most 1.5 s,
then go on with the fallback. Never hold up the visitor for the font.

## Living grain (applies to everything)
- Each grain has a short life (about 0.5 to 1.7 s): it fades in, drifts along a slow swirling current, fades out, and is reborn at another point of
  the same shape. There is never a frozen frame.
- About 10% of grains stray outside the shape. Edges stay fuzzy, while words stay readable.
- Port `Live` and `flow` from `motion.py`.

## Loading screen
1. **Gather.** From black, loose grains drift in and form the logo in about 1.5 s.
2. **Logo.** The word Dipple, with a small raised 7 after the D, so it starts like the chord symbol D7. Gold at the D, fading to bronze at the
   last letter (`metalColor`), with a slow shimmer passing through. Soft, wide ripples keep crossing it.
3. **Wait.** It floats until the visitor plays. There is no timeout.
4. **Prompt.** Below the logo, small grain text in the same gold to bronze. Show one for about 3 to 4 s, let it blow away to the right, then gather the next.
   Random order, never the same one twice in a row, and a different first one on each visit. Starting list:
   - Go on, play something
   - The pond is a little too quiet
   - We're waiting for you
   - Any key will do, really
   - Pick a note, any note
   - Don't be shy
   - Your keys miss you

   On touch screens replace "key" and "keys" lines with ones about tapping.
5. **Sink.** The first key, click, tap or MIDI note plays as a real note and is the droplet that sinks the logo. The prompt blows away; a ripple crosses the
   letters; the logo falls away from the viewer, twisting, shrinking and darkening, as if sinking into an abyss. Harder playing sinks it faster.
6. **Open.** Where it vanishes, the pool's rings spread out in gold and bronze, and the piano outline fades in. About 3 s in all. Anything played
   during this already sounds and already shapes the pool.

## The pool
- Near-black background (about `#070708`). One pool of fine grains in the centre, seen flat from above.
- At rest: round, dim, gold to bronze, breathing slowly.
- Concentric rings, round in the centre, taking on the chord's shape towards the edge. Rings wobble organically and are never perfect.
- Feathered edges: the outer rings thin out into loose grains. No outline.
- The low-amplitude zones between spikes fade out. They must never be the brightest part, even though rings bunch up there.

| Played | Result |
|---|---|
| 1 or 2 different notes | round pool |
| 3 or more different notes | that many rounded spikes (`spikeCount`; octave doublings don't add spikes) |
| Each key press | a soft droplet: one travelling wave from its own point (low notes left, high notes right); waves mix gently |
| Released | eases back to the round gold pool in about 2 s |

**Ripples are soft.** Wide, slow, low contrast, easing in and out. Hard playing makes them larger, never jagged or jittery.

**Morphing.** Never interpolate the spike count itself: a fractional count tears the shape at the angle seam. Keep one weight per count (3 to 12),
move each with a critically damped spring, and add the shapes together by weight.

**Colour.** `chordColor()` gives centre hue, signed spread to the edge hue, lightness and chroma, in OKLCH. A new gradient starts at the centre and spreads
outward over about 1 s with a soft front. Keep the last few gradients with their start times so fast changes layer instead of jumping.

## Expression
The visuals follow how the piano is played, not only which notes. Keep these smoothed values and drive everything from them:

| Playing | Effect |
|---|---|
| Harder (energy) | longer spikes, larger pool, brighter and more saturated, larger waves |
| Softer | short spikes, dim, barely moving waves |
| Holding | energy decays slowly like a piano note, so the shape relaxes while held |
| Short, separated notes | small quick ripples that die fast |
| Smooth, overlapping notes | long ripples that flow into each other |
| Fast playing | more movement in the current, still soft |
| Low notes / high notes | wide slow ripples / tight fine ripples |
| Sustain pedal | everything lingers and melts together |

MIDI keyboards use real velocity. Computer keys and touch have none, so estimate it from recent playing: start at about 0.45, raise it with notes per second
and with notes struck together, lower it after pauses, and keep it between 0.25 and 0.9. Put this in its own module with unit tests.

## Chord name
Top left, in living grain, in the chord's gradient. It gathers in about 150 ms, holds while the chord is held, then blows away from the right.
A new chord starts while the old name is still drifting off. If the notes have no chord name, show no text. Single notes show the note name.
Detect at least: maj, min, dim, aug, sus2, sus4, 6, m6, 7, maj7, m7, m7b5, dim7, mMaj7, add9, 9, maj9, m9, 11, m11, 13. Use the bass
note to choose between chords with identical notes (C6 / Am7), and allow a missing fifth in chords of four or more notes.

## Piano
88 keys along the bottom, thin faint outlines only, no labels. Pressed keys glow slightly in the chord's colour. Fewer octaves on phones.

## Input
**MacBook keyboard.** By `event.code`, so it works in any keyboard layout and with Caps Lock on:
- Notes from C, chromatic: `A W S E D F T G Y H U J K O L P ; '`
- `Z` / `X` shift octave, `Space` holds sustain (prevent page scroll)
- Ignore key repeat, and ignore keys while Cmd, Ctrl or Option is held. macOS can drop key-up events while Cmd is down, so release all notes
  when Cmd is pressed, on window blur, and when the tab is hidden.

**MIDI.** Web MIDI: note on/off, velocity, note-on with velocity 0 as note off, sustain pedal (CC64), several devices, plugging in and unplugging while running.
- If MIDI permission was already granted, connect on load. Otherwise ask on the first key press or click, so no permission box covers the loading screen.
- Chrome and Edge are the targets on Mac. If MIDI is unsupported (Safari) or refused, say so briefly; everything else still works.

**Mouse and touch.** Multi-touch on the piano, including sliding across keys.

**Sound permission.** A MIDI note usually doesn't count as a user gesture. If the first note comes from MIDI and audio is still locked, run the visuals anyway and show the
grain prompt "Tap or press any key for sound" until it unlocks.

## Sound
Web Audio with `latencyHint: 'interactive'`. A soft electric-piano voice with light reverb and a mute button, so people using a digital piano's own sound can
turn it off. Avoid `DynamicsCompressorNode` on the main path since it adds look-ahead delay. Limit voices to 32.

## Rendering
- WebGL2, 200k or more grains on a laptop GPU, drawn as points. Compute positions in the vertex shader from each grain's fixed random seed plus time and uniforms.
  Fade grains by comparing their random id with the local density.
- For text, put sampled glyph points in a texture; each rebirth picks a new point from it.
- Pass droplets as a fixed-size uniform array (x, y, start time, strength, width).
- Cap device pixel ratio at 2. Lower the grain count automatically if frames run long. Pause when the tab is hidden. Handle resize and context loss.
- Honour `prefers-reduced-motion`: smaller ripples, slower morphs, and the logo fades instead of twisting.
- Controls (mute, full screen, MIDI status) fade out while playing.
- Give prompts and status messages a visually hidden text copy for screen readers.

## Suggested modules in `site/src/`
`main.js`, `intro.js`, `input.js`, `expression.js`, `audio.js`, `chord.js`, `state.js` (springs, droplets, gradients), `renderer.js`, `text.js`, `piano.js`, `color.js` (done)

## Test hook and screenshots
With `?test` in the URL, expose `window.__piano` with `noteOn(note, velocity)`, `noteOff(note)`, `skipIntro()` and `step(ms)` (advances a manual clock).
`scripts/shot.mjs` uses Playwright to save: the waiting screen, two prompts, three frames of the sink, rest, one soft note, C, Cm9 soft, Cm9 hard, E7, Bm11,
halfway through a C to E7 change, and Cm9 fading after release.

## Done when
1. `npm test` passes, with tests added for chord naming, expression, prompt choice and input edge cases.
2. The waiting screen, the sink and the Cm9 soft and hard screenshots clearly match `reference/`.
3. Frames 100 ms apart always differ, in every state.
4. No console errors, and it works from a subfolder path.
5. It still works without MIDI and without Fontshare.
