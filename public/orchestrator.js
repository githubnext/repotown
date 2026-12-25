import { registerChallenge, registerMetric } from "./challenge-registry.js";
import { workflowCI } from "./engine/modules/actions.js";
import { DAY } from "./engine/modules/economy.js";
import { DOMAINS, fields, whole } from "./engine/modules/playbooks/manifest.js";
import { issueName } from "./engine/modules/safe-names.js";
import { random } from "./engine/modules/util.js";
import { toState } from "./engine/modules/workflow.js";

const attempts = new WeakMap();
const proofs = ["intake", "review", "team", "tests", "triage", "govern"];
const skills = ["issue-authoring", "requirements", "programming", "code-review", "testing", "debugging",
  "delegation", "automation", "ci-cd", "resource-allocation", "incident-response", "technical-debt",
  "coordination", "community-management", "agent-governance", "systems-thinking"];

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
    if (!proofs.includes(row.id) || seen.has(row.id) || !skills.includes(row.skill) ||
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
function contributions(seed, { arrivals, replyDay }) {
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

function publish(world, rows) {
  const next = toState(world.model);
  for (const { issue, pull, title, domain, size, reply } of rows) {
    next.issues.push({ id: issue, title, body: reply ? "Please label this request and reply to the contributor." : "Please label this request." });
    next.pulls.push({ id: pull, title, author: "ducky", closes: issue, size,
      work: { domain, regions: [issue], head: pull } });
  }
  world.update(next);
}

function learning(graph) {
  const evidence = [], observed = new Set(), unlocked = new Set();
  const estimates = Object.fromEntries(skills.map(skill => [skill, { estimate: null, confidence: 0, observations: 0,
    successes: 0, failures: 0, assisted: 0, independent: 0, transfer: 0, recent: [] }]));
  function record(id, row, frame, mode, success = true) {
    const key = JSON.stringify([id, row.domain, success]);
    if (observed.has(key)) return;
    observed.add(key);
    const { skill } = graph.find(node => node.id === id);
    const item = estimates[skill], transfer = success && item.successes > 0 &&
      !evidence.some(e => e.skill === skill && e.domain === row.domain && e.success);
    evidence.push({ id, skill, frame, issue: row.issue, pull: row.pull, domain: row.domain, mode, success, transfer });
    item.observations++;
    item[success ? "successes" : "failures"]++;
    if (mode === "assisted" || mode === "independent") item[mode]++;
    if (transfer) item.transfer++;
    item.recent = [...item.recent.slice(-4), Number(success)];
    const weight = mode === "assisted" ? 0.15 : 0.3;
    item.estimate = (item.estimate ?? 0.5) * (1 - weight) + Number(success) * weight;
    item.confidence = item.observations / (item.observations + 3);
    for (const node of graph) {
      if (node.requires.every(dep => unlocked.has(dep)) && evidence.some(e => e.id === node.id && e.success))
        unlocked.add(node.id);
    }
  }
  return { evidence, estimates, unlocked, record };
}

export function startRound(world, config, refresh = () => {}, earnedRecipe = false) {
  const tape = contributions(world.game.seed, config);
  const rows = tape.map(input => ({ ...input, approved: false, manual: false, hand: false, label: false, comment: false,
    autoLabel: false, autoReply: false, merged: false, verified: false, autonomous: false, failed: false }));
  const issues = new Map(rows.map(row => [row.issue, row])), pulls = new Map(rows.map(row => [row.pull, row]));
  const { evidence, estimates, unlocked, record } = learning(config.responsibilities);
  const count = predicate => rows.filter(predicate).length;
  const dayFrames = Math.round(DAY / world.game.step);
  let day = 1, interventions = 0, lastInput = 0, streak = 0, handsOff = 0, recovered = 0;
  let help = "", depth = 0, mode = "off", phase = "discovery", since = 1, ended = false;
  let preference = "balanced";
  const decisions = [], passed = new Map(), triaging = new Set();
  const manual = () => rows.some(r => r.manual);
  const direct = id => help === id ? "assisted" : "independent";
  function observe(e) {
    const player = e.by === "You";
    if (player && ["issue:edited", "issue:filed", "comment:added", "pull:reviewed", "pull:merged", "pull:closed"].includes(e.type) ||
        ["playbook:enabled", "playbook:disabled", "workflow:changed"].includes(e.type) ||
        e.type === "workflow:triggered" && e.trigger === "workflow_dispatch") {
      interventions++;
      lastInput = world.frame;
      streak = 0;
    }
    const row = issues.get(e.target ?? e.id) ?? pulls.get(e.target ?? e.id);
    if (!row || row.day > day) return;
    const frame = world.frame;
    if (player && e.type === "issue:edited" && e.changed.includes("labels")) {
      row.hand = row.issue !== "welcome" ? !!e.labels.length : e.labels.includes("documentation");
      row.label = row.hand;
      if (e.labels.length) record("intake", row, frame, direct("intake"), row.hand);
    }
    if (player && e.type === "comment:added" && e.target === row.issue) row.comment = true;
    if (e.type === "pull:reviewed") row.approved = player && row.hand && e.verdict === "approved";
    if (e.type === "playbook:rerequested" || e.type === "playbook:replaced") {
      row.approved = false;
      passed.delete(row.pull);
    }
    if (e.type === "playbook:checks") {
      if (e.checks === "failure") row.failed = true;
      if (e.testPassed && e.checks === "success") {
        passed.set(row.pull, e.head);
        record("tests", row, frame, "automated");
      } else passed.delete(row.pull);
    }
    if (e.type === "pull:merged") {
      row.merged = true;
      row.manual = player && row.approved && row.hand;
      if (row.manual) record("review", row, frame, direct("review"));
      if (e.by === "Developers") {
        record("team", row, frame, "delegated");
        row.verified = passed.has(row.pull) && passed.get(row.pull) === e.H?.[1] &&
          world.model.byId.get(row.pull)?.checks === "success";
        if (row.failed && row.verified) recovered++;
      }
    }
    if (e.type === "workflow:triggered" && e.target === row.issue) {
      const key = `${e.id}:${row.issue}`;
      if (e.trigger === "issues") triaging.add(key);
      else triaging.delete(key);
    }
    if (e.type === "workflow:delivered" && triaging.has(`${e.agent}:${row.issue}`)) {
      if (e.output === "add-labels") {
        row.label = row.autoLabel = true;
        record("triage", row, frame, "automated");
      }
      if (e.output === "add-comment") row.comment = row.autoReply = true;
    }
    if (!row.autonomous && row.verified && row.autoLabel && row.autoReply && row.reply) {
      row.autonomous = true;
      record("govern", row, frame, "supervised");
      if (manual() && lastInput < (row.day - 1) * dayFrames) streak++;
    }
  }
  const metrics = () => ({
    arrived: count(r => r.day <= day), merged: count(r => r.merged), interventions, handsOff, recovered,
    manual: Number(manual()), verified: count(r => r.verified), autonomous: count(r => r.autonomous),
    completed: count(r => r.merged && r.label && (!r.reply || r.comment)),
    triaged: count(r => r.autoLabel), failures: count(r => r.failed), responsibilities: unlocked.size,
  });
  function maturity() {
    const { verified, triaged, autonomous } = metrics();
    const latest = id => evidence.findLast(e => e.id === id && e.success)?.mode;
    return {
      intake: triaged ? "automated" : latest("intake") ?? "unobserved",
      review: latest("team") ?? latest("review") ?? "unobserved",
      verification: verified ? "supervised" : latest("tests") ?? "unobserved",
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
    decisions.push({ day, mode, preference, phase, signals, unlocked: [...unlocked], candidates: choices.map(n => n.id), suggestion });
  }
  const off = world.on("*", observe);
  const settle = () => {
    if (world.frame - lastInput >= 2 * dayFrames) handsOff = Math.max(handsOff, streak);
  };
  let lastLabel;
  const tick = world.onStep(() => {
    settle();
    if (world.frame % 30 === 0) {
      const label = focus()[1];
      if (label !== lastLabel) { lastLabel = label; refresh(); }
    }
    if (world.frame % dayFrames || day >= config.arrivals.length) return;
    day++;
    if (mode !== "off") recommend();
    const arrivals = tape.filter(row => row.day === day);
    if (arrivals.length) publish(world, arrivals);
  });
  function focus() {
    if (!manual() && !rows.some(r => r.hand && !r.merged)) return ["intake", "Label an incoming issue", "Edit Correct the installation guide. Choose documentation and save. If it is gone, label the next open issue."];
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
    return ["govern", handsOff >= 2 ? "Your team is running" : "Supervise the handoff",
      `From day ${config.replyDay}, verify labels and replies on new issues. Let the team land two tested changes without edits for two days. Watch red checks and AI Credits.`];
  }
  function action() {
    const [, label, directions] = focus();
    const last = decisions.at(-1);
    return { label, title: label, progress: `${handsOff}/2 hands-off · ${unlocked.size}/${proofs.length} roles`,
      hint: `${label}. Ask Clover /mastery for evidence.`, directions,
      text: mode === "on" && last?.mode === "on" ? `${last.phase}: ${last.suggestion}` : `Day ${config.replyDay}: contributors will also need a reply. Each agent run spends AI Credits.` };
  }
  function mentor(input) {
    const recipe = "Build a Copilot workflow on Issues with Add labels and Add comment for the normal factory cost and per-run AI Credits.";
    if (input === "install") {
      if (ended) return "Start another attempt before installing a workflow.";
      if (!earnedRecipe) return "Win this challenge to unlock the reusable intake recipe on replay.";
      if (!manual()) return "Complete a manual handoff before installing the recipe.";
      if (world.model.entities.some(e => e.kind === "agent" && e.workflow.on === "issues"))
        return "An Issues workflow already exists. Edit it in the crafting table.";
      world.addWorkflow({ on: "issues", outputs: ["add-labels", "add-comment"] }, { name: "Contributor intake" });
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
      depth = help === id ? Math.min(2, depth + 1) : 0;
      help = id;
      return [label, `${node.objective}: ${node.handoff}.`, directions][depth];
    }
    if (input === "history") return decisions.length ? decisions.map(d =>
      `Day ${d.day} · ${d.mode} · ${d.preference} · ${d.phase}: ${d.signals.open} open, ${d.signals.red} red, ${d.signals.wallet} credits. Eligible: ${d.candidates.join(", ") || "none"}. ${d.suggestion}`).join("\n") :
      "No suggestions recorded. Use /mastery shadow to log them without changing the guide.";
    if (input) return "Usage: /mastery [hint|on|lighter|balanced|stretch|shadow|off|history|install]";
    const { open, red, wallet } = pressure();
    const { verified, triaged, autonomous, interventions } = metrics();
    const last = decisions.at(-1);
    return [`${open} open PRs · ${red} red · ${wallet} AI Credits left`,
      `${interventions} player operations · ${verified} tested team merges · ${triaged} automatic labels · ${autonomous} autonomous deliveries`,
      Object.entries(maturity()).map(([area, status]) => `${area}: ${status}`).join(" · "),
      ...config.responsibilities.map(n => {
        const { observations, estimate, confidence } = estimates[n.skill];
        const score = observations ? `${Math.round(estimate * 100)}%, confidence ${Math.round(confidence * 100)}%, n=${observations}` : "not observed";
        return `${unlocked.has(n.id) ? "Earned" : "Goal"} · ${n.role}: ${n.objective} (${score})`;
      }),
      ...(earnedRecipe ? [`Unlocked: ${recipe} Run /mastery install after the manual handoff.`] : []),
      `Next: ${label}. Repeat /mastery hint for details. Daily suggestions: ${mode} (/mastery lighter, balanced, stretch, shadow or off).`,
      ...(mode === "on" && last?.mode === "on" ? [`Day ${last.day} · ${last.phase} · pressure ${last.signals.value.toFixed(2)}: ${last.suggestion}`] : []),
      ...(decisions.length ? ["Inspect recorded recommendations with /mastery history."] : [])].join("\n");
  }
  return {
    workload: JSON.stringify(tape),
    action, mentor, metrics,
    snapshot: () => structuredClone({ metrics: metrics(), maturity: maturity(), estimates, evidence,
      unlocked: [...unlocked], pressure: pressure(), mode, preference, decisions }),
    end() {
      ended = true;
      settle();
      off();
      tick();
    },
    report: () => ({
      stats: [{ label: "Red PRs recovered and merged", value: recovered }],
      explanations: [
        ...config.responsibilities.filter(n => unlocked.has(n.id)).map(n => `${n.role}: ${n.objective}. ${n.handoff}.`),
        "A victory unlocks the reusable intake recipe in Clover /mastery on replay.",
      ],
    }),
  };
}

registerChallenge("orchestrator", ({ world, level, refresh }) => {
  const round = startRound(world, level.challenge.config, refresh, level.complete);
  attempts.set(world, round);
  return round;
}, validate);
for (const [name, key] of Object.entries({ handsOff: "handsOff", manualHandoff: "manual", verifiedTeam: "verified",
  intakeComplete: "completed", playerOperations: "interventions" })) {
  registerMetric(name, world => () => attempts.get(world).metrics()[key]);
}
