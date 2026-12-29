// Decisions use the local work log and published changes, never future arrivals.
export function developerAutomation(task, policy, weeks) {
  if (policy === "manual" || task.retired || task.asset) return "manual";
  if (policy === "local") return task.kind;
  if (policy === "shared") return "shared";
  if (policy === "agentic") return "agentic";
  if (policy === "managed") return task.id === "triage" ? "agentic" : task.kind;
  const recurring = task.requests >= 2 && task.requests * (task.hours - 1) * 12 / weeks > task.build;
  if (!recurring) return "manual";
  return task.id === "triage" ? "agentic" : task.group === "release" ? "shared" : task.kind;
}

export function maintainerAutomation(asset, { adaptive, delegate, consolidate, retire }) {
  const { backlog, confidence, requests, hours, age, maintenanceHours, disabled } = asset;
  const expected = requests * (hours - 1) * confidence * 12 / Math.max(1, age);
  const burden = maintenanceHours * 12 / Math.max(1, age) + asset.debt / 60;
  if (retire && age >= 12 && (!asset.recent || expected < burden)) return "retire";
  if (adaptive && consolidate && backlog.length) return "consolidate";
  if (adaptive && !disabled && backlog.length && asset.runs >= 3 && confidence < .55) return "disable";
  if (!backlog.length) return disabled ? "maintain" : "monitor";
  if (delegate && !backlog.some(task => task.security)) return "delegate";
  return adaptive && backlog.length > 1 ? "refactor" : "maintain";
}
