export function reviewTown(seed, requiredReviewers) {
  const developers = ["ada", "bea", "cam", "dev"];
  return {
    data: {
      name: "demo/reviews", host: false,
      people: developers.map(id => ({ id, avatar: "mona", script: "idle" })),
      pulls: Array.from({ length: 12 }, (_, i) => ({
        id: `p${i}`, title: `Panel ${i + 1}`, author: "copilot", checks: "success",
        size: [30, 50, 80][i % 3], health: 80, work: { domain: "ui", regions: [`panel-${i}`] },
      })),
    },
    game: {
      game: "town", seed, step: 1 / 12,
      simulation: {
        requiredReviewers, meetings: [],
        developers: Object.fromEntries(developers.map(id => [id, { skills: { ui: 85 } }])),
      },
    },
    playbooks: ["town.review", "town.repair"].map(manifest => ({ manifest, developers })),
  };
}
