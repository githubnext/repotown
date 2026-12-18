import { fail, isObject } from "./util.js";
import { HALL } from "./catalog.js";
import { filterModel } from "./model.js";
import { compile, rows } from "./query.js";
import { createCityDatabase, TABLES } from "./minimap.js";
import { pipelineGap, readPipeline } from "./net/pipeline.js";

const DEFAULT_QUERY = "SELECT id FROM entities";

function sliceOptions(input = {}) {
  if (!isObject(input)) fail("trace slice must be an object");
  const { query = DEFAULT_QUERY, derived = false, connected = false, layer = "status" } = input;
  for (const [key, value] of Object.entries({ derived, connected })) {
    if (typeof value !== "boolean") fail(`trace ${key} must be a boolean`);
  }
  if (typeof layer !== "string" || !layer) fail("trace layer must be a non-empty string");
  const compiled = compile(query, { tables: TABLES, idsOnly: true });
  if (compiled.selects.some(s => s.aggregate)) fail("trace query must select items, not aggregates");
  return { query, derived, connected, layer, compiled };
}

function capture(world, events) {
  const cut = structuredClone({
    time: world.time, frame: world.frame, version: world.version, model: world.model, plan: world.plan,
    npcs: world.npcs, events, errors: world.errors, production: world.production ?? null, weather: world.weather ?? null,
  });
  // The public sample is immutable. Share unchanged cuts until snapshot() clones the recording.
  return { ...cut, pipeline: world.pipeline ?? null };
}

/** Opt-in, bounded recording. No simulation input or random numbers are consumed. */
export function createTrace(world, options = {}) {
  if (typeof world?.onStep !== "function" || typeof world.on !== "function") fail("trace requires a local world with onStep");
  const config = sliceOptions(options);
  const { maxFrames = 600, interval = 0.5, trigger = null } = options;
  if (!Number.isSafeInteger(maxFrames) || maxFrames < 2 || maxFrames > 2000) fail("trace maxFrames must be from 2 to 2000");
  if (!Number.isFinite(interval) || interval <= 0 || interval > 60) fail("trace interval must be above 0 and at most 60 seconds");
  if (trigger !== null && (!isObject(trigger) || !Object.keys(trigger).length ||
      Object.entries(trigger).some(([key, value]) => !["type", "owner", "from", "target", "action", "id"].includes(key) ||
        typeof value !== "string" || !value))) fail("trace trigger must contain event string fields: type, owner, from, target, action or id");
  const frames = [];
  let baseline = capture(world, []), pending = [], root = null, recording = true, started = trigger === null, reason = null;
  if (started) frames.push(baseline);
  const offEvent = world.on("*", event => {
    if (!started && Object.entries(trigger).every(([key, value]) => event[key] === value)) {
      started = true;
      root = structuredClone(event);
      frames.push(baseline);
    }
    if (started) pending.push(structuredClone(event));
  });
  function stop(why = "stopped") {
    if (!recording) return;
    recording = false;
    reason = why;
    offEvent();
    offStep();
  }
  const offStep = world.onStep(() => {
    if (!started) { baseline = capture(world, []); return; }
    if (pending.length || world.time - frames.at(-1).time >= interval) {
      frames.push(capture(world, pending));
      pending = [];
      if (frames.length >= maxFrames) stop("limit");
    }
  });
  return {
    get recording() { return recording; },
    get started() { return started; },
    get length() { return frames.length; },
    stop() {
      if (recording && started && frames.length < maxFrames &&
          (pending.length || world.frame !== frames.at(-1).frame || world.version !== frames.at(-1).version ||
            world.pipeline?.serial !== frames.at(-1).pipeline?.serial)) frames.push(capture(world, pending));
      stop();
    },
    snapshot() {
      return structuredClone({ version: 1, config: { query: config.query, derived: config.derived, connected: config.connected, layer: config.layer },
        root, reason, frames });
    },
  };
}

// These are recorded structural dependencies, not inferred causal links between nearby events.
function connections(model) {
  const edges = model.flows.map(({ from, to }) => [from, to]);
  for (const e of model.entities) {
    if (e.closes) edges.push([e.closes, e.id]);
    if (e.feature) edges.push([e.id, e.feature]);
    if (e.for) edges.push([e.for, e.id]);
    for (const link of e.related ?? []) {
      if (["blocks", "parent", "mentions"].includes(link.relation) && link.id) edges.push([e.id, link.id]);
    }
    if (e.kind === "queue") {
      if (e.agent) edges.push([e.id, e.agent]);
      for (const item of e.items) if (item.target) edges.push([item.target, e.id]);
    }
  }
  return edges;
}

function slicePlan(plan, model) {
  const visible = id => model.byId.has(id);
  return { ...plan,
    lots: new Map([...plan.lots].filter(([id]) => visible(id))),
    blocks: new Map([...plan.blocks].map(([key, block]) => [key, { ...block, slots: block.slots.map(id => visible(id) ? id : null) }])),
    river: plan.river && { ...plan.river, docks: plan.river.docks.filter(visible) },
  };
}

/** A detached, read-only replay source compatible with view({ world }). */
export function createTraceReplay(recording, options = {}) {
  const trace = structuredClone(recording);
  if (trace?.version !== 1 || !Array.isArray(trace.frames) || !trace.frames.length || trace.frames.length > 2000)
    fail("trace replay needs a non-empty version 1 trace snapshot");
  let config = sliceOptions({ ...trace.config, ...options }), position = 0, version = 0, current;
  const listeners = new Set(), pipelineListeners = new Set();
  for (const [i, frame] of trace.frames.entries()) {
    const previous = trace.frames[i - 1]?.pipeline;
    frame.pipeline ??= null;
    if (frame.pipeline !== previous) readPipeline(frame.pipeline);
    frame.pipelineGap = pipelineGap(previous, frame.pipeline);
  }
  function project(nextConfig) {
    const tracked = new Set();
    for (const key of ["owner", "from", "target", "id"]) if (trace.root?.[key]) tracked.add(trace.root[key]);
    return trace.frames.map(frame => {
      const { model, npcs, production, pipeline } = frame;
      const db = createCityDatabase({ model: () => model, people: () => npcs, production: () => production, pipeline: () => pipeline })();
      const matches = new Set(rows(nextConfig.compiled, db).map(row => row.id));
      for (const id of matches) tracked.add(id);
      if (nextConfig.derived || nextConfig.connected) {
        const adjacency = new Map();
        const add = (a, b) => { if (!adjacency.has(a)) adjacency.set(a, []); adjacency.get(a).push(b); };
        for (const [from, to] of connections(model)) {
          add(from, to);
          if (nextConfig.connected) add(to, from);
        }
        const pending = [...tracked], visited = new Set(pending);
        for (let i = 0; i < pending.length; i++) for (const id of adjacency.get(pending[i]) ?? []) {
          tracked.add(id);
          if (!visited.has(id)) { visited.add(id); pending.push(id); }
        }
      }
      const visible = filterModel(model, e => e.id === HALL || tracked.has(e.id));
      return { ...frame, matches: [...matches], tracked: [...tracked].filter(id => model.byId.has(id)),
        model: visible, plan: slicePlan(frame.plan, visible),
        npcs: npcs.filter(n => tracked.has(n.id)) };
    });
  }
  let slices = project(config);
  function seek(next) {
    if (!Number.isSafeInteger(next) || next < 0 || next >= slices.length) fail("trace position is outside the recorded range");
    const previous = current?.pipeline;
    position = next;
    current = slices[position];
    version++;
    for (const listener of listeners) listener({ type: "model:changed" });
    if (previous !== current.pipeline) for (const listener of pipelineListeners)
      listener({ type: "pipeline:changed", gap: current.pipelineGap });
    return replay;
  }
  const replay = {
    replay: true, live: false, alpha: 1, playbooks: null, game: { step: 1 / 30 },
    get model() { return current.model; },
    get plan() { return current.plan; },
    get npcs() { return current.npcs; },
    get errors() { return current.errors; },
    get production() { return current.production; },
    get pipeline() { return current.pipeline; },
    get pipelineGap() { return current.pipelineGap; },
    get weather() { return current.weather ?? null; },
    get time() { return current.time; },
    get frame() { return current.frame; },
    get version() { return version; },
    get position() { return position; },
    get length() { return slices.length; },
    get config() { const { compiled: _, ...publicConfig } = config; return { ...publicConfig }; },
    get tracked() { return [...current.tracked]; },
    get matches() { return [...current.matches]; },
    get events() {
      const ids = new Set(current.tracked);
      return structuredClone(current.events.filter(e => ["id", "from", "owner", "target", "carrier", "agent"].some(key => ids.has(e[key]))));
    },
    npc: id => current.npcs.find(n => n.id === id) ?? null,
    advance: (_seconds = 0) => 0,
    on(type, listener) {
      const set = type === "model:changed" ? listeners : type === "pipeline:changed" ? pipelineListeners : null;
      set?.add(listener);
      return () => set?.delete(listener);
    },
    seek,
    configure(input) {
      const next = sliceOptions({ ...replay.config, ...input });
      const projected = project(next);
      config = next;
      slices = projected;
      return seek(position);
    },
  };
  return seek(0);
}
