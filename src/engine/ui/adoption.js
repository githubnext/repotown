import manifest from "./adoption.json" with { type: "json" };
import { openReports } from "../minimap.js";
import { available, productWork, projectProgress, selectChoices } from "./community.js";

export const ADOPTION = `${manifest.id}:overview`;
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const percent = value => `${number.format(value * 100)}%`;
const priorities = { balanced: "Balance growth and retention", features: "Prioritize requested features", reliability: "Prioritize reliability" };
const cadence = { rapid: "Release daily", conservative: "Release weekly" };
const guidance = {
  onboarding: "Help new users discover the product and finish their trial.",
  documentation: "Help people find the product and learn to use it without filing an issue.",
  support: "Reduce support requests and duplicate reports.",
  infrastructure: "Increase capacity by 50%. More capacity also costs more to operate.",
  balanced: "Let the current playbooks rank work without a product priority bonus.",
  features: "Give requested features more weight when more users need them.",
  reliability: "Give bug fixes and compatibility work more weight than new features.",
  rapid: "Offer releases daily when changes are ready.",
  conservative: "Bundle ready changes into weekly releases.",
};

const css = `
.ccity-dashboard.ccity-adoption{background:var(--_cc-bg);overflow-wrap:anywhere}
.ccity-dashboard.ccity-adoption:not([data-collapsed],[data-full-size]){width:min(414px,calc(100% - 20px))}
.ccity-adoption .ccity-dashboard-toggle{font:700 16px var(--display,var(--sans,system-ui));color:inherit;letter-spacing:normal;text-transform:none}
.ccity-adoption-view [hidden],.ccity-adoption-view[data-view=Decisions]~.ccity-dashboard-grid,
.ccity-adoption-view[data-view=Users]~.ccity-dashboard-grid>[data-panel^=demand-],
.ccity-adoption-view[data-view=Demand]~.ccity-dashboard-grid>[data-panel]:not([data-panel^=demand-]){display:none}
.ccity-adoption :is(th,td){padding:4px;white-space:normal}
.ccity-adoption .ccity-dashboard-table{max-height:none}
.ccity-adoption-view p{margin:6px 0}
.ccity-adoption-view h3{font:700 14px/1.5 var(--sans,system-ui)}
.ccity-adoption-view nav{display:flex;gap:5px;margin:2px 0 8px}
.ccity-adoption-view button{flex:1;min-width:0;min-height:30px;padding:4px;border-radius:6px;font-weight:600}
.ccity-adoption-view button[aria-pressed=true]{background:color-mix(in srgb,var(--_cc-accent) 12%,var(--_cc-bg));text-decoration:underline;text-underline-offset:3px}
.ccity-adoption-view dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:6px 0}
.ccity-adoption-view dl div{padding:6px 8px;border:1px solid var(--_cc-line);border-radius:6px}
.ccity-adoption-view dd{margin:0;font:700 16px/1.5 var(--mono,monospace)}
.ccity-adoption-view .ccity-dashboard-filters label{color:inherit;letter-spacing:normal;text-transform:none;font:600 12px var(--sans,system-ui)}
.ccity-adoption-view select{min-width:0;min-height:30px}
.ccity-adoption-view .ccity-dashboard-filters label:last-child{flex-basis:215px}
.ccity-adoption-view article button{width:100%}
.ccity-adoption-view article{margin:8px 0}
`;

export function adoptionPanel(h, host) {
  const nav = h("nav", { "aria-label": "Product adoption views" });
  const summary = h("div"), details = h("div"), status = h("p", { role: "status" }), progress = h("div");
  const select = name => h("select", { "aria-label": name, onchange() { status.textContent = ""; refresh(); } });
  const resident = select("Resident"), action = select("Decision"), report = select("Open user work");
  for (const [label, group] of [["Resident work", productWork], ["Product priority", priorities], ["Release cadence", cadence]]) {
    if (host.production && group === cadence) continue;
    action.append(h("optgroup", { label }, Object.entries(group).map(([value, title]) => h("option", { value }, title))));
  }
  const filters = (...inputs) => h("div", { class: "ccity-dashboard-filters" },
    inputs.map(input => h("label", {}, input.getAttribute("aria-label"), input)));
  const apply = h("button", { type: "button", onclick() {
    try {
      host.product(action.value, resident.value);
      status.textContent = productWork[action.value] ? "" : `Applied: ${action.selectedOptions[0].textContent}`;
      refresh();
    } catch (error) { status.textContent = error.message; }
  } });
  const hint = h("p");
  const controls = h("article", {}, filters(resident, action), hint, apply);
  const inspect = h("button", { type: "button", onclick() {
    if (host.model().byId.get(report.value)?.state === "open") host.inspect(report.value);
    else { refresh(); status.textContent = "This item is no longer open."; }
  } }, "Inspect in town");
  const demand = h("article", {}, filters(report), inspect);
  const el = h("section", { class: "ccity-adoption-view", "aria-label": "Product adoption", "data-view": "Users" },
    h("style", {}, css), nav, summary, details, demand, controls, status, progress);
  for (const name of ["Users", "Demand", "Decisions"]) {
    const button = h("button", { type: "button", "aria-pressed": String(name === el.dataset.view), onclick() {
      el.dataset.view = name;
      for (const item of nav.children) item.setAttribute("aria-pressed", String(item === button));
      status.textContent = "";
      refresh();
    } }, name);
    nav.append(button);
  }
  const stats = items => h("dl", {}, items.map(([label, value]) =>
    h("div", {}, h("dt", {}, label), h("dd", {}, typeof value === "number" ? number.format(value) : value))));
  function refresh() {
    const state = host.sample();
    const view = el.dataset.view;
    demand.hidden = !state || view !== "Demand";
    progress.hidden = !state || view !== "Decisions";
    controls.hidden = progress.hidden || !host.community.canEdit();
    if (!state) {
      summary.textContent = "Assign a resident a playbook to start tracking adoption.";
      details.replaceChildren();
      return;
    }
    const { metrics: m, priority, cadenceDays } = state;
    summary.replaceChildren(stats([["Active users", m.active], ["Retention", percent(m.retention)], ["Satisfaction", percent(m.satisfaction)]]));
    if (view === "Users") {
      details.replaceChildren(h("p", {}, `${number.format(m.population)} people · ${percent(m.saturation)} reached`),
        h("p", {}, `Since launch: ${number.format(m.acquired)} acquired · ${number.format(m.activated)} activated · ${number.format(m.churned)} churned`));
    } else if (view === "Demand") {
      const items = openReports(state, host.model());
      details.replaceChildren(h("h3", {}, "Maintenance pressure"),
        stats([["Capacity needed", percent(m.pressure)], ["Unmet today", m.unmet], ["Failures to date", m.failures]]),
        h("p", {}, "Pressure estimates two hours per open, non-duplicate report against daily team capacity."),
        h("p", {}, `Reports: ${m.reports} · Duplicates: ${m.duplicates} · Pull requests: ${m.contributions}`));
      selectChoices(h, report, items.map(item => [item.id,
        `${item.kind === "pull" ? "PR" : "Issue"}${item.ref ? ` ${item.ref}` : ""} · ${item.title} · ${item.owner}`]));
      inspect.disabled = !items.length;
      inspect.textContent = items.length ? "Inspect in town" : "No open user work";
    } else {
      const { actors, projects } = host.community.sample();
      const release = host.production ? "Releases follow production deployments" : cadenceDays === 1 ? "Release daily" : `Release every ${cadenceDays} days`;
      details.replaceChildren(h("h3", {}, "Product policy"),
        h("p", {}, `${priorities[priority]} · ${release}`),
        stats([["Onboarding", `${m.onboarding}%`], ["Documentation", `${m.documentation}%`], ["Support", `${m.support}%`]]),
        h("p", {}, `Infrastructure: ${number.format(m.workload)} load / ${number.format(m.capacity)} capacity`),
        h("p", {}, `Completed investments: ${number.format(m.invested / 3600)} resident hours`));
      progress.replaceChildren(...projects.filter(j => productWork[j.action]).map(j => h("p", {}, projectProgress(j))));
      if (controls.hidden) return;
      selectChoices(h, resident, actors.filter(a => a.employed && available(a)).map(a => [a.id, a.id]));
      const choice = action.value, work = productWork[choice];
      hint.textContent = guidance[choice];
      const busy = projects.some(j => j.owner === resident.value || j.recipient === resident.value);
      const capped = choice === "infrastructure" ? m.capacity >= 1e9 : m[choice] >= 100;
      const current = choice === priority || choice === "rapid" && cadenceDays === 1 || choice === "conservative" && cadenceDays === 7;
      const reason = !resident.value ? "No available resident" : current ? "Current policy" :
        work && capped ? "Already at maximum" : work && busy ? "Resident already investing" : "";
      apply.disabled = !!reason;
      apply.textContent = reason || (work ? "Start work · 2 resident hours" : "Apply policy");
    }
  }
  refresh();
  return { el, refresh };
}
