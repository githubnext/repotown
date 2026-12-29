// Synthetic burst of PRs. Both hosts use the same people for reviews and investigations.
export function greenStormTown(seed, { town, policy, runnerSlots = 2 }) {
  const transfer = town === "transfer";
  const count = town === "quiet" ? 4 : 16;
  const developers = ["ada", "bea", "cam", "dev", "eve"];
  const triage = {
    id: "town.triage", version: 1,
    contributes: [
      { id: "red", point: "simulation.queries", query: { kind: "pull", state: "open", checks: "failure" } },
      { id: "investigate", point: "simulation.rules", rule: {
        action: { id: "investigate", targets: "red" }, priority: 30, cooldownMinutes: 15,
        model: {
          version: 1, preferenceOffset: [[-1, 50], [1, 50]], startDelayMinutes: [[0, 50], [1, 50]],
          workMinutes: [[5, 50], [10, 50]], outcome: [["rerun", 95], ["inconclusive", 5]],
        },
      } },
    ],
  };
  return {
    data: {
      name: `demo/green-storm-${town}`, host: false,
      people: developers.map(id => ({ id, avatar: "mona", script: "idle" })),
      runs: [{ id: "ci", workflow: { on: "pull_request", jobs: ["test"] } }],
      pulls: Array.from({ length: count }, (_, i) => {
        const region = `panel-${i + 1}`;
        const broken = transfer ? i % 3 === 2 : i % 8 === 5;
        return {
          id: `p${i + 1}`, title: `Update panel ${i + 1}`, author: "copilot", size: 30, health: 100,
          work: { domain: "ui", regions: [region], files: [{ path: `ui:${region}`, build: true, test: !broken, use: true }] },
        };
      }),
    },
    game: {
      game: "town", seed, step: 1 / 12,
      simulation: {
        runnerSlots, buildMinutes: 12, flakePercent: transfer ? 10 : 35,
        meetings: [], setupMinutes: 1, manualMinutes: 5, reviewStart: 660, reviewMinutes: 240,
        recovery: {
          policy, provenance: "synthetic:green-storm", incidentPercent: transfer ? 15 : 65,
          windowSeconds: 3600, durationSeconds: 1800, budget: 3, backoffSeconds: 900,
          overload: 1, unsafePercent: 10,
        },
      },
    },
    playbooks: [{ manifest: "town.review", developers }, { manifest: triage, developers }],
  };
}
