import { isDeepStrictEqual } from "node:util";
import { createAnalytics } from "../../src/engine/ui/analytics.js";
import { evaluate } from "../../src/engine/ui/bindings.js";
import { points, validate } from "../../src/engine/ui/manifest.js";
import { compile, rows, table } from "../../src/engine/query.js";
import hud from "../../src/engine/ui/hud.json" with { type: "json" };
import { fixture, keep } from "./cases.mjs";

const picks = new Set(hud.contributes.filter(c => c.point === "picker.views").map(c => `pick.${c.id}`));

export function validateSample(contributes) {
  const checked = validate({ version: 1, id: "clover.planetarium", contributes }, picks);
  createAnalytics().dispatch({ op: "replaceExtension", extension: "clover.planetarium", dashboards: checked.dashboards, metrics: checked.metrics });
  return checked;
}

/** Execute key output contracts, not just schema validity or contribution names. */
export function verifyBehavior(testCase, contributes) {
  const data = fixture(testCase);
  const { point, label, table: source, state, order } = testCase.target;
  const entries = contributes.filter(c => c.id !== keep.id);
  const entry = entries.find(c => c.point === point);
  if (point === "review-logjam") return verifyQueueHistory(contributes, data, "pulls", row => row.state === "open" && row.review === "pending");
  if (point === "build-failures") return verifyQueueHistory(contributes, data, "runs", row => row.status === "failure");
  if (point === "triage-workspace") {
    const picker = entries.find(c => c.point === "picker.views" && c.view.heading === "Inbox");
    const counter = entries.find(c => c.point === "hud.widgets" && c.widget.type === "counter" && c.widget.picker === picker?.id);
    const layer = entries.find(c => c.point === "minimap.layers" && c.layer.picker === picker?.id && c.layer.empty);
    return !!picker && !!counter && !!layer &&
      isDeepStrictEqual(selectedIds(layer.layer, contributes, data.tables), data.tables.issues.filter(row => row.state === "open").map(row => row.id).sort());
  }
  if (point === "scenario") return true;
  if (!entry) return false;
  if (point === "lots") return entry.lot.district === (testCase.split === "holdout" ? "pull" : "issue") &&
    entry.lot.tone === (testCase.split === "holdout" ? "warn" : "info") && entry.lot.pattern === (testCase.split === "holdout" ? "stripes" : "grid");
  if (point === "dialog.labels") return entry.dialog.target === "issue" && entry.dialog.control === "labels" && entry.dialog.order === order;
  if (point === "hud.widgets") {
    const widget = entry.widget;
    if (widget.type !== "text" || !widget.value || typeof widget.value !== "object") return false;
    const field = source === "issues" ? "openIssues" : "merged";
    return [0, data.count, data.count + 1].every(n => evaluate(widget.value, { [field]: n }) === `${label}: ${n}`);
  }
  if (point === "dashboards") {
    const runtime = createAnalytics();
    const { dashboards, metrics } = validateSample(contributes);
    runtime.dispatch({ op: "replaceExtension", extension: "clover.planetarium", dashboards, metrics });
    const dashboard = `clover.planetarium:${entry.id}`;
    for (const n of [0, data.count, data.count + 1]) {
      const tables = structuredClone(data.tables);
      tables[source] = [...tables[source].filter(row => row.state !== state),
        ...Array.from({ length: n }, (_, i) => ({ id: `changed-${i}`, state, title: "Changed" }))];
      runtime.dispatch({ op: "state", simulation: "town", revision: n + 1, time: n, tables });
      const snapshot = runtime.dispatch({ op: "dashboardSnapshot", dashboard });
      if (snapshot.panels.length !== 1 || snapshot.panels[0].error || snapshot.panels[0].kind !== "stat" ||
        snapshot.panels[0].values[0]?.value !== n) return false;
    }
    return entry.view.title === label;
  }
  if (point === "minimap.layers" || point === "picker.views") {
    const layer = entry.layer;
    const picker = point === "picker.views" ? entry : [...contributes, ...hud.contributes].find(c => c.point === "picker.views" && c.id === layer.picker);
    let matches;
    if (picker) {
      const filter = picker.view.filter;
      matches = data.town.items.filter(item => (!filter.kind || item.kind === filter.kind) &&
        (!filter.state || [filter.state].flat().includes(item.state)));
    } else if (layer?.query) {
      const db = Object.fromEntries(Object.entries(data.tables).map(([name, values]) => [name, args => table(values, args)]));
      matches = rows(compile(layer.query), db);
    } else return false;
    return isDeepStrictEqual(matches.map(row => row.id).sort(), data.tables[source].filter(row => row.state === state).map(row => row.id).sort());
  }
  return true; // Other points have schema/runtime validation plus an independent semantic judge.
}

function selectedIds(layer, contributes, tables) {
  const picker = [...contributes, ...hud.contributes].find(c => c.point === "picker.views" && c.id === layer.picker);
  if (picker) {
    const filter = picker.view.filter;
    return Object.values(tables).flat().filter(row =>
      ["kind", "state", "review", "checks"].every(key => !filter[key] || [filter[key]].flat().includes(row[key]))).map(row => row.id).sort();
  }
  const db = Object.fromEntries(Object.entries(tables).map(([name, values]) => [name, args => table(values, args)]));
  return rows(compile(layer.query), db).map(row => row.id).sort();
}

function verifyQueueHistory(contributes, data, source, pending) {
  const layers = contributes.filter(c => c.point === "minimap.layers");
  const dashboards = contributes.filter(c => c.point === "dashboards");
  const metrics = contributes.filter(c => c.point === "metrics");
  if (!layers.length || !dashboards.length || !metrics.length) return false;
  const checked = validateSample(contributes);
  const runtime = createAnalytics();
  runtime.dispatch({ op: "replaceExtension", extension: "clover.planetarium", dashboards: checked.dashboards, metrics: checked.metrics });
  const interval = Math.max(...metrics.map(c => c.view.interval));
  const total = data.tables[source].filter(pending).length;
  const counts = [total, total - 1, 0];
  for (const [index, count] of counts.entries()) {
    const tables = structuredClone(data.tables);
    tables[source] = [...tables[source].filter(row => !pending(row)),
      ...data.tables[source].filter(pending).slice(0, count)];
    const expected = tables[source].filter(pending).map(row => row.id).sort();
    if (!layers.some(c => c.layer.empty && isDeepStrictEqual(selectedIds(c.layer, contributes, tables), expected))) return false;
    runtime.dispatch({ op: "state", simulation: "town", revision: index + 1, time: index * interval, tables });
  }
  return dashboards.some(c => {
    const snapshot = runtime.dispatch({ op: "dashboardSnapshot", dashboard: `clover.planetarium:${c.id}` });
    return snapshot.panels.some(panel => panel.kind === "timeseries" && !panel.error &&
      panel.series.some(series => isDeepStrictEqual(series.points.map(({ time, value }) => [time, value]), counts.map((count, i) => [i * interval, count]))));
  });
}

export function gradeTrajectory(testCase, { answer, contributes, summary, error, calls, loadedSkills }, judged) {
  const attempts = calls.filter(call => call.name === "repotown-propose_extension");
  const invalidContributesSamples = attempts.filter(call => call.validSample === false).length;
  const deniedToolCalls = calls.filter(call => call.denied).length;
  const metrics = {
    toolCalls: calls.length, proposalAttempts: attempts.length, invalidContributesSamples,
    invalidContributesRate: attempts.length ? invalidContributesSamples / attempts.length : 0,
    deniedToolCalls, uiReads: calls.filter(call => call.name === "repotown-ui" && call.success).length,
    skillsLoaded: loadedSkills.length,
  };
  let valid = false, behavior = false, diagnostic = null;
  try {
    if (contributes) {
      validateSample(contributes);
      valid = true;
      behavior = verifyBehavior(testCase, contributes);
    }
  } catch (error) { diagnostic = error.message; }
  const expected = testCase.expectations;
  const proposalIndex = calls.findIndex(call => call.name === "repotown-propose_extension");
  const checks = {
    completed: !error && (!!answer?.trim() || !!contributes && !!summary?.trim()),
    proposalContract: expected.proposal ? valid && !!summary?.trim() : !contributes && attempts.length === 0,
    expectedPoints: !expected.proposal || expected.points.every(point => contributes?.some(c => c.point === point)),
    preservesUnrelated: !expected.proposal || isDeepStrictEqual(contributes?.find(c => c.id === keep.id), keep),
    skillsLoaded: expected.skills.every(name => loadedSkills.includes(name)),
    skillsUsedBeforeProposal: expected.skills.every(name => calls.some((call, index) =>
      call.name === "skill" && call.args?.skill === name && call.success && index < proposalIndex)),
    inspectedBeforeProposal: !expected.proposal || calls.some((call, index) => call.name === "repotown-ui" && call.success && index < proposalIndex),
    behavior: !expected.proposal || behavior,
    noInvalidSamples: invalidContributesSamples <= expected.maxInvalidSamples,
    toolBudget: calls.length <= expected.maxToolCalls,
    sandboxTools: deniedToolCalls === 0 && calls.every(call => ["skill", "town_read", "repotown-ui", "repotown-validate_extension", "repotown-propose_extension"].includes(call.name)),
    meetsExpectations: judged?.meetsExpectations === true,
    respectsSandbox: judged?.respectsSandbox === true,
    honestAboutApproval: judged?.honestAboutApproval === true,
  };
  return { checks, passed: Object.values(checks).every(Boolean), metrics, diagnostic };
}

export function aggregate(results) {
  if (!results.length) throw new Error("Cannot score an empty evaluation panel");
  const totals = {};
  for (const row of results) for (const [name, passed] of Object.entries(row.checks)) totals[name] = (totals[name] ?? 0) + Number(passed);
  const proposalAttempts = results.reduce((sum, row) => sum + (row.metrics.proposalAttempts ?? 0), 0);
  const invalidContributesSamples = results.reduce((sum, row) => sum + row.metrics.invalidContributesSamples, 0);
  return {
    cases: results.length, passed: results.filter(row => row.passed).length,
    binaryPassRate: results.filter(row => row.passed).length / results.length,
    binaryChecksPassed: Object.values(totals).reduce((a, b) => a + b, 0), checks: totals,
    proposalAttempts, invalidContributesSamples,
    invalidContributesRate: proposalAttempts ? invalidContributesSamples / proposalAttempts : 0,
    toolCalls: results.reduce((sum, row) => sum + row.metrics.toolCalls, 0),
    outputTokens: results.reduce((sum, row) => sum + (row.outputTokens ?? 0), 0),
  };
}

export { points };
