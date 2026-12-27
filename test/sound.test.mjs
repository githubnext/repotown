import assert from "node:assert/strict";
import { test } from "node:test";
import C from "../public/engine/city.js";

// A WebAudio stand-in that counts the nodes a player creates.
function mockAudio() {
  const made = [];
  const param = () => ({ value: 1, setValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime() {}, linearRampToValueAtTime(v) { this.value = v; }, cancelScheduledValues() {} });
  const node = (kind, params) => {
    const n = { kind, connect() {}, disconnect() {}, start() {}, stop() {} };
    for (const p of params) n[p] = param();
    made.push(n); return n;
  };
  const ctx = {
    currentTime: 0, sampleRate: 8000, state: "running", destination: {}, closed: false,
    createGain: () => node("gain", ["gain"]), createOscillator: () => node("osc", ["frequency", "detune"]),
    createBiquadFilter: () => node("filter", ["frequency", "Q"]), createStereoPanner: () => node("pan", ["pan"]),
    createBufferSource: () => node("src", []), createBuffer: (_c, len) => ({ getChannelData: () => new Float32Array(len) }),
    resume() {}, close() { ctx.closed = true; },
  };
  return { ctx, made };
}
const timer = () => {
  const intervals = new Set();
  return { intervals, setInterval: fn => { intervals.add(fn); return fn; }, clearInterval: fn => intervals.delete(fn), setTimeout: fn => fn() };
};

test("defineSound merges data over the default score and rejects code and unknown keys", () => {
  const d = C.defineSound();
  assert.ok(Object.isFrozen(d) && d.music && d.cues["economy:value"] && d.cues["ui:select"]);
  assert.equal(C.defineSound(false), null);
  const s = C.defineSound({ volume: 0.2, music: { scale: "pentatonic", layers: { kick: false } }, cues: { "npc:said": false, "game:goal": { voice: "bell", notes: [0, 4] } } });
  assert.equal(s.volume, 0.2);
  assert.equal(s.music.scale, "pentatonic");
  assert.equal(s.music.layers.kick, undefined);
  assert.equal(s.music.layers.pad.vol, d.music.layers.pad.vol);
  assert.equal(s.cues["npc:said"], undefined);
  assert.equal(s.cues["game:goal"][0].voice, "bell");
  assert.throws(() => C.defineSound({ cues: { "ui:select": { voice: "bell", play: () => {} } } }), /unknown key "play"/);
  assert.throws(() => C.defineSound({ cues: { "ui:select": () => {} } }), /must be an object/);
  assert.throws(() => C.defineSound({ cues: { "ui:select": { voice: "sample.mp3" } } }), /voice/);
  assert.throws(() => C.defineSound({ music: { scale: "blues" } }), /scale/);
  assert.throws(() => C.defineSound({ music: { tempo: 900 } }), /tempo/);
  const unsupported = { volume: 0.2, loop: "song.ogg" };
  assert.throws(() => C.defineSound(unsupported), /unknown key "loop"/);
});

test("composeBar plays an endless, seeded tune that develops and follows the mood", () => {
  const m = C.defineSound().music;
  const bars = n => Array.from({ length: n }, (_, i) => JSON.stringify(C.composeBar(m, i, { intensity: 0.5 })));
  assert.deepEqual(bars(12), bars(12), "the same seed replays the same bars");
  assert.ok(new Set(bars(16)).size > 8, "bars differ across the progression and phrases");
  assert.ok(C.composeBar(m, 100000, { intensity: 0.5 }).length > 0, "it never runs out");
  const other = C.defineSound({ music: { seed: "another town" } }).music;
  assert.notDeepEqual(C.composeBar(other, 3, { intensity: 0.5 }), C.composeBar(m, 3, { intensity: 0.5 }));
  const layers = intensity => new Set(C.composeBar(m, 1, { intensity }).map(e => e.layer));
  assert.ok(!layers(0).has("kick") && layers(1).has("kick") && layers(1).has("snare"), "busy cities add drums");
  const notes = tense => C.composeBar(m, 1, { intensity: 0.2, tense }).filter(e => e.layer === "pad").map(e => e.midi);
  assert.notDeepEqual(notes(true), notes(false), "a failing city turns the harmony minor");
});

test("composeBar harmonizes every pitched layer with the bar's chord and keeps the bed quiet", () => {
  const pitched = new Set(["pad", "bass", "arp", "lead"]);
  for (const music of [C.defineSound().music, C.defineSound({ music: { scale: "major", progression: [0, 6, 3, 4] } }).music]) {
    for (const tense of [false, true]) for (let bar = 0; bar < 16; bar++) {
      const events = C.composeBar(music, bar, { intensity: 1, tense });
      const pad = events.filter(e => e.layer === "pad"), root = events.find(e => e.layer === "bass").midi;
      const tones = new Set(pad.map(e => e.midi % 12));
      for (const e of events) if (pitched.has(e.layer)) assert.ok(tones.has(e.midi % 12), `bar ${bar} ${e.layer} ${e.midi} is a chord tone`);
      for (const e of pad) assert.notEqual((((e.midi - root) % 12) + 12) % 12, 6, `bar ${bar} holds no tritone over the bass`);
      assert.ok(Math.max(...pad.map(e => e.midi)) - Math.min(...pad.map(e => e.midi)) < 12, "the chord is voiced close");
      assert.ok(pad.reduce((sum, e) => sum + e.vol, 0) <= music.layers.pad.vol + 1e-9, "the pad's notes share the layer's volume");
    }
  }
  const a = C.composeBar(C.defineSound().music, 0).filter(e => e.layer === "pad").map(e => e.midi);
  const b = C.composeBar(C.defineSound().music, 1).filter(e => e.layer === "pad").map(e => e.midi);
  assert.ok(a.filter(m => b.includes(m)).length >= 1, "neighboring chords hold a common tone");
});

test("cueEvents picks the first matching cue and raises the pitch of bigger values", () => {
  const s = C.defineSound();
  const top = detail => Math.max(...C.cueEvents(s, "economy:value", detail).events.map(e => e.midi));
  assert.equal(C.cueEvents(s, "economy:value", { adopted: true, value: 1 }).cue.voice, "blip");
  assert.equal(C.cueEvents(s, "economy:value", { adopted: false, value: 0 }).cue.voice, "pluck");
  assert.ok(top({ adopted: true, value: 40 }) > top({ adopted: true, value: 1 }));
  assert.equal(C.cueEvents(s, "workflow:completed", { failed: true }).cue.voice, "bass");
  assert.equal(C.cueEvents(s, "entity:changed", { kind: "pull", state: "merged" }).cue.voice, "bell");
  assert.equal(C.cueEvents(s, "entity:changed", { kind: "pull", state: "open" }), null);
  assert.equal(C.cueEvents(s, "nothing:here", {}), null);
});

test("createSound stays silent until unmuted, then plays music and rate-limited cues from world events", () => {
  const { ctx, made } = mockAudio(), clock = timer(), store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const world = C.createWorld({ name: "octo/sound", issues: [{ id: "i1" }], pulls: [{ id: "p1", state: "open" }], agents: [{ id: "a1", engine: "copilot" }] });
  let created = 0;
  const player = C.createSound(true, { audio: () => { created++; return ctx; }, timer: clock, storage, pan: () => 0.5 }).attach(world).active(true);
  assert.equal(player.muted, true);
  world.emit("economy:value", { id: "a1", adopted: true, value: 5 });
  world.step();
  assert.equal(created, 0, "no AudioContext while muted");

  player.mute(false);
  assert.equal(store.get("repotown-city-sound"), "on");
  assert.ok(player.playing && clock.intervals.size === 1, "music schedules with a lookahead timer");
  const afterMusic = made.length;
  assert.ok(afterMusic > 20, "the first bars are scheduled");

  world.emit("economy:value", { id: "a1", adopted: true, value: 5 });
  world.step();
  const afterCue = made.length;
  assert.ok(afterCue > afterMusic, "a produced value plays its cue");
  assert.ok(made.slice(afterMusic).some(n => n.kind === "pan"), "cues pan towards the building");
  world.emit("economy:value", { id: "a1", adopted: true, value: 5 });
  world.step();
  assert.equal(made.length, afterCue, "gap rate-limits a burst of the same cue");
  ctx.currentTime = 1;
  assert.equal(player.ui("select", { id: "i1" }), true);

  player.hold(true);
  assert.equal(player.playing, false);
  assert.equal(clock.intervals.size, 0, "holding music stops the timer");
  assert.equal(player.ui("fit"), true, "interaction cues still play while music is held");
  player.hold(false).active(false);
  assert.equal(player.playing, false);
  assert.equal(player.ui("select"), false, "a parked viewer is silent");
  assert.equal(C.createSound(true, { audio: () => ctx, timer: clock, storage }).muted, false, "the preference persists");
  player.destroy();
  assert.equal(ctx.closed, true);
});

test("createSound resumes an AudioContext that the browser started suspended on the next user gesture", () => {
  const { ctx } = mockAudio(), clock = timer(), gestures = new EventTarget(), resumed = [];
  ctx.state = "suspended";
  ctx.resume = () => { resumed.push(ctx.state); };
  const storage = { getItem: () => "on", setItem() {} };
  const player = C.createSound(true, { audio: () => ctx, timer: clock, storage, gestures }).active(true);
  assert.ok(player.playing, "a stored preference starts the music without a gesture");
  const before = resumed.length;
  gestures.dispatchEvent(new Event("pointerdown"));
  assert.equal(resumed.length, before + 1, "a gesture resumes the context");
  player.destroy();
  gestures.dispatchEvent(new Event("keydown"));
  assert.equal(resumed.length, before + 1, "a destroyed player stops listening");
});

test("createSound sets separate music and effects levels, remembers them and silences a level at 0", () => {
  const { ctx, made } = mockAudio(), clock = timer(), store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const world = C.createWorld({ name: "octo/levels", issues: [{ id: "i1" }] });
  const player = C.createSound(true, { audio: () => ctx, timer: clock, storage }).attach(world).active(true);
  assert.deepEqual(player.volume, { music: 1, effects: 1 });
  player.setVolume({ music: 0.3 }).mute(false);
  const [, cues, music] = made.filter(n => n.kind === "gain");
  assert.equal(music.gain.value, 0.3, "the music bus plays at the music level");
  assert.equal(cues.gain.value, 1);
  player.setVolume({ effects: 0.6 });
  assert.equal(cues.gain.value, 0.6, "the effects level glides the cue bus");
  assert.deepEqual(JSON.parse(store.get("repotown-city-volume")), { music: 0.3, effects: 0.6 });

  player.setVolume({ music: 0 });
  assert.equal(player.playing, false, "music at 0 stops scheduling");
  assert.equal(player.ui("select"), true, "cues still play");
  player.setVolume({ effects: 0, music: 2 });
  assert.equal(player.ui("select"), false, "effects at 0 are silent");
  assert.equal(player.playing, true, "levels clamp to 1 and music resumes");
  assert.deepEqual(C.createSound(true, { audio: () => ctx, timer: clock, storage }).volume, { music: 1, effects: 0 }, "levels persist");
  store.set("repotown-city-volume", "not json");
  assert.deepEqual(C.createSound(true, { audio: () => ctx, timer: clock, storage }).volume, { music: 1, effects: 1 }, "bad stored levels fall back");
  player.destroy();
});
