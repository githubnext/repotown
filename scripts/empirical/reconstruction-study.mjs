import { continuation } from "../../public/cracktro/studies/continuation-model.js";
import github from "../../spec/empirical/reconstruction-github.json" with { type: "json" };
import { eventUniform } from "../../public/forecast/sampling.js";
import { classes, ingest } from "./receipts.mjs";
import { boundary } from "./reconstruction.mjs";

const week = 168;
const publicKey = "public-study-fixture-1";

export function publicPanel() {
  // Collection times were not archived. Explicitly assume immediate receipt
  // of each individual transition, never of the final PR snapshot at opening.
  const end = 144, repo = "githubnext/repotown";
  const pulls = github.map(([created_at], number) => ({ number, created_at, observedAt: created_at }));
  const timeline = github.flatMap(([, merged, closed], number) => closed == null ? [] : [{
    kind: "pull", number, event: merged == null ? "closed" : "merged", created_at: closed, observedAt: closed }]);
  const coverage = [{ start: 0, end, types: ["open", "complete", "abandon"], status: "partial" }];
  const store = ingest([{ source: "github", observedAt: 0, repo, coverage, pulls, timeline }], publicKey);
  return { store, plan: boundary("review"), start: 0, end, origins: [48, 72, 96, 120], horizons: [24, 168, 672],
    source: "public", intervention: [], truth: null };
}

export function referencePanel() {
  const origins = [2, 3, 4, 5].map(w => w * week), end = 9 * week, seed = 541;
  const repos = ["studio/runtime", "studio/editor", "tools/infra"];
  const actors = Array.from({ length: 8 }, (_, i) => {
    const home = repos[i % 3], eligible = i === 0 ? repos : [home];
    return { id: `person-${i}`, kind: "person", teams: [i % 3 ? "product" : "platform"],
      eligible, repos: Object.fromEntries(eligible.map(id => [id, 1])),
      calendar: Array.from({ length: week }, (_, h) => (h + 3 * i) % 24 < 12 && (i === 0 || h < 120)) };
  });
  const events = [], intake = [];
  for (const p of actors) {
    const common = { object: p.id, repo: p.eligible[0], actor: p.id, actorType: p.kind, at: 0 };
    events.push({ ...common, type: "join", kind: "team", team: p.teams[0] },
      { ...common, type: "calendar", kind: "calendar", calendar: p.calendar });
    for (const repo of p.eligible) events.push({ ...common, type: "responsible", kind: "actor", repo });
  }
  const intervention = [{ at: 5 * week, type: "capacity", capacity: 3 }];
  for (const { at, capacity } of [{ at: 0, capacity: 1 }, ...intervention])
    events.push({ at, capacity, repo: repos[0], type: "capacity", kind: "runner", object: "shared" });
  events.push({ at: 0, type: "install", repo: repos[1], object: "routine", kind: "automation" });
  for (const repo of repos) events.push({ at: 0, type: "policy", repo, kind: "policy", object: "votes", approvals: 1 });
  for (let d = 0; d < 63; d++) {
    const count = d % 7 < 5 ? 8 : 3;
    for (let i = 0; i < count; i++) {
      const repo = repos[Math.floor(eventUniform(seed, "repo", d, i) * repos.length)];
      intake.push({ id: `work-${d}-${i}`, repo, type: "arrive", kind: d % 9 === 3 && !i ? "incident" : "issue",
        at: d * 24 + Math.floor(eventUniform(seed, "arrival", d, i) * 24) });
    }
    // Real labor omitted from the base forecast family; not external demand.
    intake.push({ id: `upkeep-${d}`, repo: repos[0], type: "arrive", kind: "maintenance", at: d * 24 + 18 });
  }
  const run = continuation({ version: 1, origin: 0, actors, repos, capacity: 1, policies: {}, items: [],
    automation: [repos[1]] }, intake, { effort: 2, service: 2, serviceSpread: 3, schedule: intervention }, seed);
  const truth = {};
  for (let t = 0; t < end; t++) {
    if (origins.includes(t)) {
      const snapshot = run.world.snapshot();
      const active = snapshot.work.filter(w => !["done", "scheduled"].includes(w.phase));
      truth[t] = { backlog: active.length, reviews: active.filter(w => w.phase === "review").length,
        approvals: active.reduce((n, w) => n + w.approvals.length, 0),
        running: snapshot.actions.runs.flatMap(([, r]) => r.jobs.filter(j => r.event.kind === "pr" && j.startedAt < t && j.startedAt != null &&
          (j.endedAt == null || j.endedAt >= t)).map(j => ({ work: r.event.work, elapsed: t - j.startedAt }))) };
    }
    run.step();
  }
  for (const e of run.evidence()) {
    const [root, ...links] = e.objects;
    const row = { type: e.type, kind: root.kind, repo: e.repo, at: e.at, object: root.id, links,
      actor: e.actor, actorType: e.actor === "automation" ? "agent" : "person", cost: e.cost, result: e.result };
    events.push(row);
    if (root.kind === "maintenance" && e.type === "work") events.push({ ...row, type: "maintain", cost: 1 });
    if (e.type === "finish") for (const t of origins) {
      const job = truth[t].running.find(j => j.work === links[0]?.id);
      if (job) job.remaining = e.at - t;
    }
  }
  const coverage = repos.map(repo => ({ repo, start: 0, end, status: "partial", types: Object.values(classes).flat() }));
  const observed = events.flatMap(e => {
    const p = eventUniform(seed, "receipt", e.type, e.object, e.at);
    if (e.type === "work" && p < .2) return [];
    return [{ ...e, observedAt: e.at + (e.type === "approve" && p < .1 ? 6 : 0) }];
  });
  const store = ingest([{ source: "enterprise", events: observed, coverage, observedAt: 0 }], publicKey);
  return { store, plan: boundary(), start: 0, end, origins, horizons: [24, week, 4 * week], source: "synthetic", intervention, truth };
}
