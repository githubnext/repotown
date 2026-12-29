import { invisibleReplay } from "./engine/modules/ecosystem/invisible-enterprise.js";

const $ = id => document.getElementById(id);
const form = /** @type {HTMLFormElement} */ ($("policy"));
const day = /** @type {HTMLInputElement} */ ($("day"));
const report = /** @type {HTMLSelectElement} */ ($("decision"));
const claim = /** @type {HTMLSelectElement} */ ($("claim"));
const commit = /** @type {HTMLButtonElement} */ ($("commit"));
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? 7), horizon = Number(params.get("days") ?? 182);
const fmt = n => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const limit = 26;
let run, policy, frame, previous;

function trace() {
  const chosen = Number(report.value), { events, episodes } = frame;
  const byId = new Map(events.map(e => [e.id, e]));
  const item = byId.get(chosen);
  const count = events.filter(e => e.type === "report" && e.subject === item?.subject).length;
  const names = {
    audit: e => `Buy ${e.workload} audit draws`,
    report: e => `${e.source} · ${e.subject}`,
    intake: e => `Collect ${e.workload} reports`,
    assessment: e => e.estimate < 0 ? `${e.source}: no point estimate` :
      `${e.source === "bounds" ? "Upper bound" : e.source}: ${fmt(e.estimate)}`,
    decision: e => e.accepted ? "Escalate" : "Hold",
    repair: e => `Attempt repair of ${e.subject}`,
  };
  $("context").textContent = item ?
    `${item.repo} · ${item.source} · Delivery lag: ${item.latency} d · ${count} linked report${count === 1 ? "" : "s"} for this case.` :
    "No retained report contributed to this decision. Missing evidence does not rule out debt.";
  const edges = episodes.flat().filter(edge => {
    if (edge.to === "report") return edge.target === chosen;
    if (edge.from === "report") return edge.source === chosen;
    if (edge.from === "intake") return byId.get(edge.source).materials.includes(chosen);
    return true;
  });
  $("trace").replaceChildren(...edges.map(({ source, target }) => {
    const from = byId.get(source), to = byId.get(target);
    const li = document.createElement("li");
    li.textContent = `Day ${from.at} · ${names[from.type](from)} → ${to.at === from.at ? "" : `Day ${to.at} · `}${names[to.type](to)}`;
    return li;
  }));
}

function tracks(history) {
  const reference = previous?.view(frame.day).history;
  const rows = { alerts: "Distinct cases", audits: "Audits purchased", attempts: "Repair attempts" };
  $("tracks").replaceChildren(...Object.entries(rows).map(([key, label]) => {
    const row = document.createElement("div"), strip = document.createElement("span"), values = document.createElement("small");
    const high = Math.max(1, ...history.map(r => r[key]), ...(reference ?? []).map(r => r[key]));
    strip.className = reference ? "strip" : "strip solo";
    history.forEach((r, i) => {
      const bar = document.createElement("i");
      bar.style.setProperty("--value", `${100 * r[key] / high}%`);
      if (reference) bar.style.setProperty("--reference", `${100 * reference[i][key] / high}%`);
      bar.title = `Day ${i + 1}: ${r[key]}${reference ? ` / ${reference[i][key]}` : ""}`;
      strip.append(bar);
    });
    values.textContent = `${history.at(-1)[key]}${reference ? ` / ${reference.at(-1)[key]}` : ""}`;
    row.append(label, strip, values);
    return row;
  }));
  $("legend").textContent = reference ? "Bars: current policy / orange marks: previous policy on this seed." : "Daily counts through the selected day. Each row has its own scale.";
}

function render() {
  frame = run.view(day.valueAsNumber);
  const { events, history, grade } = frame, today = history.at(-1);
  const assessment = frame.summary;
  const reports = events.filter(e => e.type === "report").reverse();
  $("clock").textContent = `Day ${frame.day} / ${horizon}`;
  $("title").textContent = `Enterprise telemetry · Seed ${seed}`;
  const basis = { upper: "Upper bound", mean: "Point estimate", alerts: `Alerts (≥ ${Math.ceil(limit / 4)})` };
  $("verdict").textContent = `${basis[policy.governance]} → ${today.decision ? "Escalate" : "Hold"}`;
  const estimate = assessment.estimate < 0 ? "No point estimate" : `Estimated debt: ${fmt(assessment.estimate)} points`;
  $("estimate").textContent = `${estimate} · ${assessment.feasible ? "Assumption range" : "Inconsistent assumptions; full range"}: ${fmt(assessment.lower)}–${fmt(assessment.upper)}.`;
  tracks(history);
  $("budget").textContent = `${today.spent} of ${policy.budget} credits spent to date. Repair attempts are not proof of recovery.`;
  $("retained").textContent = `${reports.length} linked reports · ${policy.retention}-day retention`;
  $("ancestry").textContent = `Static and runtime checks share an outage path. Audits ${policy.independence ? "use an independent path" : "share that path"}.`;
  report.replaceChildren(...reports.map(e => new Option(`Day ${e.at} · ${e.source} · ${e.repo} · ${e.subject}`, e.id)));
  report.disabled = !reports.length;
  const attempted = events.find(e => e.type === "repair");
  if (attempted) report.value = String(attempted.materials[0]);
  trace();
  $("question").textContent = `Did debt reach ${limit} points before today's repairs? Commit to reveal that day's synthetic debt.`;
  claim.disabled = commit.disabled = !frame.canCommit;
  claim.value = grade?.claim ?? "uncertain";
  if (grade) {
    const result = grade.correct === null ? "Abstained." : grade.correct ? "Correct." : "Not this time.";
    $("finding").textContent = `${result} Actual debt: ${fmt(grade.debt)} points. ` +
      `${grade.answer === "above" ? "Escalation was warranted." : "Debt was below the limit."}`;
  } else $("finding").textContent = frame.canCommit ? "" : "Historical view only. Advance to the latest day to commit.";
}

function replay() {
  const next = Object.fromEntries(Array.from(new FormData(form), ([key, value]) =>
    [key, ["governance", "estimator"].includes(key) ? value : Number(value)]));
  const model = invisibleReplay(seed, { ...next, limit }, horizon);
  previous = run;
  policy = next;
  run = model;
  day.max = String(horizon);
  render();
}

day.oninput = render;
report.onchange = trace;
for (const [id, delta] of Object.entries({ earlier: -7, next: 1, later: 7 })) {
  $(id).onclick = () => { day.valueAsNumber += delta; render(); };
}
commit.onclick = () => { run.commit(frame.day, claim.value); render(); };
form.onsubmit = event => { event.preventDefault(); replay(); };
$("export").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(run.telemetry(frame.day))], { type: "application/json" }));
  a.download = `invisible-enterprise-${seed}-day-${frame.day}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};
try { replay(); } catch (error) {
  $("error").textContent = error.message;
  document.querySelector("main").inert = true;
}
