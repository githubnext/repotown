import assert from "node:assert/strict";
import test from "node:test";
import { campaignReviewPool } from "../src/engine/campaign-portfolio.js";
import { centralization } from "../src/engine/centralization.js";
import { aggregateDiagnostics, indivisible, portfolio, twin } from "../src/engine/convergence-aggregate.js";
import { reviewKey, reviewPanel } from "../src/engine/convergence-workload.js";

test("only the fluid law allows two peers to finish the same fractional job together", () => {
  const base = reviewPanel(7, "C");
  const rows = base.rows.slice(0, 3).map(row => ({ ...row, verificationHours: .625 }));
  const panel = { ...base, rows, calendar: { shifts: [{ day: 0, start: 540, end: 600 }] } };
  assert.equal(twin(panel, 2).values.completed, 3);
  assert.equal(indivisible(panel, 2), 2);
  assert.equal(indivisible(panel, 1), twin(panel, 1).values.completed);
});

test("late and interrupted shifts charge only available time, retaining the first assignment", () => {
  const base = reviewPanel(7, "A");
  const rows = base.rows.slice(0, 2).map(row => ({ ...row, verificationHours: 1.25 }));
  const calendar = { shifts: [{ day: 0, start: 720, end: 780 }, { day: 0, start: 840, end: 900 }] };
  const { receipts, values } = twin({ ...base, rows, calendar }, 1);
  assert.deepEqual(receipts[reviewKey(rows[0])], { start: 12, end: 14.25, delivered: 1.25, complete: true });
  assert.equal(receipts[reviewKey(rows[1])].delivered, .75);
  assert.equal(values.unfinishedHours, .5);
  assert.equal(values.waitingHours, 3 + 5.25);
});

test("one team across repositories carries FIFO balances, never re-rounds or borrows a closed week", () => {
  const pool = campaignReviewPool(), charges = [];
  const model = centralization(7, { repositories: 2, staff: 0 }, charge => {
    if (charge.kind === "review") charges.push([charge.week, charge.repository, charge.hours]);
  }, {
    workflows: [], start() {},
    intake({ repositories, week, enqueue }) {
      pool.allocateTeams(repositories, [.375, 0, .625, 0][week]);
      if (week) return;
      for (const repo of repositories) enqueue({ id: repo.name, repo }, repo.team, "review", .375);
    },
    available: team => pool.available(team),
    consume: (team, _kind, hours) => pool.consume(team, hours),
  });
  assert.equal(model.step().review, 1);
  assert.deepEqual(charges, [[0, 1, .375], [2, 1, .125], [2, 2, .5]]);
});

test("paired diagnostics separate quote inflation from charge allocation under slack and binding budgets", () => {
  const base = reviewPanel(7, "B");
  const rows = base.rows.map(row => ({ ...row, complexity: 1, verificationHours: 1 }));
  const panel = { ...base, rows };
  const d = aggregateDiagnostics(panel);
  assert.ok(Object.values(d).every(Number.isFinite));
  assert.equal(d.smallRoundingHours, 1);
  assert.equal(d.smallRoundedHours - d.smallExactHours, 1);
  assert.equal(d.smallAllocationErrorHours, 0);
  assert.equal(d.largeRoundingHours, 1);
  assert.equal(d.largeExactHours, 6);
  assert.equal(d.largeRoundedHours, 6);
  assert.equal(d.largeExactCompleted, 5);
  assert.equal(d.largeRoundedCompleted, 4);
  assert.equal(d.largeAllocationErrorHours, 0);
  assert.equal(d.longCompleted, 8);
  assert.equal(d.fluidCompleted, 6);
  assert.equal(d.lateCompleted, 3);
  assert.equal(d.lateArrivalOvercreditHours, 3);
  assert.equal(d.translatedCompleted, 6);
  assert.equal(d.openingWaitDeltaHours, 18);
  assert.equal(d.sharedTeamHours, 3);
  assert.equal(d.sharedTeamCompleted, 1);
  assert.equal(d.sharedTeamRepositories, 2);
  assert.equal(portfolio(panel, 1).values.waitingHours, null);
});
