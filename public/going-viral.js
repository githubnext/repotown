import town from "./engine/modules/index.js";
import { createGameplay, previewWorkflow, replayWorkshop, workshopBalance, workshopLimitations } from "./engine/modules/gameplay.js";
import { games, gameDefinition, templates } from "./engine/modules/gameplay-definition.js";
import { wage, vendorWage } from "./engine/modules/automation-economics.js";
import { whole } from "./engine/modules/playbooks/manifest.js";
import { catalog } from "./studies.js";

const $ = id => document.getElementById(id);
const select = id => /** @type {HTMLSelectElement} */ ($(id));
const details = id => /** @type {HTMLDetailsElement} */ ($(id));
const source = /** @type {HTMLTextAreaElement} */ ($("source"));
const target = select("target"), action = select("action");
const labels = { manual: "Return to team rotation", mona: "Assign to Mona", ducky: "Assign to Ducky",
  hire: `Hire a developer · $${wage}/h worked`, simplify: "Simplify the process · halve future effort",
  tusk: "Assign to Tusk", patch: "Assign to Patch", vendor: `Outsource · $${vendorWage}/h`,
  assist: "AI assist · 50 credits/request", actions: "GitHub Actions", agentic: "Agentic workflow", shared: "Shared workflow",
  campaign: "Central campaign", maintain: "Repair and redeploy", refactor: "Refactor", delegate: "Delegate repair",
  disable: "Disable · return to manual", retire: "Retire via pull request", shadow: "Roll back to shadow",
  canary: "Canary · 25%", production: "Activate production", dispatch: "Dispatch next request",
  prTests: "Automate product PR tests" };
const results = { clean: "Deployed", manual: "Caught in manual testing", test: "Caught by automated tests",
  main: "Test failed on main · not deployed", repair: "Opened repair PR", green: "Main passed · team resumed",
  review: "Caught in review", outage: "Deployment caused an outage", escape: "Defect reached production", restored: "Outage repaired" };
const percent = fraction => `${(100 * fraction).toFixed(1)}%`;
const params = new URLSearchParams(location.search);
select("game").replaceChildren(...games.filter(g => g.id !== "testing-effectiveness").map(g =>
  new Option(`${g.title} · ${g.pacing.minutes} min`, g.id)));
select("game").onchange = () => {
  location.assign(`going-viral.html?game=${encodeURIComponent(select("game").value)}&seed=${state.seed}`);
};
const dollars = n => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
function list(id, lines) {
  $(id).replaceChildren(...lines.map(text => Object.assign(document.createElement("li"), { textContent: text })));
}
function attempt(fn) {
  try {
    $("error").textContent = "";
    fn();
  } catch (error) {
    $("error").textContent = error.message;
  }
}
let model, state, city, started, input, replay;
const duty = () => state.tasks.find(t => t.id === target.value);
const building = () => templates.includes(action.value) || action.value === "campaign";
const proposing = () => building() || action.value === "prTests";
const template = () => action.value === "campaign" ? "shared" : action.value;
const done = () => replay || state.current.week >= state.game.pacing.weeks;
const nextCheckpoint = () => state.current.week < 16 ? Math.min(16, state.game.pacing.weeks) : state.game.pacing.weeks;
function projection() {
  return { name: "studio/parcel", host: false,
    issues: state.tasks.filter(t => t.requests).map(t => ({ id: `duty:${t.id}`, title: `${t.title} · ${t.requests} requests`,
      assignee: t.asset?.owner ?? (t.roster.includes(t.mode) ? t.mode : t.owner),
      body: `${t.repo} · ${t.hours} h per request. Standing duty, not the outstanding queue. Select a plan in the Automation Workshop.` })),
    runs: state.tasks.filter(t => t.asset).map(t => ({ id: `run:${t.id}`, name: `${t.asset.kind} · ${t.title}`,
      status: t.asset.pending ? "running" : t.asset.disabled ? "cancelled" : t.asset.backlog.length ? "failure" :
        !t.asset.runs ? "queued" : t.asset.accepted + t.asset.rejected + t.asset.failures < t.asset.runs ? "running" : "success" })),
    people: Object.entries(state.current.labor ?? {}).map(([id, person]) => ({ id, avatar: id === "vendor" ? "pip" : id,
      label: `${id} · ${person.hours} h worked`, script: "idle" })) };
}
function renderCity() {
  if ($("city").hidden) return;
  if (city) { city.viewer.update(projection()); return; }
  city = town.mount($("city"), { id: "workshop", data: projection(), readOnly: true, playbooks: false,
    navigationButtons: false, counters: [], sound: false, players: false, islands: false,
    game: { game: "town", playerActions: false,
      features: { editor: false, npcEditor: false, minimap: false, sound: false, sessions: false, links: false, clover: false } },
    onSelect(entity) {
      const id = entity?.id.match(/^(?:duty|run):(.+)$/)?.[1];
      if (!state.tasks.some(t => t.id === id)) return;
      target.value = id;
      chooseDuty();
    } });
}
function draft() {
  return details("advanced").open ? JSON.parse(source.value) : {
    trigger: select("trigger").value, owner: select("owner").value, approval: select("approval").value,
    rollout: select("rollout").value, jobs: select("jobs").value.split(","),
    permissions: ["contents:read", ...select("permission").value === "write" ? ["issues:write"] : []],
  };
}
function preview() {
  $("preview").hidden = !proposing();
  if (!proposing()) return renderInvestment();
  $("apply").toggleAttribute("disabled", true);
  $("sample").textContent = "";
  const spec = building() ? draft() : undefined;
  const { samples, yaml, markdown } = previewWorkflow(duty(), template(), spec);
  renderInvestment();
  if (spec && !details("advanced").open) source.value = JSON.stringify(spec, null, 2);
  $("sample").textContent = samples.map(s => `${s.type} → ${s.decision} · ${s.reason}`).join("\n") +
    (markdown ? `\n\nAgentic workflow\n${markdown}` : "") + `\n\nActions checks (before dependency pins)\n${yaml}`;
  $("apply").toggleAttribute("disabled", done());
}
function renderInvestment() {
  const t = duty(), { investment: v, asset } = t;
  const plan = v.plans.find(p => p.action === template());
  const q = state.game.scenario.quality;
  $("manual").hidden = done() || !!asset || t.mode !== "manual";
  $("estimate").textContent = plan ? `${dollars(plan.investment)} up front · ${dollars(plan.marginal)}/request` :
    action.value === "hire" ? "8 h onboarding · new capacity next shift" : "Manual benchmark";
  $("forecast").textContent = `Manual: ${v.manualHours} h · ${dollars(v.manualCost)}/request. ` +
    `Observed ${v.rate.toFixed(2)}/week → ~${Math.round(v.rate * v.lifetime)} more over ${v.lifetime} weeks.` +
    (t.id === "digest" ? " Demand drops after week 26." : "") +
    (t.timing ? ` Delivered in ${(t.timing.hours / t.timing.completed).toFixed(1)} h on average; ${t.timing.withinShift}/${t.requests} within a shift.` : "");
  $("economics").textContent = !plan ? "" : `${plan.released} h released/request` +
    (plan.credits ? ` · ${plan.action === "agentic" ? "up to " : ""}${plan.credits} credits` : "") +
    (plan.pins ? ` · ~${dollars(plan.upkeep)}/week upkeep · ${plan.payback && plan.payback <= v.lifetime ?
      `~${Math.ceil(plan.payback)} weeks to pay back` : "no payback in window"} · ${dollars(plan.net)} projected net · ${dollars(plan.delay)} at risk waiting a week.` : ".");
  const rollout = building() ? draft().rollout ?? t.rollouts[0] : "production";
  $("risk").textContent = plan?.pins ? `Selected: ${rollout}. Standard production estimate only. ${plan.pins.join(", ")} changes can require repairs. ` +
    (t.id === "tests" ? `Detection: ${q.manualDetection}% manual vs ${q.testDetection}% automated.` :
      `Includes ${plan.supervision} h handoff/supervision and ${dollars(plan.verification)} verification. Shadow adds cost without labor savings.`) :
    action.value === "simplify" ? "The owner and reviewer must complete the process change. Existing requests keep their original effort." :
    action.value === "hire" ? "The new developer joins the rotation. Current work keeps its owner." :
    asset ? "Check the run history, exceptions and debt before committing more capacity." : "Future volume can change as the business grows.";
}
function choosePlan() {
  const build = building(), fleet = action.value === "campaign";
  $("builder").hidden = !build;
  $("campaign").hidden = !fleet;
  if (fleet) {
    const box = $("campaign");
    box.replaceChildren(box.querySelector("legend"));
    for (const t of state.tasks.filter(t => t.id !== target.value && t.choices.includes("shared"))) {
      const label = document.createElement("label");
      const check = Object.assign(document.createElement("input"), { type: "checkbox", value: t.id });
      label.append(check, `${t.repo} · ${t.title}`);
      box.append(label);
    }
  }
  details("advanced").open = false;
  for (const id of ["trigger", "permission", "jobs"]) {
    const locked = id === "jobs" ? template() === "shared" : template() === "agentic" || id === "trigger" && !duty().canDispatch;
    select(id).disabled = locked;
    if (locked) select(id).selectedIndex = 0;
  }
  $("apply").textContent = proposing() ? "Propose pull request" : "Apply plan";
  $("apply").toggleAttribute("disabled", done() || !action.value);
  $("hint").textContent = build ? "CI and independent approval are required before deployment. Read-only output needs a human handoff. Shadow runs leave delivery manual." :
    done() ? "Restart to play a new attempt." : action.value ? "Advance a week to see the effect on work." : "Advance a week to see new requests and deployments.";
  if (template() === "shared") $("hint").textContent += " Shared callers also fund a platform template and its ongoing repairs.";
  if (template() === "agentic") $("hint").textContent += " Copilot can propose a pull request, not approve it. Limit: 100 credits per run.";
  if (action.value === "prTests") $("hint").textContent =
    "Propose a build and test workflow for product pull requests. It needs review, runner time and upkeep. To keep testing by hand, advance without proposing.";
  preview();
}
function chooseDuty(requested = "") {
  const t = duty(), a = t.asset;
  const choices = done() ? [] : [...t.choices];
  if (choices.includes("shared") && state.game.actions.includes("campaign") && state.tasks.some(other =>
    other.pressure === "repositories") && state.tasks.some(other => other.repo !== t.repo && other.choices.includes("shared"))) choices.push("campaign");
  action.replaceChildren(...choices.map(k => new Option(labels[k], k)));
  action.disabled = !choices.length;
  if (choices.includes(requested)) action.value = requested;
  else if (choices.includes("actions")) action.value = "actions";
  select("owner").replaceChildren(...t.roster.map(id => new Option(id, id)));
  select("owner").value = t.owner;
  for (const option of select("rollout").options) option.disabled = !t.rollouts.includes(option.value);
  if (!t.rollouts.includes(select("rollout").value)) select("rollout").value = t.rollouts[0] ?? "";
  $("duty").textContent = `${t.repo} · ${t.requests} requests · ${t.hours} h each · ${a?.owner ?? t.mode} · ` +
    (a ? a.kind : t.requests < state.settings.repetition ? `Discover automation at ${state.settings.repetition} requests` : "Recurring duty");
  $("stage").textContent = a ? `${a.stage} · ${a.plan.rollout}` : t.mode === "manual" ? "Manual" : t.mode;
  $("asset").textContent = assetSummary(t, a);
  $("dependencies").textContent = a ? `Dependencies: ${Object.entries(a.dependencies).map(([k, v]) => `${k}@${v}`).join(", ")}. ` +
    `Scope: ${a.kind === "shared" ? `${state.assets.filter(b => b.kind === "shared" && b.head && !b.disabled).length} active callers share the template` : a.repo}.` : "";
  $("exceptions").textContent = a ? `${a.failures} failed · ${a.rejected} rejected · ` +
    (a.backlog.map(b => `${b.cause} (${b.minutes} min)`).join(", ") || "No open exceptions") : "";
  $("realized").textContent = a?.cost ? `${dollars((a.costs.design ?? 0) + (a.costs.implementation ?? 0))} development · ` +
    `${dollars(a.costs.deployment ?? 0)} deployment · ${dollars(a.costs.supervision ?? 0)} supervision · ` +
    `${dollars((a.costs.review ?? 0) + (a.costs.validation ?? 0))} review and validation. ` +
    `${a.grossHours - a.humanHours} h net released · ${percent(a.roi)} labor ROI · ` +
    (a.paybackWeeks ? `first paid back after ${a.paybackWeeks} weeks.` : "not yet paid back.") : "";
  list("history", (a?.history ?? []).toReversed().map(e => `W${e.week} · ${e.action} · ${e.owner} · ${e.cause ?? e.path ?? e.work ?? ""} ${e.reviewers?.join(", ") ?? ""}`));
  list("inventory", state.assets.map(b => `${b.repo}/${b.id} · ${b.stage} · ${b.owner} · ${dollars(b.cost)} · ` +
    `${dollars(b.costs.implementation ?? 0)} implementation · ${b.maintenanceHours} h upkeep`));
  choosePlan();
}
function assetSummary(t, a) {
  if (t.id === "tests") return a ?
    `${a.id} · pull_request · build and test · ${a.runs} runs · ${a.runnerHours} runner h · ${a.maintenanceHours} h upkeep · ${dollars(a.cost)} spent.` :
    "The team tests product changes by hand. Checks on other workflows do not test product pull requests.";
  return a ? `${a.id} · ${a.plan.trigger} · ${a.plan.actions.permissions.join(", ")} · ${a.plan.approval}. ` +
    `${a.value} delivered / ${a.requests} requests · ${a.accepted} accepted / ${a.runs} attempts · ${a.coverage}% test coverage. ` +
    `${a.runnerHours} runner h · ${a.credits} credits · ${a.maintenanceHours} h upkeep · ${dollars(a.cost)} spent · ${dollars(a.netValue ?? 0)} labor value after costs.` +
    (a.aw ? ` ${a.aw.engine} · ${a.aw.maxAic} credits/run · ${a.aw.outputs.join(", ")}.` : "") :
    "No workflow installed for this duty. Leave it manual, assign an owner or propose automation once it repeats.";
}
function renderDelivery(m) {
  const uptime = m.week ? percent(m.uptime) : "Not measured";
  $("uptime").textContent = m.openOutages ? `${uptime} · Outage` : uptime;
  $("uptime").toggleAttribute("data-outage", !!m.openOutages);
  $("availability").textContent = `${m.availableHours} h up · ${m.preDeploymentHours} h before launch`;
  $("deployed").textContent = m.deployedUptime == null ? "No deployment time observed" :
    `${percent(m.deployedUptime)} since first deployment · ${m.outageHours} h down`;
  $("velocity").textContent = m.week ? `${m.featureVelocity.toFixed(2)} features/week` : "Not measured";
  $("features").textContent = `${m.features} working · ${m.unfinishedFeatures} unfinished · ${m.featureDemand} requested`;
  const checkpoint = state.rows[15];
  $("checkpoint").textContent = checkpoint ?
    `Week 16 checkpoint: ${percent(checkpoint.uptime)} uptime · ${checkpoint.featureVelocity.toFixed(2)} features/week` : "";
  $("releases").textContent = `${m.deployments} deployments including fixes · ${m.recoveries} recoveries`;
  const team = state.roster.length === 1 ? "1 developer" : `${state.roster.length} developers`;
  const repair = m.mainBlocked && state.deliveries.findLast(d => d.result === "repair" || d.result === "main");
  const status = m.mainBlocked ? `Main failed · feature work paused for ${team}. ` +
    (repair.result === "repair" ? `@${repair.author} opened repair PR ${repair.work}.` : "Waiting for a repair PR.") :
    m.mainTestHours ? `Main passed · ${team} can work on features.` : `No main test yet · ${team}.`;
  $("main-status").textContent = `${status} ${m.mainBlockedHours} h blocked so far.`;
  $("main-status").toggleAttribute("data-blocked", !!m.mainBlocked);
  $("testing").textContent = `${m.manualTestHours} h manual testing · ${m.testRunnerHours} test runner h · ${m.repairHours} h repairs`;
  $("integration").textContent = `Main: ${m.mainTestHours} runner h · ${m.mainFailures} failed check${m.mainFailures === 1 ? "" : "s"} · ` +
    `${m.mainRepairPRs} repair PR${m.mainRepairPRs === 1 ? "" : "s"} · ${m.mainDeveloperHours} developer-hours affected, including repair work`;
  $("catches").textContent = `Defects caught: ${m.manualCaught} by hand, ${m.testsCaught} by automation, ${m.reviewCaught} in review. ` +
    `${m.escapes} reached production.`;
  list("deliveries", state.deliveries.toReversed().map(d =>
    `Hour ${d.at} · ${d.id} · ${d.author} · ${d.work} · ${results[d.result]}` +
    (d.repairsMain ? ` for ${d.repairsMain}` : "") + (d.testing === "main" ? "" : ` · ${d.testing}`)));
}
function render(message = "", requested = null) {
  state = model.snapshot();
  if (!replay) history.replaceState({ workshop: model.checkpoint(),
    elapsedSeconds: Math.floor((performance.now() - started) / 1000) }, "");
  const { game, current: m, tasks } = state;
  const context = workshopLimitations(game, catalog.get("going-viral"));
  $("evidence-limitations").textContent = context?.links.map(({ limitation }) => limitation.basis).join(" ") ?? "";
  $("title").textContent = game.title;
  document.title = `${game.title} · RepoTown`;
  select("game").value = game.id;
  $("compare").setAttribute("href", `studies.html#${game.id === "from-zero" ? "financial-survival" :
    game.id === "automation-overload" ? "automation-portfolio" : "going-viral"}`);
  $("chapter").textContent = state.chapter;
  $("clock").textContent = `Week ${m.week}/${game.pacing.weeks} · seed ${state.seed}`;
  $("goals").textContent = "Targets: " + state.objectives.map(o => {
    const format = o.metric === "uptime" ? percent : String;
    const name = { openOutages: "open outages", outstanding: "open duties", debt: "h debt" }[o.metric] ?? o.metric;
    return `${o.min != null ? "≥" : "≤"} ${format(o.min ?? o.max)} ${name}`;
  }).join(" · ");
  $("alert").textContent = ["warning", "crisis"].includes(state.status) ? `${state.status.toUpperCase()} · ${game.crisis.message}` : "";
  $("advance").toggleAttribute("disabled", done());
  $("jump").textContent = `Run to week ${nextCheckpoint()}`;
  $("jump").toggleAttribute("disabled", done());
  $("save").toggleAttribute("disabled", replay);
  $("mentor").textContent = game.ui.mentor ?? "";
  $("mentor").textContent += state.roster.length === 1 ?
    " One developer. Independent reviews use a vendor at $120/h, not extra coding capacity." :
    ` ${state.roster.length} developers share coding and reviews.`;
  const stages = Object.entries(game.scenario.technology ?? {});
  $("technology").textContent = stages.length ? "Git · " + stages.map(([name, threshold]) =>
    `${name}: ${m.product >= threshold ? "available" : `${threshold - m.product} more deliveries`}`).join(" · ") : "";
  $("slots").textContent = replay ? `Replay · ${state.policy}` : `${state.remaining} decisions left`;
  $("status").textContent = message;
  renderDelivery(m);
  $("score").textContent = `${m.score ?? 0} points`;
  $("load").textContent = `${m.outstanding} open duties · ${m.deliveryQueue} product changes · ${m.reviews} reviews · ${m.runners} queued runs`;
  $("spend").textContent = `${dollars(m.cost)} automation · ${dollars(m.vendorCost)} outsourcing · ${m.credits} AI credits · ${m.debt} h debt`;
  $("balance").textContent = workshopBalance(state);
  $("balance").toggleAttribute("data-negative", !!m.insolvent);
  const { capacityReleased, netValue, roi } = state.economics;
  const capacity = capacityReleased < 0 ? `${-capacityReleased} extra hours used` : `${capacityReleased} h released`;
  $("return").textContent = roi == null ? "" :
    `Automation: ${capacity} · ${dollars(netValue)} labor value after costs (not cash) · ${percent(roi)} ROI including shared overhead.`;
  $("outcome").textContent = state.status;
  list("curve", state.rows.map(r => `W${r.week} · ${percent(r.uptime)} uptime · ${r.featureVelocity.toFixed(2)} features/week · ` +
    `${r.outstanding} duties · ${r.deliveryQueue} product queued · ${r.reviews} reviews\n` +
    r.intake.map(c => `${c.id}: ${c.author} (${c.effort} h)`).join(" · ") + "\n" +
    state.decisions.filter(d => d.week === r.week - 1).map(d => `${d.task ?? "fleet"}: ${d.action}`).join(", ")));
  list("signals", game.capabilities.map(c => `${c.title} · ${c.pressure}: ${m.signals?.[c.pressure] ?? "—"} / ${c.at} · ` +
    (tasks.some(t => t.id === c.id) ? "Discovered" : "Not yet needed")));
  list("evaluation", state.checks.map(c => `${c.name}: ${c.value ?? "pending"} · ${c.min != null ? "min" : "max"} ${c.min ?? c.max}` +
    (c.pass == null ? "" : c.pass ? " · met" : " · not met")));
  $("definition").textContent = JSON.stringify({ game, settings: state.settings, grades: state.grades }, null, 2);
  const selected = requested?.task ?? target.value;
  target.replaceChildren(...tasks.map(t => new Option(`${t.title} · ${t.requests}`, t.id)));
  target.value = tasks.find(t => t.id === selected)?.id ?? tasks.find(t => t.choices.includes("prTests"))?.id ??
    tasks.find(t => t.choices.includes("actions"))?.id ?? tasks[0].id;
  for (const key of ["city", "assets", "queues", "capabilities"]) $(key).hidden = !game.ui.inspectors.includes(key);
  $("delivery").hidden = $("queues").hidden;
  renderCity();
  chooseDuty(requested?.action);
  if (requested?.draft) {
    source.value = JSON.stringify(requested.draft, null, 2);
    details("advanced").open = true;
    preview();
  }
}
function start() {
  replay = params.has("policy");
  const seed = Number(params.get("seed") ?? 7);
  input = location.hash ? JSON.parse(decodeURIComponent(location.hash.slice(1))) :
    { seed, ...params.has("game") && { gameId: params.get("game"), week: params.get("game") === "from-zero" ? 0 : 2 },
      ...params.has("developers") && { settings: { developers: Number(params.get("developers")) } } };
  if (!replay && history.state?.workshop) input = { checkpoint: history.state.workshop, elapsedSeconds: history.state.elapsedSeconds };
  started = performance.now() - 1000 * (input.elapsedSeconds ?? 0);
  if (replay) {
    input = JSON.parse(params.get("policy"));
    model = createGameplay(seed, input);
    const steps = whole(Number(params.get("days")), 0, 52, "weeks");
    for (let i = 0; i < steps; i++) model.advance();
  } else {
    model = replayWorkshop(input.checkpoint ? input : { policy: "human", ...input }).model;
  }
  render("", input.preview);
}
target.onchange = () => attempt(() => chooseDuty());
action.onchange = () => attempt(choosePlan);
$("builder").onchange = () => attempt(preview);
source.oninput = () => attempt(preview);
details("advanced").ontoggle = () => attempt(preview);
$("apply").onclick = () => attempt(() => {
  const command = action.value === "campaign" ? { action: "campaign", draft: draft(),
    targets: [target.value, ...Array.from($("campaign").querySelectorAll("input:checked"), el => /** @type {HTMLInputElement} */ (el).value)] } :
    { task: target.value, action: action.value, ...building() && { draft: draft() } };
  model.act(command);
  render(proposing() ? "Proposed. Advance to follow CI and review." : `${labels[action.value]} recorded.`);
  $("advance").focus();
});
$("advance").onclick = () => attempt(() => { model.advance(); render(); });
$("manual").onclick = () => $("advance").click();
$("jump").onclick = () => attempt(() => {
  const until = nextCheckpoint();
  for (let week = state.current.week; week < until; week++) model.advance();
  render(`Ran through week ${until} without new decisions.`);
});
function attemptConfig() {
  return { seed: state.seed, gameVersion: state.game.version,
    definition: input.definition ?? input.checkpoint?.domains.origin.config.definition ?? gameDefinition(state.game.id), settings: state.settings };
}
$("restart").onclick = () => attempt(() => {
  if (!state.game.policies.includes("human")) throw new Error("This game does not allow human players.");
  const fresh = { ...attemptConfig(), week: state.game.id === "from-zero" ? 0 : Math.min(2, state.game.pacing.weeks - 1) };
  history.replaceState(null, "", `going-viral.html#${encodeURIComponent(JSON.stringify(fresh))}`);
  params.delete("policy");
  start();
});
$("save").onclick = () => attempt(() => {
  const trace = { ...attemptConfig(), policy: state.policy,
    week: state.current.week, elapsedSeconds: Math.floor((performance.now() - started) / 1000), decisions: state.decisions };
  const url = URL.createObjectURL(new Blob([JSON.stringify(trace, null, 2)], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: url, download: `${state.game.id}-${state.seed}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
attempt(start);
