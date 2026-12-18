import { compileTrigger } from "../townbyte/runtime.js";
import { AVATARS, ENGINES } from "../catalog.js";

const authorKind = e => ENGINES.includes(e.author) ? "agent" : AVATARS.includes(e.author) || e.work?.authorId ? "human" : "unknown";

// The tile editor supplies a typed front end. Only validated vocabulary and
// numeric literals enter generated source; entity IDs stay in the host.
export function queryTrigger(query, id) {
  const tests = [], inputs = [];
  for (const [key, value] of Object.entries(query)) {
    if (key === "kind" || key === "from") continue;
    const name = `event_${key}`;
    inputs.push(name);
    tests.push(typeof value === "number" ? `${name} >= ${value}` : name);
  }
  const run = compileTrigger(`match = ${tests.join(" and ") || "1"}`, inputs, ["match"], id);
  return e => run({
    event_state: +(e.state === query.state),
    event_checks: +(e.checks === query.checks),
    event_authorKind: +(authorKind(e) === query.authorKind),
    event_domain: +((e.work?.domain ?? "ui") === query.domain),
    event_priority: +((e.work?.priority ?? "maintenance") === query.priority),
    event_minDebt: e.debtMetrics?.principal ?? 0,
    event_minForecast: e.debtMetrics?.forecast ?? 0,
  })[0] !== 0;
}

const ratio = compileTrigger(`offer = event_total > 0 and event_count * 100 > event_percent * event_total`,
  ["event_total", "event_count", "event_percent"], ["offer"], "abovePercent");

export function threshold(rule) {
  if (!rule.when) return null;
  const [n, d] = rule.counts.map(set => set.size);
  if (ratio({ event_total: d, event_count: n, event_percent: rule.when.abovePercent })[0]) return null;
  return d ? `${Math.round(n * 1000 / d) / 10}% is not above ${rule.when.abovePercent}% (${n}/${d})` : "No matching items";
}

export const OFFER = `offer = 1
priority = event_priority`;

export const OFFER_INPUTS = ["event_priority", "event_open_count", "event_failed_count", "event_checks_failed",
  "event_open", "event_draft", "event_security", "event_size", "event_debt", "event_forecast",
  "event_issue_impact", "event_issue_ready"];

export function offerTrigger(source, id) {
  return compileTrigger(source, OFFER_INPUTS, ["offer", "priority"], id);
}

export function decideTarget(run, rule, e, open, failed, intelligence) {
  const [offer, priority] = run({
    event_priority: rule.priority, event_open_count: open, event_failed_count: failed,
    event_checks_failed: +(e.checks === "failure"), event_open: +(e.state === "open"), event_draft: +(e.state === "draft"),
    event_security: +(e.work?.priority === "security"), event_size: e.size ?? 0,
    event_debt: e.debtMetrics?.principal ?? 0, event_forecast: e.debtMetrics?.forecast ?? 0,
    event_issue_impact: intelligence?.impact ?? -1, event_issue_ready: intelligence?.ready ?? -1,
  });
  if (offer !== 0 && offer !== 1) throw new RangeError("TownByte offer must be 0 or 1.");
  if (!Number.isFinite(priority) || priority < -100 || priority > 100) throw new RangeError("TownByte priority must be between -100 and 100.");
  return offer ? priority : null;
}

export function repairTrigger(conditions, specs, id) {
  const entries = Object.entries(conditions);
  const lines = ["blocked = 0"];
  const inputs = [];
  for (const [i, [key, value]] of entries.entries()) {
    const name = `event_${key}`;
    const op = specs[key].op;
    inputs.push(name);
    lines.push(`if blocked == 0 and (${name} < 0 or ${name} ${op === "min" ? "<" : op === "max" ? ">" : "!="} ${Number(value)}):`,
      `    blocked = ${i + 1}`);
  }
  const run = compileTrigger(lines.join("\n"), inputs, ["blocked"], id);
  return facts => {
    const event = {};
    for (const [key] of entries) {
      const n = facts[specs[key].fact];
      event[`event_${key}`] = n == null ? -1 : Number(n);
    }

    const [index] = run(event);
    if (!index) return null;
    const [key, value] = entries[index - 1];
    return `Repair condition ${key} needs ${value} (observed ${facts[specs[key].fact] ?? "unknown"})`;
  };
}

// A job keeps its accepted plan. Recompile on first use after a save/restore.
const focusPrograms = new WeakMap();
export function focusDecision(plan, phase, observe) {
  if (!plan?.length) return null;
  if (!focusPrograms.has(plan)) focusPrograms.set(plan, new Map());
  const programs = focusPrograms.get(plan);
  if (!programs.has(phase)) {
    const rows = plan.filter(row => phase === "request" ? ["accept", "defer", "suspend"].includes(row.do) : row.do === phase);
    const tests = [...new Set(rows.map(row => row.when))];
    const lines = ["choice = 0"];
    for (const [i, row] of rows.entries())
      lines.push(`if choice == 0 and event_${row.when}:`, `    choice = ${i + 1}`);
    const run = compileTrigger(lines.join("\n"), tests.map(t => `event_${t}`), ["choice"], phase);
    programs.set(phase, { rows, tests, run });
  }
  const { rows, tests, run } = programs.get(phase);
  if (!rows.length) return null;
  const event = {};
  for (const test of tests) event[`event_${test}`] = Number(!!observe(test));
  const [choice] = run(event);
  return choice ? rows[choice - 1].do : false;
}
