import { fail, isObject } from "./util.js";

const FEATURES = Object.freeze({
  issues: "Issues", pulls: "Pull requests", features: "Feature stacks", runs: "Actions",
  agents: "Agentic workflows", dependencies: "Dependencies", codeScanning: "Code scanning", advisories: "Security advisories", queues: "Work queues",
  deployments: "Deployments", releases: "Releases", memories: "Repo memory", secrets: "Secrets and variables", people: "People",
  editor: "Workflow editor", npcEditor: "Edit NPC behavior", sessions: "Agent sessions", minimap: "Minimap",
  links: "GitHub links", sound: "Sound", motion: "Animation", islands: "Repository islands", clover: "Clover", economy: "AI Credits economy",
});
const KIND_FEATURE = Object.freeze({
  issue: "issues", pull: "pulls", feature: "features", run: "runs", agent: "agents",
  dependency: "dependencies", scan: "codeScanning", advisory: "advisories", queue: "queues", deployment: "deployments", release: "releases",
  memory: "memories", bank: "secrets", person: "people",
});

function defineFeatures(input = {}) {
  if (!isObject(input) || Array.isArray(input)) fail("game.features must be an object of boolean feature switches");
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(FEATURES, key)) fail(`game.features.${key} is not a feature`);
    if (typeof value !== "boolean") fail(`game.features.${key} must be a boolean`);
  }
  return Object.freeze(Object.fromEntries(Object.keys(FEATURES).map(key => [key, input[key] ?? true])));
}

export { FEATURES, KIND_FEATURE, defineFeatures };
