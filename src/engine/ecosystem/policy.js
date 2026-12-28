import { random } from "../util.js";
import { compareVersions, satisfies } from "./resolver.js";

export function newer(pkg, version) {
  return pkg.versions.filter(v => !v.withdrawn && !v.version.split("+")[0].includes("-") &&
    (!v.channel || ["stable", "latest"].includes(v.channel)) && compareVersions(v.version, version) > 0);
}

export function lagOf(repo, packages, now) {
  let lag = 0, lagMinutes = 0, missedFixes = 0;
  const seen = new Set();
  for (const edge of repo.installed) {
    const key = `${edge.name}@${edge.version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const v of newer(packages.get(edge.name), edge.version)) {
      lag++;
      if (v.fix) missedFixes++;
      lagMinutes = Math.max(lagMinutes, now - (v.at ?? 0));
    }
  }
  return { lag, lagMinutes, missedFixes };
}

// Only public release information, previous observations and local constraints enter this choice.
export function adoption(repo, pkg, v, now, adopters, debt) {
  const p = repo.policy, mode = p.mode ?? "manual", name = pkg.name;
  const security = repo.alerts.includes(name);
  const current = repo.installed.filter(e => e.name === name);
  const missed = current.reduce((n, e) => Math.max(n, newer(pkg, e.version).length), 0);
  const criticality = repo.dependencies.find(d => d.name === name)?.criticality ?? 1;
  const effort = Math.ceil(((v.effort ?? 5) + Math.max(0, missed - 1) * 3 + debt / 20) *
    (1 + criticality * (1 - (p.coverage ?? 1))) * (v.migration ? .75 : 1));
  const confidence = ((v.reputation ?? 1) + (v.confidence ?? 1) + (p.coverage ?? 1) + Math.min(1, adopters / 5)) / 4;
  const evidence = { security, effort, confidence, adopters, age: now - (v.at ?? 0), capacity: p.capacity ?? 240, delay: 0 };
  if (p.ignore?.includes(name) || p.rules?.some(rule => rule.name === name && satisfies(v.version, rule.ignore ?? "*")))
    return { ...evidence, action: "ignore" };
  if (mode === "pinned" || mode === "security" && !security || mode === "manual" && !p.manualReview ||
      v.knownDefect || v.deprecated || !evidence.capacity) return { ...evidence, action: "defer" };
  const wait = mode === "conservative" ? Math.ceil(1440 * (1 + criticality * (1 - confidence) + effort / evidence.capacity)) : 0;
  const delay = security ? 0 : Math.max(0, (p.cooldown ?? 0) + wait - evidence.age);
  return { ...evidence, action: "upgrade", delay };
}

export function compatibility(edges, packages, repo, seed) {
  const failures = [];
  for (const edge of edges) {
    const v = packages.get(edge.name).versions.find(v => v.version === edge.version);
    const unmet = edge.requires.filter(c => !v.capabilities?.includes(c) || v.changed?.includes(c));
    const configuration = v.configuration?.some(c => !repo.configuration?.includes(c));
    if (!unmet.length && !configuration && !v.regression) continue;
    const build = edge.kind === "build" || !!configuration;
    const tested = random(`${seed}:${repo.name}:${edge.name}:${edge.version}:test`)() < (repo.policy.coverage ?? 1);
    failures.push({ name: edge.name, version: edge.version, depth: edge.depth, build, detected: build || tested,
      runtime: edge.runtime, reason: configuration ? "configuration" : unmet.length ? `requires ${unmet.join(", ")}` : "behavior" });
  }
  return failures;
}

// A voluntary check uses the reviewer's observable workload and the release's
// public reputation. A mandatory policy never consults these propensities.
export function securityReview(r, release, actor, now, seed, context = {}) {
  const p = r.policy.securityReview;
  if (!p || r.policy.verifyArtifacts) return { verify: !!r.policy.verifyArtifacts, report: !!r.policy.report };
  const load = context.load ?? Math.min(1, Math.max(0, r.available - now) / 1440);
  const trust = (context.trust ?? release.reputation ?? .5) * p.authoritySensitivity;
  const bias = actor === "Dependabot" || context.automated ? p.automationBias : 0;
  const attention = (1 - (context.fatigue ?? p.fatigue)) * (1 - load) * (1 - trust) * (1 - bias) *
    (1 - (context.pressure ?? 0) * p.authoritySensitivity);
  const draw = random(JSON.stringify([seed, r.name, actor, release.version, context.subject ?? r.generation, "security review"]));
  return { verify: draw() < p.verification * p.literacy * p.vigilance * attention,
    report: draw() < p.reporting * p.psychologicalSafety * (1 - load) };
}

export function checkAttestation(pkg, release) {
  const a = release.attestation;
  if (!a) return "Missing attestation";
  if (!a.valid) return "Invalid attestation";
  if (a.repository !== pkg.repo || a.subject !== `${pkg.name}@${release.version}` || a.issuer !== "release workflow")
    return "Unmatched provenance";
  return null;
}
