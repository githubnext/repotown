import { analyze } from "./pilot-analysis.mjs";
import { designPilot } from "./pilot-design.mjs";
import { example } from "./pilot.mjs";
import { check, compare, seal } from "./twin.mjs";
import { digest } from "./enterprise-validation.mjs";

export function fixtureDesign(origin, design = "did") {
  const template = example(design);
  const arm = (id, dispatches) => ({ id, policy: "evidence", mechanism: "Repository cap", dispatches,
    every: 24, concurrency: 10, outstanding: 10, reviewers: 2 });
  return { ...template, origin, id: "synthetic-cap", model: "cao", primary: "credits", direction: "min",
    secondary: ["executions"], safety: [{ metric: "credits", maximum: 20 }],
    hypothesis: "Increasing the cap raises credits at fixed unit price",
    authority: ["workflow-write", "organization-install"],
    constraints: { minimumApprovals: 1, maxConcurrency: 10, allowedPolicies: ["evidence"] },
    control: arm("two", 2), alternatives: [arm("four", 4)],
    units: template.units.map(u => ({ ...u, before: { credits: Array(template.baseline).fill(6),
      executions: Array(template.baseline).fill(2) } })) };
}

export function freezeChange(twin, proposed, design) {
  if (twin.origin !== design.origin || design.period !== 24 || design.model !== "cao" || design.alternatives.length !== 1)
    throw Error("Expected a two-arm daily CAO design at the snapshot origin");
  const plan = designPilot(design);
  const comparison = compare(twin, twin.policies.at(-1).config, proposed, design.post);
  const effect = comparison.effects[design.primary];
  if (!effect || !["credits", "executions", "runnerHours", "clean", "incidents", "proposals", "attention"].includes(design.primary))
    throw Error("Expected a supported flow per enterprise-day");
  return seal({ manifest: twin.manifest, origin: twin.origin, design, plan, comparison,
    predicted: effect.mean / design.post, interval: effect.interval.map(x => x / design.post) });
}

export function scoreChange(archive, observations) {
  const { design, plan, comparison, predicted, interval } = check(archive);
  if (observations.fingerprint !== archive.fingerprint ||
    design.evidence !== "simulated" && observations.authorized !== true ||
    design.evidence === "prospective" && !(observations.registration?.at < design.origin &&
      observations.registration.fingerprint === archive.fingerprint && observations.registration.receipt))
    throw Error("Unregistered intervention data");
  const result = analyze(design, plan, observations);
  const observed = result.estimates?.[0][design.primary]?.effect ?? null;
  const sign = design.direction === "min" ? -1 : 1;
  const regret = observed == null ? null : Math.max(0, sign * observed) - (sign * predicted > 0 ? sign * observed : 0);
  return { forecast: archive.fingerprint, evidence: design.evidence, outcomes: digest(observations),
    status: result.status, reasons: result.reasons, compliance: result.compliance, unsupported: comparison.unsupported,
    predicted, interval, observed, error: observed == null ? null : predicted - observed,
    covered: observed == null ? null : observed >= interval[0] && observed <= interval[1],
    sameDirection: observed == null ? null : Math.sign(predicted) === Math.sign(observed),
    preferred: sign * predicted > 0 ? design.alternatives[0].id : design.control.id, regret,
    decision: "abstain: a single contrast cannot establish independent policy ranking" };
}
