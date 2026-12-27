// These definitions describe observations, not permissions or simulation actions.
const binary = ["YES", "NO", "UNKNOWN"];
const issue = ["title", "body", "labels"];
const pull = ["title", "body", "labels", "issueTitle", "issueBody", "changedFiles", "testResults", "findings"];
const actor = ["title", "body", "labels", "domain", "priority", "checks", "head", "review", "debt",
  "role", "goals", "skill", "riskAversion", "switchCost", "rapport", "reputation", "knowledge", "workload", "incident", "teamSize", "architecture"];
const discussion = ["objective", "state", "role", "expertise", "claims", "beliefs", "events", "open", "proposals", "preferred", "choice"];

function preference(key, entity, question, priority) {
  return {
    ...definition(`npc.${key}`, question, question, entity),
    visibility: "private", evidence: [...actor], required: ["title", "goals"], priority,
    refresh: ["created", "edited", "synchronized", "checks", "workload", "completed", "departure", "incident"],
  };
}

function deliberation(key, question, priority) {
  return {
    ...definition(`npc.${key}`, question, question, "discussion"),
    visibility: "private", evidence: [...discussion], required: ["objective", "role"], priority,
    refresh: ["created", "discussion", "departure"],
  };
}

function definition(id, description, question, entity = "issue", options = binary) {
  const key = id.replaceAll(".", "_").replaceAll("-", "_");
  const required = entity === "issue" ? ["title", "body"] : ({
    "review.intent-alignment": ["title", "issueTitle", "issueBody", "changedFiles"],
    "review.test-sufficiency": ["title", "changedFiles", "testResults"],
    "review.finding-severity": ["findings"],
    "review.specialist": ["title", "body", "changedFiles"],
  })[id];
  return {
    id, version: 1, key, entity, description, evidence: entity === "issue" ? [...issue] : [...pull],
    visibility: "public", question, options: [...options], fallback: "UNKNOWN",
    required,
    abstention: "refused", maxAgeMs: null, priority: 0, cost: 1,
    providers: ["rules", "copilot-decisions", "recorded", "distilled"],
    refresh: entity === "issue" ? ["created", "edited"] : ["created", "edited", "synchronized", "checks"],
    townbyte: `event_${key}`,
  };
}

const definitions = [
  {
    id: "issue.impact", version: 1, key: "impact", entity: "issue",
    description: "Whether an issue describes a current blocker.",
    evidence: ["title", "body", "labels"], visibility: "public",
    question: "Does the issue describe a current blocker for users or other work?",
    options: ["YES", "NO", "UNKNOWN"], fallback: "UNKNOWN",
    required: ["title", "body"], abstention: "refused", maxAgeMs: null, priority: 0, cost: 1,
    providers: ["rules", "copilot-decisions", "recorded", "distilled"],
    refresh: ["created", "edited"], townbyte: "event_issue_impact",
  },
  {
    id: "issue.readiness", version: 1, key: "ready", entity: "issue",
    description: "Whether an issue specifies an observable outcome.",
    evidence: ["title", "body", "labels"], visibility: "public",
    question: "Does the issue specify an observable outcome that a pull request could deliver?",
    options: ["YES", "NO", "UNKNOWN"], fallback: "UNKNOWN",
    required: ["title", "body"], abstention: "refused", maxAgeMs: null, priority: 0, cost: 1,
    providers: ["rules", "copilot-decisions", "recorded", "distilled"],
    refresh: ["created", "edited"], townbyte: "event_issue_ready",
  },
  definition("issue.ambiguity", "Whether the issue leaves important requirements ambiguous.",
    "Does the issue leave important requirements ambiguous?"),
  definition("issue.acceptance-criteria", "Whether acceptance criteria are complete.",
    "Does the issue specify observable acceptance criteria for its requested outcome?"),
  definition("issue.decomposability", "Whether the work can be split into independent pieces.",
    "Does the issue describe work that can be split into independently deliverable pieces?"),
  definition("issue.automatic-verification", "Whether the outcome can be automatically verified.",
    "Does the issue specify an outcome that can be verified automatically?"),
  definition("issue.repository-knowledge", "Whether repository-specific knowledge is required.",
    "Does the issue indicate that implementation requires repository-specific knowledge not provided in the issue?"),
  definition("issue.newcomer-suitability", "Whether a newcomer could undertake the issue.",
    "Does the available specification support a newcomer working on this issue?"),
  definition("issue.agent-suitability", "Whether an agent could independently implement the issue.",
    "Can a coding agent independently implement this issue using the available specification?", "issue",
    ["SUITABLE", "REQUIRES_SUPERVISION", "UNSUITABLE", "UNKNOWN"]),
  definition("issue.architectural-judgment", "Whether the issue requires architectural judgment.",
    "Does the issue indicate that architectural judgment is needed to choose an implementation?"),
  definition("delegation.clarification", "Whether clarification is needed before delegation.",
    "Does the available issue specification require clarification before delegation?"),
  definition("delegation.supervision", "Whether agent work requires supervision.",
    "Does the available issue specification indicate that agent work needs human supervision?"),
  definition("delegation.context", "Whether additional context is needed before delegation.",
    "Does the issue indicate that additional context is needed before delegating the work?"),
  definition("delegation.verification", "Whether independent verification is needed.",
    "Does the issue indicate a need for independent verification beyond the agent's own checks?"),
  definition("review.intent-alignment", "Whether a change aligns with issue intent.",
    "Does the available pull request evidence align with the linked issue's stated intent?", "pull"),
  definition("review.test-sufficiency", "Whether test evidence supports the change.",
    "Is the available test evidence sufficient for the stated change?", "pull"),
  definition("review.finding-severity", "The severity of an observable review finding.",
    "What is the severity of the documented review finding?", "pull",
    ["LOW", "MEDIUM", "HIGH", "UNKNOWN"]),
  definition("review.specialist", "Whether a specialist review is needed.",
    "Does the available change evidence indicate a need for specialist review?", "pull"),
  preference("prioritize", "issue", "Should I prioritize this user request over routine work?", 6),
  preference("delegate", "issue", "Should I delegate this task to a coding agent?", 4),
  preference("collaborate", "issue", "Should I assign this to another contributor to share knowledge?", 3),
  preference("architecture", "issue", "Should I prioritize debt reduction or architectural work here?", 2),
  preference("postpone", "issue", "Should I postpone this work given my commitments?", 3),
  preference("verify", "pull", "Should I prioritize independent review and verification of this revision?", 7),
  preference("mentor", "pull", "Should I prioritize a mentoring review to transfer knowledge?", 3),
  preference("risk", "pull", "Given my trust in the author and their reputation with me, is this change risky?", 5),
  preference("interrupt", "pull", "Should I interrupt routine work to respond to this failure or incident?", 10),
  preference("abandon", "pull", "Should I prefer an available replacement over repairing this change?", 2),
  deliberation("clarify", "Should I ask for clarification before relying on these claims?", 6),
  deliberation("object", "Does an expressed position conflict with my understanding strongly enough to object?", 7),
  deliberation("recommend", "Should I recommend my preferred proposal given the available evidence?", 4),
  deliberation("escalate", "Should I escalate an unresolved objection to a decision maker?", 8),
  deliberation("commit", "Can I commit to the chosen proposal despite any reservations?", 5),
  deliberation("abstain", "Should I abstain because I lack enough evidence to take a position?", 3),
];

/**
 * Validate a catalog before using it. A new interpretation must use a new version.
 * @param {Readonly<typeof definitions>} catalog
 */
export function validateDecisionCatalog(catalog) {
  const ids = new Set(), keys = new Set(), inputs = new Set();
  for (const definition of catalog) {
    const { id, version, key, entity, description, evidence, visibility, question, options, fallback,
      refresh, townbyte, required, abstention, maxAgeMs, priority, cost, providers } = definition;
    if (!/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(id) || ids.has(id))
      throw new TypeError(`Invalid or duplicate decision id: ${id}`);
    if (!Number.isSafeInteger(version) || version < 1) throw new TypeError(`Invalid version for ${id}`);
    if (!/^[a-z][a-z0-9_]*$/.test(key) || keys.has(key) ||
      !/^event_[a-z][a-z0-9_]*$/.test(townbyte) || inputs.has(townbyte))
      throw new TypeError(`Invalid or duplicate decision binding: ${id}`);
    if (!["issue", "pull", "discussion"].includes(entity) || entity === "discussion" && visibility !== "private" || !description || !question ||
        visibility !== (id.startsWith("npc.") ? "private" : "public"))
      throw new TypeError(`Invalid decision description or scope: ${id}`);
    const allowed = entity === "discussion" ? discussion : visibility === "private" ? actor : entity === "issue" ? issue : pull;
    if (!Array.isArray(evidence) || !evidence.length || new Set(evidence).size !== evidence.length ||
      evidence.some(field => !allowed.includes(field)))
      throw new TypeError(`Invalid decision evidence: ${id}`);
    if (!Array.isArray(required) || !required.length || new Set(required).size !== required.length ||
      required.some(field => !evidence.includes(field)))
      throw new TypeError(`Invalid required evidence: ${id}`);
    if (!Array.isArray(options) || options.length < 2 || options.length > 9 || new Set(options).size !== options.length ||
      options.some(option => !/^[A-Z][A-Z0-9_]*$/.test(option)) || fallback !== "UNKNOWN" || !options.includes(fallback))
      throw new TypeError(`Invalid decision options: ${id}`);
    const triggers = entity === "discussion" ? ["created", "discussion", "departure"] :
      ["created", "edited", "synchronized", "checks", ...(visibility === "private" ? ["workload", "completed", "departure", "incident"] : [])];
    if (!Array.isArray(refresh) || !refresh.length || new Set(refresh).size !== refresh.length ||
      refresh.some(trigger => !triggers.includes(trigger)))
      throw new TypeError(`Invalid refresh triggers: ${id}`);
    if (abstention !== "refused" || (maxAgeMs !== null && (!Number.isSafeInteger(maxAgeMs) || maxAgeMs < 1)) || !Number.isSafeInteger(priority) ||
      priority < -100 || priority > 100 || cost !== 1 || !Array.isArray(providers) || !providers.length ||
      new Set(providers).size !== providers.length ||
      providers.some(provider => !["rules", "copilot-decisions", "recorded", "distilled"].includes(provider)))
      throw new TypeError(`Invalid decision execution settings: ${id}`);
    ids.add(id); keys.add(key); inputs.add(townbyte);
  }
}

validateDecisionCatalog(definitions);
for (const definition of definitions) {
  Object.freeze(definition.evidence);
  Object.freeze(definition.required);
  Object.freeze(definition.options);
  Object.freeze(definition.providers);
  Object.freeze(definition.refresh);
  Object.freeze(definition);
}
export const decisionCatalog = Object.freeze(definitions);

export function decisionCatalogDocumentation() {
  return [
    "# Decision catalog",
    "",
    "Definitions describe intended observations; assessments require opt-in and may be unavailable when evidence is missing.",
    "",
    ...decisionCatalog.flatMap(({ id, version, description, entity, evidence, required, question, options, fallback,
      townbyte, refresh, maxAgeMs, providers, priority, cost, abstention, visibility }) => [
      `## ${id} (v${version})`, "", description, "", `- Entity: ${entity}`,
      `- ${visibility === "private" ? "Actor" : "Public"} evidence: ${evidence.join(", ")}`, `- Required: ${required.join(", ")}`, `- Question: ${question}`,
      `- Options: ${options.join(", ")}`, `- Fallback: ${fallback}`, `- Abstention: ${abstention}`,
      `- Refresh: ${refresh.join(", ")}`, `- Expiration: ${maxAgeMs === null ? "on invalidation" : `${maxAgeMs} ms`}`,
      `- Providers: ${providers.join(", ")}`, `- Priority: ${priority}`, `- Budget cost: ${cost}`,
      `- TownByte binding: ${townbyte}`, "",
    ]),
  ].join("\n");
}
