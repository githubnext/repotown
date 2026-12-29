import { elements, svgElements } from "../../engine/modules/dom.js";
import { dividend } from "../../engine/modules/ownership-analysis.js";
import { runTrial } from "../../studies.js";

const h = elements(document), svg = svgElements(document);
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format;
const money = new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format;
const heading = title => h("div", { class: "heading" }, h("h2", {}, title));
const table = (label, headers, rows) => h("div", { class: "scroll" }, h("table", { "aria-label": label },
  h("thead", {}, h("tr", {}, headers.map(text => h("th", { scope: "col" }, text)))),
  h("tbody", {}, rows.map(row => h("tr", {}, row.map(value => h("td", {}, value)))))));
const section = (title, ...content) => h("details", {}, h("summary", {}, title), ...content);
const select = (name, values, initial, onchange = null) => h("select", { "aria-label": name, onchange },
  values.map(value => h("option", { selected: value === initial }, value)));
const effect = n => h("span", { class: `heat ${n > 0 ? "gain" : n < 0 ? "loss" : ""}` }, money(n));

function costs(arm, path, local) {
  const max = Math.max(1, ...path.concat(local).map(r => r.cost));
  const chart = svg("svg", { viewBox: "0 0 440 156", class: "plot", role: "img",
    "aria-label": `Cumulative cost through month ${path.length}: ${arm} solid, Local dashed` });
  chart.append(svg("path", { class: "axis", d: "M18 24V132H422" }));
  for (const [series, style] of [[local, { class: "axis", "stroke-dasharray": "5 4", "stroke-width": 2 }], [path, { class: "best" }]]) {
    const points = series.map(r => `${18 + 404 * r.month / path.length},${132 - 108 * r.cost / max}`);
    chart.append(svg("polyline", { ...style, points: `18,132 ${points.join(" ")}` }));
  }
  for (const [x, y, text] of [[18, 15, money(max)], [18, 150, "$0"], [340, 150, `Month ${path.length}`]]) {
    const node = svg("text", { x, y, fill: "currentColor" });
    node.textContent = text;
    chart.append(node);
  }
  return h("article", {}, h("h3", {}, "Cumulative ownership cost"), chart,
    h("div", { class: "measure" }, `Solid · ${arm}`, h("b", {}, money(path.at(-1).cost))),
    h("div", { class: "measure" }, "Dashed · Local", h("b", {}, money(local.at(-1).cost))));
}

function ownershipGraph(graph) {
  const repos = [...new Set(graph.map(a => a.repository))];
  if (!repos.length) return h("p", {}, "No remaining installations.");
  const picker = select("Consumer repository", repos, repos[0], update), detail = h("div");
  function update() {
    detail.replaceChildren(...graph.filter(a => a.repository === picker.value).map(a =>
      h("article", {}, h("h3", {}, `${a.repository} · workflow ${a.workflow} · ${a.strategy}`),
        h("p", {}, `${a.team} → ${a.definition} → ${a.dependencies.join(", ")}`),
        h("p", {}, `Owner: ${a.owner} · ${a.consumers} consumers · ${a.version ? `v${a.version}` : "pending"} of v${a.latest}`,
          a.pinned ? " · pinned" : "", a.down ? " · down" : "", a.abandoned ? " · abandoned" : ""),
        `Config: ${a.configuration} · Runs: ${a.execution} · Authority: ${a.authorization}`)));
  }
  update();
  return h("div", {}, h("div", { class: "heading" }, h("h2", {}, "Ownership & dependencies"), picker), detail);
}

function result(arm, selected, local, download) {
  const r = selected.state, a = JSON.parse(r.evidence), b = JSON.parse(local.state.evidence);
  const { first, sustained, differences } = dividend(a.history, b.history);
  const gains = a.teams.map((team, i) => ({ ...team, delta: team.net - b.teams[i].net })).sort((x, y) => x.delta - y.delta);
  return h("section", {},
    h("div", { class: "heading" }, h("h2", {}, `${arm} vs Local · seed ${selected.seed}`),
      download("Download paired evidence", `ownership-${selected.seed}.json`, { selected, local })),
    h("div", { class: "grid" }, costs(arm, a.history, b.history),
      h("article", {}, h("h3", {}, "Discounted benefit vs Local"), effect(differences.at(-1)),
        h("p", {}, `First positive month: ${first ?? "none"} · Stayed positive from: ${sustained ?? "none"}`),
        h("p", {}, `${r.useful} useful outcomes · ${r.replaced} manual replacements · ${r.migrated}/${r.planned} migrations`),
        h("p", {}, `${number(r.localHours)} local hours · ${number(r.platformHours)} of ${number(r.platformCapacity)} platform hours`),
        `${money(r.liability)} outstanding work · ${r.openIncidents} incidents open`)),
    heading("Upgrade & recovery timeline"),
    h("p", { class: "hint" }, "Monthly repairs and adoptions; backlog and skew at close. Peak counts repositories down together. Restored counts resolved faults."),
    table("Upgrade propagation", ["Month", "Repairs", "Adopted", "Skew", "Backlog h", "Platform busy", "Peak", "Repo-hours", "Restored", "Cost", "Local cost"],
      a.history.map((m, i) => [m.month, m.repairs, m.adopted, m.skew, number(m.backlog),
        m.saturation < 0 ? "—" : `${number(100 * m.saturation)}%`, m.blast, number(m.downHours), m.restored, money(m.cost), money(b.history[i].cost)])),
    section("Ledger & version distribution",
      table("Lifecycle costs", ["Category", arm, "Local"], [...new Set([...Object.keys(a.costs), ...Object.keys(b.costs)])]
        .map(k => [k, money(a.costs[k] ?? 0), money(b.costs[k] ?? 0)])),
      h("p", {}, `Outage loss outside ownership cost: ${money(r.loss)} · Peak release defect: ${r.faultBlast} · Peak recoveries: ${r.recoveryPeak}`),
      table("Installed versions", ["Month", "Version: consumers", "Unsupported"],
        a.history.map(m => [m.month, Object.entries(m.versions).map(([v, n]) => `v${v}: ${n}`).join(" · "), m.unsupported]))),
    section("Team gains and losses vs Local",
      h("p", {}, "Undiscounted, after equal shares of platform costs. Includes outage losses."),
      table("Team incidence", ["Team", "Local work h", "Product h", "Net change"], gains.map(t =>
        [t.id, number(t.hours), number(t.product), effect(t.delta)]))),
    ownershipGraph(a.graph));
}

function surface(data, download) {
  const arms = ["Templates", "Reusable", "CAO", "Hybrid"];
  const choices = ["Equivalent greenfield", "Equivalent migration", "Native greenfield", "Native migration",
    ...new Set(data.screen.map(row => row.axis))];
  const menu = select("Break-even panel", choices, choices[0], update), output = h("div");
  function update() {
    const [estimand, start] = menu.value.toLowerCase().split(" ");
    const rows = start ? data.scale.filter(r => r.settings.start === start && r.settings.estimand === estimand) :
      data.screen.filter(r => r.axis === menu.value);
    output.replaceChildren(h("p", { class: "hint" }, start ?
      "Six paired enterprises per cell. One platform seat per 100 repositories, minimum one." :
      "Eight paired 100-repository migrations, equivalent execution at month 24. Other inputs held fixed."),
    table("Paired break-even surface", [start ? "Repositories" : menu.value, "Months", ...arms],
      rows.map(row => [row.x ?? number(row.settings.repositories), row.month, ...arms.map(arm => {
        const { mean, ci95 } = row.results[arm];
        return h("div", {}, effect(mean), h("small", {}, ci95.map(money).join(" to ")));
      })])));
  }
  update();
  return section("Break-even surfaces · archived synthetic panels",
    h("p", {}, "Discounted benefit vs Local, with paired 95% intervals. Positive favors changing ownership."),
    h("div", { class: "actions" }, menu, download("Download panels", "ownership-surface.json", data)), output);
}

export async function ownershipLab(trial, download, replay = false) {
  const c = trial.config;
  const fields = [
    ["strategy", "Strategy", ["Local", "Templates", "Reusable", "CAO", "Hybrid"], c.strategy],
    ["start", "Portfolio", ["greenfield", "migration"], c.start ?? "greenfield"],
    ["estimand", "Execution", ["equivalent", "native"], c.estimand ?? "equivalent"],
    ["eligibility", "Enroll", ["all", "frequent", "standard", "mixed"], c.eligibility ?? "all"],
    ["staff", "Engineers", [0, 1, 2, 3, 4], c.staff ?? 1],
    ["shock", "Runtime shock month", [0, ...Array.from({ length: trial.steps }, (_, i) => i + 1)], c.shock ?? 0],
    ["migrate", "Migration month", Array.from({ length: trial.steps }, (_, i) => i + 1), c.migrate ?? 1],
  ];
  const inputs = fields.map(([key, label, values, value]) => ({ key, label, value, input: select(label, values, value, changed) }));
  const control = key => inputs.find(f => f.key === key).input;
  const status = h("p", { role: "status" }), output = h("div");
  const compare = h("button", { onclick: run }, "Compare with Local");
  function changed() {
    control("migrate").disabled = control("start").value !== "migration";
    output.replaceChildren();
    status.textContent = "";
  }
  async function run() {
    const config = { ...c, trace: true };
    for (const { key, input, value } of inputs) {
      config[key] = typeof value === "number" ? Number(input.value) : input.value;
      input.disabled = true;
    }
    compare.disabled = true;
    status.textContent = "Replaying both portfolios…";
    try {
      const [a, b] = await Promise.all([config, { ...config, strategy: "Local", eligibility: "all" }]
        .map(settings => runTrial({ ...trial, arm: settings.strategy, config: settings })));
      output.replaceChildren(result(config.strategy, a, b, download));
      status.textContent = "";
    } catch (error) { status.textContent = error.message; }
    finally {
      compare.disabled = false;
      for (const { input } of inputs) input.disabled = false;
      control("migrate").disabled = config.start !== "migration";
    }
  }
  changed();
  const { default: panels } = await import("./ownership-surface.json", { with: { type: "json" } });
  const lab = h("section", {}, heading("Ownership lab"),
    h("p", {}, `Synthetic · ${c.repositories ?? 100} repositories · ${trial.steps} months · seed ${trial.seed}. `,
      "Shock 0 means no extra deprecation. Migration starts with installed Local workflows."),
    h("div", { class: "actions" }, inputs.map(({ label, input }) => h("label", {}, label, " ", input)), compare),
    status, output, surface(panels, download),
    h("p", {}, h("a", { href: "?preset=centralization#forecast" }, "Forecast uncertainty"), " · ",
      h("a", { href: "?preset=centralization#optimize" }, "Optimize ownership")));
  if (replay) await run();
  return lab;
}
