// Same customer, dependencies and project gates in both arms. Without an
// agent, the PM can still seek implementation help from an engineer.
export function enterprisePortfolio(seed = 42, agents = true) {
  const repositories = ["application", "platform"];
  const person = (id, home, archetype, profile = {}) => ({ id,
    profile: { home, archetype, reportsTo: id === "devon" ? [] : ["devon"], ...profile } });
  const house = (id, neighborhood, type, lead, properties = {}) => ({
    id, neighborhood, type, lead, org: "harbor", center: "delivery", repositories, capacity: 4, cost: 2, ...properties,
  });
  const ai = { tools: agents ? ["delegate", "assisted"] : [], budget: 60, proficiency: .9, rights: ["ai"] };
  const actors = [
    person("sam", "founders", "Software engineer", { affiliations: ["studio"], competencies: {
      product: .6, analysis: .7, communication: .6, customer: .6 }, objectives: ["renewal"] }),
    person("alex", "studio", "Technical product manager", { ...ai, competencies: {
      implementation: .28, communication: .7, delegation: .95, aiVerification: .8 }, preferences: { delegate: 1 } }),
    person("bea", "governance", "Compliance engineer", { competencies: { compliance: .8 } }),
    person("devon", "leadership", "Engineering director", { rights: ["hire", "staff", "spend", "budget"],
      objectives: ["renewal"], incentives: { enterprise: 1, cost: .3 } }),
    person("kim", "legal", "Commercial counsel", { ...ai, rights: ["legal", "ai"], competencies: { analysis: .6 },
      preferences: { delegate: 1 } }),
    person("lee", "field", "Forward-deployed engineer", { reportsTo: ["devon", "sam"] }),
    person("river", "customer", "Customer developer", { reportsTo: [] }),
    { ...person("jo", "founders", "QA engineer"), employed: false },
    { id: "copilot", kind: "app", installations: { application: "write", platform: "read" } },
  ];
  const task = (id, actor, home, activity, needs = [], extra = {}) =>
    ({ id, actor, house: home, activity, repo: "application", effort: 2, needs, objective: "renewal", ...extra });
  return {
    seed, switchCost: 1, community: {},
    organizations: [{ id: "harbor", members: actors.slice(0, 6).map(a => a.id), owners: ["devon"],
      baseRole: "read", credits: 80, runners: 2, agents: 1 }],
    actors, teams: [{ id: "builders", org: "harbor", members: ["sam", "alex", "bea", "lee"],
      grants: { application: "write", platform: "write" } }],
    channels: [{ id: "assurance", org: "harbor", repositories, members: ["bea", "kim"] }],
    repositories: repositories.map(id => ({ id, org: "harbor", approvals: 1, grants: { river: "read", jo: "write" } })),
    enterprise: {
      period: 24, delay: 2, span: 5,
      centers: [{ id: "delivery", org: "harbor", unit: "Cloud", funding: 160, headcount: 9, github: 3, tooling: 4, infrastructure: 8 }],
      houses: [
        house("founders", "Engineering", "Town Hall", "sam"),
        house("studio", "Product", "Product Studio", "alex", { links: ["field"], objectives: ["renewal"] }),
        house("field", "Customer", "Field Engineering Garage", "lee", { repositories: ["platform", "application"] }),
        house("governance", "Governance", "Compliance Office", "bea", { repositories: ["platform", "application"] }),
        house("legal", "Governance", "Legal Chambers", "kim"),
        house("leadership", "Leadership", "Management Office", "devon"),
        house("customer", "External", "Customer Headquarters", "river", { cost: 0 }),
        house("quality", "Engineering", "Quality Lab", "jo", { open: false }),
      ],
      proposals: [
        { id: "fund", kind: "invest", house: "studio", by: "devon", cost: 18, benefit: 40, automatic: true,
          objective: "renewal", voters: ["alex", "sam"] },
        { id: "staffing", kind: "hire", house: "founders", by: "devon", actor: "jo", cost: 8,
          benefit: 12, onboarding: 3, automatic: true },
        { id: "specialize", kind: "split", house: "founders", to: "quality", by: "devon", members: ["jo"],
          trigger: "surplus", threshold: 2, benefit: 5, automatic: true },
      ],
      contracts: [{ id: "cloud", customer: "customer", center: "delivery", needs: ["feature", "assessment", "upstream"],
        due: 24, revenue: 90, risk: .05 }],
    },
    work: [
      task("need", "alex", "studio", "discover", [], { partner: "river", methods: ["consult"] }),
      task("spec", "alex", "studio", "specify", ["need"]),
      task("feature", "alex", "studio", "implement", ["spec"], { project: "fund", effort: 6, ci: 2,
        methods: ["delegate", "collaborate"], partner: "sam", agent: "copilot", reviewers: ["sam", "jo"] }),
      task("adoption", "sam", "founders", "analyze"),
      task("priorities", "sam", "studio", "prioritize", ["adoption"]),
      task("roadmap", "sam", "studio", "roadmap", ["priorities"]),
      task("collection", "bea", "governance", "evidence", [], { ci: 1, reviewers: ["lee"], repo: "platform", publish: "assurance" }),
      task("dependencies", "kim", "legal", "inspect", [], { methods: ["delegate", "direct"], agent: "copilot", repo: "platform" }),
      task("assessment", "kim", "legal", "license", ["dependencies", "collection"], { read: { channel: "assurance", repo: "platform" } }),
      task("upstream", "lee", "field", "implement", ["need"], { repo: "platform", reviewers: ["bea"], ci: 2 }),
    ],
    objectives: [{ id: "renewal", needs: ["feature", "assessment", "upstream"], value: 75 }],
  };
}
