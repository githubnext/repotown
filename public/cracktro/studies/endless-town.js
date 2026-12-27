import { advanceChange, changeTown, costMeasures, startChange } from "./change-town.js";
import { draw } from "../../engine/modules/playbooks/manifest.js";
import { createDiscussion, communicate, advanceDiscussion, decideDiscussion, discussionView, evaluateDecision,
  recommend } from "../../engine/modules/playbooks/deliberation.js";

const designs = [
  { id: "direct", cost: 20, maintenance: 40, risk: 45, assumptions: ["strings", "independent"] },
  { id: "adapter", cost: 58, maintenance: 47, risk: 10, assumptions: ["strings"] },
  { id: "encapsulate", cost: 108, maintenance: 8, risk: 6, assumptions: ["strings"] },
];

function deliberate(seed, config, architecture) {
  const { intervention = "", expertise = .95, trust = .5, advice = 0 } = config;
  const { teamSize = 7, ambiguity = 0, quality = .96, horizon = 1, humanOnly = false, independentAI = false } = config;
  const forced = designs.some(p => p.id === intervention);
  if (!forced && !["", "none", "experiment"].includes(intervention)) throw new Error("Unknown design intervention");
  if (!Number.isInteger(advice) || advice < 0 || advice > 8) throw new Error("Expected 0–8 AI advisers");
  if (!Number.isInteger(teamSize) || teamSize < 7 || teamSize > 16) throw new Error("Expected 7–16 human participants");
  if (![ambiguity, quality].every(x => x >= 0 && x <= 1)) throw new Error("Expected probabilities");
  if (humanOnly && (advice || config.alternative || config.summary)) throw new Error("Human-only excludes AI participants");
  const protocol = forced ? "individual" : config.protocol || "maintainer";
  const probe = config.probe || protocol === "experiment" || intervention === "experiment";
  const alone = protocol === "individual" && !forced && !probe;
  const sample = key => draw(100, seed, "identity", key) / 100;
  const actors = [
    { id: "ada", role: "Maintainer", expertise: .6, status: .95, horizon: .3, riskWeight: .7,
      priors: { independent: .62 + .35 * sample("ada"), strings: .95 } },
    { id: "bea", role: "CLI maintainer", expertise, status: .3, horizon: .7, riskWeight: 1.3,
      priors: { independent: .1 + .35 * sample("bea"), strings: .8 } },
    { id: "cam", role: "API developer", expertise: .7, status: .8, horizon: .8, riskWeight: .8,
      priors: { independent: .35 + .45 * sample("cam"), strings: .8 } },
    { id: "product", role: "Product manager", expertise: .3, status: .9, horizon: .1, riskWeight: .4,
      priors: { independent: .75, strings: .99 } },
    { id: "architect", role: "Architect", expertise: .9, status: .8, horizon: 2.1, riskWeight: 1.3,
      priors: { independent: .45, strings: .8 } },
    { id: "db", role: "Database engineer", expertise: .8, status: .6, horizon: .7, riskWeight: 1.6,
      priors: { independent: .35, strings: .75 } },
    { id: "newcomer", role: "New contributor", expertise: .45, status: .1, horizon: .65, riskWeight: .9,
      priors: { independent: .5, strings: .5 } },
    ...Array.from({ length: teamSize - 7 }, (_, i) => ({
      id: `dev-${i}`, role: "Contributor", expertise: .5, status: .4, horizon: 1, riskWeight: 1,
      priors: { independent: sample(`dev-${i}`), strings: .65 },
    })),
  ].map(actor => ({ ...actor, horizon: actor.horizon * horizon, trust: { bea: trust },
    priors: { ...actor.priors, strings: actor.priors.strings * (1 - ambiguity) + .5 * ambiguity } }));
  const advisers = Array.from({ length: advice }, (_, i) => ({
    id: `ai-${i}`, role: "AI reviewer", expertise: .65, status: .5, model: independentAI ? `independent-${i}` : "shared",
  }));
  const voters = forced ? ["player"] : alone ? ["ada"] : actors.map(a => a.id);
  const independent = !architecture.structural.some(e => e.to === "serializer" && e.private);
  const d = createDiscussion({
    id: "identity", target: "identity", objective: "Accept string user IDs without breaking consumers",
    actors: [...actors, ...humanOnly ? [] : [{ id: "ai", role: "AI author", model: "shared", expertise: .5, status: .5 }],
      ...advisers, ...forced ? [{ id: "player", role: "Player", expertise: .5, status: 1 }] : []],
    claims: [
      { id: "strings", kind: "requirement", text: "The service must accept string IDs", truth: true },
      { id: "independent", kind: "dependency", domain: "api", truth: independent,
        text: "No caller imports the serializer's private representation" },
    ],
    protocol, eligible: voters, authority: forced ? "player" : "ada", expert: "architect", leader: "product", owners: ["bea"],
    weights: { bea: 4, architect: 3, db: 2 }, deadline: config.deadline ?? 86400,
    costScale: config.costScale ?? 1, aiSpeed: config.generationSpeed ?? 3,
    social: { conformity: config.conformity ?? 0, automationBias: config.automationBias ?? 0 },
  }, seed);
  const flush = () => advanceDiscussion(d, Math.min(d.deadline, Math.max(d.now, ...d.pending.map(p => p.at))));
  const send = (author, kind, fields) => {
    if (d.now >= d.deadline) return null;
    const digest = config.summary && ["question", "answer", "argument", "objection", "evidence"].includes(kind);
    return communicate(d, { author, kind, channel: protocol === "rfc" ? "rfc" : "review",
      ...digest && { audience: d.actors.filter(a => a.id !== "ada" && a.id !== author).map(a => a.id), visibility: "repository" },
      ...alone && { audience: [], visibility: "repository" }, ...fields });
  };
  for (const [i, p] of designs.entries()) {
    const alternate = config.alternative && p.id === "encapsulate";
    const author = [humanOnly ? "ada" : "ai", "cam", alternate ? "ai" : "architect"][i];
    send(alone ? "ada" : author, i ? "counterproposal" : "proposal", {
      proposal: { ...p, action: p.id, benefit: 200, ...alternate && { cost: 40 + draw(90, seed, "identity", "ai-estimate") } },
      ...!alone && !i && !config.estimates && { claim: "independent", position: .9, confidence: .6 },
    });
    flush();
  }
  if (!alone) {
    if (config.estimates) {
      const initial = actors.map(({ id }) => ({ id, choice: recommend(d, id) }));
      for (const { id, choice } of initial) send(id, "recommendation", { choice });
      flush();
      send(humanOnly ? "ada" : "ai", "argument", { claim: "independent", position: .9, confidence: .6 });
      flush();
    }
    const question = send("cam", "question", { claim: "strings", disagreement: "requirements" });
    flush();
    send("product", "answer", { claim: "strings", position: 1 - ambiguity / 2, confidence: .95, replyTo: question?.id,
      evidence: { id: "request", source: "documentation", reliability: .9 } });
    send("product", "argument", { choice: "direct", disagreement: "priorities" });
    send("db", "argument", { choice: "adapter", disagreement: "risk", claim: "independent", position: .35 });
    const objection = send("bea", "objection", { choice: "direct", claim: "independent", disagreement: "facts",
      position: actors[1].priors.independent, confidence: expertise, channel: "review" });
    flush();
    send("newcomer", "question", { claim: "independent", relation: "requests", subject: objection?.id });
    for (const { id, model } of advisers) {
      send(id, "evidence", { claim: "independent", position: Number(sample(independentAI ? model : "ai") < .65 ? independent : !independent),
        confidence: .85, evidence: { id: `review-${id}`, source: "ai", reliability: .65, lineage: model } });
    }
    flush();
    if (probe) send("newcomer", "evidence", { claim: "independent",
      position: Number(sample("roundtrip") < quality ? independent : !independent), confidence: .96,
      evidence: { id: "roundtrip", source: "experiment", reliability: quality, lineage: "roundtrip" },
      relation: "resolves", subject: objection?.id });
    flush();
    if (config.summary) {
      const events = discussionView(d, "ai").events;
      send("ai", "summary", { summary: events.filter(e => e.proposal || e.evidence).map(e => e.id) });
      flush();
    }
    send("ada", "recommendation", { choice: recommend(d, "ada") });
    flush();
  }
  // Form all ballots before delivering any; neither the truth labels nor the
  // future demand tape are available to the actor's recommendation function.
  const ballots = voters.map(id => [id, forced ? intervention : recommend(d, id)]);
  for (const [id, choice] of ballots) send(id, choice ? "commitment" : "abstention", choice ? { choice } : {});
  flush();
  if (protocol === "rfc" || protocol === "deadline") advanceDiscussion(d, Math.max(d.deadline, d.now));
  decideDiscussion(d);
  return d;
}

function plan(seed, config) {
  const { topology = "", boundary = "", regime = "", generationSpeed = 3 } = config;
  const settings = { topology, boundary, regime, author: config.humanOnly ? "human" : "agent", generationSpeed };
  const { architecture } = changeTown(seed, settings).game.simulation;
  const discussion = deliberate(seed, config, architecture);
  return { discussion, settings: { ...settings, approach: discussion.choice ?? "unresolved" } };
}

export function endlessTown(seed, config = {}) {
  return changeTown(seed, plan(seed, config).settings);
}

export function startEndless(town, seed, config = {}) {
  const { discussion, settings } = plan(seed, config);
  const delay = discussion.now + discussion.metrics.documentation;
  const understanding = discussionView(discussion).understanding;
  return { ...startChange(town, seed, settings, delay), discussion, delay, understanding };
}

export function advanceEndless(run, month) {
  advanceChange(run, month);
  if (month === 24 && run.discussion.choice && run.report.history.some(h => h.target === "identity")) {
    const { cost, escaped, delivered } = costMeasures(run);
    advanceDiscussion(run.discussion, month * 30 * 86400);
    evaluateDecision(run.discussion, { cost, escaped, value: delivered });
  }
}

export function endlessMeasures(run) {
  const c = costMeasures(run);
  const d = run.discussion, view = discussionView(d);
  const { effort, writing, reading, comprehension, meeting, gathering, messages, redundant, escalations,
    independent, dissent, aiMessages, humanVerification, minorityLost, omitted, context, documentation } = d.metrics;
  const first = run.report?.history.find(h => h.target === "identity");
  const cutoff = c.months * 30 * 1440;
  return { ...c, effort, writing, reading, comprehension, meeting, gathering, messages, redundant, escalations,
    independent, dissent, experiments: d.experiments, objections: view.events.filter(e => e.kind === "objection").length,
    aiMessages, humanVerification, minorityLost, omitted, context, documentation,
    networkDensity: view.metrics.networkDensity, outstanding: view.open.length,
    participants: new Set(view.events.map(e => e.author)).size, calibration: run.understanding.calibration,
    totalCost: c.cost + effort / 60, leadMinutes: first ? (first.at - 32400) / 60 : cutoff,
    unresolved: Number(!d.choice), decisionMinutes: d.choice ? run.delay / 60 : cutoff,
    ...Object.fromEntries(designs.map(p => [p.id, Number(d.choice === p.id)])),
    similarity: run.understanding.similarity, beliefError: run.understanding.beliefError,
    interpretationAccuracy: run.understanding.interpretationAccuracy,
    state: d.state, choice: d.choice ?? "", discussion: JSON.stringify(view) };
}
