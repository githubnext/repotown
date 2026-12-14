import { currentCatalogDigest } from "./catalog.mjs";
import { digest } from "./data.mjs";
import { phases } from "./design.mjs";
import { replayFailure, scenario, simulate } from "./simulator.mjs";

const environment = ({ engine, schema, node }, catalog) => ({ engine, schema, node, catalog });

export function context(study) {
  const { id, design, model, engine } = study;
  return { version: 1, experiment: id, model, cohort: design.cohort, environment: digest(environment(engine, design.catalog.digest)) };
}

export function sameSource(engine, source) {
  return engine.engine === source.engine && engine.schema === source.schema && engine.node === source.node;
}

export function compatible(study, source, extension = null) {
  return study.state !== "Requalify" && sameSource(study.engine, source) &&
    study.design.catalog.digest === currentCatalogDigest(study.design, extension);
}

export function challengeContext(study, { incumbent, incumbentHead }) {
  return { ...context(study), incumbent, incumbentHead, round: study.entries.filter(e => e.operation === "challenge").length,
    authority: study.design.authority[1], qualification: study.last("qualify").artifact, automaticActivation: false };
}

export function currentChallenge(win, { serving, latest }) {
  return !!serving && win?.incumbentHead === digest(latest) && digest(win.incumbent) === digest(serving);
}

export function deployment(study) {
  const active = study.last("activate");
  if (active?.state !== "Active" || !study.load("qualify").passed || !study.load("shadow").passed || !study.load("activate").passed)
    throw new Error("Missing qualified deployment evidence");
  return { ...context(study), activation: active.artifact, authority: study.load("activate").authority };
}

export function withdrawal(study, operation, reason) {
  if (typeof reason !== "string" || !reason.trim()) throw new Error(`${operation} requires a reason`);
  const split = study.last("split");
  const runs = split && study.load("split").test;
  return { ...context(study), operation, reason, holdout: runs ? { id: digest(runs), runs, split: split.artifact } : null,
    evaluated: study.last("evaluate")?.artifact ?? null, seedsReserved: true };
}

export function auditReport(study, source, extension = null, replacement = null) {
  const previous = environment(study.engine, study.design.catalog.digest);
  const catalog = extension ?? (study.last("audit") ? study.load("audit").catalog : null);
  const current = environment(source, currentCatalogDigest(study.design, catalog));
  const changed = Object.keys(previous).filter(k => previous[k] !== current[k]);
  const passed = !changed.length && study.state !== "Requalify";
  if (replacement && (passed || replacement.id === study.id || !compatible(replacement, source, catalog) ||
      !["Qualified", "Shadow", "Active"].includes(replacement.state) || !replacement.load("qualify").passed ||
      replacement.design.hypothesis !== study.design.hypothesis || digest(replacement.design.cohort) !== digest(study.design.cohort)))
    throw new Error("Revalidation requires a fresh, independently qualified replacement for this cohort");
  const windows = study.last("drift")?.sequence > study.last("activate")?.sequence ? study.load("drift").results.length : 0;
  const gates = [...phases.slice(1, 14), "qualify", "challenge"];
  return { ...context(study), previous, current, currentDigest: digest(current), catalog, changed, passed,
    every: study.design.simulation.auditEvery, windows, deployment: study.last("activate")?.artifact ?? null,
    expired: passed ? [] : study.entries.filter(e => gates.includes(e.operation)).map(e => ({ operation: e.operation, evidence: e.artifact })),
    replacement: replacement ? { ...context(replacement), qualification: replacement.last("qualify").artifact } : null };
}

export function incident(study, reason, fallback, { replay = null, violations = [], rehearsal = false } = {}) {
  const active = study.entries.findLast(e => e.operation === "activate" && e.state === "Active");
  const previous = study.last("drift")?.sequence > active.sequence ? study.load("drift").lastSafe : null;
  const resulting = replay?.passed === false || violations.some(v => v.fallback) ? null : fallback;
  return { ...context(study), trigger: reason, deployment: active.artifact, rehearsal, violations,
    lastSafe: replay?.lastSafe ?? previous, replay, fallback, resulting, resultingAuthority: resulting?.authority ?? 0 };
}

// A drill deliberately trips the simulator's real quarantine path, then replays the applied ticks without inference.
export function rehearse(study, model, fallback, incumbent) {
  const active = study.load("activate"), { design } = study, { horizons, warmup } = design.simulation;
  const run = active.arms.candidate.find(r => r.exposure.decisions > 1) ?? active.arms.candidate.find(r => r.exposure.decisions);
  if (!run) throw new Error("No deployment decision to rehearse");
  const { family, population, seed } = run, faultAt = Math.min(1, run.exposure.decisions - 1);
  const input = scenario(seed, family, population, design.seeds.simulation.indexOf(seed), design.conditions[family]);
  const trial = simulate(input, { horizons, warmup, policy: model, authority: active.authority, cohort: design.cohort,
    faultAt, incumbent, incumbentAuthority: fallback?.authority ?? 0 });
  const failure = trial.violations[0], index = trial.run.decisions.findIndex(d => d.id === failure?.at);
  if (!trial.quarantined || failure?.reason !== "Synthetic inference failure" || index < 0 ||
      trial.run.decisions[index].cut !== run.applied[index]?.cut)
    throw new Error("Rollback drill diverged before the declared fault");
  const replay = replayFailure(input, trial, design);
  if (!replay.passed || digest(replay.applied.slice(0, index)) !== digest(run.applied.slice(0, index)))
    throw new Error("Rollback replay did not match the quarantined run");
  return incident(study, failure.reason, fallback, { replay, violations: trial.violations, rehearsal: true });
}

// Pin each source at its observed chain head. Later failures or successes belong to a new synthesis.
export function synthesize(store, study, sources = null) {
  const studies = (sources ?? store.list().map(experiment => ({ experiment }))).map(ref => {
    const source = store.open(ref.experiment), entries = source.entries.slice(0, ref.sequence === undefined ? undefined : ref.sequence + 1);
    const head = entries.at(-1);
    if (!head || ref.head && ref.head !== digest(head)) throw new Error("Synthesis source history changed");
    const read = op => {
      const entry = entries.findLast(e => e.operation === op);
      return entry ? store.get(entry.artifact) : null;
    };
    const failures = entries.flatMap(entry => {
      if (entry.operation !== "retrain" && !["Rejected", "Quarantined", "Requalify"].includes(entry.state)) return [];
      const value = store.get(entry.artifact);
      if (value.passed !== false && !value.failure && !["incident", "quarantine"].includes(entry.operation)) return [];
      const reasons = value.failures ?? value.errors ?? [value.failure ?? value.trigger ?? value.reason ?? entry.state];
      return [{ operation: entry.operation, artifact: entry.artifact, reasons }];
    });
    const comparisons = (read("simulate")?.comparisons ?? []).filter(c => c.required).map(c => ({
      baseline: c.baselinePolicy, metric: c.metric, family: c.family ?? null, delta: c.delta, interval: c.interval,
      missing: c.missing, passed: c.pass, reasons: c.reasons,
    }));
    return { ...context(source), sequence: head.sequence, head: digest(head), model: head.model, state: head.state,
      hypothesis: source.design.hypothesis, kind: source.design.kind, validation: read("tune")?.winner?.score ?? null,
      test: read("evaluate")?.score ?? null, comparisons, failures, gaps: read("coverage")?.gaps ?? [] };
  });
  const hypotheses = studies.flatMap(s => s.comparisons.filter(c => !c.passed).map(c => ({
    experiment: s.experiment, metric: c.metric, baseline: c.baseline, family: c.family,
    question: c.missing ? "Would increasing cohort exposure resolve the missing observations?" :
      "Does the effect differ across workload families or populations?",
  })));
  const targets = studies.flatMap(s => s.gaps.map(gap => ({ experiment: s.experiment, ...gap })));
  return { ...context(study), kind: "exploratory", studies, hypotheses, targets,
    limitations: ["Different designs and cohorts are not pooled.", "These exposed results cannot qualify a policy or serve as a new independent test. Register a fresh experiment."] };
}
