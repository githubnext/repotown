import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { isMain } from "../src/is-main.mjs";
import { fridayPair, fridayPolicies } from "../public/cracktro/studies/friday-release-model.js";
import { tools } from "./friday-release-replay.mjs";
import { decisions, digest } from "./policy/data.mjs";
import { demonstrations, fitSkills, probe, qualifySkills } from "./policy/skills.mjs";
import { scenario, simulate, simulateAdvised } from "./policy/simulator.mjs";
import { train } from "./policy/train.mjs";
import { predictNpc, trainNpcSelectors } from "./policy/npc-policy.mjs";
import { calibration, predict, scores } from "./policy/metrics.mjs";
import { counts, mean } from "./policy/statistics.mjs";

const horizons = [96];
const arms = { A: "utility", B: "shared", C: "resident + town", D: "full specialists", E: "prior specialists",
  F: "composition", G: "composition + local decisions" };
const population = 6;
const seeds = ["711", "712", "713", "714", "715", "716"];

function town(phase, id, ordinal) {
  const shift = phase === "transfer";
  const settings = { issues: shift ? 28 : 18, triage: true, manager: !shift || ordinal % 2 === 0,
    flake: shift ? 55 : 25, build: shift ? 20 : 4, repositories: shift ? 2 : 1,
    ...(shift && { intervention: "pause", reviewers: 2, meetings: true, burst: 8 }) };
  const input = scenario(`skills:${phase}:${id}`, phase, shift ? 4 : population, ordinal, settings);
  Object.assign(input.game.simulation, { runnerSlots: shift ? 1 : 3, aiTrust: {} });
  input.meta.stateHash = digest({ data: input.data, game: input.game });
  return input;
}

function demonstrate(input) {
  const result = simulate(input, { horizons, skillSignals: true, policy: "contextual" });
  assert.deepEqual(result.violations, []);
  return result.run;
}

export async function construct() {
  const training = Array.from({ length: 6 }, (_, i) => demonstrate(town("train", i, i)));
  const validation = Array.from({ length: 3 }, (_, i) => town("qualification", i, i));
  const rows = decisions(training), policies = fitSkills(demonstrations("study", training));
  const frozen = await qualifySkills(policies, validation, horizons);
  const small = fitSkills(demonstrations("study", training.slice(0, 2)));
  const shared = train(rows, null, { epochs: 10 }, "skills-shared").model;
  const { npcSelectors, townSelector } = trainNpcSelectors(rows, training[0].people, "skills-selectors");
  return { frozen, shared, npcSelectors, townSelector: townSelector.model, small };
}

function controller(frozen, arm, onTrace = null) {
  const town = frozen.library.variants.filter(v => !!v.policy.prior === (arm !== "D")).map(v => v.policy.name);
  return frozen.controller({ town, compose: arm === "F" || arm === "G", onTrace });
}

function prediction(rows, arm, models) {
  // No recorded model advice or commitment history in independent one-step demonstrations.
  if (arm === "G" || arm === "F") return { top1: null, brier: null };
  const { frozen, shared, npcSelectors, townSelector } = models;
  const skills = controller(frozen, arm);
  const choices = rows.map(d => {
    const result = arm === "A" ? predict("utility", d) : arm === "B" ? predict(shared, d) :
      arm === "C" ? predictNpc(npcSelectors, d, 1, townSelector) : skills.rank(d);
    const values = scores(d.offers, result.applied), best = values[result.selected];
    return { actual: Number(result.selected === d.selected),
      probability: 1 / values.reduce((n, v) => n + Math.exp(v - best), 0) };
  });
  return { top1: mean(choices.map(c => c.actual)), brier: calibration(choices).brier };
}

function sampleCurve(rows, models) {
  const early = new Map(models.small.map(p => [p.name, p]));
  const pairs = [];
  for (const { policy, evidence } of models.frozen.library.variants) {
    if (!policy.prior || !early.has(policy.name)) continue;
    for (const d of rows) {
      const full = probe(policy, evidence, d);
      if (!full.applied.some(Boolean)) continue;
      pairs.push([probe(early.get(policy.name), evidence, d).selected, full.selected].map(i => Number(i === d.selected)));
    }
  }
  return { twoEpisodes: mean(pairs.map(p => p[0])), sixEpisodes: mean(pairs.map(p => p[1])) };
}

function progress(log) {
  const n = phase => log.filter(row => row.phase === phase).length;
  const claims = log.filter(row => row.choices && row.skill);
  return { starts: claims.length, variants: new Set(claims.map(r => r.variant)).size,
    resumed: n("resumed"), suspended: n("suspended"), replans: n("replan"), successes: n("success"),
    interruptedSuccesses: log.filter(r => r.phase === "success" && r.interrupted).length,
    failed: n("failed"), optionCancellations: n("cancelled"),
    timeouts: n("timeout"), fallbacks: n("fallback"),
    handoffs: claims.filter(r => r.handoff && r.handoff.from !== r.owner).length,
    compositions: claims.filter(r => r.handoff && r.handoff.action !== r.action).length };
}

function friday(seed, arm, frozen, inspect) {
  const twins = [];
  const pair = fridayPair(Number(seed), fridayPolicies.cutoff, { ...tools, createPortfolio(input, saved, observer) {
    const log = [];
    twins.push(log);
    return tools.createPortfolio(input, saved, observer, arm === "A" ? null : controller(frozen, arm, e => log.push(e)));
  } });
  for (let hour = 0; hour < 14 * 168; hour++) pair.step();
  const r = pair.read(), p = progress(twins[0]);
  inspect?.({ arm, seed, scenario: "friday", incident: twins[0], benign: twins[1] });
  return { trace: digest(twins), customerMinutes: r.customerMinutes, pending: r.pending, recovered: r.recovered, humanHours: r.humanHours,
    cleanPending: r.cleanPending, fridayHandoffs: p.handoffs, fridayCompositions: p.compositions, fridayStarts: p.starts,
    fridayInterruptions: r.interruptions, fridayUnrecovered: r.unrecovered };
}

export async function studySkills(panel = seeds, inspect = null) {
  const models = await construct(), { frozen, shared, npcSelectors, townSelector } = models;
  const runs = Object.fromEntries(Object.keys(arms).map(a => [a, []])), traces = {}, milliseconds = {};
  for (const [i, seed] of panel.entries()) {
    const input = town("transfer", seed, i), teacher = demonstrate(input);
    const rows = decisions([teacher]).filter(d => d.offers.length > 1);
    const curve = sampleCurve(rows, models);
    for (const arm of Object.keys(arms)) {
      const trace = [];
      const options = { horizons, ...(arm === "B" && { policy: shared }), ...(arm === "C" && { npcSelectors, townSelector }),
        ...("DEFG".includes(arm) && { skills: controller(frozen, arm, row => trace.push(row)) }) };
      const start = performance.now();
      const result = arm === "G" ? await simulateAdvised(input, options, {
        decisionIds: ["npc.prioritize", "npc.delegate", "npc.interrupt"], cooldown: 3600,
        budget: { requests: 128, questions: 256, tokens: 500000 },
      }) : simulate(input, options);
      milliseconds[arm] = (milliseconds[arm] ?? 0) + performance.now() - start;
      assert.deepEqual(result.violations, []);
      const { merges, escaped, open, diversity, ciUnresolved, paid, concentration, recoveryHours, cancelled } = result.metrics;
      const log = trace.filter(row => row.time < result.run.end);
      const used = result.advisor?.budget.used;
      inspect?.({ arm, seed, scenario: "transfer", log });
      const { trace: fridayTrace = null, ...transfer } = ["A", "E", "F"].includes(arm) ? friday(seed, arm, frozen, inspect) : {
        customerMinutes: null, pending: null, recovered: null, humanHours: null, cleanPending: null,
        fridayHandoffs: null, fridayCompositions: null, fridayStarts: null, fridayInterruptions: null, fridayUnrecovered: null,
      };
      const metrics = { merges, escaped, open, diversity, ciUnresolved, paid, concentration, recoveryHours, cancelled,
        ...prediction(rows, arm, models), ...progress(log), requests: used?.requests ?? 0, cost: used?.session ?? 0,
        twoEpisodes: arm === "E" ? curve.twoEpisodes : null, sixEpisodes: arm === "E" ? curve.sixEpisodes : null,
        ...transfer };
      runs[arm].push({ seed, metrics });
      traces[`${arm}:${seed}`] = digest({ state: result.state, log, fridayTrace });
    }
  }
  return { runs, traces, address: frozen.address, milliseconds, qualified: counts(frozen.library.variants.map(v =>
    v.evidence.qualified ? "supported" : "unsupported")) };
}

if (isMain(import.meta.url)) {
  const [command, file] = process.argv.slice(2);
  if (command === "freeze" && file) {
    const { frozen } = await construct();
    writeFileSync(file, JSON.stringify(frozen.library), { flag: "wx" });
    console.log(frozen.address);
  } else if (command === "record" || command === "pilot") {
    const { runs, address, traces, milliseconds, qualified } = await studySkills(command === "pilot" ? ["610"] : seeds);
    console.log({ address, milliseconds, qualified });
    if (command === "pilot") console.table(Object.fromEntries(Object.entries(runs).map(([a, rows]) => [a, rows[0].metrics])));
    else {
      const { pack, saveExperiment } = await import("../src/studies/legacy-archive.mjs");
      const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
      assert(!git("status", "--porcelain", "--", "scripts", "src/engine", "public/cracktro/studies"), "Commit code before recording");
      saveExperiment(pack({ id: "2026-12-28-npc-skills", question: "Do projected options transfer to disrupted towns and Friday releases?",
        reference: "A", commit: git("rev-parse", "HEAD"), node: process.version, seeds, address, traces,
        policies: Object.fromEntries(Object.entries(arms).map(([arm, label]) => [arm, { experiment: "npc-skills", label }])) }, runs));
    }
  } else throw new Error("Usage: node scripts/npc-skills.mjs freeze FILE | pilot | record");
}
