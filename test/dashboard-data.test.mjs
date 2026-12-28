import assert from "node:assert/strict";
import { test } from "node:test";
import { preparePanel } from "../src/engine/ui/dashboard-data.js";

const panel = (id, type, options = {}) => ({ id, type, options });
const result = (id, rows, columns) => ({
  id, rows, columns: columns.map(name => ({ name })), error: null,
});
const range = { start: 5, end: 15 };

test("stat and table datasets include formatted values and missing data", () => {
  const stat = preparePanel(panel("count", "stat", { decimals: 1, unit: "pulls" }),
    [result("open", [{ value: 1234.5 }], ["value"]), result("missing", [], ["value"])], range);
  assert.deepEqual(stat.values, [
    { query: "open", value: 1234.5, text: "1,234.5 pulls", missing: false },
    { query: "missing", value: null, text: "No data", missing: true },
  ]);
  const table = preparePanel(panel("items", "table", { columns: [
    { name: "name", label: "Contributor" }, { name: "total", label: "Total", decimals: 0 },
  ] }), [result("contributors", [{ name: "Clover", total: 3 }], ["name", "total"])], range);
  assert.deepEqual(table.tables[0], {
    query: "contributors",
    columns: [{ name: "name", label: "Contributor" }, { name: "total", label: "Total" }],
    rows: [["Clover", "3"]],
  });
  assert.match(preparePanel(panel("bad", "stat"), [result("open", [{ n: 1 }], ["n"])], range).error, /does not select column value/);
});

test("label columns carry their tone map to the renderer", () => {
  const labels = { VERIFIED: "ok", HIGH: "warn" };
  const table = preparePanel(panel("findings", "table", { columns: [
    { name: "status", label: "Status", labels }, { name: "tags", label: "Labels", labels: {} }, { name: "title", label: "Title" },
  ] }), [result("findings", [{ status: "VERIFIED", tags: ["bug", "p1"], title: ["a", "b"] }], ["status", "tags", "title"])], range);
  assert.deepEqual(table.tables[0].columns, [{ name: "status", label: "Status", labels },
    { name: "tags", label: "Labels", labels: {} }, { name: "title", label: "Title" }]);
  assert.deepEqual(table.tables[0].rows, [["VERIFIED", ["bug", "p1"], "a,b"]]);
});

test("progress stats report value over max with the threshold tone", () => {
  const progress = { maxField: "total", tone: "ok", thresholds: [{ min: 50, tone: "warn" }, { min: 90, tone: "fail" }] };
  const stat = (value, total) => preparePanel(panel("load", "stat", { unit: "PRs", progress }),
    [result("load", [{ value, total }], ["value", "total"])], range).values[0];
  assert.deepEqual([stat(3, 10).text, stat(3, 10).progress], ["3 / 10 PRs", { percent: 30, tone: "ok" }]);
  assert.deepEqual(stat(6, 10).progress, { percent: 60, tone: "warn" });
  assert.deepEqual(stat(12, 10).progress, { percent: 100, tone: "fail" });
  assert.deepEqual(stat(0, 0).progress, { percent: null, tone: "ok" });
});

test("time series share a domain, sort points and preserve missing observations", () => {
  const data = preparePanel(panel("trend", "timeseries", { seriesField: "team", unit: "PRs" }), [
    result("throughput", [
      { time: 12, value: 4, team: "A" }, { time: 6, value: null, team: "A" },
      { time: 8, value: 2, team: "B" }, { time: 3, value: 99, team: "B" },
    ], ["time", "value", "team"]),
  ], range);
  assert.equal(data.error, null);
  assert.deepEqual(data.domain, { start: "6 s", end: "12 s", minimum: "2 PRs", maximum: "4 PRs" });
  assert.deepEqual(data.series.map(series => series.label), ["A", "B"]);
  assert.deepEqual(data.series[0].points, [
    { time: 6, value: null, x: 0, y: null, text: "6 s: No data" },
    { time: 12, value: 4, x: 1, y: 1, text: "12 s: 4 PRs" },
  ]);
  assert.equal(data.series[1].points[0].y, 0);
  assert.deepEqual(data.distribution.boxes.map(box => [box.label, box.count, box.median]), [["A", 1, 4], ["B", 1, 2]]);
});

test("fixed-axis lines and scatter keep out-of-window and coincident points on a shared scale", () => {
  const rows = [result("q", [
    { step: 30, value: 6, team: "A" }, { step: -10, value: 2, team: "A" },
    { step: 0, value: 4, team: "B" }, { step: 0, value: null, team: "B" },
  ], ["step", "value", "team"])];
  for (const type of ["line", "scatter"]) {
    const data = preparePanel(panel("plot", type, { seriesField: "team", xField: "step" }), rows, range);
    assert.deepEqual(data.domain, { start: "-10", end: "30", minimum: "2", maximum: "6" });
    assert.deepEqual(data.series.map(s => s.points.map(p => [p.x, p.y])), [[[0, 0], [1, 1]], [[0.25, 0.5], [0.25, null]]]);
  }
});

test("log lines space powers evenly, keep original readings and leave gaps at nonpositive values", () => {
  const plot = values => preparePanel(panel("size", "logline", { unit: "lines" }),
    [result("q", values.map((value, x) => ({ x, value })), ["x", "value"])], range);
  const data = plot([1, 10, 100, 0, -1, null]);
  assert.deepEqual(data.series[0].points.map(p => p.y), [0, 0.5, 1, null, null, null]);
  assert.equal(data.series[0].points[4].text, "4: -1 lines");
  assert.deepEqual([data.distribution.boxes[0].count, data.distribution.boxes[0].median], [3, 10]);
  assert.deepEqual(data.domain, { start: "0", end: "5", minimum: "1 lines", maximum: "100 lines" });
  assert.equal(plot([0, 0.1]).series[0].points[1].y, 0.5);
  assert.equal(plot([0.00001, 1]).domain.minimum, "1e-5 lines");
  assert.equal(plot([0, null]).domain.maximum, "No data");
});

test("bars keep query order and scale both signs from a common zero", () => {
  const plot = values => preparePanel(panel("change", "bar", { xField: "name", valueField: "delta" }),
    [result("q", values.map((delta, i) => ({ name: `PR ${i}`, delta })), ["name", "delta"])], range);
  const data = plot([3, -1, null, 0]);
  assert.ok("bars" in data);
  assert.equal(data.zero, 0.25);
  assert.deepEqual(data.bars.map(b => [b.label, b.end]), [["PR 0", 1], ["PR 1", 0], ["PR 2", null], ["PR 3", 0.25]]);
  const zero = plot([0]);
  assert.ok("bars" in zero);
  assert.equal(zero.bars[0].end, zero.zero);
  assert.match(plot(["three"]).error, /delta must be numeric/);
});

test("mean bars group observations and include both confidence limits on the signed scale", () => {
  const rows = [8, -4, null, 0, 4].map(value => ({ arm: "varying", value }));
  rows.push({ arm: "same", value: 4 }, { arm: "same", value: 4 }, { arm: "empty", value: null });
  const data = preparePanel(panel("means", "bar", { xField: "arm", meanInterval: true }),
    [result("seeds", rows, ["arm", "value"])], range);
  assert.ok("bars" in data);
  assert.equal(data.zero, 0.25);
  assert.deepEqual(data.bars.map(bar => [bar.label, bar.count, bar.value, bar.end, bar.whisker]), [
    ["varying", 4, 2, 0.5, [0, 1]], ["same", 2, 4, 0.75, undefined], ["empty", 0, null, null, undefined],
  ]);
  assert.equal(data.bars[0].interval, "95% CI -2 to 6");
});

test("a missing group key cannot pool samples with the literal No data label", () => {
  const rows = [{ label: null, value: 1 }, { label: "No data", value: 20 }];
  const data = preparePanel(panel("means", "bar", { meanInterval: true }),
    [result("seeds", rows, ["label", "value"])], range);
  assert.ok("bars" in data);
  assert.deepEqual(data.bars.map(bar => [bar.label, bar.value, bar.count, bar.whisker]), [
    ["No data (missing)", 1, 1, undefined], ["No data", 20, 1, undefined],
  ]);
});

test("rounding cannot place a bootstrap mean outside tightly clustered samples", () => {
  const large = Number.MAX_VALUE / 100 * (1 - Number.EPSILON);
  for (const values of [[...Array(100).fill(0.1), 0.10000000000000002], [large * 0.9999999999999999, ...Array(99).fill(large)]]) {
    const data = preparePanel(panel("spread", "boxplot", { meanInterval: true }),
      [result("seeds", values.map(value => ({ value })), ["value"])], range);
    assert.ok("boxes" in data);
    const { mean, ci95, x } = data.boxes[0];
    for (const value of [mean, ...ci95]) assert.ok(value >= values[0] && value <= values.at(-1));
    for (const position of [x.mean, ...x.ci95]) assert.ok(position >= 0 && position <= 1);
  }
});

test("histograms count each sample once, including boundaries, empty bins and constant inputs", () => {
  const plot = (values, bins = undefined) => preparePanel(panel("dist", "histogram", { valueField: "size", bins }),
    [result("q", values.map(size => ({ size })), ["size"])], range);
  const [dist] = plot([-2, -1, -1, null, 1, 2], 4).histograms;
  assert.equal(dist.total, 5);
  assert.deepEqual(dist.bins.map(b => [b.low, b.high, b.count, b.y]), [
    [-2, -1, 1, 0.5], [-1, 0, 2, 1], [0, 1, 0, 0], [1, 2, 2, 1],
  ]);
  assert.equal(dist.bins.at(-1).text, "[1, 2]: 2");
  assert.equal(plot([0, 1, 2, 3, 4]).histograms[0].bins.length, 3);
  assert.deepEqual(plot([7, 7], 8).histograms[0].bins.map(b => b.count), [2]);
  assert.deepEqual(plot([null]).histograms[0].bins, []);
  assert.match(plot(["many"]).error, /size must be numeric/);
});

test("box plots interpolate quartiles and share a scale across targets without pooling series", () => {
  const plot = values => preparePanel(panel("spread", "boxplot", {
    valueField: "delta", seriesField: "arm", unit: "s", decimals: 1, meanInterval: true,
  }), [
    result("a", [...values.map(delta => ({ arm: "left", delta })), { arm: "right", delta: 12 }], ["arm", "delta"]),
    result("b", [{ arm: "left", delta: null }], ["arm", "delta"]),
  ], range);
  const data = plot([8, -4, null, 0, 4]);
  assert.ok("boxes" in data);
  assert.deepEqual(data.domain, { start: "-4.0 s", end: "12.0 s" });
  const [left, right, missing] = data.boxes;
  assert.deepEqual([left.label, left.count, left.min, left.q1, left.median, left.q3, left.max, left.mean],
    ["a: left", 4, -4, -1, 2, 5, 8, 2]);
  assert.deepEqual([left.x.min, left.x.median, left.x.max, right.x.median], [0, 0.375, 0.75, 1]);
  assert.deepEqual(left.ci95, [-2, 6]);
  assert.deepEqual(left.x.ci95, [0.125, 0.625]);
  assert.deepEqual(plot([-4, 0, 4, 8]), data);
  assert.match(data.readings, /Q1 -1\.0 s · Median 2\.0 s · Q3 5\.0 s/);
  assert.equal(right.ci95, null);
  assert.deepEqual(missing, { label: "b: left", count: 0, text: "No data" });
  assert.match(plot(["4"]).error, /delta must be numeric/);
});

test("box plots distinguish empty, constant and extreme samples and bound group count", () => {
  const plot = values => preparePanel(panel("spread", "boxplot"), [result("q", values.map(value => ({ value })), ["value"])], range);
  assert.equal(plot([]).domain, null);
  const same = plot([7, 7, 7]), wide = plot([-Number.MAX_VALUE, Number.MAX_VALUE]);
  assert.ok("boxes" in same && "boxes" in wide);
  const constant = same.boxes[0];
  assert.deepEqual([constant.count, constant.x.min, constant.x.max, constant.ci95], [3, 0.5, 0.5, null]);
  const extremes = wide.boxes[0];
  assert.deepEqual([extremes.median, extremes.x.median, extremes.ci95], [0, 0.5, null]);
  assert.ok(Number.isFinite(extremes.q1) && Number.isFinite(extremes.q3));
  const rows = Array.from({ length: 65 }, (_, arm) => ({ arm, value: 1 }));
  assert.match(preparePanel(panel("spread", "boxplot", { seriesField: "arm" }),
    [result("q", rows, ["arm", "value"])], range).error, /64 series/);
});

test("presentation reports invalid data and bounded result violations", () => {
  assert.match(preparePanel(panel("bad", "stat"), [result("q", [{ value: "invalid" }], ["value"])], range).error, /must be numeric/);
  assert.match(preparePanel(panel("bad", "table"), [result("q", Array(1001).fill({ value: 1 }), ["value"])], range).error, /1000 display rows/);
  assert.match(preparePanel(panel("bad", "table"), [result("q", Array(1000).fill({ value: 1 }),
    Array.from({ length: 51 }, (_, index) => `field${index}`))], range).error, /50000 result cells/);
  assert.match(preparePanel(panel("bad", "stat"), [{ ...result("q", [], []), error: "unavailable" }], range).error, /query q: unavailable/);
});

test("time-series rate uses simulation seconds and leaves gaps for missing or reset counters", () => {
  const data = preparePanel(panel("rate", "timeseries", { transform: "rate", unit: "pulls/s" }), [
    result("merged", [
      { time: 12, value: 5 }, { time: 5, value: 1 }, { time: 7, value: 3 },
      { time: 8, value: null }, { time: 10, value: 4 }, { time: 13, value: 1 }, { time: 15, value: 3 },
    ], ["time", "value"]),
  ], range);
  assert.equal(data.error, null);
  assert.deepEqual(data.series[0].points.map(point => point.value), [null, 1, null, null, 0.5, null, 1]);
  assert.equal(data.distribution.boxes[0].count, 3);
  assert.equal(data.distribution.boxes[0].q1, 0.75);
  assert.equal(data.distribution.boxes[0].ci95, null);
  assert.equal(data.domain.maximum, "1 pulls/s");
});

test("activity panels bucket rows into a contribution graph with quartile levels", () => {
  const day = { start: 0, end: 86399 };
  const counted = preparePanel(panel("runs", "activity", { unit: "runs" }),
    [result("A", [{ time: 10 }, { time: 3700 }, { time: 3800 }, { time: 7300 }, { time: 7400 }, { time: 7500 }, { time: 7600 }, { time: 90000 }], ["time"])], day);
  assert.ok("grids" in counted);
  const [grid] = counted.grids;
  assert.equal(grid.bucket, 900, "a day fits 96 fifteen-minute cells");
  assert.equal(grid.cells.length, 96);
  assert.deepEqual([grid.cells[0].value, grid.cells[4].value, grid.cells[8].value], [1, 2, 4]);
  assert.deepEqual([grid.cells[0].level, grid.cells[4].level, grid.cells[8].level, grid.cells[1].level], [1, 2, 4, 0]);
  assert.equal(grid.cells[8].text, "Day 1 02:00: 4 runs");
  assert.equal(grid.summary, "7 runs · busiest Day 1 02:00 (4 runs)", "rows outside the range are ignored");
  assert.equal(grid.rows, 7);
  assert.equal(grid.tone, "ok");

  const options = { bucket: "1h", rows: 4, tone: "info" };
  const summed = preparePanel(panel("sum", "activity", options), [result("A", [{ time: 10, value: 3 }, { time: 20, value: 2 }], ["time", "value"])], day);
  assert.ok("grids" in summed);
  assert.deepEqual([summed.grids[0].cells.length, summed.grids[0].cells[0].value, summed.grids[0].rows, summed.grids[0].tone], [24, 5, 4, "info"]);
  const peak = preparePanel(panel("max", "activity", { bucket: "1h", aggregate: "max" }),
    [result("A", [{ time: 10, value: 3 }, { time: 20, value: 2 }], ["time", "value"])], day);
  assert.ok("grids" in peak);
  assert.equal(peak.grids[0].cells[0].value, 3);
  assert.equal(peak.grids[0].summary, "Peak 3 at Day 1 00:00");
  // Counter readings before the range are a baseline; a reset adds nothing.
  const increase = preparePanel(panel("merged", "activity", { bucket: "1h", aggregate: "increase" }), [result("A", [
    { time: 3600, value: 7 }, { time: 7200, value: 4 }, { time: 7300, value: 6 }, { time: 0, value: 5 },
  ], ["time", "value"])], { start: 1800, end: 10799 });
  assert.ok("grids" in increase);
  assert.deepEqual(increase.grids[0].cells.map(cell => cell.value), [0, 2, 2]);
  assert.match(preparePanel(panel("bad", "activity", { aggregate: "max" }), [result("A", [{ time: 1 }], ["time"])], day).error,
    /does not select column value/);
  const wide = preparePanel(panel("wide", "activity", { bucket: "1m" }), [result("A", [], ["time"])], { start: 0, end: 2592000 });
  assert.ok("grids" in wide);
  const widened = wide.grids[0];
  assert.deepEqual([widened.bucket, widened.cells.length, widened.bucketText], [10800, 241, "3 hours"],
    "a longer selected range widens the minimum bucket instead of failing");
});

test("calendar activity aligns daily cells to UTC dates and preserves partial days", () => {
  const options = { layout: "calendar", calendar: { startDate: "2026-12-25T16:00:00Z", dayLength: 20 }, unit: "runs" };
  const data = preparePanel(panel("calendar", "activity", options),
    [result("A", [1, 8, 28, 48, 49].map(time => ({ time })), ["time"])], { start: 0, end: 60 });
  assert.equal(data.error, null);
  assert.ok("grids" in data && "layout" in data);
  const [grid] = data.grids;
  assert.equal(data.layout, "calendar");
  assert.deepEqual(grid.cells.map(cell => [cell.date, cell.value, cell.partial]), [
    ["2026-12-25", 1, true], ["2026-12-26", 1, false],
    ["2026-12-27", 1, false], ["2026-12-28", 2, true],
  ]);
  assert.equal(grid.months[0].title, "December 2026 UTC");
  assert.equal(grid.cells[0].display, "1");
  assert.equal(grid.months[0].cells[4].date, "2026-12-25", "Friday appears in the fifth weekday column");
  assert.equal(grid.summary, "5 runs · busiest 2026-12-28 UTC (2 runs) · * partial day");
  assert.match(grid.cells[0].text, /2026-12-25 UTC: 1 runs \(partial day\)/);
  const tooWide = preparePanel(panel("wide", "activity", options), [result("A", [], ["time"])], { start: 0, end: 8000 });
  assert.match(tooWide.error, /shorter time range/);
});

test("calendar activity handles leap days and counter baselines", () => {
  const options = { layout: "calendar", calendar: { startDate: "2024-02-28T00:00:00Z", dayLength: 86400 }, aggregate: "increase" };
  const data = preparePanel(panel("calendar", "activity", options), [result("A", [
    { time: 0, value: 4 }, { time: 86400, value: 7 }, { time: 172800, value: 9 },
  ], ["time", "value"])], { start: 1, end: 172800 });
  assert.ok("grids" in data);
  assert.deepEqual(data.grids[0].cells.map(cell => [cell.date, cell.value]),
    [["2024-02-28", 0], ["2024-02-29", 3], ["2024-03-01", 2]]);
  assert.deepEqual(data.grids[0].months.map(month => month.title), ["February 2024 UTC", "March 2024 UTC"]);
});
