export function reviewTown(seed, requiredReviewers, { staff = 4, demand = 12 } = {}) {
  if (!staff || staff > 6 || !demand || demand > 100) throw new Error("Invalid review staffing or demand");
  const developers = ["ada", "bea", "cam", "dev", "eli", "fay"].slice(0, staff);
  return {
    data: {
      name: "demo/reviews", host: false,
      people: developers.map(id => ({ id, avatar: "mona", script: "idle" })),
      pulls: Array.from({ length: demand }, (_, i) => ({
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
