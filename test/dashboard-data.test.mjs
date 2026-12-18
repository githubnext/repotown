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
  assert.equal(data.domain.maximum, "1 pulls/s");
});

test("activity panels bucket rows into a contribution graph with quartile levels", () => {
  const day = { start: 0, end: 86399 };
  const counted = preparePanel(panel("runs", "activity", { unit: "runs" }),
    [result("A", [{ time: 10 }, { time: 3700 }, { time: 3800 }, { time: 7300 }, { time: 7400 }, { time: 7500 }, { time: 7600 }, { time: 90000 }], ["time"])], day);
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
  assert.deepEqual([summed.grids[0].cells.length, summed.grids[0].cells[0].value, summed.grids[0].rows, summed.grids[0].tone], [24, 5, 4, "info"]);
  const peak = preparePanel(panel("max", "activity", { bucket: "1h", aggregate: "max" }),
    [result("A", [{ time: 10, value: 3 }, { time: 20, value: 2 }], ["time", "value"])], day);
  assert.equal(peak.grids[0].cells[0].value, 3);
  assert.equal(peak.grids[0].summary, "Peak 3 at Day 1 00:00");
  // Counter readings before the range are a baseline; a reset adds nothing.
  const increase = preparePanel(panel("merged", "activity", { bucket: "1h", aggregate: "increase" }), [result("A", [
    { time: 3600, value: 7 }, { time: 7200, value: 4 }, { time: 7300, value: 6 }, { time: 0, value: 5 },
  ], ["time", "value"])], { start: 1800, end: 10799 });
  assert.deepEqual(increase.grids[0].cells.map(cell => cell.value), [0, 2, 2]);
  assert.match(preparePanel(panel("bad", "activity", { aggregate: "max" }), [result("A", [{ time: 1 }], ["time"])], day).error,
    /does not select column value/);
  const widened = preparePanel(panel("wide", "activity", { bucket: "1m" }), [result("A", [], ["time"])], { start: 0, end: 2592000 }).grids[0];
  assert.deepEqual([widened.bucket, widened.cells.length, widened.bucketText], [10800, 241, "3 hours"],
    "a longer selected range widens the minimum bucket instead of failing");
});
