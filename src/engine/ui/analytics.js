// Worker-side, read-only SQL execution. Each instance belongs to one viewer.
import { compile, rows, table } from "../query.js";
import { TABLES } from "../minimap.js";
import { compileDashboard } from "./dashboard.js";

export const ANALYTICS_PROTOCOL = "repotown.analytics/1";
const MAX_SUBSCRIPTIONS = 32, MAX_ROWS = 10000, MAX_METRICS = 16, MAX_SAMPLES = 1024, MAX_DASHBOARDS = 16;

/**
 * @typedef {{ op: "subscribe", subscription: string, sql: string } |
 *   { op: "unsubscribe", subscription: string } |
 *   { op: "state", revision: number, time: number, tables: Record<string, object[]> } |
 *   { op: "snapshot", subscriptions: string[] } |
 *   { op: "validateDashboard", definition: object } |
 *   { op: "installDashboard", dashboard: string, definition: object } |
 *   { op: "removeDashboard", dashboard: string } |
 *   { op: "dashboardSnapshot", dashboard: string } |
 *   { op: "registerMetric", metric: string, sql: string, interval: number, capacity: number } |
 *   { op: "removeMetric", metric: string } |
 *   { op: "history", metric: string, limit: number } |
 *   { op: "reset" } |
 *   { op: "diagnostics" }} AnalyticsMessage
 */

export function createAnalytics() {
  const subscriptions = new Map(), metrics = new Map(), dashboards = new Map(), queries = new Map(), tables = Object.create(null);
  let revision = -1, simulationTime = 0, generation = 0, definitionSerial = 0, hits = 0, misses = 0, invalidations = 0;

  function release(key) {
    if (![...subscriptions.values()].includes(key) && ![...metrics.values()].some(metric => metric.sql === key) &&
        ![...dashboards.values()].some(dashboard => dashboard.queries.some(query => query.sql === key))) queries.delete(key);
  }
  function prepare(sql) {
    if (typeof sql !== "string") throw new TypeError("sql must be a string");
    const existing = queries.get(sql);
    if (existing) return existing;
    const compiled = compile(sql, { tables: TABLES });
    const query = { compiled, dependencies: [...new Set(compiled.selects.map(select => select.table))], result: null };
    queries.set(sql, query);
    return query;
  }
  function execute(key) {
    const query = queries.get(key);
    if (query.result) { hits++; return query.result; }
    for (const name of query.dependencies) if (!Object.hasOwn(tables, name)) throw new Error(`table ${name} is unavailable at revision ${revision}`);
    misses++;
    const root = Object.fromEntries(TABLES.map(name => [name, args => table(tables[name] ?? [], args)]));
    const start = performance.now();
    const result = rows(query.compiled, root);
    if (result.length > MAX_ROWS) throw new RangeError(`query result exceeds ${MAX_ROWS} rows`);
    query.result = { rows: result, durationMs: performance.now() - start };
    return query.result;
  }
  /** @param {AnalyticsMessage} message */
  function dispatch(message) {
    switch (message.op) {
      case "validateDashboard":
        return compileDashboard(message.definition);
      case "installDashboard": {
        const { dashboard } = message;
        if (typeof dashboard !== "string" || !/^[a-z][a-z0-9.-]{0,63}:[a-z][a-z0-9.-]{0,63}$/.test(dashboard)) throw new TypeError("dashboard must be an extension:contribution identifier");
        const previous = dashboards.get(dashboard);
        if (!previous && dashboards.size >= MAX_DASHBOARDS) throw new RangeError(`at most ${MAX_DASHBOARDS} dashboards are allowed`);
        const candidate = compileDashboard(message.definition);
        const total = [...dashboards.entries()].reduce((sum, [id, value]) => sum + (id === dashboard ? 0 : value.queries.length), candidate.queries.length);
        if (total > MAX_SUBSCRIPTIONS) throw new RangeError(`dashboards may contain at most ${MAX_SUBSCRIPTIONS} queries in total`);
        for (const query of candidate.queries) prepare(query.sql);
        const definitionRevision = ++definitionSerial;
        dashboards.set(dashboard, { ...candidate, definitionRevision });
        for (const query of previous?.queries ?? []) release(query.sql);
        return { dashboard, definitionRevision, queries: candidate.queries };
      }
      case "removeDashboard": {
        const previous = dashboards.get(message.dashboard);
        if (previous) {
          dashboards.delete(message.dashboard);
          for (const query of previous.queries) release(query.sql);
        }
        return { dashboard: message.dashboard };
      }
      case "dashboardSnapshot": {
        if (revision < 0) throw new Error("no simulation state has been supplied");
        const dashboard = dashboards.get(message.dashboard);
        if (!dashboard) throw new Error(`unknown dashboard ${message.dashboard}`);
        let size = 0;
        const results = dashboard.queries.map(query => {
          try {
            const result = execute(query.sql);
            size += result.rows.length;
            if (size > MAX_ROWS) throw new RangeError(`dashboard result exceeds ${MAX_ROWS} rows`);
            return { panel: query.panel, id: query.id, rows: result.rows, error: null, durationMs: result.durationMs };
          } catch (error) {
            return { panel: query.panel, id: query.id, rows: null, error: error.message, durationMs: null };
          }
        });
        return structuredClone({ dashboard: message.dashboard, definitionRevision: dashboard.definitionRevision,
          generation, revision, time: simulationTime, results });
      }
      case "subscribe": {
        const { subscription, sql } = message;
        if (typeof subscription !== "string" || !/^[a-zA-Z0-9._:-]{1,128}$/.test(subscription)) throw new TypeError("subscription must be a nonempty identifier");
        if (!subscriptions.has(subscription) && subscriptions.size >= MAX_SUBSCRIPTIONS) throw new RangeError(`at most ${MAX_SUBSCRIPTIONS} subscriptions are allowed`);
        prepare(sql);
        const previous = subscriptions.get(subscription);
        subscriptions.set(subscription, sql);
        if (previous && previous !== sql) release(previous);
        const query = queries.get(sql);
        return { subscription, ghql: query.compiled.ghql, dependencies: query.dependencies };
      }
      case "unsubscribe": {
        const key = subscriptions.get(message.subscription);
        if (key !== undefined) { subscriptions.delete(message.subscription); release(key); }
        return { subscription: message.subscription };
      }
      case "state": {
        if (!Number.isSafeInteger(message.revision) || message.revision <= revision) throw new RangeError("state revision must increase");
        if (!Number.isFinite(message.time) || message.time < 0 || message.time > 1e12) throw new RangeError("simulation time must be between 0 and 1e12");
        if (revision >= 0 && message.time < simulationTime) throw new RangeError("simulation time cannot go backwards without reset");
        if (!message.tables || typeof message.tables !== "object" || Array.isArray(message.tables)) throw new TypeError("tables must be an object");
        const changes = Object.entries(message.tables);
        for (const [name, value] of changes) {
          if (!TABLES.includes(name)) throw new TypeError(`unknown table ${name}`);
          if (!Array.isArray(value) || value.length > MAX_ROWS) throw new RangeError(`${name} must contain at most ${MAX_ROWS} rows`);
          if (value.some(row => !row || typeof row !== "object" || Array.isArray(row))) throw new TypeError(`${name} rows must be objects`);
        }
        const copied = structuredClone(message.tables);
        for (const [name] of changes) tables[name] = copied[name];
        revision = message.revision;
        simulationTime = message.time;
        const changed = new Set(changes.map(([name]) => name));
        for (const query of queries.values()) if (query.result && query.dependencies.some(name => changed.has(name))) {
          query.result = null;
          invalidations++;
        }
        const errors = [];
        for (const [id, metric] of metrics) {
          if (simulationTime < metric.next) continue;
          let value = null, error = null;
          try {
            const result = execute(metric.sql).rows;
            if (result.length !== 1) throw new Error("metric query must return exactly one row");
            value = result[0][metric.column] ?? null;
            if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) throw new TypeError("metric result must be a finite number or null");
          } catch (failure) {
            value = null;
            error = failure.message;
            errors.push({ metric: id, error });
          }
          metric.samples.push({ time: simulationTime, revision, value, error });
          if (metric.samples.length > metric.capacity) metric.samples.shift();
          metric.next = simulationTime + metric.interval;
        }
        return { generation, revision, time: simulationTime, errors };
      }
      case "registerMetric": {
        const { metric, sql, interval, capacity } = message;
        if (typeof metric !== "string" || !/^[a-zA-Z0-9._:-]{1,128}$/.test(metric)) throw new TypeError("metric must be a nonempty identifier");
        if (!metrics.has(metric) && metrics.size >= MAX_METRICS) throw new RangeError(`at most ${MAX_METRICS} metrics are allowed`);
        if (!Number.isFinite(interval) || interval <= 0 || interval > 1e9) throw new RangeError("metric interval must be in (0, 1e9]");
        if (!Number.isInteger(capacity) || capacity < 1 || capacity > MAX_SAMPLES) throw new RangeError(`metric capacity must be between 1 and ${MAX_SAMPLES}`);
        const query = prepare(sql);
        const select = query.compiled.selects[0];
        if (query.compiled.selects.length !== 1 || !select.aggregate || select.columns.length !== 1) {
          release(sql);
          throw new TypeError("metric query must select one aggregate column");
        }
        const previous = metrics.get(metric);
        if (previous?.sql === sql && previous.interval === interval && previous.capacity === capacity) return { metric, retained: true };
        metrics.set(metric, { sql, interval, capacity, column: select.columns[0], next: 0, samples: [] });
        if (previous && previous.sql !== sql) release(previous.sql);
        return { metric, retained: false };
      }
      case "removeMetric": {
        const previous = metrics.get(message.metric);
        if (previous) { metrics.delete(message.metric); release(previous.sql); }
        return { metric: message.metric };
      }
      case "history": {
        const metric = metrics.get(message.metric);
        if (!metric) throw new Error(`unknown metric ${message.metric}`);
        if (!Number.isInteger(message.limit) || message.limit < 1 || message.limit > 256) throw new RangeError("history limit must be between 1 and 256");
        return structuredClone({ metric: message.metric, generation, samples: metric.samples.slice(-message.limit) });
      }
      case "reset":
        for (const key of Object.keys(tables)) delete tables[key];
        for (const query of queries.values()) query.result = null;
        for (const metric of metrics.values()) { metric.samples = []; metric.next = 0; }
        revision = -1;
        simulationTime = 0;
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
        return structuredClone({ generation, revision, time: simulationTime, results });
      }
      case "diagnostics":
        return { generation, revision, time: simulationTime, subscriptions: subscriptions.size, queries: queries.size, metrics: metrics.size, dashboards: dashboards.size, hits, misses, invalidations };
      default:
        throw new TypeError("unknown analytics operation");
    }
  }
  return { dispatch };
}
