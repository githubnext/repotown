import { clamp } from "../util.js";

export const unit = n => clamp(n, 0, 1);

export function edition(config) {
  return { revision: 0, items: config.capabilities.map(c => ({
    id: c.id, availability: c.availability / 100, compatibility: c.compatibility / 100,
    quality: config.quality / 100, documentation: 0, support: 0, pull: "", issue: "",
  })) };
}

function announce(a) {
  a.metrics.releases++;
  a.burst = Math.min(3, a.burst + 1);
}

export function publish(a, version, product) {
  if (a.version === version) return;
  a.version = version;
  a.live = structuredClone(product);
  announce(a);
}

// Merging changes the next build, not the production or package channel.
export function productChanges(ctx, before, production) {
  const a = ctx.adoption;
  for (const e of ctx.model.entities) {
    if (e.kind !== "pull" || e.state !== "merged" || before.byId.get(e.id)?.state === "merged") continue;
    const changes = ctx.config.adoption.changes.filter(row => row.target === e.id || row.target === e.closes ||
      row.target === e.feature && ctx.model.byId.get(e.feature)?.state === "shipped");
    const report = a.reports.find(r => r.id === e.closes);
    if (report && !report.duplicate) changes.push(report);
    const applied = new Set();
    for (const { capability, effect } of changes) {
      const key = `${effect}:${capability}`;
      if (applied.has(key)) continue;
      applied.add(key);
      const c = a.next.items.find(row => row.id === capability);
      c.pull = e.id;
      c.issue = e.closes;
      if (effect === "feature") c.availability = 1;
      if (effect === "deprecate") c.availability = 0;
      if (effect === "breaking") c.compatibility = 0;
      if (effect === "compatibility") c.compatibility = 1;
      if (effect === "bug") c.quality = unit(c.quality + .05);
      if (effect === "regression") c.quality = unit(c.quality - .3);
      if (effect === "documentation") c.documentation = unit(c.documentation + .15);
      if (effect === "support") c.support = unit(c.support + .15);
      c.quality = unit(c.quality - (100 - (ctx.outcomes.get(e.id)?.reliability ?? e.health ?? 100)) / 200);
    }
    a.next.revision++;
  }
  for (const e of ctx.model.entities) if (e.kind === "release" && e.state === "published" &&
      before.byId.get(e.id)?.state !== "published") {
    if (production) announce(a);
    else publish(a, e.id, a.next);
  }
}

export function exposure() {
  return { requests: 0, failed: 0, latency: 0, availability: 0, compatibility: 0, quality: 0, documentation: 0, support: 0 };
}

// Weight by actual routed requests, including a candidate subsequently aborted.
export function observeUsage(ctx, { version, candidate, telemetry }) {
  const a = ctx.adoption;
  if (version.id !== a.version) publish(a, version.id, version.product ?? a.initial);
  const rows = telemetry.rows ?? [telemetry];
  for (const row of rows) {
    const product = row.version === candidate?.id ? candidate.product : a.live;
    for (const g of a.cohorts) {
      if (row.cohort && g.route !== row.cohort || !row.requests) continue;
      const e = g.exposure, item = (product ?? a.initial).items.find(c => c.id === g.need);
      e.requests += row.requests;
      e.failed += row.failed;
      e.latency += row.latency * row.requests;
      for (const key of ["availability", "compatibility", "quality", "documentation", "support"])
        e[key] += item[key] * row.requests;
    }
  }
}

export function productScore(ctx, e) {
  const a = ctx.adoption;
  if (!a || a.priority === "balanced") return 0;
  const id = e.closes || e.id;
  const report = a.reports.find(r => r.id === id);
  const change = report ?? ctx.config.adoption.changes.find(r => r.target === id || r.target === e.id || r.target === e.feature);
  if (!change || report?.duplicate) return 0;
  if (a.priority === "reliability") return ["bug", "compatibility"].includes(change.effect) ? 15 : 0;
  if (change.effect !== "feature") return 0;
  const unmet = a.capabilities.find(c => c.id === change.capability).unmet;
  return 10 + Math.round(10 * unmet / Math.max(1, a.metrics.unmet));
}
