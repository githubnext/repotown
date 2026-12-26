import { focusPlan } from "./manifest.js";
import { OFFER } from "./townbyte.js";

// Gallery fixtures only. Neither the board nor the town catalog registers these.
const query = (id, filters) => ({ id, point: "simulation.queries", query: filters });
const ratio = (id, a, b) => ({ id, point: "simulation.metrics", metric: { ratioOfCounts: [a, b] } });
const offer = (id, action, targets, priority, options = {}) => ({
  id, point: "simulation.rules", rule: { action: { id: action, targets }, townbyte: OFFER, priority, cooldownMinutes: 0, ...options },
});
const strategy = (targets, strategy) => ({ action: { id: "code", targets, strategy } });
const book = (id, title, ...contributes) => ({ title, manifest: { version: 1, id: `example.${id}`, contributes } });
const open = kind => query("open", { kind, state: "open" });
const failures = () => [open("pull"), query("red", { from: "open", checks: "failure" }), ratio("risk", "red", "open")];
const above = abovePercent => ({ when: { metric: "risk", abovePercent } });
const repair = (policy, title, conditions) => book(`repair.${policy}`, title, open("pull"),
  offer("fix", "repair", "open", 12, { action: { id: "repair", targets: "open", policy }, repair: conditions }));

export const EXAMPLES = [
  book("decision-conservative", "Conservative delegation", open("issue"),
    offer("delegate", "delegate", "open", 10, { townbyte:
      "offer = event_issue_ready == 1 and event_issue_agent_suitability == 1\npriority = event_priority" })),
  book("decision-autonomous", "Autonomous delegation", open("issue"),
    offer("delegate", "delegate", "open", 10, { townbyte:
      "offer = event_issue_agent_suitability != 3\npriority = event_priority" })),
  book("decision-supervised", "Supervision-heavy delegation", open("issue"),
    offer("clarify", "clarify", "open", 20, { townbyte:
      "offer = event_delegation_clarification != 0 or event_delegation_supervision != 0\npriority = event_priority" }),
    offer("delegate", "delegate", "open", 10, { townbyte:
      "offer = event_issue_agent_suitability == 1\npriority = event_priority" })),
  ...["spec-first", "test-first"].map(development => book(development, development === "spec-first" ? "Spec-first development" : "Test-first development",
    open("issue"),
    offer("specify", "specify", "open", 18), offer("clarify", "clarify", "open", 22),
    offer("tests", "writeTests", "open", 16), offer("check", "checkBehavior", "open", 14),
    offer("implement", "code", "open", 10, { action: { id: "code", targets: "open", development } }))),
  book("spec-repair", "Inspect intent and repair artifacts", open("pull"),
    offer("explore", "explore", "open", 20),
    ...["spec", "tests", "code"].map((artifact, i) => offer(`repair-${artifact}`, "repair", "open", 18 - i,
      { action: { id: "repair", targets: "open", artifact } }))),
  ...["immediate", "batched"].map(mode => book(mode, mode === "immediate" ? "Immediate reviews" : "Batched reviews",
    open("pull"), offer("review", "review", "open", 12, { action: { id: "review", targets: "open",
      focus: focusPlan(mode === "immediate" ? [{ when: "always", do: "suspend" }] :
        [{ when: "urgent", do: "accept" }, { when: "reviewWindow", do: "suspend" }, { when: "always", do: "defer" }]) } }))),
  book("security", "Security-first rapid implementation",
    query("urgent", { kind: "issue", state: "open", priority: "security" }),
    offer("expedite", "code", "urgent", 40, strategy("urgent", "rapid"))),
  book("api", "API-specialist reviewer",
    query("api", { kind: "pull", state: "open", domain: "api" }), offer("review", "review", "api", 12)),
  book("debt", "Technical debt hunter",
    query("costly", { kind: "issue", state: "open", minDebt: 10, minForecast: 1 }),
    offer("repay", "code", "costly", 20, strategy("costly", "refactor"))),
  book("crisis", "CI crisis response", ...failures(),
    offer("respond", "investigate", "red", 50, { ...above(50), cooldownMinutes: 30 })),
  book("release", "Release-specialist delegation",
    query("release", { kind: "issue", domain: "release", state: "open" }), offer("ship", "delegate", "release", 14)),
  book("maintain", "Combined review and repair", open("pull"),
    offer("inspect", "review", "open", 5), offer("fix", "repair", "open", 9)),
  repair("adaptive", "Adapt to feedback on my PRs", { assigned: true }),
  repair("immediate", "Interrupt for blocking repairs", { blocking: true }),
  repair("deferred", "Repair at a task boundary", { boundary: true }),
  repair("batched", "Batch outstanding findings", { minFindings: 2 }),
  repair("senior", "Escalate expensive repairs", { escalationEligible: true }),
  repair("agent", "Hand known work to an agent", { agentEligible: true }),
  repair("rewrite", "Compare repair with replacement", { minEstimateMinutes: 60 }),
  book("rereview", "Prioritize re-review", open("pull"),
    offer("recheck", "review", "open", 15, { repair: { readyForReview: true } })),
  book("balance", "Security versus UX prioritization", open("issue"),
    query("urgent", { from: "open", priority: "security" }), query("polish", { from: "open", priority: "ux" }),
    offer("secure", "code", "urgent", 20, strategy("urgent", "standard")), offer("improve", "code", "polish", 4)),
  book("escalate", "Escalating CI failure thresholds", ...failures(),
    offer("watch", "investigate", "red", 10, { ...above(20), cooldownMinutes: 100 }),
    offer("escalate", "investigate", "red", 40, { ...above(60), cooldownMinutes: 10 })),
  book("fast", "Fast agent delegation", open("issue"), offer("fast", "delegate", "open", 15, { model: {
    version: 1, preferenceOffset: [[-2, 15], [5, 85]], startDelayMinutes: [[0, 95], [1, 5]], workMinutes: [[5, 70], [15, 30]],
  } })),
  book("reluctant", "Reluctant reviewer", offer("consider", "review", "ready", -15, { ...above(10), cooldownMinutes: 120 }),
    ratio("risk", "ready", "open"), query("ready", { from: "open", checks: "success" }), open("pull")),
];
