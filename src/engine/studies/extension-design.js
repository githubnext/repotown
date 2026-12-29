// Exploratory designs only. Generating a design does not run or archive it.
export const extensions = ["integration", "overlap", "routing", "assignment", "recipe", "explanation", "capacity", "recovery-policy", "decomposition"];
export const extensionSeeds = experiment => Array.from({ length: 32 }, (_, i) => `extensions-v1-${experiment}-${i}`);
export const horizon = { start: 9 * 3600, seconds: 5 * 86400, step: .25 };
export const defaults = { weeklyCoins: 400, reviewCoins: 1, bonusCoins: 0, requiredReviewers: 1 };
export const timedCI = [{ id: "ci", workflow: { on: ["pull_request", "merge_group", "push"], jobs: ["build", "test"] } }];
