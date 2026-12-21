// Runs in the analytics worker, never in the renderer.
import { activityClock, activityLevel, activitySpan } from "./activity.js";

const MAX_CELLS = 50000, MAX_SERIES = 64, MAX_DISPLAY_ROWS = 1000;
const numberFormats = [new Intl.NumberFormat("en-US"), ...Array.from({ length: 7 }, (_, digits) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }))];

function formatted(value, options) {
  if (value == null) return "No data";
  if (typeof value !== "number") return String(value);
  const number = numberFormats[options.decimals == null ? 0 : options.decimals + 1].format(value);
  return options.unit ? `${number} ${options.unit}` : number;
}

function requireColumn(result, name) {
  if (!result.columns.some(column => column.name === name)) {
    throw new TypeError(`query ${result.id} does not select column ${name}`);
  }
}

function progress(result, options, row) {
  const { max: fixed, maxField, tone = "accent", thresholds = [] } = options.progress;
  if (maxField) requireColumn(result, maxField);
  const value = row?.[options.valueField ?? "value"] ?? null;
  const max = maxField ? row?.[maxField] ?? null : fixed;
  if (max !== null && (typeof max !== "number" || !Number.isFinite(max))) throw new TypeError(`query ${result.id}: ${maxField} must be numeric`);
  const plain = { decimals: options.decimals };
  const text = value === null ? "No data" :
    `${formatted(value, plain)} / ${formatted(max, plain)}${options.unit ? ` ${options.unit}` : ""}`;
  const percent = value === null || !max ? null : Math.min(100, Math.max(0, value / max * 100));
  const reached = thresholds.filter(step => percent !== null && percent >= step.min).sort((a, b) => b.min - a.min)[0];
  return { text, max, progress: { percent, tone: reached?.tone ?? tone } };
}

// Nice cell widths for activity panels without options.bucket, smallest first.
const ACTIVITY_STEPS = [1, 5, 10, 30, 60, 300, 900, 1800, 3600, 10800, 21600, 43200, 86400, 604800];
const ACTIVITY_CELLS = 140, MAX_ACTIVITY_CELLS = 371;
const seconds = text => Number(text.slice(0, -1)) * { s: 1, m: 60, h: 3600, d: 86400 }[text.at(-1)];

// One contribution-graph grid per query: zero-aligned simulation-time buckets across the range.
function activity(result, options, range) {
  const timeField = options.timeField ?? "time", valueField = options.valueField ?? "value";
  const aggregate = options.aggregate ?? "sum";
  requireColumn(result, timeField);
  const counted = !options.valueField && aggregate === "sum" && !result.columns.some(column => column.name === valueField);
  if (!counted) requireColumn(result, valueField);
  const cellsFor = step => Math.floor(range.end / step) - Math.floor(range.start / step) + 1;
  // options.bucket is the narrowest cell; a longer viewer-selected range widens it to stay bounded.
  const fit = (least, limit) => ACTIVITY_STEPS.find(width => width >= least && cellsFor(width) <= limit) ??
    Math.max(least, Math.ceil((range.end - range.start + 1) / (limit - 2)));
  const bucket = options.bucket ? seconds(options.bucket) : 1;
  const step = options.bucket && cellsFor(bucket) <= MAX_ACTIVITY_CELLS ? bucket :
    fit(bucket, options.bucket ? MAX_ACTIVITY_CELLS : ACTIVITY_CELLS);
  const count = cellsFor(step);
  const first = Math.floor(range.start / step) * step;
  const values = new Array(count).fill(aggregate === "max" ? null : 0);
  const points = result.rows.map(row => {
    const time = row[timeField], value = counted ? 1 : row[valueField] ?? null;
    if (typeof time !== "number" || !Number.isFinite(time)) throw new TypeError(`query ${result.id}: ${timeField} must be numeric`);
    if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) throw new TypeError(`query ${result.id}: ${valueField} must be numeric`);
    return { time, value };
  });
  // Increases compare consecutive counter readings; a reading before the range is a baseline only.
  if (aggregate === "increase") points.sort((a, b) => a.time - b.time);
  let previous = null;
  for (const { time, value } of points) {
    if (value === null) continue;
    let amount = value;
    if (aggregate === "increase") {
      amount = previous !== null && value >= previous ? value - previous : null;
      previous = value;
    }
    if (amount === null || time < range.start || time > range.end) continue;
    const index = Math.floor(time / step) - Math.floor(range.start / step);
    values[index] = aggregate === "max" ? Math.max(values[index] ?? -Infinity, amount) : values[index] + amount;
  }
  const peak = values.reduce((max, value) => value !== null && value > max ? value : max, 0);
  const busiest = values.findIndex(value => value === peak);
  const total = values.reduce((sum, value) => sum + (value ?? 0), 0);
  const active = values.filter(value => value > 0).length;
  const clock = index => activityClock(first + index * step, step);
  const cells = values.map((value, index) => ({ time: first + index * step, value, level: activityLevel(value, peak),
    text: `${clock(index)}: ${formatted(value ?? 0, options)}` }));
  const summary = !active ? "No activity in this time range" : aggregate === "max" ?
    `Peak ${formatted(peak, options)} at ${clock(busiest)}` :
    `${formatted(total, options)} · busiest ${clock(busiest)} (${formatted(peak, options)})`;
  return { query: result.id, rows: options.rows ?? 7, tone: options.tone ?? "ok", bucket: step,
    bucketText: activitySpan(step), start: clock(0), end: clock(count - 1),
    total: aggregate === "max" ? null : total, peak: active ? peak : null, active, cells, summary };
}

/** Prepare bounded, presentation-ready panel data from evaluated worker results. */
export function preparePanel(panel, results, range) {
  const { id, type: kind, options = {} } = panel;
  try {
    const failed = results.find(result => result.error);
    if (failed) throw new Error(`query ${failed.id}: ${failed.error}`);
    if (results.reduce((sum, result) => sum + result.rows.length, 0) > MAX_DISPLAY_ROWS) {
      throw new RangeError(`panel exceeds ${MAX_DISPLAY_ROWS} display rows; add a SQL limit`);
    }
    const cells = results.reduce((sum, result) => sum + result.rows.length * result.columns.length, 0);
    if (cells > MAX_CELLS) throw new RangeError(`panel exceeds ${MAX_CELLS} result cells`);
    if (kind === "stat") {
      const field = options.valueField ?? "value";
      const values = results.flatMap(result => {
        requireColumn(result, field);
        if (options.seriesField) requireColumn(result, options.seriesField);
        else if (result.rows.length > 1) throw new RangeError(`query ${result.id}: Stat requires at most one row`);
        return (result.rows.length ? result.rows : [null]).map(row => {
          const query = options.seriesField && row ? String(row[options.seriesField] ?? "No data") : result.id;
          const value = row?.[field] ?? null;
          if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) throw new TypeError(`query ${result.id}: ${field} must be numeric`);
          return { query, value, missing: value === null,
            ...(options.progress ? progress(result, options, row) : { text: formatted(value, options) }) };
        });
      });
      if (values.length > MAX_SERIES) throw new RangeError(`Stat exceeds ${MAX_SERIES} series`);
      return { id, kind, values, error: null };
    }
    if (kind === "table") {
      const tables = results.map(result => {
        const columns = options.columns ?? result.columns.map(column => ({ name: column.name, label: column.name }));
        for (const column of columns) requireColumn(result, column.name);
        return {
          query: result.id,
          columns: columns.map(({ name, label, labels }) => ({ name, label, ...(labels && { labels }) })),
          // Label columns keep arrays, such as issue labels, as one label per item.
          rows: result.rows.map(row => columns.map(column => column.labels && Array.isArray(row[column.name]) ?
            row[column.name].map(String) : formatted(row[column.name], { ...options, ...column }))),
        };
      });
      return { id, kind, tables, error: null };
    }
    if (kind === "activity") return { id, kind, grids: results.map(result => activity(result, options, range)), error: null };
    const timeField = options.timeField ?? "time", valueField = options.valueField ?? "value";
    const byKey = new Map();
    for (const result of results) {
      requireColumn(result, timeField);
      requireColumn(result, valueField);
      if (options.seriesField) requireColumn(result, options.seriesField);
      for (const row of result.rows) {
        const time = row[timeField], value = row[valueField] ?? null;
        if (typeof time !== "number" || !Number.isFinite(time)) throw new TypeError(`query ${result.id}: ${timeField} must be numeric`);
        if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) throw new TypeError(`query ${result.id}: ${valueField} must be numeric`);
        if (!options.xUnit && (time < range.start || time > range.end)) continue;
        const label = options.seriesField ? String(row[options.seriesField] ?? "No data") : result.id;
        const key = JSON.stringify([result.id, label]);
        if (!byKey.has(key)) {
          if (byKey.size >= MAX_SERIES) throw new RangeError(`panel exceeds ${MAX_SERIES} series`);
          byKey.set(key, { query: result.id, label, points: [] });
        }
        byKey.get(key).points.push({ time, value });
      }
    }
    const series = [...byKey.values()].sort((a, b) => a.query < b.query ? -1 : a.query > b.query ? 1 :
      a.label < b.label ? -1 : a.label > b.label ? 1 : 0);
    for (const item of series) {
      item.points.sort((a, b) => a.time - b.time);
      if (options.transform === "rate") {
        let previous = null;
        item.points = item.points.map(point => {
          const current = point.value === null ? null : point;
          const value = current && previous && current.time > previous.time && current.value >= previous.value ?
            (current.value - previous.value) / (current.time - previous.time) : null;
          if (value !== null && !Number.isFinite(value)) throw new RangeError("rate produced a non-finite result");
          previous = current;
          return { ...point, value };
        });
      }
    }
    let minTime = Infinity, maxTime = -Infinity, minValue = Infinity, maxValue = -Infinity;
    for (const item of series) for (const point of item.points) {
      minTime = Math.min(minTime, point.time); maxTime = Math.max(maxTime, point.time);
      if (point.value !== null) { minValue = Math.min(minValue, point.value); maxValue = Math.max(maxValue, point.value); }
    }
    for (const item of series) {
      item.points = item.points.map(point => ({
        ...point,
        x: maxTime === minTime ? 0.5 : (point.time - minTime) / (maxTime - minTime),
        y: point.value === null ? null : maxValue === minValue ? 0.5 : (point.value - minValue) / (maxValue - minValue),
        text: `${formatted(point.time, { unit: options.xUnit ?? "s" })}: ${formatted(point.value, options)}`,
      }));
    }
    const domain = series.length ? {
      start: formatted(minTime, { unit: options.xUnit ?? "s" }), end: formatted(maxTime, { unit: options.xUnit ?? "s" }),
      minimum: minValue === Infinity ? "No data" : formatted(minValue, options),
      maximum: maxValue === -Infinity ? "No data" : formatted(maxValue, options),
    } : null;
    return { id, kind, series, domain, error: null };
  } catch (error) {
    return { id, kind, error: error.message };
  }
}
