// Runs in the analytics worker, never in the renderer.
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

function progress(result, options) {
  const { max: fixed, maxField, tone = "accent", thresholds = [] } = options.progress;
  if (maxField) requireColumn(result, maxField);
  const value = result.rows[0]?.[options.valueField ?? "value"] ?? null;
  const max = maxField ? result.rows[0]?.[maxField] ?? null : fixed;
  if (max !== null && (typeof max !== "number" || !Number.isFinite(max))) throw new TypeError(`query ${result.id}: ${maxField} must be numeric`);
  const plain = { decimals: options.decimals };
  const text = value === null ? "No data" :
    `${formatted(value, plain)} / ${formatted(max, plain)}${options.unit ? ` ${options.unit}` : ""}`;
  const percent = value === null || !max ? null : Math.min(100, Math.max(0, value / max * 100));
  const reached = thresholds.filter(step => percent !== null && percent >= step.min).sort((a, b) => b.min - a.min)[0];
  return { text, max, progress: { percent, tone: reached?.tone ?? tone } };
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
      const values = results.map(result => {
        requireColumn(result, field);
        if (result.rows.length > 1) throw new RangeError(`query ${result.id}: Stat requires at most one row`);
        const value = result.rows[0]?.[field] ?? null;
        if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) throw new TypeError(`query ${result.id}: ${field} must be numeric`);
        if (!options.progress) return { query: result.id, value, text: formatted(value, options), missing: value === null };
        return { query: result.id, value, missing: value === null, ...progress(result, options) };
      });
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
