import { isObject } from "../util.js";
import { freeze } from "../playbooks/manifest.js";
import { CityError, Code } from "./rpc.js";

const caps = { items: 128, runs: 128, groups: 100, rows: 32 };
const bytes = new TextEncoder();
const count = n => Number.isSafeInteger(n) && n >= 0;
const positive = n => count(n) && n > 0;
const position = n => positive(n) && n <= caps.groups;
const optionalText = value => value == null || typeof value === "string";
const gauges = value => isObject(value) && Object.values(value).every(n => n === null || count(n));
const only = (value, fields) => isObject(value) && Object.keys(value).every(key => fields.includes(key));
const sampleFields = ["version", "serial", "at", "productionAt", "stock", "limits", "totals", "items", "runs", "groups",
  "firstSeq", "lastSeq", "evicted", "rows", "limited", "omitted"];
const itemFields = ["repo", "id", "episode", "head", "opened", "route", "humanGoal", "votes", "checks", "stage", "waits", "reason", "owner", "position"];
const rowFields = ["seq", "at", "kind", "cause", "actor", "rule", "target", "episode", "head", "ref", "gate", "parts", "alternatives",
  "rejected", "omitted", "outcome", "before", "delta", "children", "reset", "productionAt"];
const invalid = () => { throw new CityError(Code.INTERNAL, "RepoTown: invalid pipeline sample"); };

// The same bounds apply to Watch frames and detached recordings. Validate before publishing any of the cut.
export function readPipeline(sample) {
  if (sample === null) return null;
  if (!only(sample, sampleFields) || sample.version !== 1 || !positive(sample.serial) || !count(sample.at) ||
      !(sample.productionAt === null || Number.isFinite(sample.productionAt) && sample.productionAt >= 0) ||
      !gauges(sample.stock) || !gauges(sample.limits) || !isObject(sample.totals) ||
      !count(sample.evicted) || !only(sample.omitted, Object.keys(caps))) invalid();
  for (const [list, max] of Object.entries(caps)) {
    if (!Array.isArray(sample[list]) || sample[list].length > max || !count(sample.omitted[list])) invalid();
  }
  const { rows, evicted, omitted } = sample, start = evicted + omitted.rows;
  if (sample.limited !== Object.values(omitted).some(Boolean) || !count(start + rows.length) || omitted.rows + rows.length > 256 ||
      sample.firstSeq !== (rows.length ? start + 1 : null) || sample.lastSeq !== (rows.length ? start + rows.length : null) ||
      bytes.encode(JSON.stringify(sample)).length > 128 * 1024) invalid();
  for (const item of sample.items) {
    if (!only(item, itemFields) || typeof item.id !== "string" || !item.id || typeof item.repo !== "string" ||
        typeof item.stage !== "string" || ![item.head, item.route, item.checks, item.reason, item.owner].every(optionalText) ||
        ![item.episode, item.opened, item.humanGoal, item.votes].every(n => n === null || count(n)) ||
        !(item.position === null || position(item.position)) ||
        !Array.isArray(item.waits) || !item.waits.every(wait => typeof wait === "string")) invalid();
  }
  for (const run of sample.runs) {
    if (!only(run, ["serial", "kind", "target", "queuedAt", "start", "due"]) || !positive(run.serial) || !count(run.queuedAt) ||
        typeof run.kind !== "string" || !optionalText(run.target) ||
        !(run.start === null && run.due === null || count(run.start) && count(run.due) && run.queuedAt <= run.start && run.start <= run.due)) invalid();
  }
  for (const group of sample.groups) {
    if (!only(group, ["id", "tail", "position", "phase", "sentAt", "expires"]) || !position(group.position) ||
        typeof group.phase !== "string" || typeof group.tail !== "string" ||
        !count(group.sentAt) || !count(group.expires) || group.sentAt > group.expires) invalid();
  }
  for (const [i, row] of rows.entries()) {
    if (!only(row, rowFields) || row.seq !== start + i + 1 || !count(row.at) || typeof row.kind !== "string" ||
        typeof row.outcome !== "string" || !gauges(row.before) || !isObject(row.delta) ||
        ![row.actor, row.target, row.rule, row.head].every(optionalText) ||
        ![row.alternatives, row.rejected].every(list => list == null || Array.isArray(list) && list.length <= 3) ||
        !Object.values(row.delta).every(Number.isSafeInteger) || row.reset != null && (!gauges(row.reset) || Object.keys(row.delta).length) ||
        row.cause != null && (!positive(row.cause) || row.cause >= row.seq)) invalid();
  }
  return freeze(sample);
}

// Even when every decision was trimmed, evicted + omitted.rows locates the end of the missing prefix.
export function pipelineGap(previous, sample) {
  const seen = previous ? previous.evicted + previous.omitted.rows + previous.rows.length : 0;
  return sample ? Math.max(0, sample.evicted + sample.omitted.rows - seen) : 0;
}
