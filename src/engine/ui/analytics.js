// Worker-side, read-only SQL execution. Each instance belongs to one viewer.
import { compile, rows, table } from "../query.js";
import { TABLES as CITY_TABLES, KIND_TABLES, PIPELINE_TABLES, AI_TABLES, ADOPTION_TABLES, ARCHITECTURE_TABLES, OTEL_TABLES, cityRows, repairRows } from "../minimap.js";
/** @import { adoptionRows, aiTrustRows, architectureRows, pipelineRows, otelRows } from "../minimap.js" */
import { compileDashboard, DASHBOARD_LANGUAGE, DASHBOARD_API_VERSION, DASHBOARD_VISUALIZATIONS, DASHBOARD_TABLES } from "./dashboard.js";
import { preparePanel } from "./dashboard-data.js";
import { validatePolicyReport } from "./policy.js";

const MAX_SUBSCRIPTIONS = 32, MAX_ROWS = 10000, MAX_METRICS = 16, MAX_SAMPLES = 1024, MAX_DASHBOARDS = 16;
const MAX_STATE_NODES = 500000, MAX_STATE_TEXT = 16 * 1024 * 1024, MAX_STRING = 65536, MAX_DEPTH = 12;
const TABLES = [...new Set([...DASHBOARD_TABLES, ...PIPELINE_TABLES])];
const KIND_TABLE_ENTRIES = Object.entries(KIND_TABLES);
const KIND_TO_TABLE = Object.fromEntries(KIND_TABLE_ENTRIES.map(([name, kind]) => [kind, name]));
const timeFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

// Page across queries in declaration order. Leave room for metadata and the Clover envelope.
function snapshotPage(snapshot, offset, limit) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 500)
    throw new RangeError("snapshot page requires a non-negative offset and limit between 1 and 500");
  const encoder = new TextEncoder();
  let total = 0, count = 0, remaining = 1024 * 1024, full = false;
  const results = snapshot.results.map(result => {
    if (!result.rows) return result;
    const rows = [];
    for (const row of result.rows) {
      if (total++ < offset || full || count === limit) continue;
      const bytes = encoder.encode(JSON.stringify(row)).length + 1;
      if (bytes > remaining) {
        if (!count) throw new RangeError("snapshot row exceeds 1 MiB; select fewer or shorter columns");
        full = true;
        continue;
      }
      rows.push(row);
      remaining -= bytes;
      count++;
    }
    return { ...result, rows, total: result.rows.length };
  });
  const { panels, panelsById: _index, ...metadata } = snapshot;
  return { ...metadata, results, panelErrors: panels.filter(panel => panel.error).map(({ id, error }) => ({ id, error })),
    offset, total, nextOffset: offset + count < total ? offset + count : null };
}

function validateState(value) {
  let nodes = 0, text = 0;
  const ancestors = new Set();
  function visit(item, depth) {
    if (++nodes > MAX_STATE_NODES || depth > MAX_DEPTH) throw new RangeError("state patch exceeds the structural limit");
    if (item === null || typeof item === "boolean") return;
    if (typeof item === "number") {
      if (Number.isFinite(item)) return;
      throw new TypeError("state patch must contain JSON data");
    }
    if (typeof item === "string") {
      text += item.length;
      if (item.length > MAX_STRING || text > MAX_STATE_TEXT) throw new RangeError("state patch exceeds the text limit");
      return;
    }
    if (!item || typeof item !== "object") throw new TypeError("state patch must contain JSON data");
    const isArray = Array.isArray(item);
    if (!isArray && Object.getPrototypeOf(item) !== Object.prototype && Object.getPrototypeOf(item) !== null)
      throw new TypeError("state patch must contain JSON data");
    if (ancestors.has(item)) throw new TypeError("state patch must not contain cycles");
    ancestors.add(item);
    if (isArray) {
      for (let i = 0; i < item.length; i++) {
        if (!Object.hasOwn(item, i)) continue;
        visit(item[i], depth + 1);
      }
    } else {
      for (const key in item) {
        if (!Object.hasOwn(item, key)) continue;
        text += key.length;
        if (key.length > 256 || text > MAX_STATE_TEXT) throw new RangeError("state patch exceeds the text limit");
        visit(item[key], depth + 1);
      }
    }
    ancestors.delete(item);
  }
  visit(value, 0);
}

function sameState(left, right) {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  const leftArray = Array.isArray(left);
  if (leftArray !== Array.isArray(right)) return false;
  if (leftArray) {
    if (left.length !== right.length) return false;
    for (let i = 0; i < left.length; i++) if (!sameState(left[i], right[i])) return false;
    return true;
  }
  const leftKeys = Object.keys(left), rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  for (let i = 0; i < leftKeys.length; i++) {
    const key = leftKeys[i];
    if (!Object.hasOwn(right, key) || !sameState(left[key], right[key])) return false;
  }
  return true;
}

function sameRefArray(left, right) {
  if (left === right) return true;
  if (!left || left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
  return true;
}

const rowMeta = new WeakMap();

function setProp(target, key, value) {
  if (key === "__proto__") Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
  else target[key] = value;
}

/**
 * @typedef {{ op: "subscribe", subscription: string, sql: string, parameters?: Record<string, string | number | boolean | null> } |
 *   { op: "unsubscribe", subscription: string } |
 *   { op: "state", simulation: string, revision: number, time: number, tables: Record<string, object[]>, sample?: boolean, frame?: number, worldVersion?: number } |
 *   { op: "worldState", simulation: string, revision: number, time: number, entities: object[], people: object[], npcs: object[], repairs?: object[], ecosystem?: object[], provenance?: object[], workflowRuns?: readonly object[], attentionRules?: object[], pipeline?: ReturnType<typeof pipelineRows> | null, aiTrust?: ReturnType<typeof aiTrustRows> | null, adoption?: ReturnType<typeof adoptionRows> | null, architecture?: ReturnType<typeof architectureRows> | null, otel?: ReturnType<typeof otelRows> | null, sample?: boolean, frame?: number, worldVersion?: number } |
 *   { op: "snapshot", subscriptions: string[] } |
 *   { op: "loadPolicyReport", report: { version: number, experiment: string, state: string, model: string | null, artifacts: object, rows: object[] } } |
 *   { op: "loadStudy", report: { id: string, metrics: string[], steps: number, seeds: number, rows: object[] } } |
 *   { op: "policyReport", ref?: string } |
 *   { op: "validateDashboard", definition: object } |
 *   { op: "installDashboard", dashboard: string, definition: object } |
 *   { op: "replaceExtension", extension: string, stage?: boolean, dashboards: { id: string, definition: object, path?: string }[], metrics?: { id: string, sql: string, interval: number, capacity: number }[] } |
 *   { op: "finishExtension", extension: string, commit: boolean } |
 *   { op: "removeDashboard", dashboard: string } |
 *   { op: "dashboardSnapshot", dashboard: string, offset?: number, limit?: number } |
 *   { op: "listDashboards" } |
 *   { op: "selectDashboardItem", item: { id: string, kind: string } | null } |
 *   { op: "getDashboard", dashboard: string } |
 *   { op: "getPanel", dashboard: string, panel: string } |
 *   { op: "updateVariables", dashboard: string, variables: Record<string, string> } |
 *   { op: "setTimeRange", dashboard: string, duration: number } |
 *   { op: "registerMetric", metric: string, sql: string, interval: number, capacity: number } |
 *   { op: "removeMetric", metric: string } |
 *   { op: "history", metric: string, limit: number } |
 *   { op: "listMetrics" } |
 *   { op: "reset" } |
 *   { op: "diagnostics" }} AnalyticsMessage
 */

export function createAnalytics() {
  const subscriptions = new Map(), metrics = new Map(), dashboards = new Map(), queries = new Map(), tables = Object.create(null);
  let revision = -1, simulationTime = 0, simulation = null, generation = 0, definitionSerial = 0, contextSerial = 0, hits = 0, misses = 0, invalidations = 0;
  let simulationStateRevision = null;
  let totalQueryMs = 0, lastSnapshot = null;
  let staged = null, observationRows = null;
  let policyReport = null, study = null, selection = null;

  const root = Object.fromEntries(CITY_TABLES.map(name => [name, args => table(tables[name] ?? [], args)]));
  root.workflow_runs = args => table(tables.workflow_runs ?? [], args);
  root.policy = args => table(policyReport?.rows ?? [], args);
  root.study = args => table(study?.rows ?? [], args);
  root.observations = args => {
    if (!observationRows) {
      observationRows = [];
      for (const [metric, data] of metrics) {
        for (let i = 0; i < data.samples.length; i++) {
          const sample = data.samples[i];
          observationRows.push({
            id: sample.missing ? `${metric}:missing:${sample.time}` : `${metric}:${sample.revision}`,
            metric,
            ...sample,
          });
        }
      }
    }
    return table(observationRows, args);
  };

  function release(key) {
    if (![...subscriptions.values()].includes(key) && ![...metrics.values()].some(metric => metric.key === key) &&
        ![...dashboards.values()].some(dashboard => dashboard.keys.includes(key)) &&
        !staged?.next.some(([, dashboard]) => dashboard.keys.includes(key))) queries.delete(key);
  }
  function prepare(sql, parameters = {}) {
    if (typeof sql !== "string") throw new TypeError("sql must be a string");
    const compiled = compile(sql, { tables: TABLES, parameters });
    const key = JSON.stringify([sql, (compiled.parameters ?? []).map(name => [name, parameters[name]])]);
    const existing = queries.get(key);
    if (existing) return existing;
    const query = { key, compiled, dependencies: [...new Set(compiled.selects.map(select => select.table))], result: null };
    queries.set(key, query);
    return query;
  }
  const selectionFor = definition => definition?.context && definition.context === selection?.kind ? selection.id : null;
  const selectionParameters = (definition, selectionId) => definition.context ? { selection_id: selectionId } : {};
  function bindDashboard(candidate, durationOverride, selectionId = selectionFor(candidate.definition)) {
    const duration = durationOverride ?? candidate.duration;
    const range = { duration, start: Math.max(0, simulationTime - duration), end: simulationTime };
    const parameters = { ...candidate.variables, ...selectionParameters(candidate.definition, selectionId), range_start: range.start, range_end: range.end };
    const keys = candidate.queries.map(query => prepare(query.sql, parameters).key);
    const hasRangeQueries = candidate.queries.some(query => query.parameters.includes("range_start") || query.parameters.includes("range_end"));
    const source = candidate.queries[0].dependencies[0];
    const fixed = !hasRangeQueries && candidate.definition.panels.every(p =>
      p.type !== "activity" && (p.type !== "timeseries" || p.options?.xUnit));
    const report = fixed && ["policy", "study"].includes(source) &&
      candidate.queries.every(q => q.dependencies.length === 1 && q.dependencies[0] === source);
    return { ...candidate, keys, range, durationOverride, hasRangeQueries, planTime: simulationTime, selectionId, fixed, ...(report && { source }) };
  }
  function prepareDashboard(definition, variables, durationOverride = null) {
    const selectionId = selectionFor(definition);
    const candidate = compileDashboard(definition, variables, duration => {
      const effective = durationOverride ?? duration;
      return { start: Math.max(0, simulationTime - effective), end: simulationTime };
    }, "dashboard", selectionId);
    return bindDashboard(candidate, durationOverride, selectionId);
  }
  function currentDashboard(id) {
    const previous = dashboards.get(id);
    if (!previous) throw new Error(`unknown dashboard ${id}`);
    if (previous.selectionId !== selectionFor(previous.definition)) {
      const candidate = prepareDashboard(previous.definition, previous.variables, previous.durationOverride);
      const dashboard = { ...candidate, definitionRevision: previous.definitionRevision, contextRevision: ++contextSerial };
      dashboards.set(id, dashboard);
      for (const key of previous.keys) release(key);
      return dashboard;
    }
    if (previous.planTime === simulationTime) return previous;
    const range = { duration: previous.range.duration, start: Math.max(0, simulationTime - previous.range.duration), end: simulationTime };
    if (!previous.hasRangeQueries) {
      const dashboard = { ...previous, planTime: simulationTime, range };
      dashboards.set(id, dashboard);
      return dashboard;
    }
    const parameters = { ...previous.variables, ...selectionParameters(previous.definition, previous.selectionId), range_start: range.start, range_end: range.end };
    const keys = previous.keys.slice();
    const nextQueries = previous.queries.slice();
    const replaced = [];
    for (let i = 0; i < nextQueries.length; i++) {
      const query = nextQueries[i];
      if (!query.parameters.includes("range_start") && !query.parameters.includes("range_end")) continue;
      const prepared = prepare(query.sql, parameters);
      if (prepared.key !== keys[i]) replaced.push(keys[i]);
      keys[i] = prepared.key;
      nextQueries[i] = { ...query, ghql: prepared.compiled.ghql };
    }
    const dashboard = { ...previous, queries: nextQueries, keys, range, planTime: simulationTime };
    dashboards.set(id, dashboard);
    for (const key of replaced) release(key);
    return dashboard;
  }
  function invalidate(names) {
    const changed = new Set(names);
    if (changed.has("observations")) observationRows = null;
    for (const query of queries.values()) if (query.result && query.dependencies.some(name => changed.has(name))) {
      query.result = null;
      invalidations++;
    }
  }
  function execute(key) {
    const query = queries.get(key);
    if (query.result) { hits++; return query.result; }
    for (const name of query.dependencies) if (name !== "observations" && name !== "workflow_runs" &&
        !(name === "policy" && policyReport) && !(name === "study" && study) && !Object.hasOwn(tables, name))
      throw new Error(`table ${name} is unavailable at revision ${revision}`);
    misses++;
    const start = performance.now();
    const result = rows(query.compiled, root);
    if (result.length > MAX_ROWS) throw new RangeError(`query result exceeds ${MAX_ROWS} rows`);
    const durationMs = performance.now() - start;
    totalQueryMs += durationMs;
    query.result = { rows: result, durationMs, evaluatedRevision: revision, evaluatedTime: simulationTime };
    return query.result;
  }
  function checkMetric(metric, sql, interval, capacity) {
    if (typeof metric !== "string" || !/^[a-zA-Z0-9._:-]{1,128}$/.test(metric)) throw new TypeError("metric must be a nonempty identifier");
    if (!Number.isFinite(interval) || interval <= 0 || interval > 1e9) throw new RangeError("metric interval must be in (0, 1e9]");
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > MAX_SAMPLES) throw new RangeError(`metric capacity must be between 1 and ${MAX_SAMPLES}`);
    const compiled = compile(sql, { tables: TABLES }), select = compiled.selects[0];
    if (compiled.selects.some(item => item.table === "observations")) throw new TypeError("metric queries cannot read observations");
    if (compiled.selects.length !== 1 || !select.aggregate || select.columns.length !== 1) throw new TypeError("metric query must select one aggregate column");
    return select.columns[0];
  }
  function applyState(message, trusted = false) {
    if (message.sample !== undefined && typeof message.sample !== "boolean") throw new TypeError("sample must be a boolean");
    if ((message.frame === undefined) !== (message.worldVersion === undefined) ||
        message.frame !== undefined && (!Number.isSafeInteger(message.frame) || message.frame < 0 ||
          !Number.isSafeInteger(message.worldVersion) || message.worldVersion < 0))
      throw new TypeError("frame and worldVersion must both be non-negative safe integers");
    if (typeof message.simulation !== "string" || !message.simulation.trim() || message.simulation.length > 128) throw new TypeError("simulation must be a nonempty identifier of at most 128 characters");
    if (simulation !== null && simulation !== message.simulation) throw new Error("simulation cannot change without reset");
    if (!Number.isSafeInteger(message.revision) || message.revision <= revision) throw new RangeError("state revision must increase");
    if (!Number.isFinite(message.time) || message.time < 0 || message.time > 1e12) throw new RangeError("simulation time must be between 0 and 1e12");
    if (revision >= 0 && message.time < simulationTime) throw new RangeError("simulation time cannot go backwards without reset");
    if (!message.tables || typeof message.tables !== "object" || Array.isArray(message.tables)) throw new TypeError("tables must be an object");
    const changes = Object.entries(message.tables);
    if (!trusted) {
      for (const [name, value] of changes) {
        if (!CITY_TABLES.includes(name) && name !== "workflow_runs") throw new TypeError(`unknown table ${name}`);
        if (!Array.isArray(value) || value.length > MAX_ROWS) throw new RangeError(`${name} must contain at most ${MAX_ROWS} rows`);
        if (value.some(row => !row || typeof row !== "object" || Array.isArray(row))) throw new TypeError(`${name} rows must be objects`);
      }
      validateState(message.tables);
    }
    const changed = [];
    if (trusted) {
      const entitiesChanged = !Object.hasOwn(tables, "entities") ||
        (!sameRefArray(tables.entities, message.tables.entities) && !sameState(tables.entities, message.tables.entities));
      if (entitiesChanged) {
        changed.push("entities");
        tables.entities = message.tables.entities;
        for (const [name] of KIND_TABLE_ENTRIES) {
          const next = message.tables[name];
          if (!Object.hasOwn(tables, name) || (!sameRefArray(tables[name], next) && !sameState(tables[name], next))) {
            changed.push(name);
            tables[name] = next;
          }
        }
      } else {
        for (const [name] of KIND_TABLE_ENTRIES) if (!Object.hasOwn(tables, name)) {
          changed.push(name);
          tables[name] = message.tables[name];
        }
      }
      for (const name of ["people", "repairs", "ecosystem", "provenance", "workflow_runs", ...PIPELINE_TABLES, ...AI_TABLES, ...ADOPTION_TABLES, ...ARCHITECTURE_TABLES, ...OTEL_TABLES]) {
        const next = message.tables[name];
        if (next === undefined) continue;
        if (!Object.hasOwn(tables, name) || (!sameRefArray(tables[name], next) && !sameState(tables[name], next))) {
          changed.push(name);
          tables[name] = next;
        }
      }
    } else {
      for (const [name, input] of changes) {
        const value = name === "repairs" ? repairRows(input) : input;
        if (!Object.hasOwn(tables, name) || !sameState(tables[name], value)) {
          changed.push(name);
          tables[name] = structuredClone(value);
        }
      }
    }
    revision = message.revision;
    simulationTime = message.time;
    simulation = message.simulation;
    simulationStateRevision = message.frame === undefined ? message.revision : { frame: message.frame, version: message.worldVersion };
    if (changed.length) invalidate(changed);
    const errors = [];
    let sampled = false;
    for (const [id, metric] of message.sample === false ? [] : metrics) {
      if (simulationTime < metric.next) continue;
      if (metric.samples.length && simulationTime - metric.next >= metric.interval) {
        metric.samples.push({ time: metric.next, revision: null, value: null,
          error: "observation unavailable for missed sampling interval", missing: true });
        if (metric.samples.length > metric.capacity) metric.samples.shift();
      }
      let value = null, error = null;
      try {
        const result = execute(metric.key).rows;
        if (result.length !== 1) throw new Error("metric query must return exactly one row");
        value = result[0][metric.column] ?? null;
        if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) throw new TypeError("metric result must be a finite number or null");
      } catch (failure) {
        value = null;
        error = failure.message;
        errors.push({ metric: id, error });
      }
      metric.samples.push({ time: simulationTime, revision: ++metric.sequence, value, error });
      sampled = true;
      if (metric.samples.length > metric.capacity) metric.samples.shift();
      metric.next = simulationTime + metric.interval;
    }
    if (sampled) invalidate(["observations"]);
    return { generation, revision, time: simulationTime, errors };
  }
  /** @param {AnalyticsMessage} message */
  function dispatch(message) {
    switch (message.op) {
      case "loadStudy": {
        const { report } = message;
        validateState(report);
        if (!report || typeof report.id !== "string" || !report.id ||
            !Number.isSafeInteger(report.steps) || report.steps < 1 || !Number.isSafeInteger(report.seeds) || report.seeds < 1 ||
            !Array.isArray(report.metrics) || !report.metrics.length || report.metrics.some(name => typeof name !== "string" || !name) ||
            !Array.isArray(report.rows) || !report.rows.length || report.rows.length > MAX_ROWS ||
            report.rows.some(row => !row || typeof row.arm !== "string" || !report.metrics.includes(row.metric) ||
              (row.value !== null && !Number.isFinite(row.value)) || (row.kind === "mean" ? !Number.isFinite(row.peak) :
                row.kind !== "trial" || !Number.isInteger(row.seed))))
          throw new TypeError("Invalid study results");
        study = structuredClone(report);
        invalidate(["study"]);
        for (const dashboard of dashboards.values()) if (dashboard.queries.some(q => q.dependencies.includes("study")))
          dashboard.contextRevision = ++contextSerial;
        return { id: report.id };
      }
      case "loadPolicyReport": {
        const report = message.report;
        validateState(report);
        validatePolicyReport(report, MAX_ROWS);
        policyReport = structuredClone(report);
        invalidate(["policy"]);
        for (const dashboard of dashboards.values()) if (dashboard.queries.some(q => q.dependencies.includes("policy")))
          dashboard.contextRevision = ++contextSerial;
        return { experiment: report.experiment };
      }
      case "policyReport": {
        if (!policyReport) throw new Error("No policy report loaded");
        const { artifacts, rows: _rows, ...metadata } = policyReport;
        if (message.ref !== undefined && !Object.hasOwn(artifacts, message.ref)) throw new Error("Unknown policy artifact");
        return structuredClone({ ...metadata, available: Object.keys(artifacts), artifact: message.ref ? artifacts[message.ref] : null });
      }
      case "worldState": {
        const { repairs = [], workflowRuns } = message;
        for (const [name, value] of [["entities", message.entities], ["people", message.people], ["npcs", message.npcs], ["repairs", repairs]]) {
          if (!Array.isArray(value) || value.length > MAX_ROWS) throw new RangeError(`${name} must contain at most ${MAX_ROWS} rows`);
        }
        if (workflowRuns !== undefined) {
          if (!Array.isArray(workflowRuns) || workflowRuns.length > 512 || workflowRuns.some(row => !row || typeof row !== "object" || Array.isArray(row)))
            throw new TypeError("workflowRuns must contain at most 512 objects");
          validateState(workflowRuns);
        }
        let nodes = 5, text = 0;
        // Short text lists, such as issue labels, stay queryable; other nested values are omitted.
        const textList = value => Array.isArray(value) && value.length <= 64 && value.every(item => typeof item === "string") ? value : null;
        const sameList = (left, right) => Array.isArray(left) && left.length === right.length && left.every((item, i) => item === right[i]);
        const scanScalars = (source, prev, skipIn) => {
          const keys = Object.keys(source);
          let count = 0, same = !!prev;
          for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (skipIn && Object.hasOwn(skipIn, key)) continue;
            const value = source[key], type = typeof value;
            const list = textList(value);
            if (!list && value !== null && type !== "string" && type !== "boolean" && type !== "number") continue;
            if (type === "number" && !Number.isFinite(value)) throw new TypeError("state patch must contain JSON data");
            for (const item of list ?? (type === "string" ? [value] : [])) {
              text += item.length;
              if (item.length > MAX_STRING || text > MAX_STATE_TEXT) throw new RangeError("state patch exceeds the text limit");
            }
            text += key.length;
            if (key.length > 256 || text > MAX_STATE_TEXT) throw new RangeError("state patch exceeds the text limit");
            nodes += list ? list.length + 1 : 1;
            if (nodes > MAX_STATE_NODES) throw new RangeError("state patch exceeds the structural limit");
            count++;
            if (same && (!Object.hasOwn(prev, key) || (list ? !sameList(prev[key], list) : !Object.is(prev[key], value)))) same = false;
          }
          return { count, same };
        };
        const copyValidatedScalars = (target, source, skipIn) => {
          const keys = Object.keys(source);
          for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (skipIn && Object.hasOwn(skipIn, key)) continue;
            const value = source[key], type = typeof value, list = textList(value);
            if (!list && value !== null && type !== "string" && type !== "boolean" && type !== "number") continue;
            setProp(target, key, list ? list.slice() : value);
          }
        };
        const byId = new Map();
        for (let i = 0; i < message.entities.length; i++) {
          const entity = message.entities[i];
          byId.set(entity["id"], entity);
        }
        const npcRows = new Array(message.npcs.length);
        for (let i = 0; i < message.npcs.length; i++) {
          const n = message.npcs[i];
          npcRows[i] = { id: n["id"], busy: !!n["carrying"] || !!n["seated"], error: !!n["error"] };
        }
        const projected = cityRows({ entities: message.entities, people: message.people, byId }, npcRows, message.attentionRules);
        const entities = new Array(projected.entities.length);
        const repairData = repairs.map(source => {
          if (!source || typeof source !== "object" || Array.isArray(source)) throw new TypeError("repairs rows must be objects");
          if (++nodes > MAX_STATE_NODES) throw new RangeError("state patch exceeds the structural limit");
          scanScalars(source, null, null);
          const row = {};
          copyValidatedScalars(row, source, null);
          return row;
        });
        const nextTables = { entities, people: new Array(projected.people.length), repairs: repairRows(repairData),
          ...(workflowRuns !== undefined && { workflow_runs: workflowRuns }) };
        const addGroup = (names, group) => {
          if (group != null) validateState(group);
          for (const name of names) {
            const list = group == null ? [] : group[name];
            if (!Array.isArray(list) || list.length > MAX_ROWS) throw new RangeError(`invalid ${name} rows`);
            nextTables[name] = list;
          }
        };
        addGroup(PIPELINE_TABLES, message.pipeline);
        addGroup(AI_TABLES, message.aiTrust);
        addGroup(ADOPTION_TABLES, message.adoption);
        addGroup(ARCHITECTURE_TABLES, message.architecture);
        addGroup(OTEL_TABLES, message.otel);
        addGroup(["ecosystem"], { ecosystem: message.ecosystem ?? [] });
        addGroup(["provenance"], { provenance: message.provenance ?? [] });
        for (const [name] of KIND_TABLE_ENTRIES) nextTables[name] = [];
        const prevEntities = tables.entities;
        let prevEntityById = null;
        for (let i = 0; i < projected.entities.length; i++) {
          const entity = projected.entities[i];
          if (++nodes > MAX_STATE_NODES) throw new RangeError("state patch exceeds the structural limit");
          let prev = prevEntities && i < prevEntities.length ? prevEntities[i] : null;
          if (prev && prev.id !== entity.id) {
            if (!prevEntityById) {
              prevEntityById = new Map();
              for (let j = 0; j < prevEntities.length; j++) prevEntityById.set(prevEntities[j].id, prevEntities[j]);
            }
            prev = prevEntityById.get(entity.id) ?? null;
          }
          const meta = prev ? rowMeta.get(prev) : null;
          const main = scanScalars(entity, meta ? prev : null, null);
          const rawStack = entity["stack"] && typeof entity["stack"] === "object" ? entity["stack"] : null;
          let stackScan = null;
          if (rawStack) {
            if (++nodes > MAX_STATE_NODES) throw new RangeError("state patch exceeds the structural limit");
            const prevStack = meta && meta.stackCount >= 0 ? prev.stack : null;
            stackScan = scanScalars(rawStack, prevStack, null);
          }
          const keyCount = main.count + (rawStack ? 1 : 0);
          const stackCount = stackScan ? stackScan.count : -1;
          let row;
          if (meta && main.same && keyCount === meta.keyCount && stackCount === meta.stackCount && (!stackScan || stackScan.same)) {
            row = prev;
          } else {
            row = /** @type {any} */ ({});
            copyValidatedScalars(row, entity, null);
            if (rawStack) {
              const stack = {};
              copyValidatedScalars(stack, rawStack, null);
              row.stack = stack;
            }
            rowMeta.set(row, { keyCount, stackCount });
          }
          entities[i] = row;
          const kindTable = KIND_TO_TABLE[row.kind];
          if (kindTable) nextTables[kindTable].push(row);
        }
        const prevPeople = tables.people;
        let prevPeopleById = null;
        for (let i = 0; i < projected.people.length; i++) {
          const proj = projected.people[i];
          const raw = message.people[i] && typeof message.people[i] === "object" ? message.people[i] : null;
          if (++nodes > MAX_STATE_NODES) throw new RangeError("state patch exceeds the structural limit");
          let prev = prevPeople && i < prevPeople.length ? prevPeople[i] : null;
          if (prev && prev.id !== proj.id) {
            if (!prevPeopleById) {
              prevPeopleById = new Map();
              for (let j = 0; j < prevPeople.length; j++) prevPeopleById.set(prevPeople[j].id, prevPeople[j]);
            }
            prev = prevPeopleById.get(proj.id) ?? null;
          }
          const meta = prev ? rowMeta.get(prev) : null;
          const rawScan = raw ? scanScalars(raw, meta ? prev : null, proj) : { count: 0, same: !!meta };
          const projScan = scanScalars(proj, meta ? prev : null, null);
          const keyCount = rawScan.count + projScan.count;
          let row;
          if (meta && rawScan.same && projScan.same && keyCount === meta.keyCount) {
            row = prev;
          } else {
            row = {};
            if (raw) copyValidatedScalars(row, raw, proj);
            copyValidatedScalars(row, proj, null);
            rowMeta.set(row, { keyCount, stackCount: -1 });
          }
          nextTables.people[i] = row;
        }
        return applyState({ op: "state", simulation: message.simulation, revision: message.revision, time: message.time,
          tables: nextTables, sample: message.sample, frame: message.frame, worldVersion: message.worldVersion }, true);
      }
      case "validateDashboard":
        return compileDashboard(message.definition);
      case "finishExtension": {
        if (!staged || staged.extension !== message.extension) throw new Error("no matching staged extension");
        const candidate = staged;
        staged = null;
        if (message.commit) return candidate.commit();
        for (const [, dashboard] of candidate.next) for (const key of dashboard.keys) release(key);
        return { extension: message.extension, committed: false };
      }
      case "replaceExtension": {
        if (staged) throw new Error("extension activation already in progress");
        const { extension } = message;
        const identifier = /^[a-z][a-z0-9.-]{0,63}$/;
        if (typeof extension !== "string" || !identifier.test(extension)) throw new TypeError("invalid extension identifier");
        if (!Array.isArray(message.dashboards) || message.dashboards.length > MAX_DASHBOARDS) throw new RangeError(`extension may provide at most ${MAX_DASHBOARDS} dashboards`);
        const entries = message.dashboards, ids = new Set();
        const metricEntries = message.metrics ?? [], metricIds = new Set();
        if (!Array.isArray(metricEntries) || metricEntries.length > MAX_METRICS) throw new RangeError(`extension may provide at most ${MAX_METRICS} metrics`);
        const oldMetrics = [...metrics.keys()].filter(id => id.startsWith(`${extension}:`));
        if (metrics.size - oldMetrics.length + metricEntries.length > MAX_METRICS) throw new RangeError(`at most ${MAX_METRICS} metrics are allowed`);
        for (const entry of metricEntries) {
          if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || !identifier.test(entry.id)) throw new TypeError("invalid metric contribution identifier");
          if (metricIds.has(entry.id)) throw new TypeError(`duplicate metric ${entry.id}`);
          metricIds.add(entry.id);
          try { checkMetric(`${extension}:${entry.id}`, entry.sql, entry.interval, entry.capacity); }
          catch (error) { throw new TypeError(`metric ${extension}:${entry.id}: ${error.message}`); }
        }
        const old = [...dashboards].filter(([id]) => id.startsWith(`${extension}:`));
        if (dashboards.size - old.length + entries.length > MAX_DASHBOARDS) throw new RangeError(`at most ${MAX_DASHBOARDS} dashboards are allowed`);
        const compiled = [];
        for (const entry of entries) {
          if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || !identifier.test(entry.id)) throw new TypeError("invalid dashboard contribution identifier");
          if (ids.has(entry.id)) throw new TypeError(`duplicate dashboard ${entry.id}`);
          ids.add(entry.id);
          const id = `${extension}:${entry.id}`, previous = dashboards.get(id);
          let candidate;
          try {
            candidate = compileDashboard(entry.definition, previous?.variables, duration => {
              const effective = previous?.durationOverride ?? duration;
              return { start: Math.max(0, simulationTime - effective), end: simulationTime };
            }, entry.path, selectionFor(entry.definition));
          } catch (error) { throw new TypeError(`dashboard ${id}: ${error.message}`); }
          compiled.push({ id, candidate, durationOverride: previous?.durationOverride ?? null });
        }
        const existingKeys = new Set(queries.keys());
        /** @type {[string, ReturnType<typeof bindDashboard>][]} */
        let next;
        try {
          next = compiled.map(({ id, candidate, durationOverride }) =>
            /** @type {[string, ReturnType<typeof bindDashboard>]} */ ([id, bindDashboard(candidate, durationOverride)]));
        } catch (error) {
          for (const key of queries.keys()) if (!existingKeys.has(key)) queries.delete(key);
          throw error;
        }
        const commit = () => {
          for (const [id] of old) dashboards.delete(id);
          const installed = [];
          for (const [id, candidate] of next) {
            const definitionRevision = ++definitionSerial, contextRevision = ++contextSerial;
            dashboards.set(id, { ...candidate, definitionRevision, contextRevision });
            installed.push({ dashboard: id, definitionRevision, contextRevision });
          }
          for (const [, previous] of old) for (const key of previous.keys) release(key);
          for (const id of oldMetrics) if (!metricIds.has(id.slice(extension.length + 1))) dispatch({ op: "removeMetric", metric: id });
          for (const entry of metricEntries) dispatch({ op: "registerMetric", metric: `${extension}:${entry.id}`,
            sql: entry.sql, interval: entry.interval, capacity: entry.capacity });
          return { extension, dashboards: installed, metrics: metricEntries.map(entry => `${extension}:${entry.id}`) };
        };
        if (message.stage) {
          staged = { extension, next, commit };
          return { extension, staged: true };
        }
        return commit();
      }
      case "installDashboard": {
        const { dashboard } = message;
        if (typeof dashboard !== "string" || !/^[a-z][a-z0-9.-]{0,63}:[a-z][a-z0-9.-]{0,63}$/.test(dashboard)) throw new TypeError("dashboard must be an extension:contribution identifier");
        const previous = dashboards.get(dashboard);
        if (!previous && dashboards.size >= MAX_DASHBOARDS) throw new RangeError(`at most ${MAX_DASHBOARDS} dashboards are allowed`);
        const checked = compileDashboard(message.definition, previous?.variables, duration => {
          const effective = previous?.durationOverride ?? duration;
          return { start: Math.max(0, simulationTime - effective), end: simulationTime };
        }, "dashboard", selectionFor(message.definition));
        const candidate = bindDashboard(checked, previous?.durationOverride ?? null);
        const definitionRevision = ++definitionSerial;
        const contextRevision = ++contextSerial;
        dashboards.set(dashboard, { ...candidate, definitionRevision, contextRevision });
        for (const key of previous?.keys ?? []) release(key);
        return { dashboard, definitionRevision, contextRevision, queries: candidate.queries };
      }
      case "removeDashboard": {
        const previous = dashboards.get(message.dashboard);
        if (previous) {
          dashboards.delete(message.dashboard);
          for (const key of previous.keys) release(key);
        }
        return { dashboard: message.dashboard };
      }
      case "listDashboards":
        return { language: DASHBOARD_LANGUAGE, schemaVersions: [DASHBOARD_API_VERSION], visualizations: DASHBOARD_VISUALIZATIONS,
          dashboards: [...dashboards].map(([id, value]) => ({ id, extension: id.slice(0, id.indexOf(":")),
            contribution: id.slice(id.indexOf(":") + 1), definitionRevision: value.definitionRevision,
            name: value.definition.title, description: value.definition.description ?? "",
            dock: value.definition.dock ?? null, ...(value.definition.context && { context: value.definition.context }) })) };
      case "selectDashboardItem": {
        const { item } = message;
        if (item !== null && (!item || typeof item.id !== "string" || !item.id || item.id.length > 512 ||
            typeof item.kind !== "string" || !item.kind || item.kind.length > 64))
          throw new TypeError("dashboard selection requires an item id and kind");
        selection = item && { id: item.id, kind: item.kind };
        return null;
      }
      case "getDashboard": {
        const dashboard = currentDashboard(message.dashboard);
        const { keys: _keys, planTime: _planTime, durationOverride: _durationOverride, hasRangeQueries: _hasRangeQueries, ...publicDashboard } = dashboard;
        return structuredClone({ dashboard: message.dashboard, ...publicDashboard,
          ...(dashboard.source === "study" && study && { studyMetrics: study.metrics }) });
      }
      case "getPanel": {
        const dashboard = currentDashboard(message.dashboard);
        const definition = dashboard.definition.panels.find(panel => panel.id === message.panel);
        if (!definition) throw new Error(`unknown panel ${message.panel}`);
        return structuredClone({ dashboard: message.dashboard, panel: message.panel, definitionRevision: dashboard.definitionRevision,
          definition, queries: dashboard.queries.filter(query => query.panel === message.panel) });
      }
      case "updateVariables": {
        const previous = dashboards.get(message.dashboard);
        if (!previous) throw new Error(`unknown dashboard ${message.dashboard}`);
        if (!message.variables || typeof message.variables !== "object" || Array.isArray(message.variables)) throw new TypeError("variables must be an object");
        const next = { ...previous.variables };
        for (const [name, value] of Object.entries(message.variables)) {
          if (!Object.hasOwn(previous.variables, name)) throw new TypeError(`unknown variable ${name}`);
          const definition = previous.definition.variables.find(variable => variable.name === name);
          if (definition.constant) throw new TypeError(`variable ${name} is constant`);
          if (typeof value !== "string" || value.length > 512) throw new TypeError(`variable ${name} must be a string of at most 512 characters`);
          next[name] = value;
        }
        if (Object.keys(next).every(name => next[name] === previous.variables[name])) return { dashboard: message.dashboard, contextRevision: previous.contextRevision };
        const candidate = prepareDashboard(previous.definition, next, previous.durationOverride);
        const contextRevision = ++contextSerial;
        dashboards.set(message.dashboard, { ...candidate, definitionRevision: previous.definitionRevision, contextRevision });
        for (const key of previous.keys) release(key);
        return { dashboard: message.dashboard, contextRevision };
      }
      case "setTimeRange": {
        const previous = dashboards.get(message.dashboard);
        if (!previous) throw new Error(`unknown dashboard ${message.dashboard}`);
        if (!Number.isFinite(message.duration) || message.duration <= 0 || message.duration > 1e9) throw new RangeError("duration must be in (0, 1e9] simulation seconds");
        if (previous.durationOverride === message.duration) return { dashboard: message.dashboard, contextRevision: previous.contextRevision };
        const candidate = prepareDashboard(previous.definition, previous.variables, message.duration);
        const contextRevision = ++contextSerial;
        dashboards.set(message.dashboard, { ...candidate, definitionRevision: previous.definitionRevision, contextRevision });
        for (const key of previous.keys) release(key);
        return { dashboard: message.dashboard, contextRevision };
      }
      case "dashboardSnapshot": {
        const snapshotStart = performance.now();
        if (revision < 0) throw new Error("no simulation state has been supplied");
        const dashboard = currentDashboard(message.dashboard);
        if (dashboard.definition.context && dashboard.selectionId === null)
          throw new Error(`Dashboard requires a selection of kind ${dashboard.definition.context}`);
        let size = 0;
        const results = dashboard.queries.map((query, index) => {
          try {
            const result = execute(dashboard.keys[index]);
            size += result.rows.length;
            if (size > MAX_ROWS) throw new RangeError(`dashboard result exceeds ${MAX_ROWS} rows`);
            const columns = query.columns.map(name => {
              const values = result.rows.map(row => row[name]).filter(value => value != null);
              const types = [...new Set(values.map(value => typeof value))];
              return { name, type: types.length === 0 ? null : types.length === 1 ? types[0] : "mixed", missing: values.length === 0 };
            });
            return { panel: query.panel, id: query.id, sql: query.sql, ghql: query.ghql, dependencies: query.dependencies,
              unit: query.unit,
              columns, rows: result.rows, empty: result.rows.length === 0, error: null,
              freshness: { evaluatedRevision: result.evaluatedRevision, evaluatedTime: result.evaluatedTime }, durationMs: result.durationMs };
          } catch (error) {
            return { panel: query.panel, id: query.id, sql: query.sql, ghql: query.ghql, dependencies: query.dependencies,
              unit: query.unit,
              columns: [], rows: null, empty: null, error: error.message, freshness: null, durationMs: null };
          }
        });
        const panels = dashboard.definition.panels.map(panel =>
          preparePanel(panel, results.filter(result => result.panel === panel.id), dashboard.range));
        const panelsById = Object.fromEntries(panels.map(panel => [panel.id, panel]));
        const cloneStart = performance.now();
        const snapshot = { dashboard: message.dashboard, definitionRevision: dashboard.definitionRevision,
          contextRevision: dashboard.contextRevision, variables: dashboard.variables, timeRange: dashboard.range, simulation, generation, revision, simulationStateRevision,
          ...(dashboard.source === "policy" && policyReport && { policy: { experiment: policyReport.experiment, state: policyReport.state } }),
          ...(dashboard.source === "study" && study && { study: { id: study.id, steps: study.steps, seeds: study.seeds } }),
          time: simulationTime, timeText: timeFormat.format(simulationTime), results, panels, panelsById };
        const result = structuredClone(message.offset === undefined ? snapshot : snapshotPage(snapshot, message.offset, message.limit));
        const finished = performance.now();
        lastSnapshot = { durationMs: finished - snapshotStart, cloneMs: finished - cloneStart, resultRows: size, revision };
        return result;
      }
      case "subscribe": {
        const { subscription, sql } = message;
        if (typeof subscription !== "string" || !/^[a-zA-Z0-9._:-]{1,128}$/.test(subscription)) throw new TypeError("subscription must be a nonempty identifier");
        if (!subscriptions.has(subscription) && subscriptions.size >= MAX_SUBSCRIPTIONS) throw new RangeError(`at most ${MAX_SUBSCRIPTIONS} subscriptions are allowed`);
        const query = prepare(sql, message.parameters);
        const previous = subscriptions.get(subscription);
        subscriptions.set(subscription, query.key);
        if (previous && previous !== query.key) release(previous);
        return { subscription, ghql: query.compiled.ghql, dependencies: query.dependencies };
      }
      case "unsubscribe": {
        const key = subscriptions.get(message.subscription);
        if (key !== undefined) { subscriptions.delete(message.subscription); release(key); }
        return { subscription: message.subscription };
      }
      case "state":
        return applyState(message, false);
      case "registerMetric": {
        const { metric, sql, interval, capacity } = message;
        if (!metrics.has(metric) && metrics.size >= MAX_METRICS) throw new RangeError(`at most ${MAX_METRICS} metrics are allowed`);
        const column = checkMetric(metric, sql, interval, capacity);
        const query = prepare(sql);
        const previous = metrics.get(metric);
        if (previous?.sql === sql && previous.interval === interval && previous.capacity === capacity) return { metric, retained: true };
        metrics.set(metric, { sql, key: query.key, interval, capacity, column, next: 0, sequence: 0, samples: [] });
        if (previous?.samples.length) invalidate(["observations"]);
        if (previous && previous.key !== query.key) release(previous.key);
        return { metric, retained: false };
      }
      case "removeMetric": {
        const previous = metrics.get(message.metric);
        if (previous) { metrics.delete(message.metric); release(previous.key); if (previous.samples.length) invalidate(["observations"]); }
        return { metric: message.metric };
      }
      case "history": {
        const metric = metrics.get(message.metric);
        if (!metric) throw new Error(`unknown metric ${message.metric}`);
        if (!Number.isInteger(message.limit) || message.limit < 1 || message.limit > 256) throw new RangeError("history limit must be between 1 and 256");
        return structuredClone({ metric: message.metric, generation, samples: metric.samples.slice(-message.limit) });
      }
      case "listMetrics":
        return { metrics: [...metrics].map(([id, value]) => ({ id, type: "number", column: value.column,
          extension: id.includes(":") ? id.slice(0, id.indexOf(":")) : null, sql: value.sql, interval: value.interval,
          capacity: value.capacity, retained: value.samples.length })) };
      case "reset":
        for (const key of Object.keys(tables)) delete tables[key];
        for (const query of queries.values()) query.result = null;
        for (const metric of metrics.values()) { metric.samples = []; metric.next = 0; metric.sequence = 0; }
        observationRows = null;
        revision = -1;
        simulationTime = 0;
        simulation = null;
        simulationStateRevision = null;
        lastSnapshot = null;
        return { generation: ++generation };
      case "snapshot": {
        if (revision < 0) throw new Error("no simulation state has been supplied");
        const requested = message.subscriptions;
        if (!Array.isArray(requested) || requested.length > MAX_SUBSCRIPTIONS || new Set(requested).size !== requested.length) throw new TypeError("subscriptions must be a bounded list of distinct identifiers");
        for (const id of requested) if (!subscriptions.has(id)) throw new Error(`unknown subscription ${id}`);
        const results = requested.map(subscription => {
          const { rows: data, durationMs } = execute(subscriptions.get(subscription));
          return { subscription, rows: data, durationMs };
        });
        return structuredClone({ simulation, generation, revision, time: simulationTime, results });
      }
      case "diagnostics":
        return { simulation, generation, revision, time: simulationTime, subscriptions: subscriptions.size, queries: queries.size, metrics: metrics.size,
          dashboards: dashboards.size, hits, misses, invalidations, totalQueryMs, lastSnapshot,
          history: { samples: [...metrics.values()].reduce((sum, metric) => sum + metric.samples.length, 0),
            capacity: [...metrics.values()].reduce((sum, metric) => sum + metric.capacity, 0) } };
      default:
        throw new TypeError("unknown analytics operation");
    }
  }
  return { dispatch };
}
