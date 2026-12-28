import { random, fail } from "../util.js";
import { fields, whole } from "../playbooks/manifest.js";
import { weeklyArrival } from "../playbooks/community.js";
import { createEcosystem } from "./simulation.js";
import { integrityReport } from "./integrity.js";

const home = "port/anchor", day = 1440, target = "anchor@1.0.9";
const hours = Array(168).fill(100);
const services = [["harbor/ferry", "ducky"], ["market/tickets", "pip"], ["delta/maps", "lou"]];

function enterprise(seed, policy) {
  fields(policy, ["staff", "capacity", "growth", "history", "succession", "burnout", "reserve",
    "safety", "reporting", "automationBias", "delegate", "independent", "gate"], "maintainer study");
  const { staff = 1, capacity = 180, growth = 1, history = true, succession = "fixed", burnout = .12,
    reserve = 0, safety = .55, reporting = .7, automationBias = .35, delegate = false, independent = false, gate = false } = policy;
  whole(staff, 1, 2, "staff");
  whole(capacity, 1, 1440, "capacity");
  if (!Number.isFinite(growth) || growth < 0 || growth > 4 || typeof history !== "boolean") fail("Invalid community inputs");
  const securityReview = { verification: .95, literacy: .9, vigilance: .95, fatigue: .05, authoritySensitivity: .45,
    automationBias, psychologicalSafety: safety, reporting };
  const packages = ["anchor", "buoy"].map(name => ({ name, repo: home, versions: [{ version: "1.0.0" }] }));
  const owners = ["mona", "kit"].slice(0, staff);
  const config = { seed, provenance: { enforceAuthority: true }, registries: [{ name: "npm", delay: 30 }], packages,
    repositories: [{ name: home, maintainers: owners, policy: {
      capacity: capacity * staff, securityReview, burnout, succession, reviewReserve: reserve, attest: true,
      verifier: "iris", independentReview: independent, delegateReview: delegate, repairMinutes: 90,
    } }, ...services.map(([name, actor]) => ({
      name, maintainers: [actor], users: 100 + Math.floor(random(`${seed}:${name}:customers`)() * 401),
      dependencies: packages.map(pkg => ({ name: pkg.name, range: "^1.0.0" })),
      policy: { mode: "automated", autoMerge: true, autoDeploy: true, capacity: 360, verifyArtifacts: gate, securityReview },
    }))] };
  // Key arrivals by day, not by the number of choices a policy made.
  const tape = Array.from({ length: 14 }, (_, i) => {
    const arrival = random(`${seed}:community:${i}`);
    const draw = random(`${seed}:testimony:${i}`);
    const rate = 3 + growth * i * 1.6;
    let at = 0, support = 0;
    while ((at = weeklyArrival(at, rate, arrival(), hours)) <= 86400) support++;
    const contributor = i === 8 ? history ? "sage" : "newcomer" : ["sage", "robin", "finch"][i % 3];
    const extra = i < 8 && random(`${seed}:outside:${i}`)() < (growth - 1) / 2;
    return { support, extra, input: { contributor, pressure: i === 8 || draw() < .3, direct: i === 8 || draw() < .4,
      succession: i === 4, endorser: i === 4 || i === 8 || draw() < .5 ? "jo" : undefined,
      objection: i === 8 || draw() < .2 ? "lee" : undefined } };
  });
  return { config, tape };
}

function trial({ config, tape }, incident) {
  const faults = incident ? [{ name: "anchor", version: "1.0.9", stage: "source", impersonation: true }] : [];
  const graph = createEcosystem(config, null, faults);
  const { permission, request, verify, report, observe } = graph.investigation;
  permission("granted", home, "iris", "verify", "organization");
  const people = new Map();
  let elapsed = 0;
  function advance() {
    const { input, support, extra } = tape[elapsed++];
    const owner = graph.view().repositories[0].maintainers[0];
    for (let j = 0; j < support; j++)
      graph.decide(home, "document", "buoy", owner, `Community question ${elapsed}.${j + 1}`);
    if (extra) request("buoy", { version: `1.0.${elapsed}` }, { contributor: `guest-${elapsed}` });
    const { contributor } = input;
    // A contributor can decline a later invitation after a rebuff or a long wait.
    // The matched identity challenge is exogenous in both worlds.
    const previous = people.get(contributor);
    const last = previous && observe("npc", graph.now, contributor).findLast(e => e.subject === previous.subject &&
      ["accepted", "suspected", "abstained"].includes(e.type));
    const patience = day * (1 + random(`${config.seed}:patience:${contributor}`)());
    const lost = previous && (last ? last.type !== "accepted" || last.delay > patience : graph.now - previous.at > patience);
    if (elapsed === 9 || !lost) {
      const name = elapsed <= 9 ? "anchor" : "buoy", version = `1.0.${elapsed}`;
      request(name, { version, ...([2, 7, 11].includes(elapsed) && { attestation: null }) }, input);
      people.set(contributor, { subject: `${name}@${version}`, at: graph.now, returned: !!previous });
    } else previous.returned = false;
    if (elapsed === 12 || elapsed === 14)
      for (const [repo, actor] of services) verify(repo, actor);
    if (elapsed === 12) {
      // Budget time for reporting. Only completed inspections are actionable.
      graph.advanceTo(elapsed * day - 240);
      for (const [repo, actor] of services) if (report(repo, actor)) break;
    }
    graph.advanceTo(elapsed * day);
    if (elapsed >= 12) for (const e of observe("npc", graph.now, owner)) {
      if (e.type === "disclosed" && e.at > graph.now - day && graph.evidence(home, e.subject).latest === e.range)
        graph.decide(home, "repair", e.subject, owner);
    }
  }
  return { graph, advance, retained: () => [...people.values()].filter(p => p.returned).length };
}

function backlog(save) {
  const requests = new Set();
  let outstanding = 0;
  for (const r of save.repositories) {
    outstanding += r.prs.length;
    for (const name of r.pending) requests.add(`${r.name}:${name}`);
  }
  for (const e of save.queue) {
    // PR checks and reviews belong to the open PR; a scan serves pending names.
    if (e.pr || e.type === "scan") continue;
    if (e.choices) {
      for (const { name } of e.choices) requests.add(`${e.repo}:${name}`);
    } else if (e.type !== "deploy" || save.repositories.find(r => r.name === e.repo).generation === e.generation) {
      outstanding++;
    }
  }
  return outstanding + requests.size;
}

// Grading is never a decision input. The clean twin has the same arrivals,
// identities, credentials and observations until a measurement distinguishes it.
export function maintainerPair(seed, policy = {}) {
  const inputs = enterprise(seed, policy);
  const incident = trial(inputs, true), clean = trial(inputs, false);
  function measures() {
    const save = incident.graph.save(), benign = clean.graph.save();
    const { metrics } = integrityReport(save);
    const delivery = incident.graph.metrics(), control = clean.graph.metrics();
    const rows = save.audit.events, twin = benign.audit.events;
    const inspections = rows.filter(e => e.type === "inspected");
    const decisions = rows.filter(e => e.type === "security-decision");
    const upstream = save.repositories[0];
    return { day: save.now / day, requests: upstream.requests ?? 0, opportunities: decisions.length,
      verified: inspections.length, verificationRate: decisions.length ? inspections.length / decisions.length : -1,
      independent: inspections.filter(e => e.independent).length, reported: rows.filter(e => e.type === "escalated").length,
      abstained: rows.filter(e => e.type === "abstained").length,
      attributed: Number(inspections.some(e => e.subject === target && e.mismatch)),
      attributionAccuracy: inspections.length ? inspections.filter(e => e.mismatch === (e.subject === target)).length / inspections.length : -1,
      exposureMinutes: metrics.exposureMinutes, customerMinutes: metrics.customerMinutes, residual: metrics.residual,
      recovered: metrics.verified, merged: delivery.merged, releases: delivery.releases,
      developerMinutes: delivery.developerMinutes, maintainerMinutes: upstream.effort,
      backlog: backlog(save),
      concentration: 1 / upstream.maintainers.length, fatigue: decisions.at(-1)?.decision.fatigue ?? 0,
      retained: incident.retained(), falseSuspicion: twin.filter(e => e.type === "suspected").length,
      excluded: twin.filter(e => ["abstained", "suspected"].includes(e.type)).length,
      cleanMinutes: control.developerMinutes, cleanMerged: control.merged, cleanRetained: clean.retained(),
      cleanBacklog: backlog(benign),
      cleanHeld: twin.filter(e => e.type === "held").length };
  }
  return { incident, clean, advance() { incident.advance(); clean.advance(); }, measures };
}
