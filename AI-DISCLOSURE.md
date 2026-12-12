# AI Disclosure — Fool the Mimic!

An honest, complete account of how artificial intelligence was used in this
entry, for the Chroma Awards Season 2 judges and anyone else who asks.

## The AI tool used to make the game

**Muse Spark** (Meta's Muse personal AI agent) designed and built this game
end to end, working under the direction of the entrant, who set the brief,
the category, the standards and the constraints, and who reviews and submits
the result.

Specifically, the AI agent, under that direction:

- invented the concept and the core mechanic (a rival that publicly predicts
  your next move, and a bonus for proving it wrong);
- wrote all of the code — HTML, CSS and vanilla JavaScript, no engine, no
  libraries, no templates, no copied code;
- drew all of the art **procedurally in code** (canvas 2D paths): Pip the fox,
  the Mimic, the carnival tent, the stars, the UI. No image-generation model,
  no stock art, no sprites, no fonts were downloaded — the game contains zero
  external assets and makes no external requests beyond loading its own
  three files;
- composed the music and sound effects as note data in code and synthesises
  them live with the WebAudio API (an original G-major carnival band). No
  samples, no library music, no AI music service;
- wrote the in-game text, this disclosure and the README;
- tested itself in a real headless Chromium (automated keyboard bot, touch
  emulation, screenshots) and recorded the gameplay video from that browser.

The AI agent did the hands-on making described above, with the entrant
providing direction, constraints, review and the decision to submit. We do
not put a precise percentage on that split, because no such figure was
measured.
No other AI tool, sponsor tool or generative service was used, so no sponsor
Tool Tag is claimed.

## The AI inside the game

The Mimic is a real, if deliberately small, learning system — and it is the
game's central mechanic, not a decoration:

- It is a **small on-device model** written in plain JavaScript: a
  3×3 zone-transition table (where you tend to go from where you are), your
  distance-rank habit (nearest star? second-nearest?), your favourite star
  colour, your left/right drift, and how reliably you chase gold.
- Normal play is randomly seeded and the scoring has a tiny noise term, so
  the model is not claimed to be deterministic. Its displayed confidence is
  shrunk toward chance when it has seen little of you and then calibrated
  against its own track record of past guesses; it is an honest running
  estimate, not a guaranteed probability.
- Its predictive counts **forget slowly** (multiplied by 0.96 per choice, so
  roughly the last 25 choices are in charge). The brain panel shows that
  decayed state — its "where you go lately" heatmap is the scorer's own
  transition table summarised by destination, as percentages, not a lifetime
  tally; only the "choices studied" counter is a lifetime total, and it is
  worded that way. That change came from an offline benchmark against
  synthetic players — not human testers — in which a purely cumulative model
  kept outvoting a player who changed strategy; a drift detector and online
  logistic regression were tested and rejected, the latter partly because its
  confidence stayed high while it was always wrong. No synthetic number is
  claimed as human performance.
- It trains **live, only on your own choices in this browser**. Every guess
  is shown before you move (dashed ring + confidence percentage), so you can
  watch it get better — and punish it for being right about you.
- The model persists in `localStorage` on the player's device, so it
  remembers you between rounds. The title screen says so, and offers
  "Make it forget me", which wipes it.
- It is **not** a language model. There is no server, no API call, no
  telemetry and no data leaving the device. We do not claim otherwise
  anywhere in the game or the submission.

## Originality

Code, art, music, characters, names and text are original to this project.
No third-party franchise, character, brand, logo, footage, likeness or other
intellectual property is used. No third-party SDK or API is used at all.
