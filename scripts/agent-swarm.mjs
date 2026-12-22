import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { extensionDesign } from "./extension-design.mjs";
import { latentObjective, decompose } from "./extension-decomposition-study.mjs";
import { paths } from "../src/engine/playbooks/objective.js";
import { run } from "./playbook-study.mjs";

const { seeds, policies } = extensionDesign("decomposition");
const training = seeds[21], transfer = "transfer-2";
const capacity = { size: 8, parallel: 100, density: 0, runners: 4, reviewers: 4, credits: 3 };

export function lesson(seed, policy, changes = {}) {
  const { metrics: m } = run(seed, { ...policies[`deadline-${policy}`], ...changes });
  return { policy, completed: m.completed, children: m.children, value: m.value, leadSeconds: m.lead,
    ciWaitSeconds: m.runnerWait, reviewWaitSeconds: Math.round(m.reviewWait), stale: m.invalidated };
}

export async function swarm(ask, display) {
  display("Agent Swarm | One objective, three days. A null lead means unfinished.");
  display(lesson(training, "monolith"));
  await ask("Try maximizing child throughput. Press Enter to dispatch one issue per artifact with four agents. ");
  display(lesson(training, "tiny"));
  const latent = latentObjective(training);
  display("One runner and one reviewer. Compare the queues and stale work, not just completed children.");
  display(latent.atoms.map(({ id, effort, region }) => ({ id, effort, region })));
  display(latent.edges.map(({ from, to, kind, speculate }) => ({ from, to, kind, hiddenAtDispatch: speculate })));
  const path = await ask("Which chain controls the earliest join? Enter space-separated artifact IDs: ");
  const policy = await ask("Coalesce work: module, tiny or monolith? ");
  const expertise = await ask("Route reviews by expertise or board order (expert/board)? ");
  const wip = Number(await ask("Set the maximum outstanding children (1-5): "));
  if (!["tiny", "module", "monolith"].includes(policy) || !["expert", "board"].includes(expertise) ||
      !Number.isInteger(wip) || wip < 1 || wip > 5) throw Error("Invalid dispatch plan");
  const plan = decompose(latent, { policy });
  const result = lesson(training, policy, { validate: true, expertise: expertise === "expert", wip });
  display(result);
  const critical = paths(latent.atoms, latent.edges).criticalPath;
  const grouped = plan.children.length > 1 && plan.children.some(c => critical.every(id => c.outputs.includes(id)));
  if (path.trim().split(/\s+/).join() !== critical.join() || !grouped || expertise !== "expert" || wip > 2 || !result.value) {
    display(`Try again. Protect ${critical.join(" -> ")} as one contract, keep independent work separate, use expert review and cap WIP at two.`);
    return false;
  }
  const agents = Number(await ask("New objective: eight independent outputs, four runners and reviewers. Use 1 or 4 agents? "));
  if (![1, 4].includes(agents)) throw Error("Expected 1 or 4 agents");
  const trial = n => lesson(transfer, "module", { concurrency: n, factors: capacity });
  const chosen = trial(agents), other = trial(5 - agents);
  display({ chosen, other });
  const passed = chosen.value > other.value || chosen.value > 0 && chosen.leadSeconds < other.leadSeconds;
  display(passed ? "Delivered sooner. Children are not value: the parent must join." :
    "Try again: the new dependency graph and service capacity changed the tradeoff.");
  return passed;
}

if (import.meta.main) {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    await swarm(q => rl.question(q), value => console.log(value));
  } finally {
    rl.close();
  }
}
