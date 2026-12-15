// Long-horizon probe of team dynamics. Samples a seeded town every simulated hour and
// reports stalled work, unreviewable or permanently red pull requests and idle residents.
// A synthetic workload, not a calibration of real teams.
import { parseArgs } from "node:util";
import RepoTown from "../src/engine/index.js";
import { DAY } from "../src/engine/economy.js";
import { HOUR } from "../src/engine/playbooks/settings.js";
import { studyWorkload } from "./playbook-study.mjs";

const books = new Map(RepoTown.playbooks.map(book => [book.id, book]));
// Reasons that no assigned resident can ever resolve without a new event from outside the town.
const DEADLOCK = /Not enough qualified|Waiting for green|no qualified|Required CI/;

export function probe(seed, { days = 12, pm = true, agents = true, triage = true, ...policy } = {}) {
  const { developers, people, pulls, issues } = studyWorkload(false, 24);
  const lead = { id: "pm", avatar: "waypoint", script: "idle" };
  const world = RepoTown.createWorld({
    name: "sample/dynamics", host: false, people: pm ? [...people, lead] : people, pulls, issues,
    runs: [{ id: "ci", status: "success" }],
  }, { seed, step: 0.25, simulation: {
    developers: pm ? { ...developers, pm: { role: "pm" } } : developers,
    weeklyCoins: 140, reviewCoins: 1, meetings: [{ start: 540, minutes: 20 }], ...policy,
  } });
  const board = world.playbooks, roster = board.roster().filter(id => id !== "pm");
  for (const id of ["town.review", "town.repair", "town.code", ...(agents ? ["town.delegate"] : [])])
    board.enable(books.get(id), roster);
  if (triage) board.enable(books.get("town.triage"), roster);
  if (pm) for (const id of ["town.createIssue", "town.place", "town.assign"]) board.enable(books.get(id), ["pm"]);
  let repairs = 0, ownRepairs = 0;
  world.on("playbook:claimed", e => {
    if (e.action !== "repair") return;
    const work = world.model.byId.get(e.target)?.work;
    repairs++;
    if (e.owner === work?.authorId || e.owner === work?.sponsor) ownRepairs++;
  });
  const lastChange = new Map(), samples = [], idleReasons = {};
  const ticksPerHour = Math.round(DAY / world.game.step / 24);
  for (let h = 0; h < days * 24; h++) {
    for (let i = 0; i < ticksPerHour; i++) world.step();
    const { now, stats, payroll } = board.snapshot();
    const open = world.model.entities.filter(e => (e.kind === "pull" || e.kind === "issue") && e.state === "open");
    for (const e of open) {
      const key = JSON.stringify([e.checks, e.review, e.size, e.work?.head]);
      if (lastChange.get(e.id)?.key !== key) lastChange.set(e.id, { key, since: now });
    }
    let idle = 0, busy = 0;
    for (const id of roster) {
      const s = board.status(id);
      if (s.paused === "Off shift") continue;
      if (s.doing || s.sessions.length) busy++;
      else {
        idle++;
        idleReasons[s.reason] = (idleReasons[s.reason] ?? 0) + 1;
      }
    }
    const pullsOpen = open.filter(e => e.kind === "pull");
    samples.push({ open: pullsOpen.length, red: pullsOpen.filter(e => e.checks === "failure").length,
      issues: open.length - pullsOpen.length, merges: stats.merges, reviews: stats.reviews,
      submissions: stats.submissions, idle, busy, coins: payroll.available });
  }
  const { now } = board.snapshot(), items = new Map(board.save().items);
  const stale = [...lastChange].filter(([id, v]) => world.model.byId.get(id)?.state === "open" && now - v.since > 2 * DAY)
    .map(([id, v]) => {
      const e = world.model.byId.get(id), p = items.get(id);
      return { id, kind: e.kind, domain: e.work?.domain, hours: Math.round((now - v.since) / HOUR), checks: e.checks,
        why: board.inspect(id)?.reason ?? null, contributors: p?.contributors, revision: p?.revision };
    });
  world.step();
  return { seed, samples, stale, idleReasons, repairs, ownRepairs, errors: world.errors };
}

export function metrics({ samples, stale, repairs, ownRepairs, errors }) {
  const last = samples.at(-1), sum = key => samples.reduce((n, s) => n + s[key], 0);
  return {
    merges: last.merges, reviews: last.reviews, submissions: last.submissions, open: last.open, red: last.red,
    issues: last.issues, deadlocked: stale.filter(x => x.kind === "pull" && DEADLOCK.test(x.why ?? "")).length,
    utilization: sum("busy") / (sum("busy") + sum("idle")), coins: last.coins,
    repairs, ownRepairShare: repairs ? ownRepairs / repairs : 0, errors: errors.length,
  };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    seeds: { type: "string", default: "8" }, days: { type: "string", default: "12" },
    policy: { type: "string", default: "{}" }, trace: { type: "string" },
  } });
  const options = { days: Number(values.days), ...JSON.parse(values.policy) };
  if (values.trace) {
    const r = probe(values.trace, options);
    r.samples.forEach((s, h) => { if (h % 24 === 23) console.log(`day ${(h + 1) / 24}`, JSON.stringify(s)); });
    console.log(JSON.stringify({ stale: r.stale, idleReasons: r.idleReasons, errors: r.errors }, null, 1));
  } else {
    const rows = Array.from({ length: Number(values.seeds) }, (_, i) => metrics(probe(`dyn-${i}`, options)));
    for (const row of rows) console.log(JSON.stringify(row));
    console.log("mean", JSON.stringify(Object.fromEntries(Object.keys(rows[0]).map(key =>
      [key, Math.round(rows.reduce((n, row) => n + row[key], 0) / rows.length * 100) / 100]))));
  }
}
