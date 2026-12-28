import { fail, isObject, oneOf } from "./util.js";
import { fields, whole } from "./playbooks/manifest.js";

const defaults = {
  metrics: true, traces: true, logs: true, services: {}, propagation: 1, head: .01, tail: 2,
  capacity: 128, replicas: 1, queue: 512, cardinality: 32, resolution: 1,
  metricTTL: 96, traceTTL: 16, logTTL: 32, errorsOnly: true, automation: true,
  alerting: true, alertWindow: 1, agent: false, agentBudget: 20, offline: false,
  failureChance: 0, dimensions: 1, reduced: false, passive: false,
};
const limits = { tail: 16, replicas: 4, capacity: 10000, queue: 50000, cardinality: 256,
  resolution: 96, metricTTL: 2880, traceTTL: 2880, logTTL: 2880, alertWindow: 96,
  agentBudget: 10000, dimensions: 10000 };

export function defineObservability(input) {
  if (input === true) input = {};
  fields(input, Object.keys(defaults), "observability");
  const policy = { ...defaults, ...input };
  for (const [key, value] of Object.entries(policy)) {
    if (key === "services") {
      if (!isObject(value) || Object.keys(value).length > 128) fail("Invalid instrumentation inventory");
      for (const [id, switches] of Object.entries(value)) {
        fields(switches, ["metrics", "traces", "logs"], "instrumentation");
        if (!id || id.length > 200 || Object.values(switches).some(v => typeof v !== "boolean"))
          fail("Invalid service instrumentation");
      }
    } else if (typeof defaults[key] === "boolean") {
      if (typeof value !== "boolean") fail(`Expected boolean ${key}`);
    } else if (limits[key]) whole(value, ["tail", "agentBudget"].includes(key) ? 0 : 1, limits[key], key);
    else if (!Number.isFinite(value) || value < 0 || value > 1) fail(`Invalid ${key}`);
  }
  return structuredClone(policy);
}

export function observationCommand(input, policy) {
  fields(input, ["action", "policy", "hypothesis", "evidence", "service"], "observation command");
  const { action, hypothesis = "unknown", evidence = [], service = "airport" } = input;
  oneOf(action, ["install", "configure", "inspect", "diagnose", "escalate", "instrument", "sample",
    "mitigate", "rollback", "verify", "declare"], "investigation action");
  if (!!policy === (action === "install")) fail(policy ? "Center already installed" : "Install the Observability Center first");
  if (action === "install") return { action, policy: defineObservability(true) };
  if (action === "configure") {
    if (!isObject(input.policy) || ["passive", "reduced"].some(k => Object.hasOwn(input.policy, k)))
      fail("Expected editable collection policy");
    return { action, policy: defineObservability({ ...policy, ...input.policy }) };
  }
  oneOf(hypothesis, ["regression", "dependency", "overload", "unknown"], "hypothesis");
  if (!Array.isArray(evidence) || evidence.length > 16 || evidence.some(id => typeof id !== "string" || id.length > 256) ||
      typeof service !== "string" || !service || service.length > 200) fail("Invalid investigation context");
  return { action, hypothesis, evidence: [...new Set(evidence)], service };
}

export function canInvestigate(command, otel, incident, history) {
  if (otel.policy.passive || !incident && ["mitigate", "verify", "declare", "rollback"].includes(command.action)) return false;
  const { services } = otel.policy;
  if (command.action === "instrument" && !Object.hasOwn(services, command.service) && Object.keys(services).length >= 128) return false;
  const ids = new Set([...otel.metrics, ...otel.spans, ...otel.logs].map(r => r.id));
  for (const row of history) ids.add(`deployment:${row.version}`);
  return command.evidence.every(id => ids.has(id));
}
