import recipe from "./cracktro/studies/agent-arms-race.json" with { type: "json" };
import { agentArmsRace, racePolicy } from "./engine/modules/ecosystem/agent-arms-race.js";
import { traceProvenance } from "./engine/modules/provenance.js";
import { concentration } from "./engine/modules/technology.js";

const $ = id => document.getElementById(id);
const form = /** @type {HTMLFormElement} */ ($("policy"));
const preset = /** @type {HTMLSelectElement} */ ($("preset"));
const session = /** @type {HTMLSelectElement} */ ($("session"));
const slider = /** @type {HTMLInputElement} */ ($("day"));
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? 7), days = Number(params.get("days") ?? recipe.steps);
const metrics = { delivered: "Changes shipped", stock: "Actual conditions", perceived: "Confirmed cases",
  queue: "Defense queue", verified: "Verified recoveries", saturation: "Runner utilization" };
const number = n => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
let config, current, previous, events;
function simulate(policy, name) {
  const run = agentArmsRace(seed, policy);
  const path = Array.from({ length: days }, () => run.advance());
  return { name, path, events: run.events() };
}
function populate(input) {
  config = racePolicy(input);
  for (const el of form.querySelectorAll("input,select")) {
    if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) {
      if (el.name) el.value = String(config[el.name]);
    }
  }
  form.querySelector("input[name=reserve]").setAttribute("max", String(config.gpu));
}
function lineage() {
  const id = Number(session.value);
  const bills = events.map(e => e.dependencies).filter(b => b?.model);
  const selected = events.find(e => e.id === id)?.dependencies;
  $("concentration").textContent = bills.length && selected?.model ?
    `Shared ancestry among ${bills.length} automated sessions · ` + ["model", "harness", "infrastructure"]
      .map(k => `${k}: ${bills.filter(b => b[k] === selected[k]).length} matches (HHI ${concentration(bills, b => b[k]).hhi.toFixed(2)})`)
      .join(" · ") : "";
  const rows = id ? traceProvenance(events, id) : [];
  const downstream = id ? traceProvenance(events, id, "forward").slice(1) : [];
  $("trace").replaceChildren(...[...rows, ...downstream].map(e => {
    const li = document.createElement("li");
    li.textContent = `Day ${e.day} · ${e.actor} → ${e.type} · ${e.subject}`;
    return li;
  }));
  $("bom").textContent = JSON.stringify([...rows, ...downstream], null, 2);
}
function render() {
  const day = slider.valueAsNumber, m = current.path[day - 1], ref = previous.path[day - 1];
  $("clock").textContent = `Day ${day} / ${days}`;
  $("tracks").replaceChildren(...Object.entries(metrics).map(([key, label]) => {
    const row = document.createElement("div"), strip = document.createElement("span"), values = document.createElement("small");
    const max = key === "saturation" ? 1 : Math.max(1, ...[...current.path, ...previous.path].map(r => r[key]));
    strip.className = "strip";
    current.path.forEach((r, i) => {
      const bar = document.createElement("i");
      bar.style.setProperty("--value", `${100 * r[key] / max}%`);
      bar.style.setProperty("--reference", `${100 * previous.path[i][key] / max}%`);
      if (i + 1 === day) bar.setAttribute("aria-current", "true");
      strip.append(bar);
    });
    const format = n => key === "saturation" ? `${Math.round(n * 100)}%` : number(n);
    values.textContent = `${format(m[key])} / ${format(ref[key])}`;
    row.append(label, strip, values);
    return row;
  }));
  $("balance").textContent = `${m.introduced} introduced − ${m.eliminated} eliminated = ${m.stock} open. ` +
    `${m.unseen} undiscovered, including ${m.old} at least four weeks old.`;
  $("waiting").textContent = `${m.developmentQueue} awaiting review · ${m.deploymentQueue} awaiting release · ${m.repairWait} cumulative repair wait-days`;
  $("spend").textContent = `${number(m.inference)} inference credits · ${number(m.compute)} compute units · ${m.human} human work units`;
  $("dependencies").textContent = `Of ${m.checks} checks, ${m.shared} reused the repair agent’s assumptions and ${m.sharedPool} used the same runner pool.`;
  events = current.events.filter(e => e.day <= day);
  const sessions = events.filter(e => e.produced).reverse();
  session.replaceChildren(...sessions.map(e => new Option(`Day ${e.day} · ${e.type} · ${e.session}`, e.id)));
  session.value = String((sessions.find(e => e.type === "verify") ?? sessions[0])?.id ?? "");
  lineage();
}
function replay(policy, name) {
  const next = simulate(policy, name);
  previous = current ?? simulate(recipe.arms.Human, "Human");
  current = next;
  $("title").textContent = `Harbor · Seed ${seed}`;
  $("active").textContent = current.name;
  $("baseline").textContent = previous.name;
  $("error").textContent = "";
  render();
}
let attempt;
preset.onchange = () => populate(recipe.arms[preset.value] ?? attempt);
slider.oninput = render;
session.onchange = lineage;
function move(delta) {
  slider.valueAsNumber += delta;
  render();
}
$("earlier").onclick = () => move(-7);
$("later").onclick = () => move(7);
form.onsubmit = event => {
  event.preventDefault();
  try {
    const input = { ...config };
    for (const [key, value] of new FormData(form)) input[key] = key === "pressure" ? value : Number(value);
    const name = JSON.stringify(input) === JSON.stringify(config) ? preset.value : "Custom";
    replay(input, name);
  } catch (error) { $("error").textContent = error.message; }
};
try {
  if (!Number.isInteger(days) || days < 1 || days > recipe.steps) throw new Error("Invalid replay length");
  slider.max = slider.value = String(days);
  const input = JSON.parse(params.get("policy") ?? "null") ?? recipe.arms.Symmetric;
  attempt = input;
  const selected = Object.keys(recipe.arms).find(k => JSON.stringify(recipe.arms[k]) === JSON.stringify(input));
  for (const name of Object.keys(recipe.arms)) preset.add(new Option(name, name));
  if (!selected) preset.add(new Option("Study attempt", "Study attempt"));
  preset.value = selected ?? "Study attempt";
  populate(input);
  replay(config, preset.value);
} catch (error) { $("error").textContent = error.message; }
