// TownSignal prepares panel data in the analytics worker. The standalone study catalog shares the statistics.
import { activityClock, activityLevel, activitySpan, calendarOrigin } from "./activity.js";
import { bootstrap, percentile } from "../experiment-statistics.js";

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
  const bars = results.flatMap(result => {
    requireColumn(result, field);
    requireColumn(result, valueField);
    return result.rows.map(row => {
      const label = formatted(row[field], {}), value = row[valueField] ?? null;
      if (value !== null && !Number.isFinite(value)) throw new TypeError(`query ${result.id}: ${valueField} must be numeric`);
      return { label: results.length > 1 ? `${result.id}: ${label}` : label, value, text: chartNumber(value, options) };
    });
  });
  return scaleBars(bars);
}

function scaleBars(bars) {
  const limits = bars.flatMap(bar => bar.value === null ? [] : [bar.value, ...(bar.ci95 ?? [])]);
  const min = Math.min(0, ...limits), max = Math.max(0, ...limits);
  const position = value => fraction(value, min, max);
  return { zero: position(0), bars: bars.map(bar => ({ ...bar, end: bar.value === null ? null : position(bar.value),
    ...(bar.ci95 && { whisker: bar.ci95.map(position) }) })) };
}

function sampleGroups(results, options, series) {
  const field = options.valueField ?? "value";
  const groups = [];
  for (const result of results) {
    requireColumn(result, field);
    if (series) requireColumn(result, series);
    const byLabel = new Map();
    if (!series) byLabel.set(result.id, []);
    for (const row of result.rows) {
      const key = series ? row[series] ?? null : result.id;
      if (!byLabel.has(key)) byLabel.set(key, []);
      const value = row[field];
      if (value == null) continue;
      if (!Number.isFinite(value)) throw new TypeError(`query ${result.id}: ${field} must be numeric`);
      byLabel.get(key).push(value);
    }
    for (const [key, values] of byLabel) {
      if (groups.length >= MAX_SERIES) throw new RangeError(`panel exceeds ${MAX_SERIES} series`);
      const text = String(key ?? "No data");
      const label = typeof key !== "string" && byLabel.has(text) ? `${text} (${key === null ? "missing" : typeof key})` : text;
      groups.push({ label: series && results.length > 1 ? `${result.id}: ${label}` : label, values });
    }
  }
  return groups;
}

// Compensate for cancellation and bound rounding drift, including in resamples.
function sampleMean(values) {
  let sum = 0, correction = 0;
  for (const value of values) {
    const next = sum + value;
    correction += Math.abs(sum) >= Math.abs(value) ? (sum - next) + value : (value - next) + sum;
    sum = next;
  }
  return Math.max(Math.min(...values), Math.min(Math.max(...values), (sum + correction) / values.length));
}

function sampleStats(sorted, options) {
  const min = sorted[0], max = sorted.at(-1);
  // Leave headroom for intermediate sums and rounding when a resample repeats the largest value.
  const magnitude = Math.max(-min, max);
  const scale = magnitude > Number.MAX_VALUE / (2 * sorted.length) ? 2 ** Math.ceil(Math.log2(2 * sorted.length)) : 1;
  const scaled = scale === 1 ? sorted : sorted.map(value => value / scale);
  const restore = value => Math.max(min, Math.min(max, value * scale));
  const mean = restore(sampleMean(scaled));
  const ci95 = options.meanInterval && min !== max ?
    bootstrap(scaled, "TownSignal", 1000, 0.05, sampleMean).map(restore) : null;
  const interval = ci95 ? `95% CI ${chartNumber(ci95[0], options)} to ${chartNumber(ci95[1], options)}` : null;
  return { mean, ci95, interval };
}

function boxPlotData(groups, options) {
  const samples = groups.flatMap(group => group.values);
  const low = Math.min(...samples), high = Math.max(...samples);
  const format = value => chartNumber(value, options);
  const boxes = groups.map(({ label, values }) => {
    const count = values.length;
    if (!count) return { label, count, text: "No data" };
    const sorted = values.toSorted((a, b) => a - b);
    const min = sorted[0], max = sorted.at(-1);
    const q1 = percentile(sorted, 0.25), median = percentile(sorted, 0.5), q3 = percentile(sorted, 0.75);
    const position = value => fraction(value, low, high);
    const x = { min: position(min), q1: position(q1), median: position(median), q3: position(q3), max: position(max) };
    const { mean, ci95, interval } = sampleStats(sorted, options);
    const text = count === 1 ? `Single observation: ${format(min)}` :
      `Min ${format(min)} · Q1 ${format(q1)} · Median ${format(median)} · Q3 ${format(q3)} · Max ${format(max)}`;
    return { label, count, min, q1, median, q3, max, mean, ci95,
      x: ci95 ? { ...x, mean: position(mean), ci95: ci95.map(position) } : x, text,
      center: `Median ${format(median)}`, average: format(mean), interval };
  });
  const domain = samples.length ? { start: format(low), end: format(high) } : null;
  const readings = boxes.filter(box => box.min !== box.max).map(box => `${box.label}\n${box.text}`).join("\n");
  return { boxes, domain, readings };
}

export function meanBarData(groups, options = {}) {
  const bars = groups.map(({ label, values }) => {
    const count = values.length;
    if (!count) return { label, count, value: null, text: "No data" };
    const { mean, ci95, interval } = sampleStats(values.toSorted((a, b) => a - b), { ...options, meanInterval: true });
    return { label, count, value: mean, text: chartNumber(mean, options), ci95, interval };
  });
  return { ...scaleBars(bars), meanInterval: true };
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

function calendarActivity(result, options, range) {
  const origin = calendarOrigin(options.calendar.startDate), dayLength = options.calendar.dayLength;
  if (origin === null || !(dayLength >= 1 && dayLength <= 1e9))
    throw new TypeError("calendar requires a valid UTC startDate and dayLength");
  const absolute = time => origin + time * 86400 / dayLength;
  const bounds = { start: absolute(range.start), end: absolute(range.end) };
  const first = Math.floor(bounds.start / 86400), last = Math.floor(bounds.end / 86400);
  const firstDate = new Date(first * 86400000), lastDate = new Date(last * 86400000);
  if (!Number.isFinite(first) || !Number.isFinite(last) || last - first + 1 > MAX_ACTIVITY_CELLS ||
      !Number.isFinite(firstDate.getTime()) || !Number.isFinite(lastDate.getTime()) ||
      firstDate.getUTCFullYear() < 0 || lastDate.getUTCFullYear() > 9999)
    throw new RangeError("calendar range exceeds 371 days or supported dates; select a shorter time range");
  const timeField = options.timeField ?? "time";
  const rows = result.rows.map(row => {
    const time = row[timeField];
    if (typeof time !== "number" || !Number.isFinite(time)) throw new TypeError(`query ${result.id}: ${timeField} must be numeric`);
    return { ...row, [timeField]: absolute(time) };
  });
  const grid = activity({ ...result, rows }, { ...options, bucket: "1d", rows: 7 }, bounds);
  const months = [], names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  for (const cell of grid.cells) {
    const date = new Date(cell.time * 1000), iso = date.toISOString().slice(0, 10), key = `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
    let month = months.at(-1);
    if (!month || month.key !== key) {
      month = { key, title: `${names[date.getUTCMonth()]} ${date.getUTCFullYear()} UTC`, cells: [] };
      months.push(month);
      month.cells.push(...Array((date.getUTCDay() + 6) % 7).fill(null));
    }
    const partial = cell.time < bounds.start || cell.time + 86400 > bounds.end;
    const value = cell.value === null ? "No data" : formatted(cell.value, options);
    month.cells.push({ ...cell, time: (cell.time - origin) * dayLength / 86400, date: iso,
      day: date.getUTCDate(), partial, display: cell.value === null ? "—" : formatted(cell.value, { decimals: options.decimals }),
      text: `${iso} UTC: ${value}${partial ? " (partial day)" : ""}` });
  }
  for (const month of months) while (month.cells.length % 7) month.cells.push(null);
  const busiest = months.flatMap(month => month.cells).find(cell => cell && cell.value === grid.peak);
  const summary = !grid.active ? "No activity in this time range" : options.aggregate === "max" ?
    `Peak ${formatted(grid.peak, options)} on ${busiest.date} UTC` :
    `${formatted(grid.total, options)} · busiest ${busiest.date} UTC (${formatted(grid.peak, options)})`;
  const cells = months.flatMap(month => month.cells).filter(Boolean);
  return { ...grid, months, cells, start: cells[0].date, end: cells.at(-1).date,
    summary: `${summary}${cells.some(cell => cell.partial) ? " · * partial day" : ""}` };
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
    if (kind === "activity") return { id, kind, ...(options.layout === "calendar" && { layout: "calendar" }),
      grids: results.map(result => options.layout === "calendar" ? calendarActivity(result, options, range) : activity(result, options, range)), error: null };
    if (kind === "bar") {
      const data = options.meanInterval ? meanBarData(sampleGroups(results, options, options.xField ?? "label"), options) :
        barChart(results, options);
      return { id, kind, ...data, error: null };
    }
    if (kind === "boxplot") return { id, kind, ...boxPlotData(sampleGroups(results, options, options.seriesField), options), error: null };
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
    const distribution = boxPlotData(series.map(({ query, label, points }) => ({
      label: options.seriesField && results.length > 1 ? `${query}: ${label}` : label,
      values: points.filter(point => point.y !== null).map(point => point.value),
    })), options);
    return { id, kind, series, domain, distribution, error: null };
  } catch (error) {
    return { id, kind, error: error.message };
  }
}
