// The authoritative city server. It owns the world (scripts, NPCs, layout) and the replicated rows, applies client
// transactions in arrival order, and streams deltas to watchers: the classic authoritative-server model (Quake,
// Source) with a revisioned row store. Every committed row carries the global revision that last changed it, and
// removed rows leave a tombstone, so a watcher's delta is just the rows newer than the revision it was last sent.
// Deltas coalesce for slow clients (credit-based flow control) instead of queueing, and the server always wins:
// a transaction that no longer applies to the current state is rejected whole, and clients roll it back.
import { createWorld, defineGame, GAME_SECONDS_PER_SECOND } from "../world.js";
import { checkpoint, openCheckpoint } from "../checkpoint.js";
import { normalize } from "../model.js";
import { protectedPull } from "../playbooks/settings.js";
import { toState } from "../workflow.js";
import { mapInput } from "../map.js";
import { Code, CityError, serve as rpcServe } from "./rpc.js";
import { COLLECTION, rowsOf, splitRows, dataOf, applyOps, overlay, same, clone } from "./store.js";
import { gameMethods } from "../townbyte/stream.js";
import { cityCardService } from "../cards/service.js";
import { createIssueDecisions } from "./issue-decisions.js";
import { createAssessmentIntelligence } from "./assessment-intelligence.js";
import { createRecordedIntelligence } from "./assessment-replay.js";

// Keep the v1 wire name for existing replicas on a shared room.
const SERVICE = "cracktro.city.v1.City";
export const replayDenied = () => new CityError(Code.PERMISSION_DENIED, "RepoTown: historical replay is read-only");
const METHODS = Object.freeze(["Transact", "Watch", "PortfolioAction"]);
const WINDOW = 4, MAX_EVENTS = 256, MAX_EVENT_CHARS = 4096, MAX_CLIENT = 64;
const LOT_KINDS = ["feature", "issue", "pull", "run", "deployment", "agent", "memory", "queue", "scan", "advisory"];
const round = v => Math.round(v * 1000) / 1000;
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

function clientIdOf(value) {
  if (typeof value !== "string" || !value || value.length > MAX_CLIENT) throw new CityError(Code.INVALID_ARGUMENT, `RepoTown: clientId must be 1 to ${MAX_CLIENT} characters`);
  return value;
}

/**
 * Creates the authoritative server for a repository state and a game: a predefined game id or data options (see
 * defineGame); an invalid game is INVALID_ARGUMENT. Set options.playbooks to true to expose the server's
 * board for explicit assignments. options.rate is the
 * snapshot rate in Hz for start() (default 20). The server is pure and runs in Node: call transact(), step() and
 * flush() directly, or start() its fixed-timestep loop and serve(endpoint) it to clients (in a Web Worker).
 */
function createServer(data, gameInput, options = {}) {
  let game;
  try { game = defineGame(gameInput ?? {}); } catch (err) { throw new CityError(Code.INVALID_ARGUMENT, err.message); }
  const rate = options.rate ?? 20;
  if (typeof rate !== "number" || !(rate >= 1 && rate <= 120)) throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: rate must be from 1 to 120 snapshots per second");
  const interval = 1 / rate, map = game.map ? mapInput(game.map) : null;
  const rows = new Map(), tombstones = new Map(), clients = new Map(), watchers = new Map(), events = [];
  let revision = 1, ord = 0, evSeq = 0, timer = null, soon = null, paused = false;
  const replay = options.replay === true;
  const configuration = { playbooks: options.playbooks === true, replay };
  const entries = function* () { for (const [key, row] of rows) yield [key, row.value]; };
  const cut = options.checkpoint == null ? null : openCheckpoint(options.checkpoint, "server/1", configuration,
    ["town", "rows", "clients", "events"]);
  if (cut) {
    if (options.assessments || options.issueDecisions || replay || cut.domains.events.length > MAX_EVENTS ||
        !Number.isSafeInteger(cut.domains.ord) || typeof cut.domains.paused !== "boolean" || cut.clock.unit !== "frame" ||
        cut.domains.events.some(({ seq }, i, events) => seq !== cut.observations - events.length + i + 1) ||
        cut.clock.position !== cut.domains.town.clock.position) throw new Error("Invalid server checkpoint");
    ({ ord, paused } = cut.domains);
    revision = cut.commands;
    evSeq = cut.observations;
    for (const [key, row] of cut.domains.rows) {
      if (rows.has(key) || !Number.isSafeInteger(row.ord) || row.ord < 1 || row.ord > ord ||
          !Number.isSafeInteger(row.rev) || row.rev < 1 || row.rev > revision) throw new Error("Invalid saved server row");
      rows.set(key, row);
    }
    for (const [id, { ack }] of cut.domains.clients) {
      if (!Number.isSafeInteger(ack) || ack < 0 || clients.has(id)) throw new Error("Invalid client acknowledgment");
      clients.set(clientIdOf(id), { ack });
    }
    events.push(...cut.domains.events);
    data = dataOf(entries());
  } else for (const [key, value] of rowsOf(data, { replay })) rows.set(key, { ord: ++ord, rev: revision, value, lot: null });
  if (options.issueDecisions != null && (typeof options.issueDecisions.listModels !== "function" ||
    typeof options.issueDecisions.ask !== "function" || options.playbooks !== true || replay || data.host !== false))
    throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: issueDecisions requires a Decisions client, playbooks: true and a synthetic city (host: false)");
  if (options.assessments != null && (options.issueDecisions != null || options.playbooks !== true || replay || data.host !== false))
    throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: assessments require playbooks: true and a synthetic city without issueDecisions");
  let intelligence;
  try {
    const settings = options.assessments && { ...options.assessments, simulationNow: () => Math.round(world.time * 1000),
      report: () => world.emit("playbook:triage-error", { message: "Assessment provider failed or trace is incomplete" }) };
    if (settings?.mode === "recorded" && settings.provider)
      throw new TypeError("Recorded assessments cannot use an inference provider");
    intelligence = settings ? (settings.mode === "recorded" ? createRecordedIntelligence(settings,
      () => world.model, () => watchers.size > 0) : createAssessmentIntelligence(settings,
      () => world.model, () => watchers.size > 0)) : options.issueDecisions && createIssueDecisions(options.issueDecisions,
      () => world.model, () => watchers.size > 0, message => world.emit("playbook:triage-error", { message }));
  } catch (error) {
    throw new CityError(Code.INVALID_ARGUMENT, `RepoTown: ${error.message}`);
  }
  const world = createWorld(dataOf(entries()), game, { replicated: true, ...configuration, intelligence, checkpoint: cut?.domains.town });
  if (world.ecosystem) for (const dock of toState(world.model).dependencies) {
    const key = `dependencies/${dock.id}`, row = rows.get(key);
    if (row) row.value = dock;
    else rows.set(key, { ord: ++ord, rev: revision, value: dock, lot: null });
  }
  const cardGames = replay ? null : cityCardService(world, options, (data.planetariums ?? [])
    .filter(tile => tile.contributes?.some(item => item.point === "city.cardGames")));
  if (world.model.branch.townbyte) rows.get("branch").value.townbyte = world.model.branch.townbyte;
  let committed = world.model;

  // Lots are authoritative too: clients lay out confirmed buildings exactly where the server put them.
  function syncLots() {
    for (const e of world.model.entities) {
      if (!LOT_KINDS.includes(e.kind)) continue;
      const row = rows.get(`${COLLECTION[e.kind]}/${e.id}`), l = world.plan.lots.get(e.id);
      if (!row) continue;
      const lot = row.lot;
      if (l ? lot && lot[0] === l.bx && lot[1] === l.bz && lot[2] === l.slot : !lot) continue;
      row.lot = l ? [l.bx, l.bz, l.slot] : null;
      row.rev = revision;
    }
  }
  syncLots();
  world.on("*", event => {
    if (event.type === "pipeline:changed") return; // Replica notification belongs to the delivered cut, not the event ring.
    // Detailed transitions belong to the server trace. Replicas get the current receipts with the pull row.
    if (["actions:lifecycle", "check:observed", "check:decision"].includes(event.type)) return;
    let json;
    try { json = JSON.stringify(event); } catch { return; }
    // Preserve the merge and its aggregate gate when the job matrix cannot
    // fit in the event ring. jobCount makes the missing evidence explicit.
    if (json?.length > MAX_EVENT_CHARS && event.type === "pull:merged" && event.gate?.jobChecks?.length)
      json = JSON.stringify({ ...event, gate: { ...event.gate, jobChecks: [] } });
    if (!json || json.length > MAX_EVENT_CHARS) return;
    events.push({ seq: ++evSeq, event: JSON.parse(json) });
    if (events.length > MAX_EVENTS) events.shift();
  });

  const client = id => { if (!clients.has(id)) clients.set(id, { ack: 0 }); return clients.get(id); };
  const later = () => { if (timer && !soon) soon = setTimeout(() => { soon = null; flushTimed(); }, 0); };

  function commit(writes) {
    committed = world.model;
    if (!writes.size) return;
    revision++;
    for (const [key, value] of writes) {
      const row = rows.get(key);
      if (value === null) { rows.delete(key); tombstones.set(key, revision); }
      else if (row) { row.value = value; row.rev = revision; }
      else { rows.set(key, { ord: ++ord, rev: revision, value, lot: null }); tombstones.delete(key); }
    }
    syncLots();
  }

  // Workflows change the world without a client transaction. Compare like-for-like model exports, not raw
  // input against normalized defaults, so unrelated rows keep their original shape and compare-and-set revision.
  function syncWorld() {
    if (committed === world.model) return;
    const before = splitRows(toState(committed), { replay }), after = splitRows(toState(world.model), { replay }), writes = new Map();
    for (const [key, value] of after) {
      if (key.startsWith("people/") && !rows.has(key)) continue;
      const old = before.get(key);
      if (same(old, value)) continue;
      if (!old || Array.isArray(value)) { writes.set(key, value); continue; }
      const updated = { ...rows.get(key).value };
      for (const field of Object.keys(old)) if (!Object.hasOwn(value, field)) delete updated[field];
      for (const [field, v] of Object.entries(value)) if (!same(old[field], v)) updated[field] = v;
      writes.set(key, updated);
    }
    for (const key of before.keys()) if (!after.has(key) && rows.has(key)) writes.set(key, null);
    commit(writes);
  }

  // Check net writes, including put and recursive patch removals, before publishing any part of the batch.
  function checkPolicy(writes, next) {
    const queue = game.simulation.mergeQueue;
    let candidate;
    for (const [key, value] of writes) {
      if (value === null) continue;
      const old = rows.get(key)?.value;
      const policy = key === "branch" || key === "repo" ? old.requireCI !== value.requireCI || !same(old.requiredChecks, value.requiredChecks) :
        key.startsWith("pulls/") && (!same(old?.checkObservations, value.checkObservations) || old?.mergeSha !== value.mergeSha) ||
        (key.startsWith("pulls/") || key.startsWith("issues/")) &&
        ["requiredReviewers", "reviewRoute", "responsePlan", "requireCI"].some(k => !same(old?.work?.[k], value.work?.[k]));
      if (policy || (queue && (key === "branch" || key === "repo") && old.name !== value.name))
        throw new CityError(Code.PERMISSION_DENIED, `RepoTown: ${key} policy is controlled by the scenario`);
      if (key.startsWith("pulls/") && value.state === "merged" && old?.state !== "merged" &&
          (next.requiredChecks || next.branch?.requiredChecks) && (candidate ??= normalize(next)).byId.get(value.id)?.requiredChecks)
        throw new CityError(Code.PERMISSION_DENIED, `RepoTown: ${key} must merge through check policy`);
      if (!queue || !key.startsWith("pulls/")) continue;
      candidate ??= normalize(next);
      const before = world.model.byId.get(value.id), after = candidate.byId.get(value.id);
      if (!protectedPull(world.model, before) && !protectedPull(candidate, after)) continue;
      if (before?.kind === "pull" && (before.base !== after.base || before.repo !== after.repo))
        throw new CityError(Code.PERMISSION_DENIED, `RepoTown: ${key} cannot change protected base`);
      if (value.state === "merged" && old?.state !== "merged")
        throw new CityError(Code.PERMISSION_DENIED, `RepoTown: ${key} must merge through the merge queue`);
    }
  }

  /** Applies one client transaction atomically. Returns { seq, revision }; throws a CityError when it is rejected. */
  function transact(request = {}) {
    const id = clientIdOf(request.clientId), seq = request.seq;
    if (!Number.isSafeInteger(seq) || seq < 1) throw new CityError(Code.INVALID_ARGUMENT, "RepoTown: seq must be a positive integer");
    syncWorld();
    const c = client(id);
    if (seq <= c.ack) return { seq, revision, duplicate: true };
    // Acknowledged whether it commits or not: the ack tells the client to stop predicting this transaction.
    c.ack = seq; later();
    const { writes, emits } = applyOps(key => rows.get(key), request.ops, { replay });
    for (const [key, value] of writes) if (value === null ? !rows.has(key) : same(rows.get(key)?.value, value)) writes.delete(key);
    if (writes.size) {
      // world.update validates the whole next state (normalize, script names) before it changes anything.
      const next = dataOf(overlay(entries(), writes));
      if (world.model.branch.townbyte) next.branch = { ...next.branch, townbyte: world.model.branch.townbyte };
      if (!replay) checkPolicy(writes, next);
      world.update(next);
      for (const [key, value] of writes) if (key.startsWith("pulls/") && value) {
        const pull = world.model.byId.get(value.id);
        if (!pull?.checkObservations && !value.checkObservations) continue;
        const row = { ...value, checks: pull.checks };
        if (pull.checkObservations?.length) row.checkObservations = pull.checkObservations;
        else delete row.checkObservations;
        writes.set(key, row);
      }
      const history = world.model.branch.townbyte;
      if (history && (writes.has("branch") || !same(history, rows.get("branch")?.value.townbyte))) {
        writes.set("branch", { ...next.branch, townbyte: history });
      }
      commit(writes);
    }
    for (const e of emits) world.emit(e.type, { ...e.detail, client: id });
    return { seq, revision };
  }

  function decisionSnapshot() {
    if (!options.assessments || !world.playbooks || world.model.host) return null;
    const entities = [];
    for (const entity of world.model.entities) {
      const results = intelligence.read(entity)?.assessments;
      if (!results || !Object.keys(results).length) continue;
      const assessments = Object.entries(results).map(([id, result]) => ({
        id, status: result.status, answer: result.answer, fresh: result.fresh,
        pending: result.pending === true,
        reason: ["insufficient-evidence", "budget", "incompatible-provider", "rule-not-configured",
          "provider-error", "timeout", "cancelled", "stale", "closed"].includes(result.reason) ? result.reason : null,
        definitionVersion: result.definitionVersion, provider: result.provider ?? null, model: result.model ?? null,
        evidenceFields: result.evidenceFields ?? [],
      }));
      const rules = world.playbooks.inspect(entity.id)?.assessmentRules ?? [];
      entities.push({ id: entity.id, assessments, rules });
      if (entities.length === 200) break;
    }
    const people = [];
    for (const person of world.model.people) {
      const rules = world.playbooks.status(person.id)?.assessmentRules;
      if (rules?.length) people.push({ id: person.id, rules });
    }
    return { version: 1, entities, people, coverage: intelligence.coverage?.() ?? null, metrics: intelligence.metrics?.() ?? null };
  }
  function snapshot() {
    const npcs = new Map();
    for (const n of world.npcs) {
      const rec = { id: n.id, x: round(n.x), z: round(n.z), dx: n.dx, dz: n.dz, walking: n.walking, speech: n.speech?.text || null,
        error: n.error, script: n.script, lot: n.lot, seated: n.seated || null, target: n.target };
      if (n.carrying) rec.carrying = n.carrying;
      // A person the simulation added (a coding agent) has no row: the record says who it is.
      if (!rows.has(`people/${n.id}`)) Object.assign(rec, { avatar: n.person.avatar, label: n.person.label });
      npcs.set(n.id, { json: JSON.stringify(rec), rec });
    }
    const economy = world.economy();
    const decisions = decisionSnapshot();
    return { npcs, economy, economyKey: JSON.stringify(economy), decisions, decisionsKey: JSON.stringify(decisions),
      production: world.production, weather: world.weather ?? null, episodes: world.episodes?.() ?? null,
      architecture: world.playbooks?.architectureStatus,
      pipeline: world.pipeline ?? null, changes: new Map(), movements: new Map() };
  }
  function delta(w, { npcs, economy, economyKey, decisions, decisionsKey, production, weather, episodes, architecture, pipeline, changes, movements }) {
    const full = w.sent === 0, out = { revision, ack: clients.get(w.client)?.ack ?? 0, time: world.time, frame: world.frame };
    let changed = full || out.ack !== w.ack;
    if (world.portfolio && (full || w.portfolioTime !== world.portfolio.time || w.portfolioEvents !== world.portfolio.eventCount)) {
      out.portfolio = world.portfolio.report();
      w.portfolioTime = world.portfolio.time;
      w.portfolioEvents = world.portfolio.eventCount;
      changed = true;
    }
    if (full) Object.assign(out, { full: true, game: game.id, features: game.features, map, step: game.step, interval,
      ...(replay && { replay: true }) });
    if (full || revision > w.sent) {
      if (!changes.has(w.sent)) {
        const list = [], removed = [];
        for (const [key, r] of rows) if (full || r.rev > w.sent) list.push({ key, ord: r.ord, rev: r.rev, value: r.value, lot: r.lot });
        if (!full) for (const [key, rev] of tombstones) if (rev > w.sent) removed.push(key);
        changes.set(w.sent, { list, removed });
      }
      const { list, removed } = changes.get(w.sent);
      if (list.length) out.rows = list;
      if (removed.length) out.removed = removed;
      changed = changed || list.length > 0 || removed.length > 0;
    }
    // The AI Credits economy is small and changes with runs and days: resend it whole when it differs.
    if (full || economyKey !== w.economy) { out.economy = economy; w.economy = economyKey; changed = true; }
    if (full || decisionsKey !== w.decisions) { out.decisions = decisions; w.decisions = decisionsKey; changed = true; }
    // The host replaces the frozen public observation independently of repository edits.
    if (full || production !== w.production) { out.production = production; w.production = production; changed = true; }
    if (full || weather !== w.weather) { out.weather = weather; w.weather = weather; changed = true; }
    if (full || episodes !== w.episodes) { out.episodes = episodes; w.episodes = episodes; changed = true; }
    if (architecture && (full || architecture.revision !== w.architecture)) {
      out.architecture = architecture;
      w.architecture = architecture.revision;
      changed = true;
    }
    if (full || pipeline?.serial !== w.pipeline) { out.pipeline = pipeline; w.pipeline = pipeline?.serial; changed = true; }
    // Watchers caught up on the same flush share their previous NPC sample, even when nobody moved.
    if (!movements.has(w.npcs)) {
      const moved = [], gone = [];
      for (const [id, { json, rec }] of npcs) if (w.npcs.get(id)?.json !== json) moved.push(rec);
      for (const id of w.npcs.keys()) if (!npcs.has(id)) gone.push(id);
      movements.set(w.npcs, { moved, gone });
    }
    const { moved, gone } = movements.get(w.npcs);
    w.npcs = npcs;
    if (moved.length) out.npcs = moved;
    if (gone.length) out.gone = gone;
    if (evSeq > w.ev) {
      const first = events.length ? events[0].seq : evSeq + 1;
      out.events = events.filter(e => e.seq > w.ev).map(e => e.event);
      if (first > w.ev + 1) out.dropped = first - w.ev - 1;
      w.ev = evSeq;
    }
    w.sent = revision; w.ack = out.ack;
    return changed || moved.length || gone.length || out.events ? out : null;
  }
  function remove(w) {
    if (watchers.get(w.client) !== w) return;
    watchers.delete(w.client);
    if (!clients.get(w.client)?.ack) clients.delete(w.client);
    if (!watchers.size) intelligence?.cancel();
  }
  function broadcast(errors) {
    if (!watchers.size) { tombstones.clear(); return; }
    syncWorld();
    const pending = [];
    let oldest = revision, state;
    for (const w of watchers.values()) {
      if (w.credit > 0) {
        const d = delta(w, state ??= snapshot());
        if (d) { w.credit--; pending.push([w, d]); }
      }
      if (w.sent) oldest = Math.min(oldest, w.sent);
    }
    for (const [key, rev] of tombstones) if (rev <= oldest) tombstones.delete(key);
    // Deliver only after every delta is captured: a local callback can transact, disconnect or request another flush.
    for (const [w, d] of pending) {
      if (watchers.get(w.client) !== w) continue;
      try { w.send(d); } catch (err) { remove(w); errors.push(err); }
    }
  }
  let flushing = false, again = false;
  function deliver() {
    if (flushing) { again = true; return []; }
    const errors = [];
    flushing = true;
    try {
      do { again = false; broadcast(errors); } while (again);
    } finally { flushing = false; }
    return errors;
  }
  function flush() {
    const errors = deliver();
    if (errors.length === 1) throw errors[0];
    if (errors.length) throw new AggregateError(errors, "RepoTown: watcher delivery failed");
  }
  function flushTimed() {
    for (const err of deliver()) console.error("RepoTown: watcher delivery failed", err);
  }
  /** Registers a watcher: send(delta) receives a full state first, then deltas; returns its handle. */
  function watch(request, send) {
    return subscribe(request, d => send(clone(d)));
  }
  function subscribe(request = {}, send) {
    const w = { client: clientIdOf(request.clientId), credit: WINDOW, sent: 0, ack: -1, ev: evSeq, npcs: new Map(), send };
    // A client id names one replica's transaction sequence; a second replica with the same id would have its
    // transactions acknowledged as duplicates and silently dropped.
    if (watchers.has(w.client)) throw new CityError(Code.ALREADY_EXISTS, `RepoTown: client ${w.client} is already connected`);
    syncWorld();
    client(w.client); watchers.set(w.client, w);
    w.credit--;
    try { send(delta(w, snapshot())); } catch (err) { remove(w); throw err; }
    return {
      ack(n = 1) { w.credit = Math.min(WINDOW, w.credit + n); },
      close() { remove(w); },
    };
  }

  const servers = new Set();
  const server = {
    get world() { return world; },
    get model() { return world.model; },
    get revision() { syncWorld(); return revision; },
    get game() { return game; },
    get interval() { return interval; },
    get watchers() { return watchers.size; },
    /** The authoritative repository state as plain data. */
    data() { syncWorld(); return clone(dataOf(entries())); },
    checkpoint() {
      if (intelligence || replay) throw new Error("Cannot checkpoint externally driven server");
      if (cardGames?.hasMatches()) throw new Error("Cannot checkpoint separate card matches");
      syncWorld();
      return checkpoint("server/1", configuration, { unit: "frame", position: world.frame },
        { town: world.checkpoint(), rows: [...rows], clients: [...clients], events, ord, paused },
        { commands: revision, observations: evSeq });
    },
    assessmentMetrics() { return intelligence?.metrics?.() ?? null; },
    transact, watch, flush, cardGames,
    step() { if (!paused) { world.step(); intelligence?.refresh(); } return server; },
    advance(seconds) {
      if (paused) return world.alpha;
      const alpha = world.advance(seconds);
      intelligence?.refresh();
      return alpha;
    },
    pause(value = true) { paused = !!value; return server; },
    /** Runs the fixed-timestep loop on timers and flushes deltas at options.rate (as a Web Worker server does). */
    start() {
      if (timer) return server;
      const period = interval * 1000;
      let last = now(), next = last + period;
      timer = setInterval(() => {
        const t = now();
        server.advance((t - last) / 1000 * GAME_SECONDS_PER_SECOND); last = t;
        if (t >= next) {
          // Stay on the snapshot clock even when a tick is late, without replaying missed broadcasts.
          next += (1 + Math.floor((t - next) / period)) * period;
          flushTimed();
        }
      }, Math.min(game.step * 1000, period));
      return server;
    },
    stop() { clearInterval(timer); clearTimeout(soon); timer = soon = null; return server; },
    /**
     * Serves the City gRPC service (Transact, Watch) on one client endpoint; returns { close() }. options.clientId
     * binds the endpoint to an id its transport authenticated (a room participant): requests with another id fail
     * with PERMISSION_DENIED. close(quiet) ends its calls, without telling the client when quiet.
     */
    serve(endpoint, options = {}) {
      const bound = options.clientId == null ? null : clientIdOf(options.clientId);
      const actions = new Map(Object.entries(structuredClone(options.portfolioActions ?? {})));
      const as = request => {
        if (!bound) return request;
        if (request?.clientId !== undefined && request.clientId !== bound) throw new CityError(Code.PERMISSION_DENIED, `RepoTown: this connection is client ${bound}`);
        return { ...request, clientId: bound };
      };
      const rpc = rpcServe(endpoint, {
        ...cardGames?.methods,
        ...(options.subscribeGame && gameMethods(options.subscribeGame, as)),
        [`/${SERVICE}/Transact`]: { handler(request) {
          if (replay) throw replayDenied();
          return transact(as(request));
        } },
        [`/${SERVICE}/PortfolioAction`]: { handler(request) {
          if (replay) throw replayDenied();
          const { name, events } = as(request);
          const simulation = world.portfolio;
          if (!bound || !simulation || !actions.has(name))
            throw new CityError(Code.PERMISSION_DENIED, "RepoTown: portfolio action not granted");
          if (events !== simulation.eventCount)
            throw new CityError(Code.ABORTED, "RepoTown: portfolio changed");
          simulation.command(actions.get(name));
          return { events: simulation.eventCount };
        } },
        [`/${SERVICE}/Watch`]: {
          stream: true,
          handler(request, ctx) {
            const handle = subscribe(as(request), d => ctx.stream.send(d));
            ctx.onCancel(() => handle.close());
            ctx.stream.onAck = n => handle.ack(n);
          },
        },
      });
      servers.add(rpc);
      return { close(quiet) { servers.delete(rpc); rpc.close(quiet); } };
    },
    close() { server.stop(); cardGames?.close(); intelligence?.cancel(); intelligence?.close?.(); world.disposeProduction(); for (const s of servers) s.close(); servers.clear(); watchers.clear(); clients.clear(); tombstones.clear(); },
  };
  return server;
}

export { createServer, SERVICE, METHODS };
