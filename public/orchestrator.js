import { registerChallenge, registerMetric } from "./challenge-registry.js";
import { workflowCI } from "./engine/modules/actions.js";
import { DAY } from "./engine/modules/economy.js";
import { DOMAINS, fields, whole } from "./engine/modules/playbooks/manifest.js";
import { issueName } from "./engine/modules/safe-names.js";
import { random } from "./engine/modules/util.js";
import { toState } from "./engine/modules/workflow.js";
import { createMastery, registry } from "./mastery.js";
import { observeOrganization, organizationText, shadowAdvice } from "./organization.js";

const attempts = new WeakMap();
const proofs = ["intake", "review", "team", "tests", "triage", "govern"];

function validate(config, level) {
  fields(config, ["version", "arrivals", "replyDay", "responsibilities"], "orchestrator");
  const { days } = level.challenge;
  whole(days, 4, 30, "days");
  whole(config.version, 1, 1, "version");
  whole(config.replyDay, 2, days - 2, "replyDay");
  if (!Array.isArray(config.arrivals) || config.arrivals.length !== days || config.arrivals[0] !== 0 ||
      config.arrivals.some(n => !Number.isInteger(n) || n < 0 || n > 3) ||
      config.arrivals.slice(config.replyDay - 1).reduce((a, b) => a + b, 0) < 2)
    throw new Error("arrivals needs 0–3 per day, none on day one and two or more after the reply policy starts");
  const seen = new Set();
  if (!Array.isArray(config.responsibilities)) throw new Error("expected responsibilities");
  for (const row of config.responsibilities) {
    fields(row, ["id", "role", "skill", "requires", "objective", "handoff"], "responsibility");
    if (!proofs.includes(row.id) || seen.has(row.id) || registry.activities.get(row.id).skill !== row.skill ||
        ![row.role, row.objective, row.handoff].every(s => typeof s === "string" && s.trim()) ||
        !Array.isArray(row.requires) || row.requires.some(key => !seen.has(key)))
      throw new Error(`invalid responsibility or prerequisite: ${row.id}`);
    seen.add(row.id);
  }
  if (seen.size !== proofs.length) throw new Error("missing responsibility");
  const { data, game } = level.config;
  if (!data.issues?.some(i => i.id === "welcome") || !data.pulls?.some(p => p.id === "guide-fix" && p.closes === "welcome") ||
      !level.playerMerge || game.playerActions === false || game.economy === false || !data.people?.length ||
      !["people", "issues", "pulls", "npcEditor", "agents", "runs", "economy"].every(k => game.features?.[k]))
    throw new Error("requires the guide contribution, team, player merge, workflows and economy");
}

// Generate the entire arrival tape before anyone acts. Neither a policy nor a hint consumes this stream.
export function contributions(seed, { arrivals, replyDay }) {
  const rng = random(JSON.stringify(["orchestrator", 1, seed]));
  const rows = [{ issue: "welcome", pull: "guide-fix", domain: "docs", day: 1, reply: false }];
  arrivals.forEach((count, index) => {
    for (let i = 0; i < count; i++) {
      const domain = DOMAINS[Math.floor(rng() * DOMAINS.length)];
      const { title } = issueName(rng, domain);
      rows.push({ issue: `request-${rows.length}`, pull: `change-${rows.length}`, title, domain,
        size: [8, 25, 60][Math.floor(rng() * 3)], day: index + 1, reply: index + 1 >= replyDay });
    }
  });
  return rows;
}

export function publish(world, rows) {
  const next = toState(world.model);
  for (const { issue, pull, title, domain, size, reply, refactor } of rows) {
    next.issues.push({ id: issue, title, body: reply ? "Please label this request and reply to the contributor." : "Please label this request." });
    next.pulls.push({ id: pull, title, author: "ducky", closes: issue, size,
      work: { domain, regions: refactor ?? [issue], head: pull, ...(refactor && { strategy: "refactor" }) } });
  }
  world.update(next);
}

export function startRound(world, config, refresh = () => {}, earnedRecipe = false, mastery = createMastery()) {
  const tape = contributions(world.game.seed, config);
  const unlocked = new Set(), demonstrated = new Map(), hints = new Set();
  const dayFrames = Math.round(DAY / world.game.step);
  let day = 1;
  let help = "", depth = 0, mode = "off", phase = "discovery", since = 1, ended = false;
  let preference = "balanced";
  const decisions = [];
  let recipeId;
  const organization = observeOrganization(world, tape, {
    replyDay: config.replyDay, onEvidence: record,
    assisted: (role, row) => hints.has(role === "label" ? `intake:${row.issue}` : `${role}:${row.pull}`),
    onPolicy(id, configured, adapted) {
      if (configured && hints.delete("triage")) hints.add(`configure-intake:${id}`);
      if (adapted && hints.delete("govern")) hints.add(`adapt-policy:${id}`);
    },
  });
  const { manual } = organization;
  function record(activity, row, target, consequence, success) {
    let assistance = activity === "configure-intake" && target === recipeId ? "recipe" : null;
    if (hints.has(`${activity}:${target}`)) assistance = "hint";
    if (success && proofs.includes(activity)) {
      demonstrated.set(activity, assistance ? "assisted" : "independent");
      for (const node of config.responsibilities)
        if (demonstrated.has(node.id) && node.requires.every(dep => unlocked.has(dep))) unlocked.add(node.id);
    }
    // Setup evidence belongs to the configuration, not each downstream item's domain.
    const setup = ["assign-review", "configure-intake", "adapt-policy"].includes(activity);
    const difficulty = setup ? (activity === "adapt-policy" ? 3 : 2) : row.reply ? 3 : row.size >= 25 ? 2 : 1;
    mastery.record({ activity, target, tick: world.frame, domain: setup ? "policy" : row.domain, attempt: 0,
      difficulty, assistance, success, consequence });
  }
  function hintIntake(issue) {
    if (!organization.open().some(r => r.issue === issue && !r.hand)) throw new Error("No open classification opportunity");
    hints.add(`intake:${issue}`);
    return issue === "welcome" ? "Choose documentation." : "Apply a label to classify the request.";
  }
  const metrics = () => ({ ...organization.roundMetrics(), responsibilities: unlocked.size });
  function maturity() {
    const { verified, triaged, autonomous, handsOff } = metrics();
    return {
      intake: triaged ? "automated" : demonstrated.get("intake") ?? "unobserved",
      review: demonstrated.has("team") ? "delegated" : demonstrated.get("review") ?? "unobserved",
      verification: verified ? "supervised" : demonstrated.has("tests") ? "automated" : "unobserved",
      organization: handsOff >= 2 ? "autonomous" : autonomous ? "supervised" : "unobserved",
    };
  }
  function pressure() {
    const open = world.model.entities.filter(e => e.kind === "pull" && e.state === "open");
    const red = open.filter(e => e.checks === "failure").length;
    const { wallet, budget } = world.economy();
    const load = Math.min(1, open.length / 4), risk = Math.min(1, red / 2);
    const scarcity = budget ? Math.max(0, Math.min(1, 1 - wallet / budget)) : 1;
    return { open: open.length, red, wallet, value: (load + risk + scarcity) / 3 };
  }
  function recommend() {
    const signals = pressure();
    if (day - since >= 2) {
      const next = signals.value >= 0.32 ? "recovery" : signals.value <= 0.15 ? "expansion" : phase;
      if (phase !== next) { phase = next; since = day; }
    }
    const choices = config.responsibilities.filter(n => !unlocked.has(n.id) && n.requires.every(dep => unlocked.has(dep)));
    const pick = random(JSON.stringify(["mentor", world.game.seed, day]))();
    const goal = choices[Math.floor(pick * choices.length)];
    let suggestion = goal?.objective ?? "Compare operating costs with manual intake.";
    if (phase === "recovery") {
      if (signals.red) suggestion = "Inspect blocked reviews and repair coverage.";
      else if (signals.open >= 3) suggestion = "Compare the PR queue with the number of reviewers on duty.";
      else suggestion = "Check workflow spending and AI Credit limits.";
    } else if (preference === "lighter") {
      suggestion = focus()[2];
    } else if (preference === "stretch" && unlocked.has("team")) {
      suggestion = unlocked.has("govern") ? "Try to finish every contribution. Check earlier requests for missing labels or replies." :
        "Can you meet the reply policy without adding another factory? Compare safe outputs and run costs.";
    }
    const shadow = mode === "shadow" ? shadowAdvice(organization.snapshot(), mastery.snapshot().estimates) : null;
    decisions.push({ day, mode, preference, phase, signals, unlocked: [...unlocked], candidates: choices.map(n => n.id),
      ...(shadow && { shadow }), suggestion: shadow?.suggestion ?? suggestion });
  }
  let lastLabel;
  const tick = world.onStep(() => {
    if (world.frame % 30 === 0) {
      const label = focus()[1];
      if (label !== lastLabel) { lastLabel = label; refresh(); }
    }
    if (world.frame % dayFrames || day >= config.arrivals.length) return;
    organization.closeDay();
    day++;
    if (mode !== "off") recommend();
    organization.nextDay();
    const arrivals = tape.filter(row => row.day === day);
    if (arrivals.length) publish(world, arrivals);
  });
  function focus() {
    if (!manual() && !organization.open().some(r => r.hand)) return ["intake", "Label an incoming issue", "Edit Correct the installation guide. Choose documentation and save. If it is gone, label the next open issue."];
    if (!manual()) return ["review", "Review the linked change", "Open the PR linked to your labeled issue. Review changes → Approve, then Merge pull request."];
    const books = world.playbooks.entries().filter(b => b.enabled);
    const assigned = action => books.some(b => b.manifest.contributes.some(c => c.rule?.action.id === action));
    if (!assigned("review")) return ["team", "Delegate review", "Buildings → People → Pip. Assign Review open PRs and apply. Add another reviewer if the queue grows."];
    if (!workflowCI(world.model, "pull_request")?.test)
      return ["tests", "Test incoming changes", "Choose an empty lot → Actions workflow. Keep Pull request and the test job. Tests do not replace approvals."];
    if (!assigned("repair") && pressure().red) return ["team", "A check is red", "Inspect the PR. Assign Repair findings to Beacon. A rerun alone cannot fix a defect."];
    const agents = world.model.entities.filter(e => e.kind === "agent" && e.workflow.on === "issues");
    const output = id => agents.some(a => a.workflow.outputs.includes(id));
    if (!output("add-labels")) return ["triage", "Automate intake", earnedRecipe ? "You earned an intake recipe. Ask Clover /mastery to review it." :
      "Choose a lot with room for a factory → Agentic workflow. Set Issues as the trigger and Add labels as a safe output."];
    if (day >= config.replyDay && !output("add-comment"))
      return ["govern", "New request: reply to contributors", "Edit the Issues workflow. Keep Add labels and add Add comment. Check delivery on the next issue."];
    return ["govern", metrics().handsOff >= 2 ? "Your team is running" : "Supervise the handoff",
      `From day ${config.replyDay}, verify labels and replies on new issues. Let the team land two tested changes without edits for two days. Watch red checks and AI Credits.`];
  }
  function action() {
    const [, label, directions] = focus();
    const last = decisions.at(-1);
    return { label, title: label, progress: `${metrics().handsOff}/2 hands-off · ${unlocked.size}/${proofs.length} roles`,
      hint: `${label}. Ask Clover /mastery for evidence.`, directions,
      text: mode === "on" && last?.mode === "on" ? `${last.phase}: ${last.suggestion}` : `Day ${config.replyDay}: contributors will also need a reply. Each agent run spends AI Credits.` };
  }
  function mentor(input) {
    if (input === "organization") return `${organizationText(organization.snapshot())}\nCompare days with /mastery dashboard.`;
    const recipe = "Build a Copilot workflow on Issues with Add labels and Add comment for the normal factory cost and per-run AI Credits.";
    if (input === "install") {
      if (ended) return "Start another attempt before installing a workflow.";
      if (!earnedRecipe) return "Win this challenge to unlock the reusable intake recipe on replay.";
      if (!manual()) return "Complete a manual handoff before installing the recipe.";
      if (world.model.entities.some(e => e.kind === "agent" && e.workflow.on === "issues"))
        return "An Issues workflow already exists. Edit it in the crafting table.";
      recipeId = world.addWorkflow({ on: "issues", outputs: ["add-labels", "add-comment"] }, { name: "Contributor intake" });
      return "Installed Contributor intake. Inspect its next delivery and spending.";
    }
    if (["shadow", "on", "off", "lighter", "balanced", "stretch"].includes(input)) {
      if (["lighter", "balanced", "stretch"].includes(input)) {
        preference = input;
        mode = "on";
      } else mode = input;
      refresh();
      return `Daily suggestions: ${mode} (${preference}). Fixed challenge conditions never change.`;
    }
    const [id, label, directions] = focus();
    const node = config.responsibilities.find(n => n.id === id);
    if (input === "hint") {
      const row = organization.open().find(r => id === "review" ? r.hand : !r.hand);
      const key = `${id}:${id === "review" ? row?.pull : row?.issue}`;
      depth = help === key ? Math.min(2, depth + 1) : 0;
      help = key;
      if (id === "intake" && row) hintIntake(row.issue);
      if (id === "review" && row) hints.add(key);
      if (id === "team") hints.add("assign-review:town.review");
      if (id === "triage" || id === "govern") hints.add(id);
      return [label, `${node.objective}: ${node.handoff}.`, directions][depth];
    }
    if (input === "history") return decisions.length ? decisions.map(d =>
      `Day ${d.day} · ${d.mode} · ${d.preference} · ${d.phase}: ${d.signals.open} open, ${d.signals.red} red, ${d.signals.wallet} credits. Eligible: ${d.candidates.join(", ") || "none"}. ${d.suggestion}`).join("\n") :
      "No suggestions recorded. Use /mastery shadow to log them without changing the guide.";
    if (input) return "Usage: /mastery [organization|dashboard|hint|on|lighter|balanced|stretch|shadow|off|history|install]";
    const { open, red, wallet } = pressure();
    const { verified, triaged, autonomous, interventions } = metrics();
    const last = decisions.at(-1);
    const { estimates } = mastery.snapshot();
    return [`${open} open PRs · ${red} red · ${wallet} AI Credits left`,
      `${interventions} player operations · ${verified} tested team merges · ${triaged} automatic labels · ${autonomous} autonomous deliveries`,
      Object.entries(maturity()).map(([area, status]) => `${area}: ${status}`).join(" · "),
      ...config.responsibilities.map(n => {
        const item = estimates[n.skill], axis = registry.activities.get(n.id).dimension;
        const { observations, estimate, confidence, stage } = item.dimensions[axis];
        const score = observations ? `${axis}: ${stage} ${Math.round(estimate * 100)}%, confidence ${Math.round(confidence * 100)}%, n=${observations}` : "not observed";
        const system = item.system.observations ? `; system ${item.system.successes}/${item.system.observations}` : "";
        return `${unlocked.has(n.id) ? "Earned" : "Goal"} · ${n.role}: ${n.objective} (${score}${system})`;
      }),
      ...(earnedRecipe ? [`Unlocked: ${recipe} Run /mastery install after the manual handoff.`] : []),
      `Next: ${label}. Repeat /mastery hint for details. Daily suggestions: ${mode} (/mastery lighter, balanced, stretch, shadow or off). See /mastery organization for costs and queues.`,
      ...(mode === "on" && last?.mode === "on" ? [`Day ${last.day} · ${last.phase} · pressure ${last.signals.value.toFixed(2)}: ${last.suggestion}`] : []),
      ...(decisions.length ? ["Inspect recorded recommendations with /mastery history."] : [])].join("\n");
  }
  return {
    workload: JSON.stringify(tape),
    action, mentor, metrics, hintIntake, organization,
    snapshot: () => structuredClone({ metrics: metrics(), maturity: maturity(), organization: organization.snapshot(), ...mastery.snapshot(),
      unlocked: [...unlocked], pressure: pressure(), mode, preference, decisions }),
    end() {
      ended = true;
      organization.closeDay();
      organization.end();
      tick();
    },
    report: () => ({
      stats: [{ label: "Fully recovered contributions", value: metrics().recovered }],
      explanations: [
        ...config.responsibilities.filter(n => unlocked.has(n.id)).map(n => `${n.role}: ${n.objective}. ${n.handoff}.`),
        "A victory unlocks the reusable intake recipe in Clover /mastery on replay.",
      ],
    }),
  };
}

registerChallenge("orchestrator", ({ world, level, refresh, mastery }) => {
  const round = startRound(world, level.challenge.config, refresh, level.complete, mastery);
  attempts.set(world, round);
  return round;
}, validate);
for (const [name, key] of Object.entries({ handsOff: "handsOff", manualHandoff: "manual", verifiedTeam: "verified",
  intakeComplete: "completed", playerOperations: "interventions" })) {
  registerMetric(name, world => () => attempts.get(world).metrics()[key]);
}
