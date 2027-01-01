// Latent behaviors belong to the simulation, never to the selector or the PR inspector.
import { clamp, fail, random } from "../util.js";
import { ENGINES } from "../catalog.js";
import { sampleHealth } from "../quality.js";
import { draw, sample } from "./manifest.js";
import { DAY, HOUR, WEEK, competency, developer } from "./settings.js";
import { linesForRegions } from "./coding.js";
import { expertise } from "./knowledge.js";
import { indexOfGraph } from "../software/graph.js";
import { costOfAdaptation } from "../software/planning.js";
import { createDefectIdentity, defectIdentityId, validateDefectIdentity } from "../defect-identity.js";
import { recordNativeEvidence } from "../testing-evidence.js";
import defects from "./defects.json" with { type: "json" };

export const known = p => p.bugs.filter(b => b.found);
export const MAX_DEFECTS = 64;
export const MINUTE = 6000; // Scheduler units: hundredths of a productive second.
export const suites = config => Object.fromEntries(Object.entries(defects.profiles).map(([name, profile]) =>
  [name, { ...profile, ...config.coverage[name] }]));

export function defectLedger() {
  return Object.fromEntries(Object.keys(defects.profiles).map(type => [type, {
    initial: 0, regressions: 0, test: 0, review: 0, removed: 0, failed: 0, escaped: 0, pending: 0, knownPending: 0,
    withdrawn: 0, knownWithdrawn: 0, knownEscaped: 0,
  }]));
}

export function changeHistory(ctx, repo, domain, regions) {
  if (ctx.now - ctx.observingSince < WEEK) return [];
  return regions.map(region => {
    let recent = 0, prior = 0;
    for (const merge of ctx.merges) {
      const age = ctx.now - merge.time;
      if (age <= 0 || age > WEEK || merge.repo !== repo || merge.domain !== domain || !merge.regions.includes(region)) continue;
      if (age <= DAY) recent++;
      else prior++;
    }
    return { region, recent, prior };
  });
}

export function burst({ recent, prior }) {
  const expected = prior / 6;
  return recent < 2 ? 0 : clamp((recent - expected) / (expected + 2), 0, 1);
}

export function intensity(config, size, quality, history) {
  const { defectDensity, sizeExponent, qualityExponent } = config.repair;
  if (!size || quality === 100 || !defectDensity) return 0;
  const score = history.length ? history.reduce((n, row) => n + burst(row), 0) / history.length : 0;
  return defectDensity * (size / 100) ** sizeExponent * (1 - quality / 100) ** qualityExponent *
    2 ** (score * config.burstStrengthPercent / 100);
}

// Exponential inter-arrivals avoid exp(-lambda) underflow. An integer gamma
// mixture gives the optional negative binomial without an unbounded retry loop.
export function defectCount(lambda, rng, dispersion = 0, limit = MAX_DEFECTS) {
  if (!lambda) return 0;
  const exponential = () => -Math.log(1 - rng());
  if (dispersion) {
    let sum = 0;
    for (let i = 0; i < dispersion; i++) sum += exponential();
    lambda *= sum / dispersion;
  }
  let n = 0;
  while (n < limit && (lambda -= exponential()) > 0) n++;
  return n;
}

// PR and Git serials depend on dispatch order. Match generation, never the evidence identity or the repair stream.
export function generationKey(ctx, p) {
  return ctx.implementationStudy?.matchDefects && !p.revision ?
    JSON.stringify([p.repo, ctx.model.byId.get(p.id).closes]) : p.key;
}

function defect(ctx, p, pull, size, id, type, lineage = null) {
  const c = ctx.config.repair, key = id.startsWith("objective:") ? [ctx.seed, id] : [ctx.seed, generationKey(ctx, p), id];
  const row = sample(c.categories.map(r => [r, r.weight]), ...key, "kind");
  const rng = random(JSON.stringify([...key, "workload"]));
  const z = Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  const start = draw(p.regions.length, ...key, "start");
  const breadth = 1 + draw(p.regions.length, ...key, "breadth");
  const components = p.regions.concat(p.regions).slice(start, start + breadth);
  const principal = components.reduce((n, region) =>
    n + (ctx.model.debt?.regions.get(`${p.domain}:${region}`)?.principal ?? 0), 0);
  const complexity = 1 + c.componentFactor * (breadth - 1) + c.couplingFactor * (pull.work?.coupling ?? 0) / 100 +
    c.debtFactor * Math.min(1, principal / 600) + c.scopeFactor * Math.min(3, size / 500);
  const minutes = row.meanMinutes * Math.exp(c.sigma * z - c.sigma ** 2 / 2) * complexity;
  const units = clamp(Math.round(minutes * MINUTE), 1, 10080 * MINUTE);
  const severity = sample([[1, 60], [2, 30], [3, 10]], ...key, "severity");
  const changeRef = p.id ?? p.key;
  const identity = createDefectIdentity({
    defectId: defectIdentityId(changeRef, id),
    repositoryId: p.repositoryId ?? p.repo ?? "default",
    originatingChangeId: String(changeRef),
    originatingRevision: p.revision,
    introducedAt: ctx.now,
    affectedComponents: components,
    ...(lineage?.parentDefectId ? { parentDefectId: lineage.parentDefectId } : {}),
    ...(lineage?.originatingRepairId ? { originatingRepairId: lineage.originatingRepairId } : {}),
  });
  return { id, identity, pr: p.id, origin: p.revision, type, kind: row.kind, category: row.category, components, severity,
    blocking: draw(100, ...key, "blocking") < c.blockingPercent,
    initialMinutes: units / MINUTE, remainingMinutes: units / MINUTE, units, attempts: 0,
    found: null, detectedBy: null, detectedAt: null, detectedRevision: null, evidence: [],
    assigned: false, resolved: false, resolvingRevision: null };
}

export function appendNativeDefectEvidence(bug, p, observation) {
  if (!bug || !p) return null;
  const changeRef = p.id ?? p.key;
  const defectId = bug.identity?.defectId ?? defectIdentityId(changeRef, bug.id ?? 0);
  const revision = p.revision ?? 0;
  const {
    channel = "automated",
    strategy = "native-suite",
    actorId = "CI",
    assetId = null,
    checkId = `${channel}:${changeRef}:r${revision}`,
    attempt = 0,
    at = 0,
  } = observation;
  const row = recordNativeEvidence(bug, defectId, {
    revision, channel, strategy, actorId, assetId, checkId, attempt, observedAt: at, confirmedAt: at,
  });
  bug.detectedAt ??= at;
  bug.detectedRevision ??= revision;
  return row;
}

function introduce(ctx, p, pull, size, quality, { child = null, lineage = null, ratio = 1 }) {
  const key = [ctx.seed, generationKey(ctx, p), p.revision];
  const faults = child?.outputs.filter((_, i) => child.tickets[i] >= quality);
  const baseline = faults ? 0 : intensity(ctx.config, size, quality, p.history);
  const count = faults?.length ?? defectCount(baseline * ratio, random(JSON.stringify([...key, "count"])),
    ctx.config.repair.dispersion, MAX_DEFECTS - p.bugs.length - p.resolved.length);
  for (let i = 0; i < count; i++) {
    const id = faults ? `objective:${faults[i]}` : `${p.episode}:${p.revision}:${i}`;
    const categoryKey = faults ? [ctx.seed, id] : [...key, i];
    const type = sample(Object.entries(defects.mix[p.domain]), ...categoryKey, "category");
    ctx.ledger[type][p.revision ? "regressions" : "initial"]++;
    ctx.ledger[type].pending++;
    const bug = defect(ctx, p, pull, size, id, type, lineage);
    if (p.architecture && bug.category === "functional") {
      const { components } = indexOfGraph(ctx.architecture);
      const candidates = p.architecture.intended.filter(key => components.has(key) && !components.get(key).retired);
      const local = candidates.find(key => bug.components.includes(components.get(key).region)) ?? candidates[0];
      if (local) Object.assign(bug, { localComponent: local, routed: !!ctx.config.architecture.routes?.length });
    }
    p.bugs.push(bug);
  }
  return baseline;
}

function interfaces(ctx, p, pull) {
  const plan = p.architecture;
  if (!plan) return;
  const { components } = indexOfGraph(ctx.architecture);
  for (const id of plan.missed) {
    if (p.bugs.length >= MAX_DEFECTS) {
      plan.truncated = true;
      plan.diagnostics.push("finding limit");
      break;
    }
    const minutes = costOfAdaptation(components.get(id));
    const b = defect(ctx, p, pull, pull.size, `integration:${p.episode}:${id}`, "correctness");
    Object.assign(b, { blocking: true, kind: "integration", category: "functional", architectureComponent: id,
      initialMinutes: minutes, remainingMinutes: minutes, units: minutes * MINUTE });
    ctx.ledger.correctness.initial++;
    ctx.ledger.correctness.pending++;
    p.bugs.push(b);
  }
}

function relevantCoverage(ctx, p, component) {
  const { components, incoming } = indexOfGraph(ctx.architecture);
  let coverage = Math.max(p.architecture.coverage, components.get(component).coverage);
  for (const edge of (incoming.get(component) ?? []).slice(0, ctx.config.architecture.limit ?? 512))
    if (!components.get(edge.from).retired && (edge.kind === "test" || components.get(edge.from).kind === "test"))
      coverage = Math.max(coverage, components.get(edge.from).coverage);
  return coverage;
}

function reachesInterface(ctx, p, component) {
  const a = p.architecture;
  for (const cause of a.causes) if (cause.to === component && cause.required) {
    const assertion = a.operations[cause.root].assertion;
    if (assertion && p.specification?.behaviors.some(b => b.id === assertion &&
        b.tests.some(t => t.reaches && t.expected === b.specified))) return true;
  }
  return draw(10000, ctx.seed, p.key, component, "integration-reach") < relevantCoverage(ctx, p, component) * 10000;
}

const weight = b => b.severity * (b.category === "functional" ? 2 : 1);
const harm = rows => rows.reduce((n, b) => n + weight(b), 0);
function updateQuality(p) {
  const { initialQuality } = p.repair;
  const fixed = harm(p.resolved.filter(b => !b.origin));
  const original = fixed + harm(p.bugs.filter(b => !b.origin));
  const regressions = harm(p.bugs.filter(b => b.origin));
  p.quality = clamp(initialQuality + (100 - initialQuality) * fixed / (original + 1) - 4 * regressions, 0, 100);
  p.repair.observedQuality = Math.max(0, 100 - 4 * harm(known(p)));
}

function initialize(p, pull, quality) {
  p.quality = quality;
  p.resolved = [];
  p.repair = {
    initialSize: pull.size, initialQuality: quality, initialObservedQuality: 100, observedQuality: 100,
    attempts: [],
    requestedAt: null, firstRequest: null, lastSubmission: null,
    repairWaitSeconds: 0, reviewWaitSeconds: 0, ciSeconds: p.implementationCISeconds ?? 0, flowSeconds: 0, reviewSeconds: 0,
    humanSeconds: 0, agentSeconds: 0, preparationSeconds: 0, verificationSeconds: 0,
    activeMinutes: 0, completedUnits: 0, reviews: 0, escalations: 0, implementationSeconds: p.implementationSeconds ?? 0,
  };
}

export function produce(ctx, p, pull) {
  const key = [ctx.seed, generationKey(ctx, p)];
  const matched = ctx.implementationStudy?.matchDefects;
  const owner = p.sponsor || p.author;
  const skill = matched ? competency(developer(ctx.config, owner), p.domain) :
    owner ? expertise(ctx, developer(ctx.config, owner), p) : null;
  const ability = skill ?? 60 + draw(36, ...key, "external");
  const engine = !matched && ENGINES.includes(pull.author);
  const upgrade = ctx.config.agentUpgrade;
  const table = upgrade && pull.author === "copilot" && ctx.now - ctx.observingSince >= upgrade.hour * HOUR ?
    { copilot: { ...ctx.quality.copilot, mean: upgrade.mean } } : ctx.quality;
  const health = engine && (pull.health ?? sampleHealth(table, pull.author, random(JSON.stringify([...key, "engine"]))));
  const base = !engine ? ability : p.sponsor ? Math.round((ability + health) / 2) : health;
  const child = ctx.config.objective?.children.find(c => c.id === pull.closes);
  const craft = sample([[-12, 20], [0, 60], [12, 20]], ...key, "craft");
  const quality = child?.quality ?? pull.work?.initialQuality ?? pull.health ?? clamp(base + craft, 0, 100);
  initialize(p, pull, quality);
  // Replace the agent blend for the count only, keeping the sponsor's native craft draw and PR key.
  const ratio = engine && p.sponsor && !child ? ctx.implementationStudy?.agentHazard : undefined;
  const countQuality = ratio === undefined ? quality : clamp(ability + craft, 0, 100);
  const size = matched ? linesForRegions(p.regions.length) : pull.size;
  const baseline = introduce(ctx, p, pull, size, countQuality, { child, ratio });
  interfaces(ctx, p, pull);
  if (ratio !== undefined) return { humanIntensity: baseline, ratio, intensity: baseline * ratio };
}

// Testing can run without the repair ledger; the quality model requires it.
export function recordDefectDiscovery(ctx, bug, source, { requiredLedger = true } = {}) {
  const counts = requiredLedger ? ctx.ledger[bug.type] : ctx.ledger?.[bug.type];
  if (requiredLedger || counts) {
    counts[source]++;
    counts.knownPending++;
  }
}

// Tests keep their tickets across reruns. Each completed review is a new pass.
export function findDefects(ctx, p, reviewer = null, seconds = 0) {
  const c = ctx.config.repair;
  const size = p.lastSize ?? p.repair.initialSize;
  const effort = 1 - Math.exp(-seconds / (60 * (12 + size / 15)));
  const ability = reviewer && expertise(ctx, reviewer, p) * (.75 + reviewer.familiarity / 200);
  let found = false;
  for (const b of p.bugs) {
    if (b.found) continue;
    const profile = ctx.suites[b.type], key = b.id.startsWith("objective:") ? [ctx.seed, b.id] : [ctx.seed, p.key, b.id];
    const probability = reviewer && Math.min(.99, ability / 100 * profile.notice / 100 *
      (b.category === "functional" ? .9 : 1) * effort * c.thoroughness / 100 * (1 + c.toolingPercent / 100));
    const detected = reviewer ?
      draw(10000, ...key, reviewer.id, p.revision, "notice") < probability * 10000 :
      b.architectureComponent ? reachesInterface(ctx, p, b.architectureComponent) :
        draw(100, ...key, "reach") < (b.localComponent ? Math.max(profile.reach, 100 * relevantCoverage(ctx, p, b.localComponent)) :
          profile.reach) && draw(100, ...key, "assertion") < profile.assertion;
    if (detected) {
      b.found = reviewer ? "review" : "test";
      b.detectedBy = reviewer?.id ?? "CI";
      appendNativeDefectEvidence(b, p, {
        channel: reviewer ? "review" : "automated",
        strategy: reviewer ? "code-review" : "native-suite",
        actorId: b.detectedBy,
        assetId: reviewer ? null : `suite:${b.type}`,
        checkId: reviewer ? `review:${p.id}:r${p.revision ?? 0}:${reviewer.id}` : `ci:${p.id}:r${p.revision ?? 0}`,
        attempt: reviewer ? (p.reviewers?.length ?? 0) : 0,
        at: ctx.now,
      });
      if (b.architectureComponent) p.architecture.detections.push({ component: b.architectureComponent,
        source: b.found, by: b.detectedBy, at: ctx.now });
      recordDefectDiscovery(ctx, b, b.found);
      found ||= b.blocking;
    }
  }
  if (!ctx.testing) verifyNativeRepairs(
    p,
    reviewer ? reviewer.id : "CI",
    reviewer ? `review:${p.id}:r${p.revision ?? 0}:${reviewer.id}` : `ci:${p.id}:r${p.revision ?? 0}`,
    ctx.now,
  );
  updateQuality(p);
  return found;
}

export function verifyNativeRepairs(p, actorId, checkId, at) {
  const attempts = p?.repair?.attempts;
  if (!Array.isArray(attempts) || !attempts.length) return;
  const revision = p.revision ?? 0;
  const allBugs = [...(p.bugs ?? []), ...(p.resolved ?? [])];
  for (const attempt of attempts) {
    if (attempt.verificationStatus !== "pending" || revision < attempt.resultingRevision) continue;
    if (actorId !== "CI" && actorId === attempt.actorId) continue;
    const confirmedRegression = allBugs.some(b =>
      b.identity?.originatingRepairId === attempt.repairId && b.found != null && !b.resolved);
    const failed = attempt.incompleteDefectIds.length > 0 || confirmedRegression;
    attempt.verificationStatus = failed ? "failed" : "passed";
    attempt.independentlyVerified = !failed && Boolean(actorId) && actorId !== attempt.actorId;
    attempt.verifiedAt = at;
    attempt.verifiedBy = actorId;
    attempt.verificationCheckId = checkId;
    for (const b of p.resolved ?? []) {
      if (b.resolvedByRepairId === attempt.repairId && b.verificationStatus === "pending") {
        b.verificationStatus = attempt.verificationStatus;
        b.independentlyVerified = attempt.independentlyVerified;
        b.verifiedAt = at;
      }
    }
  }
}

export function revise(ctx, p, fixer, job) {
  const c = ctx.config.repair;
  const ability = job.assisted ? job.agentQuality ?? c.agentQuality : c.repairQuality ?? expertise(ctx, fixer, p);
  const fromRevision = p.revision;
  const nextRevision = ++p.revision;
  const key = [ctx.seed, p.key, nextRevision];
  const changeRef = p.id ?? p.key;
  const repositoryId = p.repositoryId ?? p.repo;
  const repairId = repositoryId ? JSON.stringify([repositoryId, changeRef, "repair", nextRevision, fixer.id])
    : `${changeRef}:repair:r${nextRevision}:${fixer.id}`;
  const targetDefectIds = (job.findings ?? []).map(id => defectIdentityId(changeRef, id));
  const resolvedDefectIds = [];
  const incompleteDefectIds = [];
  p.lastSize = job.changedLines;
  p.bugs = p.bugs.filter(b => {
    if (!job.findings.includes(b.id)) return true;
    if (!b.found || !b.assigned || b.units || b.resolved) fail("Invalid repair settlement");
    const canonicalId = b.identity?.defectId ?? defectIdentityId(changeRef, b.id);
    const totals = ctx.ledger[b.type];
    if (draw(10000, ...key, b.id, "repair") >= ability * ctx.suites[b.type].repair) {
      totals.failed++;
      b.attempts++;
      b.assigned = false;
      b.units = Math.round(b.initialMinutes * MINUTE);
      b.remainingMinutes = b.initialMinutes;
      incompleteDefectIds.push(canonicalId);
      b.repairHistory = [...(b.repairHistory ?? []), {
        repairId, revision: nextRevision, actorId: fixer.id, assisted: Boolean(job.assisted), outcome: "incomplete", at: ctx.now,
      }];
      return true;
    }
    b.resolved = true;
    if (b.architectureComponent && !p.architecture.adapted.includes(b.architectureComponent))
      p.architecture.adapted.push(b.architectureComponent);
    b.resolvingRevision = p.revision;
    b.resolvedByRepairId = repairId;
    b.verificationStatus = "pending";
    b.verifiedAt = null;
    b.repairHistory = [...(b.repairHistory ?? []), {
      repairId, revision: nextRevision, actorId: fixer.id, assisted: Boolean(job.assisted), outcome: "resolved", at: ctx.now,
    }];
    resolvedDefectIds.push(canonicalId);
    if (ctx.org && (ctx.config.organization.memory || ctx.config.organization.reputation)) b.resolvedBy = fixer.id;
    p.resolved.push(b);
    totals.removed++;
    totals.pending--;
    totals.knownPending--;
    return false;
  });
  if (p.architecture?.stale && job.rebaseArchitecture && p.architecture.stale === job.rebaseArchitecture) {
    for (const id of job.rebaseTargets) if (!p.architecture.adapted.includes(id)) p.architecture.adapted.push(id);
    p.architecture.rebased = [...new Set([...(p.architecture.rebased ?? []), ...job.rebaseTargets])];
    delete p.architecture.invalidated;
    delete p.architecture.stale;
    p.architecture.refreshed = ctx.architecture.revision;
  }
  const parentDefectId = targetDefectIds.length === 1
    ? targetDefectIds[0]
    : (resolvedDefectIds[0] ?? targetDefectIds[0] ?? null);
  const beforeIntroduce = p.bugs.length;
  introduce(
    ctx,
    p,
    ctx.model.byId.get(p.id),
    job.artifact && job.artifact !== "code" ? 0 : job.changedLines,
    ability,
    { lineage: { originatingRepairId: repairId, ...(parentDefectId ? { parentDefectId } : {}) } },
  );
  const introducedDefectIds = p.bugs.slice(beforeIntroduce).map(b => b.identity.defectId);
  (p.repair.attempts ??= []).push({
    repairId,
    repositoryId,
    targetId: changeRef,
    actorId: fixer.id,
    assisted: Boolean(job.assisted),
    fromRevision,
    resultingRevision: nextRevision,
    targetDefectIds,
    resolvedDefectIds,
    incompleteDefectIds,
    introducedDefectIds,
    effortSeconds: job.productiveSeconds ?? 0,
    verificationStatus: resolvedDefectIds.length || targetDefectIds.length ? "pending" : "not-needed",
    verifiedAt: null,
    verifiedBy: null,
    verificationCheckId: null,
    at: ctx.now,
  });
  updateQuality(p);
  p.repair.lastSubmission = ctx.now;
  p.repair.requestedAt = null;
  // Like GitHub's most-recent-push rule: earlier fixers may approve a later head.
  p.contributors = [...new Set([p.author, p.sponsor, fixer.id].filter(Boolean))];
  p.votes = [];
  p.reviewers = [];
  p.head = `playbook:${p.episode}:${p.revision}`;
  p.opened = ctx.now;
}

export function validateDefects(p) {
  if (p.quality == null && !p.bugs.length && !p.repair) return;
  if (!p.repair || !Array.isArray(p.resolved) || p.bugs.length + p.resolved.length > MAX_DEFECTS ||
      p.repair.attempts !== undefined && !Array.isArray(p.repair.attempts) ||
      !Number.isFinite(p.repair.initialSize) || p.repair.initialSize < 0 ||
      !["repairWaitSeconds", "reviewWaitSeconds", "ciSeconds", "flowSeconds", "reviewSeconds", "humanSeconds",
        "agentSeconds", "preparationSeconds", "verificationSeconds", "implementationSeconds", "reviews", "escalations"]
        .every(key => Number.isSafeInteger(p.repair[key]) && p.repair[key] >= 0) ||
      p.repair.activeMinutes !== (p.repair.humanSeconds + p.repair.agentSeconds) / 60 ||
      ![p.quality, p.repair.initialQuality, p.repair.observedQuality].every(q => Number.isFinite(q) && q >= 0 && q <= 100))
    fail("Invalid saved repair model");
  const ids = new Set();
  let completed = 0;
  for (const b of [...p.bugs, ...p.resolved]) {
    const identity = b.identity ? validateDefectIdentity(b.identity) : null;
    const uniqueComponents = Array.isArray(b.components) ? [...new Set(b.components)] : [];
    const initial = Math.round(b.initialMinutes * MINUTE);
    if (typeof b.id !== "string" || ids.has(b.id) || b.pr !== p.id || !Number.isSafeInteger(initial) || initial <= 0 ||
        initial > 10080 * MINUTE || b.initialMinutes !== initial / MINUTE || !Object.hasOwn(defects.profiles, b.type) ||
        !Number.isSafeInteger(b.units) || b.units < 0 || b.units > initial || b.remainingMinutes !== b.units / MINUTE ||
        !Number.isSafeInteger(b.attempts) || b.attempts < 0 || !Number.isInteger(b.origin) || b.origin < 0 || b.origin > p.revision ||
        b.architectureComponent != null && !p.architecture?.missed.includes(b.architectureComponent) ||
        b.localComponent != null && !p.architecture?.intended.includes(b.localComponent) ||
        b.routed && !b.localComponent ||
        ![1, 2, 3].includes(b.severity) || !["maintainability", "functional"].includes(b.category) ||
        !Array.isArray(b.components) || !b.components.length || b.components.some(id => !p.regions.includes(id)) ||
        ![null, "test", "review"].includes(b.found) || typeof b.blocking !== "boolean" ||
        b.evidence !== undefined && !Array.isArray(b.evidence) ||
        b.detectedAt != null && (!Number.isFinite(b.detectedAt) || b.detectedAt < 0) ||
        b.detectedRevision != null && (!Number.isInteger(b.detectedRevision) || b.detectedRevision < 0 || b.detectedRevision > p.revision) ||
        b.verificationStatus !== undefined && !["not-needed", "pending", "passed", "failed"].includes(b.verificationStatus) ||
        b.repairHistory !== undefined && !Array.isArray(b.repairHistory) ||
        typeof b.assigned !== "boolean" || !b.found && (b.assigned || b.attempts) ||
        !b.assigned && b.units !== initial || b.resolved !== p.resolved.includes(b) ||
        identity && (identity.defectId !== defectIdentityId(p.id ?? p.key, b.id) ||
          identity.repositoryId !== (p.repositoryId ?? p.repo ?? "default") ||
          identity.originatingChangeId !== String(p.id ?? p.key) ||
          identity.originatingRevision !== String(b.origin) ||
          identity.parentDefectId === identity.defectId ||
          identity.affectedComponents.length !== uniqueComponents.length ||
          !uniqueComponents.every((component, index) => identity.affectedComponents[index] === component)) ||
        b.resolvedBy !== undefined && (!b.resolved || typeof b.resolvedBy !== "string" || !b.resolvedBy) ||
        (b.resolved ? !b.found || b.units || !(b.resolvingRevision > b.origin && b.resolvingRevision <= p.revision) : b.resolvingRevision !== null))
      fail("Invalid saved repair finding");
    ids.add(b.id);
    completed += initial * (1 + b.attempts) - b.units;
  }
  if (Array.isArray(p.repair.attempts)) {
    const repairIds = new Set();
    for (const attempt of p.repair.attempts) {
      if (!attempt || typeof attempt !== "object" || typeof attempt.repairId !== "string" || !attempt.repairId ||
          repairIds.has(attempt.repairId) ||
          !["not-needed", "pending", "passed", "failed"].includes(attempt.verificationStatus ?? "pending") ||
          !Array.isArray(attempt.resolvedDefectIds ?? []) || !Array.isArray(attempt.incompleteDefectIds ?? [])) {
        fail("Invalid saved repair model");
      }
      const resolvedSet = new Set(attempt.resolvedDefectIds ?? []);
      if ((attempt.incompleteDefectIds ?? []).some(id => resolvedSet.has(id))) {
        fail("Invalid saved repair model");
      }
      repairIds.add(attempt.repairId);
    }
  }
  if (completed !== p.repair.completedUnits) fail("Invalid saved repair progress");
}

// A withdrawn or externally replaced head is unresolved, not evidence that anyone fixed its defects.
export function retire(ctx, p, merged) {
  if (merged && p.managed && p.quality != null) {
    ctx.stats.managedMerges++;
    if (p.bugs.length) ctx.stats.defectiveMerges++;
  }
  for (const b of p.bugs) {
    const totals = ctx.ledger[b.type];
    if (!merged) {
      totals.withdrawn++;
      if (b.found) totals.knownWithdrawn++;
      continue;
    }
    totals.pending--;
    totals.escaped++;
    if (b.found) {
      totals.knownPending--;
      totals.knownEscaped++;
    }
  }
}
