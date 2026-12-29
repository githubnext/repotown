import { resolveDependencies } from "./ecosystem/resolver.js";
import { repoAssist, repoAssistAdapter } from "./repo-assist.js";
import { draw, whole } from "./playbooks/manifest.js";
import { fail, oneOf } from "./util.js";

export const upstreamRevision = "ecc3a00d582f7800709553b37455523bed6eaf81";
export const campaignModels = ["repo-assist", "dependabot", "optimization"];
export const securityModels = ["assessment", "assurance", "remediation"];
export const portfolioModels = [...campaignModels, ...securityModels];
// Not operational adapters. These hypotheses require their own output and
// adoption contracts before they can be registered with createCAO.
export const researchProfiles = {
  compliance: { upstream: "eu-cra-compliance", worker: "conformity-release-evidence", output: "evidence gaps" },
  dreaming: { upstream: "dreaming", worker: "agents-md-curator", output: "instruction edits" },
  evolution: { upstream: "cao-evolution", worker: "failures-investigator", output: "failure investigation" },
};
const profiles = {
  dependabot: { "update-planner": [30, 5] },
  optimization: { "token-auditor": [15, 2], "token-optimizer": [45, 7] },
  assessment: { assess: [20, 2] },
  assurance: { validate: [15, 2], retest: [30, 3] },
  remediation: { coordinate: [30, 4] },
};

export function campaignSpec(model, options = {}) {
  oneOf(model, portfolioModels, "campaign model");
  const spec = repoAssist({ id: model, ...options });
  if (model === "repo-assist") return spec;
  spec.model = model;
  const source = securityModels.includes(model) ? { synthetic: true, model } :
    { repository: "githubnext/gh-cao", revision: upstreamRevision, path: `.github/workflows/${model}.md` };
  spec.workers = {};
  spec.policy.workers = {};
  for (const [key, [minutes, credits]] of Object.entries(profiles[model])) {
    const workflow = `${model}-${key}`;
    spec.workers[key] = { workflow, minutes, credits };
    spec.policy.workers[key] = { workflow };
  }
  return { ...spec, source };
}

// A common direct dependency pulls a transitive runtime with it. A pin
// outside the compatible range needs a manifest change, not just a relock.
export function dependencyEvidence(seed, name, installed, latest, stale = false) {
  const ticket = key => draw(100, seed, name, key);
  if (ticket("manifest") < 8 || installed === latest) return null;
  const from = `1.${installed}.0`, to = `1.${latest}.0`;
  const packages = new Map(["sdk", "runtime"].map(id => [id, { name: id, versions: [from, to].map(version =>
    ({ version, dependencies: id === "sdk" ? [{ name: "runtime", range: version }] : [] })) }]));
  const advisory = latest % 3 === 0;
  const graph = resolveDependencies(packages, [{ name: "sdk", range: ticket("pin") < 20 ? from : "^1.0.0" }],
    { update: ["sdk"], advisories: advisory ? [{ name: "sdk", range: `<${to}` }] : [] });
  const access = ticket("access") >= 12;
  return { from, to, access, alerts: access ? Number(advisory) : null, stale,
    configuration: ticket("configuration") < 15, drift: ticket("lock") < 35,
    incompatible: graph.conflicts.length > 0 || !graph.edges.some(e => e.name === "sdk" && e.version === to),
    group: graph.edges.map(e => e.name) };
}

export function measuredUsage(runs) {
  const workflows = new Map();
  for (const { workflow, credits } of runs) {
    if (workflow.startsWith("optimization-")) continue;
    const row = workflows.get(workflow) ?? { workflow, runs: 0, credits: 0, covered: 0 };
    row.runs++;
    if (Number.isFinite(credits)) {
      row.credits += credits;
      row.covered++;
    }
    workflows.set(workflow, row);
  }
  return [...workflows.values()].sort((a, b) => b.credits - a.credits);
}

export function maintenanceSignals({ world, name }, activity, seed) {
  const since = world.actions.now / 3600 - 9 - 168;
  return { dependency: dependencyEvidence(seed, name, 0, 3),
    usage: measuredUsage(activity.filter(e => e.repo === name && e.hour >= since)) };
}

function plan({ dependency = null, usage = [] }, spec) {
  const tasks = [];
  if (spec.model === "dependabot") {
    if (!dependency) return { tasks, score: 0 };
    const { to, alerts, stale, drift, configuration, access, incompatible, group } = dependency;
    const reason = [!access && "access gap", alerts && "alert", configuration && "configuration",
      drift && "lock drift", stale && "stale PR", incompatible && "manifest change"].filter(Boolean).join(", ");
    tasks.push({ worker: "update-planner", target: `sdk-${to}`, dependency,
      title: `Plan ${group.join(" + ") || "sdk"} update to ${to}: ${reason || "refresh"}` });
    return { tasks, score: 3 + 6 * (alerts ?? 0) + 2 * Number(stale) + Number(drift), reason };
  }
  if (usage.length) tasks.push({ worker: "token-auditor", target: "usage", usage });
  const best = usage.find(r => r.runs >= 3 && r.covered === r.runs && r.credits >= 12 && !r.optimized);
  if (best) tasks.push({ worker: "token-optimizer", target: best.workflow, usage: best,
    title: `Optimize ${best.workflow}` });
  return { tasks, score: best ? best.credits / 4 : usage.length, reason: best ? "measured cost" : "audit only" };
}

const advisory = {
  plan,
  validate(spec) {
    whole(spec.capability, 0, 100, "capability");
    for (const [key, worker] of Object.entries(spec.workers)) {
      if (!Object.hasOwn(profiles[spec.model], key) || worker.workflow !== `${spec.model}-${key}`)
        fail("Unknown advisory worker");
    }
  },
  outcome({ name }, task, spec, seed, start) {
    const quality = spec.capability;
    if (draw(100, seed, name, start, task.worker, task.target) >= quality) return { outcome: "noop" };
    return { outcome: "success", quality, effect: task.worker, evidence: task.dependency ?? task.usage };
  },
  apply(context, task, result, trace) {
    return task.worker === "token-auditor" ? { status: "audited", usage: task.usage } : context.publish(task, trace, result);
  },
};
const security = {
  validate: advisory.validate,
  plan({ security }, spec) {
    const tasks = security?.authorized ? security.tasks.filter(t => Object.hasOwn(spec.workers, t.worker)) : [];
    return { tasks, score: tasks.length ? 1 + Math.max(...tasks.map(t => t.age)) : 0, reason: "authorized scope" };
  },
  outcome(context, task, spec, seed, start) {
    const result = advisory.outcome(context, task, spec, seed, start);
    return { ...result, evidence: { request: task.target, age: task.age, worker: task.worker } };
  },
  apply(context, task, result, trace) {
    return context.security.apply(context.repo, task, { ...trace, campaign: result.campaign });
  },
};
export const campaignAdapters = { "repo-assist": repoAssistAdapter, dependabot: advisory, optimization: advisory,
  assessment: security, assurance: security, remediation: security };
