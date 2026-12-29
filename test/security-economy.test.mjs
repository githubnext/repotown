import assert from "node:assert/strict";
import test from "node:test";
import { securityEconomy } from "../src/engine/ecosystem/security-economy.js";
import { economicActor, fileClaim, responsibility, securityLedger } from "../src/engine/security-contracts.js";
import { resolveStudy, studyValue } from "../public/studies.js";
import { run } from "../scripts/study.mjs";

test("caps and exclusions attach to occurrences; missing evidence cannot consume an annual limit", () => {
  const terms = { liability: "negligence", cap: 20, warranty: 14, service: 3 };
  assert.equal(responsibility(terms, 40, false, false), 3);
  assert.equal(responsibility(terms, 40, false, true), 14);
  assert.equal(responsibility(terms, 40, true, true), 20);
  const policy = { start: 5, end: 9, remaining: 20, deductible: 5, exclude: true, evidence: true };
  assert.equal(fileClaim(policy, 4, 40, false, true).amount, 0);
  assert.equal(fileClaim(policy, 5, 40, true, true).amount, 0);
  assert.equal(fileClaim(policy, 6, 40, false, false).amount, 0);
  assert.equal(fileClaim(policy, 7, 12, false, true).amount, 7);
  assert.equal(fileClaim(policy, 8, 40, false, true).amount, 13);
  assert.equal(fileClaim(policy, 9, 40, false, true).reason, "uninsured");
});

test("a transfer has a counterparty and cannot reverse damage or spend a reserve twice", () => {
  const ledger = securityLedger();
  ledger.open("customer", 30);
  ledger.open("seller", 20);
  const center = { funding: 10, committed: 6, actual: 0, costs: {} };
  ledger.post(1, "damage", "externality", 7, "customer", null);
  ledger.post(2, "transfer", "warranty", 4, "seller", "customer", "v1", center);
  assert.throws(() => ledger.post(2, "transfer", "warranty", 1, "seller", "customer", "v1", center), /Unfunded/);
  assert.throws(() => ledger.post(2, "transfer", "refund", 4, null, "customer"), /Invalid/);
  assert.equal(ledger.account("customer").balance, 27);
  assert.equal(ledger.reconcile().welfare, -7);
});

test("observers disagree without sharing private measurements; silence is not zero", () => {
  const a = economicActor("A", "renew", 3, .3, 2), b = economicActor("B", "renew", 3, .3, 2);
  assert.ok(a.observe("producer", null, .8) > b.observe("producer", 0, .8));
  a.observe("producer", 7, .8);
  a.observe("producer", 3, .8);
  assert.deepEqual(a.records.get("producer").history, [7, 3]);
  assert.deepEqual(b.records.get("producer").history, [0]);
});

test("opaque supplier reports cannot change procurement bids or switching decisions", () => {
  function renew(transparent, reports) {
    const market = securityEconomy(19, { transparent });
    for (let i = 0; i < 4; i++) market.advance();
    for (const s of market.suppliers) s.reports = s.id === "Elm" ? reports : 0;
    market.advance();
    return market.firms[0].supplier.id;
  }
  assert.equal(renew(0, 10), renew(0, 0));
  assert.notEqual(renew(1, 10), renew(1, 0));
});

test("simultaneous settlements prioritize firm order over the occurrence date", () => {
  const model = securityEconomy(23);
  for (let i = 0; i < 9; i++) model.advance();
  const due = model.claims.filter(c => c.due === 9 && c.carrier === "Harbor");
  const mill = due.find(c => c.firm === "Mill");
  const lighthouse = due.find(c => c.firm === "Lighthouse");
  assert.ok(lighthouse.at < mill.at);
  assert.equal(mill.paid, mill.amount);
  assert.ok(lighthouse.paid < lighthouse.amount);
  assert.equal(model.ledger.account("Harbor").balance, 0);
});

test("historical seller and policy survive acquisition, version changes, renewal and insurer failure", () => {
  const model = securityEconomy(23, { roots: 1, shock: 4, delay: 6, merge: 5, insurance: "flat" });
  for (let i = 0; i < 4; i++) model.advance();
  const c = model.claims.find(r => r.at === 4 && r.owner === "Ash" && r.amount > 0);
  assert.equal(c.status, "pending");
  assert.ok(model.measures().pending >= c.amount);
  const original = structuredClone(c);
  for (let i = 4; i < 20; i++) {
    model.advance();
    const r = model.measures();
    assert.equal(r.welfare, 2 * r.delivered - r.development - r.investment - r.loss);
    assert.equal(r.loss, r.externality + r.residual + r.recovery);
    assert.equal(r.loss, r.small + r.medium + r.large);
    assert.equal(r.loss, r.transferred + r.retained);
    assert.equal(r.pending, model.market.carriers.reduce((n, carrier) => n + carrier.reserve, 0));
    for (const carrier of model.market.carriers) assert.ok(model.ledger.account(carrier.id).balance >= 0);
    if (i + 1 < c.due) assert.deepEqual(c, original);
  }
  assert.equal(model.suppliers.find(s => s.id === "Ash").owner, "Elm");
  const payments = model.ledger.entries.filter(e => e.ref === c.id && e.at === c.due);
  assert.equal(payments.find(e => e.category === "recourse").from, original.owner);
  assert.equal(payments.find(e => e.category === "indemnity").from, original.carrier);
  assert.ok(model.claims.some(r => r.status === "short payment"));
  assert.ok(model.measures().reinsured > 0);
});

test("registered worker agrees with the ledger, including censored claims and missing ratios", async () => {
  const { runs } = await resolveStudy({ id: "market", template: "security-economy", arms: ["Self", "Flat"], seeds: [7] });
  const [a, b] = await Promise.all(runs.map(trial => run(trial)));
  const model = securityEconomy(7, { insurance: "flat" });
  for (let i = 0; i < 20; i++) model.advance();
  assert.deepEqual(b.state, model.measures());
  assert.equal(a.state.offered, b.state.offered);
  assert.equal(a.state.transferred, 0);
  assert.equal(studyValue({ id: "security-economy" }, a.state.lossRatio, "lossRatio"), null);
  assert.ok(b.state.pending > 0);
});
