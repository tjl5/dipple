Build Dipple, the piano visualiser described in this repo.

Setup first: check that Node 20 or newer and Git are installed, and if either is missing, tell me what to install and stop. If this folder isn't a git repo yet, set one up on a main branch and commit the starter files. Then run `npm install`, `npx playwright install chromium` and `npm test`.

Read CLAUDE.md and docs/spec.md, open every image in reference/, and read reference/motion.py and reference/look.py.

Work in this order, and don't move on until each stage works:

1. Grain and pool: the living sand pool in WebGL2 with soft rings, rounded spikes, feathered edges and faded zones between spikes. Write scripts/shot.mjs, take screenshots, and keep adjusting until they match the references side by side.
2. Motion: soft droplet ripples, spring morphing between chords, colour spreading from the centre, and expression, so the same chord played softly and hard looks clearly different.
3. Input and sound: MacBook keyboard, MIDI, mouse and touch, with sound starting straight from the event handler.
4. Grain text: the gold and bronze Dipple loading screen with its D7, the changing prompts, the wait for a key, and the sink into the pool. Then the chord names and the faint outlined piano.
5. Finish: fading controls, phone layout, reduced motion, automatic grain count, error states.

Use site/src/color.js for every colour. Commit after each stage and show me the running site. Make sensible choices yourself on anything the spec leaves open and tell me about them at the end. Don't push or publish until I say so.

When you're done, tell me how to open it in Chrome on my Mac, what you checked with screenshots, and what I need to test myself with the MacBook keyboard and with my MIDI keyboard, including how the delay feels.
