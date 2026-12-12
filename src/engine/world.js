// The simulation world: a fixed-timestep game loop over the repository model, with scriptable NPCs, ordered systems
// and a deterministic event queue. It is the proven sim-game shape (accumulator loop with interpolation, a seeded
// RNG, systems run in a fixed order, entity scripts as coroutines) and runs headless in Node for tests.
"use strict";

const { fail, text, isObject, random } = require("./util.js");
const { HALL, AVATARS, MAX_ENTITIES, MEMORY_TOOLS } = require("./catalog.js");
const { normalize } = require("./model.js");
const { defineMap } = require("./map.js");
const { layout, routeBetween, doorOf, pathAt, lengthOf, roadAt } = require("./layout.js");
const BUILTIN = require("./scripts.js");
const GAMES = require("./games.js");
const { resolveRef } = require("./refs.js");
const { createRunner } = require("./workflow.js");
const { defineEconomy, createEconomy } = require("./economy.js");
const { defineQuality } = require("./quality.js");

const MAX_FRAME = 0.25, MAX_STEPS = 8, MAX_ERRORS = 50, MAX_SPEED = 20;
const NAME = /^[A-Za-z_][\w-]{0,39}$/;
const games = new WeakSet();
const OPTIONS = ["game", "seed", "step", "speed", "cast", "defaultScript", "map", "economy", "quality"];
const DEFINITION = ["scripts", "systems", "seed", "step", "speed", "cast", "defaultScript", "map", "economy", "quality"];

function scriptOf(name, value) {
  if (typeof value === "function") return Object.freeze({ name, run: value, on: Object.freeze({}) });
  if (!isObject(value)) fail(`game.scripts.${name} must be a generator function or an object of hooks`);
  for (const key of ["init", "update", "run"]) if (value[key] != null && typeof value[key] !== "function") fail(`game.scripts.${name}.${key} must be a function`);
  if (value.on != null && !isObject(value.on)) fail(`game.scripts.${name}.on must be an object of event handlers`);
  const on = Object.assign(Object.create(null), value.on || {});
  for (const [type, fn] of Object.entries(on)) if (typeof fn !== "function") fail(`game.scripts.${name}.on.${type} must be a function`);
  return Object.freeze({ name, init: value.init, update: value.update, run: value.run, on: Object.freeze(on) });
}

/**
 * Engine-internal: compiles a game definition (the built-in scripts plus def.scripts, and def.systems). Only
 * defineGame (for built-in and registered game files) and the engine's own tests call it; it is not part of the
 * RepoTown API, so data, clients and participants can never hand the engine code to run. Returns a frozen game
 * that createWorld() accepts.
 */
function compileGame(def = {}) {
  const step = def.step ?? 1 / 30;
  if (typeof step !== "number" || !(step >= 1 / 240 && step <= MAX_FRAME)) fail("game.step must be a number of seconds from 1/240 to 0.25");
  const speed = def.speed ?? 0.8;
  if (typeof speed !== "number" || !(speed > 0 && speed <= MAX_SPEED)) fail(`game.speed must be a number of cells per second above 0 and at most ${MAX_SPEED}`);
  const seed = def.seed;
  if (seed != null && typeof seed !== "string" && !Number.isFinite(seed)) fail("game.seed must be a string or a number");
  const scripts = new Map(Object.entries(BUILTIN).map(([name, s]) => [name, scriptOf(name, s)]));
  for (const [name, s] of Object.entries(def.scripts || {})) {
    if (!NAME.test(name)) fail(`game.scripts name ${JSON.stringify(name)} must be an identifier of at most 40 characters`);
    scripts.set(name, scriptOf(name, s));
  }
  const defaultScript = def.defaultScript ?? "patrol";
  if (typeof defaultScript !== "string" || !scripts.has(defaultScript)) fail(`game.defaultScript "${defaultScript}" is not defined`);
  const cast = new Map();
  if (def.cast != null) {
    if (!isObject(def.cast)) fail("game.cast must map person ids to script names");
    for (const [id, name] of Object.entries(def.cast)) {
      if (typeof name !== "string" || !scripts.has(name)) fail(`game.cast.${id} script "${name}" is not defined`);
      cast.set(id, name);
    }
  }
  const systems = def.systems ?? [];
  if (!Array.isArray(systems) || !systems.every(s => typeof s === "function")) fail("game.systems must be an array of functions (world, dt)");
  const map = def.map == null ? null : defineMap(def.map);
  const economy = defineEconomy(def.economy);
  const quality = defineQuality(def.quality);
  // Read-only views prevent callers from inserting a script after validation.
  const game = Object.freeze({
    id: def.id ?? null, file: def.file ?? null, seed, step, speed, defaultScript, map, economy, quality, systems: Object.freeze([...systems]),
    scripts: Object.freeze({ get: name => scripts.get(name), has: name => scripts.has(name), names: () => [...scripts.keys()] }),
    cast: Object.freeze({ get: id => cast.get(id), has: id => cast.has(id) }),
  });
  games.add(game);
  return game;
}

/**
 * Registers a game from a game file: id (an identifier of at most 40 characters, not already defined) and a definition
 * { scripts, systems, defaultScript, cast, seed, step, speed, map } (see city.md "Game files"). Call it at the top level
 * of a JavaScript file loaded with <script src> (or required in Node); calls from inline scripts, the console, timers,
 * eval or blob: and data: scripts are refused. The city worker loads the same file when spawn() runs this game.
 */
function registerGame(id, definition) {
  const file = GAMES.callerFile();
  if (file == null) fail(`registerGame("${id}") must run at the top level of a game file loaded with <script src>; RepoTown never runs game code from strings, data or messages`);
  if (typeof id !== "string" || !NAME.test(id)) fail("registerGame: the game id must be an identifier of at most 40 characters");
  if (GAMES.gameOf(id)) fail(`registerGame: game "${id}" is already defined`);
  if (!isObject(definition)) fail(`registerGame("${id}"): the definition must be an object`);
  for (const key of Object.keys(definition)) if (!DEFINITION.includes(key)) fail(`registerGame("${id}"): ${key} is not a game definition field (${DEFINITION.join(", ")})`);
  if (definition.scripts != null && !isObject(definition.scripts)) fail(`registerGame("${id}"): scripts must be an object of named scripts`);
  // A snapshot, validated now, so a later change to the file's objects cannot add code after registration.
  const def = Object.freeze({ ...definition, scripts: Object.freeze({ ...(definition.scripts || {}) }), systems: Object.freeze([...(definition.systems || [])]) });
  compileGame({ ...def, id });
  GAMES.add(id, def, file || null);
  return id;
}

/**
 * Validates a game: a game id (see RepoTown.games: a built-in game or one registered by a game file), or data
 * options { game, seed, step, speed, cast, defaultScript, map, economy, quality } where game is the id (default "town"), cast
 * maps person ids to script names, defaultScript names the script everyone else runs and economy sets the AI
 * Credits budget (see defineEconomy; false turns it off) and quality retunes floor producers (see quality.js). Options are data only: scripts
 * and systems come from the engine or a game file, never from options. A person runs person.script, else
 * cast[person.id], else defaultScript. Returns a frozen game that createWorld() and view({ game }) accept.
 */
function defineGame(input = {}) {
  if (games.has(input)) return input;
  if (typeof input === "string") input = { game: input };
  if (!isObject(input) || Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null) fail(`game must be a game id (${GAMES.gameIds().join(", ")}) or a plain object of options`);
  for (const key of Object.keys(input)) {
    if (key === "scripts" || key === "systems") fail(`game.${key} is not supported: RepoTown never runs game code from options. Pick a game id from RepoTown.games, or write a game file that calls RepoTown.registerGame (see city.md "Game files")`);
    if (!OPTIONS.includes(key)) fail(`game.${key} is not a game option (${OPTIONS.join(", ")})`);
  }
  const id = input.game ?? GAMES.DEFAULT_GAME, entry = GAMES.gameOf(id);
  if (!entry) fail(`game ${JSON.stringify(id)} is not a defined game (${GAMES.gameIds().join(", ")}); load its game file first`);
  const { game: _, cast: overrides, ...options } = input;
  const cast = entry.def.cast || overrides ? { ...(entry.def.cast || {}), ...(overrides || {}) } : undefined;
  return compileGame({ ...entry.def, ...options, cast, id, file: entry.file, defaultScript: input.defaultScript ?? entry.def.defaultScript });
}

// A signal is what a coroutine yields to wait: the world resumes it once done() is true, passing value().
const signal = (done, value = () => undefined) => Object.freeze({ done, value });
const isSignal = v => !!v && typeof v === "object" && typeof v.done === "function" && typeof v.value === "function";
const isIterator = v => !!v && typeof v === "object" && typeof v.next === "function";
const messageOf = err => String(err?.message || err).slice(0, 200);

/**
 * Creates a simulation world for a repository state. step() advances one fixed tick; advance(seconds) feeds real
 * time through an accumulator and returns the interpolation alpha for rendering between the last two ticks.
 * options.live makes a live world for a real repository (see real.js): people still walk, but nothing is simulated
 * and the simulation's write actions throw (see createRunner). options.lots restores saved lot positions (see lotsOf):
 * { [id]: { bx, bz, slot } }; a lot that is taken, pinned or terrain is ignored and the building is zoned as usual.
 */
function createWorld(state, gameInput, options = {}) {
  const game = defineGame(gameInput ?? {});
  let model = state?.byId ? state : normalize(state);
  const saved = isObject(options.lots) ? new Map(Object.entries(options.lots).filter(([, l]) => isObject(l))) : undefined;
  let plan = layout(model, null, game.map || undefined, saved);
  const rng = random(game.seed ?? model.name);
  const listeners = new Map(), npcs = new Map(), runtime = new Map(), errors = [], broken = new Set();
  let queue = [], acc = 0, time = 0, frame = 0, alpha = 0, version = 0;

  const record = entry => { errors.push(Object.freeze({ ...entry, time })); if (errors.length > MAX_ERRORS) errors.shift(); };
  function emit(type, detail = {}) {
    if (typeof type !== "string" || !type) fail("emit: event type must be a non-empty string");
    if (!isObject(detail)) fail(`emit ${type}: detail must be an object`);
    queue.push(Object.freeze({ ...detail, type }));
  }
  function on(type, fn) {
    if (typeof type !== "string" || !type) fail("on: event type must be a non-empty string (or \"*\")");
    if (typeof fn !== "function") fail(`on ${type}: listener must be a function`);
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
    return () => listeners.get(type)?.delete(fn);
  }

  // ----- NPCs -----
  // Ids and GitHub references ("#12", "owner/repo#7", issue or pull request URLs) name the same buildings.
  const resolve = ref => (ref == null ? null : resolveRef(model, ref));
  const idOf = ref => resolve(ref)?.id ?? String(ref);
  const standAt = id => { const lot = plan.lots.get(id); return lot && doorOf(lot, { x: 1, z: 0 }); };
  function crash(n, r, err) {
    r.stopped = true; r.iter = null; r.wait = null; endWalk(n, r, false);
    n.error = messageOf(err);
    record({ id: n.id, script: n.script, message: n.error });
    emit("npc:error", { id: n.id, script: n.script, message: n.error });
  }
  function guard(n, r, fn) {
    if (r.stopped) return undefined;
    try { return fn(); } catch (err) { crash(n, r, err); return undefined; }
  }
  function endWalk(n, r, result) {
    const w = r.walk;
    if (!w) return;
    r.walk = null; n.walking = false; n.target = null; w.job.result = result;
  }
  // Walks the roads to a lot's door. To sit, it then steps onto the middle of the lot's tile and stays seated there
  // until it moves again; a seated NPC steps back to the door before walking anywhere else.
  function go(n, r, target, sit) {
    const id = idOf(target), to = plan.lots.get(id), job = { result: undefined };
    endWalk(n, r, false);
    const there = n.lot === id && (sit ? n.seated === id : !n.seated);
    if (!to) job.result = false;
    else if (there) job.result = true;
    else {
      const points = n.lot === id ? [standAt(id)] : routeBetween(plan.lots.get(n.lot) || plan.lots.get(HALL), to).slice(1, -1);
      if (sit) points.push({ x: to.x, z: to.z });
      const path = [{ x: n.x, z: n.z }];
      for (const p of points) {
        const last = path[path.length - 1];
        if (Math.abs(last.x - p.x) > 1e-9 || Math.abs(last.z - p.z) > 1e-9) path.push(p);
      }
      n.seated = null;
      if (path.length < 2) { n.lot = id; n.seated = sit ? id : null; job.result = true; }
      else { r.walk = { path, length: lengthOf(path), d: 0, target: id, sit, job }; n.walking = true; n.target = id; n.lot = null; }
    }
    return signal(() => job.result !== undefined, () => job.result);
  }
  function makeApi(n, r) {
    const api = {
      self: n, world,
      get time() { return time; },
      get memory() { return n.memory; },
      random: () => rng(),
      pick: list => (list && list.length ? list[Math.floor(rng() * list.length)] : undefined),
      chance: p => rng() < p,
      get: ref => resolve(ref),
      lot: ref => plan.lots.get(idOf(ref)) || null,
      find(filter) {
        if (filter == null) return model.entities.slice();
        if (typeof filter === "function") return model.entities.filter(filter);
        if (!isObject(filter)) fail("find: filter must be a function or an object of fields");
        return model.entities.filter(e => Object.entries(filter).every(([k, v]) => Array.isArray(v) ? v.includes(e[k]) : e[k] === v));
      },
      npcs: () => [...npcs.values()],
      emit: (type, detail = {}) => emit(type, { ...detail, from: n.id }),
      say(value, seconds = 2.5) {
        const line = text(value, "say", 80);
        if (!line) { n.speech = null; return; }
        if (!(seconds > 0)) fail("say: seconds must be positive");
        n.speech = { text: line, until: time + seconds };
        emit("npc:said", { id: n.id, text: line });
      },
      place(target) {
        endWalk(n, r, false);
        let at;
        if (isObject(target) && Number.isFinite(target.x) && Number.isFinite(target.z)) { at = { x: target.x, z: target.z }; n.lot = null; }
        else {
          const id = idOf(target);
          at = standAt(id);
          if (!at) fail(`place: unknown lot ${target}`);
          n.lot = id;
        }
        n.x = n.px = at.x; n.z = n.pz = at.z; n.seated = null;
      },
      walkTo: target => go(n, r, target, false),
      sit: target => go(n, r, target, true),
      stop() { endWalk(n, r, false); },
      speed(value) {
        if (value === undefined) return r.speed;
        if (typeof value !== "number" || !(value > 0 && value <= MAX_SPEED)) fail(`speed must be above 0 and at most ${MAX_SPEED} cells per second`);
        return (r.speed = value);
      },
      wait(seconds) {
        if (typeof seconds !== "number" || !(seconds >= 0)) fail("wait: seconds must be a non-negative number");
        const until = time + seconds;
        return signal(() => time >= until - 1e-9);
      },
      until(test) {
        if (typeof test !== "function") fail("until: expects a function");
        return signal(() => !!test());
      },
      // Developer actions on pull request floors (see workflow.js): the NPC's avatar is the producer of its work.
      approve: ref => workflows.review(idOf(ref), "approved", n.person.label),
      requestChanges: ref => workflows.review(idOf(ref), "changes", n.person.label),
      repair: ref => workflows.repair(idOf(ref), n.person.avatar, n.person.label),
      merge: ref => workflows.merge(idOf(ref), n.person.label),
      upgrade: ref => workflows.upgrade(idOf(ref), n.person.label),
      markReady: ref => workflows.markReady(idOf(ref), n.person.label),
      build: ref => workflows.build(idOf(ref), n.person.avatar, n.person.label),
      // Coding agents (see the coder script): open a draft pull request that closes an issue, and leave the city.
      code: ref => workflows.code(idOf(ref), n.person.avatar, n.person.label),
      leave: () => workflows.leave(n.id),
      waitFor(type, filter) {
        if (typeof type !== "string" || !type) fail("waitFor: event type must be a non-empty string");
        const job = { event: undefined };
        r.waiters.push({ type, filter, job });
        return signal(() => job.event !== undefined, () => job.event);
      },
    };
    return Object.freeze(api);
  }
  function toSignal(value) {
    if (value === undefined) return null;
    if (typeof value === "number") return value > 0 ? (r => signal(() => time >= r - 1e-9))(time + value) : null;
    if (isSignal(value)) return value;
    fail(`a script yielded ${value === null ? "null" : typeof value}; yield nothing, a number of seconds or an api signal (wait, walkTo, waitFor, until)`);
    return null;
  }
  function resume(n, r) {
    if (!r.iter || r.stopped) return;
    if (r.wait && !r.wait.done()) return;
    const value = r.wait ? r.wait.value() : undefined;
    r.wait = null;
    guard(n, r, () => {
      const res = r.iter.next(value);
      if (res.done) r.iter = null;
      else r.wait = toSignal(res.value);
    });
  }
  function start(n, r) {
    const s = r.script;
    if (s.init) guard(n, r, () => s.init(n, r.api));
    if (s.run) guard(n, r, () => { const out = s.run(n, r.api); r.iter = isIterator(out) ? out : null; });
    resume(n, r);
  }
  function scriptName(person) { return person.script || game.cast.get(person.id) || game.defaultScript; }
  function spawn(person, player = false) {
    const name = player ? "idle" : scriptName(person), script = game.scripts.get(name);
    if (!script) fail(`person ${person.id} script "${name}" is not defined`);
    const hall = standAt(HALL);
    const n = { id: person.id, person, script: name, x: hall.x, z: hall.z, px: hall.x, pz: hall.z, dx: 1, dz: 0,
      lot: HALL, seated: null, target: null, walking: false, speech: null, error: null, memory: {} };
    const r = { player, script, iter: null, wait: null, walk: null, speed: game.speed, stopped: false, waiters: [] };
    r.api = makeApi(n, r);
    npcs.set(n.id, n); runtime.set(n.id, r);
    if (!player) start(n, r);
    emit("npc:spawned", { id: n.id, script: name });
    return n;
  }
  function despawn(id) {
    const n = npcs.get(id), r = runtime.get(id);
    if (!n) return;
    r.stopped = true; endWalk(n, r, false);
    npcs.delete(id); runtime.delete(id);
    emit("npc:despawned", { id });
  }

  // A reserved building occupies its lot but is not a repository row until its courier arrives.
  const reserved = new Map();
  let courier = 0;
  // GitHub has already accepted the task. Keep its authoritative lot through
  // polls, but let the presenter reveal the lab only when the courier arrives.
  function deliverSession(source, target) {
    const from = model.byId.get(source);
    if (!options.live || !["issue", "pull"].includes(from?.kind) || !model.byId.get(target)?.lab) return false;
    ship({ id: source, engine: "copilot", label: "Copilot" }, { output: "session", target }, 0, () => true);
    version++;
    return true;
  }
  function ship(agent, result, index, deliver) {
    const { target, output, item } = result;
    let id;
    do id = `courier:${++courier}`; while (model.byId.has(id) || npcs.has(id));
    const n = spawn({ id, kind: "person", avatar: agent.engine, label: agent.label, visits: [] }, true);
    const r = runtime.get(id), from = plan.lots.get(agent.id), to = plan.lots.get(target);
    const path = routeBetween(from, to), length = lengthOf(path);
    n.x = n.px = from.x; n.z = n.pz = from.z;
    n.lot = null; n.walking = true; n.target = target;
    n.carrying = Object.freeze({ agent: agent.id, output, target, ...(item && { item: Object.freeze(item) }) });
    const memory = MEMORY_TOOLS.includes(output);
    r.delivery = { deliver, kind: to.kind, building: memory ? null : reserved.get(target), memory, to };
    r.speed = length / 1.6;
    r.walk = { path, length, d: 0, target, job: {}, start: time + index * 0.25 };
    emit(memory ? "workflow:memory-dispatched" : "workflow:output", { ...n.carrying, carrier: id });
  }
  function finishDelivery(n, r, cancelled = false) {
    const { target } = n.carrying;
    const { deliver, building, memory } = r.delivery;
    if (building) reserved.delete(target);
    r.delivery = null;
    const done = !cancelled && deliver(building);
    if (building && !done) {
      // A comment addressed to this new PR must never land on a replacement with the same id.
      for (const other of npcs.values()) {
        if (other.carrying?.output === "comment-memory" && other.target === target) finishDelivery(other, runtime.get(other.id), true);
      }
    }
    const event = !done ? "workflow:cancelled" : memory ? "workflow:memory" : "workflow:delivered";
    emit(event, { ...n.carrying, carrier: n.id, ...(n.carrying.output === "repo-memory" && { branch: target }) });
    despawn(n.id);
    if (n.carrying.output === "session") version++;
  }

  // ----- the loop -----
  function dispatch(event) {
    for (const key of [event.type, "*"]) for (const fn of [...(listeners.get(key) || [])]) {
      try { fn(event); } catch (err) { record({ event: event.type, message: messageOf(err) }); }
    }
    for (const [id, r] of runtime) {
      if (r.player) continue;
      const n = npcs.get(id), handler = r.script.on[event.type];
      if (handler) guard(n, r, () => handler(n, event, r.api));
      if (!r.waiters.length) continue;
      r.waiters = r.waiters.filter(w => {
        if (w.type !== event.type) return true;
        const hit = guard(n, r, () => !w.filter || !!w.filter(event));
        if (hit) w.job.event = event;
        return !hit && !r.stopped;
      });
    }
  }
  function move(n, r, dt) {
    const w = r.walk;
    if (!w || time < (w.start ?? 0)) return;
    w.d = Math.min(w.length, w.d + r.speed * dt);
    const p = pathAt(w.path, w.d);
    n.x = p.x; n.z = p.z;
    if (p.dx || p.dz) { n.dx = p.dx; n.dz = p.dz; }
    if (w.d >= w.length - 1e-9) {
      endWalk(n, r, true); n.lot = w.target; if (w.sit) n.seated = w.target;
      emit("npc:arrived", { id: n.id, lot: w.target });
      if (r.delivery) finishDelivery(n, r);
    }
  }
  function step() {
    const dt = game.step;
    for (const n of npcs.values()) { n.px = n.x; n.pz = n.z; }
    const events = queue; queue = [];
    for (const event of events) dispatch(event);
    try { workflows.tick(); } catch (err) { record({ system: "workflows", message: messageOf(err) }); }
    game.systems.forEach((system, i) => {
      if (broken.has(i)) return;
      try { system(world, dt); } catch (err) { broken.add(i); record({ system: i, message: messageOf(err) }); }
    });
    for (const [id, r] of runtime) {
      if (r.player) continue;
      const n = npcs.get(id);
      if (r.script.update) guard(n, r, () => r.script.update(n, r.api, dt));
      resume(n, r);
    }
    for (const [id, r] of runtime) move(npcs.get(id), r, dt);
    time += dt; frame++;
    for (const n of npcs.values()) if (n.speech && time >= n.speech.until - 1e-9) n.speech = null;
  }
  function advance(seconds) {
    if (typeof seconds !== "number" || !(seconds > 0)) return alpha;
    acc += Math.min(seconds, MAX_FRAME);
    let steps = 0;
    while (acc >= game.step - 1e-12 && steps < MAX_STEPS) { step(); acc -= game.step; steps++; }
    // Drop any backlog rather than spiral: a slow frame slows the city down instead of freezing it.
    if (acc >= game.step) acc %= game.step;
    acc = Math.max(0, acc);
    return (alpha = acc / game.step);
  }

  // ----- data updates -----
  const fieldsOf = e => Object.keys(e).filter(k => k !== "id" && k !== "kind" && (e[k] == null || typeof e[k] !== "object"));
  // Lots the player chose for buildings the next update adds (see layout's wanted).
  const wanted = new Map();
  function update(next, lots) {
    next = workflows.withOverrides(next?.byId ? next : normalize(workflows.carry(next)));
    for (const p of next.people) { const name = scriptName(p); if (!game.scripts.has(name)) fail(`person ${p.id} script "${name}" is not defined`); }
    const before = model;
    if (options.live && lots) for (const [id, lot] of Object.entries(lots)) wanted.set(id, lot);
    for (const [id, r] of runtime) {
      if (!r.delivery) continue;
      const n = npcs.get(id), dest = next.byId.get(n.carrying.target);
      const { building, kind } = r.delivery;
      const invalid = building ? dest || next.entities.length >= MAX_ENTITIES : (dest || reserved.get(n.target))?.kind !== kind;
      if (next.byId.has(id) || invalid) finishDelivery(n, r, true);
    }
    model = next;
    const pending = [...reserved.values()].map(e => e.feature && next.byId.get(e.feature)?.kind !== "feature" ? { ...e, feature: "" } : e);
    plan = layout(pending.length ? { ...next, entities: next.entities.concat(pending) } : next, plan, undefined, wanted);
    wanted.clear(); version++;
    for (const e of next.entities) {
      const old = before.byId.get(e.id);
      if (!old || old.kind !== e.kind) { if (old && old.kind !== "person") emit("entity:removed", { id: e.id, kind: old.kind }); emit("entity:added", { id: e.id, kind: e.kind }); continue; }
      const changed = fieldsOf(e).filter(k => e[k] !== old[k]);
      if (changed.length) emit("entity:changed", { id: e.id, kind: e.kind, changed, previous: Object.fromEntries(changed.map(k => [k, old[k]])) });
    }
    for (const e of before.entities) if (!next.byId.has(e.id)) emit("entity:removed", { id: e.id, kind: e.kind });
    for (const [id, r] of runtime) {
      if (r.delivery) {
        const n = npcs.get(id), to = plan.lots.get(n.target), old = r.delivery.to;
        if (old.x !== to.x || old.z !== to.z) {
          const path = routeBetween(old, to);
          r.walk.path.push(...path.slice(1));
          r.walk.length = lengthOf(r.walk.path);
          r.delivery.to = to;
        }
      }
      // Room actors are transient. A repository update that introduces the same id always wins.
      if (r.player ? next.byId.has(id) : next.byId.get(id)?.kind !== "person") despawn(id);
    }
    for (const p of next.people) {
      const n = npcs.get(p.id);
      if (!n) { spawn(p); continue; }
      const restart = scriptName(p) !== n.script;
      n.person = p;
      if (restart) { despawn(p.id); spawn(p); continue; }
      const r = runtime.get(p.id);
      if (r.walk?.target && !plan.lots.has(r.walk.target)) endWalk(n, r, false);
      if (n.lot && !plan.lots.has(n.lot)) n.lot = null;
      // A seated NPC moves with its tile when the layout changes, and stands up when the tile is gone.
      const seat = n.seated && plan.lots.get(n.seated);
      if (seat) { n.x = n.px = seat.x; n.z = n.pz = seat.z; } else n.seated = null;
    }
    return world;
  }

  function createPlayer(participant) {
    const id = `room:${participant.id}`;
    if (options.live || model.byId.has(id) || runtime.has(id)) return null;
    const { login, anonymous } = participant;
    const avatar = anonymous ? login : "github";
    const photo = anonymous ? null : participant.avatar;
    if (anonymous ? !AVATARS.includes(login) : typeof photo !== "string" || !photo.startsWith("https://avatars.githubusercontent.com/")) return null;
    const label = anonymous ? `${login} (${participant.id})` : `@${login}`;
    const n = spawn({ id, kind: "person", avatar, photo, label, visits: [] }, true);
    const r = runtime.get(id);
    const handle = {
      id,
      get active() { return runtime.get(id) === r; },
      walk(x, z) {
        const b = plan.bounds;
        if (!handle.active || !Number.isFinite(x) || !Number.isFinite(z) ||
            x < roadAt(b.minBx) || x > roadAt(b.maxBx + 1) || z < roadAt(b.minBz) || z > roadAt(b.maxBz + 1)) return false;
        endWalk(n, r, false);
        n.seated = n.lot = null;
        const path = [{ x: n.x, z: n.z }];
        if (x !== n.x) path.push({ x, z: n.z });
        if (z !== n.z) path.push({ x, z });
        if (path.length > 1) {
          r.walk = { path, length: lengthOf(path), d: 0, target: null, job: {} };
          n.walking = true;
        }
        return true;
      },
      say: line => { if (handle.active) r.api.say(line); },
      release() { if (handle.active) despawn(id); },
    };
    return handle;
  }

  const world = {
    get model() { return model; },
    get plan() { return plan; },
    get game() { return game; },
    get time() { return time; },
    get frame() { return frame; },
    get version() { return version; },
    get alpha() { return alpha; },
    get live() { return !!options?.live; },
    get rateLimits() { return options?.rateLimits ?? null; },
    get npcs() { return [...npcs.values()]; },
    get errors() { return errors.slice(); },
    npc: id => npcs.get(String(id)) || null,
    resolve,
    random: () => rng(),
    step() { step(); return world; },
    advance, update, on, emit, createPlayer, deliverSession,
    dispatch: (id, target) => workflows.dispatch(id, target),
    dispatchWork: (id, item, agent) => workflows.dispatchWork(id, item, agent),
    cancelWork: (id, item) => workflows.cancelWork(id, item),
    setWorkflow: (id, spec) => workflows.set(id, spec),
    addWorkflow: (spec, options) => workflows.add(spec, options),
    workflowStatus: id => workflows.status(id),
    setActions: (id, spec) => workflows.setActions(id, spec),
    dispatchRun: id => workflows.dispatchRun(id),
    runStatus: id => workflows.runStatus(id),
    economy: () => workflows.economy(),
    approve: (id, by) => workflows.review(id, "approved", by),
    requestChanges: (id, by) => workflows.review(id, "changes", by),
    repair: (id, producer = "mona", by) => workflows.repair(id, producer, by),
    merge: (id, by) => workflows.merge(id, by),
    upgrade: (id, by) => workflows.upgrade(id, by),
    markReady: (id, by) => workflows.markReady(id, by),
    comment: (id, body, by) => workflows.comment(id, body, by),
    steer: (id, body, by) => workflows.steer(id, body, by),
    build: (feature, producer = "mona", by) => workflows.build(feature, producer, by),
    fileIssue: (issue, by, options) => workflows.file(issue, by, options),
    code: (issue, producer = "copilot", by) => workflows.code(issue, producer, by),
    editIssue: (id, patch, by) => workflows.editIssue(id, patch, by),
    snapshot: () => ({ time, frame, npcs: [...npcs.values()].map(n => ({ id: n.id, script: n.script, x: n.x, z: n.z, lot: n.lot, seated: n.seated, target: n.target, walking: n.walking, speech: n.speech?.text || null, error: n.error, ...(n.carrying && { carrying: n.carrying }) })) }),
  };
  // The economy draws from its own seeded source, so costs never shift the NPC scripts' random numbers.
  const economy = createEconomy({ get time() { return time; }, emit }, game.economy, random(`${game.seed ?? model.name}:aic`));
  const workflows = createRunner({ get model() { return model; }, get plan() { return plan; }, get time() { return time; }, update, emit, on, economy,
    npc: world.npc, replicated: options.replicated, reserved, ship,
    want: (id, lot) => { if (lot) wanted.set(id, { bx: lot.bx, bz: lot.bz, slot: lot.slot }); },
    quality: game.quality, random: random(`${game.seed ?? model.name}:quality`), actionsRandom: random(`${game.seed ?? model.name}:actions`), live: !!options?.live });
  for (const p of model.people) spawn(p);
  return world;
}

/** A plan's building lots as { [id]: { bx, bz, slot } } for createWorld's options.lots (the hall and floors have none). */
function lotsOf(plan) {
  const out = {};
  for (const [id, lot] of plan?.lots || []) if (lot.slot >= 0 && Number.isInteger(lot.bx) && Number.isInteger(lot.bz)) out[id] = { bx: lot.bx, bz: lot.bz, slot: lot.slot };
  return out;
}

module.exports = { createWorld, defineGame, registerGame, compileGame, lotsOf };
