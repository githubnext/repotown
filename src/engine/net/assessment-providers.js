/**
 * Rules receive only projected evidence and return an assessment, not an action.
 * Missing rules abstain instead of inventing semantic information.
 * @param {Record<string, (evidence: object) => import("./assessment-runtime.js").Result>} rules
 * @returns {import("./assessment-runtime.js").Provider}
 */
export function ruleAssessmentProvider(rules) {
  const entries = new Map(Object.entries(rules));
  if ([...entries.values()].some(rule => typeof rule !== "function")) throw new TypeError("Invalid assessment rule");
  return {
    id: "rules",
    async evaluate({ definition, evidence }, { signal }) {
      signal.throwIfAborted();
      const rule = entries.get(definition.id);
      return rule ? rule(evidence) : { status: "unavailable", answer: null, reason: "rule-not-configured" };
    },
  };
}
