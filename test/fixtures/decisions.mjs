/** @returns {import("@github/copilot-sdk").DecisionModelInfo} */
export function decisionModel(limits = {}) {
  return {
    id: "test-decisions", name: "Test Decisions", isDefault: true, supportsRefusals: true,
    limits: {
      maxQuestions: 500, minOptions: 2, maxOptions: 12, minLevels: 2, maxLevels: 5,
      maxRequestBytes: 1_000_000, maxJsonDepth: 8, ...limits,
    },
  };
}

/** @returns {import("@github/copilot-sdk").DecisionAnswer} */
export function choice(name, value, tied = false) {
  return { name, kind: "choice", value, tied, confidence: tied ? 0 : 1, probabilities: [] };
}
