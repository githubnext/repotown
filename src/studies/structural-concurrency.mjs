import { isDeepStrictEqual as same } from "node:util";
import { compressIntake, resolveTreatment } from "../engine/adoption-treatment.js";
import { group, mean, sum } from "../engine/experiment-statistics.js";
import { DAY, HOUR, WORK_START } from "../engine/playbooks/calendar.js";
import { calibrationPanels, development } from "./adoption-calibration.mjs";

const authors = ["ada", "bea", "cam", "dev"];
const single = { sessionTrace: true };
const constrained = { ...single, compressedIntake: true };
const parallel = { ...constrained, extraSession: true };
const supervised = { ...parallel, supervisionCapacity: 2 };
export const controls = {
  single, spare: { ...single, extraSession: true }, constrained, parallel, supervised,
  delegated: { ...supervised, delegation: "parallel-delegation" },
};
const outcomes = ["delegations", "agentHours", "supervisionHours", "unattendedSessionHours", "overloadHours",
  "implementationHours", "submissions", "reviewWaitingHours", "merges", "cleanMerges", "unfinishedDemand",
  "introducedDefects", "escapedDefects", "agentCostUsd"];
const map = (keys, read) => Object.fromEntries(keys.map(k => [k, read(k)]));
const valid = n => Number.isSafeInteger(n) && n >= 0;

function observe(row, config) {
  const { tasks, population, values, seed } = row;
  const limit = config.extraSession ? 2 : 1;
  const trace = tasks?.sessions;
  if (row.arm !== "B" || !same(row.requested, config) || !same(row.resolved, resolveTreatment(config)) ||
      !same(row.inputs.demand, row.demand) || row.inputs.seed !== seed || !trace ||
      authors.some(a => population[a].sessionLimit !== limit ||
        (population[a].supervisionCapacity ?? 1) !== (config.supervisionCapacity ?? 1) ||
        population[a].interactionStrategy !== (config.delegation ?? "delegator")) ||
      outcomes.some(k => !Number.isFinite(values[k]) || values[k] < 0))
    throw new Error(`Invalid session treatment ${seed}`);
  const { byOwner, decisions, releases } = trace;
  const claims = tasks.claims.filter(c => c.action === "delegate");
  const end = WORK_START + 4 * DAY;
  const sessions = claims.map(c => {
    const release = releases.find(r => r.owner === c.owner && r.target === c.target);
    if (!valid(c.at) || c.at < WORK_START || c.at > end ||
        release && (!valid(release.at) || release.at < c.at || release.at > end))
      throw new Error(`Invalid session edges ${seed}`);
    return { ...c, until: release?.at ?? end, completed: release?.completed };
  });
  const second = sessions.filter(c => sessions.some(s => s.owner === c.owner && s.at < c.at && c.at < s.until));
  const actors = authors.map(a => byOwner[a]);
  const seconds = (key, n) => sum(actors.map(a => a[key][n]));
  for (const owner of authors) {
    const { occupiedSeconds: held, executingSeconds: running, overloadSeconds, noTask } = byOwner[owner];
    const jobs = sessions.filter(s => s.owner === owner);
    const overlap = sum(jobs.map((j, i) => sum(jobs.slice(i + 1)
      .map(k => Math.max(0, Math.min(j.until, k.until) - Math.max(j.at, k.at))))));
    if (![...held, ...running, overloadSeconds, noTask].every(valid) ||
        overloadSeconds > overlap || config.supervisionCapacity === 2 && overloadSeconds ||
        sum(held) !== sum(running) || held[2] !== overlap || running[2] > overlap ||
        held[1] + 2 * held[2] !== sum(jobs.map(j => j.until - j.at)) || limit === 1 && overlap)
      throw new Error(`Unreconciled session occupancy ${owner}/${seed}`);
  }
  const picks = decisions.filter(d => d.pick?.action === "delegate");
  const intake = row.demand.flatMap((batch, day) =>
    batch.map(([target, owner]) => ({ target, owner, at: WORK_START + day * DAY })));
  if (claims.length !== values.delegations || releases.length !== sessions.filter(s => s.completed !== undefined).length ||
      config.extraSession && tasks.peakDelegatedSessions !== (second.length ? 2 : Number(claims.length > 0)) ||
      sessions.filter(s => s.completed).length !== values.agentSubmissions ||
      Math.abs(seconds("executingSeconds", 1) + 2 * seconds("executingSeconds", 2) - values.agentHours * HOUR) > 1e-6 ||
      Math.abs(sum(actors.map(a => a.overloadSeconds)) - values.overloadHours * HOUR) > 1e-6 ||
      picks.length !== second.length || second.some(c => !picks.some(d =>
        d.owner === c.owner && d.pick.target === c.target && d.at === c.at)) ||
      picks.some(d => !d.tasks.some(t => t.target === d.pick.target && t.reason === null)) ||
      decisions.some(d => d.limit !== limit || !d.tasks.length || d.tasks.some(t =>
        t.target === d.active || !intake.some(i => i.owner === d.owner && i.target === t.target && i.at <= d.at)) ||
        !sessions.some(s => s.owner === d.owner &&
        s.target === d.active && s.at <= d.at && d.at <= s.until)))
    throw new Error(`Unreconciled session starts ${seed}`);
  const candidates = decisions.flatMap(d => d.tasks);
  const eligible = candidates.filter(t => t.reason === null);
  const noTask = sum(actors.map(a => a.noTask));
  const overlapHours = seconds("occupiedSeconds", 2) / HOUR;
  const executionOverlapHours = seconds("executingSeconds", 2) / HOUR;
  return {
    seed, limit, supervisionCapacity: config.supervisionCapacity ?? 1, strategy: row.resolved.delegation,
    dispatchesWithOne: noTask + decisions.length, noTask, withTask: decisions.length,
    candidateChecks: candidates.length, distinctTasks: new Set(candidates.map(t => t.target)).size,
    blockers: group(candidates.filter(t => t.reason), t => t.reason, g => g.length),
    eligible: eligible.length, distinctEligible: new Set(eligible.map(t => t.target)).size,
    selected: picks.length, manualInstead: decisions.filter(d => d.pick?.action === "code").length,
    authorsWithOverlap: actors.filter(a => a.executingSeconds[2] > 0).length,
    secondStarts: second.length, completedSecond: second.filter(c => c.completed).length,
    censoredSecond: second.filter(c => c.completed === undefined).length,
    peakSessions: second.length ? 2 : Number(claims.length > 0), overlapHours, executionOverlapHours,
    ...map(outcomes, k => values[k]),
  };
}

export function concurrency(panels) {
  const base = calibrationPanels().specs.native.arms.B;
  const cells = map(Object.keys(controls), name => {
    const rows = panels[name];
    if (rows?.length !== development.length || development.some(seed => !rows.some(r => r.seed === seed)))
      throw new Error(`Incomplete concurrency panel ${name}`);
    return development.map(seed => {
      const row = rows.find(r => r.seed === seed);
      const { profiles, ...reference } = panels.single.find(r => r.seed === seed).inputs;
      const expected = structuredClone(profiles);
      if (controls[name].supervisionCapacity)
        for (const owner of authors) expected[owner].supervisionCapacity = controls[name].supervisionCapacity;
      const demand = controls[name].compressedIntake ? compressIntake(reference.demand) : reference.demand;
      if (!same(row.inputs, { ...reference, profiles: expected, demand })) throw new Error(`Unmatched session inputs ${name}/${seed}`);
      return observe(row, { ...base, ...controls[name] });
    });
  });
  function contrast(extra, baseline) {
    const deltas = map(["secondStarts", "overlapHours", "executionOverlapHours", ...outcomes], k =>
      cells[extra].map((r, i) => r[k] - cells[baseline][i][k]));
    const exercisedTowns = cells[extra].filter(c => c.executionOverlapHours > 0).length;
    return { contrast: `${extra}-${baseline}`, deltas, means: map(Object.keys(deltas), k => mean(deltas[k])),
      exercisedTowns, zeroOverlapTowns: cells[extra].length - exercisedTowns };
  }
  return { cells, seeds: development, ordinary: contrast("spare", "single"), pressure: contrast("parallel", "constrained"),
    supervision: contrast("supervised", "parallel"), strategy: contrast("delegated", "supervised"),
    interpretation: "Paired capacity assignment, not a causal effect conditional on realized overlap. Development only." };
}
