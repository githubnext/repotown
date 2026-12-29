import recipe from "./cracktro/studies/security-governor.json" with { type: "json" };
import { exportGovernor, families, governorConfig, operatingRegion, scenarios, securityGovernor } from "./engine/modules/ecosystem/security-governor.js";

const $ = id => document.getElementById(id);
const form = /** @type {HTMLFormElement} */ ($("policy"));
const slider = /** @type {HTMLInputElement} */ ($("day"));
const decision = /** @type {HTMLSelectElement} */ ($("decision"));
const scenario = /** @type {HTMLSelectElement} */ ($("scenario"));
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? 7), days = Number(params.get("days") ?? recipe.steps);
const format = n => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const rates = { admissions: "Reviews admitted", completions: "Changes shipped", developmentQueue: "Awaiting review",
  queue: "Defense queue", reservation: "Reserved credits", utilization: "Runner use %", overhead: "Switching cost", human: "Human work" };
let config, current, open, decisions;

function replay(policy) {
  const model = securityGovernor(seed, policy);
  const path = Array.from({ length: days }, () => {
    const m = model.advance();
    return { ...m, utilization: Math.round(m.saturation * 100), reservation: m.active.reservation };
  });
  return { path, history: model.decisions };
}

function plot(lines, day, height, label) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${days} ${height}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  const ceiling = Math.max(1, ...lines.flatMap(l => l.values));
  function path(d, stroke, dash = "") {
    const line = document.createElementNS(ns, "path");
    line.setAttribute("d", d);
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", `var(--ui-${stroke})`);
    line.setAttribute("stroke-width", "2");
    line.setAttribute("vector-effect", "non-scaling-stroke");
    if (dash) line.setAttribute("stroke-dasharray", dash);
    svg.append(line);
  }
  for (const { values, color, dash } of lines) {
    const d = values.map((v, i) => v < 0 ? "" :
      `${i && values[i - 1] >= 0 ? "L" : "M"}${i + .5},${height - 2 - (height - 4) * v / ceiling}`).join(" ");
    path(d, color, dash);
  }
  path(`M${day - .5},0v${height}`, "fg");
  return svg;
}

function explain() {
  const d = decisions[decision.selectedIndex];
  decision.hidden = !d;
  $("reason").textContent = d ? `${d.authority} · ${d.outcome}${d.shadow ? " (shadow)" : ""} · ${d.reason}. ${d.expected}.` :
    "No intervention recorded by this day.";
  const applied = d?.applied <= slider.valueAsNumber;
  $("effect").textContent = !d?.due || d.shadow ? "" : applied ?
    `Day ${d.applied}: ${d.cost} credits. ${d.result.admissions} admitted, ${d.result.completions} shipped, ${d.result.queue} defense tasks.` :
    `Due day ${d.due}.`;
  $("bom").textContent = d ? JSON.stringify({ scope: d.scope, objective: d.objective, observed: d.observation,
    memory: d.state, previous: d.from, proposed: d.value }, null, 2) : "";
}

function render() {
  const day = slider.valueAsNumber, m = current.path[day - 1], ref = open.path[day - 1];
  const estimate = m.estimate < 0 ? "missing" : format(m.estimate);
  $("clock").textContent = `Day ${day} / ${days} · ${day <= config.warmup ? "warm-up" :
    day <= config.warmup + config.intervention ? "intervention" : "recovery"}`;
  const region = day > 28 ? operatingRegion(m, current.path[day - 29]) : null;
  $("region").textContent = m.debt > m.limit ? "Over budget" : !region ? "Within budget" :
    !region.productive ? "Within budget · low throughput" : region.growing ? "Within budget · debt growing" : "Within budget · productive";
  $("legend").textContent = `Actual ${m.debt} (solid) · estimate ${estimate} (dotted) · budget ${m.limit} (horizontal) · open ${ref.debt} (dashed)`;
  $("trajectory").replaceChildren(plot([
    { values: current.path.map(r => r.limit), color: "muted" },
    { values: open.path.map(r => r.debt), color: "warning", dash: "8 5" },
    { values: current.path.map(r => r.debt), color: "accent" },
    { values: current.path.map(r => r.estimate), color: "fg", dash: "2 4" },
  ], day, 160, $("legend").textContent));
  const runway = m.exhaustion < 0 ? "no crossing projected" : `${format(m.exhaustion)} days to budget at observation`;
  $("risk").textContent = `${m.violations} days over · ${m.excess} excess point-days · ` +
    (m.observation ? `receipt ${m.observation.age} days old${m.observation.stale ? " (stale)" : ""} · ${runway}` : "no retained receipt") +
    (region ? `. Last 28 days: ${format(region.lateRate)} shipped/day, debt change ${region.lateGrowth}.` : "");
  $("stock").textContent = `${m.stock} conditions: ${m.latent} latent, ${m.findings} unresolved, ${m.pending} pending, ` +
    `${m.unverified} awaiting verification or deployment, ${m.residual} residual. ${m.verified} independent recoveries.`;
  $("delivered").textContent = `${m.delivered} / ${ref.delivered} shipped`;
  $("rates").replaceChildren(...Object.entries(rates).map(([key, label]) => {
    const row = document.createElement("div"), counts = document.createElement("small");
    counts.textContent = `${m[key]} / ${ref[key]}`;
    row.append(label, plot([{ values: current.path.map(r => r[key]), color: "accent" },
      { values: open.path.map(r => r[key]), color: "warning", dash: "4 3" }], day, 32, `${label}: ${counts.textContent}`), counts);
    return row;
  }));
  $("resources").textContent = `${m.online} general runners · ${m.admission} auto review cap · ${m.deferred} deferred · ${m.rejected} rejected`;
  $("cost").textContent = `${m.inference} inference credits · ${m.switches} interventions · ${m.interruptions} interruptions · ${format(m.spent)} total cost`;
  const first = current.path[90]?.delivered;
  const eligible = config.scenario === "repeated" && config.shock === 6 && config.limit === 180 && !config.shadow &&
    !config.benign && days === 182 && config.demand === 2 && config.warmup === 28 && config.intervention === 98;
  const recent = m.automated - (current.path[day - 29]?.automated ?? 0);
  const won = !m.violations && m.delivered >= 380 && recent >= 7 && Math.min(first, m.delivered - first) >= 120;
  $("challenge").textContent = !eligible ? "Practice replay" : day < days ? `${m.delivered} / 380 shipped` :
    `${won ? "Won" : "Try again"} · Q1 ${first} · Q2 ${m.delivered - first} · ${recent} recent auto reviews`;
  decisions = current.history.filter(d => d.day <= day).reverse();
  decision.replaceChildren(...decisions.map(d => new Option(`Day ${d.day} · ${d.key} → ${d.value} · ${d.outcome}`)));
  explain();
}

function run(input) {
  const next = governorConfig(input);
  const environment = { ...next };
  if ("fixed" in environment) delete environment.fixed;
  const baseline = replay({ ...environment, controller: "open", shadow: 0, delegated: 0 });
  current = replay(next);
  config = next;
  open = baseline;
  $("title").textContent = `Harbor · seed ${seed} · ${config.controller} vs open`;
  $("error").textContent = "";
  render();
}
form.onsubmit = event => {
  event.preventDefault();
  const input = { ...config };
  for (const [key, value] of new FormData(form)) input[key] = ["controller", "scenario"].includes(key) ? value : Number(value);
  if (input.controller !== "fixed") delete input.fixed;
  try { run(input); } catch (error) { $("error").textContent = error.message; }
};
$("shock").onclick = () => { scenario.value = "surge"; form.requestSubmit(); };
$("earlier").onclick = () => { slider.valueAsNumber -= 7; render(); };
$("later").onclick = () => { slider.valueAsNumber += 7; render(); };
slider.oninput = render;
decision.onchange = explain;
$("export").onclick = () => {
  const link = document.createElement("a");
  link.download = "security-governor.json";
  link.href = URL.createObjectURL(new Blob([JSON.stringify(exportGovernor(config), null, 2)], { type: "application/json" }));
  link.click();
  URL.revokeObjectURL(link.href);
};
try {
  if (!Number.isInteger(days) || days < 1 || days > recipe.steps) throw new Error("Invalid replay length");
  slider.max = slider.value = String(days);
  const controller = /** @type {HTMLSelectElement} */ ($("controller"));
  for (const id of families) controller.add(new Option(id, id));
  for (const id of scenarios) scenario.add(new Option(id, id));
  const input = governorConfig(JSON.parse(params.get("policy") ?? "{}"));
  for (const el of form.elements) {
    if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.value = String(input[el.name]);
  }
  run(input);
} catch (error) { $("error").textContent = error.message; }
