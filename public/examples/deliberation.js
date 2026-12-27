import RepoTown from "../engine/city.js";

const target = "migration";
const actors = [
  { id: "ada", role: "maintainer", expertise: .75, priors: { legacy: .4, stable: .9 } },
  { id: "bea", role: "architect", expertise: .95, priors: { legacy: .9, stable: .85 } },
  { id: "cam", role: "newcomer", expertise: .35, priors: { legacy: .8, stable: .5 } },
  { id: "dev", role: "AI reviewer", expertise: .7, model: "synthetic-v1", priors: { legacy: .2, stable: .85 } },
];
const data = {
  name: "sample/identity", host: false,
  people: actors.map(({ id, role }, i) => ({ id, label: `${id} · ${role}`, avatar: ["mona", "patch", "ducky", "pip"][i] })),
  issues: [{ id: target, title: "Migrate account IDs from integers to strings",
    body: "Larger IDs lose precision in some clients. Switch every client at once, or accept both formats during the migration?" }],
  runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }],
};

const deliberation = {
  id: "identity", target, actors, protocol: "maintainer", authority: "ada", expert: "bea", deadline: 604800,
  objective: "Move to string IDs without breaking existing clients.",
  claims: [
    { id: "legacy", kind: "dependency", text: "Mobile expects integer IDs.", truth: true },
    { id: "stable", kind: "requirement", text: "Large IDs must remain exact.", truth: true },
    { id: "ready", kind: "fact", text: "All clients accept string IDs.", truth: false },
  ],
  events: [
    { author: "dev", kind: "proposal", proposal: { id: "switch", action: "Switch every client at once",
      benefit: 90, cost: 15, maintenance: 2, risk: 30, assumptions: ["ready"] } },
    { author: "cam", kind: "question", claim: "legacy", replyTo: "m1" },
    { author: "bea", kind: "evidence", claim: "legacy", position: .95, confidence: .9, replyTo: "m2",
      evidence: { id: "mobile-call-graph", source: "architecture", reliability: .9 } },
    { author: "dev", kind: "argument", claim: "ready", position: .8, confidence: .85, subject: "m1", relation: "supports" },
    { author: "cam", kind: "objection", claim: "ready", position: .15, confidence: .7, disagreement: "facts",
      choice: "switch", subject: "m4", relation: "contradicts" },
    { author: "bea", kind: "counterproposal", proposal: { id: "bridge", action: "Temporarily accept both formats",
      benefit: 85, cost: 28, maintenance: 12, risk: 5, assumptions: ["legacy", "stable"] } },
    { author: "cam", kind: "evidence", claim: "ready", position: .05, confidence: .9, audience: ["bea"], channel: "direct",
      evidence: { id: "offline-client-test", source: "test", reliability: .95 } },
  ],
};

const town = RepoTown.mount(document.querySelector("main"), { id: "town", data,
  game: { seed: 41, simulation: { meetings: [], deliberation } } });
await town.viewer.ui.ready;
town.viewer.inspect(target);
window.addEventListener("pagehide", () => town.destroy(), { once: true });
