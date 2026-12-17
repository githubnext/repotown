import RepoTown from "../../src/engine/index.js";
import { ACTION_TARGETS, PM_ACTIONS, isMeeting, withTiming } from "../../src/engine/playbooks/manifest.js";
import { HOUR } from "../../src/engine/playbooks/settings.js";
import { decisions } from "./data.mjs";
import { scenario, simulate } from "./simulator.mjs";
import { mean } from "./statistics.mjs";
import { train } from "./train.mjs";

const collections = { pull: "pulls", issue: "issues", hall: "windows" };
const distance = (a, b) => mean(a.map((v, i) => Math.abs(v - b[i])));
const rates = (times, horizons) => horizons.map(h => times.filter(t => t < h).length / times.length);

function timestamp(value) {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(ms) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) ||
      new Date(ms).toISOString().slice(0, 19) !== value.slice(0, 19)) throw new Error("Expected a UTC GitHub timestamp");
  return ms;
}

export function historyTargets(history, { action, fit }) {
  const { horizons, events, states, ignored, pending } = fit;
  const collection = collections[ACTION_TARGETS[action.id]];
  const split = timestamp(history.split), end = timestamp(history.asOf), followup = horizons.at(-1) * 3600000;
  if (split + followup > end || !Array.isArray(history[collection])) throw new Error(`Invalid history window or missing ${collection}`);
  const development = [], holdout = [], seen = new Set();
  let censored = 0;
  for (const item of history[collection]) {
    if (!Number.isSafeInteger(item?.number) || item.number < 1 || seen.has(item.number) || !Array.isArray(item[events]))
      throw new Error(`Expected unique ${collection} numbers and ${events} arrays from one repository`);
    seen.add(item.number);
    const opened = timestamp(item.createdAt);
    let first = Infinity;
    for (const event of item[events]) {
      if (pending && event?.state === pending) continue;
      const at = timestamp(event?.[fit.timestamp]);
      if (at < opened) throw new Error(`${events} event predates observation`);
      if (ignored?.includes(event.state)) continue;
      if (states && !states.includes(event.state)) throw new Error(`Unknown ${events} state`);
      first = Math.min(first, (at - opened) / 3600000);
    }
    if (opened + followup > (opened < split ? split : end)) censored++;
    else (opened < split ? development : holdout).push(first);
  }
  function summarize(times) {
    if (!times.length) throw new Error(`Need fully observed ${collection} on both sides of the split`);
    return { count: times.length, rates: rates(times, horizons) };
  }
  return { development: summarize(development), holdout: summarize(holdout), censored };
}

function variant(source, id, timing, priority) {
  const book = structuredClone(source);
  book.id = `fitted.${source.id.replace(/^town\./, "")}`.slice(0, 64);
  const { rule } = book.contributes.find(c => c.id === id);
  if (isMeeting(rule.action.id)) rule.action.meeting.start = timing;
  else {
    rule.priority = priority;
    rule.model = withTiming(rule.model, rule.fit.timings[timing]);
  }
  return RepoTown.definePlaybook(book);
}

export function fitPlaybook(history, input, ruleId) {
  const source = RepoTown.definePlaybook(input);
  const rules = source.contributes.filter(c => c.rule);
  const selected = ruleId === undefined && rules.length === 1 ? rules[0] : rules.find(c => c.id === ruleId);
  if (!selected) throw new Error(`Select one rule: ${rules.map(c => c.id).join(", ")}`);
  const { id, rule } = selected, { fit, priority, action } = rule, { horizons } = fit;
  const collection = collections[ACTION_TARGETS[action.id]], scheduled = isMeeting(action.id);
  const targets = historyTargets(history, rule), prefix = `fit-${fit.events}`;
  const actions = rules.map(c => c.rule.action.id);
  const settings = { opportunity: fit.opportunity, manager: actions.some(a => PM_ACTIONS.includes(a)),
    ...(actions.some(isMeeting) && { meetings: false }) };
  function towns(phase, playbook = source, policy = "utility") {
    return Array.from({ length: 3 }, (_, i) => {
      const town = scenario(`${prefix}-${phase}-${i}`, "standard", 10, i, settings);
      const { run, events, violations } = simulate(town, { horizons, policy, playbook });
      if (violations.length) throw new Error(`Invalid simulation: ${violations[0].reason}`);
      const hall = collection === "windows";
      const first = new Map(hall ? [["hall", Infinity]] : town.data[collection].map(item => [item.id, Infinity]));
      for (const e of events) {
        if (e.rule !== `${playbook.id}/${id}` || e.type !== (scheduled ? "playbook:meeting" : "playbook:completed")) continue;
        const key = hall ? "hall" : e.target;
        if (first.has(key)) first.set(key, Math.min(first.get(key), (e.time - run.start) / HOUR));
      }
      return { run, rates: rates([...first.values()], horizons) };
    });
  }
  function score(phase, book, policy) {
    const rows = towns(phase, book, policy);
    const rates = horizons.map((_, i) => mean(rows.map(row => row.rates[i])));
    return { rates, error: distance(rates, targets[phase].rates) };
  }
  const report = { version: 1, exploratory: true, source: source.id, rule: id, collection, horizons, settings, seedPrefix: prefix,
    split: history.split, asOf: history.asOf, targets };
  const byError = (a, b) => a.error - b.error;
  // Calendar rules never enter offer arbitration, so fit their schedule directly.
  if (scheduled) {
    const others = rules.filter(c => c !== selected && isMeeting(c.rule.action.id)).map(c => c.rule.action.meeting);
    const starts = fit.starts.filter(start => others.every(m => start + action.meeting.minutes <= m.start || start >= m.start + m.minutes));
    if (!starts.length) throw new Error("All candidate starts overlap another meeting");
    const books = starts.map(start => ({ start, ...score("development", variant(source, id, start)) })).sort(byError);
    const playbook = variant(source, id, books[0].start);
    return { ...report, playbook, development: { books },
      holdout: { baseline: score("holdout"), playbook: score("holdout", playbook) } };
  }
  // Repository events expose no rejected offers. Learn utility on synthetic choices only.
  const training = decisions(towns("train").map(row => row.run));
  const { model, alerts } = train(training, null, {}, prefix);
  const candidate = preference => ({ ...model, preferences: { [action.id]: preference } });
  const neural = Object.keys(fit.timings).flatMap(timing => fit.preferences.map(preference => ({
    timing, preference, ...score("development", variant(source, id, timing, priority), candidate(preference)),
  }))).sort(byError);
  const { timing, preference } = neural[0], policy = candidate(preference);
  const priorities = new Set(fit.priorityOffsets.map(n => Math.max(-100, Math.min(100, priority + n))));
  const books = [...priorities].map(value => {
    const result = score("development", variant(source, id, timing, value));
    return { priority: value, ...result, neuralError: distance(result.rates, neural[0].rates) };
  }).sort((a, b) => byError(a, b) || a.neuralError - b.neuralError);
  const playbook = variant(source, id, timing, books[0].priority), neuralBook = variant(source, id, timing, priority);
  return { ...report, alerts, policy, neuralBook, playbook, development: { neural, books },
    holdout: { baseline: score("holdout"), neural: score("holdout", neuralBook, policy), playbook: score("holdout", playbook) } };
}
