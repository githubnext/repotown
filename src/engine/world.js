// The simulation world: a fixed-timestep game loop over the repository model, with scriptable NPCs, ordered systems
// and a deterministic event queue. It is the proven sim-game shape (accumulator loop with interpolation, a seeded
// RNG, systems run in a fixed order, entity scripts as coroutines) and runs headless in Node for tests.
import { canonical, fail, text, isObject, oneOf, random } from "./util.js";
import { checkpoint, openCheckpoint } from "./checkpoint.js";
import { HALL, MEETING_ROOM, CAFETERIA, AVATARS, MAX_ENTITIES, MAX_PEOPLE, MEMORY_TOOLS } from "./catalog.js";
import { filterModel, normalize, planetariumOf, pullStatus, withFeatures, withPlanetariums, withPullCI } from "./model.js";
import { defineFeatures } from "./features.js";
import { defineMap } from "./map.js";
import { layout, withPlaybookLots, routeBetween, doorOf, pathAt, lengthOf, roadAt } from "./layout.js";
import { GAMES, SCRIPTS } from "./games.js";
import { replay } from "./scripts.js";
import { resolveRef } from "./refs.js";
import { gitRepository } from "./git.js";
import { createRunner, toState } from "./workflow.js";
import { becameReady, workflowCI } from "./actions.js";
import { createEcosystem } from "./ecosystem/simulation.js";
import { DAY, defineEconomy, createEconomy } from "./economy.js";
import { defineQuality } from "./quality.js";
import { createPortfolio, definePortfolio, restorePortfolio } from "./portfolio.js";
import { defineDebt, withDebt } from "./debt.js";
import { createPlaybooks } from "./playbooks/simulation.js";
import { linesForRegions } from "./playbooks/coding.js";
import { validateTree } from "./playbooks/integration.js";
import { STUDY } from "./playbooks/decision.js";
import { domainOf, headOf, HOUR, protectedPull, settings, sizeOf } from "./playbooks/settings.js";
import { concentrationRate, levelAt } from "./playbooks/flow.js";
import { defineProduction } from "./playbooks/on-call.js";
import { productionHost } from "./production-host.js";
import { forecastProduction } from "./production.js";
import { defineWeather, weatherAt, weatherTypes } from "./weather.js";

// Convert wall time at playback boundaries, not inside deterministic simulation steps.
export const GAME_SECONDS_PER_SECOND = 0.5;
const COURIER_SECONDS = 1.6, WALK_SECONDS = COURIER_SECONDS / 0.8;
const MAX_FRAME = 0.25, MAX_STEPS = 8, MAX_ERRORS = 50, MAX_SPEED = 20;
const games = new WeakSet();
const OPTIONS = ["game", "seed", "step", "speed", "cast", "defaultScript", "map", "maxRepos", "maxTaskAgents", "closedIssueRetentionDays", "playerActions", "economy", "quality", "debt", "features", "simulation", "production", "weather", "portfolio"];
function defineScript(name, value) {
  const hooks = typeof value === "function" ? { run: value } : value;
  const on = Object.freeze(Object.assign(Object.create(null), "on" in hooks ? hooks.on : {}));
  return Object.freeze({ name, ...hooks, on });
}
const scripts = new Map(Object.entries(SCRIPTS).map(([name, value]) => [name, defineScript(name, value)]));
const replayScript = defineScript("replay", replay);

/** Validate a built-in game id or data options and return an immutable game for createWorld or view. */
function defineGame(def = {}) {
  if (games.has(def)) return def;
  if (typeof def === "string") def = { game: def };
  if (!isObject(def) || Object.getPrototypeOf(def) !== Object.prototype && Object.getPrototypeOf(def) !== null) fail(`game must be a game id (${Object.keys(GAMES).join(", ")}) or a plain object of options`);
  for (const key of Object.keys(def)) {
    if (key === "scripts" || key === "systems") fail(`game.${key} is not supported: RepoTown never runs game code from options. Pick a game id from RepoTown.games`);
    if (!OPTIONS.includes(key)) fail(`game.${key} is not a game option (${OPTIONS.join(", ")})`);
  }
  const id = def.game ?? "town";
  if (typeof id !== "string" || !Object.hasOwn(GAMES, id)) fail(`game ${JSON.stringify(id)} is not a defined game (${Object.keys(GAMES).join(", ")})`);
  const step = def.step ?? 1 / 30;
  if (typeof step !== "number" || !(step >= 1 / 240 && step <= MAX_FRAME)) fail("game.step must be a number of seconds from 1/240 to 0.25");
  const speed = def.speed;
  if (speed !== undefined && (typeof speed !== "number" || !(speed > 0 && speed <= MAX_SPEED))) fail(`game.speed must be a number of cells per second above 0 and at most ${MAX_SPEED}`);
  const seed = def.seed;
  if (seed != null && typeof seed !== "string" && !Number.isFinite(seed)) fail("game.seed must be a string or a number");
  const maxRepos = def.maxRepos;
  if (maxRepos !== undefined && (!Number.isSafeInteger(maxRepos) || maxRepos < 1)) fail("game.maxRepos must be a positive safe integer");
  const { maxTaskAgents = 2 } = def;
  if (!Number.isSafeInteger(maxTaskAgents) || maxTaskAgents < 1) fail("game.maxTaskAgents must be a positive safe integer");
  const { playerActions = true } = def;
  if (typeof playerActions !== "boolean") fail("game.playerActions must be a boolean");
  const { closedIssueRetentionDays = 1 } = def;
  if (!Number.isSafeInteger(closedIssueRetentionDays) || closedIssueRetentionDays < 0) fail("game.closedIssueRetentionDays must be a non-negative safe integer");
  const defaultScript = def.defaultScript ?? GAMES[id];
  if (typeof defaultScript !== "string" || !scripts.has(defaultScript)) fail(`game.defaultScript "${defaultScript}" is not defined`);
  const cast = new Map();
  if (def.cast != null) {
    if (!isObject(def.cast)) fail("game.cast must map person ids to script names");
    for (const [id, name] of Object.entries(def.cast)) {
      if (typeof name !== "string" || !scripts.has(name)) fail(`game.cast.${id} script "${name}" is not defined`);
      cast.set(id, name);
    }
  }
  const map = def.map == null ? null : defineMap(def.map);
  const features = defineFeatures(def.features);
  const economy = defineEconomy(features.economy ? def.economy : false);
  const quality = defineQuality(def.quality);
  // Read-only views prevent callers from inserting a script after validation.
  const game = Object.freeze({
    production: def.production === undefined ? false : defineProduction(def.production),
    ...(def.portfolio != null && { portfolio: definePortfolio(def.portfolio) }),
    weather: defineWeather(def.weather),
    id, seed, step, speed, defaultScript, map, maxRepos, maxTaskAgents, closedIssueRetentionDays, playerActions, economy, quality, debt: defineDebt(def.debt), features, simulation: settings(def.simulation),
    scripts: Object.freeze({ get: name => scripts.get(name), has: name => scripts.has(name), names: () => [...scripts.keys()] }),
    cast: Object.freeze({ get: id => cast.get(id), has: id => cast.has(id), entries: () => [...cast] }),
  });
  games.add(game);
  return game;
}

// A signal is what a coroutine yields to wait: the world resumes it once done() is true, passing value().
const signal = (done, value = () => undefined, state = null) => Object.freeze({ done, value, state });
const walkSignal = job => signal(() => job.result !== undefined, () => job.result, { walk: job });
const isSignal = v => !!v && typeof v === "object" && typeof v.done === "function" && typeof v.value === "function";
const isIterator = v => !!v && typeof v === "object" && typeof v.next === "function";
const messageOf = err => String(err?.message || err).slice(0, 200);

function randomSources({ repo, name }, configured, saved = null) {
  const id = repo.toLowerCase() || name;
  const seed = repo && configured != null ? JSON.stringify([id, configured]) : configured ?? id;
  return { seed, npc: random(saved?.npc ?? seed), economy: random(saved?.economy ?? `${seed}:aic`),
    quality: random(saved?.quality ?? `${seed}:quality`), actions: random(saved?.actions ?? `${seed}:actions`) };
}

/**
 * Creates a simulation world for a repository state. step() advances one fixed tick; advance(seconds) feeds game
 * time through an accumulator and returns the interpolation alpha for rendering between the last two ticks.
 * options.live follows a real repository; options.replay follows a historical log. People still walk, but nothing is simulated
 * and the simulation's write actions throw (see createRunner). options.lots restores saved lot positions (see lotsOf):
 * { [id]: { bx, bz, slot } }; a lot that is taken, pinned or terrain is ignored and the building is zoned as usual.
 * options.scientific authorizes Study treatments on a local synthetic board. A game or save cannot opt itself in.
 */
function createWorld(state, gameInput, options = {}) {
  const game = defineGame(gameInput ?? {});
  // The same town can be opened on map pages with different numbers of neighbors.
  const configuration = () => ({ ...game, maxRepos: undefined, scripts: undefined, cast: game.cast.entries(),
    replicated: !!options.replicated, scientific: !!options.scientific, leased: !!options.portfolioLease,
    board: options.replicated ? options.playbooks === true : options.playbooks !== false });
  const cut = options.checkpoint == null ? null : openCheckpoint(options.checkpoint, "town/1", configuration(),
    ["data", "lots", "execution"]);
  const execution = cut?.domains.execution;
  if (cut) {
    const { data, lots, playbooks, actions, ecosystem, portfolio } = cut.domains;
    const work = playbooks?.work ?? actions;
    if (!work?.actions || !work.wallet || !work.streams ||
      ![execution.streams?.npc, work.streams.economy, work.streams.quality, work.streams.actions].every(n =>
        Number.isInteger(n) && n >= 0 && n <= 0xffffffff) ||
      cut.clock.unit !== "frame" || !Number.isSafeInteger(work.timeline) || work.timeline < cut.clock.position ||
      cut.commands !== work.serial || cut.observations !== execution.workflowRunId || typeof cut.clock.stopped !== "boolean" ||
      !Array.isArray(execution.workflowRuns) || execution.workflowRuns.length > 512 ||
      !Array.isArray(execution.runner?.sessions) || !Array.isArray(execution.expires) ||
      !Array.isArray(execution.errors) || execution.errors.length > MAX_ERRORS ||
      !Number.isFinite(cut.clock.time) || cut.clock.time < 0 || !(cut.clock.acc >= 0 && cut.clock.acc < game.step) ||
      !Array.isArray(execution.queue) || !Array.isArray(execution.residents) || !Array.isArray(execution.planetariums) ||
      !!game.portfolio !== !!portfolio || options.live || options.replay || options.history)
      fail("Invalid town continuation");
    state = data;
    options = Object.assign(Object.create(options), { lots, playbookState: playbooks, actionState: actions,
      ecosystemState: ecosystem, portfolioState: portfolio });
  }
  const portfolio = game.portfolio && (options.portfolioState ? restorePortfolio(options.portfolioState) : createPortfolio(game.portfolio));
  const observed = options.live || options.replay;
  const simulateChanges = !observed && !options.history;
  const simulation = options.playbookState?.config ? settings(options.playbookState.config) : game.simulation;
  const queued = simulateChanges && !!simulation.mergeQueue;
  const pooled = simulateChanges && !!simulation.runnerSlots;
  let model = withFeatures(state?.byId ? state : normalize(state), game.features);
  const ecosystem = !simulateChanges || model.host ? null : options.ecosystem ??
    (simulation.ecosystem || options.ecosystemState ? createEcosystem(simulation.ecosystem, options.ecosystemState) : null);
  const startMinute = execution?.startMinute ?? ecosystem?.now ?? 0;
  let island;
  const work = options.actionState ?? options.playbookState?.work;
  let sources = randomSources(model, game.seed, { ...work?.streams, ...execution?.streams });
  if (queued) validateTree(model);
  if (simulateChanges && !pooled) model = withPullCI(model);
  const simulateDebt = simulateChanges && game.features.pulls && game.debt;
  if (simulateDebt) model = withDebt(model, game);
  const saved = isObject(options.lots) ? new Map(Object.entries(options.lots).filter(([, l]) => isObject(l))) : undefined;
  const simulated = !observed && (options.replicated ? options.playbooks === true : options.playbooks !== false) &&
    game.features.people && game.features.pulls;
  const scientific = options.scientific === true;
  if (scientific && (!simulated || !simulateChanges || options.replicated || model.host || !game.features.npcEditor))
    fail("Scientific mode requires a local synthetic playbook board");
  if (!scientific && (game.simulation.workTransition || simulation.workTransition))
    fail("Work transition policies require scientific mode");
  const independentWalks = scientific && ["remote", "coordination", "hybrid", "instant"].includes(simulation.workTransition?.mode);
  if (queued && !simulated) fail("Merge queue requires an authoritative playbook board");
  if (options.cognition && (!simulated || !simulateChanges || options.replicated || model.host || options[STUDY]))
    fail("NPC cognition requires a local synthetic playbook board");
  if (options.experimentalSkills && (!simulated || !simulateChanges || options.history || options.replicated ||
      model.host || !game.features.npcEditor || simulation.reviewerPolicy !== "board"))
    fail("Experimental skills require a local synthetic playbook board");
  if (simulateChanges && options[STUDY] && simulation.reviewerPolicy !== "board")
    fail("Reviewer arbitration cannot be combined with a study intervention");
  // Residents attend scheduled briefings in a meeting room beside the playbook tables.
  let meets = simulated && (game.simulation.meetings.length > 0 ||
    options.playbookState?.books?.some(b => b.manifest?.contributes?.some(c => ["meeting", "standup"].includes(c.rule?.action?.id))));
  let portal = null, teamHome = false;
  let nextResident = 1;
  const away = new Set();
  function furnish(next, entities, previous) {
    const tiles = [];
    if (simulated && simulation.cafeteria !== false && !options.history && !entities.byId.has(CAFETERIA))
      tiles.push({ id: CAFETERIA, kind: "meeting" });
    if (meets && !entities.byId.has(MEETING_ROOM)) tiles.push({ id: MEETING_ROOM, kind: "meeting" });
    if (portal) {
      while (entities.byId.has(portal.id) || next.lots.has(portal.id)) portal = { ...portal, id: portal.id + ":" };
      tiles.push(portal);
    }
    return withPlaybookLots(next, tiles, previous);
  }
  // A reserved building occupies a lot before the safe output becomes a repository row.
  const reserved = new Map();
  for (const { delivery } of execution?.residents ?? []) if (delivery?.building) {
    const { id } = delivery.building;
    if (reserved.has(id) || model.byId.has(id)) fail("Duplicate delivery reservation");
    reserved.set(id, delivery.building);
  }
  function withPending(next) {
    if (!reserved.size) return next;
    const pending = [...reserved.values()].map(e => e.feature && next.byId.get(e.feature)?.kind !== "feature" ? { ...e, feature: "" } : e);
    return { ...next, entities: next.entities.concat(pending) };
  }
  let plan = furnish(layout(withPending(model), null, game.map || undefined, saved, game.features), model, null);
  const rng = () => sources.npc();
  const listeners = new Map(), npcs = new Map(), runtime = new Map(), errors = [];
  const stepListeners = new Set();
  const productionListeners = new Set();
  let workflowRuns = Object.freeze([]), workflowRunId = 0;
  let queue = [], acc = 0, time = 0, frame = 0, alpha = 0, version = 0;
  let playbooks, production, starting = true;
  // Weather is ambient decoration in simulated towns; live and replayed repositories show the real sky.
  const ambientWeather = !observed && !!game.weather;
  let weatherOverride = null;
  if (cut) {
    ({ time, acc, position: frame } = cut.clock);
    alpha = acc / game.step;
    ({ nextResident, workflowRunId, weatherOverride } = execution);
    workflowRuns = Object.freeze(execution.workflowRuns.map(row => Object.freeze(row)));
  }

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
  // until it moves again; a seated NPC steps back to the door before walking anywhere else. A seat offset instead
  // stands at that spot on the tile, such as a place at the meeting room's table.
  function go(n, r, target, sit, seat = null) {
    const id = idOf(target), to = plan.lots.get(id), job = { result: undefined };
    endWalk(n, r, false);
    const there = n.lot === id && (sit ? n.seated === id : !n.seated);
    if (!to) job.result = false;
    else if (there) job.result = true;
    else {
      const from = plan.lots.get(n.lot);
      const points = n.lot === id ? [standAt(id)] : routeBetween(plan, from || plan.lots.get(HALL), to).slice(1, -1);
      if (from?.kind === "meeting" && n.lot !== id) points.unshift({ x: n.x, z: from.z });
      if (sit) points.push({ x: to.x, z: to.z });
      else if (seat) points.push({ x: to.x + seat.x, z: to.z }, { x: to.x + seat.x, z: to.z + seat.z });
      const path = [{ x: n.x, z: n.z }];
      for (const p of points) {
        const last = path[path.length - 1];
        if (Math.abs(last.x - p.x) > 1e-9 || Math.abs(last.z - p.z) > 1e-9) path.push(p);
      }
      n.seated = null;
      if (path.length < 2) { n.lot = id; n.seated = sit ? id : null; job.result = true; }
      else { r.walk = { path, length: lengthOf(path), d: 0, target: id, sit, job }; n.walking = true; n.target = id; n.lot = null; }
    }
    return walkSignal(job);
  }
  function present(n, r, target) {
    const route = go(n, r, target, false);
    if (r.walk) r.walk.presentationLeft = HOUR;
    return route;
  }
  function makeApi(n, r) {
    const ambient = independentWalks && ["patrol", "wander", "greeter"].includes(n.script);
    const draw = ambient ? random(r.presentation ?? `${sources.seed}:presentation:${n.id}`) : rng;
    if (ambient) r.presentationDraw = draw;
    const developer = n.script === "developer" || n.script === "reviewer";
    const focused = (ref, action) => {
      if (!developer) return true;
      const f = n.memory.focus, item = resolve(ref);
      return item && f?.target === item.id && f.action === action && f.head === headOf(item) && f.level >= f.threshold;
    };
    const api = {
      self: n, world,
      get time() { return time; },
      get memory() { return n.memory; },
      random: draw,
      pick: list => (list && list.length ? list[Math.floor(draw() * list.length)] : undefined),
      chance: p => draw() < p,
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
      // Only ambient scripts can hand off mid-walk. Finish real scripted work and portal arrivals first.
      walkTo: target => ambient && !r.arriving ?
        present(n, r, target) : go(n, r, target, false),
      enter: target => go(n, r, target, false, { x: 0, z: 0 }),
      sit: target => go(n, r, target, true),
      stop() { endWalk(n, r, false); },
      speed(value) {
        if (value === undefined) return r.speed ?? (r.walk?.length ?? 0) / WALK_SECONDS;
        if (typeof value !== "number" || !(value > 0 && value <= MAX_SPEED)) fail(`speed must be above 0 and at most ${MAX_SPEED} cells per second`);
        return (r.speed = value);
      },
      wait(seconds) {
        if (typeof seconds !== "number" || !(seconds >= 0)) fail("wait: seconds must be a non-negative number");
        const until = time + seconds;
        return api.untilTime(until - 1e-9);
      },
      untilTime: deadline => signal(() => time >= deadline, undefined, { deadline }),
      // A reviewer or builder can hand off only between jobs, never in the middle of a scripted action.
      rest(seconds) { delete n.memory.focus; r.resting = true; return api.wait(seconds); },
      concentrate(ref, action, savedFocus) {
        const item = resolve(ref);
        if (!item) return api.wait(0);
        const config = game.simulation, rate = concentrationRate(config, n.id, domainOf(item), item.work?.regions?.length ?? sizeOf(item));
        const f = savedFocus ? n.memory.focus : n.memory.focus = { target: item.id, head: headOf(item), action, level: 0, state: "concentrating",
          threshold: (action === "review" ? config.reviewThreshold : config.codingThreshold) / 100 };
        const progress = savedFocus ?? { ref, action, exposure: 0, rate };
        return signal(() => {
          if (!resolve(ref) || headOf(resolve(ref)) !== f.head) return true;
          progress.exposure += dt * 24 * HOUR / DAY;
          f.level = levelAt(0, progress.rate * progress.exposure);
          if (f.level < f.threshold) return false;
          f.state = "inFlow";
          return true;
        }, undefined, progress);
      },
      until(test) {
        if (typeof test !== "function") fail("until: expects a function");
        return signal(() => !!test());
      },
      // Developer actions on pull request floors (see workflow.js): the NPC's avatar is the producer of its work.
      ...("perform" in workflows && { perform: (action, target, intent, text) =>
        (!["code", "review", "repair"].includes(action) || focused(action === "code" ? intent?.closes : target, action)) &&
          workflows.perform(n.person, action, target, intent, text) }),
      approve: ref => focused(ref, "review") && workflows.review(idOf(ref), "approved", n.person.label),
      requestChanges: ref => focused(ref, "review") && workflows.review(idOf(ref), "changes", n.person.label),
      repair: ref => focused(ref, "repair") && workflows.repair(idOf(ref), n.person.avatar, n.person.label),
      revise: ref => focused(ref, "repair") && workflows.revise(idOf(ref), n.person.avatar, n.person.label),
      merge: ref => workflows.merge(idOf(ref), n.person.label),
      star: () => workflows.star(n.id, n.person.label),
      upgrade: ref => world.upgrade(idOf(ref), n.person.label),
      ...(ecosystem?.includes(model.name) && {
        packageEvidence: name => ecosystem.evidence(model.name, name),
        maintainPackage: (action, name, detail) => ecosystem.decide(model.name, action, name, n.person.label, detail),
      }),
      markReady: (ref, body) => workflows.markReady(idOf(ref), n.person.label, body),
      build: ref => workflows.build(idOf(ref), n.person.avatar, n.person.label),
      // Coding agents (see the coder script): open a draft pull request that closes an issue, and leave the city.
      code: (ref, body, baseFiles) => focused(ref, "code") && workflows.code(idOf(ref), n.person.avatar, n.person.label, null, body, baseFiles),
      edit: (ref, files) => focused(ref, "code") && workflows.editPull(idOf(ref), files, n.person.label),
      leave: () => workflows.leave(n.id),
      waitFor(type, filter) {
        if (typeof type !== "string" || !type) fail("waitFor: event type must be a non-empty string");
        const job = { event: undefined };
        r.waiters.push({ type, filter, job });
        return signal(() => job.event !== undefined, () => job.event, { type, job });
      },
    };
    return Object.freeze(api);
  }
  function toSignal(value) {
    if (value === undefined) return null;
    if (typeof value === "number") {
      const deadline = time + value - 1e-9;
      return value > 0 ? signal(() => time >= deadline, undefined, { deadline }) : null;
    }
    if (isSignal(value)) return value;
    fail(`a script yielded ${value === null ? "null" : typeof value}; yield nothing, a number of seconds or an api signal (wait, walkTo, waitFor, until)`);
    return null;
  }
  function resume(n, r) {
    if (r.arriving && !r.walk) {
      r.arriving = false;
      start(n, r);
      return;
    }
    if (!r.iter || r.stopped) return;
    if (r.wait && !r.wait.done()) return;
    const value = r.wait ? r.wait.value() : undefined;
    r.wait = null;
    r.resting = false;
    guard(n, r, () => {
      const res = r.iter.next(value);
      if (res.done) r.iter = null;
      else r.wait = toSignal(res.value);
    });
  }
  function start(n, r) {
    const s = r.script;
    if (s.init) guard(n, r, () => s.init(n, r.api));
    if (s.run) guard(n, r, () => { const out = s.run(n, r.api, r.program); r.iter = isIterator(out) ? out : null; });
    resume(n, r);
  }
  function scriptOf(person) {
    if (options.replay) return replayScript;
    const name = person.script || game.cast.get(person.id) || game.defaultScript;
    const script = game.scripts.get(name);
    if (!script) fail(`person ${person.id} script "${name}" is not defined`);
    return script;
  }
  function spawn(person, player = false, arriving = false, saved = null) {
    const script = player ? game.scripts.get("idle") : scriptOf(person), name = script.name;
    const home = person.home ?? HALL, hall = standAt(home);
    const n = { id: person.id, person, script: name, x: hall.x, z: hall.z, px: hall.x, pz: hall.z, dx: 1, dz: 0,
      lot: home, seated: null, target: null, walking: false, speech: null, error: null, memory: {} };
    const speed = game.speed ?? (player ? 0.8 : undefined);
    const r = { player, script, iter: null, wait: null, walk: null, speed, stopped: false, waiters: [],
      program: saved?.program ?? {}, presentation: saved?.presentation };
    r.api = makeApi(n, r);
    npcs.set(n.id, n); runtime.set(n.id, r);
    if (saved) {
      if (saved.actor.script !== name || !isObject(saved.program) || !isObject(saved.actor.memory) ||
          ![saved.actor.x, saved.actor.z, saved.actor.px, saved.actor.pz].every(Number.isFinite) ||
          // A greeting pauses motion without dropping the route.
          typeof saved.running !== "boolean" || typeof saved.actor.walking !== "boolean" ||
          (!saved.walk && (saved.actor.walking || saved.actor.target !== null)) ||
          (saved.walk && (!Array.isArray(saved.walk.path) || saved.walk.target !== saved.actor.target ||
            !(saved.walk.d >= 0 && saved.walk.d <= saved.walk.length)))) fail("Invalid saved NPC script");
      Object.assign(n, saved.actor);
      r.walk = saved.walk;
      r.speed = saved.speed;
      r.stopped = saved.stopped;
      r.resting = saved.resting;
      if (saved.running) r.iter = script.run(n, r.api, r.program);
      const wait = saved.wait;
      if (wait?.walk) r.wait = walkSignal(wait.walk.result === undefined ? r.walk.job : wait.walk);
      else if (wait?.deadline != null) r.wait = r.api.untilTime(wait.deadline);
      else if (wait?.ref) r.wait = r.api.concentrate(wait.ref, wait.action, wait);
      else if (wait?.type) {
        // Only event waits consume the resumed value. Park at the matching
        // yield again, including a delivered event still held by the board.
        r.wait = r.iter.next().value;
        if (r.wait?.state?.type !== wait.type) fail("Invalid saved event waiter");
        if (wait.job.event) { r.wait.state.job.event = wait.job.event; r.waiters = []; }
      } else if (wait) fail("Invalid saved script signal");
      return n;
    }
    if (arriving) {
      r.api.place(portal.id);
      r.arriving = true;
      r.api.walkTo(home);
    } else if (!player) start(n, r);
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

  function taskAgent(target, resume, saved) {
    let id = saved?.actor.id;
    if (!saved) do id = `task-agent:${++courier}`; while (model.byId.has(id) || npcs.has(id));
    const n = spawn({ id, kind: "person", avatar: "copilot", label: "Copilot task agent", visits: [target] }, true, false, saved);
    const r = runtime.get(id);
    if (resume && !saved) r.api.place(target);
    else if (!saved) {
      r.api.walkTo(target);
      if (r.walk) r.speed = r.walk.length / COURIER_SECONDS;
    }
    return {
      id,
      get active() { return npcs.get(id) === n; },
      get arrived() { return n.lot === target; },
      set phase(value) { n.memory.phase = value; },
      release() { if (npcs.get(id) === n) despawn(id); },
    };
  }

  let courier = execution?.courier ?? 0;
  // GitHub has already accepted the task. Keep its authoritative lot through
  // polls, but let the presenter reveal the lab only when the courier arrives.
  function deliverSession(source, target) {
    const from = model.byId.get(source);
    if (!options.live || !["issue", "pull"].includes(from?.kind) || !model.byId.get(target)?.lab) return false;
    ship({ id: source, engine: "copilot", label: "Copilot" }, { output: "session", target }, 0);
    version++;
    return true;
  }
  function ship(agent, result, index, run = null) {
    const { target, output, item } = result;
    let id;
    do id = `courier:${++courier}`; while (model.byId.has(id) || npcs.has(id));
    const n = spawn({ id, kind: "person", avatar: agent.engine, label: agent.label, visits: [] }, true);
    const r = runtime.get(id), from = plan.lots.get(agent.id), to = plan.lots.get(target);
    const path = routeBetween(plan, from, to), length = lengthOf(path);
    n.x = n.px = from.x; n.z = n.pz = from.z;
    n.lot = null; n.walking = true; n.target = target;
    n.carrying = Object.freeze({ agent: agent.id, output, target, ...(item && { item: Object.freeze(item) }) });
    const memory = MEMORY_TOOLS.includes(output);
    r.delivery = { agent: { id: agent.id, label: agent.label }, run, kind: to.kind,
      building: memory ? null : reserved.get(target), memory, to, execution: result.execution };
    r.speed = length / COURIER_SECONDS;
    r.walk = { path, length, d: 0, target, job: {}, start: time + index * 0.25 };
    emit(memory ? "workflow:memory-dispatched" : "workflow:output", { ...n.carrying, ...result.execution, carrier: id });
  }
  function finishDelivery(n, r, cancelled = false) {
    const { target } = n.carrying;
    const { agent, run, building, memory, execution } = r.delivery;
    if (building) reserved.delete(target);
    r.delivery = null;
    const done = !cancelled && (n.carrying.output === "session" || workflows.deliver(agent, n.carrying, run, building));
    if (building && !done) {
      // A comment addressed to this new PR must never land on a replacement with the same id.
      for (const other of npcs.values()) {
        if (other.carrying?.output === "comment-memory" && other.target === target) finishDelivery(other, runtime.get(other.id), true);
      }
    }
    const event = !done ? "workflow:cancelled" : memory ? "workflow:memory" : "workflow:delivered";
    emit(event, { ...n.carrying, ...execution, carrier: n.id, ...(n.carrying.output === "repo-memory" && { branch: target }) });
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
  function move(n, r, dt, speed = r.api.speed()) {
    const w = r.walk;
    if (!w || time < (w.start ?? 0)) return;
    // A greeting can pause a scripted walker, not travel billed to a playbook job.
    n.walking = n !== options.heldWalker || !!playbooks?.holds(n.id);
    if (!n.walking) return;
    w.d += speed * dt;
    if (w.d >= w.length - 1e-9) w.d = w.length;
    const p = pathAt(w.path, w.d);
    n.x = p.x; n.z = p.z;
    if (p.dx || p.dz) { n.dx = p.dx; n.dz = p.dz; }
    if (w.d === w.length) {
      endWalk(n, r, true); n.lot = w.target; if (w.sit) n.seated = w.target;
      emit("npc:arrived", { id: n.id, lot: w.target });
      if (r.delivery) finishDelivery(n, r);
    }
  }
  const dt = game.step;
  const retention = simulateChanges ? game.closedIssueRetentionDays * DAY : 0;
  const expires = new Map();
  const expiredIssues = new Map();
  function trackClosures(next) {
    if (!retention) return;
    for (const id of expiredIssues.keys()) if (next.byId.has(id)) expiredIssues.delete(id);
    for (const id of expires.keys()) {
      const e = next.byId.get(id);
      if (e?.kind !== "issue" || e.state !== "closed") expires.delete(id);
    }
    for (const e of next.entities) {
      if (e.kind === "issue" && e.state === "closed" && !expires.has(e.id)) expires.set(e.id, time + retention);
    }
  }
  trackClosures(model);
  let queuedSteps = 0;
  let clockStopped = cut?.clock.stopped ?? false, stepping = false;
  function dispatchQueued() {
    const events = queue; queue = [];
    for (const event of events) dispatch(event);
  }
  function step() {
    if (clockStopped) return world;
    if (production?.waiting) { queuedSteps++; return world; }
    stepping = true;
    if (npcs.size) for (const n of npcs.values()) { n.px = n.x; n.pz = n.z; }
    if (queue.length) dispatchQueued();
    try { workflows.tick(time, model); } catch (err) { record({ system: "workflows", message: messageOf(err) }); }
    playbooks?.tick();
    if (simulateChanges && playbooks?.active) workflows.actions.checks.flush();
    if (runtime.size) {
      for (const r of runtime.values()) {
        const n = r.api.self, scripted = !r.player && !playbooks?.holds(n.id);
        r.preempted = scripted && production && !production.allocate(n.id);
        if (scripted && !r.preempted) resume(n, r);
      }
      for (const r of runtime.values()) {
        const n = r.api.self;
        if (r.walk && !r.preempted && !playbooks?.holds(n.id)) move(n, r, dt);
      }
    }
    time += dt; frame++;
    if (portfolio && frame % (game.portfolio.framesPerSlot ?? 75) === 0) portfolio.step();
    // A fixed retention interval keeps deadlines in insertion order.
    if (expires.size && expires.values().next().value <= time + 1e-9) {
      const expired = new Set();
      for (const [id, deadline] of expires) {
        if (deadline > time + 1e-9) break;
        expired.add(id);
        expiredIssues.set(id, time);
      }
      update(filterModel(model, e => !expired.has(e.id)));
      workflows.forgetIssues(expired);
    }
    production?.tick();
    if (ecosystem && !options.ecosystem) {
      const minute = startMinute + Math.floor(time * 1440 / DAY + 1e-8);
      if (minute >= ecosystem.now) ecosystem.advanceTo(minute);
    }
    for (const tick of stepListeners) {
      try { tick(); } catch (err) { record({ event: "step", message: messageOf(err) }); }
    }
    if (npcs.size) for (const n of npcs.values()) if (n.speech && time >= n.speech.until - 1e-9) n.speech = null;
    stepping = false;
    return world;
  }
  function advance(seconds) {
    if (clockStopped || typeof seconds !== "number" || !(seconds > 0)) return alpha;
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
  // Locally approved tiles survive repository polls without becoming GitHub writes.
  const planetariums = new Map();
  for (const id of execution?.planetariums ?? []) {
    const tile = model.byId.get(id);
    if (tile?.kind !== "planetarium" || planetariums.has(id)) fail("Invalid local Planetarium");
    planetariums.set(id, tile);
  }
  function setPlanetarium(tile, lot) {
    if (options.replay) fail("historical replay is read-only");
    const item = planetariumOf(tile);
    const existing = model.byId.get(item.id);
    if (existing && existing.kind !== "planetarium" || reserved.has(item.id)) fail(`occupied Planetarium id ${item.id}`);
    if (!existing && model.entities.length + reserved.size >= MAX_ENTITIES) fail("no room for another building");
    const previous = planetariums.get(item.id);
    planetariums.set(item.id, item);
    if (lot) wanted.set(item.id, lot);
    update(model);
    return () => {
      if (planetariums.get(item.id) !== item) return;
      if (previous) planetariums.set(item.id, previous);
      else planetariums.delete(item.id);
      const entities = existing ? model.entities.map(e => e.id === item.id ? existing : e)
        : model.entities.filter(e => e.id !== item.id);
      const byId = new Map(model.byId);
      if (existing) byId.set(item.id, existing);
      else byId.delete(item.id);
      update({ ...model, entities, byId });
    };
  }
  let landing = null;
  function update(next, lots, arriving = null) {
    next = withFeatures(workflows.withOverrides(next?.byId ? next : normalize(workflows.carry(next), model)), game.features);
    if (scientific && next.host) fail("Scientific mode requires a local synthetic playbook board");
    if (queued) validateTree(next);
    if (simulateChanges) {
      const checks = workflows.actions.pullChanges(model, next);
      if (checks.size) {
        const entities = next.entities.map(e => {
          if (!checks.has(e.id)) return e;
          const pull = checks.get(e.id);
          pull.stack = { ...e.stack, ...pullStatus(pull, e.stack.conflict) };
          return pull;
        });
        next = { ...next, entities, byId: new Map(next.byId) };
        for (const e of entities) if (checks.has(e.id)) next.byId.set(e.id, e);
      }
    }
    if (next.name !== model.name || next.host !== model.host) planetariums.clear();
    next = withPlanetariums(next, planetariums);
    if (simulateDebt) next = withDebt(next, game, model, playbooks?.consequences);
    for (const p of next.people) scriptOf(p);
    const dependencyMerge = island?.prepare(next);
    const before = model;
    if (options.live && lots) for (const [id, lot] of Object.entries(lots)) wanted.set(id, lot);
    for (const [id, r] of runtime) {
      if (!r.delivery) continue;
      const n = npcs.get(id), dest = next.byId.get(n.carrying.target);
      const { building, kind } = r.delivery;
      const invalid = building ? dest || next.entities.length >= MAX_ENTITIES : (dest || reserved.get(n.target))?.kind !== kind;
      if (next.byId.has(id) || invalid) finishDelivery(n, r, true);
    }
    if (next.name !== model.name || next.host !== model.host) {
      expires.clear();
      expiredIssues.clear();
    }
    workflows.syncEpisodes?.(next);
    trackClosures(next);
    if (next.name !== model.name) {
      const nextSources = randomSources(next, game.seed);
      if (sources.seed !== nextSources.seed) sources = nextSources;
    }
    model = next;
    plan = furnish(layout(withPending(next), plan, undefined, wanted), next, plan);
    wanted.clear(); version++;
    for (const e of next.entities) {
      const old = before.byId.get(e.id);
      if (!old || old.kind !== e.kind) { if (old && old.kind !== "person") emit("entity:removed", { id: e.id, kind: old.kind }); emit("entity:added", { id: e.id, kind: e.kind }); continue; }
      const changed = fieldsOf(e).filter(k => e[k] !== old[k]);
      if (e.kind === "issue" && (e.labels.length !== old.labels.length || e.labels.some((label, i) => label !== old.labels[i])))
        changed.push("labels");
      if (e.kind === "pull" && headOf(e) !== headOf(old)) changed.push("work");
      if (changed.length) emit("entity:changed", { id: e.id, kind: e.kind, changed,
        ...(landing?.includes(e.id) && e.id !== landing.at(-1) && { suppressPush: true }),
        previous: Object.fromEntries(changed.map(k => [k, old[k]])) });
      if (simulateChanges && becameReady(before, next, e)) workflows.readyForReview(e.id);
    }
    for (const e of before.entities) if (!next.byId.has(e.id)) emit("entity:removed", { id: e.id, kind: e.kind });
    for (const [id, r] of runtime) {
      if (r.delivery) {
        const n = npcs.get(id), to = plan.lots.get(n.target), old = r.delivery.to;
        if (old.x !== to.x || old.z !== to.z) {
          const path = routeBetween(plan, old, to);
          r.walk.path.push(...path.slice(1));
          r.walk.length = lengthOf(r.walk.path);
          r.delivery.to = to;
        }
      }
      // Room actors are transient. A repository update that introduces the same id always wins.
      if (r.player ? next.byId.has(id) : next.byId.get(id)?.kind !== "person") despawn(id);
    }
    if (arriving) away.delete(arriving);
    for (const p of next.people) {
      if (away.has(p.id)) continue;
      const n = npcs.get(p.id);
      // A first-turn draft edit must finish before the next resident starts their script.
      if (!n && starting) continue;
      if (!n) { spawn(p, false, p.id === arriving); continue; }
      const restart = scriptOf(p).name !== n.script, oldHome = n.person.home;
      n.person = p;
      if (restart) { despawn(p.id); spawn(p); continue; }
      const r = runtime.get(p.id);
      if ((oldHome || p.home) && n.lot === (oldHome ?? HALL) && !n.walking && !n.seated) r.api.place(p.home ?? HALL);
      if (r.walk?.target && !plan.lots.has(r.walk.target)) endWalk(n, r, false);
      if (n.lot && !plan.lots.has(n.lot)) n.lot = null;
      // A seated NPC moves with its tile when the layout changes, and stands up when the tile is gone.
      const seat = n.seated && plan.lots.get(n.seated);
      if (seat) { n.x = n.px = seat.x; n.z = n.pz = seat.z; } else n.seated = null;
    }
    playbooks?.observe(before, model, landing);
    production?.sync(before, model, dependencyMerge?.edges);
    island?.sync(model, dependencyMerge);
    return world;
  }

  function createPlayer(participant) {
    const id = `room:${participant.id}`;
    if (observed || model.byId.has(id) || runtime.has(id)) return null;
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
    portfolio,
    get portal() { return portal; },
    enablePortal(home) {
      if (portal || observed || options.replicated || !game.features.people) return;
      teamHome = home;
      portal = { id: "portal", kind: "portal", label: "Repository portal", state: "open" };
      plan = furnish(plan, model, plan);
      version++;
    },
    isAway: id => away.has(id),
    get canManageTeam() {
      return !!playbooks && game.playerActions && game.features.npcEditor && !options.replicated && !options.history && (!portal || teamHome);
    },
    updateTeam(removals, avatars) {
      if (!world.canManageTeam) fail("Team editing is unavailable in this town");
      const leaving = new Set(removals);
      if (avatars.some(avatar => !AVATARS.includes(avatar))) fail("Choose a resident avatar");
      const people = model.people.filter(p => !leaving.has(p.id));
      if (people.length + avatars.length > MAX_PEOPLE) fail(`The team is full (${MAX_PEOPLE} people)`);
      for (const id of leaving) {
        if (!resident(id) || playbooks.busy(id) || (production && production.capacity(id) < 1))
          fail(`${id} cannot leave. Only available residents can leave after active work, meetings or on-call duties.`);
      }
      const byId = new Map(model.byId);
      for (const id of leaving) {
        playbooks.removeResident(id);
        byId.delete(id);
      }
      const added = avatars.map(avatar => {
        let id;
        do { id = `${avatar}-${nextResident++}`; }
        while (model.byId.has(id) || plan.lots.has(id) || npcs.has(id) || playbooks.hasContributor(id));
        const person = { id, kind: "person", avatar, label: "Contributor", visits: [], script: "idle" };
        byId.set(id, person);
        people.push(person);
        return id;
      });
      update({ ...model, byId, people, flows: model.flows.filter(f => !leaving.has(f.from) && !leaving.has(f.to)) });
      if (added.length || leaving.size) emit("team:changed", { added, removed: [...leaving], by: "You" });
      return added;
    },
    travelers: () => roster().filter(id => !playbooks?.busy(id) && (!production || production.capacity(id) >= 1)),
    teleport(id, to) {
      if (!portal || !to?.portal || to === world || !world.travelers().includes(id))
        return "This developer is unavailable. Reopen the portal to choose another developer.";
      const dest = to.model, returning = to.isAway(id) && dest.byId.get(id)?.kind === "person";
      if (to.npc(id) || to.plan.lots.has(id) || (!returning && (dest.people.length >= MAX_PEOPLE || dest.byId.has(id))))
        return "This repository is full or already uses that developer ID.";
      const npc = npcs.get(id);
      const visitor = { ...npc.person, visits: [], script: npc.script };
      if (visitor.home && !dest.byId.get(visitor.home)?.neighborhood) delete visitor.home;
      to.update(returning ? dest : { ...dest, byId: new Map(dest.byId).set(id, visitor), people: dest.people.concat(visitor) }, undefined, id);
      if (teamHome) {
        // Keep the home identity for saved cities and repository references, but not an active NPC.
        away.add(id);
        despawn(id);
        update(model);
      } else {
        const byId = new Map(model.byId);
        byId.delete(id);
        update({ ...model, byId, people: model.people.filter(p => p.id !== id) });
      }
      return null;
    },
    get model() { return model; },
    saveDomains() {
      const board = world.playbooks?.save() ?? null;
      return { data: toState(model), lots: lotsOf(plan), playbooks: board,
        ...(!board?.work && world.actions && { actions: world.saveActions() }),
        ...(ecosystem && { ecosystem: ecosystem.save() }), ...(portfolio && { portfolio: portfolio.snapshot() }) };
    },
    continuationGap() {
      if (!simulateChanges || options.cognition || options.intelligence || options.campaign || options[STUDY] ||
          options.ecosystem || options.experimentalSkills) return "external host";
      if (stepping || queuedSteps || production?.waiting) return "incomplete tick";
      if (production && !production.portable) return "asynchronous production";
      if (away.size || [...runtime.values()].some(r => r.arriving || r.player && !r.delivery && !r.api.self.id.startsWith("task-agent:")))
        return "portal or player in flight";
      return null;
    },
    checkpoint() {
      const gap = world.continuationGap();
      if (gap) fail(`Cannot checkpoint town: ${gap}`);
      const residents = [...runtime.values()].map(r => {
        const { person, ...actor } = r.api.self;
        const delivery = r.delivery && { ...r.delivery, to: undefined, person };
        return { actor, delivery, program: r.program, presentation: r.presentationDraw?.state(), walk: r.walk, speed: r.speed,
          running: !!r.iter, stopped: r.stopped, resting: r.resting, wait: r.wait?.state ?? null };
      });
      const domains = world.saveDomains();
      const work = domains.playbooks?.work ?? domains.actions;
      return checkpoint("town/1", configuration(), { unit: "frame", position: frame, time, acc, stopped: clockStopped },
        { ...domains, execution: { streams: { npc: sources.npc.state() }, residents, queue: queue.map(workflows.saveEvent),
          startMinute, nextResident, courier, workflowRunId, workflowRuns,
          version, weatherOverride, expires: [...expires], expiredIssues: [...expiredIssues],
          planetariums: [...planetariums.keys()], runner: workflows.saveContinuation(), errors,
          production: production?.save() } }, { commands: work.serial, observations: workflowRunId });
    },
    get plan() { return plan; },
    get game() { return game; },
    get time() { return time; },
    get frame() { return frame; },
    onStep(tick) {
      if (typeof tick !== "function") fail("onStep: listener must be a function");
      stepListeners.add(tick);
      return () => stepListeners.delete(tick);
    },
    get version() { return version; },
    // Commands and partial advances can change a paused save without editing any repository row.
    get saveRevision() {
      return [version, frame, acc, clockStopped, queue.length, sources.npc.state(), weatherOverride,
        production?.commandCount, world.actions?.version, world.playbooks?.version, ecosystem?.version].join(":");
    },
    get alpha() { return alpha; },
    get live() { return !!options?.live; },
    get replay() { return !!options.replay; },
    get playbooks() { return playbooks?.api ?? null; },
    get ecosystem() { return ecosystem; },
    get cognition() { return playbooks?.advisor ?? null; },
    gitRepository: (kind = undefined) => gitRepository(model, playbooks, kind),
    get pipeline() { return playbooks?.pipeline ?? null; },
    get production() { return production?.snapshot() ?? null; },
    onProductionSettled(listener) {
      if (typeof listener !== "function") fail("onProductionSettled: listener must be a function");
      productionListeners.add(listener);
      return () => productionListeners.delete(listener);
    },
    productionTruth: () => production?.truth() ?? null,
    observe: command => production?.observe(command) ?? false,
    // Production simulates its own weather as external stress, so the town shows the airport's sky while it runs.
    get weather() {
      if (production?.state) return production.state.weather;
      return ambientWeather ? weatherOverride ?? weatherAt(sources.seed, game.weather, time) : null;
    },
    get weatherOverride() { return weatherOverride; },
    setWeather(weather) {
      if (weather !== null) oneOf(weather, weatherTypes, "weather");
      if (!ambientWeather && !production?.state) fail("Weather simulation is unavailable");
      if (production?.state) production.setWeather(weather);
      weatherOverride = weather;
      return true;
    },
    /** The seeded sky for the next periods weather changes: [{ start, end, weather }] in world time, starting with the
     * current period. It follows production's own weather while the airport runs and ignores any test override. */
    forecast(periods = 8) {
      if (!Number.isSafeInteger(periods) || periods < 1 || periods > 240) fail("forecast needs 1 to 240 periods");
      const hours = time * 24 / DAY, toTime = h => h * DAY / 24;
      const p = production?.state;
      if (p) {
        const from = hours - p.startHours, span = p.config.weatherSteps * .25;
        return forecastProduction(sources.seed, game.production, from, from + span * (periods + 1)).slice(0, periods)
          .map(({ start, end, weather }) => ({ start: toTime(p.startHours + start), end: toTime(p.startHours + end), weather }));
      }
      if (!ambientWeather) return [];
      const span = game.weather.hours, first = Math.floor(hours / span + 1e-9);
      return Array.from({ length: periods }, (_, i) => {
        const start = toTime((first + i) * span);
        return { start, end: toTime((first + i + 1) * span), weather: weatherAt(sources.seed, game.weather, start) };
      });
    },
    /** Holds (true) or releases (false) ordinary production deployments; emergency fixes and rollbacks still ship. */
    freezeDeploys(on, by = "You") {
      if (!production?.state) fail("No production deployment to freeze");
      production.hold(on);
      emit("production:hold", { on, by });
      return true;
    },
    decideRollout(action, id, index, by) {
      return production?.decide(action, id, index, by) ?? false;
    },
    /** Hands the on-call pager to an eligible developer until the next scheduled weekly handoff. */
    setOnCall(id, by = "You") {
      if (!production?.state) fail("No production on-call rotation");
      production.assign(String(id));
      emit("production:oncall", { id: String(id), by });
      return true;
    },
    disposeProduction() { playbooks?.advisor?.close(); production?.dispose(); },
    get rateLimits() { return options?.rateLimits ?? null; },
    get npcs() { return [...npcs.values()]; },
    get errors() { return errors.slice(); },
    npc: id => npcs.get(String(id)) || null,
    resolve,
    random: rng,
    step,
    stopClock() {
      if (clockStopped) return;
      clockStopped = true;
      // A timed attempt ends after the last tick's events, before another tick can refill the bank.
      dispatchQueued();
    },
    advance, update, on, emit, createPlayer, deliverSession, setPlanetarium,
    dispatch: (id, target) => workflows.dispatch(id, target),
    dispatchWork: (id, item, agent) => workflows.dispatchWork(id, item, agent),
    cancelWork: (id, item) => workflows.cancelWork(id, item),
    setWorkflow: (id, spec) => workflows.set(id, spec),
    addWorkflow: (spec, options) => workflows.add(spec, options),
    workflowStatus: id => workflows.status(id),
    get episodes() { return options.history ? undefined : workflows.episodes; },
    setActions: (id, spec) => workflows.setActions(id, spec),
    dispatchRun: (id, inputs = {}) => workflows.dispatchRun(id, "workflow_dispatch", "", { inputs }),
    repositoryEvent(event) {
      if (!simulateChanges) fail("Cannot publish events in an observed world");
      return workflows.actions.publish(event);
    },
    get actions() { return workflows.actions?.runtime; },
    get checks() { return simulateChanges ? workflows.actions.checks.api : undefined; },
    saveActions: () => structuredClone(workflows.saveWork()),
    addActions: (spec, options) => workflows.addActions(spec, options),
    release: (input, by = "You") => workflows.release(input, by),
    runStatus: id => workflows.runStatus(id),
    get workflowRuns() { return workflowRuns; },
    economy: () => workflows.economy(),
    approve: (id, by, body) => workflows.review(id, "approved", by, body),
    requestChanges: (id, by, body) => workflows.review(id, "changes", by, body),
    repair: (id, producer = "mona", by) => workflows.repair(id, producer, by),
    merge: (id, by, expected = null) => workflows.merge(id, by, expected),
    closePull: (id, by) => workflows.closePull(id, by),
    queueStatus: id => queued && protectedPull(model, model.byId.get(id)) ? playbooks.queueStatus(id) : null,
    addToMergeQueue: (id, head, by = "You") => queued && playbooks.enqueue(id, head, by, true),
    removeFromMergeQueue: (id, head, by = "You") => queued && playbooks.remove(id, head, by),
    proposeTownByte: (original, source) => workflows.proposeTownByte(original, source),
    resolveTownByte: (id, expected, choices) => workflows.resolveTownByte(id, expected, choices),
    upgrade(id, by = "You") {
      const dep = model.byId.get(id);
      if (!island || dep?.kind !== "dependency" || !island.tracks(dep.label)) return workflows.upgrade(id, by);
      return ecosystem.decide(model.name, "upgrade", dep.label, by);
    },
    advisory: (id, action, by) => workflows.advisory(id, action, by),
    markReady: (id, by) => workflows.markReady(id, by),
    comment: (id, body, by) => workflows.comment(id, body, by),
    steer: (id, body, by) => workflows.steer(id, body, by),
    build: (feature, producer = "mona", by) => workflows.build(feature, producer, by),
    fileIssue: (issue, by, options) => workflows.file(issue, by, options),
    startSession: (prompt, lot) => workflows.startSession(prompt, lot),
    replySession: (id, prompt) => workflows.replySession(id, prompt),
    code: (issue, producer = "copilot", by) => workflows.code(issue, producer, by),
    editIssue: (id, patch, by) => workflows.editIssue(id, patch, by),
    snapshot: () => ({ time, frame, ...(portfolio && { portfolio: portfolio.snapshot() }), npcs: [...npcs.values()].map(n => ({ id: n.id, script: n.script, x: n.x, z: n.z, lot: n.lot, seated: n.seated, target: n.target, walking: n.walking, speech: n.speech?.text || null, error: n.error, ...(n.carrying && { carrying: n.carrying }) })) }),
  };
  // The economy draws from its own seeded source, so costs never shift the NPC scripts' random numbers.
  const economy = createEconomy({ get time() { return time; }, get repository() { return model.name; }, emit },
    game.economy, () => sources.economy());
  const workflows = createRunner({ get model() { return model; }, get plan() { return plan; }, get time() { return time; },
    get frame() { return frame; }, step: dt, update, emit, on, economy, simulation,
    actionState: work?.actions, continuation: execution?.runner,
    resumeSession(id, target) {
      const saved = execution.residents.find(row => row.actor.id === id);
      if (!saved || !id.startsWith("task-agent:") || npcs.has(id)) fail("Missing saved task agent");
      return taskAgent(target, true, saved);
    },
    streams: () => ({ economy: sources.economy.state(), quality: sources.quality.state(), actions: sources.actions.state() }),
    actionStart: options.playbookState?.now, board: () => !!playbooks?.active && !options.history,
    protected: e => queued && protectedPull(model, e),
    pin: id => playbooks?.pinHead(id),
    enqueue: (id, head, by) => playbooks?.enqueue(id, head, by, false),
    factoryQuote: (target, owner, regions) => playbooks?.factoryQuote(target, owner, regions),
    factorySubmission: (id, plan) => playbooks.factorySubmission(id, plan),
    land(state, ids) {
      landing = ids;
      try { update(state); } finally { landing = null; }
    },
    recordWorkflowRun(run) {
      workflowRuns = Object.freeze([...workflowRuns.slice(-511), Object.freeze({ ...run, id: ++workflowRunId, time })]);
    },
    capture: () => production?.build(model),
    deploy: (success, artifact) => production?.submit(model, success, artifact),
    shipRelease: (tag, by) => island?.ship(tag, by || "maintainer"),
    permits: (id, action) => action === "merge" && island && !island.canLand([id]) ? false : playbooks?.permits(id, action),
    manages: id => playbooks?.manages(id),
    pushStatus: id => !queued || protectedPull(model, model.byId.get(id)) ? playbooks?.pushStatus(id) : undefined,
    npc: world.npc, replicated: options.replicated, reserved, ship, features: game.features, taskAgent, maxTaskAgents: game.maxTaskAgents,
    want: (id, lot) => { if (lot) wanted.set(id, { bx: lot.bx, bz: lot.bz, slot: lot.slot }); },
    quality: game.quality, get seed() { return sources.seed; }, random: () => sources.quality(), actionsRandom: () => sources.actions(),
    live: !!options.live, replay: !!options.replay, history: !!options.history });
  if (options.actionState && simulateChanges) workflows.resumeWork(structuredClone(options.actionState));
  if (execution) {
    const people = new Map(model.people.map(p => [p.id, p]));
    for (const saved of execution.residents) {
      const id = saved.actor.id;
      if (execution.runner.sessions.some(row => row.id === id)) continue;
      if (saved.delivery) {
        const { person, ...delivery } = saved.delivery;
        const { target, carrying } = saved.actor, to = plan.lots.get(target);
        if (!id.startsWith("courier:") || person.id !== id || npcs.has(id) || model.byId.has(id) ||
            !to || !saved.walk || to.kind !== delivery.kind || carrying?.target !== target ||
            delivery.agent.id !== carrying.agent || delivery.building && delivery.building.id !== target)
          fail("Invalid workflow delivery");
        spawn(person, true, false, saved);
        runtime.get(id).delivery = { ...delivery, to };
        continue;
      }
      if (!people.has(id)) fail("Unknown or duplicate saved resident");
      spawn(people.get(id), false, false, saved);
      people.delete(id);
    }
    if (people.size) fail("Missing saved resident");
  } else for (const p of model.people) spawn(p);
  starting = false;
  const resident = id => {
    const n = npcs.get(id), r = runtime.get(id);
    return n && !r.player && !r.stopped && AVATARS.includes(n.person.avatar) &&
      ["idle", "patrol", "wander", "greeter", "reviewer", "developer", "dependencyMaintainer"].includes(n.script);
  };
  const roster = () => model.people.map(p => p.id).filter(resident).sort();
  production = !simulateChanges || !game.production ? null : productionHost({
    economy, get workflowRuns() { return workflowRuns; },
    dependencies: (edges, build) => island?.artifact(edges, build),
    initial: () => island && { edges: island.initial, image: island.initialImage },
    observed: () => island?.observed(),
    activated: ({ edges, image }) => island?.deployed(edges, image),
    canDeploy: () => island?.canDeploy() ?? true,
    sample: (state, usage) => playbooks?.production(state, usage),
    get exposure() { return playbooks?.exposure; },
    get product() { return playbooks?.product; },
    get workload() { return playbooks?.workload; },
    get capacity() { return playbooks?.capacity; },
    shipped: pulls => playbooks?.shipped(pulls),
    get seed() { return sources.seed; },
    reliability: id => playbooks?.reliability(id) ?? options.playbookState?.outcomes?.find(row => row.id === id)?.reliability,
    roster, emit, get time() { return time; }, report: message => record({ system: "production", message }),
    resume() {
      while (queuedSteps && !production.waiting) { queuedSteps--; step(); }
      // A paused clock won't dispatch queued events. Notify views once per
      // completed time jump, not between every pair of worker messages.
      if (!production.waiting) for (const listener of productionListeners) {
        try { listener(); } catch (err) { record({ event: "production", message: messageOf(err) }); }
      }
    },
    followUp(incident) {
      if (!game.features.issues || options.replicated) return;
      if (model.entities.length >= MAX_ENTITIES) return record({ system: "production", message: "No room for reliability follow-up" });
      const reports = playbooks?.incidentReports(incident);
      workflows.file({ title: `Improve reliability after incident ${incident.id}`,
        body: `${incident.version}: ${incident.failed} failed requests. Investigate ${incident.suspect}.` +
          (reports ? ` ${reports} user reports linked to this incident.` : "") }, incident.owner);
    },
  }, game, typeof document !== "undefined");
  if (execution?.production) production.restore(execution.production);
  else production?.sync(null, model);
  if (simulated) {
    const campaign = options.campaign && !options.history && !options.replicated && !model.host && simulateChanges;
    playbooks = createPlaybooks({
      actions: workflows.actions?.runtime,
      checkService: workflows.actions?.checks,
      reviewEffort: campaign ? options.campaign.reviewEffort : null,
      cognition: options.cognition,
      skills: options.experimentalSkills,
      intelligence: options.replicated ? options.intelligence : null,
      scientific,
      study: !options.history && !options.replicated && !model.host && game.features.npcEditor && options[STUDY],
      game, emit, history: options.history, get frame() { return (work?.timeline ?? 0) - (cut?.clock.position ?? 0) + frame; }, get model() { return model; },
      report: message => record({ system: "playbooks", message }),
      roster, capacity: id => options.portfolioLease && !options.portfolioLease.available(id) ? 0 : production?.capacity(id) ?? 1,
      finishReview: (token, completed) => island?.finishReview(token, completed, startMinute + Math.floor((time + dt) * 1440 / DAY + 1e-8)),
      portfolioLease: options.portfolioLease,
      incident: id => production?.state?.owner === id && production.state.engineers.find(e => e.id === id)?.activity === "responding" ?
        production.state.incident?.id : null,
      ensureMeetingRoom() {
        if (meets) return;
        meets = true;
        plan = furnish(plan, model, plan);
        version++;
      },
      ready(id) {
        const r = runtime.get(id);
        return resident(id) && (!r.walk || r.walk.presentationLeft > 0) &&
          (r.resting || !["developer", "reviewer"].includes(npcs.get(id).script));
      },
      say(id, line) { runtime.get(id).api.say(line); },
      travel(id, target, mode) {
        const r = runtime.get(id), signal = go(npcs.get(id), r, target, false);
        if (signal.done()) return signal.value() && 0;
        const scale = mode === "physical" && simulation.workTransition?.secondsPerTile;
        return scale ? Math.ceil(r.walk.length * scale) : HOUR;
      },
      present(id, target) {
        const r = runtime.get(id);
        if (r && !(r.walk?.presentationLeft && r.walk.target === target)) present(npcs.get(id), r, target);
      },
      advancePresentation(ids, dt) {
        let total = 0;
        for (const id of ids) {
          const r = runtime.get(id), walk = r?.walk;
          if (!walk?.presentationLeft) continue;
          const seconds = Math.min(dt, walk.presentationLeft);
          move(npcs.get(id), r, seconds, (walk.length - walk.d) / walk.presentationLeft);
          walk.presentationLeft -= seconds;
          total += seconds;
        }
        return total;
      },
      arrived: (id, target) => npcs.get(id)?.lot === target,
      // Arrive exactly when the board's remaining travel time runs out, even on a route changed mid-trip.
      move(id, seconds, left) {
        const r = runtime.get(id);
        if (r.walk && left > 0) move(npcs.get(id), r, seconds, (r.walk.length - r.walk.d) / left);
      },
      meet(id, index, count, room = MEETING_ROOM) {
        if (plan.lots.get(room)?.kind !== "meeting") return false;
        const a = -Math.PI / 4 + 2 * Math.PI * index / count;
        const signal = go(npcs.get(id), runtime.get(id), room, false, { x: 0.3 * Math.cos(a), z: 0.26 * Math.sin(a) });
        return !signal.done() || signal.value();
      },
      walk(id, lot, sit) {
        const signal = go(npcs.get(id), runtime.get(id), lot, sit);
        return !signal.done() || signal.value();
      },
      stop(id) { if (runtime.has(id)) endWalk(npcs.get(id), runtime.get(id), false); },
      actor(id) {
        const { x, z, dx, dz, lot, seated } = npcs.get(id);
        return { x, z, dx, dz, lot, seated, walk: runtime.get(id).walk };
      },
      restore(id, { x, z, dx, dz, lot, seated = null, walk }) {
        const n = npcs.get(id), r = runtime.get(id);
        if (![x, z, dx, dz].every(Number.isFinite) || lot && !plan.lots.has(lot) || seated && seated !== lot ||
            walk && (!plan.lots.has(walk.target) || !Array.isArray(walk.path) || walk.path.length < 2 ||
              !walk.path.every(pt => Number.isFinite(pt.x) && Number.isFinite(pt.z)) ||
              walk.presentationLeft !== undefined && (!independentWalks || !Number.isSafeInteger(walk.presentationLeft) || walk.presentationLeft <= 0 || walk.presentationLeft > HOUR) ||
              !(walk.length > 0 && walk.d >= 0 && walk.d <= walk.length))) fail("Invalid saved developer position");
        if (execution) {
          if (n.x !== x || n.z !== z || n.dx !== dx || n.dz !== dz || n.lot !== lot || n.seated !== seated ||
              canonical(r.walk) !== canonical(walk)) fail("Inconsistent saved developer route");
          return;
        }
        endWalk(n, r, false);
        Object.assign(n, { x, z, px: x, pz: z, dx, dz, lot, seated, walking: !!walk, target: walk?.target ?? null });
        r.walk = walk;
      },
      publish: workflows.publish, canSubmit: workflows.canSubmit, comment: workflows.comment,
      saveWork() {
        return { ...workflows.saveWork(), closures: [...expires].map(([id, deadline]) => [id, deadline - time]) };
      },
      resumeWork(saved) {
        // Expiry changes the lots available to new work and can wake the assignment board.
        if (!Array.isArray(saved?.closures) || saved.closures.length !== expires.size) fail("Invalid saved issue deadlines");
        const deadlines = new Map();
        let prior = 0;
        for (const row of saved.closures) {
          if (!Array.isArray(row) || row.length !== 2) fail("Invalid saved issue deadline");
          const [id, remaining] = row;
          if (!expires.has(id) || deadlines.has(id) || !Number.isFinite(remaining) ||
              remaining <= 0 || remaining < prior || remaining > retention + 1e-9) fail("Invalid saved issue deadline");
          deadlines.set(id, time + remaining);
          prior = remaining;
        }
        expires.clear();
        for (const [id, deadline] of deadlines) expires.set(id, deadline);
        workflows.resumeWork(saved);
      },
      canPlan: workflows.canPlan, createPlan: workflows.createPlan,
      closeIssue: (id, by) => workflows.editIssue(id, { state: "closed", closeReason: "completed" }, by),
      fileIssue: (issue, by, options) => workflows.file(issue, by, options),
      awaitsAdoption: economy.awaitsAdoption,
      canLand: ids => !island || island.canLand(ids),
      revoke: economy.revoke, land: workflows.land, postReview: workflows.postReview,
      gateChanged() { version++; },
      get production() { return production?.state ?? null; },
      editing: id => [...npcs.values()].some(n => n.memory.editing === id),
      markReady: workflows.markReady,
      submit: (id, producer, by, work, checks, debtPlan, size, body, state, branch) => workflows.code(id, producer, by, {
        debtPlan, base: model.branch.label,
        work: options.portfolioLease ? { ...work, requiredReviewers: options.portfolioLease.required() } : work,
        checks, size, state, ...(branch && { branch }),
      }, body),
      merge: id => workflows.merge(id, "Developers"),
    }, options.playbookState);
    on("comment:added", playbooks.comment);
    if (campaign) {
      options.campaign.connect({
        flush: dispatchQueued,
        repair: playbooks.factoryRepair,
        propose(target, workflow, sponsor, quality, strategy) {
          const issue = model.byId.get(target);
          if (issue?.kind !== "issue" || issue.state !== "open" || !issue.work) return "";
          const { domain, priority, regions } = issue.work;
          const quote = playbooks.factoryQuote(target, sponsor, regions);
          const work = { domain, priority, regions, sponsor, initialQuality: quality, requireCI: true, strategy,
            ...(quote?.requiredReviewers && { requiredReviewers: quote.requiredReviewers }) };
          const id = workflows.code(target, "copilot", workflow, {
            agentWorkflow: workflow, work, size: linesForRegions(regions.length), base: model.branch.label,
          });
          if (id && quote) playbooks.factorySubmission(id, quote.plan);
          return id;
        },
      });
    }
  }
  if (ecosystem?.includes(model.name)) {
    const boardCI = () => !!playbooks?.active && !!workflowCI(model, "pull_request");
    island = ecosystem.attach(model.name, {
      event: event => emit("ecosystem:event", { event }),
      availability: () => playbooks?.availability() ?? 1,
      reviewContext: (from, to) => playbooks?.reviewContext(from, to),
      securityWork: (actor, target, minutes, token) => playbooks?.securityWork(actor, target, minutes, token),
      reviewed: (from, to, outcome) => playbooks?.reviewed(from, to, outcome),
      users: () => playbooks?.api.adoption()?.metrics.active,
      debt: () => model.debt?.principal,
      docks: rows => { if (game.features.dependencies !== false) workflows.dependencyDocks(rows); },
      open: pr => workflows.dependencyPull(pr, boardCI(),
        game.simulation.architecture ? playbooks?.packageChanges(island.contracts(pr)) : undefined),
      hasPull: id => model.byId.get(id)?.branch === `dependencies/${id}`,
      managed: id => boardCI() && playbooks.enrolled(id),
      startCI: id => workflows.publish(new Map([[id, { checks: null }]]), null),
      production: () => !!production?.state,
      check: (id, failed) => workflows.publish(new Map([[id, { checks: failed ? "failure" : "success" }]]), null),
      close: id => model.byId.get(id)?.state === "open" && workflows.closePull(id, "Dependabot", true),
      merge(id, by) {
        if (model.byId.get(id)?.review === "changes") return false;
        if (model.byId.get(id)?.review !== "approved" && !workflows.review(id, "approved", by)) return false;
        const queue = world.queueStatus(id);
        if (queue) { if (queue.ready) world.addToMergeQueue(id, queue.H, by); return false; }
        return workflows.merge(id, by);
      },
      issue: (name, version, reason, consumer, by) => workflows.file({
        title: `${name}@${version} breaks ${consumer}`.slice(0, 160),
        body: `${consumer} observed a compatibility failure: ${reason}. Please investigate and provide migration guidance.`,
        labels: ["dependencies", "bug"],
      }, by, { work: { domain: "release", priority: "maintenance" } }),
      release(name, fix, by) {
        if (game.features.releases && (model.branch.files?.length || model.branch.sourceRevision))
          workflows.release({ tag: `${name}@${fix.version}`, notes: fix.notes }, by);
      },
    });
    if (game.simulation.architecture && !options.playbookState) playbooks?.packageChanges(island.contracts(), true);
    island.resume();
  }
  if (execution) {
    const restoredExpired = execution.expiredIssues === undefined ? [] : execution.expiredIssues;
    if (execution.residents.length !== npcs.size || execution.expires.length !== expires.size ||
        execution.expires.some(([id, at]) => !expires.has(id) || !Number.isFinite(at) || at <= time) ||
        !Array.isArray(restoredExpired) || (!retention && restoredExpired.length > 0) ||
        restoredExpired.some(row => !Array.isArray(row) || row.length !== 2 ||
          typeof row[0] !== "string" || !row[0] || !Number.isFinite(row[1]) || row[1] < 0 || row[1] > time + 1e-9 ||
          model.byId.has(row[0])))
      fail("Inconsistent town checkpoint");
    expires.clear();
    for (const [id, at] of execution.expires) expires.set(id, at);
    expiredIssues.clear();
    for (const [id, at] of restoredExpired) {
      if (expiredIssues.has(id)) fail("Inconsistent town checkpoint");
      expiredIssues.set(id, at);
    }
    for (const { actor: { id } } of execution.residents) {
      const r = runtime.get(id);
      runtime.delete(id); runtime.set(id, r);
      npcs.delete(id); npcs.set(id, r.api.self);
    }
    queue = execution.queue.map(workflows.restoreEvent);
    version = execution.version;
    errors.push(...execution.errors);
  }
  return world;
}

/** A plan's building lots as { [id]: { bx, bz, slot } } for createWorld's options.lots (the hall and floors have none). */
function lotsOf(plan) {
  const out = {};
  for (const [id, lot] of plan?.lots || []) if (!["playbook", "meeting", "portal"].includes(lot.kind) && lot.slot >= 0 && Number.isInteger(lot.bx) && Number.isInteger(lot.bz)) out[id] = { bx: lot.bx, bz: lot.bz, slot: lot.slot };
  return out;
}

export { createWorld, defineGame, lotsOf };
