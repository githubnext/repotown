import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { enterprise } from "../../public/cracktro/studies/calibrated-enterprise-model.js";
import { createPortfolio } from "../../public/engine/modules/portfolio.js";
import { seedFor } from "../../public/forecast/sampling.js";
import { engineFiles } from "../../src/engine-files.mjs";
import { freeze } from "../../src/engine/playbooks/manifest.js";
import { bootstrap, group, mean, quantile, sum } from "../policy/statistics.mjs";
import { forecastInput } from "./enterprise.mjs";
import { DAY, project, simulate, validateControls, WEEK } from "./enterprise-model.mjs";
import { digest, draws } from "./enterprise-validation.mjs";
import { compareEffects, estimate } from "./interventions.mjs";
import { observe } from "./telemetry.mjs";

const protocol = "portfolio-intervention-v1";
const channels = { deliveries: "complete", runnerHours: "ci", failures: "failed", automated: "automate" };
const repos = ["platform", "api", "web", "mobile"];
const integer = (n, low, high) => Number.isSafeInteger(n) && n >= low && n <= high;
const count = n => Number.isSafeInteger(n) && n >= 0;
const named = s => typeof s === "string" && s.length > 0;
const risks = ["sharedInfrastructure", "spillovers", "anticipation", "concurrentChanges", "confounders"];

// Stamp this independent forecast/scoring step separately from the training revision.
export function adapterRevision(extra = []) {
  const files = [...engineFiles.map(f => `../../public/engine/modules/${f}`),
    "../../public/cracktro/studies/coordination-tax-model.js", "../../public/cracktro/studies/calibrated-enterprise-model.js",
    "../../public/forecast/sampling.js", "../../public/forecast/correlation.js", "../policy/statistics.mjs",
    "enterprise.mjs", "enterprise-model.mjs", "enterprise-validation.mjs", "interventions.mjs", "telemetry.mjs", "policy-rollout.mjs",
    ...extra];
  return digest(files.map(path => [path, digest(readFileSync(new URL(path, import.meta.url), "utf8"))]));
}

function policy(study, cutoff) {
  const { kind, increaseTo, requireReviews, updates, postDays } = study;
  if (!integer(postDays, 1, 28)) throw new Error("Expected 1 to 28 post-treatment days");
  if (kind === "runners" && integer(increaseTo, 1, 100)) return { increaseTo, changeAt: cutoff };
  if (["review", "merge"].includes(kind) && integer(requireReviews, 1, 12)) return { requireReviews, changeAt: cutoff };
  if (["agents", "centralization"].includes(kind)) return { kind };
  if (kind === "dependencies" && Array.isArray(updates) && updates.length && updates.every(u =>
    repos.includes(u.repo) && integer(u.hour, 0, postDays * DAY - 1) && integer(u.effort, 1, DAY)))
    return { kind, updates };
  throw new Error("Invalid intervention setting or planned dependency demand");
}

// Alter only the routing of future arrivals. Existing work, workflows, review
// gates and spending stay in the same portfolio across the policy boundary.
function automationArm(point, seed, cutoff, end, change, treated) {
  const { config } = enterprise(seed, point, undefined, end).world.snapshot();
  const workflow = (id, actor, repositories) =>
    config.workflows.push({ id, actor, repositories, org: "studio", at: cutoff, effort: 1, engine: "copilot" });
  if (change.kind === "dependencies") {
    if (treated) workflow("dependency-updates", "bot", repos);
    for (const [i, { repo, hour, effort }] of change.updates.entries()) {
      const { candidates, reviewers, ci } = config.work.find(w => w.repo === repo && w.id.includes("-task-"));
      config.work.push({ id: `update-${i}`, repo, skill: repo, actor: `${repo}-0`, candidates, reviewers, ci,
        at: cutoff + hour, effort, priority: 1, ...(treated && { workflow: "dependency-updates" }) });
    }
  } else if (change.kind === "agents") {
    if (treated) {
      workflow("routine", "bot", repos);
      for (const w of config.work) if (w.at >= cutoff && w.id.includes("-task-")) w.workflow = "routine";
    }
  } else if (treated) {
    for (const repo of repos) {
      const id = `routine-${repo}`, actor = `bot-${repo}`;
      config.actors.push({ id: actor, kind: "app", installations: { [repo]: "write" } });
      workflow(id, actor, [repo]);
      for (const w of config.work) if (w.repo === repo && w.at >= cutoff && w.workflow === "routine") w.workflow = id;
    }
  }
  const world = createPortfolio(config);
  world.run(end);
  return project(world.snapshot());
}

function checkRouting(point, kind) {
  if (kind === "agents" && point.automate !== false) throw new Error("Agent adoption requires manual routine work before rollout");
  if (kind === "centralization" && point.automate === false) throw new Error("Repository-local rollout requires shared automation before rollout");
}

export function matchedPolicies(point, seed, lens, cutoff, studies, measure) {
  if (!studies.length || !Number.isSafeInteger(cutoff) || cutoff < WEEK || cutoff % DAY || DAY % lens.resolution ||
      studies.some(s => s.postDays !== studies[0].postDays || s.kind !== studies[0].kind))
    throw new Error("Expected matched policies at a whole-day cutoff after at least one week");
  const changes = studies.map(study => {
    checkRouting(point, study.kind);
    return policy(study, cutoff);
  });
  const end = cutoff + studies[0].postDays * DAY;
  const arms = [null, ...changes].map(change => {
    const route = change ?? changes[0];
    const raw = "kind" in route ? automationArm(point, seed, cutoff, end, route, change !== null) :
      simulate({ ...point, ...change }, seed, end);
    const log = observe(raw, lens, seed);
    if (!("events" in log)) throw new Error("Policy forecasts require event observations");
    return { prefix: digest(raw.events.filter(e => e.at < cutoff)),
      demand: digest(raw.events.filter(e => e.type === "arrive" && e.at >= cutoff)), value: measure(log, change) };
  });
  const { prefix, demand } = arms[0];
  if (arms.some(a => prefix !== a.prefix || demand !== a.demand)) throw new Error("Unmatched pre-period or policy demand");
  return { seed, prefix, demand, arms: arms.map(a => a.value) };
}

export function policyPair(point, seed, lens, cutoff, study) {
  const counts = log => Object.fromEntries(Object.entries(channels).map(([k, type]) => {
    if (!log.coverage.includes(type)) return [k, null];
    const days = Array(study.postDays).fill(0);
    for (const e of log.events) if (e.type === type && e.at >= cutoff) days[Math.floor((e.at - cutoff) / DAY)]++;
    return [k, days];
  }));
  const { prefix, demand, arms } = matchedPolicies(point, seed, lens, cutoff, [study], counts);
  return { seed, prefix, demand, without: arms[0], with: arms[1] };
}

export function freezePolicy(fit, study) {
  const { mixture, calibration } = forecastInput(fit);
  const { start, end: cutoff, intervention, validation, training } = fit.partitions;
  const { lens, seed } = fit.design;
  const periods = cutoff / DAY;
  if (!fit.revision || fit.node !== process.version || start !== 0 || !training.length || intervention ||
      validation.length || cutoff < WEEK || !Number.isSafeInteger(periods) ||
      study.version !== 1 || study.origin !== 0 || study.period !== DAY || !Object.hasOwn(channels, study.outcome) ||
      !["randomized", "staggered", "event", "interrupted", "synthetic"].includes(study.design) ||
      !risks.every(k => Array.isArray(study.risks?.[k])) ||
      !lens.sample || DAY % lens.resolution || lens.omit?.includes(channels[study.outcome]) ||
      !Array.isArray(study.units) || !study.units.some(u => u.exposure === periods) ||
      new Set(study.units.map(u => u.id)).size !== study.units.length ||
      study.units.some(u => !named(u.id) || typeof u.block !== typeof study.units[0].block ||
        !(named(u.block) || count(u.block) && u.block > 0) ||
        !Array.isArray(u.values) || u.values.length !== periods || !u.values.every(count) ||
        (u.exposure === null ? u.adoption !== 0 : u.exposure !== periods || u.adoption !== 1)))
    throw new Error("Expected a training-only fit and a fully specified intervention with pre-period observations only");
  if (study.design === "synthetic") for (const unit of study.units.filter(u => u.adoption)) {
    const donors = study.units.filter(u => u.block === unit.block && !u.adoption);
    if (donors.some(u => !Number.isFinite(u.weight) || u.weight < 0) ||
        Math.abs(sum(donors.map(u => u.weight)) - 1) > 1e-8) throw new Error("Invalid synthetic control weights");
  }
  for (const { config } of mixture) {
    validateControls({ parameters: {}, fixed: config, excludeTeam: fit.design.excludeTeam });
    checkRouting(config, study.kind);
  }
  const scenarios = draws(mixture, 32, seedFor(seed, protocol));
  const predictions = scenarios.map(({ config, seed }) => policyPair(config, seed, lens, cutoff, study));
  const plan = { version: 1, protocol, calibration, revision: fit.revision, node: process.version, cutoff, seed,
    adapter: adapterRevision(), posterior: digest(mixture), study: structuredClone(study), predictions };
  return freeze({ fingerprint: digest(plan), plan });
}

export function scorePolicy({ fingerprint, plan }, observations) {
  if (!plan || plan.protocol !== protocol || plan.version !== 1 || digest(plan) !== fingerprint ||
      plan.node !== process.version || plan.adapter !== adapterRevision() ||
      observations.version !== 1 || observations.fingerprint !== fingerprint || !Array.isArray(observations.rows))
    throw new Error("Mismatched frozen intervention forecast");
  const { study, predictions, cutoff, seed } = plan;
  const outcomes = new Map(observations.rows.map(r => [r.id, r.values]));
  if (outcomes.size !== study.units.length || outcomes.size !== observations.rows.length ||
      study.units.some(u => !Array.isArray(outcomes.get(u.id)) || outcomes.get(u.id).length !== study.postDays ||
        !outcomes.get(u.id).every(count))) throw new Error("Expected one complete outcome series per frozen unit");
  const units = study.units.map(u => ({ ...u, values: [...u.values, ...outcomes.get(u.id)] }));
  const paired = predictions.map(p => ({ without: mean(p.without[study.outcome]), with: mean(p.with[study.outcome]) }));
  const result = compareEffects({ ...study, units }, paired, cutoff, seed);
  const changes = Object.fromEntries(Object.keys(channels).map(k => [k, predictions.every(p => p.without[k] != null) ?
    mean(predictions.map(p => mean(p.with[k]) - mean(p.without[k]))) : null]));
  // Equal weight for each exposed block, including in the daily contrasts.
  const blocks = Object.values(group(units, u => u.block, rows => rows)).filter(rows => rows.some(u => u.adoption));
  const effects = blocks.map(units => estimate({ ...study, units }, seed));
  const dynamics = Array.from({ length: study.postDays }, (_, lag) => {
    const xs = predictions.map(p => p.with[study.outcome][lag] - p.without[study.outcome][lag]);
    const ys = effects.map(e => e.dynamics[lag]?.effect);
    const supported = ys.every(Number.isFinite);
    return { lag, predicted: mean(xs), predictiveInterval: [.025, .975].map(q => quantile(xs, q)),
      observed: supported ? mean(ys) : null, interval: supported ? bootstrap(ys, seedFor(seed, "lag", lag)) : null };
  });
  const level = adoption => mean(blocks.map(rows =>
    mean(rows.filter(u => u.adoption === adoption).map(u => mean(outcomes.get(u.id))))));
  const observedLevels = study.design === "randomized" && result.observed.status !== "unsupported" ?
    { without: level(0), with: level(1) } : null;
  return { version: 1, protocol, fingerprint, outcomes: digest(units), ...result, observedLevels, dynamics, predictedChanges: changes,
    limitations: ["Mean daily counts under simultaneous full adoption; no extrapolation to partial uptake",
      "Stratum-specific estimates are observational; simulated predictions are portfolio-wide",
      "Secondary changes are simulated, not independent evidence of unintended effects"] };
}

export async function interveneCLI(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true,
    options: { score: { type: "boolean" }, aggregate: { type: "boolean" }, out: { type: "string" } } });
  const reviews = positionals[0] === "reviews";
  if (!values.out || positionals.length !== (reviews && !values.score ? 1 : 2) ||
      values.aggregate && !(reviews && values.score))
    throw new Error("study intervene fit.json plan.json | --score frozen.json outcomes.json | reviews [--score frozen.json [--aggregate]] (all require --out FILE)");
  const read = file => JSON.parse(readFileSync(file, "utf8"));
  let output;
  if (reviews) {
    const { freezeReviews, scoreReviews } = await import("./review-rollout.mjs");
    output = values.score ? scoreReviews(read(positionals[1]), values.aggregate) : await freezeReviews();
  } else {
    const [first, second] = positionals.map(read);
    output = values.score ? scorePolicy(first, second) : freezePolicy(first, second);
  }
  writeFileSync(values.out, JSON.stringify(output, null, 2) + "\n", { mode: 0o600, flag: "wx" });
}
