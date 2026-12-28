import recipe from "./cracktro/studies/friday-followup.json" with { type: "json" };
import { policies } from "./cracktro/studies/friday-followup-model.js";
import { dispatchTrace } from "./engine/modules/temporal-analysis.js";
import { observeProvenance } from "./engine/modules/provenance.js";
import { elements } from "./engine/modules/dom.js";
import { incidentControls } from "./engine/modules/ui/layers.js";
import { messages } from "./engine/modules/ui/locales.js";

const h = elements(document);
const $ = id => document.getElementById(id);
const field = id => {
  const el = $(id);
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) throw new Error(`Missing ${id}`);
  return el;
};
const number = n => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const option = (value, label) => h("option", { value }, label);
const names = { cutoff: "Friday cutoff", desk: "Rotating desk", monitor: "Continuous monitoring",
  authority: "After-hours authority", operator: "After-hours operators", autonomous: "Bounded holds",
  emergency: "Emergency permission", stagger: "Staggered desk", handoff: "Structured handoff" };
const experiments = { coverage: "65% telemetry", ingestion: "8 h ingestion", retention: "6 h retention",
  budget: "One receipt per query", "remove:contention": "Remove contention", "remove:calendar": "Remove shift limits",
  "remove:authority": "Always available approvers", "remove:coordination": "Instant transfers",
  "remove:policy": "Remove freeze", "remove:evidence": "Complete live evidence",
  "remove:calendar,evidence": "Remove shifts + evidence gaps",
  "remove:authority,contention": "Remove authority gaps + contention" };

function table(caption, rows) {
  return h("table", { class: "milestones" }, h("caption", {}, caption),
    h("tbody", {}, rows.map(([label, ...values]) => h("tr", {}, h("th", { scope: "row" }, label),
      values.map(v => h("td", {}, typeof v === "number" ? number(v) : v))))));
}

function path(incident, at, seed) {
  if (incident.at >= at) return [h("p", {}, "Not yet submitted.")];
  const spans = incident.spans.filter(s => s.start < at).map(s => ({ ...s,
    start: s.start * 60, end: Math.min(at, s.end) * 60, decision: s.end <= at ? s.decision : undefined }));
  const { elapsed, episodes, joint, path } = dispatchTrace(incident.id, incident.at * 60, spans);
  const controls = incidentControls(h, { now: at * 60, investigation: {
    anchor: episodes.at(-1).id,
    observe: (audience, minute, actor) => observeProvenance(episodes, {}, seed, audience, minute, actor),
  } }, key => messages[key]);
  controls.refresh(true);
  const stamp = hour => hour != null && hour <= at ? `Hour ${hour}` : "Pending";
  const prevented = incident.prevented && incident.done && incident.spans.at(-1).end <= at;
  return [
    table(`${incident.id} · stream`, prevented ? [["Prevented", "Corrected before release"]] :
      [["Activated", stamp(incident.onset)], ["Detected", stamp(incident.detected)],
      ["Contained", stamp(incident.contained)], ["Verified", stamp(incident.recoveredAt)]]),
    h("details", { class: "critical" }, h("summary", {}, `Critical path · ${elapsed / 60} h since arrival`),
      h("p", {}, Object.entries(joint).map(([k, n]) => `${k}: ${n / 60} h`).join(" · ")),
      h("ol", {}, path.map(p => {
        const e = episodes[p.event - 1];
        return h("li", {}, `Hour ${p.start / 60} · ${p.stage} · `,
          [p.temporal.category, ...p.ties.map(id => episodes[id - 1].temporal.category)].join(" + "),
          ` · ${(p.end - p.start) / 60} h`, e.reason ? ` · ${e.reason}` : "");
      }))),
    h("details", { class: "episodes" }, h("summary", {}, "Episodes · trace dispatch decisions"), controls.el),
  ];
}

function render(result, week) {
  const { baseline, comparison, seed, labels, risk } = result;
  const runs = [baseline, comparison.run], index = week - 1, at = week * 168;
  const cuts = runs.map(r => r.cuts[index]);
  const max = Math.max(1, ...cuts.map(c => c.exposure));
  const bar = value => h("div", {}, number(value),
    h("span", { class: "track" }, h("span", { style: `width:${100 * value / max}%` })));
  $("week-label").textContent = `Week ${week} of 26 · ${week < 12 ? "intake open" : "cohort intake closed"}`;
  const delta = cuts[1].exposure - cuts[0].exposure;
  const message = `Exposure change: ${number(delta)} customer-minutes · ${number(cuts[1].delivered - cuts[0].delivered)} net deliveries`;
  $("impact").textContent = week < 26 || runs.some(run => run.incident.prevented) ? message : `${message} · ${comparison.saved} h saved to verification` +
    (comparison.censored ? " (restricted; incomplete)" : "") +
    ` · ${number(comparison.delayed)} h delayed and ${number(comparison.advanced)} h gained on other work`;
  $("twins").replaceChildren(...runs.map((run, i) => {
    const c = cuts[i], closed = run.cohort[week === 26 ? run.cohort.length - 1 : Math.min(index, run.cohort.length - 1)];
    const tails = risk?.[i][index];
    return h("article", {}, h("h2", {}, labels[i]),
      table("Intake closes at week 12 · customer-minutes", [
        ["Fixed window", week >= 12 ? run.cohort[11].exposure : "In progress"],
        [`Follow-up through week ${closed.week}`, closed.exposure],
        ["Dormant / unresolved / prevented", `${closed.dormant} / ${closed.unresolved} / ${closed.prevented}`],
      ]),
      table("Continuing arrivals · customer-minutes", [
        ["Actual", bar(c.exposure)], ["Observed", bar(c.observed)], ["Severe", c.severe],
        ["Customers still exposed", c.outstanding], ["Unreleased / deferred repairs", `${c.unreleased} / ${c.deferred}`],
        ["Desk / authorization person-hours", `${number(c.deskHours)} / ${number(c.authorizedHours)}`],
        ["Fatigue score-hours / rest due", `${number(c.fatigue)} / ${c.debt} h`],
        ["Cost / deliveries", `${number(c.cost)} / ${c.delivered}`],
      ]),
      ...path(run.incident, at, seed),
      tails ? table("Exposure · 100 paired demo enterprises", [["Median", tails[0]], ["95th percentile", tails[1]],
        ["Worst 5% mean", tails[2]]]) : h("p", {}, "Estimating tail exposure…"));
  }));
  const weekly = (run, i) => run.cuts[i].delivered - (run.cuts[i - 1]?.delivered ?? 0);
  $("spillover").replaceChildren(table("Week · original / changed / difference", baseline.cuts.slice(0, week).map((c, i) => {
    const a = weekly(baseline, i), b = weekly(comparison.run, i);
    return [`Week ${c.week}`, a, b, b - a];
  })));
}

export function followup(params) {
  document.querySelector("main").hidden = true;
  $("followup").hidden = false;
  Object.assign($("extension-link"), { href: "./friday-release.html", textContent: "Original calendar" });
  $("study-link").setAttribute("href", "studies.html?cityTime#friday-followup");
  $("story-link").setAttribute("href", "./cracktro/#com-friday-followup");
  const base = field("base"), lever = field("lever"), week = field("week"), subject = field("subject");
  const seed = field("followup-seed"), form = $("followup-controls"), status = $("followup-status");
  const selected = params.get("base") ?? "local";
  if (!Object.hasOwn(policies, selected) || !/^(0|[1-9]\d*)$/.test(params.get("seed") ?? "42") ||
      Number(params.get("seed")) > 0xffffffff || !/^(?:[1-9]|1\d|2[0-6])$/.test(params.get("week") ?? "26")) {
    status.textContent = "Invalid study attempt.";
    return;
  }
  seed.value = params.get("seed") ?? "42";
  week.value = params.get("week") ?? "26";
  for (const [label, config] of Object.entries(recipe.arms)) base.append(option(config.policy, label));
  base.value = selected;
  function levers() {
    lever.replaceChildren(...Object.entries(names).map(([key, label]) =>
      option(key, `${policies[base.value][key] ? "Disable" : "Enable"} · ${label}`)),
    ...Object.entries(experiments).map(([key, label]) => option(key, label)));
  }
  levers();
  base.addEventListener("change", levers);
  for (let w = 0; w < 26; w++) for (const i of [1, 0])
    subject.append(option(`case-${w}-${i}`, `Week ${w + 1} · ${i ? "infrastructure" : "release"}`));
  subject.value = "case-3-1";
  let worker, result;
  const refresh = () => { if (result) render(result, Number(week.value)); };
  week.addEventListener("input", refresh);
  for (const w of [4, 5, 12, 14, 26]) $("cuts").append(h("button", { type: "button", onclick: () => {
    week.value = String(w);
    refresh();
  } }, `Week ${w}`));
  function run() {
    worker?.terminate();
    result = null;
    $("paired").hidden = true;
    status.textContent = "Replaying matched queues…";
    const instance = worker = new Worker("./friday-followup-worker.js", { type: "module" });
    const input = { seed: Number(seed.value), subject: subject.value, base: base.value, lever: lever.value };
    const labels = [base, lever].map(el => el.querySelector("option:checked").textContent);
    instance.onmessage = ({ data }) => {
      if (instance !== worker) return;
      if (data.type === "pair") {
        result = { ...data, ...input, labels };
        $("paired").hidden = false;
        status.textContent = `Seed ${input.seed} · ${input.subject} · estimating tails…`;
      } else {
        result.risk = data.risk;
        instance.terminate();
        status.textContent = `Seed ${input.seed} · ${input.subject} · matched replay complete`;
      }
      refresh();
    };
    instance.onerror = e => {
      if (instance !== worker) return;
      status.textContent = `Replay failed: ${e.message}`;
      instance.terminate();
    };
    instance.postMessage(input);
  }
  form.addEventListener("submit", e => { e.preventDefault(); run(); });
  run();
}
