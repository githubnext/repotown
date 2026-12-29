import { elements, svgElements } from "../../engine/modules/dom.js";
import { policies, stresses } from "../../engine/modules/campaign-allocation.js";
import { campaignModels } from "../../engine/modules/campaign-adapters.js";
import { campaignEffects, contributions, portfolioFrontier } from "../../engine/modules/campaign-analysis.js";
import { runTrial } from "../../studies.js";

const h = elements(document);
const svg = svgElements(document);
const format = new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format;
const labels = ["Repo Assist", "Dependabot", "Optimization"];
const table = (title, headers, rows) => h("div", { class: "scroll" }, h("table", { "aria-label": title },
  h("thead", {}, h("tr", {}, headers.map(name => h("th", { scope: "col" }, name)))),
  h("tbody", {}, rows.map(row => h("tr", {}, row.map(x => h("td", {}, typeof x === "number" ? format(x) : x)))))));
const select = (label, options, initial) => h("select", { "aria-label": label }, options.map(value =>
  h("option", { value, selected: String(value) === String(initial) }, String(value))));
const control = input => h("label", {}, `${input.getAttribute("aria-label")} `, input);
const heat = value => h("span", { class: `heat ${value > 0 ? "gain" : value < 0 ? "loss" : ""}` },
  `${value > 0 ? "+" : ""}${format(value)}`);
const bars = (title, values) => {
  const max = Math.max(...values.map(([, v]) => Math.abs(v)), 1);
  return h("article", {}, h("h3", {}, title), values.map(([label, v]) => h("div", {},
    h("div", { class: "measure" }, label, h("b", {}, format(v))),
    h("div", { class: "track" }, h("span", { style: { width: `${100 * Math.abs(v) / max}%` } })))));
};

async function propagation(events) {
  const hits = events.filter(e => e.stage === "degraded" || e.reason === "common failure");
  if (!hits.length) return h("p", {}, "No recorded common shock or degradation.");
  const weeks = [...new Set(hits.map(e => e.week))].map(week => hits.filter(e => e.week === week));
  const affected = rows => new Set(rows.map(e => e.campaign)).size;
  const peak = weeks.sort((a, b) => affected(b) - affected(a) || b.length - a.length)[0];
  const [{ default: graph }, { default: msagl }] = await Promise.all([
    import(new URL("../../engine/vendor/cracktro/graph.js", import.meta.url).href),
    import(new URL("../../engine/vendor/cracktro/msagl.js", import.meta.url).href),
  ]);
  const nodes = new Map(), edges = new Map();
  for (const e of peak) {
    const stack = `Stack: ${e.stack}`;
    nodes.set(stack, { id: stack, w: 180, h: 40 });
    nodes.set(e.campaign, { id: e.campaign, w: 180, h: 40 });
    edges.set(e.campaign, [stack, e.campaign]);
  }
  const layout = graph.layoutSync(msagl, { nodes: [...nodes.values()], edges: [...edges.values()] },
    { algorithm: "layered", direction: "LR", routing: "none", layerSep: 80, nodeSep: 12 });
  const positions = new Map(layout.nodes.map(n => [n.id, n]));
  const top = Math.min(...layout.nodes.map(n => n.y)) - 22;
  const left = Math.min(...layout.nodes.map(n => n.x)) - 92;
  const height = Math.max(...layout.nodes.map(n => n.y)) - top + 22;
  const chart = svg("svg", { width: 460, height, viewBox: `${left} ${top} 460 ${height}`,
    role: "img", "aria-label": "Stacks used by affected campaigns" });
  for (const [a, b] of edges.values()) {
    const from = positions.get(a), to = positions.get(b);
    chart.append(svg("line", { x1: from.x + 90, y1: from.y, x2: to.x - 90, y2: to.y, stroke: "var(--ui-muted)" }));
  }
  for (const { x, y, id } of layout.nodes) {
    const text = svg("text", { x, y: y + 5, "text-anchor": "middle", fill: "var(--ui-fg)" });
    text.textContent = id;
    chart.append(svg("rect", { x: x - 90, y: y - 20, width: 180, height: 40,
      fill: "var(--ui-inset)", stroke: "var(--ui-line)", rx: 6 }), text);
  }
  return h("div", { class: "scroll" }, h("p", {}, `Week ${peak[0].week + 1} · ${peak.length} degradations or suspensions.
    Shared exposure does not prove a common cause.`), chart);
}

async function report(result, reference, cells, curve, download) {
  const { events, path, campaigns, teams } = JSON.parse(result.state.evidence);
  const frontier = portfolioFrontier(cells);
  const metric = select("Interaction outcome", ["value", "clean", "alerts", "credits", "review", "duplicates"], "value");
  const matrix = h("div");
  function decompose() {
    const values = cells.map(r => r[metric.value]), effects = campaignEffects(labels, values);
    matrix.replaceChildren(table("Conditional interaction heatmap", ["Campaign pair", "Alone", "With third campaign"],
      effects.map(e => [`${e.a} × ${e.b}`, ...e.conditional.map(x => heat(x.effect))])),
    table("Contribution decomposition", ["Campaign", "Shapley", "Remove from full", "Cannibalization"],
      contributions(labels, values).map(r => [r.name, r.shapley, r.removal, r.cannibalization])));
  }
  metric.onchange = decompose;
  decompose();
  const decisions = events.filter(e => !["candidate", "started", "orchestrating", "admitted"].includes(e.stage));
  const filter = select("Decision", [...new Set(decisions.map(e => e.stage))], "allocated");
  const list = h("div");
  function inspect() {
    const rows = decisions.filter(e => e.stage === filter.value);
    list.replaceChildren(h("p", {}, `Last ${Math.min(30, rows.length)} of ${rows.length} records`),
      table("Decision evidence", ["Week", "Campaign", "Repository", "Evidence / outcome", "Target"],
        rows.slice(-30).map(e => [e.week + 1, e.campaign ?? e.parents?.map(x => x.campaign).join(", ") ?? "Human",
          e.repo ?? "Control", e.reason || e.outcome || (e.stage === "allocated" ? `${e.demand} opportunities · cap ${e.limit}` : e.worker ?? e.stage),
          e.target ?? e.stack ?? "—"])));
  }
  filter.onchange = inspect;
  inspect();
  const reveal = h("button", { onclick() {
    truth.replaceChildren(table("Evaluator reveal", ["Month", "Observed keys", "Hidden open tasks", "Actual debt", "Alerts"],
      path.map(r => [r.month, r.observed, r.hidden, r.debt, r.alerts])));
  } }, "Reveal hidden demand");
  const truth = h("div", {}, reveal);
  const outcomes = ["value", "clean", "alerts", "incidents", "worstDecile", "credits", "coverage", "unused"];
  return h("section", {}, h("div", { class: "heading" }, h("h3", {}, `Selected vs ${reference.arm}`),
    download("Download evidence", "campaign-portfolio.json", { result, reference, cells, curve })),
  table("Matched policies", ["Allocation", ...outcomes], [reference, result].map(r => [r.arm, ...outcomes.map(k => r.state[k])])),
  h("div", { class: "grid" }, bars("AI credits spent", campaigns.map(c => [c.id, c.credits])),
    bars("Delivered share", campaigns.map(c => [c.id, c.delivered]))),
  table("Resource pressure", ["Month", "Review pipeline", "Peak runner queue", "Platform h", "Suspensions (cumulative)", "Max campaigns failing together"],
    path.map(r => [r.month, r.reviewQueue, r.runnerQueue, r.platformHours, r.suspended, r.blast])),
  h("details", {}, h("summary", {}, "Trace a decision or common failure"), await propagation(events), control(filter), list),
  h("details", {}, h("summary", {}, "Team inequality and evidence gaps"), bars("Team product hours", teams.map(t => [t.id, t.product])), truth),
  h("h3", {}, "What if we removed a campaign?"),
  h("p", { class: "hint" }, "All eight subsets under the selected policy and schedule. Switched-off campaigns rejoin without reserved credits. Signs show changes, not whether they are desirable."),
  control(metric), matrix,
  h("h3", {}, "Counterfactuals and Pareto frontier"),
  table("Coalitions", ["Portfolio", "Value", "Clean", "Alerts", "Incidents", "Bottom decile", "Credits", "Frontier"],
    cells.map((r, i) => [labels.filter((_, j) => i & 2 ** j).join(" + ") || "Human",
      r.value, r.clean, r.alerts, r.incidents, r.worstDecile, r.credits, frontier.includes(r) ? "Yes" : "No"])),
  bars("Marginal value per extra available credit", curve.slice(1).map((r, i) => [
    `${curve[i].budget} → ${r.budget}`, (r.value - curve[i].value) / (r.budget - curve[i].budget)])));
}

export async function campaignLab(trial, download, replay = false) {
  const policy = select("Allocation", policies, trial.config.policy ?? "independent");
  const budget = select("Credits per period", [0, 30, 90, 180, 240, 300, 320, 10000], 90);
  const reserved = select("Review hours held back", [0, 1, 2], 0);
  const stress = select("Shock", ["None", ...Object.keys(stresses)], "None");
  const controls = [policy, budget, reserved, stress];
  const campaigns = labels.map((label, i) => {
    const enabled = select(`${label} status`, ["On", "Off", "Suspend weeks 3–6"], trial.config.mask & 2 ** i ? "On" : "Off");
    const target = select(`${label} scope`, ["Default", "First team", "Exclude first team"], "Default");
    const every = select(`${label} cadence (h)`, [12, 24, 48, 168], 48);
    const offset = select(`${label} offset (h)`, [0, 6, 12, 120], 0);
    const reserve = select(`${label} reserved credits`, [0, 5, 10, 20], 0);
    return { enabled, target, every, offset, reserve };
  });
  const status = h("p", { role: "status" }), output = h("div");
  const run = h("button", { class: "primary", onclick: compare }, "Compare portfolios");
  const inputs = [...controls, ...campaigns.flatMap(c => Object.values(c))];
  function updateReservations() {
    for (const c of campaigns) c.reserve.disabled = c.enabled.value === "Off";
  }
  updateReservations();
  for (const input of inputs) input.onchange = () => {
    updateReservations();
    output.replaceChildren();
    status.textContent = "";
    if (input === stress) {
      const preset = stresses[stress.value];
      budget.value = String(preset?.budget ?? 90);
      for (const option of reserved.options) option.disabled = Number(option.value) > (preset?.review ?? 8);
      if (reserved.selectedOptions[0]?.disabled) reserved.value = "0";
      for (const c of campaigns) {
        c.every.value = String(preset?.every ?? 48);
        c.offset.value = String(preset?.offset ?? 0);
      }
    }
  };
  async function compare() {
    const mask = campaigns.reduce((n, c, i) => c.enabled.value === "Off" ? n : n + 2 ** i, 0);
    const definitions = campaigns.map((c, i) => ({ model: campaignModels[i], reserve: c.reserve.disabled ? 0 : Number(c.reserve.value),
      schedule: { every: Number(c.every.value), offset: Number(c.offset.value) },
      ...(c.enabled.value.startsWith("Suspend") && { suspend: 2, resume: 6 }),
      ...(c.target.value !== "Default" && { [c.target.value === "First team" ? "include" : "exclude"]: [1, 2, 3, 4, 5] }) }));
    const settings = { ...(stress.value !== "None" && { stress: stress.value }), budget: Number(budget.value),
      reservedReview: Number(reserved.value) };
    const attempt = (subset, arm, credits = settings.budget, trace = false) =>
      runTrial({ ...trial, arm, config: { mask: subset, policy: arm, trace, oracle: trial.config.oracle ?? 0,
        settings: JSON.stringify({ ...settings, budget: credits, campaigns: definitions.filter((_, i) => subset & 2 ** i) }) } });
    for (const input of [...inputs, run]) input.disabled = true;
    status.textContent = "Replaying the same enterprise…";
    output.replaceChildren();
    try {
      const result = await attempt(mask, policy.value, settings.budget, true);
      const reference = await attempt(mask, policy.value === "coordinated-local" ? "local" : "independent");
      const cells = [];
      for (let i = 0; i < 8; i++) {
        status.textContent = `Comparing subset ${i + 1} of 8…`;
        cells.push(i === mask ? result.state : (await attempt(i, policy.value)).state);
      }
      const curve = [];
      const floor = definitions.reduce((n, c) => n + c.reserve, 0);
      for (const b of [floor, floor + 90, floor + 180, floor + 320]) {
        const state = (await attempt(mask, policy.value, b)).state;
        curve.push({ budget: state.unused + state.credits, value: state.value });
      }
      output.append(await report(result, reference, cells, curve, download));
      status.textContent = "Matched replay complete. One synthetic enterprise, not a policy recommendation.";
    } catch (error) { status.textContent = error.message; }
    finally {
      for (const input of [...inputs, run]) input.disabled = false;
      updateReservations();
    }
  }
  if (replay) await compare();
  return h("section", {}, h("div", { class: "heading" }, h("h2", {}, "Campaign operations center"),
    h("a", { class: "explore", href: "#security-campaigns" }, "Security operations →")),
    h("p", {}, `Seed ${trial.seed} · ${trial.steps} fiscal months · ${trial.config.oracle ? "Oracle diagnostic only" : "Observable evidence"}`),
    h("p", { class: "hint" }, "Predict which campaign will displace the most human work. Change admission, then compare the same workload with independent dispatch."),
    h("div", { class: "actions" }, controls.map(control)),
    h("div", { class: "grid" }, campaigns.map((c, i) => h("article", {}, h("h3", {}, labels[i]),
      h("div", { class: "actions" }, Object.values(c).map(control))))),
    h("div", { class: "actions" }, run, status), output);
}
