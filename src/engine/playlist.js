// History playlists: a repository's past as a start state and timed frames of row ops (net/store.js), replayed into a
// city viewer or a server. src/server/history.mjs mines one from Git or GitHub; definePlaylist validates it by replaying
// every frame, and play() steps a viewer through it on a timer. Playlists are data only: put, merge and delete ops.
"use strict";

const { fail, text, isObject, clamp } = require("./util.js");
const { normalize } = require("./model.js");
const { rowsOf, dataOf, applyOps, overlay, clone } = require("./net/store.js");

const FORMAT = "repotown-city-playlist", VERSION = 1, MAX_FRAMES = 2000, MAX_FRAME_OPS = 4096;
const BRAND = Symbol("RepoTown.playlist");

/**
 * Validates a playlist { format, version, name, source, start, frames: [{ time, text, ops }] } by replaying it, and
 * returns a frozen playlist with length (frames) and state(position): the repository state at position 0 (start) to
 * length (after the last frame), a fresh copy on every call.
 */
function definePlaylist(input) {
  if (input?.[BRAND]) return input;
  if (!isObject(input)) fail("playlist must be an object");
  if (input.format !== FORMAT && input.format !== "cracktro-city-playlist") fail(`playlist format must be "${FORMAT}"`);
  if (input.version !== VERSION) fail(`playlist version ${JSON.stringify(input.version)} is not supported; expected ${VERSION}`);
  if (!isObject(input.start)) fail("playlist start must be a repository state");
  if (!Array.isArray(input.frames)) fail("playlist frames must be an array");
  if (input.frames.length > MAX_FRAMES) fail(`a playlist holds at most ${MAX_FRAMES} frames`);
  const states = [];
  let rows;
  try { rows = rowsOf(input.start); } catch (e) { fail(`playlist start: ${e.message.replace(/^RepoTown: /, "")}`); }
  states.push(JSON.stringify(dataOf(rows)));
  const frames = input.frames.map((f, i) => {
    const where = `playlist frames[${i}]`;
    if (!isObject(f)) fail(`${where} must be an object`);
    if (!Array.isArray(f.ops)) fail(`${where} ops must be an array`);
    if (f.ops.length > MAX_FRAME_OPS) fail(`${where} holds more than ${MAX_FRAME_OPS} ops`);
    f.ops.forEach((op, j) => {
      if (!isObject(op) || !["put", "merge", "delete"].includes(op.op)) fail(`${where} ops[${j}] must be a put, merge or delete op`);
      if (op.rev != null) fail(`${where} ops[${j}] must not carry rev`);
    });
    const frame = Object.freeze({ time: text(f.time, `${where} time`, 40), text: text(f.text, `${where} text`, 140), ops: clone(f.ops) });
    try {
      const { writes } = applyOps(key => (rows.has(key) ? { value: rows.get(key), rev: 0 } : undefined), frame.ops);
      rows = new Map(overlay(rows, writes));
      const data = dataOf(rows);
      normalize(data);
      states.push(JSON.stringify(data));
    } catch (e) { fail(`${where}: ${e.message.replace(/^RepoTown: /, "")}`); }
    return frame;
  });
  const source = isObject(input.source) ? clone(input.source) : {};
  return Object.freeze({
    [BRAND]: true, format: FORMAT, version: VERSION, name: text(input.name, "playlist name", 100) || text(input.start.name, "start name", 100),
    source: Object.freeze(source), frames: Object.freeze(frames), length: frames.length,
    state: position => JSON.parse(states[clamp(Math.round(Number(position) || 0), 0, frames.length)]),
  });
}

/**
 * Replays a playlist into a viewer (anything with update(state)), one frame every `interval` seconds. Returns a player
 * { position, length, frame, playing, play(), pause(), seek(position), next(), prev(), cancel() }; position 0 is the
 * start state and position n the state after frames[n - 1]. onFrame({ position, length, frame }) runs after each step.
 */
function play(viewer, playlist, options = {}) {
  if (typeof viewer?.update !== "function") fail("play needs a viewer with update(state)");
  if (viewer.timeTravel) fail("playlist playback is incompatible with City time travel");
  const list = definePlaylist(playlist);
  const interval = options.interval ?? 1.5;
  if (!(interval >= 0.05 && interval <= 3600)) fail("play interval must be from 0.05 to 3600 seconds");
  const loop = !!options.loop;
  let position = clamp(Math.round(Number(options.position) || 0), 0, list.length), timer = null, playing = false, cancelled = false;
  const frame = () => (position ? list.frames[position - 1] : null);
  const stop = () => { if (timer) clearTimeout(timer); timer = null; };
  const show = n => {
    if (cancelled) return;
    position = clamp(n, 0, list.length);
    viewer.update(list.state(position));
    options.onFrame?.({ position, length: list.length, frame: frame() });
  };
  const schedule = () => { stop(); if (playing) timer = setTimeout(tick, interval * 1000); };
  function tick() {
    timer = null;
    if (!playing) return;
    if (position >= list.length) {
      if (!loop || !list.length) { playing = false; options.onFrame?.({ position, length: list.length, frame: frame(), done: true }); return; }
      show(0);
    } else show(position + 1);
    schedule();
  }
  show(position);
  const player = {
    get position() { return position; },
    get length() { return list.length; },
    get frame() { return frame(); },
    get playing() { return playing; },
    playlist: list,
    play() {
      if (cancelled) return player;
      if (position >= list.length && !loop) show(0);
      playing = true; schedule();
      return player;
    },
    pause() { playing = false; stop(); return player; },
    seek(n) { show(Math.round(Number(n) || 0)); schedule(); return player; },
    next() { return player.seek(position + 1); },
    prev() { return player.seek(position - 1); },
    cancel() { playing = false; cancelled = true; stop(); },
  };
  if (options.autoplay !== false) player.play();
  return player;
}

module.exports = { FORMAT, VERSION, MAX_FRAMES, definePlaylist, play };
