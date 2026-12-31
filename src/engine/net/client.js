// A client replica of a city server: an eventually consistent copy of the server's rows with client-side
// prediction and server reconciliation (as in Quake and Source multiplayer). Local transactions apply at once on
// top of the last confirmed state; each delta from the server replaces the confirmed rows, drops the transactions it
// acknowledges and replays the rest, so the visible state always converges on the server's (the server wins).
// NPCs are simulated only on the server and drawn with snapshot interpolation a little in the past.
// The replica has the world interface view() draws (model, plan, npcs, npc, advance, update, on, emit, snapshot).
import { isObject } from "../util.js";
import { GAME_SECONDS_PER_SECOND } from "../world.js";
import { AVATARS, ENGINES } from "../catalog.js";
import { normalize, planetariumOf, withFeatures, withPlanetariums } from "../model.js";
import { defineFeatures } from "../features.js";
import { layout } from "../layout.js";
import { defineMap } from "../map.js";
import { resolveRef } from "../refs.js";
import { freeze } from "../playbooks/manifest.js";
import { weatherTypes } from "../weather.js";
import { Code, CityError, portEndpoint, channel } from "./rpc.js";
import { replayDenied, SERVICE } from "./server.js";
import { dataOf, applyOps, diffOps, clone } from "./store.js";
import { pipelineGap, readPipeline } from "./pipeline.js";
import { bindTownByteChannel } from "../townbyte/stream.js";
import { cardClient } from "../cards/client.js";

const KIND = { features: "feature", issues: "issue", pulls: "pull", runs: "run", deployments: "deployment", agents: "agent", memories: "memory", queues: "queue", codeScanning: "scan", advisories: "advisory" };
const MAX_ERRORS = 50, MAX_SAMPLES = 8, MAX_EXTRAPOLATE = 0.25;
// A person with no row (one the simulation added, such as a coding agent) comes from its NPC record.
const personOf = rec => ({ id: rec.id, kind: "person", avatar: [...AVATARS, ...ENGINES].includes(rec.avatar) ? rec.avatar : "mona",
  label: typeof rec.label === "string" && rec.label ? rec.label.slice(0, 60) : rec.id, visits: [], script: rec.script || "" });
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const decisionText = value => typeof value === "string" && value.length > 0 && value.length <= 256;
function readDecisions(value) {
  if (value == null) return null;
  const invalid = () => { throw new CityError(Code.INTERNAL, "RepoTown: invalid decision intelligence snapshot"); };
  if (!isObject(value) || value.version !== 1 || !Array.isArray(value.entities) || value.entities.length > 200 ||
      !Array.isArray(value.people)) return invalid();
  const rules = rows => Array.isArray(rows) && rows.length <= 32 && rows.every(row =>
    isObject(row) && decisionText(row.rule) && decisionText(row.target) && typeof row.offered === "boolean" &&
    Number.isFinite(row.priority) && Array.isArray(row.inputs) && row.inputs.length <= 128 &&
    row.inputs.every(input => isObject(input) && decisionText(input.decisionId) && decisionText(input.input) &&
      Number.isFinite(input.value)) && (row.previewSelected === undefined || typeof row.previewSelected === "boolean"));
  const nonnegative = number => typeof number === "number" && Number.isFinite(number) && number >= 0;
  const metrics = value.metrics;
  const coverage = value.coverage;
  const validMetrics = metrics === null || isObject(metrics) &&
    ["calls", "hits", "failures", "timeouts", "latencyMs"].every(key => nonnegative(metrics[key])) &&
    isObject(metrics.statuses) && ["answered", "unknown", "tied", "refused", "unavailable"].every(key => nonnegative(metrics.statuses[key])) &&
    isObject(metrics.consumption) && Object.values(metrics.consumption).every(nonnegative);
  if (!value.entities.every(row => isObject(row) && decisionText(row.id) && rules(row.rules) &&
      Array.isArray(row.assessments) && row.assessments.length <= 128 && row.assessments.every(result =>
        isObject(result) && decisionText(result.id) && ["answered", "unknown", "tied", "refused", "unavailable"].includes(result.status) &&
        (result.answer === null || decisionText(result.answer)) && typeof result.fresh === "boolean" &&
        typeof result.pending === "boolean" && (!result.pending || result.status === "unavailable" && !result.fresh) &&
        (result.reason === null || ["insufficient-evidence", "budget", "incompatible-provider", "rule-not-configured",
          "provider-error", "timeout", "cancelled", "stale", "closed"].includes(result.reason)) &&
        Number.isSafeInteger(result.definitionVersion) && result.definitionVersion > 0 &&
        (result.provider === null || decisionText(result.provider)) && (result.model === null || decisionText(result.model)) &&
        Array.isArray(result.evidenceFields) && result.evidenceFields.length <= 128 && result.evidenceFields.every(decisionText))) ||
      !value.people.every(row => isObject(row) && decisionText(row.id) && rules(row.rules)) || !validMetrics ||
      !(coverage === null || isObject(coverage) && Number.isSafeInteger(coverage.eligible) &&
        Number.isSafeInteger(coverage.available) && coverage.available >= 0 && coverage.eligible >= coverage.available)) return invalid();
  return freeze(value);
}

/**
 * Connects to a city server over an endpoint (a MessagePort, a Worker or { post, listen }). options: id (client id),
 * delay (interpolation delay in seconds, default two snapshot intervals), clock (milliseconds, for tests).
 * Await client.ready before reading client.model or passing the client to view(el, null, { world: client }).
 */
function connect(endpoint, options = {}) {
  endpoint = portEndpoint(endpoint);
  const id = options.id ?? `c${Math.random().toString(36).slice(2, 12)}`, clock = options.clock ?? now;
  const rows = new Map(), npcs = new Map(), listeners = new Map(), errors = [];
  let ch = channel(endpoint);
  let pending = [], seq = 0, revision = 0, ack = 0, time = 0, frame = 0, interval = 0.05, map = null, game = null, closed = null;
  let portfolio = null, architecture = null;
  let visible = new Map(), model = null, plan = null, recvAt = null, lastTime = 0, readyDone = false, economy = null;
  let features = defineFeatures(), production = null, weather = null, episodes = null, renderedAt = null, replay = false;
  let pipeline = null, gap = 0, decisions = null;
  let resolveReady, rejectReady;
  const ready = new Promise((res, rej) => { resolveReady = res; rejectReady = rej; });
  ready.catch(() => {});

  function notify(type, event) {
    for (const key of [type, "*"]) for (const fn of [...(listeners.get(key) || [])]) {
      try { fn(event); } catch (err) { record({ event: type, message: String(err?.message || err) }); }
    }
  }
  function record(entry) { errors.push(Object.freeze({ ...entry, time })); if (errors.length > MAX_ERRORS) errors.shift(); }
  const reader = view => key => (view.has(key) || rows.has(key) ? { value: view.get(key) ?? null, rev: rows.get(key)?.rev ?? 0 } : undefined);
  // One transaction on a copy of view; throws (and leaves view alone) when it does not apply or validate.
  function tryApply(view, ops) {
    const { writes } = applyOps(reader(view), ops), next = new Map(view);
    for (const [key, value] of writes) { if (value === null) next.delete(key); else next.set(key, value); }
    return { next, model: normalize(dataOf(next)) };
  }

  // Operator extensions belong to the local checkout, never to replicated rows or transactions.
  const planetariums = new Map();
  function setPlanetarium(tile, lot) {
    if (replay) throw replayDenied();
    const previous = planetariums.get(tile.id);
    planetariums.set(tile.id, planetariumOf(tile));
    const undo = () => {
      if (previous) planetariums.set(tile.id, previous);
      else planetariums.delete(tile.id);
      rebuild();
    };
    try {
      rebuild(lot && new Map([[tile.id, lot]]));
      if (model.byId.get(tile.id) !== planetariums.get(tile.id)) throw new Error("No room for this Planetarium");
    }
    catch (error) { undo(); throw error; }
    return undo;
  }
  // Visible state = confirmed rows + the pending transactions that still apply on top of them.
  function rebuild(wanted = undefined) {
    let view = new Map(), next = null;
    for (const [key, row] of rows) view.set(key, row.value);
    for (const p of pending) { try { ({ next: view, model: next } = tryApply(view, p.ops)); } catch { /* the server will reject it */ } }
    model = withPlanetariums(withFeatures(next ?? normalize(dataOf(view)), features), planetariums);
    visible = view;
    // Confirmed buildings stand on the server's lots; predicted ones keep the lot they were given until confirmed.
    const lots = new Map(plan?.lots);
    for (const [key, row] of rows) if (row.lot) { const at = key.indexOf("/"), [bx, bz, slot] = row.lot; lots.set(key.slice(at + 1), { kind: KIND[key.slice(0, at)], bx, bz, slot }); }
    plan = layout(model, { lots, blocks: plan?.blocks }, map, wanted, features);
    for (const n of npcs.values()) { const p = model.byId.get(n.id); if (p?.kind === "person") n.person = p; }
    notify("model:changed", { type: "model:changed", revision, pending: pending.length });
  }

  function onDelta(d) {
    if (!isObject(d)) throw new CityError(Code.INTERNAL, "RepoTown: invalid delta from server");
    const hasDecisions = d.full || Object.hasOwn(d, "decisions");
    const nextDecisions = hasDecisions ? readDecisions(d.decisions) : decisions;
    const hasPipeline = d.full || Object.hasOwn(d, "pipeline");
    if (hasPipeline) {
      const next = readPipeline(Object.hasOwn(d, "pipeline") ? d.pipeline : null);
      gap = pipelineGap(d.full ? null : pipeline, next);
      pipeline = next;
    }
    let dirty = false;
    if (d.full) {
      rows.clear(); npcs.clear(); plan = null; dirty = true;
      map = d.map ? defineMap(d.map) : null;
      game = typeof d.game === "string" ? d.game : null;
      replay = d.replay === true;
      features = defineFeatures(d.features);
      if (d.interval > 0) interval = d.interval;
    }
    for (const r of d.rows || []) {
      const old = rows.get(r.key);
      // A row deleted and created again moves to the end of the document, as it did on the server.
      if (old && old.ord !== r.ord) rows.delete(r.key);
      rows.set(r.key, { ord: r.ord, rev: r.rev, value: r.value, lot: r.lot || null });
      dirty = true;
    }
    for (const key of d.removed || []) if (rows.delete(key)) dirty = true;
    if (Object.hasOwn(d, "economy")) economy = isObject(d.economy) ? Object.freeze(d.economy) : null;
    if (d.full || Object.hasOwn(d, "production")) production = isObject(d.production) ? freeze(d.production) : null;
    if (d.full || Object.hasOwn(d, "architecture")) architecture = isObject(d.architecture) ? freeze(d.architecture) : null;
    if (d.full || Object.hasOwn(d, "weather")) weather = weatherTypes.includes(d.weather) ? d.weather : null;
    if (hasDecisions) decisions = nextDecisions;
    const hasEpisodes = d.full || Object.hasOwn(d, "episodes");
    if (hasEpisodes) episodes = freeze(d.episodes);
    revision = d.revision;
    if (d.ack > ack) {
      ack = d.ack;
      seq = Math.max(seq, ack);
      const before = pending.length;
      pending = pending.filter(p => p.seq > ack);
      if (pending.length !== before) dirty = true;
    }
    if (dirty) rebuild();
    const prev = lastTime;
    for (const rec of d.npcs || []) {
      let n = npcs.get(rec.id);
      if (!n) {
        n = { id: rec.id, person: model.byId.get(rec.id) || personOf(rec), samples: [], memory: {} };
        npcs.set(rec.id, n);
      }
      const last = n.samples[n.samples.length - 1];
      // Unchanged NPCs are not resent: hold the last position until the previous snapshot before moving on.
      if (last && last.t < prev) n.samples.push({ t: prev, x: last.x, z: last.z });
      n.samples.push({ t: d.time, x: rec.x, z: rec.z });
      if (n.samples.length > MAX_SAMPLES) n.samples.splice(0, n.samples.length - MAX_SAMPLES);
      if (!last) { n.x = n.px = rec.x; n.z = n.pz = rec.z; }
      Object.assign(n, { dx: rec.dx, dz: rec.dz, walking: rec.walking, script: rec.script, lot: rec.lot, seated: rec.seated || null, target: rec.target,
        error: rec.error, carrying: rec.carrying, speech: rec.speech ? { text: rec.speech } : null });
    }
    for (const gone of d.gone || []) npcs.delete(gone);
    time = lastTime = d.time; frame = d.frame; recvAt = clock();
    if (d.portfolio) portfolio = freeze(d.portfolio);
    renderedAt = null;
    if (!readyDone) { readyDone = true; resolveReady(client); }
    if (hasDecisions) notify("decisions:changed", { type: "decisions:changed", revision });
    if (hasEpisodes) notify("episodes:changed", { type: "episodes:changed", revision });
    if (hasPipeline) {
      if (gap) record({ event: "pipeline:changed", message: `${gap} pipeline decisions missing` });
      notify("pipeline:changed", { type: "pipeline:changed", revision, gap });
    }
    if (d.dropped) record({ message: `${d.dropped} server events dropped` });
    for (const e of d.events || []) notify(e.type, Object.freeze(e));
  }

  function watch() {
    const stream = ch.call(`/${SERVICE}/Watch`, { clientId: id }, { onMessage: onDelta });
    const ended = err => { if (stream === watching) fail(err); };
    stream.then(() => ended(new CityError(Code.UNAVAILABLE, "RepoTown: the server ended the stream")), ended);
    return stream;
  }
  let watching = watch();
  function fail(err) {
    if (closed) return;
    closed = err;
    record({ message: err.message, status: err.status });
    if (!readyDone) rejectReady(err);
    notify("disconnected", { type: "disconnected", status: err.status, message: err.message });
  }
  const notReady = () => new CityError(Code.UNAVAILABLE, closed ? closed.message : "RepoTown: not connected yet; await client.ready");

  function interpolate(n, t) {
    const s = n.samples;
    if (!s.length) return;
    let i = 0;
    while (i < s.length - 1 && s[i + 1].t <= t) i++;
    const a = s[i], b = s[i + 1];
    if (!b || t <= a.t) { n.x = a.x; n.z = a.z; }
    else { const k = (t - a.t) / (b.t - a.t || 1); n.x = a.x + (b.x - a.x) * k; n.z = a.z + (b.z - a.z) * k; }
    if (i > 1) s.splice(0, i - 1);
    n.px = n.x; n.pz = n.z;
  }

  /** Predicts ops locally and sends them; resolves { seq, revision } once committed, rejects when the server refuses. */
  function transact(ops) {
    if (closed || !model) return Promise.reject(notReady());
    if (replay) return Promise.reject(replayDenied());
    try { tryApply(visible, ops); } catch (err) { return Promise.reject(err); }
    const s = ++seq;
    pending.push({ seq: s, ops: clone(ops) });
    rebuild();
    return ch.call(`/${SERVICE}/Transact`, { clientId: id, seq: s, ops }).catch(err => {
      // Rejected (or never delivered): stop predicting it, so the visible state falls back to the server's.
      const before = pending.length;
      pending = pending.filter(p => p.seq !== s);
      if (pending.length !== before && model) rebuild();
      record({ seq: s, status: err.status, message: err.message });
      notify("tx:rejected", { type: "tx:rejected", seq: s, status: err.status, message: err.message });
      throw err;
    });
  }

  const client = {
    id, ready,
    get cardGames() { return cardClient(ch); },
    get model() { return model; },
    get plan() { return plan; },
    /** The server's predefined game id, once ready. */
    get game() { return game; },
    get replay() { return replay; },
    get time() { return time; },
    get frame() { return frame; },
    get portfolio() { return portfolio; },
    get architecture() { return architecture; },
    portfolioAction(name) {
      if (closed || !portfolio) return Promise.reject(notReady());
      if (replay) return Promise.reject(replayDenied());
      return ch.call(`/${SERVICE}/PortfolioAction`, { clientId: id, name, events: portfolio.events });
    },
    get alpha() { return 0; },
    get revision() { return revision; },
    get pending() { return pending.length; },
    get connected() { return readyDone && !closed; },
    get npcs() { return [...npcs.values()]; },
    get errors() { return errors.slice(); },
    npc: npcId => npcs.get(String(npcId)) || null,
    /** The server's AI Credits economy (world.economy()), or null when the game turns it off. */
    economy: () => economy,
    episodes: () => episodes,
    get production() { return production; },
    get pipeline() { return pipeline; },
    get decisions() { return decisions; },
    get pipelineGap() { return gap; },
    /** The server's town weather, or null when the game turns it off. */
    get weather() { return weather; },
    resolve: ref => (ref == null || !model ? null : resolveRef(model, ref)),
    /** The visible repository state (confirmed plus predicted) as plain data. */
    data: () => clone(dataOf(visible)),
    transact, setPlanetarium,
    /** Sends the difference between the visible state and data as one transaction; throws when data is invalid. */
    update(data) {
      if (closed || !model) throw notReady();
      if (replay) throw replayDenied();
      if (data?.byId) throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: a client updates from repository data, not a normalized model");
      // diffOps validates data, and data is the whole next state, so the ops always apply to the visible state.
      const ops = diffOps(visible, data);
      if (ops.length) transact(ops).catch(() => {});
      return client;
    },
    /** Queues a world event on the server (scripts see it with detail.client set to this client's id). */
    emit(type, detail = {}) {
      if (replay) throw replayDenied();
      transact([{ op: "emit", type, detail }]).catch(() => {});
    },
    on(type, fn) {
      if (typeof type !== "string" || !type || typeof fn !== "function") throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: on(type, fn) needs an event type and a function");
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
      return () => listeners.get(type)?.delete(fn);
    },
    /** Moves NPCs to their interpolated positions for the current render time; returns the interpolation alpha. */
    advance() {
      if (recvAt === null) return 0;
      const elapsed = Math.min(MAX_EXTRAPOLATE, (clock() - recvAt) / 1000);
      const t = time + (elapsed - (options.delay ?? 2 * interval)) * GAME_SECONDS_PER_SECOND;
      // Once extrapolation is capped, the same samples give the same positions until the next delta.
      if (t === renderedAt) return 0;
      for (const n of npcs.values()) interpolate(n, t);
      renderedAt = t;
      return 0;
    },
    snapshot: () => ({ time, frame, revision, pending: pending.length, npcs: [...npcs.values()].map(n => ({ id: n.id, script: n.script, x: n.x, z: n.z,
      lot: n.lot, seated: n.seated, target: n.target, walking: n.walking, speech: n.speech?.text || null, error: n.error, ...(n.carrying && { carrying: n.carrying }) })) }),
    close() {
      if (closed && closed.code === Code.CANCELLED) return;
      watching.cancel?.();
      fail(new CityError(Code.CANCELLED, "RepoTown: client closed"));
      ch.close(closed); endpoint.close?.();
    },
  };
  bindTownByteChannel(client, ch);
  // A replacement browser authority starts a fresh revision stream. Never promote
  // predicted rows or replay outstanding calls against the new server.
  options.onRestart?.(() => clone(dataOf(Array.from(rows, ([key, row]) => [key, row.value]))), next => {
    if (closed) return;
    ch.close();
    endpoint = portEndpoint(next);
    pending = [];
    ack = 0;
    ch = channel(endpoint);
    bindTownByteChannel(client, ch);
    watching = watch();
  });
  return client;
}

export { connect };
