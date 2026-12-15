import { closeSync, openSync, unlinkSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { MAX_FLOWS, MAX_PEOPLE } from "../src/engine/catalog.js";
import { MAX_TIMELINE } from "../src/engine/issues.js";
import { replayTransition } from "../src/engine/playbooks/manifest.js";
import { applyOps, dataOf, rowsOf, same, splitRows } from "../src/engine/net/store.js";
import { parseRepo } from "../src/engine/github.js";
import { startPreview } from "../src/runtime/serve.mjs";
import { ghRunner } from "../src/server/real.mjs";
import { instant, itemReader, mineRepository, readTasks, replayReads } from "./replay-github.mjs";

const usage = `npm run replay -- mine --since DATE --until DATE -o FILE.sqlite OWNER/REPO ...
npm run replay -- serve FILE.sqlite [--rate EVENTS_PER_SECOND] [--from DATE]`;

// Keep all digests for later patches, but fit the working set on a City map. Rehydrate
// an evicted row when it is touched again, along with links whose ends are back in view.
function projection(initial) {
  const rows = new Map(initial), buildings = new Set(), people = new Set(), flows = new Set(), ids = new Map();
  // Map order determines stack floors. A touch refreshes recency, not document order.
  const order = new Set();
  let visible = new Map();
  function touch(key) {
    if (!key?.includes("/")) return;
    const set = key.startsWith("people/") ? people : key.startsWith("flows/") ? flows : buildings;
    set.delete(key);
    const row = rows.get(key);
    if (!row) { order.delete(key); return; }
    if (set === buildings) ids.set(row.id, key);
    set.add(key);
    order.add(key);
    const limit = set === people ? MAX_PEOPLE : set === flows ? MAX_FLOWS : 500;
    if (set.size > limit) {
      const oldest = set.values().next().value;
      set.delete(oldest);
      order.delete(oldest);
    }
  }
  for (const key of rows.keys()) touch(key);

  function resident(actor) {
    if (!actor) return;
    const key = `people/${actor}`;
    if (!rows.has(key)) rows.set(key, { id: actor, avatar: actor.split("-")[0], label: `Developer ${actor.slice(-6)}` });
    touch(key);
  }
  function update({ ops, at, actor, target, text }) {
    const { writes } = applyOps(key => ({ value: rows.get(key) }), ops, { replay: true });
    for (const [key, value] of writes) {
      if (value === null) rows.delete(key);
      else rows.set(key, value);
      touch(key);
    }
    resident(actor);
    const item = ids.get(target);
    touch(item);
    const event = { time: new Date(at).toISOString(), text: actor ? `${actor.slice(-6)}: ${text}` : text };
    rows.set("events", [...rows.get("events").slice(-11), event]);
    if (item && rows.has(item) && /^(issues|pulls)\//.test(item)) {
      const row = rows.get(item);
      rows.set(item, { ...row, timeline: [...(row.timeline ?? []).slice(1 - MAX_TIMELINE), event] });
    }
  }

  function snapshot() {
    const next = new Map(["repo", "branch", "events"].map(key => [key, rows.get(key)]));
    const shown = id => id === "branch" || buildings.has(ids.get(id));
    for (const key of order) {
      let row = rows.get(key);
      if (flows.has(key) && !(shown(row.from) && shown(row.to))) continue;
      for (const field of ["for", "feature", "closes"]) {
        if (row[field] && !shown(row[field])) row = { ...row, [field]: null };
      }
      if (row.items) row = { ...row, items: row.items.filter(item => shown(item.target)) };
      next.set(key, row);
    }
    return next;
  }
  function changes(previous) {
    const next = snapshot(), ops = [];
    for (const [key, value] of next) {
      const old = previous.get(key);
      if (old !== value && !same(old, value)) ops.push({ op: "put", key, value });
    }
    for (const key of previous.keys()) if (!next.has(key)) ops.push({ op: "delete", key });
    visible = next;
    return ops;
  }
  return {
    update,
    save() {
      // Map insertion order alone loses LRU touches at the boundary.
      const recent = new Set([...buildings, ...people, ...flows]);
      return [...[...rows].filter(([key]) => !recent.has(key)), ...[...recent].map(key => [key, rows.get(key)])];
    },
    start() { visible = snapshot(); return dataOf(visible); },
    nudge(event) {
      const { actor, target, text, ops } = event;
      if (!actor) return null;
      const key = ids.get(target), current = rows.get(key);
      const intent = ops.find(op => op.key.endsWith(`/${target}`))?.value;
      if (current && intent?.state) {
        const kind = key.startsWith("issues/") ? "issue" : key.startsWith("pulls/") ? "pull" : null;
        event.action = replayTransition(kind, current.state, intent.state) ?? "";
      }
      if (!event.action) return null;
      resident(actor);
      touch(key);
      return [...changes(visible), { op: "emit", type: "replay:nudge", detail: { actor, target, action: event.action, text, intent } }];
    },
    transaction(event, actual) {
      update(event);
      // Reconcile against what the NPC actually did, including incidental edits
      // and newly created rows, not just the fields touched in the log.
      const ops = changes(actual ? splitRows(actual, { replay: true }) : visible);
      const { at, actor, target, action, text } = event;
      return [...ops, { op: "emit", type: "replay:activity", detail: { at, actor, target, action, text } }];
    },
  };
}

export async function mine(file, names, since, until, { run = ghRunner(), warn = console.warn, wait = undefined } = {}) {
  const repositories = [...new Set(names.map(name => parseRepo(name).toLowerCase()))];
  if (!file || !repositories.length || !Number.isSafeInteger(since) || !Number.isSafeInteger(until) || since >= until) throw Error(usage);
  closeSync(openSync(file, "wx", 0o600));
  let db, count = 0, committed = false;
  try {
    db = new DatabaseSync(file);
    db.exec(`BEGIN;
      CREATE TABLE replay (version INTEGER, since INTEGER, until INTEGER);
      CREATE TABLE towns (id INTEGER PRIMARY KEY, baseline BLOB NOT NULL);
      CREATE TABLE activity (at INTEGER, seq INTEGER, town INTEGER, actor TEXT, target TEXT, action TEXT, text TEXT, ops TEXT,
        PRIMARY KEY(at, seq)) WITHOUT ROWID;`);
    db.prepare("INSERT INTO replay VALUES (1, ?, ?)").run(since, until);
    const insert = db.prepare("INSERT INTO activity VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    const read = replayReads(run, warn, wait);
    const tasks = await readTasks(read, warn);
    for (const [town, name] of repositories.entries()) {
      const { data, events } = await mineRepository(name, since, until, { run: read, warn, tasks });
      const state = projection(rowsOf(data, { replay: true }));
      for (const event of events) {
        if (event.at < since) state.update(event);
        else insert.run(event.at, ++count, town, event.actor, event.target, event.action, event.text, JSON.stringify(event.ops));
      }
      db.prepare("INSERT INTO towns VALUES (?, ?)").run(town, deflateRawSync(JSON.stringify(state.save())));
    }
    db.exec("COMMIT");
    committed = true;
    return count;
  } finally {
    db?.close();
    if (!committed) unlinkSync(file);
  }
}

// Track local density on a log scale: a weekend must not set the pace for the
// next burst. Keep relative rhythm near the target, with a floor even for ties.
export function warp(rate) {
  if (!Number.isFinite(rate) || rate < 0.1 || rate > 20) throw Error("--rate must be between 0.1 and 20");
  let mean;
  return gap => {
    const scale = Math.log1p(gap);
    mean = mean == null ? scale : mean * 0.75 + scale * 0.25;
    return 1000 / rate * Math.max(0.5, Math.min(2, Math.exp((scale - mean) / 4)));
  };
}

/** @param {string} file @param {{rate?: number, from?: number, run?: ReturnType<typeof ghRunner>}} [options] */
export async function serve(file, { rate = 1, from, run = ghRunner() } = {}) {
  const delay = warp(rate);
  const resolveItem = itemReader(run);
  const db = new DatabaseSync(file, { readOnly: true });
  const towns = new Map();
  let timer, closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    for (const { preview } of towns.values()) preview?.server.close();
    db.close();
  };
  try {
    const meta = db.prepare("SELECT * FROM replay").get();
    if (meta?.version !== 1 || typeof meta.since !== "number" || typeof meta.until !== "number") throw Error("Unsupported replay database");
    from ??= meta.since;
    if (!(from >= meta.since && from <= meta.until)) throw Error("--from is outside the recorded window");
    for (const { id, baseline } of db.prepare("SELECT * FROM towns ORDER BY id").iterate()) {
      if (!(baseline instanceof Uint8Array)) throw Error("Invalid replay baseline");
      towns.set(id, { state: projection(JSON.parse(inflateRawSync(baseline).toString())) });
    }
    if (!towns.size) throw Error("Replay has no towns");
    const decode = row => ({ ...row, ops: JSON.parse(row.ops) });
    for (const row of db.prepare("SELECT * FROM activity WHERE at < ? ORDER BY at, seq").iterate(from)) {
      towns.get(row.town).state.update(decode(row));
    }
    for (const town of towns.values()) {
      town.preview = await startPreview({ port: 0, resolveReplayItem: resolveItem,
        multiplayer: { host: "127.0.0.1", port: 0, replay: town.state.start() } });
      town.city = town.preview.multiplayer.city;
    }
    const cursor = db.prepare("SELECT * FROM activity WHERE at >= ? ORDER BY at, seq").iterate(from);
    let next = cursor.next(), seq = 0, count = 0, pending;
    function begin() {
      if (next.done || pending) return;
      const event = decode(next.value), { city, state } = towns.get(event.town);
      const nudge = state.nudge(event);
      pending = { event, city, state, nudged: !!nudge };
      if (nudge) {
        city.transact({ clientId: "replay", seq: ++seq, ops: nudge });
        city.step().flush();
      }
    }
    const step = () => {
      if (next.done) return null;
      begin();
      const { event, city, state, nudged } = pending;
      city.transact({ clientId: "replay", seq: ++seq, ops: state.transaction(event, nudged && city.data()) });
      pending = null;
      count++;
      next = cursor.next();
      return next.done ? null : delay(Number(next.value.at) - event.at);
    };
    async function play() {
      return new Promise((resolve, reject) => {
        function tick() {
          try {
            if (![...towns.values()].some(t => t.city.watchers)) {
              timer = setTimeout(tick, 100);
              return;
            }
            if (!pending) {
              begin();
              if (pending?.nudged) { timer = setTimeout(tick, 1000 / rate); return; }
            }
            const wait = step();
            if (wait == null) resolve(count);
            else {
              begin();
              timer = setTimeout(tick, wait);
            }
          } catch (error) { reject(error); }
        }
        tick();
      });
    }
    return { towns, begin, step, play, close };
  } catch (error) {
    close();
    throw error;
  }
}

async function main(argv) {
  const [command, ...args] = argv;
  if (["--help", "-h"].includes(command)) return console.log(usage);
  if (command === "mine") {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
      since: { type: "string" }, until: { type: "string" }, output: { type: "string", short: "o" },
    } });
    if (!values.since || !values.until) throw Error(usage);
    const count = await mine(values.output, positionals, instant(values.since), instant(values.until));
    console.log(`Recorded ${count} transactions in ${values.output}`);
  } else if (command === "serve") {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
      rate: { type: "string" }, from: { type: "string" },
    } });
    if (positionals.length !== 1) throw Error(usage);
    const session = await serve(positionals[0], { rate: Number(values.rate ?? 1), from: values.from === undefined ? undefined : instant(values.from) });
    process.once("SIGINT", session.close);
    process.once("SIGTERM", session.close);
    try {
      for (const { preview, city } of session.towns.values()) console.log(`${city.model.name}: ${preview.play}`);
      console.log("Open a link to start the shared clock. Ctrl+C to stop.");
      console.log(`Replay complete: ${await session.play()} transactions. Final towns remain available.`);
    } catch (error) {
      session.close();
      throw error;
    }
  } else throw Error(usage);
}

if (import.meta.main) main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
