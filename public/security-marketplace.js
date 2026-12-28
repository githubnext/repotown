import { elements } from "./engine/modules/dom.js";
import { enterpriseDesk, marketPolicy } from "./engine/modules/ecosystem/security-marketplace.js";

const h = elements(document);
const $ = id => document.getElementById(id);
const form = /** @type {HTMLFormElement} */ ($("policy"));
const select = /** @type {HTMLSelectElement} */ ($("subject"));
const field = key => /** @type {HTMLInputElement | HTMLSelectElement} */ (form.elements.namedItem(key));
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? 7), days = Number(params.get("days") ?? 30);
const percent = n => `${Math.round(n * 100)}%`;
const number = n => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const roles = { independent: "Independent researchers", professional: "Professional assessors", internal: "Internal engineers",
  bounty: "Bounty participants", consultancy: "Consultants", automated: "Defensive automation" };
let run, policy, view;

function trace() {
  const item = view.cases.find(c => c.id === select.value);
  $("summary").textContent = item ? `${item.repo} · ${item.reports} filed · ${item.cve || item.cveState || "No CVE"}` :
    "No reports yet. Step a day to open the desk.";
  $("trace").replaceChildren(...(item?.trace ?? []).map(row => h("li", {},
    h("time", {}, `Day ${row.day}`), `${row.type} · ${row.actor}`)));
}

function render() {
  view = run.deskView();
  const m = view.metrics, done = m.day === days;
  $("clock").textContent = `Day ${m.day} / ${days}`;
  $("seed").textContent = `Seed ${seed}`;
  for (const key of ["step", "finish"]) $(key).toggleAttribute("disabled", done);
  $("reveal").toggleAttribute("disabled", !done);
  $("hint").hidden = done;
  $("counts").replaceChildren(...[["Reports", m.reports], ["Desk tasks", m.pending],
    ["Awaiting repair", m.backlog], ["Verified", m.verified]].map(([title, value]) =>
    h("div", {}, h("strong", {}, value), title)));
  $("people").textContent = `${m.participants} participants · ${m.effort} shifts · Desk ${percent(m.triageLoad)} busy · Repair ${percent(Math.max(0, m.repairLoad))} busy`;
  $("projects").replaceChildren(...view.projects.map(site => h("div", {}, site.repo,
    h("span", {}, h("i", { style: { width: percent(site.effort / Math.max(1, m.effort)) } })),
    h("small", {}, `${site.effort} shifts · ${percent(site.reputation)} trust`))));
  $("roles").replaceChildren(...view.participation.map(r =>
    h("li", { class: "bar" }, `${roles[r.role]}: ${r.count}`, h("small", {}, `Shifts: ${r.shifts}`))));
  $("paid").textContent = `${m.spent} spent · ${m.committed} due`;
  $("queue").textContent = `${m.duplicates} duplicates · ${m.invalid} invalid · ${m.disputes} disputed · ${m.peakPending} peak desk tasks`;
  $("ledger").replaceChildren(...[...view.centers, view.pool].filter(c => c.funding).map(c =>
    h("p", {}, h("strong", {}, `${c.id} ${c.actual}/${c.funding}`), c === view.pool ? " from sponsors" : "",
      Object.entries(c.costs).filter(([, v]) => v).map(([label, amount]) => ` · ${label} ${amount}`))));
  const previous = select.value;
  select.replaceChildren(...view.cases.map(c => new Option(`${c.id} · ${c.state} · ${c.repo}`, c.id)));
  if (previous) select.value = previous;
  select.hidden = !view.cases.length;
  trace();
}

function start(input, replay = false) {
  const next = marketPolicy(input);
  run = enterpriseDesk(seed, next, days);
  policy = next;
  for (const [key, value] of Object.entries(policy)) field(key).value = String(value);
  if (replay) for (let i = 0; i < days; i++) run.advance();
  $("error").textContent = "";
  $("terms").textContent = `Active: ${policy.program} · ${policy.budget} credits · ${policy.sponsors} upstream sponsors`;
  $("evaluation").replaceChildren();
  $("evaluation").hidden = true;
  $("reveal").hidden = false;
  select.replaceChildren();
  render();
}

function reveal() {
  const { metrics: m, conditions } = run.evaluate();
  const result = $("evaluation");
  result.replaceChildren(h("h2", {}, "Post-run evaluation"),
    h("p", {}, `${m.unseen} undiscovered of ${m.total} · Regressions: ${m.regressions} · Failed retests: ${m.incomplete}`),
    h("p", {}, `${number(m.customerDays)} customer-days exposed. Relative to no repairs, Harbor avoided ${number(m.privateBenefit)} and other enterprises avoided ${number(m.externality)}.`),
    h("p", {}, `Upstream benefits: sponsors ${number(m.sponsorBenefit)} · non-sponsors ${number(m.freeRiderBenefit)} customer-days.`),
    h("p", {}, `${number(m.displaced)} delivery hours displaced · ${number(m.cost)} total economic cost · `,
      m.verified ? `${number(m.costPerRecovery)} per verified recovery` : "No verified recoveries"),
    h("p", {}, `Condition-days: ${m.undiscoveredDays} unseen · ${m.validationDays} in validation · ${m.repairDays} in repair · ${m.deploymentDays} waiting for release · ${m.adoptionDays} waiting for adoption.`),
    h("ul", {}, conditions.map(c => h("li", {}, `Day ${c.day} · ${view.projects[c.project].repo} · ${c.topic} · severity ${c.severity} · `,
      c.case ? h("button", { class: "link", onclick: () => { select.value = c.case; trace(); select.focus(); } }, c.case) : "Undiscovered"))));
  $("reveal").hidden = true;
  result.hidden = false;
  result.focus();
}

function problem(error) {
  $("error").textContent = error.message;
  $("error").scrollIntoView();
}
form.onsubmit = event => {
  event.preventDefault();
  const terms = Object.fromEntries(Object.entries(marketPolicy({})).map(([key, value]) =>
    [key, typeof value === "number" ? Number(field(key).value) : field(key).value]));
  try { start(terms); }
  catch (error) { problem(error); }
};
select.onchange = trace;
$("step").onclick = () => { run.advance(); render(); };
$("finish").onclick = () => {
  for (let i = view.metrics.day; i < days; i++) run.advance();
  render();
};
$("reset").onclick = () => start(policy);
$("reveal").onclick = reveal;
try {
  start(params.has("policy") ? JSON.parse(params.get("policy")) : { program: "hybrid" }, params.has("days"));
} catch (error) {
  problem(error);
  document.querySelector("main").hidden = true;
  for (const key of ["step", "finish", "reset"]) $(key).toggleAttribute("disabled", true);
}
