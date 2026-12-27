import assert from "node:assert/strict";
import { test } from "node:test";
import C from "../src/engine/index.js";
import { advanceEndless, endlessMeasures, endlessTown, startEndless } from "../public/cracktro/studies/endless-town.js";
import { dashboard, resolveStudy } from "../public/studies.js";
import { runTrials } from "../scripts/study.mjs";
import { endless, endlessReport, endlessRuns } from "../scripts/endless-pull-request.mjs";

test("the independent check reads a real private edge, costs attention and leaves the decision to its authority", () => {
  const seed = 101, protocol = "maintainer";
  const base = startEndless(C, seed, { protocol });
  const check = startEndless(C, seed, { protocol, intervention: "experiment" });
  const stable = startEndless(C, seed, { protocol, intervention: "experiment", boundary: "stable" });
  const experiment = run => run.discussion.events.find(e => e.evidence?.source === "experiment");
  assert.equal(experiment(base), undefined);
  assert.equal(experiment(check).position, 0);
  assert.equal(experiment(stable).position, 1);
  assert.equal(check.discussion.records[0].authority, "ada");
  assert.ok(check.delay > base.delay);
  assert.ok(endlessMeasures(check).effort > endlessMeasures(base).effort);
  for (const intervention of ["direct", "adapter", "encapsulate"]) {
    const config = { protocol, intervention, probe: true };
    const run = startEndless(C, seed, config);
    assert.equal(run.discussion.records[0].authority, "player");
    assert.equal(run.discussion.choice, intervention);
    assert.equal(endlessTown(seed, config).game.simulation.architecture.changes[0].approach, intervention);
  }
  advanceEndless(check, 1);
  const first = check.world.playbooks.architectureReport().history.find(h => h.target === "identity");
  assert.ok(first.started >= 32400 + check.delay);
  assert.equal(first.approach, check.discussion.choice);
});

test("unanimity can leave only the disputed change unplaced; other matched work keeps arriving and landing", () => {
  const blocked = startEndless(C, 101, { protocol: "unanimity" });
  const accepted = startEndless(C, 101, { protocol: "maintainer" });
  for (const run of [blocked, accepted]) for (let month = 1; month <= 2; month++) advanceEndless(run, month);
  const s = endlessMeasures(blocked);
  assert.equal(s.choice, "");
  assert.equal(s.tape, endlessMeasures(accepted).tape);
  assert.equal(s.open, 1);
  assert.equal(s.delivered, 2);
  assert.equal(blocked.world.model.byId.get("identity").state, "open");
  assert.equal(s.firstCost, 0);
  assert.ok(s.totalCost > s.cost && s.cost > 0);
  assert.equal(s.decisionMinutes, 60 * 24 * 60);
});

test("the close of discussion censors late evidence; summaries and relays are not independent tests", () => {
  const trial = config => endlessMeasures(startEndless(C, 101, config));
  const late = trial({ protocol: "experiment", deadline: 3600 });
  assert.equal(late.experiments, 0);
  assert.equal(late.unresolved, 1);
  const single = trial({ advice: 1 });
  const repeated = trial({ advice: 2, summary: true });
  const independent = trial({ advice: 2, independentAI: true });
  assert.equal(repeated.independent, single.independent);
  assert.equal(independent.independent, single.independent + 1);
  assert.ok(repeated.redundant > single.redundant);
  assert.ok(repeated.minorityLost > 0 && repeated.humanVerification > single.humanVerification);
  const digest = startEndless(C, 101, { summary: true }).discussion;
  assert(!digest.events.find(e => e.kind === "objection").readBy.includes("ada"));
  const requirement = digest.beliefs.find(b => b.actor === "ada" && b.claim === "strings");
  assert.equal(requirement.observations[0].at, digest.events.find(e => e.kind === "summary").delivery);
  assert.equal(requirement.observations[0].root, "request");
});

test("independent judgments precede debate and mixed teams can receive a competing AI proposal", () => {
  const review = config => startEndless(C, 101, config).discussion;
  const { events } = review({ estimates: true });
  const initial = events.slice(0, events.findIndex(e => e.kind === "argument")).filter(e => e.kind === "recommendation");
  assert.equal(new Set(initial.map(e => e.author)).size, 7);
  assert.ok(initial.every(e => e.created < initial[0].delivery));
  assert.equal(review({ humanOnly: true }).metrics.aiMessages, 0);
  assert.equal(review({ alternative: true }).proposals.find(p => p.id === "encapsulate").author, "ai");
});

test("worker ordering, matched demand, paired intervals and Pareto eligibility survive parallel execution", async () => {
  const study = await resolveStudy({ id: "endless-check", template: endless, steps: 1, seeds: [101, 102],
    arms: ["Maintainer", "Unanimity"] });
  const { design, url } = study;
  const serial = await runTrials(design, url, 1);
  const parallel = await runTrials(design, url, 2);
  assert.deepEqual(parallel, serial);
  assert.equal(dashboard(study, serial).length, 2);
  const analyze = rows => endlessReport(endlessRuns(rows, design).runs);
  const report = analyze(serial);
  assert.deepEqual(analyze(parallel.reverse()), report);
  assert.deepEqual(report.comparisons.Unanimity.open.ci95, [1, 1]);
  assert.deepEqual(report.pareto, ["Maintainer"]);
  assert.equal(report.tradeoffs.Maintainer.costRegret, 0);
  assert(!("Unanimity" in report.tradeoffs));
  assert(report.tradeoffs.Maintainer.lifetimeDiscussionShare > 0);
  assert.throws(() => analyze(serial.slice(1)), /Missing trial/);
  assert.throws(() => analyze([...serial, serial[0]]), /Duplicate trial/);
  const changed = structuredClone(serial);
  changed.at(-1).state.tape = '[["other","schema","serializer"]]';
  assert.throws(() => analyze(changed), /Unmatched demand/);
});
