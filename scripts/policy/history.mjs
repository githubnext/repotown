import { ACTION_TARGETS, isMeeting } from "../../src/engine/playbooks/manifest.js";
import { HOUR } from "../../src/engine/playbooks/settings.js";

const collections = { pull: "pulls", issue: "issues", hall: "windows" };
export const collectionFor = action => {
  const collection = collections[ACTION_TARGETS[action]];
  if (!collection) throw new Error(`${action} needs synthetic specification scenarios; GitHub history does not record this action`);
  return collection;
};
const rates = (times, horizons) => horizons.map(h => times.filter(t => t < h).length / times.length);

export function timestamp(value) {
  const ms = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(ms) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) ||
      new Date(ms).toISOString().slice(0, 19) !== value.slice(0, 19)) throw new Error("Expected a UTC GitHub timestamp");
  return ms;
}

export function historyTargets(history, { action, fit }) {
  const { horizons, events, states, ignored, pending } = fit;
  const collection = collectionFor(action.id);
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

export function simulatedRates(town, { run, events }, key, { action, fit }) {
  const collection = collectionFor(action.id), hall = collection === "windows";
  const first = new Map(hall ? [["hall", Infinity]] : town.data[collection].map(item => [item.id, Infinity]));
  const type = isMeeting(action.id) ? "playbook:meeting" : "playbook:completed";
  for (const e of events) {
    if (e.rule !== key || e.type !== type) continue;
    const target = hall ? "hall" : e.target;
    if (first.has(target)) first.set(target, Math.min(first.get(target), (e.time - run.start) / HOUR));
  }
  return rates([...first.values()], fit.horizons);
}
