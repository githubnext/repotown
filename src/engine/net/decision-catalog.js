// These definitions describe observations, not permissions or simulation actions.
const definitions = [
  {
    id: "issue.impact", version: 1, key: "impact", entity: "issue",
    description: "Whether an issue describes a current blocker.",
    evidence: ["title", "body", "labels"], visibility: "public",
    question: "Does the issue describe a current blocker for users or other work?",
    options: ["YES", "NO", "UNKNOWN"], fallback: "UNKNOWN",
    refresh: ["created", "edited"], townbyte: "event_issue_impact",
  },
  {
    id: "issue.readiness", version: 1, key: "ready", entity: "issue",
    description: "Whether an issue specifies an observable outcome.",
    evidence: ["title", "body", "labels"], visibility: "public",
    question: "Does the issue specify an observable outcome that a pull request could deliver?",
    options: ["YES", "NO", "UNKNOWN"], fallback: "UNKNOWN",
    refresh: ["created", "edited"], townbyte: "event_issue_ready",
  },
];

/**
 * Validate a catalog before using it. A new interpretation must use a new version.
 * @param {Readonly<typeof definitions>} catalog
 */
export function validateDecisionCatalog(catalog) {
  const ids = new Set(), keys = new Set(), inputs = new Set();
  for (const definition of catalog) {
    const { id, version, key, entity, description, evidence, visibility, question, options, fallback, refresh, townbyte } = definition;
    if (!/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(id) || ids.has(id))
      throw new TypeError(`Invalid or duplicate decision id: ${id}`);
    if (!Number.isSafeInteger(version) || version < 1) throw new TypeError(`Invalid version for ${id}`);
    if (!/^[a-z][a-z0-9_]*$/.test(key) || keys.has(key) ||
      !/^event_[a-z][a-z0-9_]*$/.test(townbyte) || inputs.has(townbyte))
      throw new TypeError(`Invalid or duplicate decision binding: ${id}`);
    if (entity !== "issue" || !description || !question || visibility !== "public")
      throw new TypeError(`Invalid decision description or scope: ${id}`);
    if (!Array.isArray(evidence) || !evidence.length || new Set(evidence).size !== evidence.length ||
      evidence.some(field => !["title", "body", "labels"].includes(field)))
      throw new TypeError(`Invalid decision evidence: ${id}`);
    if (!Array.isArray(options) || options.length !== 3 || new Set(options).size !== options.length ||
      options.some(option => !["YES", "NO", "UNKNOWN"].includes(option)) || fallback !== "UNKNOWN")
      throw new TypeError(`Invalid decision options: ${id}`);
    if (!Array.isArray(refresh) || !refresh.length || new Set(refresh).size !== refresh.length ||
      refresh.some(trigger => !["created", "edited"].includes(trigger)))
      throw new TypeError(`Invalid refresh triggers: ${id}`);
    ids.add(id); keys.add(key); inputs.add(townbyte);
  }
}

validateDecisionCatalog(definitions);
for (const definition of definitions) {
  Object.freeze(definition.evidence);
  Object.freeze(definition.options);
  Object.freeze(definition.refresh);
  Object.freeze(definition);
}
export const decisionCatalog = Object.freeze(definitions);
