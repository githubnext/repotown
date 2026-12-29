import { random } from "../util.js";
import { fields } from "../playbooks/manifest.js";
import { createEcosystem } from "./simulation.js";
import { integrityReport } from "./integrity.js";

const supplier = "port/anchor", library = "harbor/ferry", service = "market/tickets";
const dependency = (name, range) => ({ name, range });

// One matched workload per seed. The responder sees a notice and the local
// lock, never the fault tape, grader, or the other arms' outcomes.
export function silentDependency(seed, policy = {}) {
  fields(policy, ["experiment", "coverage", "latency", "verifyArtifacts", "redeploy"], "incident policy");
  const { coverage = 1, latency = 15, verifyArtifacts = false, redeploy = true } = policy;
  if (typeof redeploy !== "boolean") throw new Error("Expected a deployment policy");
  const draw = random(`silent-dependency:${seed}`);
  const users = 100 + Math.floor(draw() * 401), discovery = 900 + Math.floor(draw() * 241);
  const capacity = 480 + Math.floor(draw() * 241);
  const automation = { mode: "automated", autoMerge: true, capacity, ciMinutes: 30 };
  const config = {
    seed, provenance: { enforceAuthority: true, observe: { investigator: { coverage, latency } } },
    registries: [{ name: "npm", delay: 30 }],
    repositories: [
      { name: supplier, maintainers: ["mona"], policy: { capacity, repairMinutes: 120, attest: true } },
      { name: library, maintainers: ["ducky"], dependencies: [dependency("anchor", "^1.0.0")],
        policy: { ...automation, autoDeploy: true, republish: true, verifyArtifacts } },
      { name: service, maintainers: ["pip"], users, dependencies: [dependency("ferry", "~1.0.0")],
        policy: { ...automation, autoDeploy: false } },
    ],
    packages: [
      { name: "anchor", repo: supplier, versions: [{ version: "1.0.0", attestation: {
        valid: true, subject: "anchor@1.0.0", repository: supplier, issuer: "release workflow" } }] },
      { name: "ferry", repo: library, versions: [{ version: "1.0.0", dependencies: [dependency("anchor", "1.0.0")] }] },
    ],
  };
  const graph = createEcosystem(config, null, [{ name: "anchor", version: "1.0.1", stage: "source" }]);
  const { permission, observe, verify } = graph.investigation;
  permission("delegated", supplier, "release agent", "publish", "mona");
  graph.publish("anchor", { version: "1.0.1", attestation: null }, "release agent");
  graph.advisory({ name: "anchor", range: "1.0.1", discovery, disclosure: 180 });
  graph.advanceTo(720);
  graph.decide(service, "deploy", "ferry", "pip");
  graph.advanceTo(discovery + 180);
  const notified = actor => observe("npc", graph.now, actor).some(e => e.type === "disclosed" && e.subject === "anchor");
  if (notified("mona")) graph.decide(supplier, "repair", "anchor", "mona");
  if (notified("pip")) verify(service, "pip");
  if (notified("ducky")) verify(library, "ducky");
  graph.advanceTo(2400);
  if (redeploy && notified("pip")) graph.decide(service, "deploy", "ferry", "pip");
  if (notified("pip")) verify(service, "pip");
  if (notified("ducky")) verify(library, "ducky");
  graph.advanceTo(2880);
  return graph;
}

export function dependencyTrial(seed, options) {
  const graph = silentDependency(seed, options);
  const { metrics } = integrityReport(graph.save());
  const { developerMinutes, ciMinutes, merged, deployments, backlog, cost } = graph.metrics();
  return { ...metrics, developerMinutes, ciMinutes, merged, deployments, backlog,
    loss: cost + metrics.customerMinutes / 1000 };
}
