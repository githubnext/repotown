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

// A small positive reading must not look like zero on a log axis.
function chartNumber(value, options) {
  if (options.decimals == null && value && Math.abs(value) < 0.001) {
    const number = Number(value.toPrecision(4)).toExponential();
    return options.unit ? `${number} ${options.unit}` : number;
  }
  return formatted(value, options);
}

function requireColumn(result, name) {
  if (!result.columns.some(column => column.name === name)) {
    throw new TypeError(`query ${result.id} does not select column ${name}`);
  }
}

function fraction(value, min, max) {
  if (min === max) return 0.5;
  // Finite endpoints can still overflow when they straddle zero.
  if (!Number.isFinite(max - min)) return (value / 2 - min / 2) / (max / 2 - min / 2);
  return (value - min) / (max - min);
}

function barChart(results, options) {
  const field = options.xField ?? "label", valueField = options.valueField ?? "value";
  let min = 0, max = 0;
  const bars = results.flatMap(result => {
    requireColumn(result, field);
    requireColumn(result, valueField);
    return result.rows.map(row => {
      const label = formatted(row[field], {}), value = row[valueField] ?? null;
      if (value !== null) {
        if (!Number.isFinite(value)) throw new TypeError(`query ${result.id}: ${valueField} must be numeric`);
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
      return { label: results.length > 1 ? `${result.id}: ${label}` : label, value, text: chartNumber(value, options) };
    });
  });
  const zero = fraction(0, min, max);
  return { zero, bars: bars.map(bar => ({ ...bar, end: bar.value === null ? null : fraction(bar.value, min, max) })) };
}

function histogram(result, options) {
  const field = options.valueField ?? "value";
  requireColumn(result, field);
  const values = result.rows.map(row => row[field]).filter(value => value != null);
  if (values.some(value => !Number.isFinite(value))) throw new TypeError(`query ${result.id}: ${field} must be numeric`);
  if (!values.length) return { query: result.id, bins: [], total: 0 };
  const min = Math.min(...values), max = Math.max(...values);
  const count = min === max ? 1 : options.bins ?? Math.ceil(Math.sqrt(values.length));
  const edge = i => Number.isFinite(max - min) ? min + (max - min) * (i / count) :
    min * (1 - i / count) + max * (i / count);
  const bins = Array.from({ length: count }, (_, i) => ({
    low: i ? edge(i) : min, high: i === count - 1 ? max : edge(i + 1), count: 0,
  }));
  // Internal edges belong to the bin on the right; include the maximum in the last bin.
  for (const value of values) (bins.find(bin => value < bin.high) ?? bins.at(-1)).count++;
  const peak = Math.max(...bins.map(bin => bin.count));
  const domain = { start: chartNumber(min, options), end: chartNumber(max, options), minimum: "0", maximum: String(peak) };
  return { query: result.id, total: values.length, domain, bins: bins.map((bin, i) => {
    const label = min === max ? domain.start :
      `[${chartNumber(bin.low, options)}, ${chartNumber(bin.high, options)}${i === count - 1 ? "]" : ")"}`;
    return { ...bin, y: bin.count / peak, text: `${label}: ${bin.count}` };
  }) };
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
    if (kind === "bar") return { id, kind, ...barChart(results, options), error: null };
    if (kind === "histogram") return { id, kind, histograms: results.map(result => histogram(result, options)), error: null };
    const timed = kind === "timeseries", log = kind === "logline";
    const xField = timed ? options.timeField ?? "time" : options.xField ?? "x", valueField = options.valueField ?? "value";
    const xFormat = { unit: options.xUnit ?? (timed ? "s" : undefined) };
    const format = timed ? formatted : chartNumber;
    const byKey = new Map();
    for (const result of results) {
      requireColumn(result, xField);
      requireColumn(result, valueField);
      if (options.seriesField) requireColumn(result, options.seriesField);
      for (const row of result.rows) {
        const xValue = row[xField], value = row[valueField] ?? null;
        if (!Number.isFinite(xValue)) throw new TypeError(`query ${result.id}: ${xField} must be numeric`);
        if (value !== null && !Number.isFinite(value)) throw new TypeError(`query ${result.id}: ${valueField} must be numeric`);
        if (timed && !options.xUnit && (xValue < range.start || xValue > range.end)) continue;
        const label = options.seriesField ? String(row[options.seriesField] ?? "No data") : result.id;
        const key = JSON.stringify([result.id, label]);
        if (!byKey.has(key)) {
          if (byKey.size >= MAX_SERIES) throw new RangeError(`panel exceeds ${MAX_SERIES} series`);
          byKey.set(key, { query: result.id, label, points: [] });
        }
        byKey.get(key).points.push({ xValue, value });
      }
    }
    const series = [...byKey.values()].sort((a, b) => a.query < b.query ? -1 : a.query > b.query ? 1 :
      a.label < b.label ? -1 : a.label > b.label ? 1 : 0);
    for (const item of series) {
      item.points.sort((a, b) => a.xValue - b.xValue);
      if (options.transform === "rate") {
        let previous = null;
        item.points = item.points.map(point => {
          const current = point.value === null ? null : point;
          const value = current && previous && current.xValue > previous.xValue && current.value >= previous.value ?
            (current.value - previous.value) / (current.xValue - previous.xValue) : null;
          if (value !== null && !Number.isFinite(value)) throw new RangeError("rate produced a non-finite result");
          previous = current;
          return { ...point, value };
        });
      }
    }
    const plottable = value => value !== null && (!log || value > 0);
    const scale = value => log ? Math.log10(value) : value;
    let minX = Infinity, maxX = -Infinity, minValue = Infinity, maxValue = -Infinity;
    for (const item of series) for (const point of item.points) {
      minX = Math.min(minX, point.xValue); maxX = Math.max(maxX, point.xValue);
      if (plottable(point.value)) { minValue = Math.min(minValue, point.value); maxValue = Math.max(maxValue, point.value); }
    }
    for (const item of series) {
      item.points = item.points.map(({ xValue, value }) => ({
        ...(timed ? { time: xValue } : { xValue }), value,
        x: fraction(xValue, minX, maxX),
        y: plottable(value) ? fraction(scale(value), scale(minValue), scale(maxValue)) : null,
        text: `${format(xValue, xFormat)}: ${format(value, options)}`,
      }));
    }
    const domain = series.length ? {
      start: format(minX, xFormat), end: format(maxX, xFormat),
      minimum: minValue === Infinity ? "No data" : format(minValue, options),
      maximum: maxValue === -Infinity ? "No data" : format(maxValue, options),
    } : null;
    return { id, kind, series, domain, error: null };
  } catch (error) {
    return { id, kind, error: error.message };
  }
}
