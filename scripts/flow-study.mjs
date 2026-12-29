// Matched arrival streams are independent of the choices and draws made by a town.
import assert from "node:assert/strict";
import RepoTown from "../src/engine/index.js";
import { DAY } from "../src/engine/economy.js";
import { HOUR } from "../src/engine/playbooks/settings.js";
import { random } from "../src/engine/util.js";
import { EXAMPLES } from "../src/engine/playbooks/examples.js";
import { studyWorkload } from "./playbook-study.mjs";
import { checkApprovals } from "./check-approvals.mjs";

export function runFlow(seed, { experiment, population = 10, complexity = "mixed", requests = 4,
  related = false, source = "question", reviews = "protected", dedicated = false, checkpoint = true,
  assignment = "available", randomResponder = false, agents = true, clover = false, days = 5, ...settings }) {
  assert.equal(experiment, "flow");
  assert.equal(typeof clover, "boolean");
  assert(["protected", "batched", "immediate"].includes(reviews));
  assert(["mixed", "small", "large"].includes(complexity));
  assert(Number.isInteger(population) && population >= 4 && population <= 10);
  assert(Number.isInteger(days) && days >= 1 && days <= 30);
  const { people, pulls, issues, developers } = studyWorkload(true);
  const crew = people.slice(0, population), ids = crew.map(p => p.id);
  const implementers = dedicated ? ids.slice(2) : ids;
  const profiles = Object.fromEntries(ids.map(id => [id, { proficiency: developers[id].proficiency ?? "practiced" }]));
  if (complexity !== "mixed") for (const item of [...issues, ...pulls]) {
    item.work.regions = complexity === "small" ? ["shared"] : ["shared", "form", "state", "edge"];
    if ("size" in item) item.size = 40 * item.work.regions.length ** 2;
  }
  const world = RepoTown.createWorld({
    name: "sample/focus", host: false, issues, pulls, people: [...crew, { id: "pm", avatar: "waypoint", script: "idle" }],
    runs: [{ id: "ci", status: "success" }], deployments: [{ id: "site" }],
  }, { step: .25, seed, production: { order: ids, randomResponder },
    // The paired workload predates local claim broadcasts and their expiry deadlines.
    features: { clover },
    simulation: { developers: { ...profiles, pm: { role: "pm" } }, weeklyCoins: 400, ...settings } });
  checkApprovals(world);
  const board = world.playbooks;
  function enable(name, members) {
    const book = structuredClone(RepoTown.playbooks.find(b => b.id === `town.${name}`));
    const action = book.contributes.at(-1).rule.action;
    if (name === "review" && reviews !== "protected") {
      const example = EXAMPLES.find(e => e.manifest.id === `example.${reviews}`);
      action.focus = example.manifest.contributes.at(-1).rule.action.focus;
    }
    if (action.focus && !checkpoint) action.focus = action.focus.filter(row => row.do !== "checkpoint");
    if (name === "assign") action.assignment = assignment;
    board.enable(book, members);
  }
  enable("assign", ["pm"]);
  enable("review", dedicated ? ids.slice(0, 2) : ids);
  enable("repair", implementers);
  enable("code", implementers);
  if (agents) enable("delegate", implementers);
  const arrivals = random(`${seed}:arrivals`), first = new Map(), last = new Map();
  let clusters = 0;
  world.on("playbook:interruption", ({ owner, time, loss }) => {
    if (!(loss > 0)) return;
    if (time - last.get(owner) < HOUR) clusters++;
    last.set(owner, time);
  });
  world.on("playbook:completed", ({ action, target, time }) => {
    if (action === "review" && !first.has(target)) first.set(target, time);
  });
  const start = board.snapshot().now, ticks = DAY / world.game.step, arrivalsPerDay = Math.ceil(ticks / 3);
  assert(Number.isInteger(requests) && requests >= 0 && requests <= arrivalsPerDay);
  for (let day = 0; day < days; day++) for (let i = 0; i < ticks; i++) {
    if (day % 7 < 5 && i < arrivalsPerDay) {
      // Use the same target person at each potential arrival even when thinning the stream.
      const recipient = ids[Math.floor(arrivals() * ids.length)];
      if (arrivals() < requests / arrivalsPerDay) {
        const target = related && board.flow(recipient)?.cognitiveTask || `other:${day}:${i}`;
        board.request(recipient, { source, target, activity: "help", urgency: "urgent", seconds: 300 });
      }
    }
    world.step();
  }
  const { flow, stats, now, delivery, ledger, payroll, error } = board.snapshot();
  assert.equal(error, null);
  assert.deepEqual(world.errors, []);
  assert.equal(payroll.issued, payroll.paid + payroll.available + payroll.expired + payroll.reserved);
  const sum = key => flow.reduce((total, row) => total + row[key], 0);
  const waits = pulls.map(p => ((first.get(p.id) ?? now) - start) / HOUR);
  const senior = flow.filter(row => profiles[row.id].proficiency === "experienced");
  return { seed, metrics: {
    merges: stats.merges, clean: delivery.cleanMerges, escaped: Object.values(ledger).reduce((n, row) => n + row.escaped, 0),
    coded: sum("coded"), submissions: stats.submissions, reviews: stats.reviews, teamValue: delivery.teamValue,
    leadHours: delivery.meanIssueLead == null ? null : delivery.meanIssueLead / HOUR,
    unreviewed: pulls.filter(p => !first.has(p.id)).length, cappedHours: waits.reduce((a, b) => a + b, 0) / waits.length,
    flowPct: 100 * sum("flowSeconds") / sum("dutySeconds"), recoveryHours: sum("recoverySeconds") / HOUR,
    interruptions: sum("interruptions"), deferred: sum("deferred"), blockedHours: sum("blockedSeconds") / HOUR,
    incidents: sum("incidentInterruptions"), clusters, maxLoad: Math.max(...flow.map(row => row.interruptions)),
    seniorShare: sum("interruptions") ? senior.reduce((n, row) => n + row.interruptions, 0) / sum("interruptions") : null,
  } };
}
