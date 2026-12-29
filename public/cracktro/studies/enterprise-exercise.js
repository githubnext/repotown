import { enterpriseWorkload, organizations, split } from "./enterprise-workload.js";

/** Gameplay scenarios. The player is an enterprise owner, not an infrastructure operator. */
export const SCENARIOS = {
  commons: { title: "The Enterprise Commons", regime: "adoption", allowance: 1250, billing: 700, misses: 4, floor: .5 },
  ceiling: { title: "The Review Ceiling", regime: "review", capacity: 8, allowance: 1500, billing: 900, misses: 10, floor: .25,
    predict: 8 },
  transfer: { title: "Transfer · An unseen enterprise", regime: "transfer", ramp: true, correlated: true, adoption: .25,
    allowance: 1200, billing: 800, misses: 4, floor: .5 },
};

/** Default plan: everything shared, no budgets beyond the enterprise allowance, no hypothetical policies. */
export function defaultPlan(scenario) {
  const orgs = organizations({ ...SCENARIOS[scenario], ...regimeShape(scenario) });
  return { ownership: "shared", gpu: orgs.map(o => o.id), budgets: Object.fromEntries(orgs.map(o => [o.id, null])),
    reserve: 0, fair: false, cap: false, expansion: 0 };
}

function regimeShape(scenario) {
  return scenario === "transfer" ? { topology: "transfer", orgs: 5, heterogeneity: .9 } : {};
}

/** Translate a plan into authorized console commands. The NPC operator performs any agreed expansion. */
export function planCommands(scenario, plan) {
  const s = SCENARIOS[scenario], orgs = organizations({ ...s, ...regimeShape(scenario) });
  const critical = orgs.find(o => o.critical).id;
  const admin = command => ({ actor: "enterprise-admin", command });
  const out = [admin({ type: "access", group: "gpu-runners", organizations: plan.gpu }),
    admin({ type: "budget", id: "enterprise", scope: "enterprise", target: "acme", limit: s.billing, stop: true })];
  for (const [org, limit] of Object.entries(plan.budgets)) if (limit != null)
    out.push(admin({ type: "budget", id: org, scope: "organization", target: org, limit, stop: true }));
  if (plan.reserve && plan.ownership === "shared")
    out.push(admin({ type: "reservation", reservations: [{ organization: critical, pool: "fleet", slots: plan.reserve }] }));
  if (plan.fair) out.push(admin({ type: "share", shareBy: "organization" }));
  if (plan.cap) out.push(admin({ type: "cap", caps: [{ hardwareClass: "gpu", max: 1 }] }));
  if (plan.expansion) {
    const capacity = 8;
    if (plan.ownership === "shared") out.push({ actor: "central-ops", command: { type: "resize", pool: "fleet", capacity: capacity + plan.expansion } });
    else {
      const base = split(Math.ceil(capacity * 1.25), orgs.map(o => o.weight)), extra = split(plan.expansion, orgs.map(o => o.weight));
      for (const [i, o] of orgs.entries()) out.push(plan.ownership === "org-owned" ?
        { actor: `${o.id}-ops`, command: { type: "tune", pool: `fleet-${o.id}`, settings: { max: 2 * base[i] + extra[i] } } } :
        { actor: "central-ops", command: { type: "resize", pool: `fleet-${o.id}`, capacity: base[i] + extra[i] } });
    }
  }
  return out;
}

export function commonsTrial(scenario, plan, seed, until = 7200) {
  const s = SCENARIOS[scenario];
  const w = enterpriseWorkload({ ...s, ...(plan.ownership !== "shared" && { infrastructure: plan.ownership }),
    ...(plan.fair && { policy: "fair" }), playbooks: true, commands: planCommands(scenario, plan) }, seed);
  for (let t = 1800; t <= until; t += 1800) w.advance(t);
  const state = w.observe();
  return { state, orgs: JSON.parse(state.organizations), view: w.view(), audit: w.desk.audit, grade: grade(scenario, state) };
}

export function grade(scenario, state) {
  const s = SCENARIOS[scenario];
  return [
    { goal: `Critical organization misses at most ${s.misses} deadlines`, met: state.criticalMisses <= s.misses,
      value: state.criticalMisses },
    { goal: `Every organization delivers at least ${s.floor * 100}% of its offered value`, met: state.worst >= s.floor,
      value: state.worst },
    { goal: `Billing plus self-hosted showback stays within ${s.allowance} credits`, met: state.cost <= s.allowance,
      value: state.cost },
  ];
}

const BRIEFS = {
  commons: "09:00 UTC. Four organizations share acme’s runners while agentic workflows spread through the enterprise. " +
    "Payments must merge fixes within 7 minutes. Research is growing and needs GPUs. You own the enterprise, not the fleets: " +
    "central-ops and organization operators run self-hosted capacity.",
  ceiling: "Agents now open far more pull requests than reviewers can read. Platform asks central-ops for more runners.",
  transfer: "A different enterprise: five organizations, a different critical unit and a stronger adoption wave. Same controls.",
};
const clock = s => s == null ? "—" : `${String(9 + Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}`;
const fixed = (x, n = 0) => Number.isFinite(x) ? x.toFixed(n) : "—";

/** The enterprise owner's console. Controls are the administrator plane; operator controls are not offered. */
export function enterpriseCommons(h, seed) {
  const desk = h("article", { "aria-label": "Enterprise administration" });
  function start(scenario) {
    const s = SCENARIOS[scenario], plan = defaultPlan(scenario);
    const orgs = organizations({ ...s, ...regimeShape(scenario) });
    const status = h("p", { role: "status" }), result = h("div");
    const table = (label, columns, rows) => h("div", { class: "scroll" }, h("table", { "aria-label": label },
      h("thead", {}, h("tr", {}, columns.map(c => h("th", { scope: "col" }, c)))),
      h("tbody", {}, rows.map(r => h("tr", {}, r.map(v => h("td", {}, String(v))))))));
    const option = (value, label) => h("option", { value }, label);
    const ownership = h("select", { "aria-label": "Infrastructure ownership" },
      option("shared", "Central shared fleet · one enterprise runner group"),
      option("dedicated", "Central dedicated fleets · a runner group per organization, 25% more runners"),
      option("org-owned", "Organization-owned autoscaling fleets · each organization operates its own"));
    const gpu = orgs.map(o => h("input", { type: "checkbox", checked: true, "aria-label": `${o.id} may use gpu-runners` }));
    const budgets = orgs.map(o => h("input", { type: "number", min: "0", step: "10", placeholder: "none",
      "aria-label": `${o.id} budget` }));
    const reserve = h("select", { "aria-label": "Reserved shared runners" }, [0, 1, 2, 3].map(n => option(String(n), String(n))));
    const fair = h("input", { type: "checkbox", "aria-label": "Organization fair share" });
    const cap = h("input", { type: "checkbox", "aria-label": "One GPU runner per organization" });
    const expansion = h("select", { "aria-label": "Runners requested from central-ops" }, [0, 2, 4, 8].map(n => option(String(n), `+${n}`)));
    const predict = s.predict ? h("select", { "aria-label": "Prediction" }, option("", "Choose"),
      option("yes", `Yes, +${s.predict} runners raise delivered value by at least 10%`), option("no", "No, they do not")) : null;
    const critical = orgs.find(o => o.critical), growing = orgs.find(o => o.growing);
    const hypothetical = h("small", {}, " · Hypothetical, not a GitHub feature");
    const run = h("button", { class: "primary", onclick() {
      if (predict && !predict.value) { status.textContent = "Commit a prediction first."; return; }
      plan.ownership = ownership.value;
      plan.gpu = orgs.filter((_, i) => gpu[i].checked).map(o => o.id);
      for (const [i, o] of orgs.entries()) plan.budgets[o.id] = budgets[i].value === "" ? null : Number(budgets[i].value);
      Object.assign(plan, { reserve: Number(reserve.value), fair: fair.checked, cap: cap.checked, expansion: Number(expansion.value) });
      const trial = commonsTrial(scenario, plan, seed);
      const twin = predict && commonsTrial(scenario, { ...plan, expansion: plan.expansion ? 0 : s.predict }, seed);
      show(trial, twin);
    } }, "Run 09:00–11:00");
    function show({ state, orgs: rows, view, audit, grade: goals }, twin) {
      const lines = goals.map(g => h("li", {}, `${g.met ? "✓" : "✗"} ${g.goal} (${typeof g.value === "number" && g.value < 1 ? fixed(g.value * 100) + "%" : fixed(g.value)})`));
      if (twin) {
        const [base, more] = plan.expansion ? [twin.state, state] : [state, twin.state];
        const raised = more.value >= 1.1 * base.value;
        lines.push(h("li", {}, `${(predict.value === "yes") === raised ? "✓" : "✗"} Prediction: +${plan.expansion || s.predict} runners changed ` +
          `delivered value ${fixed(base.value)} → ${fixed(more.value)} and review queue ${base.reviewQueue} → ${more.reviewQueue}.`));
      }
      const passed = goals.every(g => g.met);
      result.replaceChildren(
        h("h3", {}, passed ? "Objectives met" : "Objectives not met"), h("ul", {}, lines),
        h("p", {}, `${fixed(state.value)} value delivered · ${fixed(state.costPerAccepted, 2)} credits per accepted change · ` +
          `${fixed(state.utilization * 100)}% self-hosted utilization · review queue ${state.reviewQueue} · ${state.rework} reworked.`),
        h("h3", {}, "Organizations"),
        table("Organizations", ["Organization", "Role", "Delivered", "CI late", "Mean wait s", "Delayed by others s", "Billed", "Showback", "Blocked by budget"],
          rows.map(o => [o.id, o.critical ? "critical" : o.growing ? "growing" : "", `${fixed(o.ratio * 100)}%`, o.late, fixed(o.wait),
            fixed(o.interference), fixed(o.billed), fixed(o.charged), o.budgetWaiting])),
        h("h3", {}, "Runner groups and pools"),
        table("Runner pools", ["Pool", "Group", "Kind", "Hardware", "Owner", "Operators", "Utilization"],
          view.pools.map(p => [p.id, p.group ?? "default", p.kind, p.hardwareClass, p.organization ?? "enterprise",
            p.operators.join(", ") || "GitHub", `${fixed(p.utilization * 100)}%`])),
        table("Runner group access", ["Group", "Owner", "Organizations"],
          view.groups.map(g => [g.id, g.owner, g.owner === "enterprise" ? [].concat(g.organizations).join(", ") : g.owner])),
        h("h3", {}, "Budgets"),
        table("Budgets", ["Budget", "Limit", "Spent", "Exhausted", "Forecast exhaustion"],
          view.budgets.map(b => [b.id, fixed(b.limit), fixed(b.spent), clock(b.exhaustedAt), clock(b.forecast)])),
        h("h3", {}, "Who delayed whom"),
        table("Cross-organization contention", ["Waiting", "Running", "Seconds"],
          Object.entries(view.contention).flatMap(([victim, row]) => Object.entries(row).map(([culprit, n]) => [victim, culprit, fixed(n)]))),
        h("h3", {}, "Control-plane audit"),
        table("Audit", ["Clock", "Actor", "Plane", "Command", "Decision", "Reason"],
          audit.filter(r => r.plane !== "author").map(r => [clock(r.at), r.actor, r.plane, r.command + (r.native ? "" : " (hypothetical)"),
            r.decision, r.reason])),
        h("div", { class: "actions" }, h("button", { onclick: () => start(scenario) }, "Try again"),
          scenario === "commons" ? h("button", { onclick: () => start("ceiling") }, "Next · The Review Ceiling") :
            scenario === "ceiling" ? h("button", { onclick: () => start("transfer") }, "Transfer · An unseen enterprise") : null));
      status.textContent = "";
    }
    const field = (label, ...inputs) => h("label", {}, label, " ", ...inputs);
    desk.replaceChildren(h("div", { class: "heading" }, h("h2", {}, s.title)),
      h("p", {}, BRIEFS[scenario]),
      h("p", {}, h("strong", {}, "You are enterprise-admin. "), "Planes: administrator ✓ · workflow author ✗ · self-hosted operator ✗. ",
        `Critical: ${critical.id}${growing ? ` · Growing: ${growing.id}` : ""}. Enterprise billing budget ${s.billing} credits stops hosted usage. ` +
        `Objective: billing plus showback within ${s.allowance} credits.`),
      h("div", { class: "setup actions" },
        field("Infrastructure ownership", ownership),
        h("fieldset", {}, h("legend", {}, "gpu-runners group access"), orgs.map((o, i) => h("label", {}, gpu[i], ` ${o.id}`))),
        h("fieldset", {}, h("legend", {}, "Organization budgets (stop usage)"), orgs.map((o, i) => h("label", {}, `${o.id} `, budgets[i]))),
        h("fieldset", {}, h("legend", {}, "Experimental governance", hypothetical),
          field(`Reserve shared runners for ${critical.id}`, reserve), h("label", {}, fair, " Fair share by organization"),
          h("label", {}, cap, " At most one GPU runner per organization")),
        field("Ask central-ops for more self-hosted runners", expansion),
        predict && field("Prediction", predict), run),
      result, status);
  }
  start("commons");
  return desk;
}
