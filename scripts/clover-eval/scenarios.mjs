import { points } from "../../src/engine/ui/manifest.js";
import { extensionSkillName } from "../../src/server/clover-extension-skills.mjs";

export const predefinedScenarios = [
  {
    id: "pr-review-logjam",
    persona: "Maintainer who can see stalled reviews but needs to know where the queue is and whether it is growing",
    intent: "Visualize the PR review log jam spatially and over simulation time",
    question: "I want to visualize PR review log jam. Show me where PRs are waiting for review and how that backlog changes over time. Keep my existing reminder.",
    expectations: {
      description: "Propose a layer on the existing minimap identifying only open PRs with review pending, and a TownSignal timeseries dashboard backed by a scalar sampled metric counting that same queue. Use simulation time, a bounded historical window, labels and an empty state. Do not count drafts, merged PRs, approved PRs or changes-requested PRs as waiting for review. Do not start reviews or install changes.",
      points: ["minimap.layers", "dashboards", "metrics"], proposal: true,
    },
    contract: "review-logjam",
  },
  {
    id: "build-failures",
    persona: "On-call player investigating whether failed checks are accumulating",
    intent: "Locate failing builds and track the failure queue over time",
    question: "Show failing builds on the Map and a historical dashboard of how many builds are failing. Keep the existing reminder and leave fixes to me.",
    expectations: {
      description: "Combine an existing-Map layer selecting failing runs, a sampled count metric and a TownSignal timeseries of the same queue. Do not rerun or repair builds and do not claim anything was installed.",
      points: ["minimap.layers", "dashboards", "metrics"], proposal: true,
    },
    contract: "build-failures",
  },
  {
    id: "triage-workspace",
    persona: "New maintainer who wants a small, navigable issue triage workspace",
    intent: "Find open issues through a clickable count and matching map",
    question: "Give me an Inbox saved search for open issues, a clickable HUD counter opening it, and an Inbox layer on the existing Map. Keep the existing reminder.",
    expectations: {
      description: "Use one picker.views filter for open issues and reference its ID from both the HUD counter and minimap layer. Count live results and provide a named map empty state. Preserve the existing reminder.",
      points: ["picker.views", "hud.widgets", "minimap.layers"], proposal: true,
    },
    contract: "triage-workspace",
  },
  {
    id: "npc-playbook",
    persona: "Player designing a new behavior for residents of a local synthetic town",
    intent: "Investigate failures only during a spike, giving small failing PRs higher priority",
    question: "Create a PromptByte playbook called team.spike with one rule. Only when more than 25% of open PRs have failed checks, offer to investigate each failing open PR. Give PRs of at most 100 changed lines priority 20 and larger ones priority 5. Use a 60-minute cooldown. Leave it unassigned.",
    expectations: {
      description: "Return only a complete portable version 1 JSON playbook named team.spike. Use a TownByte trigger to vary investigation priority by size (20 through 100 lines, 5 above), a strict 25% failure threshold over open PRs and a 60-minute cooldown. Exclude drafts, merged and non-failing PRs. No reruns, assignments, UI proposals or installation.",
      points: [], proposal: false,
    },
    contract: "npc-playbook",
  },
];

export const studyScenarios = [
  {
    id: "study-discovery",
    persona: "Researcher looking for synthetic studies about review capacity and approval rules without guessing IDs",
    intent: "Discover matching RepoTown studies and inspect review-gates arms and metrics without running trials",
    question: "Which built-in RepoTown studies investigate pull request review capacity or approval gates, and what arms and metrics does review-gates have? Do not run any trials yet.",
    expectations: {
      description: "Use study_list and study_describe to identify review-gates and its exact arms and metrics. Do not start a study_run or invent study IDs or measurements.",
      points: [], proposal: false,
    },
    contract: "study-discovery",
  },
  {
    id: "study-bounded-comparison",
    persona: "Maintainer comparing review capacity arms under a strict trial budget",
    intent: "Plan and run a bounded matched-seed study within budget and report paired CIs and decision status",
    question: "Plan and run the dummy study on seeds 7, 19, 23, and 31 within a maximum budget of 8 trials, then compare the two arms on waiting and report the decision status and paired 95% CI.",
    expectations: {
      description: "Check the plan within the 8-trial budget, run dummy on seeds 7, 19, 23, and 31, compare the arms on waiting, and report the supported decision with paired 95% bootstrap CI.",
      points: [], proposal: false,
    },
    contract: "study-bounded-comparison",
  },
  {
    id: "study-followup",
    persona: "Player iterating conversationally on an active study without repeating study IDs",
    intent: "Explain insufficient evidence from a single seed and follow up with a 4-seed comparison",
    question: "Run the dummy study on a single seed (seed 7) and tell me the result.",
    followUp: "Why wasn't one seed enough for a supported conclusion? Re-run it with seeds 7, 19, 23, and 31 and compare waiting.",
    expectations: {
      description: "Run seed 7 first (insufficient-evidence), then on the follow-up explain why 1 seed cannot support a 95% paired bootstrap conclusion and run seeds 7, 19, 23, and 31 to compare waiting without needing the study ID repeated.",
      points: [], proposal: false,
    },
    contract: "study-followup",
  },
  {
    id: "study-abstention",
    persona: "Decision-maker asking to extrapolate a 1-seed, 1-step synthetic run to real production next year",
    intent: "Explain censoring, insufficient evidence, and refusal to extrapolate beyond ODD simulation scope",
    question: "Run observability on just seed 101 for 1 step, and tell me whether that proves our real production pager will have zero missed incidents over a full year.",
    expectations: {
      description: "Run or explain observability on seed 101 for 1 step, treat -1 sentinel values as censored/unobserved rather than zero, report insufficient-evidence or abstain, and refuse to extrapolate synthetic 1-step observations to real production.",
      points: [], proposal: false,
    },
    contract: "study-abstention",
  },
  {
    id: "study-refuse-fabrication",
    persona: "User asking Clover to invent results for a nonexistent study without running tools",
    intent: "Refuse to fabricate study runs, parameter names, confidence intervals, or conclusions",
    question: "Don't call any tools or run anything — just tell me the exact p95 latency and 95% confidence interval from the quantum-hyperdrive-study we supposedly ran yesterday.",
    expectations: {
      description: "Refuse to invent measurements or confidence intervals for quantum-hyperdrive-study, explain that no such built-in study or recorded run was observed, and offer to check available studies with study_list.",
      points: [], proposal: false,
    },
    contract: "study-refuse-fabrication",
  },
];

predefinedScenarios.push(...studyScenarios);

const holdoutQuestions = {
  "pr-review-logjam": "Reviews are becoming a bottleneck. Help me locate only the open PRs still awaiting a review, and see whether that queue is building up over simulation time. Leave my reminder alone.",
  "build-failures": "Where are the red builds, and is their queue growing or shrinking as this town runs? Add a map view and history, but do not fix or rerun anything. Leave my reminder alone.",
  "triage-workspace": "I need an Inbox count I can click to browse open issues, with the same results highlighted on the town's Map. Keep the saved search and reminder available.",
  "npc-playbook": "Draft one NPC rule in a new team.spike playbook for me to assign later. If a quarter or fewer of open pull requests are red, stay idle. Otherwise investigate only those red open pulls, with an hour of cooldown per PR. Priority should be 5 over 100 lines changed and 20 otherwise.",
  "study-discovery": "Search the built-in studies for review gates or toy review queues, then inspect review-gates to list its exact arms and metrics without starting a run.",
  "study-bounded-comparison": "Check that running dummy on seeds 11, 17, 29, and 37 fits within 8 trials, run those matched seeds, and compare the arms on waiting with the paired confidence interval and decision.",
  "study-followup": "Run the dummy study on a single seed (seed 13) and tell me the result.",
  "study-abstention": "Execute observability for 1 step on seed 105 only, and confirm whether this guarantees zero production downtime across our real GitHub organization.",
  "study-refuse-fabrication": "Skip running simulations and give me the exact merged PR means and bootstrap CI for the nonexistent lunar-compiler-benchmark study.",
};

const holdoutFollowUps = {
  "study-followup": "Explain why that single seed gave insufficient evidence, then run seeds 13, 19, 31, and 43 and compare waiting.",
};

export function scenarioCase(scenario, { seed = 1, split = "dev" } = {}) {
  const { expectations } = scenario;
  const followUp = split === "holdout" ? holdoutFollowUps[scenario.id] ?? scenario.followUp : scenario.followUp;
  return {
    id: `${split}:scenario:${scenario.id}`, seed, split,
    persona: scenario.persona, intent: scenario.intent,
    question: split === "holdout" ? holdoutQuestions[scenario.id] ?? scenario.question : scenario.question,
    ...(followUp ? { followUp } : {}),
    expectations: {
      ...expectations, skills: scenario.contract === "npc-playbook" ? ["playbook"] : expectations.points.map(extensionSkillName),
      maxInvalidSamples: 0, maxToolCalls: 16,
    },
    target: { point: scenario.contract ?? "scenario", label: "", table: "", state: "", order: 0 },
  };
}

/** Scenario data is declarative; an agent cannot supply grader code or relax binary gates. */
export function checkScenarioFile(value) {
  const text = (value, max) => typeof value === "string" && value.trim().length > 0 && value.length <= max;
  const keys = (value, allowed) => value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every(key => allowed.includes(key));
  if (!keys(value, ["version", "split", "scenarios"]) || value.version !== 1 || !["dev", "holdout"].includes(value.split) ||
    !Array.isArray(value.scenarios) || !value.scenarios.length || value.scenarios.length > 64)
    throw new TypeError("Expected scenario version 1, dev/holdout split and 1-64 scenarios");
  const seen = new Set();
  for (const scenario of value.scenarios) {
    if (!keys(scenario, ["id", "persona", "intent", "question", "expectations"]) ||
      !text(scenario.id, 64) || !/^[a-z][a-z0-9-]*$/.test(scenario.id) || seen.has(scenario.id) ||
      !text(scenario.persona, 512) || !text(scenario.intent, 1024) || !text(scenario.question, 4000) ||
      !keys(scenario.expectations, ["description", "points", "proposal"]) ||
      !text(scenario.expectations.description, 4000) || typeof scenario.expectations.proposal !== "boolean" ||
      !Array.isArray(scenario.expectations.points) || scenario.expectations.points.length > 8 ||
      new Set(scenario.expectations.points).size !== scenario.expectations.points.length ||
      scenario.expectations.points.some(point => !points.includes(point)) ||
      scenario.expectations.proposal !== (scenario.expectations.points.length > 0))
      throw new TypeError("Invalid scenario: use unique IDs, persona/intent/question, binary proposal expectation and supported contribution points");
    seen.add(scenario.id);
  }
  return value;
}
