import { fail } from "../util.js";
import { DOMAINS } from "./manifest.js";
import { DAY } from "./settings.js";
import { actorFor } from "./actor-identity.js";

const criteria = ["delivery", "review", "reliability", "quality", "maintenance", "mentoring", "response"];
export function validateEvidence(org, now) {
  for (const a of org.actors.values()) {
    if (!Array.isArray(a.evidence) || a.evidence.length > criteria.length * (DOMAINS.length + 1) ||
        a.evidence.some(r => !criteria.includes(r?.kind) || r.domain !== "*" && !DOMAINS.includes(r.domain) ||
          !Number.isSafeInteger(r.at) || r.at < 0 || r.at > now ||
          ![r.good, r.bad].every(n => Number.isFinite(n) && n >= 0))) fail("Invalid public evidence");
  }
}

export function estimate(ctx, row) {
  const { priorSuccess, priorFailure, evidenceDays } = ctx.config.organization;
  const factor = row ? 2 ** ((row.at - ctx.now) / (DAY * evidenceDays)) : 0;
  const good = (row?.good ?? 0) * factor, bad = (row?.bad ?? 0) * factor;
  const n = good + bad + priorSuccess + priorFailure, mean = (good + priorSuccess) / n;
  return { ...row, good, bad, mean, uncertainty: Math.sqrt(mean * (1 - mean) / (n + 1)), confidence: (good + bad) / n };
}

export function evidence(ctx, id, kind, task, success, origin = "resident") {
  const a = actorFor(ctx, id, origin);
  if (!a || !ctx.config.organization.reputation) return;
  for (const domain of ["*", task]) {
    let row = a.evidence.find(r => r.kind === kind && r.domain === domain);
    if (!row) {
      row = { kind, domain, good: 0, bad: 0, at: ctx.now };
      a.evidence.push(row);
    }
    const { good, bad } = estimate(ctx, row);
    Object.assign(row, { good: good + Number(success), bad: bad + Number(!success), at: ctx.now });
  }
}

export function standingScore(ctx, id, domain, kind, caution, origin = "resident") {
  const a = actorFor(ctx, id, origin);
  if (!a || !ctx.config.organization.reputation) return 0;
  const row = a.evidence.find(r => r.domain === domain && r.kind === kind) ??
    a.evidence.find(r => r.domain === "*" && r.kind === kind);
  const { mean, confidence, uncertainty } = estimate(ctx, row);
  return Math.round(100 * confidence * (mean - .5 - caution * uncertainty)) || 0;
}
