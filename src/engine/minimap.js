// The HUD minimap: a flat, north-up plan of the whole city that draws one data layer over the street grid and the
// river, outlines what the main view shows and recentres the camera on a click or drag. Layers use picker results
// or SQL queries (query.js). Rows identify a building or person and supply a status or numeric reading.
import { fail, clamp, isObject } from "./util.js";
import { PITCH, roadAt, keyOf } from "./layout.js";
import { mix, hex } from "./render/style.js";
import { packColor, grayscale, WATER } from "./render/mesh.js";
import { INK, contrast, defineScale, scaleColor, scales, tones as TONES } from "./render/palette.js";
import { districtColor } from "./render/lots.js";
import { compile, table, rows } from "./query.js";
import { keyLabel } from "./dom.js";
import { shortcuts } from "./ui/shortcuts.js";
import { createEcosystemMap } from "./ui/ecosystem-map.js";
import { HALL, SIGNS } from "./catalog.js";
import { signOf } from "./render/atlas.js";

// The database's tables: every building, every person, and the buildings of one kind.
const KIND_TABLES = { halls: "hall", features: "feature", issues: "issue", pulls: "pull", runs: "run", agents: "agent", dependencies: "dependency", scans: "scan", advisories: "advisory", queues: "queue", deployments: "deployment", releases: "release", memories: "memory", banks: "bank", playbooks: "playbook" };
export const PIPELINE_TABLES = ["pipeline", "pipelineItems", "decisions"];
export const AI_TABLES = ["aiResidents", "aiTimeline", "aiEconomy"];
export const ADOPTION_TABLES = ["adoption", "adoptionHistory", "adoptionCohorts", "adoptionCapabilities", "adoptionReports"];
export const ARCHITECTURE_TABLES = ["architecture", "architectureHistory"];
export const OTEL_TABLES = ["otelResources", "otelMetrics", "otelHistograms", "otelSpans", "otelLogs", "otelLinks", "otelExemplars",
  "otelKnowledge", "otelHealth", "otelCollector", "otelCost", "otelAlerts", "otelDeployments", "otelServices"];
export const TABLES = ["entities", "people", "repairs", "production", "engineers", "telemetry", "incidents", "alerts", "ecosystem", "provenance",
  ...PIPELINE_TABLES, ...AI_TABLES, ...ADOPTION_TABLES, ...ARCHITECTURE_TABLES, ...OTEL_TABLES, ...Object.keys(KIND_TABLES)];
// Common statuses (GitHub's, in any case) and the tone that draws them; a layer's tones override these.
const STATUS_TONES = {
  success: "ok", passing: "ok", healthy: "ok", shipped: "done", merged: "done", completed: "done", closed: "done",
  failure: "fail", failed: "fail", error: "fail", alert: "fail", conflict: "fail",
  running: "run", in_progress: "run", pending: "run", building: "run", writing: "run",
  open: "open", draft: "idle", queued: "idle", cancelled: "idle", planned: "idle",
  outdated: "warn", blocked: "warn", stored: "info",
};
const toneOf = (status, tones) => {
  if (status == null) return "idle";
  const s = String(status);
  if (tones && Object.hasOwn(tones, s)) return tones[s];
  if (TONES.includes(s)) return s;
  const key = s.toLowerCase();
  return Object.hasOwn(STATUS_TONES, key) ? STATUS_TONES[key] : "idle";
};
const REFRESH = 300;

function rowColor(def, row, theme) {
  return def.palette ? scaleColor(def.palette, row.value) : theme[toneOf(row.status, def.tones)];
}

function layerRows(def, db) {
  const data = rows(def.compiled, db);
  if (!def.palette) return data;
  if (data.some(row => row.value != null && !Number.isFinite(row.value))) throw new TypeError("palette requires numeric value rows");
  return data.filter(row => row.value != null);
}

/** Only manifests supply a picker validator and can request a list. */
function defineLayer(def, where, checkPicker = null) {
  if (!isObject(def)) fail(`${where} must be { name, query } or false`);
  for (const k of Object.keys(def)) if (!["name", "hint", "query", "tones", "empty", "town", "palette", "legend"].includes(k) && !(checkPicker && (k === "picker" || k === "list"))) fail(`${where}: unknown field ${k}`);
  if (typeof def.name !== "string" || !def.name.trim() || def.name.length > 24) fail(`${where}.name must be a non-empty string of at most 24 characters`);
  for (const k of ["hint", "empty", "legend"]) if (def[k] != null && (typeof def[k] !== "string" || def[k].length > 120)) fail(`${where}.${k} must be a string of at most 120 characters`);
  if (def.tones != null) {
    if (!isObject(def.tones)) fail(`${where}.tones must map statuses to tones`);
    for (const [k, v] of Object.entries(def.tones)) if (!TONES.includes(v)) fail(`${where}.tones.${k} must be one of ${TONES.join(", ")}`);
  }
  const town = { tint: 0.35, dim: 0.35, levels: {}, ...def.town };
  if (def.town !== undefined && !isObject(def.town)) fail(`${where}.town must be an object`);
  for (const key of Object.keys(town)) if (!["tint", "dim", "levels"].includes(key)) fail(`${where}.town: unknown field ${key}`);
  if (!isObject(town.levels)) fail(`${where}.town.levels must map statuses to numbers`);
  const unit = (key, value) => {
    if (!Number.isFinite(value) || value < 0 || value > 1) fail(`${where}.town.${key} must be between 0 and 1`);
  };
  unit("tint", town.tint);
  unit("dim", town.dim);
  for (const [key, value] of Object.entries(town.levels)) unit(`levels.${key}`, value);
  town.levels = { ...town.levels };
  const layer = { where, name: def.name.trim(), hint: def.hint ?? "", legend: def.legend, tones: def.tones ? { ...def.tones } : null, empty: def.empty ?? "Nothing to show", town };
  if (def.palette !== undefined) {
    if (def.picker || def.tones || Object.keys(town.levels).length) fail(`${where}.palette: use a numeric query without status tones or levels`);
    layer.palette = defineScale(def.palette, `${where}.palette`);
  }
  if (checkPicker && def.picker) {
    checkPicker(def.picker);
    return { ...layer, picker: def.picker };
  }
  let compiled;
  try { compiled = compile(def.query, { tables: TABLES }); } catch (error) { fail(`${where}.query: ${error.message}`); }
  const column = def.palette ? "value" : "status";
  for (const s of compiled.selects) {
    if (s.aggregate) fail(`${where}.query: aggregate queries cannot identify map items`);
    if (!s.columns.includes(column)) fail(`${where}.query: select a ${column} column from ${s.table}`);
  }
  return { ...layer, query: def.query, compiled, list: def.list === true };
}

const HIT = 7;
// The map is always drawn on Primer's darkest canvas, in both themes, with data lifted to high contrast over it.
const WHITE = [1, 1, 1];
// Brightens a theme colour to full intensity, keeping its hue and saturation, then lifts it towards white until it
// reaches at least 7:1 against the map.
function bright(c) {
  const top = Math.max(c[0], c[1], c[2], 1e-3), vivid = c.slice(0, 3).map(v => v / top);
  let t = 0, out = vivid;
  while (contrast(out, INK) < 7 && t < 1) { t += 0.05; out = mix(vivid, WHITE, t); }
  return out;
}

const severity = n => !n ? null : n < 10 ? "Low" : n < 30 ? "Medium" : "High";
const reading = row => [row.status, row.value].filter(v => v != null && v !== "").join(" · ");

export function drawNetwork(ctx, links, position, color, radius = 0, directed = false) {
  for (const [from, to] of links) {
    const a = position(from), b = position(to), tone = color(from);
    if (!a || !b || !tone) continue;
    const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy);
    if (distance <= 2 * radius) continue;
    const gap = radius / distance;
    ctx.beginPath(); ctx.moveTo(a.x + dx * gap, a.y + dy * gap); ctx.lineTo(b.x - dx * gap, b.y - dy * gap);
    if (directed && distance > 2 * radius + 12) {
      const x = b.x - dx * (radius + 6) / distance, y = b.y - dy * (radius + 6) / distance;
      ctx.moveTo(x - (dx * 5 + dy * 3) / distance, y - (dy * 5 - dx * 3) / distance);
      ctx.lineTo(x, y);
      ctx.lineTo(x - (dx * 5 - dy * 3) / distance, y - (dy * 5 + dx * 3) / distance);
    }
    ctx.strokeStyle = hex(INK); ctx.lineWidth = 3.5; ctx.stroke();
    ctx.strokeStyle = tone; ctx.lineWidth = 1.5; ctx.stroke();
  }
}

export function buildingTone(e) {
  const s = e.kind === "pull" && e.checks && (e.state === "open" || e.state === "draft") ? e.checks : e.state;
  if (e.kind === "issue" || e.kind === "deployment" || e.kind === "release" || e.kind === "scan" || e.kind === "advisory" || e.kind === "playbook" || e.kind === "meeting" || e.kind === "soc2") return SIGNS[signOf(e)]?.[1] ?? "idle";
  if (s === "closed") return "fail";
  if (e.kind === "feature") return { planned: "idle", building: "run", blocked: "warn", shipped: "done" }[s];
  if (e.kind === "dependency") return { healthy: "ok", outdated: "warn", alert: "fail" }[s];
  if (e.kind === "memory") return { empty: "idle", stored: "info", writing: "run" }[s];
  if (e.kind === "bank") return SIGNS[`bank:${s}`][1];
  return { success: "ok", merged: "done", failure: "fail", running: "run", queued: "idle", pending: "idle", cancelled: "idle", idle: "idle", open: "open", draft: "idle" }[s] || "idle";
}
export const failing = e => e.state === "failure" || (e.kind === "pull" && e.checks === "failure" && e.state !== "merged" && e.state !== "closed");
// Feature floors contribute to the feature's health, not a separate building reading.
const healthOf = e => e.kind === "feature" ? e.stack?.health ?? null : e.kind === "pull" && !e.stack?.feature ? e.health ?? null : null;

export const STOCK_FIELDS = ["open", "agentDrafts", "agentUnreviewed", "humanSeats", "humanClaims", "ciQueued", "ciRunning",
  "requests", "entries", "building", "green", "batches", "deployBatches", "deployRequests", "emergency", "available", "reserved", "paid", "expired"];
const limitFields = ["slots", "buildConcurrency", "minMerge", "maxMerge", "k", "fillDeadline", "missing"];
const scalar = value => typeof value === "string" || typeof value === "boolean" || Number.isFinite(value) ? value : null;
const fields = (source, keys) => Object.fromEntries(keys.map(key => [key, scalar(source?.[key])]));

// One projection for local SQL and the analytics worker. Keep the exact gauges
// separate from the capped detail lists, and omit arbitrary event payloads.
export function pipelineRows(sample) {
  if (!sample) return { pipeline: [], pipelineItems: [], decisions: [] };
  const { stock, limits, at } = sample;
  const { slots } = limits;
  const pipeline = [{ id: HALL, ...fields(sample, ["at", "serial", "productionAt", "limited", "evicted", "firstSeq", "lastSeq"]),
    ...fields(stock, STOCK_FIELDS), ...fields(limits, limitFields),
    runnerPressure: slots > 0 && stock.ciRunning != null ? stock.ciRunning * 100 / slots : null,
    omittedItems: sample.omitted?.items ?? 0, omittedRuns: sample.omitted?.runs ?? 0,
    omittedGroups: sample.omitted?.groups ?? 0, omittedRows: sample.omitted?.rows ?? 0 }];
  const pipelineItems = sample.items.map(item => {
    const { votes, humanGoal, opened } = item;
    const humanSeats = humanGoal == null || votes == null ? null : Math.max(0, humanGoal - votes);
    return { ...fields(item, ["id", "repo", "episode", "head", "opened", "route", "humanGoal", "votes", "checks", "stage", "reason", "owner", "position"]),
      title: [item.repo, item.id, item.reason].filter(Boolean).join(" · "), age: opened == null ? null : at - opened,
      waits: item.waits?.join(", ") ?? null, blocked: item.stage === "blocked" || !!item.waits?.length,
      humanSeats, reviewPressure: humanGoal > 0 && humanSeats != null ? humanSeats * 100 / humanGoal : null };
  });
  const decisions = sample.rows.map(row => {
    const result = { ...fields(row, ["seq", "at", "kind", "target", "actor", "rule", "episode", "head", "cause", "outcome"]),
      id: scalar(row.target) ?? HALL, ...fields(row.gate, ["reason", "metric", "numerator", "denominator", "abovePercent"]) };
    for (const key of STOCK_FIELDS) {
      const change = row.delta?.[key] ?? 0;
      result[`delta${key[0].toUpperCase()}${key.slice(1)}`] = row.reset || row.before?.[key] == null ? null : change;
    }
    return result;
  });
  return { pipeline, pipelineItems, decisions };
}

// Keep individual observations and offer histories in the local inspector, not in every worker update.
export function aiTrustRows(sample) {
  if (!sample) return { aiResidents: [], aiTimeline: [], aiEconomy: [] };
  const aiResidents = sample.residents.map(person => ({
    ...fields(person, ["id", "team", "trust", "distrust", "opportunities", "delegations", "verified"]),
    usage: person.opportunities ? person.delegations / person.opportunities : null,
  }));
  const aiTimeline = sample.timeline.map(row => ({ id: HALL,
    ...fields(row, ["time", "active", "delegationRate", "verificationRate", "trust", "distrust", "failures", "escaped", "backlog"]) }));
  const aiEconomy = [
    ["tokens", "AI tokens", "tokens"], ["verificationPayroll", "Verification payroll"], ["reworkPayroll", "Rework cost"],
    ["humanMinutes", "Human implementation", "min"], ["value", "Delivered value"], ["debt", "Technical debt", "min"],
    ["incidentCost", "Modeled incident cost"], ["net", "Net benefit"],
  ].map(([metric, label, unit = "coins"]) => ({ id: HALL, metric, label, value: scalar(sample.economy[metric]), unit }));
  return { aiResidents, aiTimeline, aiEconomy };
}

export function openReports(sample, model) {
  const adoptionReports = [];
  for (const report of sample.reports) {
    for (const id of [report.id, report.pull]) {
      const item = model.byId.get(id);
      if (item?.state !== "open") continue;
      adoptionReports.push({ id, title: item.label, kind: item.kind, ref: item.ref ?? null,
        owner: report.owner, capability: report.capability, effect: report.effect, duplicate: report.duplicate });
    }
  }
  return adoptionReports;
}

// Population aggregates belong to town hall. Only open work has its own city lot.
export function adoptionRows(sample, model) {
  if (!sample) return { adoption: [], adoptionHistory: [], adoptionCohorts: [], adoptionCapabilities: [], adoptionReports: [] };
  return {
    adoption: [{ id: HALL, ...fields(sample.metrics, Object.keys(sample.metrics)), ...fields(sample, ["priority", "cadenceDays"]) }],
    adoptionHistory: sample.history.map(row => ({ id: HALL,
      ...fields(row, ["day", "active", "satisfaction", "reports", "retention", "churn", "pressure", "releases"]) })),
    adoptionCohorts: sample.cohorts.map(row => ({ id: HALL, cohort: row.id,
      ...fields(row, ["active", "trial", "potential", "dormant", "former", "satisfaction", "retention", "need"]) })),
    adoptionCapabilities: sample.capabilities.map(row => ({ id: HALL, capability: row.id,
      ...fields(row, ["availability", "unmet", "usage"]) })),
    adoptionReports: openReports(sample, model),
  };
}

export function architectureRows(sample) {
  return { architecture: sample ? [{ id: HALL, ...sample.summary }] : [], architectureHistory: sample?.history ?? [] };
}

// Preserve the signal key separately: RepoTown SQL uses `id` to locate a lot.
export function otelRows(p, model) {
  const o = p?.otel;
  if (!o) return Object.fromEntries(OTEL_TABLES.map(key => [key, []]));
  const airport = model.entities.find(e => e.kind === "deployment")?.id ?? HALL;
  const station = model.entities.find(e => e.kind === "observatory");
  const services = new Map(o.resources.map(row => [row.service, row.entity]));
  services.set("airport", airport);
  for (const name of Object.keys(o.policy.services)) if (!services.has(name)) services.set(name, name);
  for (const e of model.entities) {
    if (services.size >= 256) break;
    if (["run", "agent"].includes(e.kind)) services.set(e.id, e.id);
  }
  const lot = row => [row.entity, services.get(row.service), row.service].find(id => model.byId.has(id)) ?? airport;
  const project = (rows, location = null) => rows.map(row => ({
    ...Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined)),
    // SQL identifiers cannot contain the dots in GenAI semantic convention keys.
    ...(row.scope === "repotown.agents" && row.attributes && Object.fromEntries(Object.entries(row.attributes)
      .filter(([key]) => key.startsWith("gen_ai.")).map(([key, value]) => [key.replaceAll(".", "_"), value]))),
    recordId: row.id ?? null, id: location ?? lot(row),
  }));
  const latest = new Map();
  for (const row of o.metrics) {
    const last = latest.get(row.service);
    if (!last || last.at < row.at) latest.set(row.service, { at: row.at, requests: 0, failed: 0, complete: true });
    const value = latest.get(row.service);
    if (value.at !== row.at) continue;
    value.requests += row.requests;
    value.failed += row.failed;
    value.complete &&= row.complete;
  }
  const freshness = (o.policy.resolution + p.config.delay) / 4;
  const recent = o.spans.filter(s => p.at - s.at < freshness);
  const broken = new Set(recent.filter(s => s.broken).map(s => s.service));
  const sampled = new Set(recent.map(s => s.service));
  const otelServices = [...services.keys()].map(service => {
    const metric = latest.get(service);
    const signals = o.policy.services[service] ?? {};
    const covered = ["traces", "logs", "metrics"].some(k => signals[k] ?? o.policy[k]);
    const current = covered && !o.collector.offline && metric?.complete && metric.requests && p.at - metric.at < freshness;
    const status = !covered ? "Uninstrumented" : o.collector.offline ? "Offline" :
      broken.has(service) ? "Context lost" : !current ? sampled.has(service) ? "Sampled" : "Unknown" :
      metric.failed ? "Errors" : "Observed";
    return { id: lot({ service }), title: service, service, status, at: metric?.at ?? null,
      complete: metric?.complete ?? false, requests: current ? metric.requests : null, failed: current ? metric.failed : null };
  });
  const otelDeployments = p.history.map(({ at, kind, status, version, pulls }) =>
    ({ id: airport, at, kind, status, version, pulls: pulls ?? [] }));
  const status = o.collector.offline ? "Offline" : o.collector.queued > o.policy.capacity * o.policy.replicas ? "Congested" :
    o.collector.stale ? "Stale" : "Collecting";
  return {
    otelServices, otelDeployments,
    otelHistograms: project(o.metrics.flatMap(({ id, service, version, cohort, at, start, durationMs, complete }) =>
      Object.entries(durationMs).map(([ms, count]) => ({ id, service, version, cohort, at, start, ms: Number(ms), count, complete }))).slice(-4096)),
    otelResources: project(o.resources), otelMetrics: project(o.metrics), otelSpans: project(o.spans),
    otelLogs: project(o.logs), otelLinks: project(o.links), otelExemplars: project(o.exemplars),
    otelKnowledge: project(o.knowledge), otelAlerts: project(p.alerts), otelHealth: project(o.healthHistory, station?.id),
    otelCollector: project([{ ...o.collector, title: station?.label, status }], station?.id), otelCost: project([o.cost], station?.id),
  };
}

export function provenanceRows(graph) {
  const rows = graph?.investigation?.observe() ?? [];
  return rows.slice(-512).map(({ id, at, observedAt, type, repo, actor, subject, parents }) => ({
    id: HALL, eventId: id, minute: at, observedAt, type, repo: repo ?? "", actor: actor ?? "", subject: subject ?? "",
    causes: parents.join(", "),
  }));
}

// Bars use the same city tables even when the minimap is disabled.
export function createCityDatabase(host) {
  return function database(attentionRules, reasons = null) {
    const production = host.production?.();
    const { entities, people, engineers } = cityRows(host.model(), host.people(), attentionRules, reasons, production);
    if (host.flow) for (const row of people) Object.assign(row, host.flow(row.id));
    if (host.delivery) for (const row of entities) if (row.kind === "hall") Object.assign(row, host.delivery());
    const factories = host.economy?.()?.factories;
    if (factories) for (const row of entities) {
      const stats = row.kind === "agent" && factories[row.id]?.adoption;
      if (!stats) continue;
      Object.assign(row, stats, {
        deliveryStatus: stats.pending ? "Pending" : stats.unknown ? "Unknown" : "Decided",
        adoptionPercent: stats.rate == null ? null : Math.round(stats.rate * 100),
      });
    }
    // Service rows resolve to the airport lot; preserve the incident's own identifier separately.
    const airport = production && entities.find(e => e.kind === "deployment");
    const site = airport && { id: airport.id, title: airport.title };
    const root = {
      entities: args => table(entities, args), people: args => table(people, args),
      repairs: args => table(repairRows(host.repairs?.() ?? []), args),
      ecosystem: args => table(host.ecosystem ? [{ id: HALL, ...host.ecosystem.metrics() }] : [], args),
      provenance: args => table(provenanceRows(host.ecosystem), args),
      engineers: args => table(people.filter(p => engineers.has(p.id)), args),
      production: args => table(site ? [{ ...site, health: production.health ?? "unknown", weather: production.weather,
        version: production.version.id,
        owner: production.owner, remainingHours: production.remainingHours, budget: production.budget,
        frozen: !!production.freeze, pending: production.pending.ordinary, incident: production.incident?.id,
        severity: production.incident?.severity, stage: production.incident?.stage,
        ...(!production.otel && { quality: production.version.quality, debt: production.version.debt,
        telemetry: production.telemetry, metrics: production.metrics, delivery: production.delivery,
        seed: production.seed, config: production.config, rotations: production.rotations, history: production.history,
        snapshots: production.healthHistory, freezes: production.freezes, decisions: production.decisions,
        queue: production.pending, deployed: production.version }) }] : [], args),
      telemetry: args => table(site && production.telemetry ? [{ ...site, ...production.telemetry }] : [], args),
      incidents: args => table(site ? production.incidents.map(i => ({ ...i, ...site, incident: i.id })) : [], args),
      alerts: args => table(site ? production.alerts.map(a => ({ ...a, ...site })) : [], args),
    };
    for (const [name, kind] of Object.entries(KIND_TABLES)) root[name] = args => table(entities.filter(e => e.kind === kind), args);
    const sample = host.pipeline?.();
    let delivery;
    for (const name of PIPELINE_TABLES) root[name] = args => table((delivery ??= pipelineRows(sample))[name], args);
    let trust;
    for (const name of AI_TABLES) root[name] = args => table((trust ??= aiTrustRows(host.aiTrust?.()))[name], args);
    let adoption;
    for (const name of ADOPTION_TABLES) root[name] = args => table((adoption ??= adoptionRows(host.adoption?.(), host.model()))[name], args);
    let software;
    for (const name of ARCHITECTURE_TABLES) root[name] = args => table((software ??= architectureRows(host.architecture?.()))[name], args);
    let signals;
    for (const name of OTEL_TABLES) root[name] = args => table((signals ??= otelRows(production, host.model()))[name], args);
    return root;
  };
}

// One denominator for the town, not a separate capacity budget per PR.
export function repairRows(input) {
  const capacity = input.reduce((max, row) => Math.max(max, row.capacityMinutes), 0);
  return input.map(({ defects: _hidden, ...row }) => {
    const { initialSize: size, initialQuality: quality, activeMinutes: effort, reviews, debtMinutes: debt } = row;
    return {
      ...row,
      sizeBand: size < 100 ? "<100" : size < 500 ? "100–499" : "500+",
      qualityBand: quality < 50 ? "<50" : quality < 75 ? "50–74" : quality < 90 ? "75–89" : "90–100",
      effortBand: !effort ? "0" : effort < 15 ? ">0–<15" : effort < 60 ? "15–<60" : effort < 240 ? "60–<240" : "240+",
      reviewBand: reviews < 4 ? String(reviews) : "4+",
      repairSource: row.agentMinutes ? row.humanMinutes ? "Both" : "Agent" : row.humanMinutes ? "Human" : "None",
      debtBand: !debt ? "None" : debt < 60 ? "<60" : "60+",
      humanCapacityPercent: capacity ? 100 * row.humanMinutes / capacity : null,
      mergesPerShift: capacity ? (row.state === "merged" ? 480 / capacity : 0) : null,
    };
  });
}

// gh-aw-adoption-v1 decisions for an agentic workflow's issue or pull request, read from GitHub state: a merged pull
// request or an issue closed as completed is adopted; a closed pull request or an issue closed as not planned is
// rejected; any other closed issue is unknown; open items await a decision.
export function adoptionOf(e) {
  if (!e.agentWorkflow) return null;
  if (e.kind === "pull") return e.state === "merged" ? "adopted" : e.state === "closed" ? "rejected" : "pending";
  if (e.state !== "closed") return "pending";
  return e.closeReason === "completed" ? "adopted" : e.closeReason === "not planned" ? "rejected" : "unknown";
}

export function cityRows(model, npcs, attentionRules, reasons = null, production = null) {
  const runtime = new Map(npcs.map(n => [n.id, n]));
  const engineers = new Map(production?.engineers.map(e => [e.id, { ...e, onCall: e.id === production.owner }]));
  function attentionFor(e, health) {
    const facts = {
      blocker: e.stack?.conflict && model.byId.get(e.stack.blockingPR)?.ref,
      failing: failing(e), conflict: e.stack?.conflict, blocked: e.stack?.blocked,
      alert: e.kind === "dependency" && e.state === "alert" || e.kind === "scan" && e.state === "open" ||
        e.kind === "advisory" && (e.state === "triage" || e.state === "draft"),
      outdated: e.kind === "dependency" && e.state === "outdated",
      poorHealth: health != null && health < 50, lowHealth: health != null && health < 75,
    };
    const rule = attentionRules?.find(r => (!r.kind || r.kind === e.kind) && facts[r.when]);
    if (!rule) return null;
    reasons?.set(e.id, rule.reason.replace(/\{(\w+)\}/g, (_, key) => String(key === "health" ? health : facts[key])));
    return rule.tone;
  }
  const entities = model.entities.map(e => {
    const health = healthOf(e);
    const busy = e.state === "running" || e.state === "building" || e.state === "writing" || (e.kind === "pull" && e.checks === "running" && (e.state === "open" || e.state === "draft"));
    const attention = attentionFor(e, health);
    const adoption = adoptionOf(e);
    return { ...e, title: e.label, tone: buildingTone(e) ?? "idle", busy, attention, health,
      debtLevel: severity(e.debt), interestLevel: severity(e.interest),
      ...(adoption && { adoption, agentWorkflowName: model.byId.get(e.agentWorkflow)?.label ?? e.agentWorkflow }) };
  });
  const people = model.people.map(p => {
    const n = runtime.get(p.id), busy = !!n?.busy, error = !!n?.error;
    return { ...engineers.get(p.id), id: p.id, kind: "person", label: p.label, title: p.label, avatar: p.avatar, url: "", busy, error, tone: error ? "fail" : busy ? "agent" : p.avatar === "mona" || p.avatar === "tusk" ? "info" : p.avatar === "ducky" ? "ok" : "agent" };
  });
  return { entities, people, engineers };
}

/**
 * Creates the minimap. host supplies the viewer's state and actions:
 * theme(), plan(), model(), picker(key), viewport() (the four ground corners the main view shows), at(e) (a building's
 * { x, z } or null), people() ([{ id, x, z, avatar, busy, error }]), selected(), tone(e) (a building's tone name),
 * district(kind), describe(e), center(x, z, animate), choose(id, event), hover(id, point), zoom(factor)
 * and changed(). options.layers adds layers by id or, with false, removes built-in ones.
 * @param {any} h
 * @param {any} on
 * @param {any} host
 * @param {{ layer?: string, open?: boolean, layers?: Record<string, any> }} [options]
 */
function createMinimap(h, on, host, { layer: wanted = "status", open = false, layers: custom } = {}) {
  const groups = new Map();
  let layers = new Map(), layer = wanted;
  let attention, attentionRules;
  const canvas = h("canvas", { class: "ccity-minimap-view", tabIndex: 0, role: "img", "aria-keyshortcuts": "Enter" });
  const enter = keyLabel("Enter", canvas.ownerDocument.defaultView);
  const caption = h("p", { class: "ccity-minimap-caption", "aria-live": "polite" });
  const legend = h("small", { class: "ccity-minimap-legend", hidden: true });
  const group = h("div", { class: "ccity-minimap-layers", role: "group", "aria-label": "Minimap layer" });
  const listButton = h("button", { type: "button", "data-control": "minimap.list", hidden: true, "aria-haspopup": "dialog" }, "View list");
  const apply = h("input", { type: "checkbox" });
  const scale = h("div", { class: "ccity-map-scale", style: { background: hex(INK) } });
  const close = h("button", { type: "submit" });
  const heading = h("strong"), values = h("ul");
  const dataPanel = h("dialog", { class: "ccity-map-data" },
    h("form", { method: "dialog" }, heading, close), values);
  on(dataPanel, "keydown", event => event.stopPropagation());
  const el = h("details", { class: "ccity-minimap", open }, group,
    h("label", { class: "ccity-town-layer" }, apply, "Apply layer to town"), canvas, legend, scale,
    h("div", { class: "ccity-minimap-footer" }, caption, listButton), dataPanel);
  const ecosystem = host.ecosystem && createEcosystemMap(h, host);
  const graph = () => ecosystem && layer === "ecosystem";
  if (ecosystem) {
    canvas.before(ecosystem.filters);
    canvas.after(ecosystem.panel);
  }
  let fit = null, dots = [], drag = null, hoverText = "", summary = "", result = null;

  const database = (reasons = null) => host.database(attentionRules, reasons);
  function showScale() {
    if (ecosystem) {
      ecosystem.show(graph());
      el.classList.toggle("ccity-ecosystem-map", graph());
    }
    const palette = layers.get(layer)?.palette;
    scale.hidden = !palette;
    if (!palette) return;
    scale.replaceChildren(String(palette.min), ...scales[palette.name].map(color =>
      h("i", { style: { background: hex(color) } })), String(palette.max));
  }
  on(canvas, "keydown", event => {
    if (event.key !== "Enter" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    if (graph()) return ecosystem.read();
    const def = layers.get(layer), { hits, reasons, error } = current();
    heading.textContent = host.message("map.dataLabel").replace("{heading}", () => def.name);
    close.textContent = host.message("settings.done");
    dataPanel.setAttribute("aria-label", heading.textContent);
    values.replaceChildren();
    for (const [id, row] of hits) {
      const item = host.model().byId.get(id);
      const reading = reasons?.get(id) ?? (def.palette ? row.value : row.status);
      values.append(h("li", {}, `${item?.label || row.title || id}: ${reading ?? host.message("map.unknown")}`));
    }
    if (!hits.size) values.append(h("li", {}, error || def.empty));
    dataPanel.showModal();
  });

  // The host API edits the default group; contributed groups retain their own lifetimes.
  function define(base, defs, where) {
    if (!isObject(defs)) fail(`${where} must map layer ids to { name, query } or false`);
    const next = new Map(base);
    for (const [id, def] of Object.entries(defs)) {
      if (!/^[a-z][a-z0-9-]{0,23}$/.test(id)) fail(`${where}: layer id ${JSON.stringify(id)} must be lowercase letters, digits and dashes`);
      if (layers.has(id) && !base.has(id)) fail(`${where}: layer ${id} belongs to an extension`);
      if (def === false) next.delete(id);
      else next.set(id, defineLayer(def, `${where}.${id}`));
    }
    if (!next.size) fail(`${where} must leave at least one layer`);
    return next;
  }

  // Validate before replacing anything. Map insertion order keeps a reloaded extension in its slot.
  function contribute(owner, next) {
    const initial = !groups.size;
    if (initial) attention = next.get("attention");
    if (initial && !host.model().debt) {
      next = new Map(next);
      next.delete("debt");
      next.delete("interest");
    }
    if (initial && !host.economy()) {
      next = new Map(next);
      next.delete("delivery");
      next.delete("adoption");
    }
    if (initial && custom != null) next = define(next, custom, "options.minimap.layers");
    const previous = groups.get(owner);
    if (!initial && next) {
      let db;
      for (const [id, def] of next) {
        if (layers.has(id) && !previous?.has(id)) throw new TypeError(`duplicate minimap layer ${id}`);
        if (def.picker || previous?.get(id) === def) continue;
        try { layerRows(def, db ??= database()); }
        catch (error) { throw new TypeError(`${def.where}.query: ${error.message} (${owner} / ${id})`); }
      }
    }
    if (dataPanel.open && previous?.has(layer)) dataPanel.close();
    if (next) groups.set(owner, next); else groups.delete(owner);
    if (!previous?.size && !next?.size) return;
    layers = new Map([...groups.values()].flatMap(defs => [...defs]));
    if (!layers.has(layer)) layer = layers.keys().next().value;
    showScale();
    const focused = group.querySelector(":focus")?.dataset.layer;
    group.replaceChildren(...Array.from(layers, ([key, l]) =>
      h("button", { type: "button", "data-layer": key, title: l.hint || l.query || l.name, "aria-pressed": String(key === layer) }, l.name)));
    if (focused) group.querySelector(`[data-layer="${layers.has(focused) ? focused : layer}"]`)?.focus({ preventScroll: true });
    result = null;
    if (!initial) host.changed();
  }

  function setLayer(next) {
    if (!layers.has(next)) fail(`minimapLayer: unknown layer ${JSON.stringify(next)}; expected one of ${[...layers.keys()].join(", ")}`);
    if (next !== layer) { result = null; if (dataPanel.open) dataPanel.close(); }
    layer = next;
    showScale();
    for (const b of group.children) b.setAttribute("aria-pressed", String(b.dataset.layer === layer));
    host.changed();
  }
  on(group, "click", e => { if (e.target.dataset.layer) setLayer(e.target.dataset.layer); });
  on(el, "toggle", () => host.changed());
  on(apply, "change", () => host.changed());

  // The active layer's rows, run again when the layer or the model changes and at most every REFRESH ms otherwise.
  function current() {
    const now = Date.now(), model = host.model();
    const pipeline = host.pipeline?.();
    if (result && result.layer === layer && result.model === model && result.pipeline === pipeline && now - result.at < REFRESH) return result;
    const l = layers.get(layer);
    try {
      const reasons = l === attention ? new Map() : null;
      const found = l.picker ? host.picker(l.picker).map(e => ({ id: e.id, title: e.label, status: host.tone(e) })) : layerRows(l, database(reasons));
      const labels = l.legend ? new Map(found.map(row => [row.id, reading(row)])) : reasons;
      const items = new Set();
      if (l.list || l === attention) {
        for (const { id } of found) {
          const item = model.byId.get(id);
          if (item) items.add(item);
        }
      }
      const byUrl = new Map(model.entities.filter(e => e.url).map(e => [e.url.replace(/\/+$/, ""), e]));
      const hits = new Map();
      let elsewhere = 0;
      for (const row of found) {
        const item = model.byId.get(row.id) ?? (typeof row.url === "string" ? byUrl.get(row.url.replace(/\/+$/, "")) : undefined);
        if (!item) { elsewhere++; continue; }
        if (!hits.has(item.id)) hits.set(item.id, row);
      }
      result = { layer, model, pipeline, at: now, rows: found, items: [...items], reasons: labels, hits, elsewhere, error: null,
        links: host.network?.(layer) };
    }
    catch (error) { result = { layer, model, at: now, rows: [], items: [], hits: new Map(), elsewhere: 0, error: error.message }; }
    return result;
  }

  // Keep the static mesh when a timed refresh returns the same building statuses.
  let applied = null, lastDrawn = null;
  function townLayer() {
    if (!apply.checked || !el.open || el.hidden) { applied = null; return null; }
    const data = current(), def = layers.get(layer);
    if (data.error) return null;
    if (applied?.data === data) return applied;
    const field = def.palette ? "value" : "status";
    if (applied?.def === def && applied.data.model === data.model && data.model.entities.every(({ id }) =>
      applied.data.hits.has(id) === data.hits.has(id) && applied.data.hits.get(id)?.[field] === data.hits.get(id)?.[field])) {
      applied.data = data;
      return applied;
    }
    const { levels, tint, dim } = def.town;
    const background = (rgb, alpha = 1, glow = 0) => grayscale(rgb, alpha, glow >= WATER ? glow : 0, dim, host.theme().light);
    applied = { data, def, background,
      color(id, theme) {
        const row = this.data.hits.get(id);
        if (!row) return background;
        const level = Object.hasOwn(levels, row.status) ? levels[row.status] : 1;
        if (!level) return background;
        const tone = rowColor(def, row, theme);
        return (rgb, alpha = 1, glow = 0) => {
          const active = mix(grayscale(rgb), tone, tint);
          const color = level === 1 ? active : mix(background(rgb), active, level);
          return packColor(color, alpha, glow * level);
        };
      },
      marker(id, theme) {
        const row = this.data.hits.get(id);
        return row && (!Object.hasOwn(levels, row.status) || levels[row.status] > 0) && rowColor(def, row, theme);
      },
    };
    return applied;
  }

  // Keep the list local to the original layer, not host replacements with the same id.
  const attentionList = {
    key: "map:attention",
    get heading() { return attention.name; },
    get reasons() { return current().reasons; },
    items: () => current().items,
  };

  // World (x, z) to minimap pixels: a flat, north-up 2D plan (the river along the top), scaled to fit the canvas.
  const toMap = (f, x, z) => ({ x: f.ox + (x - f.cx) * f.k, y: f.oy + (z - f.cz) * f.k });
  const toWorld = (f, px, py) => ({ x: f.cx + (px - f.ox) / f.k, z: f.cz + (py - f.oy) / f.k });
  const PAD = 6;
  function frame(w, hgt) {
    const plan = host.plan(), { minBx, maxBx, minBz, maxBz } = plan.bounds;
    const x0 = Math.min(PITCH * minBx - 1.5, plan.river?.x0 ?? Infinity), x1 = Math.max(PITCH * maxBx + 1.5, plan.river?.x1 ?? -Infinity);
    const z0 = Math.min(PITCH * minBz - 1.5, plan.river?.z0 ?? Infinity), z1 = PITCH * maxBz + 1.5;
    const k = Math.max(0.01, Math.min((w - 2 * PAD) / (x1 - x0 || 1), (hgt - 2 * PAD) / (z1 - z0 || 1)));
    return { k, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, ox: w / 2, oy: hgt / 2, x0, x1, z0, z1 };
  }

  function draw() {
    const ctx = canvas.getContext("2d");
    if (!ctx || !el.open || !canvas.clientWidth) return;
    // Size the canvas to the city's proportions, so a long or a wide city fills it.
    const e = frame(1, 1), tall = graph() ? 124 : Math.round(clamp((canvas.clientWidth - 2 * PAD) * (e.z1 - e.z0) / (e.x1 - e.x0 || 1) + 2 * PAD, 110, 220));
    if (canvas.clientHeight !== tall) canvas.style.height = `${tall}px`;
    const w = canvas.clientWidth, hgt = canvas.clientHeight;
    if (!hgt) return;
    const ratio = Math.min(2, canvas.ownerDocument.defaultView?.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(hgt * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(hgt * ratio); }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, w, hgt);
    const T = host.theme(), plan = host.plan(), model = host.model(), f = fit = frame(w, hgt);
    if (graph()) {
      dots = [];
      ctx.save();
      ctx.fillStyle = hex(INK); ctx.fillRect(0, 0, w, hgt);
      const colors = { ink: hex(INK), white: hex(WHITE) };
      const color = tone => colors[tone] ??= hex(bright(T[tone]));
      const text = ecosystem.draw(ctx, w, hgt, color, drawNetwork);
      ctx.restore();
      canvas.setAttribute("aria-label", `Ecosystem. ${text} Enter to inspect repositories.`);
      return;
    }
    const quad = (x0, z0, x1, z1) => {
      const a = toMap(f, x0, z0), b = toMap(f, x1, z0), c = toMap(f, x1, z1), d = toMap(f, x0, z1);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath();
    };
    // Dark ground, river and street grid, so the data drawn over them stands out at high contrast.
    const { minBx, maxBx, minBz, maxBz } = plan.bounds, gx0 = PITCH * minBx - 1.5, gx1 = PITCH * maxBx + 1.5, gz0 = PITCH * minBz - 1.5;
    const ground = mix(INK, WHITE, 0.02), road = mix(INK, WHITE, 0.07), water = mix(INK, T.info, 0.22);
    ctx.fillStyle = hex(INK); ctx.fillRect(0, 0, w, hgt);
    ctx.fillStyle = hex(ground); quad(gx0, gz0, gx1, f.z1); ctx.fill();
    if (plan.river) {
      ctx.fillStyle = hex(water); quad(plan.river.x0, plan.river.z0, plan.river.x1, plan.river.z1); ctx.fill();
      ctx.fillStyle = hex(road); quad(plan.river.x0, plan.river.z1, plan.river.x1, plan.river.bank + 0.5); ctx.fill();
    }
    ctx.fillStyle = hex(road);
    for (let k = minBx; k <= maxBx + 1; k++) { quad(roadAt(k) - 0.5, gz0, roadAt(k) + 0.5, f.z1); ctx.fill(); }
    for (let k = minBz; k <= maxBz + 1; k++) { quad(gx0, roadAt(k) - 0.5, gx1, roadAt(k) + 0.5); ctx.fill(); }
    const tints = { park: mix(INK, T.ok, 0.14), water, plaza: mix(INK, WHITE, 0.06) };
    for (let bz = minBz; bz <= maxBz; bz++) for (let bx = minBx; bx <= maxBx; bx++) {
      const key = keyOf(bx, bz), terrain = plan.terrain.get(key), block = plan.blocks.get(key);
      let tint = terrain ? tints[terrain] : null;
      if (block?.kind === "hall") tint = tints.plaza;
      else if (!terrain) {
        const district = block?.kind ?? "open", style = host.lotStyle(district);
        if (style) tint = districtColor(T, style.tone, INK, district) ?? tint;
      }
      if (!tint) continue;
      ctx.fillStyle = hex(tint); quad(PITCH * bx - 1, PITCH * bz - 1, PITCH * bx + 1, PITCH * bz + 1); ctx.fill();
    }
    // The layer's rows, matched to buildings and people by id or else url. Matched buildings are drawn bright in their
    // status's tone, larger when the layer picks out only some of them; the others stay small and dim.
    const previous = lastDrawn;
    const size = clamp(f.k * 0.95, 3, 7), sel = host.selected(), l = layers.get(layer), { rows: found, error, items, hits, elsewhere } = current();
    if (previous?.layer !== layer || previous?.legend !== l.legend) {
      legend.hidden = !l.legend;
      legend.textContent = l.legend ?? "";
    }
    result.legend = l.legend;
    lastDrawn = result;
    // People can change activity between model updates.
    if (l.list && previous !== result &&
        (previous?.items.length !== items.length || (!items.length && !!previous?.rows.length !== !!found.length) ||
          items.some((item, i) => item !== previous.items[i]))) host.listChanged();
    const subset = model.entities.some(e => !hits.has(e.id));
    const marks = [];
    for (const e of model.entities) {
      const at = host.at(e), row = hits.get(e.id);
      if (at) marks.push({ e, row, strong: !!row && (subset || e.kind === "hall"), p: toMap(f, at.x, at.z) });
    }
    marks.sort((x, y) => Number(!!x.row) - Number(!!y.row) || Number(x.strong) - Number(y.strong));
    dots = [];
    let buildings = 0, crowd = 0;
    const faded = hex(mix(INK, WHITE, 0.32));
    const paint = row => {
      const color = l.palette ? rowColor(l, row, T) : bright(rowColor(l, row, T));
      const level = l.legend && Object.hasOwn(l.town.levels, row.status) ? l.town.levels[row.status] : 0;
      return hex(mix(color, WHITE, level * 0.85));
    };
    for (const { e, row, strong, p } of marks) {
      const s = e.kind === "hall" && row ? size * 1.6 : strong ? size * 1.3 : row ? size : size * 0.75;
      ctx.fillStyle = row ? paint(row) : faded;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      // A dark rim separates each highlighted building from the streets and its neighbours.
      if (row) { ctx.strokeStyle = hex(INK); ctx.lineWidth = 1; ctx.strokeRect(p.x - s / 2 - 0.5, p.y - s / 2 - 0.5, s + 1, s + 1); buildings++; }
      dots.push({ id: e.id, row, x: p.x, y: p.y, weight: strong ? 2 : row ? 1 : 0 });
    }
    const people = host.people();
    if (result.links?.length) {
      const positions = new Map(people.map(n => [n.id, toMap(f, n.x, n.z)]));
      if (layer === "observability") for (const { e, p } of marks) positions.set(e.id, p);
      drawNetwork(ctx, result.links, id => hits.has(id) && positions.get(id), id => hits.has(id) && paint(hits.get(id)));
    }
    for (const n of people) {
      const row = hits.get(n.id);
      if (!row) continue;
      const p = toMap(f, n.x, n.z), r = clamp(f.k * 0.35, 1.8, 3);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = paint(row); ctx.fill();
      ctx.strokeStyle = hex(INK); ctx.lineWidth = 1; ctx.stroke();
      dots.push({ id: n.id, row, x: p.x, y: p.y, weight: 1 });
      crowd++;
    }
    // The selected item gets an accent ring.
    const chosen = sel && dots.find(d => d.id === sel);
    if (chosen) { ctx.beginPath(); ctx.arc(chosen.x, chosen.y, size + 3, 0, Math.PI * 2); ctx.strokeStyle = hex(bright(T.accent)); ctx.lineWidth = 2; ctx.stroke(); }
    // What the main view shows.
    const v = host.viewport().map(g => toMap(f, g.x, g.z));
    ctx.beginPath(); v.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath();
    ctx.strokeStyle = hex(WHITE); ctx.lineWidth = 1.5; ctx.stroke();
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const parts = [buildings && plural(buildings, "building", "buildings"), crowd && plural(crowd, "person", "people"), elsewhere && `${elsewhere} off the map`].filter(Boolean);
    summary = error ? `query failed: ${error}` : parts.length ? parts.join(" \u00B7 ") : l.empty;
    caption.textContent = hoverText || `${l.name}: ${summary}`;
    canvas.setAttribute("aria-label", `City minimap, ${l.name} layer: ${summary}. Click to centre the view there or on a building, drag to pan, arrow keys to pan, ${enter} to read layer data, ${shortcuts["minimap.toggle"].key} to hide.`);
  }

  function dotAt(px, py) {
    let best = null, bestScore = Infinity;
    for (const d of dots) {
      const dist = Math.hypot(d.x - px, d.y - py);
      if (dist > HIT) continue;
      const score = dist - d.weight * 2;
      if (score < bestScore) { best = d; bestScore = score; }
    }
    return best;
  }
  const local = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * (canvas.clientWidth / (r.width || 1)), y: (e.clientY - r.top) * (canvas.clientHeight / (r.height || 1)) }; };
  function hover(e) {
    if (!fit || graph()) return;
    const p = local(e), d = dotAt(p.x, p.y);
    let text = "";
    if (d) {
      const item = host.model().byId.get(d.id);
      // A row shows its own title and status; a building the layer leaves out shows what it is.
      text = d.row ? [d.row.title ?? item?.label, reading(d.row)].filter(v => v != null && v !== "").join(" \u00B7 ") : item ? host.describe(item) : "";
      const r = canvas.getBoundingClientRect();
      host.hover(d.id, { x: r.left - 300, y: e.clientY - 40 });
    } else {
      host.hover(null);
      const g = toWorld(fit, p.x, p.y), block = host.plan().blocks.get(keyOf(Math.round(g.x / PITCH), Math.round(g.z / PITCH)));
      if (block && block.kind !== "hall") text = `${host.district(block.kind)} district`;
    }
    if (text !== hoverText) { hoverText = text; caption.textContent = text || `${layers.get(layer).name}: ${summary}`; }
  }
  function leave() { host.hover(null); if (hoverText) { hoverText = ""; caption.textContent = `${layers.get(layer).name}: ${summary}`; } }
  on(canvas, "pointerdown", e => {
    if (e.button !== 0 || !fit) return;
    e.preventDefault(); canvas.focus({ preventScroll: true });
    canvas.setPointerCapture?.(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  });
  on(canvas, "pointermove", e => {
    if (!drag || drag.id !== e.pointerId) { if (e.pointerType !== "touch") hover(e); return; }
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true; leave();
    if (graph()) return;
    const p = local(e), g = toWorld(fit, p.x, p.y);
    host.center(g.x, g.z, false);
  });
  let clicked = false;
  const end = (e, done) => {
    if (!drag || drag.id !== e.pointerId) return;
    clicked = done && !drag.moved;
    drag = null;
    canvas.releasePointerCapture?.(e.pointerId);
  };
  on(canvas, "pointerup", e => end(e, true));
  on(canvas, "pointercancel", e => end(e, false));
  on(canvas, "click", e => {
    if (!clicked || !fit) return;
    clicked = false;
    const p = local(e), d = dotAt(p.x, p.y);
    if (graph()) return ecosystem.pick(p.x, p.y);
    if (d) host.choose(d.id, e);
    else { const g = toWorld(fit, p.x, p.y); host.center(g.x, g.z, true); }
  });
  on(canvas, "pointerleave", e => { if (e.pointerType !== "touch") leave(); });
  on(canvas, "wheel", e => {
    e.preventDefault();
    if (graph()) ecosystem.zoom(e.deltaY < 0);
    else host.zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2);
  }, { passive: false });

  return {
    el, canvas, draw, contribute, listButton, townLayer, ecosystem,
    applyToTown(name) {
      apply.checked = true;
      this.open = true;
      setLayer(name);
    },
    tracePackage(name) {
      this.open = true;
      setLayer("ecosystem");
      ecosystem.trace(name);
    },
    setAttention(rules) {
      if (attentionRules === rules) return;
      const initial = !attentionRules;
      attentionRules = rules;
      result = null;
      if (!initial) host.changed();
    },
    get picker() { return layers.get(layer)?.picker; },
    get listCount() { return this.queryList && result?.model === host.model() ? result.items.length : null; },
    get hasRows() { return !!result?.rows.length; },
    get queryList() {
      const def = layers.get(layer);
      if (attention && def === attention) return attentionList;
      return def?.list ? { key: `map:${layer}`, heading: def.name, get reasons() { return current().reasons; }, items: () => current().items } : null;
    },
    start() { setLayer(wanted); },
    get layer() { return layer; },
    setLayer,
    get open() { return el.open; },
    set open(value) {
      if (!value && el.open && el.contains(el.ownerDocument.activeElement)) el.querySelector("summary")?.focus({ preventScroll: true });
      el.open = !!value;
      host.changed();
    },
    /** Adds, replaces or (with false) removes SQL layers by id, then lists all layers. */
    layers(defs) {
      if (defs !== undefined) {
        const [owner, base] = groups.entries().next().value;
        contribute(owner, define(base, defs, "minimapLayers"));
      }
      return Array.from(layers, ([id, l]) => ({ id, name: l.name, hint: l.hint,
        ...(l.palette && { palette: { ...l.palette } }),
        ...(l.picker ? { picker: l.picker } : { query: l.query, ghql: l.compiled.ghql }) }));
    },
    /** Runs a query on the city's database and returns its rows. */
    query: sql => { try { return rows(compile(sql, { tables: TABLES }), database()); } catch (error) { return fail(`minimapQuery: ${error.message}`); } },
    /** Where an item is drawn on the minimap, in CSS pixels from its top-left corner, or null when it is not drawn. */
    locate(id) { const d = dots.find(dot => dot.id === id); return d ? { x: d.x, y: d.y } : null; },
  };
}

export { createMinimap, defineLayer, KIND_TABLES };
