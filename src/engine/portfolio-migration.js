/** The same public intake tape is used by the organization map and paired runs. */
export function migrationPortfolio() {
  const members = ["alex", "bea", "devon", "sam"];
  return {
    seed: 42, switchCost: 1, day: 8, community: {},
    channels: [{ id: "contracts", org: "harbor", teams: ["engineering"], repositories: ["platform", "application"] }],
    organizations: [{ id: "harbor", owners: ["devon"], members, runners: 2, credits: 100, deployments: 1 }],
    actors: members.map((id, i) => ({ id, skills: [["frontend"], ["api"], ["platform"], ["security", "ops"]][i],
      strategy: "priority", calendar: [true, true, true, true, true, true, true, true, false, false] })),
    teams: [
      { id: "engineering", org: "harbor", members: [], grants: { platform: "read", application: "read", infrastructure: "read" } },
      { id: "product", org: "harbor", parent: "engineering", members: ["alex", "bea"], grants: { application: "write", infrastructure: "write" } },
      { id: "core", org: "harbor", parent: "engineering", members: ["devon", "sam"], grants: { platform: "write", infrastructure: "write", application: "write" } },
    ],
    repositories: [
      { id: "platform", org: "harbor", owners: ["core"], approvals: 1 },
      { id: "application", org: "harbor", owners: ["product"], approvals: 1 },
      { id: "infrastructure", org: "harbor", owners: ["core"], approvals: 1 },
    ],
    work: [
      { id: "contract", repo: "platform", actor: "sam", effort: 4, ci: 2, reviewers: ["devon"], priority: 8, publish: "contracts" },
      { id: "library", repo: "platform", actor: "devon", effort: 1, ci: 5, reviewers: ["sam"], priority: 6 },
      { id: "client", repo: "application", actor: "alex", effort: 1, ci: 5, reviewers: ["bea"], priority: 6 },
      { id: "schema", repo: "infrastructure", actor: "bea", effort: 1, ci: 3, reviewers: ["devon"], priority: 5 },
      { id: "outage", repo: "infrastructure", actor: "sam", at: 2, incident: true, effort: 2, ci: 2, reviewers: ["devon"], priority: 10, deploy: 1 },
      { id: "adapter", repo: "application", actor: "bea", effort: 2, ci: 1, reviewers: ["alex"], priority: 8, needs: ["contract", "library"],
        read: { channel: "contracts", repo: "platform" } },
      { id: "rollout", repo: "infrastructure", actor: "devon", effort: 2, ci: 1, reviewers: ["sam"], priority: 8, needs: ["schema", "contract", "outage"] },
      { id: "activate", repo: "application", actor: "alex", effort: 1, ci: 2, reviewers: ["bea"], priority: 8, deploy: 2, needs: ["adapter", "rollout", "client"] },
      { id: "cache", repo: "application", actor: "sam", effort: 4, ci: 1, reviewers: ["alex"], priority: 1 },
    ],
    objectives: [
      { id: "migration", needs: ["activate"], value: 100 },
      { id: "recovery", needs: ["outage"], value: 20 },
      { id: "latency", needs: ["cache"], value: 5 },
    ],
  };
}
