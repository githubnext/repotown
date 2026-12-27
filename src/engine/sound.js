// Declarative city sound: an endless, seeded, original background tune and data-only cues for world events and viewer
// interactions. Everything is synthesized with WebAudio oscillators and noise (no samples, no recordings).
// defineSound, composeBar, cueEvents and moodOf are pure and run in Node; createSound
// plays them through an AudioContext it creates only when the viewer unmutes.
import { fail, isObject, clamp, random } from "./util.js";
import { summarize } from "./model.js";

const SCALES = Object.freeze({
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11], phrygian: [0, 1, 3, 5, 7, 8, 10], pentatonic: [0, 2, 4, 7, 9], minorPentatonic: [0, 3, 5, 7, 10],
});
const VOICES = Object.freeze(["pluck", "bell", "pad", "bass", "blip", "kick", "hat", "snare", "whoosh"]);
const LAYERS = Object.freeze(["pad", "bass", "arp", "lead", "kick", "hat", "snare"]);
const LAYER_VOICE = { pad: "pad", bass: "bass", arp: "pluck", lead: "bell", kick: "kick", hat: "hat", snare: "snare" };
const CUE_KEYS = ["voice", "notes", "octave", "every", "dur", "vol", "gap", "when", "rise", "pan"];
const STORAGE_KEY = "repotown-city-sound";
const VOLUME_KEY = "repotown-city-volume";
// Events that grant user activation, so an AudioContext may start from their handlers.
const UNLOCK_EVENTS = ["pointerdown", "pointerup", "keydown", "touchend", "click"];

// The default score: a calm A dorian loop (i - IV - VII - v: Am, D, G, Em, each sharing a tone with the next) that
// thickens as agents and runs get busy and turns minor (Am, Dm, G, Em) while runs fail or the AI Credits budget is
// broken. It sits well under the cues as a background bed. Composed here; it quotes no existing tune.
const DEFAULT_SOUND = {
  volume: 0.5,
  music: {
    tempo: 96, key: 57, scale: "dorian", tense: "minor", progression: [0, 3, 6, 4], seed: 7,
    layers: {
      pad: { vol: 0.1, from: 0 }, bass: { vol: 0.14, from: 0 }, arp: { vol: 0.06, from: 0.15 }, lead: { vol: 0.045, from: 0.6 },
      kick: { vol: 0.14, from: 0.35 }, hat: { vol: 0.03, from: 0.5 }, snare: { vol: 0.05, from: 0.75 },
    },
  },
  cues: {
    // Production of value: an adopted output rings a rising coin, higher for bigger Value; a rejected one a soft thud.
    "economy:value": [
      { when: { adopted: true }, voice: "blip", notes: [4, 7], octave: 2, every: 0.07, dur: 0.18, vol: 0.4, rise: "value", gap: 0.08, pan: true },
      { voice: "pluck", notes: [-3], octave: 0, dur: 0.2, vol: 0.25, gap: 0.2, pan: true },
    ],
    "economy:charged": { when: { failed: false }, voice: "hat", notes: [0], dur: 0.04, vol: 0.18, gap: 0.12, pan: true },
    "economy:day": { voice: "bell", notes: [0, 4], octave: 1, every: 0.18, dur: 0.9, vol: 0.18 },
    "economy:month": { voice: "bell", notes: [0, 2, 4, 7], octave: 1, every: 0.14, dur: 1.2, vol: 0.24 },
    "economy:stalled": { voice: "bass", notes: [3, 0], octave: -1, every: 0.2, dur: 0.4, vol: 0.4, gap: 1, pan: true },
    "economy:broken": { voice: "bass", notes: [4, 2, 0, -3], octave: -1, every: 0.22, dur: 0.6, vol: 0.5 },
    "workflow:triggered": { voice: "pluck", notes: [0, 4], octave: 1, every: 0.06, dur: 0.15, vol: 0.25, gap: 0.1, pan: true },
    "workflow:output": { voice: "pluck", notes: [7], octave: 1, dur: 0.18, vol: 0.22, gap: 0.08, pan: true },
    "workflow:completed": [
      { when: { failed: true }, voice: "bass", notes: [1, 0], octave: 0, every: 0.12, dur: 0.3, vol: 0.4, pan: true },
      { voice: "bell", notes: [0, 4, 7], octave: 1, every: 0.07, dur: 0.6, vol: 0.22, gap: 0.15, pan: true },
    ],
    "workflow:changed": { voice: "blip", notes: [2], octave: 2, dur: 0.06, vol: 0.15, gap: 0.05 },
    "entity:added": { voice: "pluck", notes: [0, 2], octave: 1, every: 0.05, dur: 0.12, vol: 0.18, gap: 0.12, pan: true },
    "entity:removed": { voice: "pluck", notes: [2, 0], octave: 0, every: 0.05, dur: 0.12, vol: 0.15, gap: 0.12, pan: true },
    "entity:changed": [
      { when: { kind: "pull", state: "merged" }, voice: "bell", notes: [0, 2, 4, 7, 9], octave: 1, every: 0.06, dur: 0.5, vol: 0.24, pan: true },
      { when: { kind: "run", state: "failure" }, voice: "bass", notes: [1, 0], octave: 0, every: 0.12, dur: 0.3, vol: 0.35, gap: 0.3, pan: true },
      { when: { kind: "run", state: "success" }, voice: "pluck", notes: [4, 7], octave: 1, every: 0.06, dur: 0.15, vol: 0.2, gap: 0.2, pan: true },
      { when: { kind: "issue", state: "closed" }, voice: "pluck", notes: [7, 4], octave: 1, every: 0.06, dur: 0.15, vol: 0.18, gap: 0.2, pan: true },
      // A siren for a new code scanning alert, and a short alarm for a sinking dependency boat.
      { when: { kind: "scan", state: "open" }, voice: "hat", notes: [0, 6, 0, 6], every: 0.06, dur: 0.04, vol: 0.2, gap: 0.3, pan: true },
      { when: { kind: "dependency", state: "alert" }, voice: "hat", notes: [0, 0, 0, 0], every: 0.04, dur: 0.03, vol: 0.2, gap: 0.3, pan: true },
      // A low klaxon when a security advisory is reported or accepted, and a fanfare when it is published.
      { when: { kind: "advisory", state: "triage" }, voice: "bass", notes: [0, 6, 0], every: 0.1, dur: 0.12, vol: 0.25, gap: 0.3, pan: true },
      { when: { kind: "advisory", state: "published" }, voice: "bell", notes: [0, 4, 7, 12], octave: 1, every: 0.06, dur: 0.4, vol: 0.2, gap: 0.3, pan: true },
    ],
    "dependency:upgraded": { voice: "bell", notes: [0, 4, 7], octave: 1, every: 0.06, dur: 0.4, vol: 0.2, gap: 0.2, pan: true },
    "npc:arrived": { voice: "hat", notes: [0], dur: 0.03, vol: 0.08, gap: 0.25, pan: true },
    "npc:said": { voice: "blip", notes: [4, 5], octave: 2, every: 0.05, dur: 0.05, vol: 0.12, gap: 0.4, pan: true },
    "comment:added": { voice: "blip", notes: [2, 4], octave: 2, every: 0.05, dur: 0.06, vol: 0.15, gap: 0.2, pan: true },
    "ui:select": { voice: "blip", notes: [4], octave: 2, dur: 0.05, vol: 0.2 },
    "ui:rotate": { voice: "whoosh", notes: [0], dur: 0.35, vol: 0.2, gap: 0.1 },
    "ui:zoom": { voice: "blip", notes: [0], octave: 1, dur: 0.04, vol: 0.12, gap: 0.05 },
    "ui:fit": { voice: "whoosh", notes: [0], dur: 0.5, vol: 0.18 },
    "ui:fullscreen": { voice: "whoosh", notes: [0], dur: 0.4, vol: 0.18 },
    "ui:editor": { voice: "bell", notes: [0, 4], octave: 1, every: 0.06, dur: 0.4, vol: 0.18 },
    "ui:dispatch": { voice: "pluck", notes: [0, 4, 7], octave: 1, every: 0.05, dur: 0.12, vol: 0.24 },
    "ui:build": { voice: "bell", notes: [0, 2, 4, 7], octave: 1, every: 0.08, dur: 0.6, vol: 0.24 },
    "ui:issue": { voice: "pluck", notes: [7, 4, 0, 4], octave: 1, every: 0.07, dur: 0.3, vol: 0.24 },
    "ui:sound": { voice: "bell", notes: [0, 4, 7], octave: 1, every: 0.05, dur: 0.5, vol: 0.22 },
  },
};

const num = (value, where, lo, hi) => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < lo || value > hi) fail(`${where} must be a number from ${lo} to ${hi}`);
  return value;
};
const only = (value, keys, where) => {
  if (!isObject(value)) fail(`${where} must be an object`);
  for (const k of Object.keys(value)) if (!keys.includes(k)) fail(`${where} has unknown key "${k}"; expected ${keys.join(", ")}`);
  return value;
};
const degrees = (value, where) => {
  if (!Array.isArray(value) || !value.length || value.length > 16 || value.some(d => !Number.isInteger(d) || Math.abs(d) > 28)) fail(`${where} must be 1-16 whole scale degrees`);
  return Object.freeze([...value]);
};

function cueOf(raw, where) {
  only(raw, CUE_KEYS, where);
  if (!VOICES.includes(raw.voice)) fail(`${where}.voice is ${JSON.stringify(raw.voice)}; expected one of ${VOICES.join(", ")}`);
  let when = null;
  if (raw.when != null) {
    if (!isObject(raw.when)) fail(`${where}.when must be an object of event fields`);
    when = {};
    for (const [k, v] of Object.entries(raw.when)) {
      const list = Array.isArray(v) ? v : [v];
      if (!list.length || list.some(x => x !== null && !["string", "number", "boolean"].includes(typeof x))) fail(`${where}.when.${k} must be text, a number, a boolean or a list of them`);
      when[k] = Object.freeze(list);
    }
    Object.freeze(when);
  }
  if (raw.rise != null && (typeof raw.rise !== "string" || !raw.rise)) fail(`${where}.rise must name a numeric event field`);
  return Object.freeze({
    voice: raw.voice, notes: degrees(raw.notes ?? [0], `${where}.notes`), octave: raw.octave == null ? 0 : num(raw.octave, `${where}.octave`, -3, 3),
    every: raw.every == null ? 0.08 : num(raw.every, `${where}.every`, 0, 2), dur: raw.dur == null ? 0.15 : num(raw.dur, `${where}.dur`, 0.01, 4),
    vol: raw.vol == null ? 0.2 : num(raw.vol, `${where}.vol`, 0, 1), gap: raw.gap == null ? 0 : num(raw.gap, `${where}.gap`, 0, 60),
    when, rise: raw.rise ?? null, pan: !!raw.pan,
  });
}

/**
 * Validates a sound spec: true or undefined is the default score, false is silence (null), and an object is merged
 * over the defaults (music keys, layers and cues each by key; a cue or layer set to false removes it). Specs are data:
 * functions, unknown keys and unknown voices or scales are rejected. Returns a frozen spec.
 * @param {boolean | {volume?: number, music?: false | object, cues?: object} | null} [spec]
 */
function defineSound(spec = true) {
  if (spec === false || spec === null) return null;
  if (spec === true) spec = {};
  only(spec, ["volume", "music", "cues"], "sound");
  const base = DEFAULT_SOUND;
  let music = null;
  if (spec.music !== false) {
    const raw = spec.music == null ? {} : only(spec.music, ["tempo", "key", "scale", "tense", "progression", "seed", "layers"], "sound.music");
    const m = { ...base.music, ...raw };
    for (const k of ["scale", "tense"]) if (!Object.hasOwn(SCALES, m[k])) fail(`sound.music.${k} is ${JSON.stringify(m[k])}; expected one of ${Object.keys(SCALES).join(", ")}`);
    if (typeof m.seed !== "number" && typeof m.seed !== "string") fail("sound.music.seed must be a number or text");
    /** @type {Partial<typeof DEFAULT_SOUND.music.layers>} */
    const layers = {};
    const rawLayers = raw.layers == null ? {} : only(raw.layers, LAYERS, "sound.music.layers");
    for (const name of LAYERS) {
      const over = rawLayers[name];
      if (over === false) continue;
      const l = { ...base.music.layers[name], ...(over == null ? {} : only(over, ["vol", "from"], `sound.music.layers.${name}`)) };
      layers[name] = Object.freeze({ vol: num(l.vol, `sound.music.layers.${name}.vol`, 0, 1), from: num(l.from, `sound.music.layers.${name}.from`, 0, 1) });
    }
    music = Object.freeze({
      tempo: num(m.tempo, "sound.music.tempo", 40, 200), key: num(m.key, "sound.music.key", 24, 96), scale: m.scale, tense: m.tense,
      progression: degrees(m.progression, "sound.music.progression"), seed: m.seed, layers: Object.freeze(layers),
    });
  }
  const cues = {};
  const rawCues = spec.cues == null ? {} : spec.cues;
  if (!isObject(rawCues)) fail("sound.cues must map event types to cues");
  for (const type of new Set([...Object.keys(base.cues), ...Object.keys(rawCues)])) {
    const raw = Object.hasOwn(rawCues, type) ? rawCues[type] : base.cues[type];
    if (raw === false || raw == null) continue;
    if (!/^[a-z]+:[a-z-]+$/i.test(type) && type !== "*") fail(`sound.cues key "${type}" must be an event type such as workflow:completed or ui:select`);
    const list = Array.isArray(raw) ? raw : [raw];
    if (!list.length || list.length > 8) fail(`sound.cues["${type}"] must be a cue or a list of 1-8 cues`);
    cues[type] = Object.freeze(list.map((c, i) => cueOf(c, `sound.cues["${type}"]${Array.isArray(raw) ? `[${i}]` : ""}`)));
  }
  return Object.freeze({ volume: spec.volume == null ? base.volume : num(spec.volume, "sound.volume", 0, 1), music, cues: Object.freeze(cues) });
}

/** MIDI note of a scale degree (0 is the key; negative and large degrees wrap octaves). */
function pitch(key, scale, degree, octave = 0) {
  const s = SCALES[scale], n = s.length, o = Math.floor(degree / n);
  return key + 12 * (octave + o) + s[degree - o * n];
}
const hz = midi => 440 * 2 ** ((midi - 69) / 12);
/** The octave of `midi` nearest `center`, so a pitch class keeps its place as chords change. */
const near = (midi, center) => midi + 12 * Math.round((center - midi) / 12);

/**
 * The triad on scale degree `root` as MIDI notes in close voicing around `center`: stacked thirds (degrees 0, 2, 4),
 * except that a tone a tritone from the root (the fifth of a diminished chord) becomes the root's octave, so held
 * chords never clash with their own bass. Each tone takes the octave nearest the center, so common tones hold and
 * the others move by step from chord to chord (smooth voice leading). Returns { root, tones (ascending), fifth }.
 */
function chordOf(key, scale, root, center) {
  const base = pitch(key, scale, root), steps = new Set();
  for (const d of [0, 2, 4]) {
    const up = (((pitch(key, scale, root + d) - base) % 12) + 12) % 12;
    steps.add(up === 6 ? 0 : up);
  }
  const tones = [...new Set([...steps].map(s => near(base + s, center)))].sort((a, b) => a - b);
  const fifth = [...steps].includes(7) ? 7 : 12;
  return { root: base, tones, fifth };
}

/**
 * Composes bar `bar` (0, 1, 2, ... forever) of the background tune. Deterministic: the same music, bar and mood give
 * the same notes. A motif is seeded per pair of phrases, so the tune develops instead of looping one bar. intensity
 * (0-1) brings layers in at their `from` threshold; tense swaps the scale for music.tense. Every pitched layer plays
 * tones of the bar's chord: the pad holds it, the bass walks root and fifth, and the arpeggio and lead pick its tones
 * an octave up. Returns events { layer, voice, t (beats into the bar), dur (beats), midi, vol }.
 */
function composeBar(music, bar, { intensity = 0.3, tense = false } = {}) {
  if (!music) return [];
  const scale = tense ? music.tense : music.scale, key = music.key, prog = music.progression, L = music.layers;
  const root = prog[((bar % prog.length) + prog.length) % prog.length], phrase = Math.floor(bar / prog.length);
  const motif = random(`${music.seed}:motif:${Math.floor(phrase / 2)}`), groove = random(`${music.seed}:bar:${bar}`);
  const on = name => L[name] && intensity + 1e-9 >= L[name].from;
  const out = [];
  const add = (layer, t, dur, midi, vol) => out.push({ layer, voice: LAYER_VOICE[layer], t, dur, midi, vol: vol * L[layer].vol });
  const chord = chordOf(key, scale, root, key + 5), bass = near(chord.root, key - 9);
  // The bass fifth stays below the pad: above the bass register it drops an octave.
  const fifth = bass + chord.fifth > key - 3 ? bass + chord.fifth - 12 : bass + chord.fifth;
  const high = [...chord.tones, chord.tones[0] + 12].map(m => m + 12);
  if (on("pad")) for (const m of chord.tones) add("pad", 0, 4, m, 1 / 3);
  if (on("bass")) {
    add("bass", 0, 1.5, bass, 1);
    add("bass", 2, 1, bar % 2 ? fifth : bass, 0.8);
    if (intensity > 0.55) add("bass", 3.5, 0.5, fifth, 0.7);
  }
  if (on("arp")) {
    // An eighth-note figure over chord tones; denser with intensity. The motif's shape repeats, transposed to the chord.
    const shape = Array.from({ length: 8 }, () => [0, 1, 2, 3, 1, 2][Math.floor(motif() * 6)]);
    const rests = Array.from({ length: 8 }, () => groove());
    for (let i = 0; i < 8; i++) if (i === 0 || rests[i] < 0.35 + intensity * 0.6) add("arp", i / 2, 0.45, high[Math.min(shape[i], high.length - 1)], i % 2 ? 0.7 : 1);
  }
  if (on("lead") && phrase % 2 === 1) {
    // A short line that steps through the chord's tones from a seeded start, then continues or turns back.
    const start = Math.floor(motif() * high.length), dir = start < high.length / 2 ? 1 : -1, back = motif() < 0.4;
    motif();
    [start, start + dir, back ? start : start + 2 * dir].forEach((i, n) => add("lead", n * 1.5, 1.2, high[clamp(i, 0, high.length - 1)], 1));
  }
  if (on("kick")) for (let b = 0; b < 4; b += intensity > 0.6 ? 1 : 2) add("kick", b, 0.25, near(key, 33), 1);
  if (on("hat")) for (let i = 0; i < 8; i++) if (i % 2 || intensity > 0.85) add("hat", i / 2, 0.1, 0, i % 2 ? 1 : 0.5);
  if (on("snare")) for (const b of [1, 3]) add("snare", b, 0.2, 50, 1);
  return out;
}

/** Event field `when` match: every listed field equals one of its values. */
const matches = (when, detail) => !when || Object.entries(when).every(([k, list]) => list.some(v => (typeof v === "boolean" ? !!detail?.[k] === v : detail?.[k] === v)));

/**
 * The notes a cue plays for an event, or null when no cue matches. For a list of cues the first whose `when` matches
 * wins. `rise` names a numeric field (economy:value's value): bigger values play higher, up to an octave. Returns
 * { cue, events: [{ voice, t (seconds), dur (seconds), midi, vol }] }.
 */
function cueEvents(spec, type, detail = {}, { tense = false } = {}) {
  const list = spec?.cues[type] || spec?.cues["*"];
  const cue = list?.find(c => matches(c.when, detail));
  if (!cue) return null;
  const key = spec.music?.key ?? DEFAULT_SOUND.music.key, scale = spec.music ? (tense ? spec.music.tense : spec.music.scale) : DEFAULT_SOUND.music.scale;
  const lift = cue.rise ? clamp(Math.round(Math.log2(1 + Math.max(0, Number(detail?.[cue.rise]) || 0))), 0, 7) : 0;
  const events = cue.notes.map((d, i) => ({ voice: cue.voice, t: i * cue.every, dur: cue.dur, midi: pitch(key, scale, d + lift, cue.octave), vol: cue.vol }));
  return { cue, events };
}

/** Background mood from a model summary and economy snapshot: busy cities are more intense, failing ones tense. */
function moodOf(summary, economy) {
  const busy = (summary?.activeAgents || 0) + (summary?.running || 0) + (summary?.queued || 0) * 0.5 + (summary?.people || 0) * 0.05;
  return { intensity: clamp(0.15 + busy * 0.12, 0, 1), tense: !!economy?.broken || (summary?.failing || 0) > 0 };
}

// --- WebAudio voices: oscillators, filters and noise only. ---
function voice(ctx, out, noise, { voice: kind, midi, dur, vol }, at) {
  const g = ctx.createGain(), f = hz(midi), end = at + dur;
  g.gain.setValueAtTime(0.0001, at);
  g.connect(out);
  const osc = (type, freq, detune = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, at); if (detune) o.detune.setValueAtTime(detune, at); o.start(at); return o; };
  const filter = (type, freq, q = 1) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(freq, at); b.Q.setValueAtTime(q, at); b.connect(g); return b; };
  const fade = (attack, release) => { g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), at + attack); g.gain.exponentialRampToValueAtTime(0.0001, end + release); return end + release + 0.05; };
  const hiss = () => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.start(at); return s; };
  const nodes = [];
  let stop;
  if (kind === "pad") {
    // A steady chord: linear fades of equal length crossfade one bar's chord into the next, with no swell between.
    const lp = filter("lowpass", 900, 0.5), fadeTime = Math.min(0.6, dur / 4), level = Math.max(vol / 2, 0.0002);
    for (const d of [-4, 4]) { const o = osc("sawtooth", f, d); o.connect(lp); nodes.push(o); }
    g.gain.linearRampToValueAtTime(level, at + fadeTime); g.gain.setValueAtTime(level, end); g.gain.linearRampToValueAtTime(0.0001, end + fadeTime);
    stop = end + fadeTime + 0.05;
  } else if (kind === "bass") {
    const lp = filter("lowpass", 320, 0.7), o = osc("sawtooth", f); o.connect(lp); nodes.push(o); stop = fade(0.02, 0.15);
  } else if (kind === "pluck") {
    const lp = filter("lowpass", 2600, 1), o = osc("triangle", f); o.connect(lp); nodes.push(o);
    g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), at + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, end + 0.15); stop = end + 0.2;
  } else if (kind === "bell") {
    // Inharmonic partials give a struck-metal ring; kept soft so they color the note without clashing with the chord.
    for (const [m, a] of [[1, 1], [2.76, 0.22], [5.4, 0.07]]) { const pg = ctx.createGain(); pg.gain.setValueAtTime(a, at); pg.connect(g); const o = osc("sine", f * m); o.connect(pg); nodes.push(o); }
    g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, end + 0.6); stop = end + 0.65;
  } else if (kind === "blip") {
    const o = osc("square", f); o.connect(g); nodes.push(o); stop = fade(0.003, 0.03);
  } else if (kind === "kick") {
    // A pitch drop that lands on the note (kept in the kick's range), so the drums sit on the key.
    const low = clamp(f, 40, 70), o = osc("sine", low * 3); o.frequency.exponentialRampToValueAtTime(low, at + 0.12); o.connect(g); nodes.push(o); stop = fade(0.003, 0.18);
  } else if (kind === "hat") {
    const s = hiss(); s.connect(filter("highpass", 7000, 0.7)); nodes.push(s); stop = fade(0.002, 0.03);
  } else if (kind === "snare") {
    const s = hiss(); s.connect(filter("bandpass", 1800, 0.8)); nodes.push(s);
    const o = osc("triangle", 190); o.connect(g); nodes.push(o); stop = fade(0.002, 0.12);
  } else {
    // whoosh: a noise sweep for camera moves.
    const s = hiss(), bp = filter("bandpass", 300, 1.2); bp.frequency.exponentialRampToValueAtTime(2400, at + dur * 0.6); bp.frequency.exponentialRampToValueAtTime(600, end); s.connect(bp); nodes.push(s);
    stop = fade(dur * 0.4, 0.1);
  }
  for (const n of nodes) n.stop(stop);
}

/**
 * A player for a sound spec. options: { audio() => AudioContext (default window.AudioContext), storage (default
 * localStorage), timer (default window: setInterval/clearInterval/setTimeout), muted (default: the stored preference,
 * else true), volume ({ music, effects }, each 0-1; default: the stored preference, else 1), gestures (the EventTarget
 * whose user gestures resume a suspended AudioContext; default window) }. Nothing touches WebAudio
 * until it is unmuted, which should happen from a user gesture.
 * Returns { attach(world), ui(kind, detail), cue(type, detail), active(on), hold(on), mute(on), toggle(),
 * setVolume({ music, effects }), startRecording(), stopRecording(), setMood(next), destroy(),
 * muted, volume, playing, mood, spec }.
 */
function createSound(spec, options = {}) {
  spec = spec && Object.isFrozen(spec) && spec.cues ? spec : defineSound(spec ?? true);
  const win = typeof window === "undefined" ? globalThis : window;
  const timer = options.timer || win;
  const storage = options.storage === undefined ? (() => { try { return win.localStorage || null; } catch { return null; } })() : options.storage;
  const stored = (() => { try { return storage?.getItem(STORAGE_KEY); } catch { return null; } })();
  let muted = options.muted ?? (stored ? stored !== "on" : true);
  // Music and effects have separate levels under the spec's master volume; a level of 0 also stops their scheduling.
  const level = (v, fallback) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, 0, 1) : fallback);
  const levels = next => ({ music: level(next?.music, 1), effects: level(next?.effects, 1) });
  let volume = levels(options.volume ?? (() => { try { return JSON.parse(storage?.getItem(VOLUME_KEY) || "null"); } catch { return null; } })());
  let ctx = null, master = null, musicBus = null, cueBus = null, noise = null, tick = null, bar = 0, nextBar = 0, live = true, on = false, held = false, unsubscribe = null;
  let audioRecording = null;
  let mood = { intensity: 0.3, tense: false }, world = null;
  const last = new Map();

  // Browsers start an AudioContext made without a user gesture suspended (a reload with sound already on). Chrome
  // resumes it on the next gesture by itself; WebKit only does when resume() is called from inside one, so resume on
  // every gesture while the context is not running.
  const gestures = options.gestures === undefined ? win : options.gestures;
  let unlocking = false;
  const unlock = () => { if (live && !muted && ctx && ctx.state !== "running" && ctx.state !== "closed") ctx.resume?.(); };
  function listenForGesture(next) {
    if (next === unlocking || typeof gestures?.addEventListener !== "function") return;
    unlocking = next;
    for (const type of UNLOCK_EVENTS) next ? gestures.addEventListener(type, unlock, true) : gestures.removeEventListener(type, unlock, true);
  }
  function audio() {
    if (ctx) return ctx;
    const AC = options.audio ? null : win.AudioContext || win.webkitAudioContext;
    ctx = options.audio ? options.audio() : AC ? new AC() : null;
    if (!ctx) return null;
    const context = ctx, follow = () => listenForGesture(live && context.state !== "running" && context.state !== "closed");
    context.addEventListener?.("statechange", follow);
    follow();
    master = ctx.createGain(); master.gain.setValueAtTime(spec?.volume ?? 0, ctx.currentTime); master.connect(ctx.destination);
    cueBus = ctx.createGain(); cueBus.gain.setValueAtTime(volume.effects, ctx.currentTime); cueBus.connect(master);
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
    const data = noise.getChannelData(0), rnd = random(1);
    for (let i = 0; i < data.length; i++) data[i] = rnd() * 2 - 1;
    return ctx;
  }
  const playing = () => live && on && !held && !muted && volume.music > 0 && !!spec?.music;
  function refreshMood() { if (world?.model) mood = moodOf(summarize(world.model), world.economy?.()); }
  function schedule() {
    if (!ctx || !musicBus) return;
    const beat = 60 / spec.music.tempo;
    while (nextBar < ctx.currentTime + 0.3) {
      if (nextBar < ctx.currentTime) nextBar = ctx.currentTime + 0.05;
      for (const e of composeBar(spec.music, bar, mood)) voice(ctx, musicBus, noise, { ...e, dur: e.dur * beat }, nextBar + e.t * beat);
      bar++; nextBar += 4 * beat;
    }
  }
  function startMusic() {
    if (tick || !playing() || !audio()) return;
    ctx.resume?.();
    musicBus = ctx.createGain(); musicBus.gain.setValueAtTime(volume.music, ctx.currentTime); musicBus.connect(master);
    nextBar = ctx.currentTime + 0.1;
    refreshMood(); schedule();
    tick = timer.setInterval(() => { refreshMood(); schedule(); }, 25);
  }
  function stopMusic() {
    if (tick) { timer.clearInterval(tick); tick = null; }
    if (!musicBus) return;
    const bus = musicBus, t = ctx.currentTime;
    musicBus = null;
    bus.gain.cancelScheduledValues?.(t); bus.gain.setValueAtTime(bus.gain.value || 1, t); bus.gain.linearRampToValueAtTime(0, t + 0.15);
    timer.setTimeout(() => bus.disconnect(), 250);
  }
  // entity events carry ids; cues match on the entity's current state (a pull that just merged, a run that failed).
  const withState = e => {
    if (!e.type?.startsWith("entity:") || e.type === "entity:removed" || (e.changed && !e.changed.includes("state"))) return e;
    const ent = world?.model?.byId?.get(e.id);
    return ent ? { ...e, state: ent.state } : e;
  };
  const sync = () => (playing() ? startMusic() : stopMusic());

  function cue(type, detail = {}) {
    if (!live || !on || muted || !spec || volume.effects <= 0) return false;
    const hit = cueEvents(spec, type, detail, mood);
    if (!hit || !audio()) return false;
    if (ctx.state === "suspended") ctx.resume?.();
    const now = ctx.currentTime, prev = last.get(type);
    if (hit.cue.gap && prev != null && now - prev < hit.cue.gap) return false;
    last.set(type, now);
    let dest = cueBus;
    const p = hit.cue.pan && options.pan ? clamp(Number(options.pan(detail)) || 0, -1, 1) : 0;
    if (p && ctx.createStereoPanner) { dest = ctx.createStereoPanner(); dest.pan.setValueAtTime(p, now); dest.connect(cueBus); }
    for (const e of hit.events) voice(ctx, dest, noise, e, now + 0.01 + e.t);
    return true;
  }

  const api = {
    get spec() { return spec; },
    get muted() { return muted; },
    get volume() { return { ...volume }; },
    get playing() { return !!tick; },
    get mood() { return { ...mood }; },
    /** Plays the cues of a world's (or client's) events and follows its mood; returns this player. */
    attach(next) {
      unsubscribe?.(); unsubscribe = null; world = next || null;
      if (world?.on) unsubscribe = world.on("*", e => cue(e.type, withState(e)));
      refreshMood();
      return api;
    },
    cue,
    ui: (kind, detail) => cue(`ui:${kind}`, detail),
    /** Whether the host is showing the city: music only plays while active and unmuted. */
    active(next = true) { on = !!next; sync(); return api; },
    /** Holds the music while cues for interactions still play. */
    hold(next = true) { held = !!next; sync(); return api; },
    mute(next = true) {
      muted = !!next;
      audioRecording?.gate.gain.setValueAtTime(muted ? 0 : 1, ctx.currentTime);
      try { storage?.setItem(STORAGE_KEY, muted ? "off" : "on"); } catch { /* storage may be blocked */ }
      sync();
      if (!muted) cue("ui:sound");
      return api;
    },
    toggle() { return api.mute(!muted); },
    /** Sets the music and effects (cue) levels, each 0-1, and remembers them; omitted levels keep their value. */
    setVolume(next = {}) {
      volume = levels({ ...volume, ...next });
      try { storage?.setItem(VOLUME_KEY, JSON.stringify(volume)); } catch { /* storage may be blocked */ }
      if (ctx) {
        const t = ctx.currentTime, glide = (bus, v) => {
          if (!bus) return;
          bus.gain.cancelScheduledValues?.(t); bus.gain.setValueAtTime(bus.gain.value, t); bus.gain.linearRampToValueAtTime(v, t + 0.05);
        };
        glide(musicBus, volume.music); glide(cueBus, volume.effects);
      }
      sync();
      return api;
    },
    /** Captures the mix at the current sound settings, including changes mid-recording. */
    async startRecording() {
      if (audioRecording) throw new Error("Sound is already being recorded");
      const context = audio();
      if (!context?.createMediaStreamDestination || typeof win.MediaRecorder !== "function") {
        throw new Error("This browser cannot record RepoTown sound");
      }
      const mimeType = "audio/webm;codecs=opus";
      if (!win.MediaRecorder.isTypeSupported(mimeType)) throw new Error("This browser cannot encode WebM audio");
      await context.resume?.();
      const destination = context.createMediaStreamDestination();
      const gate = context.createGain();
      gate.gain.setValueAtTime(muted ? 0 : 1, context.currentTime);
      gate.connect(destination);
      master.connect(gate);
      try {
        const recorder = new win.MediaRecorder(destination.stream, { mimeType });
        const chunks = [];
        recorder.addEventListener("dataavailable", event => { if (event.data.size) chunks.push(event.data); });
        recorder.start();
        audioRecording = { recorder, gate, chunks };
        return true;
      } catch (error) {
        master.disconnect(gate);
        gate.disconnect();
        throw error;
      }
    },
    /** Stops movie audio capture without changing the viewer's sound settings. */
    async stopRecording() {
      const recording = audioRecording;
      if (!recording) return null;
      audioRecording = null;
      const { recorder, gate, chunks } = recording;
      master.disconnect(gate);
      gate.disconnect();
      await new Promise((resolve, reject) => {
        recorder.addEventListener("stop", resolve, { once: true });
        recorder.addEventListener("error", event => reject(event.error || new Error("Sound recording failed")), { once: true });
        recorder.stop();
      });
      const blob = new Blob(chunks, { type: recorder.mimeType });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(binary);
    },
    /** Overrides the mood ({ intensity, tense }) until the next world update. */
    setMood(next) { mood = { ...mood, ...next }; return api; },
    destroy() {
      if (audioRecording) void api.stopRecording();
      live = false; stopMusic(); unsubscribe?.(); unsubscribe = null; listenForGesture(false);
      ctx?.close?.(); ctx = null;
    },
  };
  return api;
}

export { SCALES, VOICES, LAYERS, DEFAULT_SOUND, STORAGE_KEY, VOLUME_KEY, defineSound, composeBar, cueEvents, moodOf, pitch, createSound };
