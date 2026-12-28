import { fail, isObject, oneOf } from "../util.js";
import { fields, freeze, whole } from "../playbooks/manifest.js";
import { channel, packageName, validateRange, validateVersion } from "./resolver.js";
import { provenanceSettings } from "./integrity.js";

function list(value, limit, field) {
  if (!Array.isArray(value) || value.length > limit) fail(`Invalid ecosystem ${field}`);
  return value;
}

function names(value, limit) {
  for (const name of list(value, limit, "names"))
    if (typeof name !== "string" || !name.trim() || name.length > 128) fail("Invalid ecosystem identifier");
}

function fraction(value) {
  if (!Number.isFinite(value) || value < 0 || value > 1) fail("Expected an ecosystem fraction in [0,1]");
}

function declarations(rows) {
  for (const d of list(rows, 128, "dependencies")) {
    packageName(d.name);
    validateRange(d.range);
    channel(d.channel);
    oneOf(d.kind ?? "runtime", ["runtime", "development", "optional", "build"], "dependency kind");
    names(d.requires ?? [], 64);
    fraction(d.criticality ?? 1);
  }
}

export function validateRelease(v) {
  validateVersion(v.version);
  channel(v.channel);
  declarations(v.dependencies ?? []);
  for (const key of ["capabilities", "changed", "configuration"]) names(v[key] ?? [], 64);
  for (const key of ["notes", "migration", "tag"])
    if (v[key] != null && (typeof v[key] !== "string" || v[key].length > 2000)) fail(`Invalid ${key}`);
  for (const key of ["confidence", "reputation"]) fraction(v[key] ?? 1);
  whole(v.effort ?? 0, 0, 100000, "migration effort");
  for (const key of ["regression", "withdrawn", "fix", "deprecated", "knownDefect"])
    if (v[key] != null && typeof v[key] !== "boolean") fail(`Invalid release ${key}`);
  if (v.attestation != null) {
    const a = v.attestation;
    fields(a, ["valid", "subject", "repository", "issuer"], "attestation");
    if (typeof a.valid !== "boolean" || [a.subject, a.repository, a.issuer].some(x =>
      typeof x !== "string" || !x.trim() || x.length > 512)) fail("Invalid attestation");
  }
}

export function ecosystemSettings(input) {
  if (!isObject(input)) fail("game.simulation.ecosystem requires a package graph");
  if (input.provenance != null) provenanceSettings(input.provenance);
  const repos = new Set(), packages = new Set();
  for (const r of list(input.repositories, 10000, "repositories")) {
    if (typeof r.name !== "string" || !/^[a-z\d][a-z\d-]{0,38}\/[\w.-]{1,100}$/i.test(r.name) || repos.has(r.name))
      fail("Invalid or duplicate ecosystem repository");
    repos.add(r.name);
    declarations(r.dependencies ?? []);
    names(r.maintainers ?? [], 64);
    names(r.configuration ?? [], 64);
    oneOf(r.fidelity ?? "full", ["full", "reduced", "aggregate"], "ecosystem fidelity");
    whole(r.users ?? 0, 0, 1e10, "users");
    fraction(r.susceptibility ?? 1);
    const p = r.policy ?? {};
    if (!isObject(p)) fail("Invalid dependency policy");
    oneOf(p.mode ?? "manual", ["manual", "automated", "conservative", "security", "pinned"], "update mode");
    for (const key of ["group", "autoMerge", "autoDeploy", "manualReview", "report", "repair", "contribute", "ai", "preflight", "republish", "verifyArtifacts", "attest", "independentReview", "delegateReview"])
      if (key in p && typeof p[key] !== "boolean") fail(`Invalid dependency policy ${key}`);
    oneOf(p.succession ?? "fixed", ["fixed", "share", "replace"], "succession policy");
    fraction(p.burnout ?? 0);
    fraction(p.reviewReserve ?? 0);
    if (p.reviewReserve === 1) fail("Review reserve must leave ordinary capacity");
    if (p.verifier != null) names([p.verifier], 1);
    if ("securityReview" in p) {
      const traits = ["verification", "literacy", "vigilance", "authoritySensitivity", "automationBias", "fatigue",
        "reporting", "psychologicalSafety"];
      fields(p.securityReview, traits, "security review");
      for (const key of traits) fraction(p.securityReview[key]);
    }
    fraction(p.coverage ?? 1);
    for (const key of ["schedule", "cooldown", "reviewMinutes", "ciMinutes", "openLimit", "budget", "capacity", "debt", "deployMinutes", "repairMinutes"])
      if (key in p) whole(p[key], 0, 1e7, key);
    names(p.ignore ?? [], 128);
    for (const rule of list(p.rules ?? [], 128, "dependency rules")) {
      packageName(rule.name);
      validateRange(rule.ignore ?? "*");
    }
  }
  for (const pkg of list(input.packages, 30000, "packages")) {
    packageName(pkg.name);
    if (packages.has(pkg.name) || pkg.repo && !repos.has(pkg.repo)) fail(`Duplicate package or unknown publisher: ${pkg.name}`);
    packages.add(pkg.name);
    const seen = new Set();
    for (const v of list(pkg.versions, 256, "versions")) {
      validateRelease(v);
      whole(v.at ?? 0, -1e9, 0, "initial release time");
      if (seen.has(v.version)) fail("Duplicate package version");
      seen.add(v.version);
    }
    for (const v of list(pkg.releases ?? [], 256, "Shipyard releases")) validateRelease(v);
  }
  for (const registry of list(input.registries ?? [], 64, "registries")) {
    names([registry.name], 1);
    whole(registry.delay ?? 0, 0, 1e7, "propagation delay");
    if ("available" in registry && typeof registry.available !== "boolean") fail("Invalid registry availability");
  }
  const registries = new Set((input.registries ?? []).map(registry => registry.name));
  if (registries.size !== (input.registries ?? []).length) fail("Duplicate registry");
  for (const pkg of input.packages) if (pkg.registry && pkg.registry !== "npm" && !registries.has(pkg.registry))
    fail(`Unknown registry ${pkg.registry}`);
  return freeze(structuredClone(input));
}
