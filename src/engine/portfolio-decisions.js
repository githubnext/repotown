import { cognitionBudget } from "./net/cognition-budget.js";

// Only visible requests become choices. A model may select an index, never
// construct a privileged mutation or obtain the simulator checkpoint.
export function portfolioManager({ by, org, threshold = 2, limits = {}, provider = null }) {
  if (!Number.isSafeInteger(threshold) || threshold < 1) throw new Error("Invalid escalation threshold");
  const budget = cognitionBudget(limits);
  return {
    async decide(sim) {
      const evidence = sim.management(by, org);
      const choices = [];
      for (const task of evidence.tasks) {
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
      if (sim.time !== evidence.time) throw new Error("Stale portfolio decision");
      sim.command(choices[selected]);
      return true;
    },
  };
}
