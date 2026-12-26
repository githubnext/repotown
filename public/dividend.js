import RepoTown from "./engine/city.js";
import { DAY } from "./engine/modules/economy.js";
import { fields, whole } from "./engine/modules/playbooks/manifest.js";
import { registerChallenge, registerMetric } from "./challenge-registry.js";
import { contributions, publish } from "./orchestrator.js";
import { observeOrganization, organizationText, shadowAdvice } from "./organization.js";

const attempts = new WeakMap();

/** @param {Record<string, unknown>} input @param {import("./levels.js").Level} level */
function validate(input, { challenge, config, playerMerge }) {
  fields(input, ["arrivals", "replyDay", "reviewer"], "dividend");
  const { arrivals, reviewer } = input;
  whole(challenge.days, 4, 30, "days");
  const replyDay = whole(input.replyDay, 2, challenge.days - 1, "replyDay");
  if (!Array.isArray(arrivals) || arrivals.length !== challenge.days || arrivals[0] !== 0 ||
      arrivals.some(n => !Number.isInteger(n) || n < 0 || n > 4) || !arrivals.slice(replyDay - 1).some(Boolean))
    throw new Error("Expected daily arrivals (0–4), none on day one and demand under the reply policy");
  if (!config.data.people?.some(p => p.id === reviewer) || !config.game.simulation?.runnerSlots ||
      !config.data.agents?.some(a => a.workflow?.on === "issues" && a.workflow.outputs?.includes("add-labels")) ||
      !playerMerge || config.game.playerActions === false || config.game.economy === false ||
      !["people", "issues", "pulls", "npcEditor", "agents", "runs", "economy"]
        .every(k => config.game.features?.[k])) throw new Error("Expected a reviewer, runner pool, editable town and economy");
}

function dividend({ world, level, mastery }) {
  const { config, days } = level.challenge;
  const tape = contributions(world.game.seed, config).slice(1);
  const frames = Math.round(DAY / world.game.step);
  world.playbooks.enable(RepoTown.playbooks.find(b => b.id === "town.review"), [config.reviewer], "Scenario");
  let hinted = false;
  const org = observeOrganization(world, tape, { mastery, replyDay: config.replyDay, consumeReplyHint() {
    const used = hinted;
    hinted = false;
    return used;
  } });
  const decisions = [];
  let day = 1, shadow = false, ended = false;
  const closeDay = () => {
    org.closeDay();
    if (shadow) decisions.push({ day, ...shadowAdvice(org.snapshot(), mastery.snapshot().estimates) });
  };
  const tick = world.onStep(() => {
    if (world.frame % frames || day >= days) return;
    closeDay();
    org.nextDay();
    day++;
    const arrivals = tape.filter(r => r.day === day);
    if (arrivals.length) publish(world, arrivals);
  });
  function score() {
    const c = org.counts();
    return { ...c, dividend: Math.max(0, 3 * c.qualified - c.interventions - c.unresolved) };
  }
  attempts.set(world, score);
  const directions = `Assign Repair findings and add PR tests before day 2. Edit Intake to reply by day ${config.replyDay}. Hire in Town Hall or expand CI with /mastery runner.`;
  function mentor(input) {
    if (input === "hint") {
      hinted = true;
      return directions;
    }
    if (input === "history") return decisions.map(d => `Day ${d.day} · ${d.kind}: ${d.suggestion}`).join("\n") || "Use /mastery shadow to log advice.";
    if (input === "shadow" || input === "off") {
      shadow = input === "shadow";
      return `Shadow recommendations ${input}. The challenge stays fixed.`;
    }
    if (input === "audit") return org.audit();
    if (input === "runner") {
      if (ended) return "The attempt is over.";
      if (world.playbooks.settings.runnerSlots >= 4) return "All four runner slots are available.";
      world.playbooks.addRunner();
      return `CI now has ${world.playbooks.settings.runnerSlots} runner slots. Expansion costs one player operation.`;
    }
    if (input && input !== "organization") return "Usage: /mastery [organization|dashboard|hint|audit|runner|shadow|history|off]";
    return `${organizationText(org.snapshot())}\n${world.playbooks.settings.runnerSlots}/4 CI slots. /mastery runner adds one; /mastery audit records supervision. Each costs one operation. Compare days with /mastery dashboard.`;
  }
  return {
    mentor,
    action: () => {
      const c = score();
      return { label: "The Automation Dividend", progress: `${c.qualified} tested · ${c.remaining} waiting`,
        hint: "Ask Clover /mastery for the bottleneck and costs.", directions,
        text: "Earn 3 points per tested completion. Each operation and each failed PR still awaiting a passing test costs 1." };
    },
    snapshot: () => ({ organization: org.snapshot(), ...mastery.snapshot(), decisions: structuredClone(decisions) }),
    end() { ended = true; closeDay(); tick(); org.end(); },
    report() {
      const s = org.snapshot();
      return { stats: [{ label: "Best hands-off streak (days)", value: s.autonomousDays },
        { label: "Verified fixes", value: s.verifiedRepairs }, { label: "Unresolved failures", value: s.unresolved },
        { label: "Fully recovered contributions", value: s.recovered }, { label: "Maintenance edits", value: s.maintenance }],
        explanations: organizationText(s).split("\n") };
    },
  };
}

registerChallenge("dividend", dividend, validate);
for (const key of ["dividend", "qualified", "interventions", "remaining", "automated", "completed", "wallet"])
  registerMetric(`org-${key}`, world => () => attempts.get(world)()[key]);
