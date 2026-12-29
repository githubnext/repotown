import { remainingFunding } from "../enterprise.js";
import { coefficientOfVariation, mean, sum } from "../experiment-statistics.js";
import { governance } from "../governance.js";
import { maintenanceMemory } from "../institutional-memory.js";
import { fields, whole } from "../playbooks/manifest.js";
import { economicActor, fileClaim, insuranceMarket, responsibility, sampleControls, securityLedger } from "../security-contracts.js";
import { commonCause, concentration, tail } from "../technology.js";
import { oneOf, random } from "../util.js";
import { portfolioAdmission } from "./security-governor.js";

const choices = {
  insurance: ["risk", "self", "flat", "incentive"],
  liability: ["shared", "consumer", "supplier", "negligence", "strict"],
  funding: ["voluntary", "collective", "proportional", "required", "subsidy"],
  assurance: ["adaptive", "none", "assessment", "certificate", "independent", "continuous", "provenance"],
  book: ["competitive", "concentrated", "balanced"],
};
const defaults = { quality: 70, roots: 2, scale: 1, automation: 60, severity: 1, shock: 0, quiet: 0,
  growth: 0, delay: 2, merge: 0, transparent: 1, mandatory: 0, deductible: 6, limit: 60, cap: 40,
  discount: 25, subsidy: 2, capital: 90, exclude: 0, service: 0, warranty: 0, supplier: 0, prevention: 0 };
const maxima = { roots: 3, scale: 3, severity: 5, growth: 1, mandatory: 1, transparent: 1, exclude: 1,
  delay: 12, deductible: 40, capital: 10000, supplier: 3, prevention: 30, subsidy: 8 };

export function economyConfig(input = {}) {
  fields(input, [...Object.keys(defaults), ...Object.keys(choices)], "security economy");
  const p = { ...defaults, insurance: choices.insurance[0], liability: choices.liability[0],
    funding: choices.funding[0], assurance: choices.assurance[0], book: choices.book[0], ...input };
  for (const [key, list] of Object.entries(choices)) {
    oneOf(p[key], list, key);
  }
  for (const key of Object.keys(defaults)) {
    const min = ["roots", "scale", "severity", "delay", "limit", "capital"].includes(key) ? 1 : 0;
    whole(p[key], min, maxima[key] ?? 100, key);
  }
  return p;
}

const names = ["Orchard", "Pier", "Mill", "Cedar", "Lighthouse", "Valley", "Station", "Garden"];
const sizeKey = ["", "small", "medium", "large"];
const clamp = (x, max) => Math.max(0, Math.min(max, x));
const total = (rows, key) => sum(rows.map(x => x[key]));
const rate = (n, d) => d ? n / d : -1;

function leadership(id) {
  return governance({ initial: { prevention: 10 }, objective: { horizon: 4 },
    actuators: { prevention: { min: 1, max: 30, delay: 1, minimum: 2, cost: 1 } },
    controllers: [{ id, interval: 4, scope: "enterprise", rights: ["prevention"],
      propose({ observation: o, active }) {
        const target = 3 + o.risk * o.retention * 2 + o.responsibility * 6 + o.reward + o.experience;
        return [{ key: "prevention", value: Math.round(clamp((target + active.prevention) / 2, 30)),
          reason: "Balance retained exposure against product capacity" }];
      } }] });
}

export function securityEconomy(seed, input = {}) {
  whole(seed, 0, 0xffffffff, "seed");
  const p = economyConfig(input), ledger = securityLedger(), { account, post } = ledger;
  const market = insuranceMarket(ledger, p), memory = maintenanceMemory(52, 2);
  const failure = commonCause(seed, 85, 35);
  const rng = (...keys) => random(["economy", seed, ...keys].join(":"));
  const draw = (...keys) => rng(...keys)();
  const suppliers = ["Elm", "Ash", "Oak"].map((id, i) => {
    ledger.open(id, 70 * p.scale);
    return { ...economicActor(id, "renewals", 20, .45, 4), owner: id, root: `Core-${i % p.roots + 1}`,
      price: 6 + i, version: 1, defects: 1 + Math.floor(5 * draw(id)), reports: 0, effort: 0 };
  });
  const roots = Array.from(new Set(suppliers.map(s => s.root)), id => {
    ledger.open(id, 0);
    return { ...economicActor(id, "maintenance coverage", 32, .2, 4), funded: 0, required: 0,
      maintainer: economicActor(`${id} team`, "resolve reported problems", 32, .4, 3), reports: 0 };
  });
  const auditor = economicActor("Registry", "certificate renewals", 24, .65, 2);
  const verifier = economicActor("Verifier", "accurate assurance", 36, .2, 4);
  for (const a of [auditor, verifier]) ledger.open(a.id, a.budget);
  const firms = names.map((id, i) => {
    const tier = 1 + Math.floor(draw("size", i) * 3), size = tier * p.scale;
    const role = (name, objective, tolerance, horizon) =>
      economicActor(`${id} ${name}`, objective, 100 * size, tolerance, horizon);
    const customer = role("customer", "reliable service", .35, 4);
    ledger.open(customer.id, 0);
    ledger.open(id, 160 * size);
    return { id, size, tier, customer, finance: role("finance", "net earnings", .1 + .8 * draw("risk", i), 5),
      procurement: role("procurement", "low switching cost", .6, 3), legal: role("legal", "reduce liability", .2, 6),
      compliance: role("compliance", "qualify for bids", .7, 2), governor: leadership(id), index: i,
      defects: 1 + Math.floor(7 * draw("controls", i)), supplier: suppliers[i % 3], policy: null, certificate: null,
      start: p.growth && i >= 4 ? 1 + 4 * (i - 3) : 1, exited: false, history: [], publicCount: null,
      loss: 0, previous: 0, renewals: [], center: null, decision: null, alert: null, disclosed: true, signed: null };
  });
  const claims = [], periods = [], contracts = [];
  let quarter = 0;
  const m = { offered: 0, delivered: 0, incidents: 0, externality: 0, compensation: 0, recourse: 0,
    uninsured: 0, excluded: 0, insured: 0, proposals: 0, eligibleRisk: 0, insuredRisk: 0, certified: 0,
    falseAssurance: 0, switches: 0, entries: 0, exits: 0, bankruptcies: 0, opportunity: 0, shared: 0,
    benchmark: 0, disclosures: 0, maintenance: 0, small: 0, medium: 0, large: 0, claimsFiled: 0 };

  function settle() {
    const due = claims.filter(c => c.due === quarter);
    due.sort((a, b) => names.indexOf(a.firm) - names.indexOf(b.firm));
    for (const c of due) {
      post(quarter, "transfer", "recourse", c.upstream, c.owner, c.firm, c.id);
      post(quarter, "transfer", "compensation", c.compensation, c.firm, c.customer, c.id);
      m.compensation += c.compensation;
      m.recourse += c.upstream;
      c.paid = market.settle(quarter, c);
      c.status = c.paid < c.amount ? "short payment" : "closed";
    }
  }
  function procure(f, funding) {
    const bids = suppliers.filter(s => account(s.owner).balance > 0).map(s => {
      const reports = p.transparent ? s.reports : null;
      const risk = f.procurement.observe(s.id, reports, .7);
      const migration = f.supplier === s ? 0 : 4;
      const price = s.price + risk + 2 * (reports ?? 0) + migration + Number(p.funding === "required" && s.effort < 3) * 5;
      return { s, price };
    });
    const winner = p.supplier ? bids.find(b => b.s === suppliers[p.supplier - 1]) :
      bids.sort((a, b) => a.price - b.price)[0];
    if (!winner) return false;
    f.center = { funding, committed: 0, actual: 0, costs: {} };
    const s = winner.s;
    if (f.supplier !== s) {
      post(quarter, "expense", "diversification", 4 * f.size, f.id, null, s.id, f.center);
      m.switches++;
    }
    f.supplier = s;
    post(quarter, "transfer", "procurement", s.price * f.size, f.id, s.owner, s.id, f.center);
    return true;
  }
  function audit(f, privateRisk) {
    const { size, id, center } = f;
    if (f.certificate?.expires > quarter) return;
    const pressure = f.compliance.observe(id, f.publicCount, .5);
    const mode = p.mandatory ? "independent" : p.assurance !== "adaptive" ? p.assurance :
      pressure > 2 || privateRisk > 3 ? "certificate" : "none";
    const fee = { none: 0, assessment: 2, certificate: 3, independent: 6, continuous: 8, provenance: 5 }[mode] * size;
    f.certificate = null;
    if (!fee) return;
    const independent = ["independent", "continuous", "provenance"].includes(mode);
    const provider = independent ? verifier : auditor;
    const blind = draw(quarter, "blind", provider.id) > .6 + .004 * p.quality;
    const sensitivity = p.quality / 100 * (independent ? 1 : .65);
    const count = blind ? null : sampleControls(f.defects, sensitivity, independent ? 1 : .7, rng(quarter, id, mode));
    const estimate = provider.observe(id, count, sensitivity);
    const valid = count !== null && estimate < 3.2 && mode !== "assessment";
    post(quarter, "transfer", "assurance", fee, id, provider.id, mode, center);
    post(quarter, "expense", "audit labor", Math.ceil(.8 * fee), provider.id, null, id);
    post(quarter, "expense", "compliance", size * (1 + Number(valid)), id, null, mode, center);
    f.certificate = { mode, count, valid, issued: quarter, expires: quarter + (mode === "certificate" ? 8 : 4) };
    if (valid) {
      m.certified++;
      if (f.defects >= 4) m.falseAssurance++;
    }
  }
  function underwrite(f, risk, certified) {
    const { id, supplier, size, center } = f;
    const quotes = [];
    if (p.insurance !== "self") for (const carrier of market.carriers) {
      const inspect = p.insurance !== "flat" && account(carrier.id).balance > carrier.reserve + 2 &&
        (!p.transparent || f.publicCount == null || !certified);
      let signal = p.transparent ? f.publicCount : null;
      if (inspect && !carrier.failed) {
        post(quarter, "expense", "underwriting", 1, carrier.id, null, id);
        market.totals.expenses++;
        signal = sampleControls(f.defects, p.quality / 100, .75, rng(quarter, carrier.id, id));
      }
      const quote = market.quote(carrier, quarter, id, size, supplier.root, signal, certified,
        f.plan?.prevention ?? 0);
      if (quote) quotes.push(quote);
    }
    const willingness = size * (4 + risk * (3.8 - f.finance.tolerance) + f.previous / (12 * size)) *
      (1 - p.deductible / 80) * (p.limit / 60) ** .5;
    f.policy = quotes.sort((a, b) => a.premium - b.premium).find(q =>
      q.premium <= Math.min(willingness, remainingFunding(center) * .35)) ?? null;
    m.proposals++;
    m.eligibleRisk += f.defects;
    if (f.policy) {
      market.bind(f.policy, center);
      m.insured++;
      m.insuredRisk += f.defects;
      f.renewals.push(f.policy.premium / size);
    }
    f.history.push({ at: quarter, risk, signal: f.publicCount, certified, quotes: structuredClone(quotes),
      willingness, carrier: f.policy?.carrier, supplier: supplier.id });
  }
  function plan(f) {
    const { id, size } = f;
    const cash = account(id).balance;
    if (cash < 60 * size) return false;
    if (!procure(f, Math.min(cash, f.finance.budget))) return false;
    const prior = f.finance.observe(id, f.alert, .8);
    const legal = f.legal.observe(id, f.publicCount, .6);
    audit(f, prior);
    const risk = f.certificate?.issued === quarter && f.certificate.count != null ?
      (prior + f.finance.observe(`${id} audit`, f.certificate.count, p.quality / 100)) / 2 : prior;
    const certified = Boolean(f.certificate?.valid && f.certificate.issued + 4 >= quarter);
    underwrite(f, risk, certified);
    const exposure = responsibility(p, 40, legal > 2, true) / 40;
    f.disclosed = p.transparent || exposure * legal > 1 || certified;
    const retention = f.policy ? Math.min(1, .3 + p.deductible / 45) : 1;
    f.decision = { risk, retention, responsibility: exposure, experience: Math.min(5, f.previous / (10 * size)),
      reward: f.policy && p.insurance === "incentive" ? (p.discount + p.subsidy * 5) / 8 : 0 };
    f.previous = 0;
    return true;
  }
  function invest(f, active, cost, users) {
    const { id, size, center, supplier, decision: d } = f;
    const spend = (category, desired, to = null) => {
      const paid = Math.min(remainingFunding(center), Math.round(desired));
      post(quarter, to ? "transfer" : "expense", category, paid, id, to, supplier.root, center);
      return paid;
    };
    spend("planning", cost);
    const root = roots.find(r => r.id === supplier.root);
    const target = 4 * users.length;
    const pledge = { collective: 4, proportional: target * size / total(users, "size"), required: 4,
      voluntary: d.risk * d.retention * size / users.length, subsidy: 2 }[p.funding];
    root.funded += spend("sponsorship", Math.min(8, pledge), root.id);
    const prevention = spend("prevention", size * (p.prevention || active.prevention));
    if (f.policy && (p.insurance === "incentive" || p.funding === "subsidy")) {
      const carrier = f.policy.carrier;
      const aid = Math.min(Math.floor(prevention / 3), size * p.subsidy, Math.max(0, account(carrier).balance));
      post(quarter, "transfer", "subsidy", aid, carrier, p.funding === "subsidy" ? root.id : id, id);
      if (p.funding === "subsidy") root.funded += aid;
      market.totals.expenses += aid;
    }
    const detection = spend("detection", size * (2 + d.risk));
    const investigation = spend("investigation", size * (1 + d.experience));
    const remediation = spend("remediation", size * (3 + d.risk * d.retention + d.responsibility * 3));
    const learning = spend("learning", size * (1 + d.experience));
    const verification = spend("verification", size * (2 + prevention / (3 * size)));
    const product = spend("development", remainingFunding(center));
    f.plan = { prevention, detection, investigation, remediation, learning, verification, product };
    const current = { id: `${id}@${quarter}`, at: quarter, firm: id, supplier: supplier.id, owner: supplier.owner,
      root: supplier.root, version: supplier.version, policy: f.policy, certified: f.history.at(-1).certified,
      terms: { liability: p.liability, service: p.service * size, warranty: p.warranty * size, cap: p.cap * size } };
    contracts.push(current);
    f.signed = current;
  }
  function maintain(live) {
    for (const r of roots) {
      const users = live.filter(f => f.supplier.root === r.id);
      r.required = users.length * 4;
      const priority = r.observe(r.id, r.reports, .6);
      const backlog = r.maintainer.observe(r.id, r.reports, .8);
      const labor = Math.min(r.budget, r.maintainer.budget, r.funded, Math.ceil(r.required + priority + backlog));
      r.reports = 0;
      post(quarter, "expense", "maintenance", labor, r.id, null);
      m.shared += labor;
      m.benchmark += r.required;
      r.funded = labor;
    }
    for (const s of suppliers) {
      const clients = live.filter(f => f.supplier === s);
      const risk = s.observe(s.id, s.reports, .6);
      const liability = responsibility(p, 20, risk > 2, true) / 20;
      s.effort = Math.min(s.budget, Math.max(0, account(s.owner).balance),
        Math.round(clients.length * (1 + risk * liability + Number(p.warranty > 0))));
      post(quarter, "expense", "maintenance", s.effort, s.owner, null, s.id);
      m.maintenance += s.effort;
      if (s.effort >= 2) s.version++;
      s.defects = clamp(s.defects + 1 - Math.floor(s.effort / Math.max(1, clients.length * 2)), 8);
      s.reports = 0;
    }
  }
  function incident(f, systemic, magnitude) {
    const { id, size, signed: contract, plan: a } = f;
    const loss = Math.ceil(size * magnitude / (1 + a.remediation / (20 * size)));
    const downstream = Math.ceil(loss * .6), recovery = Math.floor(loss * .15);
    const ref = `Q${quarter}-${id}`;
    post(quarter, "damage", "recovery", recovery, id, null, ref);
    post(quarter, "damage", "residual", loss - downstream - recovery, id, null, ref);
    post(quarter, "damage", "externality", downstream, f.customer.id, null, ref);
    const stale = f.supplier.version === contract.version && f.supplier.effort < 2;
    const compensation = responsibility(contract.terms, downstream, a.prevention < 12 * size, stale);
    const exposed = loss - downstream + compensation;
    const upstream = systemic ? responsibility(contract.terms, exposed, f.supplier.effort < 3, stale) : 0;
    const net = exposed - upstream;
    const claim = fileClaim(contract.policy, quarter, net, systemic, contract.certified);
    const row = { ...claim, id: ref, at: quarter, due: quarter + p.delay + Number(a.investigation < 2 * size),
      firm: id, customer: f.customer.id, owner: contract.owner, contract: contract.id, version: contract.version,
      root: contract.root, supplier: contract.supplier, carrier: contract.policy?.carrier, systemic, loss, downstream,
      compensation, upstream, paid: 0, status: "pending" };
    claims.push(row);
    market.reserve(quarter, row);
    m.claimsFiled += Number(row.amount > 0);
    m.excluded += Number(row.reason.includes("excluded"));
    m.externality += downstream;
    m.incidents++;
    m[sizeKey[f.tier]] += loss;
    m.uninsured += net - claim.amount;
    f.loss += loss;
    f.previous += net;
    if (f.disclosed) {
      f.supplier.reports++;
      if (systemic) roots.find(r => r.id === contract.root).reports++;
      m.disclosures++;
    }
    if (a.learning >= 2 * size) memory.install({ key: id, owner: id, cue: contract.root, practice: contract.root,
      scope: id, confidence: .8, source: ref, personal: true });
  }
  function operate(f, demand) {
    const { id, supplier: s, size, plan: a, signed } = f;
    const root = roots.find(r => r.id === signed.root);
    const maintenance = root.funded / root.required;
    const learned = memory.select(id).find(e => e.practice === root.id);
    const knowledge = learned ? memory.strength(learned) : 0;
    const independent = a.verification >= size * 6 || f.certificate?.mode === "provenance";
    const bill = { family: root.id, version: `${root.id}@${signed.version}`, library: root.id, pool: root.id,
      engine: root.id, instructions: s.id, store: s.owner, knowledge: id, dataset: root.id, rubric: root.id };
    const reviewer = independent ? { family: id, pool: id, dataset: id } : bill;
    const admitted = portfolioAdmission({ strategy: "guarded", minChecks: 1 }, f.decision.risk > 3,
      [bill, reviewer], 1);
    const demandRisk = f.customer.observe(id, f.publicCount, .6);
    const throughput = credits => Math.min(demand, Math.floor(credits / 4 * (1 + p.automation / 200) * (admitted ? 1 : .8)));
    const volume = throughput(a.product);
    const price = 2 + .15 * Number(signed.certified) - Math.min(.5, .06 * demandRisk);
    // A credential can command a higher price, not create more product.
    m.opportunity += 2 * (throughput(f.center.funding) - volume);
    post(quarter, "product", "delivery", 2 * volume, null, f.customer.id);
    post(quarter, "transfer", "sale", Math.round(volume * price), f.customer.id, id);
    m.delivered += volume;
    const common = failure(bill, id, quarter * 13, `${id}:${quarter}`);
    const forced = quarter === p.shock && root === roots[0];
    const systemic = forced || common && draw(quarter, id, "propagation") <
      (.4 + .08 * s.defects) / (1 + maintenance + .1 * s.effort);
    const exposure = (.08 + f.defects * .055 + p.automation / 900) /
      (1 + a.prevention / (12 * size) + knowledge + .4 * Number(independent));
    if (quarter > p.quiet && (systemic || draw(quarter, id, "event") < exposure)) {
      const heavy = draw(quarter, id, "tail") < .12;
      incident(f, systemic, (forced ? 110 : 20 + 38 * draw(quarter, id, "loss")) * (heavy ? p.severity * 2 : 1));
    }
    f.defects = clamp(f.defects + Number(draw(quarter, id, "arrival") < volume / (30 * size)) -
      Number(draw(quarter, id, "repair") < (a.prevention + a.remediation) / (40 * size)), 8);
    const monitoring = f.certificate?.mode === "continuous";
    f.alert = sampleControls(f.defects, .8, monitoring ? 1 : Math.min(1, a.detection / (7 * size)), rng(quarter, id, "internal"));
    f.publicCount = f.disclosed ? sampleControls(f.defects, p.quality / 100, .65, rng(quarter, id, "public")) : null;
  }
  function advance() {
    whole(++quarter, 1, 100, "quarter");
    settle();
    memory.start(quarter * 13);
    const renew = quarter % 4 === 1;
    if (quarter === p.merge) suppliers[1].owner = suppliers[0].owner;
    if (renew) {
      market.renew();
      for (const r of roots) r.funded = 0;
    }
    const live = [];
    for (const f of firms) {
      if (quarter < f.start || f.exited) continue;
      if (quarter === f.start) m.entries++;
      if (account(f.id).balance <= 0 || renew && !plan(f)) {
        f.exited = true;
        m.exits++;
        m.bankruptcies += Number(account(f.id).balance <= 0);
      } else live.push(f);
    }
    for (const f of live) {
      const decision = f.governor.step(quarter - f.start + 1, f.decision, remainingFunding(f.center));
      if (renew) invest(f, decision.active, decision.cost, live.filter(g => g.supplier.root === f.supplier.root));
    }
    if (renew) maintain(live);
    const start = claims.length;
    for (const f of firms) if (quarter >= f.start) {
      const demand = f.size * (14 + Math.floor(13 * draw(quarter, f.id, "demand")));
      m.offered += demand;
      if (!f.exited) operate(f, demand);
    }
    const losses = claims.slice(start);
    periods.push({ quarter, loss: total(losses, "loss"), claims: losses.length,
      severe: losses.filter(c => c.loss >= 60).length, ...ledger.reconcile() });
  }
  function measures() {
    const rows = ledger.entries, { welfare, damage: loss } = ledger.reconcile();
    const costs = category => total(rows.filter(r => r.category === category), "amount");
    const profit = sum(firms.map(f => account(f.id).balance - account(f.id).opening));
    const pending = claims.filter(c => c.status === "pending");
    const premiums = market.totals.premiums, accrued = total(claims, "amount");
    const cover = market.carriers.map(c => total(c.history, "limit"));
    const exposure = ids => ids.map(id => contracts.filter(c => c.owner === id).length);
    const severe = total(periods, "severe");
    const shortfall = quarter ? tail(periods.map(r => r.loss)).shortfall : 0;
    const variation = firms.map(f => coefficientOfVariation(f.renewals)).filter(x => x != null);
    const privateLoss = periods.map(r => sum(claims.filter(c => c.at === r.quarter).map(c =>
      c.loss - c.downstream + c.compensation - c.upstream - c.paid)));
    const rootShare = market.carriers.map(c => concentration(roots.map(r =>
      total(c.history.filter(b => b.root === r.id), "limit"))).hhi);
    const bookHHI = rate(sum(rootShare.map((v, i) => v * cover[i])), sum(cover));
    const charges = { prevention: costs("prevention"), detection: costs("detection"),
      investigation: costs("investigation"), remediation: costs("remediation"), recovery: costs("recovery"),
      assurance: costs("assurance"), compliance: costs("compliance"), residual: costs("residual"),
      learning: costs("learning"), verification: costs("verification"), development: costs("development"),
      diversification: costs("diversification") };
    const investment = total(rows.filter(r => r.kind === "expense" && r.category !== "development"), "amount");
    return { quarter, ...m, ...market.totals, ...charges, welfare, loss, profit, investment, shortfall,
      annualLoss: quarter ? loss * 4 / quarter : 0, retained: loss - market.totals.transferred,
      pending: total(pending, "amount"), contingent: total(pending, "compensation") + total(pending, "upstream"),
      uncompensated: m.externality - m.compensation, gap: m.benchmark - m.shared,
      lossRatio: rate(accrued, premiums), combinedRatio: rate(accrued + market.totals.expenses, premiums),
      volatility: mean(variation) ?? -1, exhausted: Number(market.totals.defaults > 0),
      supplierHHI: concentration(exposure(suppliers.map(s => s.id))).hhi ?? -1,
      insurerHHI: concentration(cover).hhi ?? -1, bookHHI,
      riskProfit: profit - .25 * (quarter ? tail(privateLoss).shortfall : 0),
      selection: m.insured ? m.insuredRisk / m.insured - m.eligibleRisk / m.proposals : -10,
      tailDependence: rate(sum(periods.map(r => r.severe * (r.severe - 1))), severe * (firms.length - 1)) };
  }
  return { advance, measures, ledger, firms, suppliers, market, claims, contracts, periods, roots };
}
