import { fail, random } from "./util.js";
import { freeze } from "./playbooks/manifest.js";

export const neighborhoods = freeze({
  Engineering: ["Town Hall", "Engineering House", "Architecture Studio", "Quality Lab"],
  Product: ["Product Studio", "Design Studio", "Research Lab"],
  Commercial: ["Sales Office", "Account Management Office", "Partnerships Office"],
  Customer: ["Customer Success Center", "Support Center", "Field Engineering Garage"],
  Operations: ["Platform Engineering House", "Reliability Center", "Release Office"],
  Governance: ["Security Office", "Compliance Office", "Legal Chambers", "Audit Office"],
  Corporate: ["Finance Office", "People Operations", "Recruiting Office", "Procurement"],
  Leadership: ["Executive Office", "Business Unit Headquarters", "Management Office"],
  External: ["Customer Headquarters", "Partner Office", "Vendor Office"],
});

// Titles are priors, never grants. Draw each dimension separately so adding
// someone to a treatment arm cannot change another resident's initial skills.
/** @type {[string, string, string[]][]} */
const families = [
  ["Engineering", "implementation verification systems", ["Software engineer", "Senior engineer", "Staff engineer",
    "Principal engineer", "Technical lead", "Software architect"]],
  ["Quality", "verification implementation analysis", ["QA engineer", "Test automation engineer"]],
  ["Operations", "systems verification implementation", ["Platform engineer", "Site reliability engineer", "Release engineer"]],
  ["Security", "security implementation verification", ["Application security engineer", "Compliance engineer"]],
  ["Product", "product customer communication", ["Product manager", "Program manager", "Product designer", "Technical writer"]],
  ["Product", "product delegation supervision customer", ["Technical product manager"]],
  ["Research", "analysis product customer", ["UX researcher", "Data scientist", "Product analyst"]],
  ["Commercial", "commercial communication customer", ["Account executive", "Account manager", "Business development manager",
    "Partner manager", "Customer success manager"]],
  ["Customer", "customer systems implementation", ["Sales engineer", "Support engineer", "Forward-deployed engineer",
    "Solutions architect", "Implementation consultant"]],
  ["Governance", "compliance analysis security", ["Compliance officer", "Internal auditor", "Risk manager"]],
  ["Legal", "legal communication compliance", ["General counsel", "Commercial counsel", "Privacy counsel",
    "Intellectual property and open-source counsel", "AI governance counsel"]],
  ["Management", "management communication systems", ["Engineering manager", "Engineering director", "VP Engineering", "CTO"]],
  ["Management", "management communication product", ["Product director", "VP Product", "People manager"]],
  ["Leadership", "management commercial finance", ["Business unit leader", "CEO", "CFO"]],
  ["Corporate", "finance commercial analysis", ["Finance analyst", "Procurement specialist"]],
  ["People", "communication management analysis", ["Recruiter", "HR business partner"]],
  ["External", "customer commercial communication", ["Customer decision maker", "Customer procurement representative",
    "Vendor representative", "Implementation partner"]],
  ["External", "customer implementation systems", ["Customer developer", "Customer administrator"]],
  ["External", "customer security compliance", ["Customer security reviewer"]],
];
export const archetypes = freeze(Object.fromEntries(families.flatMap(([profession, strengths, titles]) =>
  titles.map(title => {
    const seniority = ["Senior engineer", "Staff engineer", "Principal engineer"].indexOf(title) + 1;
    return [title, { profession, seniority, experience: [seniority * 4, seniority * 4 + 6],
      competencies: Object.fromEntries(strengths.split(" ").map(key => [key, [.6 + seniority * .08, 1]])) }];
  }))));
export const competencies = freeze(["implementation", "systems", "verification", "product", "analysis", "communication",
  "customer", "management", "finance", "commercial", "security", "legal", "compliance", "delegation", "supervision", "aiVerification"]);

export const activities = freeze({
  discover: { requires: { customer: .4, communication: .3 } },
  specify: { requires: { product: .5 } },
  analyze: { requires: { analysis: .5 } },
  prioritize: { requires: { product: .4, analysis: .3 } },
  roadmap: { requires: { product: .5, communication: .4 } },
  design: { requires: { systems: .6 } },
  implement: { requires: { implementation: .55 }, pull: true },
  evidence: { requires: { implementation: .5, security: .4 }, pull: true },
  verify: { requires: { verification: .5 } },
  inspect: { requires: { analysis: .4 } },
  license: { requires: { legal: .55 }, right: "legal" },
  audit: { requires: { compliance: .5 }, right: "audit" },
  negotiate: { requires: { commercial: .5, communication: .5 }, right: "contract" },
  invest: { requires: { finance: .5 }, right: "spend" },
  coordinate: { requires: { management: .4 } },
});
export const methods = ["direct", "assisted", "delegate", "collaborate", "consult", "escalate"];

export function initializeProfile(seed, actor, custom) {
  const p = actor.profile, title = p.archetype ?? "Software engineer";
  const base = Object.hasOwn(archetypes, title) ? archetypes[title] : null;
  const prior = custom && Object.hasOwn(custom, title) ? custom[title] : {};
  if (!base && !prior.profession) fail(`Unknown enterprise archetype: ${title}`);
  function draw(key, range, max = 1) {
    const [lo, hi] = Array.isArray(range) ? range : [range, range];
    if (Array.isArray(range) && range.length !== 2 || !Number.isFinite(lo) || !Number.isFinite(hi) || lo < 0 || hi < lo || hi > max)
      fail(`Invalid ${key} distribution for ${actor.id}`);
    return lo + (hi - lo) * random(JSON.stringify([seed, actor.id, key]))();
  }
  const traits = { ...base, ...prior, ...p };
  const levels = { ...base?.competencies, ...prior.competencies, ...p.competencies };
  for (const key of Object.keys(levels)) if (!competencies.includes(key)) fail(`Unknown competency: ${key}`);
  return {
    id: actor.id, archetype: title, title: traits.title ?? title, profession: traits.profession,
    seniority: traits.seniority ?? 0, experience: draw("experience", traits.experience ?? 0, 100),
    competencies: Object.fromEntries(competencies.map(key => [key, draw(key, levels[key] ?? [.15, .55])])),
    home: p.home, affiliations: p.affiliations ?? [], reportsTo: p.reportsTo ?? [], rights: p.rights ?? [],
    access: p.access ?? [], objectives: traits.objectives ?? [], incentives: traits.incentives ?? {},
    preferences: traits.preferences ?? {}, responsibilities: traits.responsibilities ?? {},
    tools: p.tools ?? [], budget: p.budget ?? 0, proficiency: draw("proficiency", traits.proficiency ?? [.25, .8]),
    beliefs: p.beliefs ?? {}, trust: {}, attention: {}, spent: 0, onboarding: 0, coordination: 0, verification: 0,
    history: [{ time: 0, home: p.home }],
  };
}
