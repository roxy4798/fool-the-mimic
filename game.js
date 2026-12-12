'use strict';
/* ============================================================================
   FOOL THE MIMIC!  —  a 75-second mind game
   ----------------------------------------------------------------------------
   An original arcade / party game. You are Pip the fox. A mirror-moth called
   the Mimic races you for confetti stars — but it does not chase the nearest
   star. It chases the star it believes YOU are about to take.

   The Mimic's belief is a small, honest, on-device learning model, trained
   live on your own choices and nothing else:
     · a 3x3 zone-transition table (where you tend to go from where you are)
     · how often you simply take the nearest star
     · your favourite star colour, your left/right drift, your gold rush
   Every prediction is shown on screen (dashed ring + confidence) BEFORE you
   move, so the game is about reading the reader: take a different star and
   you score a FOOLED bonus while the Mimic sits down dizzy — but every fool
   also piles a growing spotlight pot onto its next guess, so sooner or
   later the star you are avoiding becomes the star worth racing it for.
   The model is
   stored only in this browser's localStorage, so it remembers you between
   rounds — and the title screen offers "Make it forget me".
   There is no server, no external network call and no language model here.

   Everything you see and hear is procedural and original: canvas art drawn
   in code, music and sound synthesised with WebAudio. Zero dependencies,
   zero external assets. See AI-DISCLOSURE.md for how this game was made.
   ============================================================================ */

/* ---------------- constants ---------------- */
const ROUND_SECONDS = 75;
const FRENZY_AT = 15;                 // final seconds: double points, 4 stars
const INK = '#17252b', PINE = '#123b36', PINE_DEEP = '#0c2a27';
const PAPER = '#f7ebd0', PAPER_WARM = '#f1ddb6';
const CORAL = '#e94f37', CORAL_DARK = '#c73a26';
const MUSTARD = '#f2b705', TEAL = '#15917b', MINT = '#bfe6d8', BERRY = '#b83a6e';
const STAR_COLOURS = [
  { id: 'coral', name: 'CORAL', hex: CORAL,   deep: '#b23220' },
  { id: 'teal',  name: 'TEAL',  hex: TEAL,    deep: '#0d6e5c' },
  { id: 'berry', name: 'BERRY', hex: BERRY,   deep: '#8c2a53' },
];
const GOLD = { id: 'gold', name: 'GOLD', hex: MUSTARD, deep: '#c78d00' };
const DISPLAY = '"Arial Black","Arial Rounded MT Bold","Trebuchet MS","Segoe UI",system-ui,"Noto Sans",sans-serif';
const BODY = '"Trebuchet MS","Segoe UI",system-ui,"Noto Sans","DejaVu Sans",sans-serif';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const TAU = Math.PI * 2;
const choiceWord = n => n === 1 ? 'choice' : 'choices';

/* Seedable RNG (?seed= for tests; normal play is seeded at random). */
const params = new URLSearchParams(location.search);
let rngState = (parseInt(params.get('seed') || '', 10) >>> 0) || (Math.random() * 2 ** 31) >>> 0;
function rng() {
  rngState |= 0; rngState = (rngState + 0x6D2B79F5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rand = (a, b) => a + rng() * (b - a);
const pick = arr => arr[Math.floor(rng() * arr.length)];

/* ---------------- layout ---------------- */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const stage = document.getElementById('stage');
let W = 1280, H = 720, portrait = false;
let ARENA = { x: 28, y: 98, w: 936, h: 594 };
let PANEL = { x: 982, y: 98, w: 270, h: 594 };
let bgGame = null, bgMenu = null;

function resize() {
  const old = { ...ARENA }, wasPortrait = portrait, oldH = H;
  portrait = innerWidth / innerHeight < 0.92;
  if (portrait) {
    /* tall phones get a tall stage, not a letterbox (aspect, capped) */
    W = 760; H = clamp(Math.round(760 * innerHeight / innerWidth), 1180, 1520);
    PANEL = { x: 24, y: H - 316, w: 712, h: 292 };
    ARENA = { x: 24, y: 208, w: 712, h: PANEL.y - 224 };
  } else {
    W = 1280; H = 720;
    ARENA = { x: 28, y: 98, w: 936, h: 594 };
    PANEL = { x: 982, y: 98, w: 270, h: 594 };
  }
  const s = Math.min(innerWidth / W, innerHeight / H);
  stage.style.width = Math.floor(W * s) + 'px';
  stage.style.height = Math.floor(H * s) + 'px';
  stage.style.fontSize = (16 * s) + 'px';
  stage.classList.toggle('portrait', portrait);
  /* cap the TOTAL scale: a 1920x1080 DPR-2 screen does not need a 3840x2160
     canvas plus two full-size background buffers */
  const scale = Math.min(2, s * Math.min(2, window.devicePixelRatio || 1));
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  bgGame = null; bgMenu = null;
  const dash = document.getElementById('dashBtn');
  if (dash) {
    /* arena corner in BOTH orientations: in landscape the stage's right
       edge is the brain panel, and DASH must never sit on the field notes */
    dash.style.bottom = Math.round((H - ARENA.y - ARENA.h + 14) * s) + 'px';
    dash.style.right = Math.round((W - ARENA.x - ARENA.w + 14) * s) + 'px';
  }
  if (typeof player !== 'undefined' && player && (portrait !== wasPortrait || H !== oldH)) {
    /* remap the match by arena fraction, never clamp it into a corner:
       two stars must stay two stars, and the guess must be asked again */
    const move = e => {
      e.x = ARENA.x + clamp((e.x - old.x) / old.w, 0.04, 0.96) * ARENA.w;
      e.y = ARENA.y + clamp((e.y - old.y) / old.h, 0.05, 0.95) * ARENA.h;
    };
    [player, mimic, ...orbs, ...poppers].forEach(move);
    floaters = []; rings = []; ghosts = [];
    if (orbs.length && state !== 'menu' && state !== 'ended') makePrediction();
    updateDashButton();
  }
}
addEventListener('resize', resize);

/* ---------------- the Mimic's memory (local learning model) ---------------- */
const MODEL_KEY = 'fool-the-mimic:model:v1';
const BEST_KEY = 'fool-the-mimic:best:v1';
const SETTINGS_KEY = 'fool-the-mimic:settings:v1';

function freshModel() {
  return {
    samples: 0,      // lifetime choices, for display only (never decayed)
    effSamples: 0,   // decayed effective choices the scorer actually uses
    transitions: Array.from({ length: 9 }, () => Array(9).fill(0)),
    zoneVisits: Array(9).fill(0),
    colourPicks: { coral: 0, teal: 0, berry: 0 },
    nearestPicks: 0,
    rankPicks: [0, 0, 0, 0],   // nearest? second-nearest? it notices
    leftPicks: 0, rightPicks: 0,
    goldOffered: 0, goldPicks: 0,
    lifetimeCorrect: 0, lifetimeResolved: 0,
    calibCorrect: 0, calibSum: 0,   // its own track record, for honest confidence
  };
}
let model = freshModel();
function validModel(m) {
  const num = v => Number.isFinite(v) && v >= 0;
  const arr = (a, n) => Array.isArray(a) && a.length === n && a.every(num);
  return m && typeof m === 'object' && Number.isInteger(m.samples) && m.samples >= 0
    && (m.effSamples == null || num(m.effSamples))
    && Array.isArray(m.transitions) && m.transitions.length === 9 && m.transitions.every(r => arr(r, 9))
    && arr(m.zoneVisits, 9) && m.zoneVisits.every(Number.isInteger) && arr(m.rankPicks, 4)
    && m.colourPicks && STAR_COLOURS.every(c => num(m.colourPicks[c.id]))
    && ['nearestPicks','leftPicks','rightPicks','goldOffered','goldPicks','lifetimeCorrect',
        'lifetimeResolved','calibCorrect','calibSum'].every(k => num(m[k]));
}
try {
  const saved = JSON.parse(localStorage.getItem(MODEL_KEY) || 'null');
  if (validModel(saved)) {
    model = Object.assign(freshModel(), saved);
    if (saved.effSamples == null) model.effSamples = model.samples;  // pre-decay save
  }
} catch (e) { /* private mode, or a damaged save — the Mimic starts innocent */ }
function saveModel() { try { localStorage.setItem(MODEL_KEY, JSON.stringify(model)); } catch (e) {} }

let best = 0;
try { best = parseInt(localStorage.getItem(BEST_KEY) || '0', 10) || 0; } catch (e) {}
let settings = { calm: matchMedia('(prefers-reduced-motion: reduce)').matches, muted: false };
try { const q = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); if (q && typeof q === 'object') for (const k of ['calm','muted']) if (typeof q[k] === 'boolean') settings[k] = q[k]; } catch (e) {}
function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {} }

const zoneOf = (x, y) => {
  const cx = clamp(Math.floor((x - ARENA.x) / ARENA.w * 3), 0, 2);
  const cy = clamp(Math.floor((y - ARENA.y) / ARENA.h * 3), 0, 2);
  return cy * 3 + cx;
};
const nearestRate = () => model.effSamples ? model.nearestPicks / model.effSamples : 0.62;
/* The brain panel's heatmap: destination marginal of the very transition
   table the scorer reads (decayed x0.96 per choice), summed over where you
   came from. Not lifetime zoneVisits — old habits the model has forgotten
   must not stay painted on its brain. The scorer itself uses the single
   row for the zone you are in; this is that table, summarised. */
function zoneHeat() {
  const heat = Array(9).fill(0);
  for (const row of model.transitions) for (let i = 0; i < 9; i++) heat[i] += row[i];
  return heat;
}

function favouriteColour() {
  let top = null;
  for (const c of STAR_COLOURS) if (!top || model.colourPicks[c.id] > model.colourPicks[top.id]) top = c;
  return model.colourPicks[top.id] >= 2.5 ? top : null;  // decayed: about three recent picks
}

/* Score every star by how likely this player is to take it, then commit to
   the best guess — in public, with a confidence number it has to live with. */
function makePrediction() {
  if (!orbs.length) { prediction = null; return; }
  const from = zoneOf(player.x, player.y);
  const row = model.transitions[from];
  const rowTotal = row.reduce((a, b) => a + b, 0);
  const colourTotal = STAR_COLOURS.reduce((a, c) => a + model.colourPicks[c.id], 0);
  const sideTotal = model.leftPicks + model.rightPicks;
  const wDist = 0.35 + 1.7 * nearestRate();                    // fades if you stop taking the nearest
  const wTrans = Math.min(1.35, rowTotal / 7);                  // grows as it sees you leave this zone
  const wColour = Math.min(0.65, colourTotal / 18);
  const goldAppetite = model.goldOffered ? model.goldPicks / model.goldOffered : 0.7;
  const diag = Math.hypot(ARENA.w, ARENA.h);

  const byDistance = [...orbs].sort((a, b) =>
    dist(player.x, player.y, a.x, a.y) - dist(player.x, player.y, b.x, b.y));
  const ranks = {};
  byDistance.forEach((o, i) => { ranks[o.id] = Math.min(3, i); });
  const wRank = Math.min(2.0, model.effSamples / 8);      // "you always take the second-nearest"
  const scored = orbs.map(o => {
    const d = dist(player.x, player.y, o.x, o.y);
    let s = wDist * (1 - d / diag) ** 1.6;
    if (rowTotal) s += wTrans * (row[zoneOf(o.x, o.y)] / rowTotal) * 3;
    if (!o.gold && colourTotal) s += wColour * (model.colourPicks[o.colour.id] / colourTotal) * 3;
    if (sideTotal >= 5) {
      const left = o.x < ARENA.x + ARENA.w / 2;
      s += 0.3 * ((left ? model.leftPicks : model.rightPicks) / sideTotal);
    }
    if (model.effSamples) s += wRank * (model.rankPicks[ranks[o.id]] / model.effSamples);
    if (o.gold) s += 0.25 + 0.85 * goldAppetite;
    s += 0.04 * rng();                                          // a moth is not a spreadsheet
    return { orb: o, s, d };
  });
  scored.sort((a, b) => b.s - a.s);
  const exp = scored.map(x => Math.exp((x.s - scored[0].s) * 2.6));
  /* Honest confidence, in two steps. First shrink the raw softmax toward
     chance until it has actually seen you (one choice proves almost
     nothing). Then calibrate against its own track record: a moth that
     keeps being wrong about you has to say so, and one that keeps being
     right may strut. calibSum is what it claimed, calibCorrect is what
     happened; the +2/+2 prior is six imaginary guesses at chance. */
  const chance = 1 / orbs.length;
  const softmax = clamp(exp[0] / exp.reduce((a, b) => a + b, 0), chance, 0.96);
  const rawConfidence = chance + (softmax - chance) * (model.effSamples / (model.effSamples + 10));
  const calibration = clamp((model.calibCorrect + 2) / (model.calibSum + 2), 0.08, 1.3);
  const confidence = clamp(rawConfidence * calibration, 0.04, 0.94);
  prediction = {
    orbId: scored[0].orb.id,
    confidence,
    rawConfidence,
    channelTime: 0.36 - 0.12 * confidence,  // a surer moth snatches faster
    fromZone: from,
    nearestId: byDistance[0].id,
    ranks,
    offered: orbs.map(o => ({ id: o.id, gold: !!o.gold })),
    bornAt: clock,
  };
  mimic.channel = 0;
}

/* Learn from one real choice. This is the entire training set: you. */
function learnFromChoice(orb) {
  if (!prediction) return;
  const z = zoneOf(orb.x, orb.y);
  /* Slow forgetting, x0.96 per choice, predictive state only: a cumulative
     model lets old habits outvote a player who changes, for ever. Roughly
     the last 25 choices stay in charge; lifetime counters on screen stay
     exact. Picked over a drift detector and online logistic regression in an
     offline synthetic benchmark (see AI-DISCLOSURE.md). */
  const D = 0.96;
  model.effSamples *= D; model.nearestPicks *= D; model.leftPicks *= D; model.rightPicks *= D;
  model.goldOffered *= D; model.goldPicks *= D; model.calibCorrect *= D; model.calibSum *= D;
  for (const row of model.transitions) for (let i = 0; i < 9; i++) row[i] *= D;
  for (let i = 0; i < 4; i++) model.rankPicks[i] *= D;
  for (const c of STAR_COLOURS) model.colourPicks[c.id] *= D;
  model.samples++; model.effSamples++;
  model.transitions[prediction.fromZone][z]++;
  model.zoneVisits[z]++;
  if (!orb.gold) model.colourPicks[orb.colour.id]++;
  if (orb.id === prediction.nearestId) model.nearestPicks++;
  if (prediction.ranks && prediction.ranks[orb.id] != null) model.rankPicks[prediction.ranks[orb.id]]++;
  if (orb.x < ARENA.x + ARENA.w / 2) model.leftPicks++; else model.rightPicks++;
  if (prediction.offered.some(o => o.gold)) { model.goldOffered++; if (orb.gold) model.goldPicks++; }
  saveModel();
}

function mimicNotes() {
  const notes = [];
  if (model.samples < 3) {
    notes.push({ label: 'Still watching…', value: model.samples + ' / 3' });
    notes.push({ label: 'Default guess', value: 'NEAREST' });
    return notes;
  }
  notes.push({ label: 'Takes the nearest', value: Math.round(nearestRate() * 100) + '%' });
  const fav = favouriteColour();
  notes.push(fav
    ? { label: 'Favourite', value: fav.name, hex: fav.hex }
    : { label: 'Favourite', value: 'NONE YET' });
  const side = model.leftPicks + model.rightPicks;
  const leftPct = side ? model.leftPicks / side : 0.5;
  notes.push({ label: 'Drifts', value: leftPct > 0.58 ? 'LEFT' : leftPct < 0.42 ? 'RIGHT' : 'BOTH WAYS' });
  notes.push(model.goldOffered >= 0.5
    ? { label: 'Gold rush', value: Math.round(model.goldPicks / model.goldOffered * 100) + '%', hex: MUSTARD }
    : { label: 'Gold rush', value: 'UNTESTED' });
  return notes;
}

/* ---------------- audio: an original carnival band, synthesised ----------------
   Composition written for this game: a G-major oom-pah with a marimba tune
   that gains shaker and octave sparkle as your combo and the clock heat up.
   No samples, no library music. Starts only after a user gesture. */
const AudioEngine = (() => {
  let ac = null, master, musicBus, sfxBus, streamDest = null;
  let timer = null, step = 0, nextNoteAt = 0, playing = false, intensity = 0;
  const BPM = 140, EIGHTH = 60 / BPM / 2;
  // G – Em – C – D, one bar each, 8 eighth-notes per bar
  const BASS = [43, 40, 36, 38];
  const CHORDS = [[55, 59, 62], [52, 55, 59], [52, 55, 60], [54, 57, 62]];
  const TUNE = [
    71, 0, 74, 76, 74, 0, 71, 69,     // G
    67, 0, 71, 74, 76, 74, 71, 0,     // Em
    72, 0, 76, 79, 76, 0, 72, 74,     // C
    78, 76, 74, 0, 71, 74, 78, 0,     // D
  ];
  const TUNE_B = [
    79, 0, 76, 74, 76, 79, 81, 0,
    79, 76, 74, 71, 74, 0, 71, 69,
    72, 76, 79, 0, 81, 79, 76, 74,
    78, 0, 81, 78, 74, 0, 0, 0,
  ];
  let bar32 = 0;
  const hz = m => 440 * 2 ** ((m - 69) / 12);

  function ensure() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ac = new AC();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5;
    master = ac.createGain(); master.gain.value = settings.muted ? 0 : 0.9;
    master.connect(comp); comp.connect(ac.destination);
    try { streamDest = ac.createMediaStreamDestination(); comp.connect(streamDest); } catch (e) {}
    musicBus = ac.createGain(); musicBus.gain.value = 0.62; musicBus.connect(master);
    sfxBus = ac.createGain(); sfxBus.gain.value = 0.95; sfxBus.connect(master);
    return true;
  }
  function tone(dest, type, freq, at, dur, vol, slideTo) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, at);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    o.connect(g); g.connect(dest); o.start(at); o.stop(at + dur + 0.05);
  }
  function marimba(midi, at, vol) {
    tone(musicBus, 'triangle', hz(midi), at, 0.34, vol);
    tone(musicBus, 'sine', hz(midi) * 4, at, 0.07, vol * 0.22);
  }
  function noise(dest, at, dur, vol, freq, q) {
    const n = Math.max(1, ac.sampleRate * dur | 0);
    const buf = ac.createBuffer(1, n, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q || 0.9;
    const g = ac.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(dest); src.start(at);
  }
  function scheduleStep(s, at) {
    const bar = (s / 8 | 0) % 4, beat = s % 8;
    if (beat % 2 === 0) {                                   // oom …
      const root = BASS[bar] + (beat === 4 ? 7 : 0);
      tone(musicBus, 'triangle', hz(root), at, 0.3, 0.5);
      tone(musicBus, 'sine', hz(root - 12), at, 0.3, 0.32);
    } else {                                                // … pah
      for (const m of CHORDS[bar]) tone(musicBus, 'triangle', hz(m), at, 0.16, 0.1);
      noise(musicBus, at, 0.05, 0.05, 6000, 1.4);
    }
    const tune = (bar32 % 2 === 0 ? TUNE : TUNE_B)[s % 32];
    if (tune) {
      marimba(tune, at, 0.34);
      if (intensity >= 2) marimba(tune + 12, at, 0.1);
    }
    if (intensity >= 1 && beat % 2 === 1) noise(musicBus, at + EIGHTH / 2, 0.04, 0.045, 9000, 2);
    if (intensity >= 2 && beat === 0) tone(musicBus, 'sine', 96, at, 0.18, 0.5, 52);
  }
  function pump() {
    while (nextNoteAt < ac.currentTime + 0.14) {
      scheduleStep(step, nextNoteAt);
      nextNoteAt += EIGHTH;
      step++;
      if (step % 32 === 0) bar32++;
    }
  }
  return {
    unlock: ensure,
    stream: () => streamDest && streamDest.stream,
    get context() { return ac; },
    setMuted(m) { if (master) master.gain.linearRampToValueAtTime(m ? 0 : 0.9, ac.currentTime + 0.08); },
    setIntensity(i) { intensity = i; },
    startMusic() {
      if (!ensure() || playing) return;
      playing = true; nextNoteAt = ac.currentTime + 0.06;
      timer = setInterval(pump, 27); pump();
    },
    stopMusic() { playing = false; if (timer) clearInterval(timer); timer = null; },
    /* ---- sound effects ---- */
    collect(combo, gold) {
      if (!ac) return; const t = ac.currentTime;
      const ladder = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
      const m = 74 + ladder[Math.min(ladder.length - 1, combo)];
      tone(sfxBus, 'triangle', hz(m), t, 0.22, 0.42);
      tone(sfxBus, 'sine', hz(m) * 2, t, 0.3, 0.18);
      if (gold) [86, 90, 93, 98].forEach((n, i) => tone(sfxBus, 'sine', hz(n), t + i * 0.055, 0.4, 0.2));
    },
    fooled() {
      if (!ac) return; const t = ac.currentTime;
      [71, 76, 79, 86].forEach((n, i) => tone(sfxBus, 'triangle', hz(n), t + i * 0.05, 0.3, 0.3));
      noise(sfxBus, t, 0.16, 0.1, 7500, 1);
      tone(sfxBus, 'sine', hz(62), t + 0.05, 0.32, 0.16, hz(55));   // the moth, deflating
    },
    stolen() {
      if (!ac) return; const t = ac.currentTime;
      tone(sfxBus, 'square', hz(59), t, 0.14, 0.1, hz(53));
      tone(sfxBus, 'triangle', hz(47), t, 0.26, 0.24, hz(43));
    },
    dash() { if (ac) noise(sfxBus, ac.currentTime, 0.18, 0.16, 1400, 0.7); },
    pop() {
      if (!ac) return; const t = ac.currentTime;
      noise(sfxBus, t, 0.22, 0.5, 900, 0.5);
      tone(sfxBus, 'sine', 150, t, 0.24, 0.5, 58);
    },
    tick(final) {
      if (!ac) return;
      tone(sfxBus, 'triangle', final ? hz(86) : hz(74), ac.currentTime, final ? 0.4 : 0.14, 0.3);
    },
    fanfare(good) {
      if (!ac) return; const t = ac.currentTime;
      const notes = good ? [67, 71, 74, 79, 0, 79, 83, 86] : [67, 71, 74, 71, 67];
      notes.forEach((n, i) => {
        if (!n) return;
        tone(sfxBus, 'triangle', hz(n), t + i * 0.13, 0.5, 0.32);
        tone(sfxBus, 'sine', hz(n - 12), t + i * 0.13, 0.5, 0.16);
      });
      if (good) noise(sfxBus, t + 0.5, 0.5, 0.08, 8000, 0.8);
    },
    click() { if (ac) tone(sfxBus, 'triangle', hz(79), ac.currentTime, 0.1, 0.2); },
  };
})();

/* ---------------- game state ---------------- */
let state = 'menu';            // menu | countdown | playing | paused | ended
let mode = 'solo';             // solo | versus
let clock = 0, timeLeft = ROUND_SECONDS, countdownT = 0, lastCount = -1;
let score = 0, score2 = 0, shownScore = 0, shownScore2 = 0;
let combo = 0, comboT = 0, combo2 = 0, combo2T = 0;
let prediction = null, orbs = [], poppers = [], particles = [], floaters = [], rings = [], ghosts = [];
let orbId = 0, goldTimer = 11, popperTimer = 6.5, frenzy = false, shake = 0, hitstop = 0;
let pot = 0;   // spotlight pot on the guessed star: +250 per fool, cap 1000, winner takes it
let banner = null, hintT = 0, endAt = 0;
let stats = null;
const freshStats = () => ({ stars: 0, stars2: 0, fooled: 0, read: 0, resolved: 0, stolen: 0, bestCombo: 0, gold: 0, dashes: 0, snatched: 0 });

function makeActor(x, y) {
  return { x, y, vx: 0, vy: 0, kx: 0, ky: 0, facing: 1, phase: 0, lookX: 0, lookY: 0,
           dashT: 0, dashCd: 0, dashX: 1, dashY: 0, stun: 0, dizzy: 0, rest: 0, channel: 0, squash: 0,
           mood: '', moodT: 0 };
}
let player = makeActor(300, 400), mimic = makeActor(700, 400);
const setMood = (a, mood, t) => { a.mood = mood; a.moodT = t || 0.55; };
const mult = () => Math.min(4, 1 + Math.floor(combo / 4));
const mult2 = () => Math.min(4, 1 + Math.floor(combo2 / 4));

function spawnStar(gold) {
  let x = 0, y = 0, ok = false;
  for (let i = 0; i < 60 && !ok; i++) {
    x = rand(ARENA.x + 56, ARENA.x + ARENA.w - 56);
    y = rand(ARENA.y + 66, ARENA.y + ARENA.h - 52);
    /* solo stars keep their distance from Pip; in 2P the spawn must be
       even-handed, or the mask quietly gets every short race */
    const even = mode === 'versus';
    ok = dist(x, y, player.x, player.y) > (even ? 215 : 265)
      && dist(x, y, mimic.x, mimic.y) > (even ? 215 : 150)
      && orbs.every(o => dist(x, y, o.x, o.y) > 195);
  }
  const orb = { id: ++orbId, x, y, gold: !!gold, colour: gold ? GOLD : pick(STAR_COLOURS),
                born: clock, wob: rand(0, TAU) };
  orbs.push(orb);
  rings.push({ x, y, r: 8, max: 46, t: 0, colour: orb.colour.hex });
  return orb;
}
function starTarget() { return frenzy ? 4 : 3; }
function topUpStars() { while (orbs.length < starTarget()) spawnStar(false); }

function startRound(newMode) {
  mode = newMode || mode;
  AudioEngine.unlock();
  score = score2 = shownScore = shownScore2 = 0;
  combo = combo2 = 0; comboT = combo2T = 0;
  timeLeft = ROUND_SECONDS; frenzy = false;
  orbs = []; poppers = []; floaters = []; rings = []; ghosts = [];
  particles = [];
  goldTimer = 10.5; popperTimer = 7; shake = 0; hitstop = 0; banner = null;
  stats = freshStats(); hintT = 7; pot = 0;
  player = makeActor(ARENA.x + ARENA.w * 0.28, ARENA.y + ARENA.h * 0.56);
  mimic = makeActor(ARENA.x + ARENA.w * 0.74, ARENA.y + ARENA.h * 0.44);
  mimic.facing = -1;
  topUpStars();
  makePrediction();
  state = 'countdown'; countdownT = 1.85; lastCount = -1;
  show('menu', false); show('results', false); show('pause', false);
  show('topButtons', true);
  updateDashButton();
  announce(mode === 'versus' ? 'Two players. Player two is the Mimic.' : 'Round starting. The dashed ring is the Mimic\'s guess.');
}

/* The curtain-call title reads the score AND how readable you were:
   a fast player the Mimic called all round is not "pure chaos", and a
   slow player it never caught is not "an open book". */
function resultTitleFor(finalScore, read, resolved, snatched) {
  const rate = resolved ? read / resolved : 0;
  if (resolved >= 8 && rate >= 0.65) return finalScore >= 12000 ? 'Fast, but readable' : 'An open book';
  if (snatched >= 4 && finalScore >= 15500 && rate <= 0.55) return 'Spotlight thief!';
  if (finalScore >= 22000 && rate <= 0.35) return 'Pure chaos!';
  if (finalScore >= 15500 && rate <= 0.45) return 'Unpredictable!';
  if (finalScore >= 10200 && rate <= 0.55) return 'Hard to read';
  if (finalScore >= 10200) return 'Quick, not sneaky';
  if (resolved >= 8 && rate <= 0.25) return 'Slippery but sleepy';
  if (finalScore >= 6000) return rate <= 0.55 ? 'Slightly slippery' : 'It has your number';
  return resolved >= 8 && rate > 0.55 ? 'An open book' : 'Still warming up';
}

function endRound() {
  state = 'ended'; endAt = clock;
  AudioEngine.stopMusic();
  show('topButtons', false); show('dashBtn', false);
  const good = mode === 'versus' ? true : score >= 10200;
  AudioEngine.fanfare(good);
  confetti(ARENA.x + ARENA.w / 2, ARENA.y + 90, settings.calm ? 40 : 130, 1.5);
  let isBest = false;
  if (mode === 'solo' && score > best) {
    best = score; isBest = true;
    try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) {}
  }
  const $ = id => document.getElementById(id);
  const readPct = stats.resolved ? Math.round(stats.read / stats.resolved * 100) : 0;
  if (mode === 'versus') {
    $('resultKicker').textContent = score === score2 ? 'A perfect tie' : 'Curtain call';
    $('resultTitle').textContent = score === score2 ? 'Dead heat!' : score > score2 ? 'Pip wins!' : 'The Mimic wins!';
    $('finalScore').textContent = score.toLocaleString('en-GB') + ' – ' + score2.toLocaleString('en-GB');
    $('finalScore').style.fontSize = '3em';
    $('finalScoreLabel').textContent = 'Pip – Mimic';
    $('mimicVerdict').innerHTML = 'The Mimic\'s model still studied Pip all round: it called <strong>'
      + readPct + '%</strong> of Pip\'s choices correctly, and got fooled <strong>' + stats.fooled + '</strong> times.';
  } else {
    $('resultKicker').textContent = 'Curtain call';
    $('resultTitle').textContent = resultTitleFor(score, stats.read, stats.resolved, stats.snatched);
    $('finalScore').textContent = score.toLocaleString('en-GB');
    $('finalScore').style.fontSize = '';
    $('finalScoreLabel').textContent = 'points';
    $('mimicVerdict').innerHTML = stats.resolved
      ? 'It read you <strong>' + readPct + '%</strong> of the time — and it has now studied <strong>'
        + model.samples + '</strong> of your ' + choiceWord(model.samples) + '. Next round, it knows you better.'
      : 'It never got a clean read on you. It will keep watching.';
  }
  $('newBest').hidden = !isBest;
  const cells = mode === 'versus'
    ? [['Pip stars', stats.stars], ['Mimic stars', stats.stars2], ['Times fooled', stats.fooled], ['Best combo', '×' + Math.min(4, 1 + Math.floor(stats.bestCombo / 4))]]
    : [['Stars', stats.stars], ['Fooled it', stats.fooled], ['Stolen', stats.stolen], ['Best combo', '×' + Math.min(4, 1 + Math.floor(stats.bestCombo / 4))]];
  /* your stub from the booth: only numbers this round really produced */
  const fav = favouriteColour();
  $('ticket').innerHTML = '<span>ADMIT ONE '
    + (!stats.resolved ? 'UNREAD' : stats.read / stats.resolved <= 0.45 ? 'UNPREDICTABLE' : 'READABLE') + ' FOX</span>'
    + '<b>' + (stats.resolved ? 'read ' + readPct + '%' : 'no clean read')
    + ' · fooled it ' + stats.fooled + '× · pots ' + stats.snatched + '×'
    + (fav ? ' · lately ' + fav.name.toLowerCase() : '')
    + ' · ' + model.samples + ' ' + choiceWord(model.samples) + ' studied</b>';
  $('statGrid').innerHTML = cells.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('');
  setTimeout(() => { if (state === 'ended') { show('results', true); document.getElementById('againBtn').focus({ preventScroll: true }); } }, 650);
  announce('Round over. Score ' + score + '.');
  refreshMenuNotes();
}

/* ---------------- juice ---------------- */
function confetti(x, y, n, power) {
  if (settings.calm) n = Math.ceil(n / 3);
  const cols = [CORAL, MUSTARD, TEAL, BERRY, PAPER, MINT];
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), v = rand(90, 430) * (power || 1);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 190, rot: rand(0, TAU),
      vr: rand(-11, 11), t: 0, life: rand(0.55, 1.25), colour: pick(cols),
      w: rand(5, 10), h: rand(3, 6), round: rng() < 0.3 });
  }
}
function floater(x, y, text, colour, size, prio) {
  /* Priority 2 (FOOLED/SNATCHED/STOLEN) evicts what it would land on; scores
     move instead of stacking; every shout is clamped inside the ring. */
  size = size || 26; prio = prio || 1;
  ctx.font = D(size);
  const w = ctx.measureText(text).width + 16;
  x = clamp(x, ARENA.x + w / 2 + 4, ARENA.x + ARENA.w - w / 2 - 4);
  const hit = (f, yy) => Math.abs(f.x - x) < (f.w + w) / 2 && Math.abs(f.y - yy) < 38;
  if (prio >= 2) floaters = floaters.filter(f => f.prio >= 2 || !hit(f, y));
  for (const dy of [0, -40, 40, -80, 80, -120, 120]) {
    const yy = clamp(y + dy, ARENA.y + size + 12, ARENA.y + ARENA.h - 14);
    if (!floaters.some(f => hit(f, yy))) { y = yy; break; }
    y = yy;
  }
  floaters.push({ x, y, w, text, colour: colour || PAPER, size, prio, t: 0, life: 1.05 });
  if (floaters.length > 4) { const i = floaters.findIndex(f => f.prio < 2); floaters.splice(i < 0 ? 0 : i, 1); }
}
function announce(msg) { document.getElementById('liveRegion').textContent = msg; }

/* ---------------- scoring ---------------- */
function collectStar(orb, who) {
  orbs = orbs.filter(o => o !== orb);
  const frenzyMult = frenzy ? 2 : 1;
  const wasGuess = prediction && orb.id === prediction.orbId;
  if (who === 'player') {
    learnFromChoice(orb);
    if (prediction) {
      stats.resolved++; model.lifetimeResolved++;
      model.calibSum += prediction.rawConfidence ?? prediction.confidence;
      if (wasGuess) { stats.read++; model.lifetimeCorrect++; model.calibCorrect++; }
    }
    combo++; comboT = 3.4; stats.bestCombo = Math.max(stats.bestCombo, combo);
    stats.stars++; if (orb.gold) stats.gold++;
    const base = (orb.gold ? 300 : 100) * mult() * frenzyMult;
    score += base;
    player.squash = 1;
    confetti(orb.x, orb.y, orb.gold ? 46 : 24, orb.gold ? 1.25 : 0.9);
    rings.push({ x: orb.x, y: orb.y, r: 10, max: 74, t: 0, colour: orb.colour.hex });
    floater(orb.x, orb.y - 34, '+' + base, orb.gold ? MUSTARD : '#fff7e6', orb.gold ? 34 : 27);
    AudioEngine.collect(combo, orb.gold);
    if (prediction && !wasGuess) {
      stats.fooled++;
      const bonus = 50 * frenzyMult;
      score += bonus;
      pot = Math.min(1000, pot + 250);   // the guess you avoided just got tempting
      /* only the moth gets dizzy, and only in solo: a human wearing the
         mask in 2P must never lose control because Pip scored */
      if (mode === 'solo') mimic.dizzy = Math.max(mimic.dizzy, 0.38);
      mimic.channel = 0;
      floater(mimic.x, mimic.y - 66, 'FOOLED! +' + bonus, MUSTARD, 31, 2); setMood(player, 'proud'); setMood(mimic, 'shocked');
      confetti(mimic.x, mimic.y - 30, 18, 0.7);
      AudioEngine.fooled();
      if (!settings.calm) { hitstop = 0.045; shake = Math.max(shake, 4); }
      hintT = Math.min(hintT, 1.2);
    } else if (wasGuess && pot > 0) {
      /* you ran straight at the ring it was guarding, and got paid for it */
      const bonus = pot * frenzyMult; pot = 0; stats.snatched++;
      score += bonus;
      mimic.rest = Math.max(mimic.rest, 0.12); mimic.channel = 0;
      floater(orb.x, orb.y - 78, 'SNATCHED! +' + bonus, MUSTARD, 32, 2); setMood(player, 'proud', 0.7); setMood(mimic, 'shocked', 0.7);
      confetti(orb.x, orb.y, 34, 1.15);
      AudioEngine.fooled();
      if (!settings.calm) { hitstop = 0.045; shake = Math.max(shake, 4); }
    } else if (wasGuess) {
      mimic.rest = Math.max(mimic.rest, 0.12);
      floater(mimic.x, mimic.y - 66, 'knew it.', MINT, 20); setMood(mimic, 'smug', 0.45);
    }
    saveModel();
  } else {
    /* the Mimic, human or otherwise */
    if (mode === 'versus') {
      combo2++; combo2T = 3.4; stats.stars2++;
      const base = (orb.gold ? 300 : 100) * mult2() * frenzyMult;
      score2 += base;
      floater(orb.x, orb.y - 34, '+' + base, MINT, 27);
      if (wasGuess) {
        const bonus = Math.max(50, pot) * frenzyMult; pot = 0;
        score2 += bonus;
        floater(mimic.x, mimic.y - 66, 'READ YOU! +' + bonus, MUSTARD, 28, 2); setMood(mimic, 'smug'); setMood(player, 'shocked');
        AudioEngine.fooled();
      } else AudioEngine.collect(combo2, orb.gold);
      confetti(orb.x, orb.y, 22, 0.9);
    } else {
      stats.stolen++;
      combo = Math.floor(combo / 2); comboT = combo ? 3.4 : 0;
      mimic.rest = 0.38; mimic.squash = 1;
      floater(orb.x, orb.y - 36, pot > 0 ? 'POT STOLEN' : 'STOLEN', '#ffb3a3', 26, 2); setMood(player, 'shocked'); setMood(mimic, 'smug');
      pot = 0;   // hesitate too long and the moth banks your temptation
      confetti(orb.x, orb.y, 12, 0.6);
      AudioEngine.stolen();
      if (!settings.calm) shake = Math.max(shake, 5);
    }
    mimic.channel = 0;
  }
  hintT = Math.min(hintT, 0.8);   // it taught its lesson; get off the stars
  topUpStars();
  makePrediction();
}

/* ---------------- input ---------------- */
const keys = new Set();
let pointer = null, touchSeen = false, gaze = null;
const GAME_CODES = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD'];
addEventListener('keydown', e => {
  if (GAME_CODES.includes(e.code) && state !== 'menu') e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyM') toggleMute();
  if ((e.code === 'KeyP' || e.code === 'Escape') && (state === 'playing' || state === 'countdown')) pauseGame();
  else if ((e.code === 'KeyP' || e.code === 'Escape') && state === 'paused') resumeGame();
  if (e.code === 'KeyR' && (state === 'ended' || state === 'playing' || state === 'paused')) startRound(mode);
  if (e.code === 'Enter' && state === 'menu' && document.activeElement === document.body) startRound('solo');
  if (state === 'playing') {
    if (e.code === 'Space' || e.code === 'ShiftLeft') tryDash(player, inputVector('p1'));
    if (mode === 'versus' && (e.code === 'Enter' || e.code === 'ShiftRight' || e.code === 'Numpad0')) tryDash(mimic, inputVector('p2'));
  }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

function inputVector(who) {
  let x = 0, y = 0;
  if (who === 'p1') {
    if (keys.has('KeyA') || (mode === 'solo' && keys.has('ArrowLeft'))) x--;
    if (keys.has('KeyD') || (mode === 'solo' && keys.has('ArrowRight'))) x++;
    if (keys.has('KeyW') || (mode === 'solo' && keys.has('ArrowUp'))) y--;
    if (keys.has('KeyS') || (mode === 'solo' && keys.has('ArrowDown'))) y++;
    if (!x && !y && pointer) {
      const dx = pointer.x - player.x, dy = pointer.y - player.y, d = Math.hypot(dx, dy);
      if (d > 16) { const m = clamp((d - 16) / 90, 0.35, 1); return { x: dx / d * m, y: dy / d * m }; }
      return { x: 0, y: 0 };
    }
  } else {
    if (keys.has('ArrowLeft')) x--;
    if (keys.has('ArrowRight')) x++;
    if (keys.has('ArrowUp')) y--;
    if (keys.has('ArrowDown')) y++;
  }
  const d = Math.hypot(x, y);
  return d ? { x: x / d, y: y / d } : { x: 0, y: 0 };
}
function tryDash(a, dir) {
  if (a.dashCd > 0 || a.stun > 0 || a.dizzy > 0 || state !== 'playing') return;
  const d = (dir.x || dir.y) ? dir : { x: a.facing, y: 0 };
  a.dashX = d.x; a.dashY = d.y; a.dashT = 0.19; a.dashCd = 1.5; a.squash = -1;
  if (a === player) stats.dashes++;
  AudioEngine.dash();
}
function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}
canvas.addEventListener('pointerdown', e => {
  AudioEngine.unlock();
  if (e.pointerType === 'touch') { touchSeen = true; updateDashButton(); }
  if (state === 'playing' && !pointer) {
    pointer = { ...toLogical(e), id: e.pointerId };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  }
});
canvas.addEventListener('pointermove', e => {
  if (state === 'menu') gaze = toLogical(e);       // the cast watches your cursor
  else if (pointer && e.pointerId === pointer.id) pointer = { ...toLogical(e), id: e.pointerId };
});
const endPointer = e => { if (pointer && e.pointerId === pointer.id) pointer = null; };
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

/* ---------------- simulation ---------------- */
function moveActor(a, dir, speed, dt, isMimic) {
  a.dashCd = Math.max(0, a.dashCd - dt);
  a.stun = Math.max(0, a.stun - dt);
  a.dizzy = Math.max(0, a.dizzy - dt);
  a.rest = Math.max(0, a.rest - dt);
  a.moodT = Math.max(0, a.moodT - dt);
  a.squash *= Math.exp(-9 * dt);
  let tx = 0, ty = 0;
  if (a.dashT > 0) {
    a.dashT -= dt;
    tx = a.dashX * 780; ty = a.dashY * 780;
    a.vx = tx; a.vy = ty;
    ghosts.push({ x: a.x, y: a.y, facing: a.facing, t: 0, mimic: !!isMimic, phase: a.phase });
  } else {
    if (a.stun <= 0 && a.dizzy <= 0) { tx = dir.x * speed; ty = dir.y * speed; }
    const k = 1 - Math.exp(-11 * dt);
    a.vx += (tx - a.vx) * k; a.vy += (ty - a.vy) * k;
  }
  a.kx *= Math.exp(-5.5 * dt); a.ky *= Math.exp(-5.5 * dt);
  a.x += (a.vx + a.kx) * dt;
  a.y += (a.vy + a.ky) * dt;
  const pad = 30;
  if (a.x < ARENA.x + pad) { a.x = ARENA.x + pad; a.vx = Math.max(0, a.vx); }
  if (a.x > ARENA.x + ARENA.w - pad) { a.x = ARENA.x + ARENA.w - pad; a.vx = Math.min(0, a.vx); }
  if (a.y < ARENA.y + 36) { a.y = ARENA.y + 36; a.vy = Math.max(0, a.vy); }
  if (a.y > ARENA.y + ARENA.h - 26) { a.y = ARENA.y + ARENA.h - 26; a.vy = Math.min(0, a.vy); }
  const sp = Math.hypot(a.vx, a.vy);
  a.phase += dt * (4 + sp / 26);
  if (Math.abs(a.vx) > 24) a.facing = a.vx > 0 ? 1 : -1;
  if (sp > 30) { a.lookX = lerp(a.lookX, a.vx / sp, 0.2); a.lookY = lerp(a.lookY, a.vy / sp, 0.2); }
  return sp;
}

function mimicBrain(dt) {
  /* It does not chase stars. It chases its opinion of you. */
  if (mimic.dizzy > 0 || mimic.stun > 0 || mimic.rest > 0) return { x: 0, y: 0 };
  if (!prediction || !orbs.some(o => o.id === prediction.orbId)) makePrediction();
  const target = prediction && orbs.find(o => o.id === prediction.orbId);
  if (!target) return { x: 0, y: 0 };
  /* a moth flies in loops, not lines — and a confident moth loops less */
  const wob = Math.sin(clock * 3.1) * 26 * (1.15 - (prediction.rawConfidence ?? prediction.confidence));
  const dx = target.x - mimic.x, dy = target.y - mimic.y, d = Math.hypot(dx, dy) || 1;
  const px = -dy / d, py = dx / d;
  const gx = target.x + px * wob * clamp(d / 220, 0, 1);
  const gy = target.y + py * wob * clamp(d / 220, 0, 1);
  const g = Math.hypot(gx - mimic.x, gy - mimic.y) || 1;
  if (d < 40) {
    mimic.channel += dt;                       // a beat to snatch it back
    if (mimic.channel >= (prediction.channelTime || 0.30)) collectStar(target, 'mimic');
    return { x: dx / d * 0.25, y: dy / d * 0.25 };
  }
  mimic.channel = Math.max(0, mimic.channel - dt * 2);
  /* when its calibrated confidence says it really has your number, it
     spends its dash like a player would — visible, and only then */
  if (prediction.confidence >= 0.65 && d > 230 && mimic.dashCd <= 0)
    tryDash(mimic, { x: dx / d, y: dy / d });
  return { x: (gx - mimic.x) / g, y: (gy - mimic.y) / g };
}

function update(dt) {
  clock += dt;
  shake *= Math.exp(-7 * dt); if (shake < 0.05) shake = 0;
  if (banner) { banner.t += dt; if (banner.t > banner.life) banner = null; }
  hintT = Math.max(0, hintT - dt);

  for (const p of particles) {
    p.t += dt;
    if (p.ambient) {
      p.x += p.vx * dt + Math.sin(clock * 1.3 + p.rot) * 14 * dt;
      p.y += p.vy * dt;
      if (p.y > H + 16) { p.y = -16; p.x = rand(0, W); }
    } else {
      p.vy += 760 * dt; p.vx *= Math.exp(-1.6 * dt);
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    p.rot += p.vr * dt;
  }
  particles = particles.filter(p => p.ambient || p.t < p.life);
  for (const f of floaters) { f.t += dt; f.y = Math.max(ARENA.y + f.size + 12, f.y - 46 * dt); }  // never into the curtain
  floaters = floaters.filter(f => f.t < f.life);
  for (const r of rings) { r.t += dt; r.r = lerp(8, r.max, 1 - (1 - clamp(r.t / 0.45, 0, 1)) ** 3); }
  rings = rings.filter(r => r.t < 0.48);
  for (const g of ghosts) g.t += dt;
  ghosts = ghosts.filter(g => g.t < 0.3);

  shownScore += (score - shownScore) * Math.min(1, dt * 10);
  shownScore2 += (score2 - shownScore2) * Math.min(1, dt * 10);
  if (Math.abs(score - shownScore) < 1) shownScore = score;
  if (Math.abs(score2 - shownScore2) < 1) shownScore2 = score2;

  if (state === 'countdown') {
    countdownT -= dt;
    const n = Math.ceil(countdownT / 0.55);
    if (n !== lastCount && n >= 1 && n <= 3) { lastCount = n; AudioEngine.tick(false); }
    if (countdownT <= 0) {
      state = 'playing';
      AudioEngine.tick(true); AudioEngine.startMusic();
      banner = { text: 'BE UNPREDICTABLE!', t: 0, life: 1.15, colour: MUSTARD, size: portrait ? 44 : 54 };
    }
    return;
  }
  if (state !== 'playing') return;

  timeLeft -= dt;
  if (!frenzy && timeLeft <= FRENZY_AT) {
    frenzy = true;
    topUpStars();
    makePrediction();   // a fourth star is a new question — it must guess again
    banner = { text: 'FINAL FRENZY ×2', sub: 'double points — it is done being polite', t: 0, life: 1.6, colour: CORAL, size: portrait ? 50 : 62 };
    AudioEngine.tick(true);
    announce('Final frenzy. Double points.');
  }
  if (timeLeft <= 5.05 && timeLeft > 0) {
    const s = Math.ceil(timeLeft);
    if (s !== lastCount) { lastCount = s; AudioEngine.tick(false); }
  }
  if (timeLeft <= 0) { timeLeft = 0; endRound(); return; }
  AudioEngine.setIntensity(frenzy ? 2 : Math.max(combo, combo2) >= 4 ? 1 : 0);

  comboT -= dt; if (comboT <= 0) combo = 0;
  combo2T -= dt; if (combo2T <= 0) combo2 = 0;

  goldTimer -= dt;
  if (goldTimer <= 0) {
    goldTimer = rand(12, 16);
    if (!orbs.some(o => o.gold) && orbs.length) {
      const o = pick(orbs);
      o.gold = true; o.colour = GOLD; o.born = clock;
      floater(o.x, o.y - 52, 'GOLD STAR', MUSTARD, 24);
      rings.push({ x: o.x, y: o.y, r: 8, max: 90, t: 0, colour: MUSTARD });
      AudioEngine.tick(true);
      makePrediction();          // it saw the gold too — fair is fair
    }
  }
  popperTimer -= dt;
  if (popperTimer <= 0) {
    popperTimer = frenzy ? rand(3.4, 4.6) : rand(5.5, 7.5);
    poppers.push({ x: rand(ARENA.x + 110, ARENA.x + ARENA.w - 110),
                   y: rand(ARENA.y + 110, ARENA.y + ARENA.h - 100), t: 0, r: 94 });
  }
  for (const p of poppers) {
    p.t += dt;
    if (p.t >= 0.95 && !p.blown) {
      p.blown = true;
      AudioEngine.pop();
      confetti(p.x, p.y, 42, 1.35);
      rings.push({ x: p.x, y: p.y, r: 12, max: p.r + 26, t: 0, colour: CORAL });
      if (!settings.calm) shake = Math.max(shake, 7);
      for (const a of [player, mimic]) {
        const d = dist(p.x, p.y, a.x, a.y);
        if (d < p.r) {
          const ang = Math.atan2(a.y - p.y, a.x - p.x) || 0;
          const force = 620 * (1 - d / p.r * 0.55);
          a.kx += Math.cos(ang) * force; a.ky += Math.sin(ang) * force;
          a.stun = Math.max(a.stun, 0.55); a.channel = 0;
          floater(a.x, a.y - 58, 'POP!', '#ffb3a3', 24); setMood(a, 'shocked', 0.45);
        }
      }
    }
  }
  poppers = poppers.filter(p => p.t < 1.12);

  const progress = 1 - timeLeft / ROUND_SECONDS;
  moveActor(player, inputVector('p1'), 344, dt, false);
  if (mode === 'versus') {
    moveActor(mimic, inputVector('p2'), 344, dt, true);
  } else {
    /* base pace for everyone; the extra speed is earned by calibrated
       confidence, so being predictable is what makes it fast */
    const mimicSpeed = 266 + progress * 72 + (frenzy ? 24 : 0)
      + (prediction ? (prediction.rawConfidence ?? 0.4) * 28 + prediction.confidence * 45 : 20);
    moveActor(mimic, mimicBrain(dt), mimicSpeed, dt, true);
  }

  /* soft body contact — shouldering the moth off its guess is legal */
  const bd = dist(player.x, player.y, mimic.x, mimic.y);
  if (bd < 54 && bd > 0.01) {
    const push = (54 - bd) / 2, ux = (player.x - mimic.x) / bd, uy = (player.y - mimic.y) / bd;
    player.x += ux * push; player.y += uy * push;
    mimic.x -= ux * push; mimic.y -= uy * push;
    for (const a of [player, mimic]) {
      a.x = clamp(a.x, ARENA.x + 30, ARENA.x + ARENA.w - 30);
      a.y = clamp(a.y, ARENA.y + 36, ARENA.y + ARENA.h - 26);
    }
  }

  for (const orb of [...orbs]) {
    if (dist(player.x, player.y, orb.x, orb.y) < 46) { collectStar(orb, 'player'); break; }
    if (mode === 'versus' && dist(mimic.x, mimic.y, orb.x, orb.y) < 46) { collectStar(orb, 'mimic'); break; }
  }
}

/* ---------------- drawing helpers ---------------- */
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function ellipse(c, x, y, rx, ry, rot) { c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, TAU); }
function starPath(c, x, y, r, rot, inner) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (rot || -Math.PI / 2) + i * Math.PI / 5;
    const rad = i % 2 ? r * (inner || 0.52) : r;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    i ? c.lineTo(px, py) : c.moveTo(px, py);
  }
  c.closePath();
}
function text(c, str, x, y, font, colour, align, spacing) {
  c.font = font; c.fillStyle = colour; c.textAlign = align || 'left'; c.textBaseline = 'alphabetic';
  try { c.letterSpacing = (spacing || 0) + 'px'; } catch (e) {}
  c.fillText(str, x, y);
  try { c.letterSpacing = '0px'; } catch (e) {}
}
const F = (size, weight) => (weight || 700) + ' ' + size + 'px ' + BODY;
const D = size => '900 ' + size + 'px ' + DISPLAY;

function makeCanvas(w, h, scale) {
  const c = document.createElement('canvas');
  c.width = w * scale; c.height = h * scale;
  const g = c.getContext('2d'); g.scale(scale, scale);
  return [c, g];
}
function tentStripes(c, alpha) {
  c.fillStyle = PINE; c.fillRect(0, 0, W, H);
  const cx = W / 2, cy = -H * 0.55, n = 26;
  for (let i = 0; i < n; i++) {
    if (i % 2) continue;
    const a1 = Math.PI * (0.08 + 0.84 * i / n), a2 = Math.PI * (0.08 + 0.84 * (i + 1) / n);
    c.fillStyle = 'rgba(247,235,208,' + alpha + ')';
    c.beginPath(); c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(a1) * W * 1.5, cy + Math.sin(a1) * W * 1.5);
    c.lineTo(cx + Math.cos(a2) * W * 1.5, cy + Math.sin(a2) * W * 1.5);
    c.closePath(); c.fill();
  }
  const v = c.createRadialGradient(W / 2, H * 0.42, H * 0.2, W / 2, H * 0.55, W * 0.78);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(5,22,20,.55)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
}
function bunting(c, y0, sag, size) {
  const cols = [CORAL, MUSTARD, TEAL, PAPER, BERRY];
  const spans = portrait ? 2 : 3;
  for (let s = 0; s < spans; s++) {
    const x0 = W * s / spans - 10, x1 = W * (s + 1) / spans + 10;
    c.strokeStyle = 'rgba(247,235,208,.75)'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(x0, y0);
    c.quadraticCurveTo((x0 + x1) / 2, y0 + sag * 2, x1, y0); c.stroke();
    const n = Math.floor((x1 - x0) / (size * 1.55));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = lerp(x0, x1, t);
      const y = y0 + sag * 2 * 2 * t * (1 - t) + 2;
      const tilt = (0.5 - t) * 0.5;
      c.save(); c.translate(x, y); c.rotate(tilt);
      c.fillStyle = cols[(i + s * 2) % cols.length];
      c.strokeStyle = INK; c.lineWidth = 2;
      c.beginPath(); c.moveTo(-size / 2, 0); c.lineTo(size / 2, 0); c.lineTo(0, size * 1.18); c.closePath();
      c.fill(); c.stroke();
      c.restore();
    }
  }
}
function halftone(c, x, y, w, h, colour, gap, maxR) {
  c.fillStyle = colour;
  for (let j = 0; j * gap < h; j++) for (let i = 0; i * gap < w; i++) {
    const fade = 1 - Math.hypot(i * gap / w, j * gap / h);
    if (fade <= 0.05) continue;
    c.beginPath(); c.arc(x + i * gap, y + j * gap, maxR * fade, 0, TAU); c.fill();
  }
}

function buildGameBg() {
  const [c, g] = makeCanvas(W, H, Math.max(1, canvas.width / W));
  tentStripes(g, 0.045);
  const A = ARENA;
  /* stage boards + riso offset shadow */
  g.fillStyle = 'rgba(5,22,20,.65)'; rr(g, A.x + 7, A.y + 10, A.w, A.h, 30); g.fill();
  g.fillStyle = '#8a5a33'; rr(g, A.x - 8, A.y - 8, A.w + 16, A.h + 16, 34); g.fill();
  g.strokeStyle = INK; g.lineWidth = 3.5; rr(g, A.x - 8, A.y - 8, A.w + 16, A.h + 16, 34); g.stroke();
  g.save();
  rr(g, A.x - 8, A.y - 8, A.w + 16, A.h + 16, 34); g.clip();
  g.strokeStyle = 'rgba(60,36,16,.5)'; g.lineWidth = 2;
  for (let x = A.x; x < A.x + A.w; x += 58) { g.beginPath(); g.moveTo(x, A.y - 10); g.lineTo(x, A.y + A.h + 10); g.stroke(); }
  g.restore();
  /* cream ring floor */
  g.fillStyle = PAPER; rr(g, A.x + 6, A.y + 6, A.w - 12, A.h - 12, 26); g.fill();
  g.save();
  rr(g, A.x + 6, A.y + 6, A.w - 12, A.h - 12, 26); g.clip();
  const cell = 74;
  for (let j = 0; j * cell < A.h; j++) for (let i = 0; i * cell < A.w; i++) {
    if ((i + j) % 2) continue;
    g.fillStyle = 'rgba(217,180,120,.20)';
    g.fillRect(A.x + i * cell, A.y + j * cell, cell, cell);
  }
  /* the ring itself */
  const cx = A.x + A.w / 2, cy = A.y + A.h / 2, R = Math.min(A.w, A.h) * 0.36;
  g.strokeStyle = CORAL; g.lineWidth = 13;
  ellipse(g, cx, cy, R * 1.28, R * 0.92); g.stroke();
  g.strokeStyle = TEAL; g.lineWidth = 4; g.setLineDash([4, 11]);
  ellipse(g, cx, cy, R * 1.28 + 20, R * 0.92 + 15); g.stroke();
  g.setLineDash([]);
  g.fillStyle = 'rgba(242,183,5,.5)';
  starPath(g, cx, cy, 44, -Math.PI / 2); g.fill();
  g.strokeStyle = 'rgba(199,141,0,.65)'; g.lineWidth = 3; starPath(g, cx, cy, 44, -Math.PI / 2); g.stroke();
  halftone(g, A.x + 18, A.y + 18, 190, 150, 'rgba(21,145,123,.30)', 17, 4.4);
  g.save(); g.translate(A.x + A.w - 18, A.y + A.h - 18); g.rotate(Math.PI);
  halftone(g, 0, 0, 190, 150, 'rgba(233,79,55,.26)', 17, 4.4); g.restore();
  /* printed confetti that never got swept up */
  {
    let seed = 987654;
    const sr = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const cols = ['rgba(233,79,55,.4)', 'rgba(21,145,123,.38)', 'rgba(242,183,5,.55)', 'rgba(184,58,110,.34)'];
    for (let i = 0; i < 150; i++) {
      g.save();
      g.translate(A.x + 24 + sr() * (A.w - 48), A.y + 40 + sr() * (A.h - 64));
      g.rotate(sr() * TAU);
      g.fillStyle = cols[i % 4];
      if (i % 5 === 0) { g.beginPath(); g.arc(0, 0, 3.2, 0, TAU); g.fill(); }
      else g.fillRect(-5, -2, 10, 4);
      g.restore();
    }
    for (const [rx, ry] of [[A.x + 54, A.y + 66], [A.x + A.w - 54, A.y + 66],
                            [A.x + 54, A.y + A.h - 48], [A.x + A.w - 54, A.y + A.h - 48]]) {
      g.fillStyle = 'rgba(242,183,5,.75)';
      starPath(g, rx, ry, 17, -Math.PI / 2); g.fill();
      g.strokeStyle = 'rgba(199,141,0,.8)'; g.lineWidth = 2.4; g.stroke();
      g.fillStyle = CORAL; g.beginPath(); g.arc(rx, ry, 5, 0, TAU); g.fill();
    }
  }
  /* scalloped curtain hem along the top of the ring */
  for (let x = A.x + 6; x < A.x + A.w - 6; x += 46) {
    g.fillStyle = CORAL_DARK;
    g.beginPath(); g.arc(x + 23, A.y + 4, 23, 0, Math.PI); g.fill();
    g.fillStyle = MUSTARD;
    g.beginPath(); g.arc(x + 23, A.y + 27, 4.5, 0, TAU); g.fill();
  }
  g.restore();
  g.strokeStyle = INK; g.lineWidth = 3; rr(g, A.x + 6, A.y + 6, A.w - 12, A.h - 12, 26); g.stroke();

  /* the brain panel: a pinned paper card */
  const P = PANEL;
  g.fillStyle = 'rgba(5,22,20,.65)'; rr(g, P.x + 7, P.y + 10, P.w, P.h, 24); g.fill();
  g.fillStyle = PAPER; rr(g, P.x, P.y, P.w, P.h, 24); g.fill();
  g.strokeStyle = INK; g.lineWidth = 3.5; rr(g, P.x, P.y, P.w, P.h, 24); g.stroke();
  g.strokeStyle = 'rgba(199,58,38,.55)'; g.lineWidth = 2; g.setLineDash([7, 7]);
  rr(g, P.x + 9, P.y + 9, P.w - 18, P.h - 18, 18); g.stroke(); g.setLineDash([]);
  for (const px of [P.x + 34, P.x + P.w - 34]) {           // brass pins
    g.fillStyle = MUSTARD; g.beginPath(); g.arc(px, P.y + 20, 8, 0, TAU); g.fill();
    g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(px - 2.5, P.y + 17.5, 2.6, 0, TAU); g.fill();
  }
  return c;
}

function buildMenuBg() {
  const [c, g] = makeCanvas(W, H, Math.max(1, canvas.width / W));
  tentStripes(g, 0.085);
  /* printed stars in the canvas of the tent */
  let s = 1234567;
  const srnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {
    g.fillStyle = 'rgba(247,235,208,' + (0.12 + srnd() * 0.3) + ')';
    starPath(g, srnd() * W, srnd() * H * 0.78, 3 + srnd() * 6, srnd() * TAU);
    g.fill();
  }
  bunting(g, 6, 34, portrait ? 34 : 30);
  bunting(g, portrait ? 74 : 58, 26, portrait ? 26 : 22);
  /* stage floor */
  const fy = H - (portrait ? 150 : 96);
  g.fillStyle = '#8a5a33';
  g.beginPath(); g.ellipse(W / 2, fy + 190, W * 0.72, 215, 0, 0, TAU); g.fill();
  g.save();
  g.beginPath(); g.ellipse(W / 2, fy + 190, W * 0.72, 215, 0, 0, TAU); g.clip();
  g.strokeStyle = 'rgba(60,36,16,.55)'; g.lineWidth = 3;
  for (let x = -W; x < W * 2; x += 74) { g.beginPath(); g.moveTo(x, fy - 40); g.lineTo(x - 130, H + 60); g.stroke(); }
  g.fillStyle = PAPER;
  g.beginPath(); g.ellipse(W / 2, fy + 178, W * 0.60, 178, 0, 0, TAU); g.fill();
  g.strokeStyle = CORAL; g.lineWidth = 12;
  g.beginPath(); g.ellipse(W / 2, fy + 178, W * 0.44, 128, 0, 0, TAU); g.stroke();
  g.strokeStyle = TEAL; g.lineWidth = 4; g.setLineDash([4, 11]);
  g.beginPath(); g.ellipse(W / 2, fy + 178, W * 0.44 + 22, 144, 0, 0, TAU); g.stroke();
  g.setLineDash([]);
  g.restore();
  g.strokeStyle = INK; g.lineWidth = 3.5;
  g.beginPath(); g.ellipse(W / 2, fy + 190, W * 0.72, 215, 0, Math.PI, TAU); g.stroke();
  return c;
}

/* ---------------- characters (all original, all drawn in code) ---------------- */
const FOX = '#e9783c', FOX_DEEP = '#c4552a', CREAM_FUR = '#fdf1d7';
function outline(c, w) { c.strokeStyle = INK; c.lineWidth = w || 3.4; c.lineJoin = 'round'; c.stroke(); }

function drawPip(c, x, y, s, o) {
  o = o || {};
  const f = o.facing || 1, ph = o.phase || 0, sp = o.speed || 0;
  const bob = -Math.abs(Math.sin(ph)) * 5 * sp + Math.sin((o.time || 0) * 2.2) * 1.6;
  c.save();
  if (o.alpha != null) c.globalAlpha = o.alpha;
  c.fillStyle = 'rgba(23,37,43,.22)';
  ellipse(c, x, y + 40 * s, 30 * s, 8.5 * s); c.fill();
  c.translate(x, y + bob * s);
  c.scale(f * s * (1 + (o.squash || 0) * 0.1), s * (1 - (o.squash || 0) * 0.12));
  c.rotate(clamp((o.lean || 0) * f, -0.16, 0.16));

  /* tail, huge and pleased with itself */
  const wag = Math.sin(ph * 0.7 + (o.time || 0) * 3) * 6;
  c.fillStyle = FOX;
  c.beginPath();
  c.moveTo(-12, 22);
  c.bezierCurveTo(-52, 30, -66, 2 + wag, -54, -18 + wag);
  c.bezierCurveTo(-44, -34 + wag, -22, -26, -16, -6);
  c.bezierCurveTo(-12, 6, -8, 14, -12, 22);
  c.closePath(); c.fill(); outline(c);
  c.fillStyle = CREAM_FUR;
  c.beginPath();
  c.moveTo(-54, -18 + wag);
  c.bezierCurveTo(-44, -34 + wag, -22, -26, -17, -10);
  c.bezierCurveTo(-30, -6, -38, -12, -44, -4);
  c.bezierCurveTo(-52, -6, -56, -10, -54, -18 + wag);
  c.closePath(); c.fill();

  /* scarf tail streaming behind */
  const flap = Math.sin((o.time || 0) * 9 + ph) * (4 + sp * 7);
  c.fillStyle = TEAL;
  c.beginPath();
  c.moveTo(-8, -14);
  c.bezierCurveTo(-26 - sp * 18, -22 + flap, -36 - sp * 24, -10 + flap, -42 - sp * 28, 0 + flap);
  c.lineTo(-34 - sp * 24, 7 + flap);
  c.bezierCurveTo(-28 - sp * 18, 2, -16, -2, -6, -2);
  c.closePath(); c.fill(); outline(c, 3);
  c.strokeStyle = MUSTARD; c.lineWidth = 3;
  c.beginPath(); c.moveTo(-46 - sp * 32, -2 + flap); c.lineTo(-38 - sp * 28, 6 + flap); c.stroke();

  /* feet */
  for (const [fx, p] of [[-13, 0], [14, Math.PI]]) {
    const step = Math.sin(ph + p) * 9 * sp, lift = Math.max(0, Math.cos(ph + p)) * 6 * sp;
    c.fillStyle = INK;
    ellipse(c, fx + step, 39 - lift, 10.5, 6); c.fill();
  }
  /* body */
  c.fillStyle = FOX; ellipse(c, 0, 14, 24, 26); c.fill(); outline(c);
  c.fillStyle = CREAM_FUR; ellipse(c, 4, 20, 14.5, 18); c.fill();
  /* arms */
  for (const [ax, p] of [[-21, Math.PI], [22, 0]]) {
    const swing = Math.sin(ph + p) * 0.7 * sp + (o.armsUp || o.mood === 'proud' ? -2.2 : 0.25);
    c.save(); c.translate(ax, 2); c.rotate(swing * (ax < 0 ? -1 : 1) * 0.8 + (ax < 0 ? 0.5 : -0.5));
    c.fillStyle = FOX_DEEP; ellipse(c, 0, 11, 7, 13); c.fill(); outline(c, 3);
    c.fillStyle = INK; ellipse(c, 0, 22, 6.4, 6); c.fill();
    c.restore();
  }
  /* scarf wrap */
  c.fillStyle = TEAL; ellipse(c, 1, -8, 21, 9.5, -0.06); c.fill(); outline(c, 3);
  c.fillStyle = MUSTARD; c.beginPath(); c.arc(14, -3, 5, 0, TAU); c.fill(); outline(c, 2.4);

  /* ears */
  for (const [ex, tilt] of [[-19, -0.28], [17, 0.22]]) {
    c.save(); c.translate(ex, -38); c.rotate(tilt + Math.sin(ph) * 0.06 * sp);
    c.fillStyle = FOX;
    c.beginPath(); c.moveTo(-11, 6); c.quadraticCurveTo(-9, -22, 1, -30);
    c.quadraticCurveTo(11, -20, 11, 6); c.closePath(); c.fill(); outline(c);
    c.fillStyle = INK;
    c.beginPath(); c.moveTo(-5.5, -13); c.quadraticCurveTo(-3, -24, 1, -30);
    c.quadraticCurveTo(7, -22, 7.5, -12); c.quadraticCurveTo(1, -17, -5.5, -13); c.closePath(); c.fill();
    c.fillStyle = '#f2a7a0';
    c.beginPath(); c.moveTo(-5, 3); c.quadraticCurveTo(-4, -12, 1, -17);
    c.quadraticCurveTo(6, -11, 6, 3); c.closePath(); c.fill();
    c.restore();
  }
  /* head */
  c.fillStyle = FOX; ellipse(c, 0, -30, 29, 25); c.fill(); outline(c);
  c.fillStyle = CREAM_FUR;
  c.beginPath();
  c.moveTo(-27, -22);
  c.bezierCurveTo(-24, -4, -8, 0, 2, -2);
  c.bezierCurveTo(20, 0, 29, -8, 28, -22);
  c.bezierCurveTo(18, -30, 12, -22, 2, -24);
  c.bezierCurveTo(-10, -22, -18, -30, -27, -22);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(233,79,55,.4)';
  ellipse(c, -19, -16, 6.5, 4); c.fill(); ellipse(c, 22, -16, 6.5, 4); c.fill();
  /* muzzle + nose */
  c.fillStyle = INK; ellipse(c, 8, -17, 6.4, 4.8); c.fill();
  c.fillStyle = 'rgba(255,255,255,.85)'; ellipse(c, 6, -19, 2.2, 1.5); c.fill();
  c.strokeStyle = INK; c.lineWidth = 2.6; c.lineCap = 'round';
  if (o.mood === 'shocked') { c.beginPath(); c.arc(8, -8, 4.6, 0, TAU); c.stroke(); }
  else if (o.mood === 'proud') { c.beginPath(); c.arc(8, -13, 8, 0.2, Math.PI - 0.2); c.stroke(); }
  else {
    c.beginPath(); c.moveTo(8, -12); c.quadraticCurveTo(8, -7, 2, -7);
    c.moveTo(8, -12); c.quadraticCurveTo(9, -6.5, 15, -8); c.stroke();
  }
  /* eyes */
  const lx = (o.lookX || 0) * f * 3.4 + 1.5, ly = (o.lookY || 0) * 2.6;
  if (o.dizzy) {
    c.strokeStyle = INK; c.lineWidth = 3;
    for (const ex of [-9, 15]) {
      c.beginPath();
      c.moveTo(ex - 5, -36); c.lineTo(ex + 5, -26);
      c.moveTo(ex + 5, -36); c.lineTo(ex - 5, -26); c.stroke();
    }
  } else if (!settings.calm && ((o.time || 0) % 3.7) < 0.11 && !o.mood) {
    c.strokeStyle = INK; c.lineWidth = 3.2; c.lineCap = 'round';
    for (const ex of [-9, 15]) { c.beginPath(); c.moveTo(ex - 6, -31); c.quadraticCurveTo(ex, -27, ex + 6, -31); c.stroke(); }
  } else {
    for (const ex of [-9, 15]) {
      c.fillStyle = '#fffdf4'; ellipse(c, ex, -31, 7.6, o.mood === 'shocked' ? 10.5 : 9); c.fill(); outline(c, 2.6);
      c.fillStyle = INK; ellipse(c, ex + lx, -30 + ly, 4.2, 5.6); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(ex + lx - 1.4, -33 + ly, 1.8, 0, TAU); c.fill();
    }
    c.strokeStyle = INK; c.lineWidth = 3.2;
    c.beginPath(); c.moveTo(-16, -43); c.quadraticCurveTo(-9, -47, -2, -44); c.stroke();
    c.beginPath(); c.moveTo(9, -44); c.quadraticCurveTo(16, -47, 22, -43); c.stroke();
  }
  /* head tuft */
  c.fillStyle = FOX_DEEP;
  c.beginPath(); c.moveTo(-4, -53); c.quadraticCurveTo(0, -64, 7, -66);
  c.quadraticCurveTo(6, -58, 10, -55); c.quadraticCurveTo(3, -50, -4, -53); c.closePath(); c.fill();
  c.restore();
  if (o.dizzy) drawDizzyStars(c, x, y - 66 * s, s, o.time || 0);
}

function drawDizzyStars(c, x, y, s, t) {
  for (let i = 0; i < 3; i++) {
    const a = t * 4.4 + i * TAU / 3;
    c.fillStyle = MUSTARD;
    starPath(c, x + Math.cos(a) * 30 * s, y + Math.sin(a) * 9 * s, 9 * s, a);
    c.fill(); c.strokeStyle = INK; c.lineWidth = 2; c.stroke();
  }
}

function drawMimic(c, x, y, s, o) {
  o = o || {};
  const f = o.facing || 1, t = o.time || 0, sp = o.speed || 0;
  const hover = Math.sin(t * 3.4) * 5 - (o.dizzy ? -8 : 0);
  c.save();
  if (o.alpha != null) c.globalAlpha = o.alpha;
  c.fillStyle = 'rgba(23,37,43,.20)';
  ellipse(c, x, y + 42 * s, (27 - hover * 0.5) * s, 8 * s); c.fill();
  c.translate(x, y + hover * s);
  c.scale(f * s * (1 + (o.squash || 0) * 0.1), s * (1 - (o.squash || 0) * 0.12));
  c.rotate(clamp((o.lean || 0) * f, -0.18, 0.18) + (o.dizzy ? Math.sin(t * 7) * 0.14 : 0));

  /* wings */
  const flap = o.dizzy ? 0.25 : 0.55 + Math.sin(t * (13 + sp * 9)) * 0.45;
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1); c.translate(12, -6); c.rotate(-0.5 + (1 - flap) * 0.7);
    c.scale(0.45 + flap * 0.55, 1);
    c.fillStyle = CORAL; ellipse(c, 30, -14, 34, 19, -0.35); c.fill(); outline(c);
    c.fillStyle = BERRY; ellipse(c, 26, 14, 26, 14, 0.4); c.fill(); outline(c);
    c.fillStyle = MUSTARD;
    c.beginPath(); c.arc(38, -18, 8, 0, TAU); c.fill();
    c.beginPath(); c.arc(18, -8, 5, 0, TAU); c.fill();
    c.fillStyle = PAPER;
    c.beginPath(); c.arc(38, -18, 3.6, 0, TAU); c.fill();
    c.beginPath(); c.arc(28, 14, 4.5, 0, TAU); c.fill();
    c.restore();
  }
  /* dangling feet */
  for (const fx of [-10, 11]) {
    c.strokeStyle = INK; c.lineWidth = 3.4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(fx, 30); c.quadraticCurveTo(fx + 3, 40, fx + Math.sin(t * 5 + fx) * 4, 45); c.stroke();
    c.fillStyle = MUSTARD; ellipse(c, fx + Math.sin(t * 5 + fx) * 4 + 3, 47, 8, 5); c.fill(); outline(c, 2.6);
  }
  /* plush body */
  c.fillStyle = '#0f6f63'; ellipse(c, 0, 12, 23, 27); c.fill(); outline(c);
  c.fillStyle = MINT; ellipse(c, 2, 18, 14, 19); c.fill();
  c.strokeStyle = 'rgba(15,111,99,.55)'; c.lineWidth = 3;
  for (const yy of [8, 18, 28]) { c.beginPath(); c.moveTo(-9, yy); c.quadraticCurveTo(2, yy + 5, 13, yy); c.stroke(); }
  /* little arms, always reaching for what you want */
  for (const side of [-1, 1]) {
    c.save(); c.translate(side * 20, 4);
    c.rotate(side * (o.reaching ? -1.15 : 0.55) + Math.sin(t * 6 + side) * 0.12);
    c.fillStyle = '#0f6f63'; ellipse(c, 0, 10, 6.5, 12); c.fill(); outline(c, 3);
    c.fillStyle = MINT; c.beginPath(); c.arc(0, 21, 6, 0, TAU); c.fill(); outline(c, 2.4);
    c.restore();
  }
  /* antennae with bells */
  for (const side of [-1, 1]) {
    const sway = Math.sin(t * 5.2 + side * 2) * 5;
    c.strokeStyle = INK; c.lineWidth = 3.4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(side * 9, -52);
    c.bezierCurveTo(side * 14, -72, side * 30 + sway, -76, side * 36 + sway, -66); c.stroke();
    c.fillStyle = MUSTARD; c.beginPath(); c.arc(side * 36 + sway, -63, 7.5, 0, TAU); c.fill(); outline(c, 2.8);
    c.strokeStyle = INK; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(side * 36 + sway - 6, -59); c.lineTo(side * 36 + sway + 6, -59); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(side * 36 + sway - 2.4, -66, 2.2, 0, TAU); c.fill();
  }
  /* the mirror mask — it wears your habits */
  c.fillStyle = MUSTARD; ellipse(c, 0, -30, 30, 33); c.fill(); outline(c);
  c.fillStyle = '#dff3ea'; ellipse(c, 0, -30, 25.5, 28.5); c.fill(); outline(c, 3);
  c.save(); c.translate(0, -30); c.rotate(0.42);
  c.fillStyle = 'rgba(159,216,199,.55)'; rr(c, -17, -26, 9, 52, 5); c.fill();
  c.fillStyle = 'rgba(255,255,255,.7)'; rr(c, -4, -28, 5, 56, 3); c.fill();
  c.restore();
  c.fillStyle = 'rgba(21,145,123,.14)'; ellipse(c, 8, -8, 16, 9); c.fill();
  for (let i = 0; i < 8; i++) {                       // studs around the frame
    const a = i * TAU / 8 + 0.4;
    c.fillStyle = CORAL;
    c.beginPath(); c.arc(Math.cos(a) * 28.5, -30 + Math.sin(a) * 31.5, 3.2, 0, TAU); c.fill();
  }
  const lx = (o.lookX || 0) * f * 4, ly = (o.lookY || 0) * 3;
  if (o.dizzy) {
    c.strokeStyle = INK; c.lineWidth = 3.2; c.lineCap = 'round';
    for (const ex of [-10, 11]) {
      c.beginPath();
      for (let i = 0; i <= 26; i++) {
        const a = i / 26 * TAU * 1.7, r = i / 26 * 7.5;
        const px = ex + Math.cos(a) * r, py = -34 + Math.sin(a) * r;
        i ? c.lineTo(px, py) : c.moveTo(px, py);
      }
      c.stroke();
    }
    c.beginPath(); c.arc(1, -10, 5, 0, TAU); c.stroke();
  } else if (!settings.calm && ((t + 1.7) % 4.3) < 0.11 && !o.mood) {
    c.strokeStyle = INK; c.lineWidth = 3.2; c.lineCap = 'round';
    for (const ex of [-10, 11]) { c.beginPath(); c.moveTo(ex - 6, -34); c.quadraticCurveTo(ex, -30, ex + 6, -34); c.stroke(); }
    c.beginPath(); c.moveTo(-5, -14); c.quadraticCurveTo(1, -9, 8, -14); c.stroke();
  } else {
    for (const ex of [-10, 11]) {
      c.fillStyle = INK; ellipse(c, ex + lx, -34 + ly, 5.4, o.squint ? 4.2 : o.mood === 'shocked' ? 10 : 8.6); c.fill();
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(ex + lx - 1.8, -38 + ly, 2.3, 0, TAU); c.fill();
      c.beginPath(); c.arc(ex + lx + 2, -30 + ly, 1.2, 0, TAU); c.fill();
    }
    c.strokeStyle = INK; c.lineWidth = 3.4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-17, -48); c.quadraticCurveTo(-10, -52, -3, -49); c.stroke();
    c.beginPath(); c.moveTo(5, -49); c.quadraticCurveTo(12, -52, 18, -48); c.stroke();
    /* a small, knowing smile */
    c.lineWidth = 3;
    c.beginPath();
    if (o.mood === 'shocked') { c.arc(1, -11, 4.6, 0, TAU); }
    else if (o.smug || o.mood === 'smug') { c.moveTo(-7, -15); c.quadraticCurveTo(3, -7, 13, -17); }
    else { c.moveTo(-5, -14); c.quadraticCurveTo(1, -9, 8, -14); }
    c.stroke();
  }
  c.fillStyle = 'rgba(233,79,55,.38)';
  ellipse(c, -18, -20, 6, 3.8); c.fill(); ellipse(c, 19, -20, 6, 3.8); c.fill();
  c.restore();
  if (o.dizzy) drawDizzyStars(c, x, y - 76 * s, s, t);
}

/* ---------------- props ---------------- */
function drawStar(c, o, isGuess) {
  const age = clock - o.born;
  const pop = age < 0.28 ? 0.4 + 0.6 * (1 - (1 - age / 0.28) ** 3) + Math.sin(age / 0.28 * Math.PI) * 0.18 : 1;
  const bob = settings.calm ? 0 : Math.sin(clock * 2.6 + o.wob) * 5;
  const r = (o.gold ? 31 : 26) * pop, y = o.y + bob;
  c.fillStyle = 'rgba(23,37,43,.20)';
  ellipse(c, o.x, o.y + 30, r * 0.72, 7); c.fill();

  if (o.gold && !settings.calm) {                       // sun rays
    c.save(); c.translate(o.x, y); c.rotate(clock * 0.7);
    c.fillStyle = 'rgba(242,183,5,.38)';
    for (let i = 0; i < 12; i++) {
      c.rotate(TAU / 12);
      c.beginPath(); c.moveTo(0, -r - 4); c.lineTo(6, -r - 22); c.lineTo(-6, -r - 22); c.closePath(); c.fill();
    }
    c.restore();
  }
  if (isGuess) {
    /* the Mimic's public guess: dashed ring, eye tag, no take-backs */
    c.save();
    c.strokeStyle = CORAL_DARK; c.lineWidth = 4.5;
    c.setLineDash([11, 9]); c.lineDashOffset = settings.calm ? 0 : -clock * 34;
    c.beginPath(); c.arc(o.x, y, r + 17 + Math.sin(clock * 4) * 2.5, 0, TAU); c.stroke();
    c.setLineDash([]);
    c.restore();
  }
  const rot = -Math.PI / 2 + (settings.calm ? 0 : Math.sin(clock * 1.7 + o.wob) * 0.13);
  c.fillStyle = '#fff7e6'; starPath(c, o.x, y + 3, r + 4.5, rot); c.fill();
  c.strokeStyle = INK; c.lineWidth = 3.4; c.lineJoin = 'round'; c.stroke();
  c.fillStyle = o.colour.hex; starPath(c, o.x, y, r, rot); c.fill();
  c.fillStyle = 'rgba(255,255,255,.34)'; ellipse(c, o.x - r * 0.22, y - r * 0.42, r * 0.34, r * 0.17, -0.5); c.fill();
  /* a face that wants to be caught */
  c.fillStyle = INK;
  ellipse(c, o.x - 6.5, y - 2, 3.1, 4.6); c.fill();
  ellipse(c, o.x + 6.5, y - 2, 3.1, 4.6); c.fill();
  c.fillStyle = '#fff';
  c.beginPath(); c.arc(o.x - 7.5, y - 4, 1.3, 0, TAU); c.fill();
  c.beginPath(); c.arc(o.x + 5.5, y - 4, 1.3, 0, TAU); c.fill();
  c.strokeStyle = INK; c.lineWidth = 2.6; c.lineCap = 'round';
  c.beginPath(); c.arc(o.x, y + 3, 6, 0.25, Math.PI - 0.25); c.stroke();
  if (!settings.calm && Math.sin(clock * 3.4 + o.wob * 3) > 0.72) {
    c.fillStyle = '#fff7e6';
    starPath(c, o.x + r * 0.95, y - r * 0.8, 8, clock * 3, 0.28); c.fill();
  }
}

/* The GUESS tag is drawn after both actors, so the moth can never sit on
   the one piece of information the whole game is about. When a spotlight
   pot has built up, the tag carries its price. */
function drawGuessTag(c, o, showPot) {
  const bob = settings.calm ? 0 : Math.sin(clock * 2.6 + o.wob) * 5;
  const r = o.gold ? 31 : 26;
  const amount = showPot && pot > 0 ? pot * (frenzy ? 2 : 1) : 0;
  const label = amount ? 'GUESS +' + amount : 'GUESS';
  const w = amount ? 142 : 94;
  const cx = showPot ? clamp(o.x, ARENA.x + w / 2 + 4, ARENA.x + ARENA.w - w / 2 - 4) : o.x;
  const ty = Math.max(showPot ? ARENA.y + 20 : 20, o.y + bob - r - 34);
  c.save();
  c.fillStyle = amount ? MUSTARD : INK; rr(c, cx - w / 2, ty - 14, w, 27, 14); c.fill();
  c.strokeStyle = INK; c.lineWidth = 2.4; c.stroke();
  c.fillStyle = CORAL; rr(c, cx - w / 2, ty - 14, w, 27, 14);
  c.save(); c.clip(); c.fillRect(cx - w / 2, ty + 6, w, 8); c.restore();
  c.fillStyle = '#fff7e6'; ellipse(c, cx - w / 2 + 16, ty, 9.5, 6.5); c.fill();
  c.fillStyle = INK; c.beginPath(); c.arc(cx - w / 2 + 16, ty, 3.6, 0, TAU); c.fill();
  text(c, label, cx + 13, ty + 5.5, F(14.5, 800), amount ? INK : '#fff7e6', 'center', 1.2);
  c.restore();
}

function drawPopper(c, p) {
  const t = clamp(p.t / 0.95, 0, 1);
  if (p.blown) return;
  c.save();
  c.fillStyle = 'rgba(233,79,55,' + (0.10 + t * 0.16) + ')';
  c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill();
  c.strokeStyle = CORAL_DARK; c.lineWidth = 3.5; c.setLineDash([9, 8]);
  c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.stroke(); c.setLineDash([]);
  c.strokeStyle = CORAL; c.lineWidth = 6;
  c.beginPath(); c.arc(p.x, p.y, p.r * (1 - t) + 14, 0, TAU); c.stroke();
  /* party cone, trembling */
  const jig = settings.calm ? 0 : Math.sin(clock * 46) * 3 * t;
  c.translate(p.x + jig, p.y); c.rotate(-0.5 + jig * 0.02);
  c.fillStyle = BERRY;
  c.beginPath(); c.moveTo(-17, -20); c.lineTo(17, -20); c.lineTo(3, 26); c.closePath(); c.fill(); outline(c, 3.2);
  c.strokeStyle = MUSTARD; c.lineWidth = 5; c.lineCap = 'round';
  for (const [x1, y1, x2, y2] of [[-13, -8, 13, -14], [-8, 4, 9, -1], [-3, 15, 6, 11]]) {
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  }
  c.fillStyle = PAPER; ellipse(c, 0, -20, 18, 6.5); c.fill(); outline(c, 3);
  c.restore();
}

function drawThought(c) {
  if (!prediction || state !== 'playing' || mimic.dizzy > 0 || banner
      || floaters.some(f => f.prio >= 2 && f.t < 0.65)) return;  // one shout at a time
  const orb = orbs.find(o => o.id === prediction.orbId);
  if (!orb) return;
  const x = clamp(mimic.x + 62, ARENA.x + 56, ARENA.x + ARENA.w - 56);
  const y = Math.max(ARENA.y + 44, mimic.y - 92);
  c.save();
  c.fillStyle = 'rgba(255,247,230,.96)';
  for (const [bx, by, r] of [[mimic.x + 26, mimic.y - 62, 6], [mimic.x + 42, mimic.y - 78, 9]]) {
    c.beginPath(); c.arc(bx, by, r, 0, TAU); c.fill();
    c.strokeStyle = INK; c.lineWidth = 2.4; c.stroke();
  }
  rr(c, x - 48, y - 26, 96, 52, 24); c.fill();
  c.strokeStyle = INK; c.lineWidth = 3; c.stroke();
  c.fillStyle = orb.colour.hex;
  starPath(c, x - 24, y, 16, -Math.PI / 2); c.fill();
  c.strokeStyle = INK; c.lineWidth = 2.6; c.lineJoin = 'round'; c.stroke();
  text(c, Math.round(prediction.confidence * 100) + '%', x + 16, y + 8, D(23), INK, 'center');
  c.restore();
}

/* ---------------- HUD + the Mimic's brain ---------------- */
function drawHUD(c) {
  const top = portrait ? 162 : 98;
  const cx = portrait ? W / 2 : 496;
  if (mode === 'versus') {
    text(c, 'PIP', 32, portrait ? 48 : 34, F(15, 800), '#f2a7a0', 'left', 3);
    text(c, Math.round(shownScore).toLocaleString('en-GB'), 30, portrait ? 98 : 80, D(portrait ? 50 : 44), PAPER);
    const rx = portrait ? W - 32 : 946;
    text(c, 'MIMIC', rx, portrait ? 140 : 34, F(15, 800), MINT, 'right', 3);
    text(c, Math.round(shownScore2).toLocaleString('en-GB'), rx, portrait ? 188 : 80, D(portrait ? 50 : 44), PAPER, 'right');
  } else {
    text(c, 'SCORE', 32, portrait ? 48 : 34, F(15, 800), MUSTARD, 'left', 3.5);
    text(c, Math.round(shownScore).toLocaleString('en-GB'), 30, portrait ? 98 : 80, D(portrait ? 52 : 46), PAPER);
    if (best && portrait) text(c, 'BEST ' + best.toLocaleString('en-GB'), 32, 130, F(17, 800), '#9fc3b2', 'left', 1.5);
    if (best && !portrait) text(c, 'BEST ' + best.toLocaleString('en-GB'), 232, 34, F(14, 800), '#9fc3b2', 'left', 1.5);
  }
  /* clock */
  const urgent = timeLeft <= 10 && state === 'playing';
  const pulse = urgent && !settings.calm ? 1 + Math.sin(clock * 9) * 0.06 : 1;
  c.save(); c.translate(cx, portrait ? 74 : 58); c.scale(pulse, pulse);
  text(c, String(Math.ceil(timeLeft)), 0, portrait ? 26 : 22, D(portrait ? 66 : 56), urgent ? '#ff8a70' : PAPER, 'center');
  c.restore();
  const bw = portrait ? 300 : 330, bx = cx - bw / 2, by = portrait ? 122 : 76;
  c.fillStyle = 'rgba(247,235,208,.18)'; rr(c, bx, by, bw, 11, 6); c.fill();
  const frac = clamp(timeLeft / ROUND_SECONDS, 0, 1);
  c.fillStyle = frenzy ? CORAL : TEAL;
  if (frac > 0.004) { rr(c, bx, by, Math.max(11, bw * frac), 11, 6); c.fill(); }
  c.strokeStyle = 'rgba(247,235,208,.5)'; c.lineWidth = 1.6; rr(c, bx, by, bw, 11, 6); c.stroke();
  const frenzyX = bx + bw * (FRENZY_AT / ROUND_SECONDS);
  c.fillStyle = MUSTARD; c.fillRect(frenzyX - 1.5, by - 4, 3, 19);
  if (frenzy && state !== 'ended') {
    if (portrait) text(c, 'FRENZY ×2', cx, by + 38, F(18, 800), '#ff8a70', 'center', 2.5);
    else text(c, 'FRENZY ×2', bx + bw + 18, by + 11, F(14, 800), '#ff8a70', 'left', 2);
  }

  /* combo + dash */
  if (mode === 'solo' && state !== 'ended') {
    const x = portrait ? W - 34 : 946;
    if (combo >= 2) {
      const pop = 1 + Math.max(0, comboT - 3.15) * 0.9;
      c.save(); c.translate(x, portrait ? 152 : 52); c.scale(pop, pop); c.rotate(-0.04);
      text(c, '×' + mult(), 0, 16, D(portrait ? 54 : 48), MUSTARD, 'right');
      c.restore();
      text(c, combo + ' STAR COMBO', x, portrait ? 196 : 34, F(portrait ? 17 : 13.5, 800), '#f2c94c', 'right', 1.6);
      c.fillStyle = 'rgba(247,235,208,.18)'; rr(c, x - 132, portrait ? 182 : 74, 132, 8, 4); c.fill();
      c.fillStyle = MUSTARD; rr(c, x - 132, portrait ? 182 : 74, 132 * clamp(comboT / 3.4, 0, 1), 8, 4); c.fill();
    } else {
      text(c, 'COMBO', x, portrait ? 140 : 34, F(portrait ? 18 : 15, 800), '#9fc3b2', 'right', 3);
      text(c, '×1', x, portrait ? 186 : 80, D(40), 'rgba(247,235,208,.55)', 'right');
    }
  }
}

function drawHeatmap(c, x, y, w, h) {
  const heat = zoneHeat();                       // decayed scorer data, see zoneHeat()
  const total = heat.reduce((a, b) => a + b, 0);
  const max = Math.max(...heat);
  const gap = 5, cw = (w - gap * 2) / 3, ch = (h - gap * 2) / 3;
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const v = max ? heat[j * 3 + i] / max : 0;
    const cx = x + i * (cw + gap), cy = y + j * (ch + gap);
    c.fillStyle = total
      ? 'rgba(' + Math.round(lerp(241, 233, v)) + ',' + Math.round(lerp(221, 79, v)) + ',' + Math.round(lerp(182, 55, v)) + ',1)'
      : '#f1ddb6';
    rr(c, cx, cy, cw, ch, 8); c.fill();
    c.strokeStyle = 'rgba(23,37,43,.55)'; c.lineWidth = 2; c.stroke();
    if (heat[j * 3 + i]) {
      /* share of the decayed table, not a fake integer count */
      const pct = heat[j * 3 + i] / total * 100;
      text(c, pct < 0.5 ? '<1%' : Math.round(pct) + '%', cx + cw / 2, cy + ch / 2 + 6,
           F(16, 800), v > 0.55 ? '#fff7e6' : '#7a5a33', 'center');
    }
  }
  /* where you are standing right now */
  const z = zoneOf(player.x, player.y);
  const zx = x + (z % 3) * (cw + gap), zy = y + Math.floor(z / 3) * (ch + gap);
  c.strokeStyle = TEAL; c.lineWidth = 4; rr(c, zx - 2.5, zy - 2.5, cw + 5, ch + 5, 10); c.stroke();
}

function drawPanel(c) {
  const P = PANEL;
  const orb = prediction && orbs.find(o => o.id === prediction.orbId);
  const conf = prediction ? Math.round(prediction.confidence * 100) : 0;
  const notes = mimicNotes();
  if (state === 'ended' && stats) {
    /* curtain call, not last round's guess left pinned to the board */
    const cx = P.x + P.w / 2, big = portrait ? 30 : 26;
    text(c, 'CURTAIN CALL', cx, P.y + 58, D(big), CORAL_DARK, 'center', 2);
    text(c, 'what the moth learned', cx, P.y + 90, F(portrait ? 20 : 15, 700), '#6b5c40', 'center');
    const rows = [
      ['Read you', stats.resolved ? Math.round(stats.read / stats.resolved * 100) + '%' : '—'],
      ['Fooled it', stats.fooled + '×'], ['Pots snatched', stats.snatched + '×'],
      ['Choices studied', String(model.samples)],
    ];
    rows.forEach(([k, v], i) => {
      const y = P.y + 140 + i * (portrait ? 38 : 52);
      text(c, k, P.x + 34, y, F(portrait ? 21 : 16, 700), '#5c5140');
      text(c, v, P.x + P.w - 34, y, F(portrait ? 24 : 19, 800), PINE, 'right');
    });
    if (!portrait) drawHeatmap(c, P.x + 52, P.y + 368, P.w - 104, 110);
    return;
  }

  if (portrait) {
    text(c, "THE MIMIC'S BRAIN", P.x + 58, P.y + 48, D(28), PINE, 'left', 0.5);
    text(c, 'learned from you, live', P.x + 30, P.y + 78, F(20, 700), '#6b5c40');
    if (orb) {
      c.fillStyle = orb.colour.hex; starPath(c, P.x + 64, P.y + 150, 32, -Math.PI / 2); c.fill();
      c.strokeStyle = INK; c.lineWidth = 3; c.lineJoin = 'round'; c.stroke();
      text(c, conf + '%', P.x + 112, P.y + 152, D(50), CORAL_DARK);
      text(c, 'sure you take it', P.x + 112, P.y + 184, F(20, 700), '#6b5c40');
    }
    text(c, stats ? 'Read you ' + stats.read + ' of ' + stats.resolved + '  ·  Fooled ' + stats.fooled : '',
         P.x + 30, P.y + 246, F(23, 800), PINE);
    drawHeatmap(c, P.x + 338, P.y + 58, 164, 164);
    text(c, 'WHERE YOU GO LATELY', P.x + 420, P.y + 274, F(14, 800), '#6b5c40', 'center', 1);
    notes.slice(0, 4).forEach((n, i) => {
      const y = P.y + 66 + i * 56;
      text(c, n.label, P.x + 528, y, F(20, 700), '#5c5140');
      text(c, n.value, P.x + 528, y + 30, F(24, 800), n.hex || PINE);
    });
    return;
  }

  const cx = P.x + P.w / 2;
  text(c, "THE MIMIC'S", cx, P.y + 52, D(26), PINE, 'center', 0.5);
  text(c, 'BRAIN', cx, P.y + 88, D(40), CORAL_DARK, 'center', 4);
  text(c, 'learned from you, live', cx, P.y + 114, F(15, 700), '#6b5c40', 'center');

  /* its current guess */
  const gy = P.y + 124;
  c.fillStyle = '#fff6e0'; rr(c, P.x + 24, gy, P.w - 48, 118, 16); c.fill();
  c.strokeStyle = 'rgba(23,37,43,.7)'; c.lineWidth = 2.4; c.stroke();
  text(c, 'ITS GUESS', P.x + 42, gy + 30, F(13.5, 800), '#6b5c40', 'left', 2.4);
  if (orb) {
    c.strokeStyle = CORAL_DARK; c.lineWidth = 3.4; c.setLineDash([7, 6]);
    c.lineDashOffset = settings.calm ? 0 : -clock * 26;
    c.beginPath(); c.arc(P.x + 74, gy + 68, 30, 0, TAU); c.stroke(); c.setLineDash([]);
    c.fillStyle = orb.colour.hex; starPath(c, P.x + 74, gy + 68, 21, -Math.PI / 2); c.fill();
    c.strokeStyle = INK; c.lineWidth = 2.8; c.lineJoin = 'round'; c.stroke();
    text(c, conf + '%', P.x + 122, gy + 74, D(42), CORAL_DARK);
    text(c, 'sure', P.x + 124, gy + 95, F(14.5, 700), '#6b5c40');
    /* confidence gauge */
    c.fillStyle = '#e6d3a8'; rr(c, P.x + 42, gy + 101, P.w - 84, 9, 5); c.fill();
  }
  if (prediction) {
    c.fillStyle = CORAL;
    rr(c, P.x + 42, gy + 101, Math.max(9, (P.w - 84) * prediction.confidence), 9, 5); c.fill();
  }

  /* heatmap */
  const hy = gy + 146;
  text(c, 'WHERE YOU GO LATELY', cx, hy, F(13.5, 800), '#6b5c40', 'center', 1.6);
  drawHeatmap(c, P.x + 52, hy + 13, P.w - 104, 110);

  /* field notes */
  let ny = hy + 154;
  text(c, 'FIELD NOTES ON YOU', cx, ny, F(13.5, 800), '#6b5c40', 'center', 2.4);
  ny += 10;
  notes.forEach(n => {
    ny += 25;
    c.strokeStyle = 'rgba(122,106,77,.35)'; c.lineWidth = 1.6; c.setLineDash([2, 5]);
    c.beginPath(); c.moveTo(P.x + 30, ny + 6); c.lineTo(P.x + P.w - 30, ny + 6); c.stroke(); c.setLineDash([]);
    text(c, n.label, P.x + 30, ny, F(15, 700), '#5c5140');
    if (n.hex) {
      c.font = F(16.5, 800);
      c.fillStyle = n.hex;
      c.beginPath(); c.arc(P.x + P.w - 44 - c.measureText(n.value).width, ny - 5, 7, 0, TAU); c.fill();
      c.strokeStyle = INK; c.lineWidth = 2; c.stroke();
    }
    text(c, n.value, P.x + P.w - 30, ny, F(16.5, 800), PINE, 'right');
  });

  if (stats) {
    text(c, 'READ YOU  ' + stats.read + ' / ' + stats.resolved, cx, P.y + P.h - 40, F(16, 800), PINE, 'center', 1.2);
    text(c, model.samples + ' ' + choiceWord(model.samples) + ' studied', cx, P.y + P.h - 17, F(13.5, 700), '#6b5c40', 'center');
  }
}

/* ---------------- scenes ---------------- */
function drawParticles(c) {
  for (const p of particles) {
    c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
    c.globalAlpha = p.ambient ? 0.75 : clamp(1 - p.t / p.life, 0, 1);
    c.fillStyle = p.colour;
    if (p.round) { c.beginPath(); c.arc(0, 0, p.w / 2, 0, TAU); c.fill(); }
    else c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    c.restore();
  }
  c.globalAlpha = 1;
}
function drawFloaters(c) {
  for (const f of floaters) {
    const a = clamp(1 - Math.max(0, f.t - 0.65) / 0.4, 0, 1);
    const pop = f.t < 0.14 ? 0.6 + f.t / 0.14 * 0.55 : 1.15 - Math.min(0.15, (f.t - 0.14) * 0.6);
    c.save(); c.globalAlpha = a; c.translate(f.x, f.y); c.scale(pop, pop); c.rotate(-0.03);
    c.font = D(f.size); c.textAlign = 'center';
    c.lineWidth = 7; c.strokeStyle = INK; c.lineJoin = 'round';
    c.strokeText(f.text, 0, 0);
    c.fillStyle = f.colour; c.fillText(f.text, 0, 0);
    c.restore();
  }
}
function actorOpts(a, extra) {
  const sp = clamp(Math.hypot(a.vx, a.vy) / 380, 0, 1);
  return Object.assign({ facing: a.facing, phase: a.phase, lookX: a.lookX, lookY: a.lookY,
    squash: a.squash, speed: sp, time: clock, lean: clamp(a.vx / 2600, -0.16, 0.16),
    dizzy: a.dizzy > 0 || a.stun > 0, mood: a.moodT > 0 ? a.mood : '' }, extra || {});
}

function drawArena(c) {
  if (!bgGame) bgGame = buildGameBg();
  c.drawImage(bgGame, 0, 0, W, H);
  drawHUD(c);
  drawPanel(c);
  c.save();
  if (shake && !settings.calm) c.translate(rand(-shake, shake), rand(-shake, shake));
  /* the tent notices: a fat pot earns a spotlight, frenzy lights the bulbs.
     Flat riso shapes only — no glow, nothing over the stars' faces. */
  if (state !== 'ended' && pot >= 500 && prediction) {
    const g = orbs.find(o => o.id === prediction.orbId);
    if (g) {
      c.fillStyle = 'rgba(242,183,5,.16)';
      c.beginPath(); c.moveTo(g.x - 14, ARENA.y + 8); c.lineTo(g.x + 14, ARENA.y + 8);
      c.lineTo(g.x + 78, g.y + 34); c.lineTo(g.x - 78, g.y + 34); c.closePath(); c.fill();
      c.fillStyle = 'rgba(242,183,5,.22)'; ellipse(c, g.x, g.y + 34, 80, 17); c.fill();
    }
  }
  if (frenzy && state !== 'ended') {
    for (let x = ARENA.x + 29, i = 0; x < ARENA.x + ARENA.w - 10; x += 46, i++) {
      const on = settings.calm || ((clock * 2 + i) % 2) < 1;
      c.fillStyle = on ? MUSTARD : CORAL;
      c.beginPath(); c.arc(x, ARENA.y + 27, on ? 7 : 5, 0, TAU); c.fill();
      c.strokeStyle = INK; c.lineWidth = 1.8; c.stroke();
    }
  }
  for (const p of poppers) drawPopper(c, p);
  for (const r of rings) {
    c.save(); c.globalAlpha = clamp(1 - r.t / 0.48, 0, 1) * 0.85;
    c.strokeStyle = r.colour; c.lineWidth = 5 * (1 - r.t / 0.48) + 1;
    c.beginPath(); c.arc(r.x, r.y, r.r, 0, TAU); c.stroke(); c.restore();
  }
  for (const o of orbs) drawStar(c, o, prediction && o.id === prediction.orbId && state !== 'ended');
  for (const g of ghosts) {
    const o = { facing: g.facing, phase: g.phase, time: clock, alpha: 0.30 * (1 - g.t / 0.3), speed: 1 };
    if (g.mimic) drawMimic(c, g.x, g.y, 1.0, o); else drawPip(c, g.x, g.y, 1.0, o);
  }
  /* dash readiness ring under Pip */
  if (state === 'playing' && player.dashCd <= 0) {
    c.strokeStyle = 'rgba(242,183,5,.85)'; c.lineWidth = 3.4;
    ellipse(c, player.x, player.y + 46, 38, 11); c.stroke();
  }
  /* snatch channel */
  if (mimic.channel > 0.02 && prediction) {
    const orb = orbs.find(o => o.id === prediction.orbId);
    if (orb) {
      c.strokeStyle = CORAL; c.lineWidth = 7; c.lineCap = 'round';
      c.beginPath(); c.arc(orb.x, orb.y, 52, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(mimic.channel / (prediction.channelTime || 0.30), 0, 1)); c.stroke();
    }
  }
  const drawP = () => drawPip(c, player.x, player.y, 1.0, actorOpts(player));
  const drawM = () => drawMimic(c, mimic.x, mimic.y, 0.86,
    actorOpts(mimic, { reaching: mimic.channel > 0, smug: prediction && prediction.confidence > 0.62,
      squint: prediction && prediction.confidence > 0.72 && state === 'playing' }));
  if (player.y < mimic.y) { drawP(); drawM(); } else { drawM(); drawP(); }
  drawThought(c);
  drawParticles(c);
  drawFloaters(c);
  if (prediction && state !== 'ended') {   // the guess outranks every shout
    const g = orbs.find(o => o.id === prediction.orbId);
    if (g) drawGuessTag(c, g, true);
  }
  c.restore();

  if (hintT > 0 && state === 'playing') {
    const a = clamp(hintT / 0.6, 0, 1);
    c.save(); c.globalAlpha = a;
    const msg = portrait ? 'Fool its guess — snatch the pot!'
      : mode === 'versus' ? 'Dashed ring = the guess. Fooling it builds a pot — race for it!'
                          : 'Fool its guess to build the pot — then snatch the ring!';
    c.font = F(portrait ? 21 : 19, 800);
    const w = c.measureText(msg).width + 52;
    const x = portrait ? ARENA.x + w / 2 + 12 : ARENA.x + ARENA.w / 2;  // clear of DASH
    const lowBusy = orbs.some(o => o.y > ARENA.y + ARENA.h - 78);
    const y = lowBusy && !orbs.some(o => o.y < ARENA.y + 86) ? ARENA.y + 40 : ARENA.y + ARENA.h - 26;
    c.fillStyle = INK; rr(c, x - w / 2, y - 24, w, 44, 22); c.fill();
    c.fillStyle = MUSTARD; c.beginPath(); c.arc(x - w / 2 + 26, y - 2, 7, 0, TAU); c.fill();
    text(c, msg, x + 12, y + 5, F(portrait ? 21 : 19, 800), '#fff7e6', 'center');
    c.restore();
  }
  if (banner) {
    const t = banner.t;
    const inT = clamp(t / 0.16, 0, 1), outT = clamp((banner.life - t) / 0.25, 0, 1);
    const s = (0.6 + 0.4 * (1 - (1 - inT) ** 3)) * (settings.calm ? 1 : 1 + Math.sin(Math.min(1, t / 0.3) * Math.PI) * 0.07);
    c.save();
    c.globalAlpha = Math.min(inT * 1.6, outT, 1);
    c.translate(ARENA.x + ARENA.w / 2, ARENA.y + ARENA.h * 0.34);
    c.scale(s, s); c.rotate(settings.calm ? 0 : -0.025);
    c.font = D(banner.size || 56); c.textAlign = 'center'; c.lineJoin = 'round';
    c.lineWidth = 14; c.strokeStyle = INK; c.strokeText(banner.text, 0, 0);
    c.fillStyle = banner.colour; c.fillText(banner.text, 0, 0);
    if (banner.sub) {
      c.font = F(20, 800); c.lineWidth = 7; c.strokeText(banner.sub, 0, 38);
      c.fillStyle = '#fff7e6'; c.fillText(banner.sub, 0, 38);
    }
    c.restore();
  }
  if (state === 'countdown') {
    const n = clamp(Math.ceil(countdownT / 0.55), 1, 3);
    const frac = 1 - ((countdownT / 0.55) % 1);
    c.save();
    c.fillStyle = 'rgba(9,32,29,.34)';
    rr(c, ARENA.x + 6, ARENA.y + 6, ARENA.w - 12, ARENA.h - 12, 26); c.fill();
    c.translate(ARENA.x + ARENA.w / 2, ARENA.y + ARENA.h / 2);
    const s = settings.calm ? 1 : 1.35 - frac * 0.35;
    c.scale(s, s);
    c.font = D(150); c.textAlign = 'center'; c.lineJoin = 'round';
    c.lineWidth = 20; c.strokeStyle = INK; c.strokeText(String(n), 0, 54);
    c.fillStyle = MUSTARD; c.fillText(String(n), 0, 54);
    c.restore();
    text(c, model.samples >= 3 ? 'Studied ' + model.samples + ' ' + choiceWord(model.samples) + '. Recent habits count most.' : 'It has never met you. Yet.',
         ARENA.x + ARENA.w / 2, ARENA.y + ARENA.h / 2 + 118, F(21, 800), '#fff7e6', 'center');
  }
}

function drawMenu(c) {
  if (!bgMenu) bgMenu = buildMenuBg();
  c.drawImage(bgMenu, 0, 0, W, H);
  /* spotlights */
  const sway = settings.calm ? 0 : Math.sin(clock * 0.55) * 60;
  const spots = portrait
    ? [{ x: 150, tx: 165 + sway * 0.4, ty: H - 130 }, { x: W - 150, tx: W - 165 - sway * 0.4, ty: H - 130 }]
    : [{ x: 210, tx: 178 + sway * 0.35, ty: H - 78 }, { x: W - 210, tx: W - 178 - sway * 0.35, ty: H - 78 }];
  for (const sp of spots) {
    const g = c.createLinearGradient(sp.x, 0, sp.tx, sp.ty);
    g.addColorStop(0, 'rgba(255,230,160,.30)'); g.addColorStop(1, 'rgba(255,230,160,.04)');
    c.fillStyle = g;
    c.beginPath(); c.moveTo(sp.x - 16, -10); c.lineTo(sp.x + 16, -10);
    c.lineTo(sp.tx + 150, sp.ty); c.lineTo(sp.tx - 150, sp.ty); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,236,180,.30)';
    ellipse(c, sp.tx, sp.ty, 150, 30); c.fill();
  }
  const fy = portrait ? H - 190 : H - 128;
  const s = portrait ? 1.9 : 1.72;
  const px = portrait ? 165 : 178, mx = W - px;
  /* floating stars between them */
  const demoStars = [
    { x: W / 2 - (portrait ? 90 : 250), y: fy - 6, colour: STAR_COLOURS[0], wob: 1, born: -9, gold: false },
    { x: W / 2 + (portrait ? 90 : 250), y: fy + 4, colour: STAR_COLOURS[1], wob: 3.4, born: -9, gold: false },
  ];
  for (const o of demoStars) drawStar(c, o, o.colour === STAR_COLOURS[1]);
  const look = (x, y, dx, dy) => gaze
    ? { lookX: clamp((gaze.x - x) / 320, -1, 1), lookY: clamp((gaze.y - y) / 260, -1, 1) }
    : { lookX: dx, lookY: dy };
  drawPip(c, px, fy - 30 + (settings.calm ? 0 : Math.abs(Math.sin(clock * 2.4)) * -10), s,
    { facing: 1, phase: clock * 7, time: clock, speed: 0.55, ...look(px, fy - 30, 0.8, -0.2), armsUp: Math.sin(clock * 2.4) > 0.4 });
  drawMimic(c, mx, fy - 46, s,
    { facing: -1, time: clock, speed: 0.3, ...look(mx, fy - 46, -0.8, 0.1), smug: true, reaching: Math.sin(clock * 1.6) > 0.2 });
  drawGuessTag(c, demoStars[1], false);
  text(c, 'PIP', px, fy + 62, F(16, 800), '#5c3a1a', 'center', 3);
  text(c, 'THE MIMIC', mx, fy + 62, F(16, 800), '#5c3a1a', 'center', 3);
  drawParticles(c);
}

/* ---------------- UI wiring ---------------- */
const $ = id => document.getElementById(id);
function show(id, on) { $(id).hidden = !on; }
function updateDashButton() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  show('dashBtn', (state === 'playing' || state === 'countdown') && (coarse || touchSeen));
}
function refreshMenuNotes() {
  const remembers = model.samples > 0;
  $('memoryNote').hidden = !remembers;
  $('forgetBtn').hidden = !remembers;
  if (remembers) $('memoryNote').textContent =
    'It has studied ' + model.samples + ' of your ' + choiceWord(model.samples) + ' — recent habits count most (only on this device).';
  $('bestNote').hidden = !best;
  if (best) $('bestNote').textContent = 'BEST ' + best.toLocaleString('en-GB');
  $('calmToggle').checked = settings.calm;
  $('calmToggle2').checked = settings.calm;
  if (matchMedia('(pointer: coarse)').matches) $('playVersus').textContent = '2 players (keyboard)';
  $('muteBtn').setAttribute('aria-label', settings.muted ? 'Unmute sound' : 'Mute sound');
}
function toggleMute() {
  settings.muted = !settings.muted; saveSettings();
  AudioEngine.setMuted(settings.muted); refreshMenuNotes();
}
function pauseGame() {
  if (state !== 'playing' && state !== 'countdown') return;
  pausedFromCountdown = state === 'countdown';
  state = 'paused'; AudioEngine.stopMusic();
  show('pause', true); show('dashBtn', false);
  $('resumeBtn').focus({ preventScroll: true });
}
let pausedFromCountdown = false;
function resumeGame() {
  if (state !== 'paused') return;
  state = pausedFromCountdown ? 'countdown' : 'playing';
  pausedFromCountdown = false;
  show('pause', false); updateDashButton();
  if (state === 'playing') AudioEngine.startMusic();
}
function toTitle() {
  state = 'menu'; AudioEngine.stopMusic();
  show('pause', false); show('results', false); show('topButtons', false); show('dashBtn', false);
  show('menu', true); refreshMenuNotes();
  seedAmbient();
}
function seedAmbient() {
  particles = particles.filter(p => !p.ambient);
  if (settings.calm) return;
  const cols = [CORAL, MUSTARD, TEAL, PAPER, BERRY];
  for (let i = 0; i < 34; i++) {
    particles.push({ ambient: true, x: rand(0, W), y: rand(0, H), vx: rand(-16, 16), vy: rand(18, 52),
      rot: rand(0, TAU), vr: rand(-2.4, 2.4), t: 0, life: 1e9, colour: pick(cols),
      w: rand(5, 10), h: rand(3, 6), round: rng() < 0.3 });
  }
}

$('playSolo').addEventListener('click', () => { AudioEngine.unlock(); AudioEngine.click(); startRound('solo'); });
$('playVersus').addEventListener('click', () => { AudioEngine.unlock(); AudioEngine.click(); startRound('versus'); });
for (const ev of ['mouseenter', 'focus']) $('playVersus').addEventListener(ev, () => { $('versusNote').hidden = false; $('controlsLine').hidden = true; });
for (const ev of ['mouseleave', 'blur']) $('playVersus').addEventListener(ev, () => { $('versusNote').hidden = true; $('controlsLine').hidden = false; });
$('againBtn').addEventListener('click', () => startRound(mode));
$('titleBtn').addEventListener('click', toTitle);
$('quitBtn').addEventListener('click', toTitle);
$('restartBtn').addEventListener('click', () => startRound(mode));
$('resumeBtn').addEventListener('click', resumeGame);
$('pauseBtn').addEventListener('click', () => { pausedFromCountdown = state === 'countdown'; pauseGame(); });
$('muteBtn').addEventListener('click', () => { AudioEngine.unlock(); toggleMute(); });
$('forgetBtn').addEventListener('click', () => {
  model = freshModel(); saveModel(); refreshMenuNotes();
  announce('The Mimic has forgotten everything about you.');
});
for (const id of ['calmToggle', 'calmToggle2']) {
  $(id).addEventListener('change', e => {
    settings.calm = e.target.checked; saveSettings(); refreshMenuNotes();
    if (state === 'menu') seedAmbient();
  });
}
$('dashBtn').addEventListener('pointerdown', e => {
  e.preventDefault(); e.stopPropagation();
  tryDash(player, inputVector('p1'));
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (state === 'playing' || state === 'countdown')) pauseGame();
});

/* ---------------- main loop ---------------- */
let lastT = performance.now(), frameTimes = [];
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.12, (now - lastT) / 1000);
  const rawDt = (now - lastT) / 1000;
  lastT = now;
  if (rawDt > 0 && rawDt < 0.25) { frameTimes.push(rawDt); if (frameTimes.length > 240) frameTimes.shift(); }
  if (hitstop > 0) { hitstop -= dt; dt *= 0.18; }
  if (state !== 'paused') {
    let rest = dt;                       // capped substeps: no tunnelling; below ~8 fps time honestly slows
    while (rest > 0) { const h = Math.min(rest, 1 / 60); update(h); rest -= h; }
  }

  const scale = canvas.width / W;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (state === 'menu') drawMenu(ctx);
  else drawArena(ctx);
}
resize();
refreshMenuNotes();
seedAmbient();
requestAnimationFrame(frame);

/* Test / recording hooks — only with ?test=1 or ?record=1, never in normal play. */
if (params.has('test') || params.has('record')) {
  window.__FTM__ = {
    snapshot: () => ({
      state, mode, score, score2, timeLeft, combo, frenzy, clock,
      player: { x: player.x, y: player.y, dashCd: player.dashCd, stun: player.stun },
      mimic: { x: mimic.x, y: mimic.y, dizzy: mimic.dizzy, channel: mimic.channel },
      orbs: orbs.map(o => ({ id: o.id, x: o.x, y: o.y, gold: o.gold, colour: o.colour.id })),
      poppers: poppers.map(p => ({ x: p.x, y: p.y, t: p.t, r: p.r })),
      pot,
      prediction: prediction && { orbId: prediction.orbId, confidence: prediction.confidence,
        rawConfidence: prediction.rawConfidence, offered: prediction.offered.map(o => o.id),
        ranks: prediction.ranks },
      stats: stats && { ...stats },
      samples: model.samples, effSamples: model.effSamples,
      zoneVisits: [...model.zoneVisits], zoneHeat: zoneHeat(), panel: { ...PANEL }, floaters: floaters.map(f => ({ x: f.x, y: f.y, w: f.w, text: f.text })), best, muted: settings.muted, calm: settings.calm,
      arena: { ...ARENA }, W, H,
      fps: frameTimes.length ? Math.round(frameTimes.length / frameTimes.reduce((a, b) => a + b, 0)) : 0,
      frameMsP95: frameTimes.length
        ? +(frameTimes.slice().sort((a, b) => a - b)[Math.floor(frameTimes.length * 0.95)] * 1000).toFixed(2) : 0,
    }),
    setTime: s => { timeLeft = s; },
    model: () => JSON.parse(JSON.stringify(model)),
    shout: (x, y, t, prio) => floater(x, y, t, MUSTARD, 31, prio),
    resultTitleFor,
    start: m => startRound(m || 'solo'),
    audioStream: () => AudioEngine.stream(),
    audioState: () => AudioEngine.context && AudioEngine.context.state,
    unlockAudio: () => AudioEngine.unlock(),
  };
}
