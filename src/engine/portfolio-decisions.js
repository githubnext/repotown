import { cognitionBudget } from "./net/cognition-budget.js";

// Only visible requests become choices. A model may select an index, never
// construct a privileged mutation or obtain the simulator checkpoint.
export function portfolioManager({ by, org, threshold = 2, limits = {}, provider = null, responses = [], placement = "fixed" }) {
  if (!Number.isSafeInteger(threshold) || threshold < 1) throw new Error("Invalid escalation threshold");
  if (!["fixed", "team", "dependencies"].includes(placement)) throw new Error("Invalid placement policy");
  const budget = cognitionBudget(limits);
  const remaining = new Set(structuredClone(responses));
  for (const rule of remaining) {
    if (!["ready", "review", "queued", "blocked", "failed"].includes(rule.phase) ||
        !Number.isSafeInteger(rule.minimum) || rule.minimum < 1 || !rule.change?.kind)
      throw new Error("Invalid portfolio response");
  }
  return {
    async decide(sim) {
      const evidence = sim.management(by, org), cursor = sim.eventCount;
      const triggered = [...remaining].filter(rule => evidence.tasks.filter(task =>
        (!rule.repo || task.repo === rule.repo) && (!rule.upstream || task.dependencies.includes(rule.upstream)) &&
        task.phase === rule.phase).length >= rule.minimum);
      const choices = triggered.map(rule => ({ ...rule.change, by, org }));
      for (const proposal of evidence.proposals ?? []) if (proposal.score > 0)
        choices.push({ by, org, kind: "enterprise", id: proposal.id });
      for (const task of evidence.tasks) {
        if (placement !== "fixed" && task.locations.length > 1) {
          const score = location => placement === "team" ? Number(location.staffed) : location.local;
          const best = task.locations.reduce((best, row) => score(row) > score(best) ? row : best);
          if (best.repo !== task.repo) choices.push({ by, org, kind: "place", id: task.id, repo: best.repo });
        }
        if (task.phase === "review" && task.reviewWait >= threshold) {
          const extra = task.eligible.find(id => !task.reviewers.includes(id));
          if (extra) choices.push({ by, org, kind: "work", id: task.id, patch: { reviewers: [...task.reviewers, extra] } });
        }
        if (task.phase === "ready" && task.waiting >= threshold && task.priority < 10)
          choices.push({ by, org, kind: "work", id: task.id, patch: { priority: task.priority + 1 } });
      }
      if (!choices.length) return false;
      let selected = 0;
      if (provider) {
        const { input, output, pricing } = provider;
        const settle = budget.reserve(evidence.time * 3600, 1, input, output, pricing);
        if (!settle) return false;
        let response;
        try {
          response = await provider.choose(structuredClone({ evidence, choices }));
        } finally {
          settle(response?.usage);
        }
        selected = response.index;
        if (!Number.isSafeInteger(selected) || !choices[selected]) throw new Error("Invalid portfolio decision");
      }
      if (sim.time !== evidence.time || sim.eventCount !== cursor) throw new Error("Stale portfolio decision");
      sim.command(choices[selected]);
      if (selected < triggered.length) remaining.delete(triggered[selected]);
      return true;
    },
  };
}
