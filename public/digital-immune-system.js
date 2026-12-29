import recipe from "./cracktro/studies/digital-immune-system.json" with { type: "json" };
import { immuneConfig } from "./engine/modules/ecosystem/digital-immune-system.js";

const el = id => document.getElementById(id);
const select = id => /** @type {HTMLSelectElement} */ (el(id));
const main = document.querySelector("main");
const form = /** @type {HTMLFormElement} */ (el("policy"));
const slider = /** @type {HTMLInputElement} */ (el("day"));
const plan = select("plan"), compare = select("compare"), incident = select("case"), repo = select("repo");
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? 7), days = Number(params.get("days") ?? recipe.steps);
const standard = immuneConfig();
const fmt = n => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
let current, baseline, input, worker, cases, decisions;

function node(tag, text) {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}
function svgNode(tag, attrs) {
  const item = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, value] of Object.entries(attrs)) item.setAttribute(k, String(value));
  return item;
}
function chart(id, height, label) {
  const svg = svgNode("svg", { viewBox: `0 0 760 ${height}`, role: "img", "aria-label": label });
  el(id).replaceChildren(svg);
  return svg;
}
function risk(day, a, b) {
  const pair = k => `${fmt(a[k])} / ${fmt(b[k])}`;
  el("debt").textContent = `Debt ${pair("debt")} · ${pair("violations")} days above 180 points (horizontal line).`;
  const svg = chart("trajectory", 120, el("debt").textContent);
  const high = Math.max(180, ...[current, baseline].flatMap(run => run.path.slice(0, day).map(r => r.debt)));
  const y = n => 112 - 104 * n / high;
  svg.append(svgNode("path", { d: `M0 ${y(180)}H760`, stroke: "var(--ui-muted)", "stroke-dasharray": "2 4" }));
  for (const [run, tone, dash] of [[current, "accent", "none"], [baseline, "warning", "7 4"]]) {
    const points = run.path.slice(0, day).map((r, i) => `${760 * (i + 1) / days},${y(r.debt)}`);
    svg.append(svgNode("polyline", { points: `0,112 ${points.join(" ")}`, fill: "none",
      stroke: `var(--ui-${tone})`, "stroke-width": 2.5, "stroke-dasharray": dash }));
  }
  const counts = { delivered: "Shipped", introduced: "Introduced", discoveries: "Alerts", prevented: "Prevented" };
  el("counts").replaceChildren(...Object.entries(counts).map(([key, label]) => {
    const group = document.createElement("div");
    group.append(node("small", label), node("strong", pair(key)));
    return group;
  }));
  const hazard = [a, b].map(r => r.hazard < 0 ? "—" : fmt(r.hazard)).join(" / ");
  el("burden").textContent = `Repeats per 100 relevant changes: ${hazard}. Prevention is gross; ${pair("harmful")} problems caused by advice. Learning cost ${pair("learningCost")} · ${pair("learningQueue")} tasks waiting.`;
}

function history() {
  const entries = current.timeline.filter(e => e.day <= slider.valueAsNumber && (!repo.value || e.repo === repo.value));
  const count = type => entries.filter(e => e.type === type).length;
  el("balance").textContent = `${count("adopted")} adopted · ${count("lost")} lost · ${count("departed")} departures`;
  el("history").replaceChildren(...entries.reverse().map(e => {
    const detail = e.reason ?? (e.type === "decay" ? `${Math.round(e.retention * 100)}% strength` :
      e.to ? `to ${e.to}` : e.from ? `from ${e.from}` : e.practice ?? e.successor ?? e.source);
    return node("li", [`Day ${e.day}`, e.repo, e.owner, e.type, e.cue, detail].filter(Boolean).join(" · "));
  }));
  el("history").scrollTop = 0;
}
function network(day, r) {
  const sites = current.graph.map(s => s.repo);
  const events = current.timeline.filter(e => e.day <= day);
  const y = name => sites.indexOf(name) * 42 + 25;
  const x = at => 160 + at / days * 585;
  el("flow").textContent = `${r.received} received · ${r.understood} understood · ${r.adopted} adopted · ${r.retained} retained`;
  const svg = chart("network", sites.length * 42 + 12, `Repository history through day ${day}. ${el("flow").textContent}`);
  for (const name of sites) {
    const text = svgNode("text", { x: 10, y: y(name) + 5, fill: "var(--ui-fg)", "font-size": 14 });
    text.textContent = name;
    svg.append(text, svgNode("path", { d: `M160 ${y(name)}H745`, stroke: "var(--ui-line)" }));
  }
  const indexed = new Map(events.map(e => [e.id, e]));
  for (const e of events) {
    const sent = indexed.get(e.parents[0]);
    if (e.type !== "received" || !sent || e.repo === e.from) continue;
    svg.append(svgNode("path", { d: `M${x(sent.day)} ${y(e.from)}L${x(e.day)} ${y(e.repo)}`,
      stroke: "var(--ui-muted)", "stroke-dasharray": "3 3" }));
  }
  for (const e of events) {
    const offset = { observed: -9, received: -4, adopted: 2, decay: 9, lost: 12 }[e.type];
    if (offset == null) continue;
    const color = e.type === "lost" ? "var(--ui-warning)" : e.type === "adopted" ? "var(--ui-accent)" : "var(--ui-fg)";
    const d = { lost: "M-3 -3L3 3M-3 3L3 -3", decay: "M0 -3L3 0L0 3L-3 0Z", received: "M-4 -4L0 0V-4M0 0H-4" }[e.type];
    const mark = svgNode(d ? "path" : "circle", { transform: `translate(${x(e.day)} ${y(e.repo) + offset})`,
      ...d ? { d } : { r: 3 }, stroke: color, "stroke-width": 1.4, fill: e.type === "adopted" ? color : "var(--ui-inset)" });
    const title = svgNode("title", {});
    title.textContent = `Day ${e.day} · ${e.repo} · ${e.type} · ${e.cue}`;
    mark.append(title);
    svg.append(mark);
  }
  history();
}

function investigate() {
  const row = cases[incident.selectedIndex], list = el("evidence");
  list.replaceChildren();
  if (!row) return list.append(node("dd", "No similar report was on file before a review yet."));
  const a = row.applied, previous = current.receipts.find(r => r.issue === row.previous);
  const before = current.timeline.filter(e => e.day <= row.reviewed && e.cue === row.cue);
  const losses = new Set(before.filter(e => e.type === "lost").map(e => e.adoptionId));
  const available = before.filter(e => e.type === "adopted" && e.repo === row.repo && !losses.has(e.id));
  const source = a?.issue ?? available.at(-1)?.issue ?? previous.issue;
  const history = before.filter(e => e.issue === source);
  const last = type => history.findLast(e => e.type === type && e.repo === row.repo);
  const author = history.find(e => e.type === "extracted");
  const validation = history.find(e => e.type === "validated");
  const receipt = last("received"), adopted = a ? history.find(e => e.id === a.id) : last("adopted");
  const lost = history.find(e => e.type === "lost" && e.adoptionId === adopted?.id);
  const line = (label, text) => list.append(node("dt", label), node("dd", text));
  line(`Review · day ${row.reviewed}`, `${row.actor} · ${row.repo} · ${row.component}`);
  line("Earlier indication", `Day ${previous.day} · ${previous.repo} · ${previous.component} · ${previous.issue}`);
  line("Who proposed a response?", author ? `Day ${author.day} · ${author.owner} proposed ${author.practice} at ${author.repo} (${source}).` :
    "No extracted lesson on file for the earlier report.");
  line("Did it reach this repository?", [receipt && `Received day ${receipt.day}`, last("understood") && "understood",
    adopted && `adopted day ${adopted.day}`, lost && `lost day ${lost.day}: ${lost.reason}`].filter(Boolean).join(" · ") ||
    "No receipt by review time.");
  line("Practice at review", a ? `${a.kind} · ${a.practice} · ${a.owner} · ${a.age} days old${a.control ? ` · v${a.version}` : ""}` :
    available.length ? `${available.map(e => `${e.kind} · ${e.practice} (${e.owner})`).join("; ")} on file, none applied.` :
      "No matching practice on file.");
  if (adopted) line("Scope and evidence", [adopted.component, adopted.broad ? "generalized" : "component-specific",
    validation?.procedure, `${fmt(100 * adopted.confidence)}% confidence at adoption`].filter(Boolean).join(" · "));
  line("What could explain the repeat?", !a ? available.length ? "Guidance existed but did not apply to this reviewer." :
    lost ? `Previous guidance was lost: ${lost.reason}.` :
    !receipt ? "No record of transmission." : !adopted ? "Receipt did not lead to adoption in time." :
      "Adoption did not ensure local applicability." : a.drift ? "The installed version lagged behind its maintainer." :
      adopted && !adopted.broad && adopted.component !== row.component ? "The practice was developed for a different component." :
        a.rules > 1 ? "Several rules competed for attention." : row.flagged ? "Review cleared a flag; the signal returned." :
        "The practice may not fit this component. A new alert can also be mistaken.");
}
function decision() {
  const d = decisions[select("decision").selectedIndex];
  el("bom").textContent = d ? JSON.stringify({ authority: d.authority, reason: d.reason, outcome: d.outcome,
    due: d.due, credits: d.cost, observed: d.observation, ...d.applied <= slider.valueAsNumber && { result: d.result } }, null, 2) :
    "No learning order yet.";
}
function render() {
  const day = slider.valueAsNumber, r = current.path[day - 1];
  el("clock").textContent = `Day ${day} / ${days}`;
  risk(day, r, baseline.path[day - 1]);
  network(day, r);
  cases = current.receipts.filter(e => e.previous && e.day <= day).reverse();
  incident.replaceChildren(...cases.map(e => new Option(`Day ${e.day} · ${e.repo} · ${e.cue} · ${e.issue}`)));
  const example = cases.findIndex(e => e.applied?.drift);
  if (example >= 0) incident.selectedIndex = example;
  investigate();
  decisions = current.decisions.filter(e => e.day <= day).reverse();
  select("decision").replaceChildren(...decisions.map(d => new Option(`Day ${d.day} · ${d.value} units · ${d.outcome}`)));
  decision();
  const first = current.path[Math.min(day, 365) - 1].delivered;
  const peak = Math.max(...current.path.slice(0, day).map(s => s.debt));
  const won = first >= 700 && r.delivered - first >= 700 && peak <= 500 && r.retained >= 15 && r.departed > 0;
  const label = seed !== 7 || days !== 730 || input.turnover < 15 || input.heldOut || input.growth || input.adoption ||
    ["halfLife", "transfer", "accuracy", "novelty", "dependencies"].some(key => input[key] !== standard[key]) ?
    "Practice" : day < days ? "In progress" : won ? "Won" : "Try again";
  el("challenge").textContent = `${label} · ${first} + ${r.delivered - first} shipped · peak ${peak} · ${r.retained} retained · ${r.departed} departures`;
}
function fail(message) {
  el("status").textContent = "";
  el("error").textContent = message;
  worker?.terminate();
}
function replay() {
  worker?.terminate();
  main.hidden = true;
  el("status").textContent = "Replaying two synthetic enterprises…";
  el("error").textContent = "";
  const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, Number(value)]));
  input = { ...input, ...values, controller: "fixed", ...recipe.arms[plan.value] };
  const reference = { controller: "fixed", ...recipe.arms[compare.value] };
  const label = `${plan.value} (solid) / ${compare.value} (dashed)`;
  const run = new Worker("./digital-immune-worker.js", { type: "module" });
  worker = run;
  run.onerror = e => { if (worker === run) fail(e.message); };
  run.onmessage = ({ data }) => {
    if (worker !== run) return;
    run.terminate();
    if (data.error) return fail(data.error);
    ({ current, baseline } = data);
    repo.replaceChildren(new Option("All repositories", ""), ...current.graph.map(s => new Option(s.repo, s.repo)));
    el("status").textContent = "";
    el("title").textContent = `Synthetic enterprise · seed ${seed}`;
    el("legend").textContent = label;
    main.hidden = false;
    slider.valueAsNumber = days;
    render();
  };
  run.postMessage({ seed, days, input, reference });
}
try {
  input = immuneConfig(JSON.parse(params.get("policy") ?? "{}"));
  for (const name of Object.keys(recipe.arms)) {
    plan.add(new Option(name, name));
    compare.add(new Option(name, name));
  }
  const selected = Object.entries(recipe.arms).find(([, config]) =>
    config.policy === input.policy && immuneConfig(config).controller === input.controller);
  if (!selected) throw new Error("Select a registered learning plan and controller.");
  plan.value = selected[0];
  compare.value = plan.value === "None" ? "Validated" : "None";
  for (const field of form.elements) {
    if ((field instanceof HTMLInputElement || field instanceof HTMLSelectElement) && field.name)
      field.value = String(input[field.name]);
  }
  slider.max = String(days);
  form.onsubmit = e => { e.preventDefault(); replay(); };
  slider.oninput = render;
  el("earlier").onclick = () => { slider.valueAsNumber -= 91; render(); };
  el("later").onclick = () => { slider.valueAsNumber += 91; render(); };
  incident.onchange = investigate;
  repo.onchange = history;
  select("decision").onchange = decision;
  replay();
} catch (error) { fail(error.message); }
