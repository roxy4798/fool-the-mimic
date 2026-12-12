# Fool the Mimic!

**A mirror-moth is studying your habits right now. Grab the stars. Break your patterns.**

An original 75-second arcade / party game for one or two players, made for the
Chroma Awards Season 2, Game Division — Arcade & Party. It runs in any modern
browser, with no download, no install and no account — and no external
network calls beyond loading its own three files.

## The idea in five seconds

You are **Pip the fox**. Confetti stars appear around a carnival ring. So does
**the Mimic** — a moth in a mirror mask that does not chase the nearest star.
It chases the star it believes **you** are about to take.

Its guess is public: a dashed ring, an eye tag, and a confidence percentage it
has to live with — calibrated against its own track record, so a moth that
keeps being wrong about you has to say so. Take a different star and you score
a **FOOLED!** bonus while it sits down dizzy, but every fool also piles a
growing **spotlight pot** onto the guessed star. Avoid the ring forever and
you leave the money on the table (or the moth banks it); race straight at the
star it is guarding and you can snatch the pot. Be predictable and its
confidence — and its speed — will be waiting for you.

The Mimic learns from you, live, and shows its working in the brain panel
beside the ring: where you go lately (the heatmap is the scorer's own
decayed transition table, summarised by destination — not a lifetime tally),
whether you always take the nearest
star (or always the second-nearest), your favourite colour, your left/right
drift, your gold rush. It also forgets slowly — old habits fade a little with
every choice, so changing how you play really does change its mind. It remembers you between rounds — on your device only —
and the title screen will happily make it forget you.

## How to play

| | Solo | Two players, same keyboard |
|---|---|---|
| Move | `WASD`, arrow keys, or hold & drag | Pip: `WASD` · The Mimic: arrow keys |
| Dash | `SPACE` (or the DASH button on touch) | Pip: `SPACE` · The Mimic: `ENTER` |
| Pause | `P` or `Esc` | `P` or `Esc` |
| Restart | `R` | `R` |
| Mute | `M` | `M` |

- **Stars** are 100 points, **gold stars** 300, multiplied by your combo
  (up to ×4 — keep collecting within 3.4 seconds to hold the chain).
- **Fooling the Mimic** pays +50, leaves it briefly dizzy in solo, and adds
  250 to the spotlight pot on its next guess (up to 1,000; the tag shows the
  price). Take the guessed star to snatch the pot. If the Mimic reaches its
  guess first, it steals the star, wipes the pot and halves your combo. You
  get a beat to snatch the star back while its red ring fills — a shorter
  beat when it is justifiably sure of you, and a confident Mimic dashes.
- **Party poppers** telegraph a dashed circle, then blow everyone across the
  ring. Shouldering the moth off its guess is entirely legal.
- The last 15 seconds are the **Final Frenzy**: double points, a fourth star,
  and a Mimic that is done being polite.
- In two-player mode a human wears the mirror mask, and the model keeps
  whispering its guess: beat Pip to the dashed ring to claim the pot with a
  **READ YOU!** bonus. The human Mimic is never made dizzy, and stars spawn
  even-handedly between the two players.

Accessibility: a "Calm flashes" option (on by default if your system asks for
reduced motion), high-contrast print colours, big type, pause anywhere,
keyboard, mouse and touch, and a portrait layout for phones.

## Run it locally

No build step, no dependencies. Either open `index.html` directly, or:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

Three files: `index.html`, `style.css`, `game.js` — about 114 KB in total,
zero external assets, and no external requests beyond those three files. All art is drawn procedurally on
a 2D canvas; all music and sound is synthesised with WebAudio.

## The AI, honestly

Two kinds, both disclosed in full in [AI-DISCLOSURE.md](AI-DISCLOSURE.md):

1. **The game was designed and built with Muse Spark** (Meta's Muse AI
   agent) under the entrant's direction — concept, code, procedural art,
   original music, text, testing and the gameplay recording.
2. **The Mimic itself** is a small on-device learning model in plain
   JavaScript (normal play is randomly seeded and its scoring has a tiny
   noise term, so it is not claimed to be deterministic), trained live on
   your choices and stored only in your browser's `localStorage`. Its
   confidence is shrunk toward chance when it has little data and calibrated
   against its own past guesses. It is not a language model and nothing
   leaves your device.

## Credits

Concept, code, art, music and words: made with Muse Spark (Muse, Meta),
directed and submitted by the entrant. No third-party assets, libraries,
fonts, samples or intellectual property. Pip and the Mimic are original
characters; any resemblance to a fox you know is the Mimic's doing.
