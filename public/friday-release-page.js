import recipe from "./cracktro/studies/friday-release.json" with { type: "json" };
import { FRIDAY_START } from "./cracktro/studies/friday-release-model.js";
import { incidentTimelineEntries } from "./friday-release-timeline.js";
import { fridayWeek } from "./friday-week.js";
import { elements } from "./engine/modules/dom.js";
import { createTimeline } from "./engine/modules/ui/timeline.js";
import { observeProvenance } from "./engine/modules/provenance.js";
import { incidentControls } from "./engine/modules/ui/layers.js";
import { messages } from "./engine/modules/ui/locales.js";

const $ = id => document.getElementById(id);
const input = id => {
  const element = $(id);
  if (!(element instanceof HTMLInputElement)) throw new Error(`Missing input: ${id}`);
  return element;
};
const select = id => {
  const element = $(id);
  if (!(element instanceof HTMLSelectElement)) throw new Error(`Missing select: ${id}`);
  return element;
};
const button = id => {
  const element = $(id);
  if (!(element instanceof HTMLButtonElement)) throw new Error(`Missing button: ${id}`);
  return element;
};
const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const h = elements(document);
const start = Date.parse(FRIDAY_START);
const clock = minute => new Date(start + minute * 60000).toISOString().replace("T", " ").replace(":00.000Z", " UTC");
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const local = operator => `${operator.id} · ${days[operator.weekday]} ${String(Math.floor(operator.minute / 60)).padStart(2, "0")}:${String(operator.minute % 60).padStart(2, "0")} · ${operator.scheduled ? "scheduled" : "off shift"}`;
let worker, result;

for (let week = 0; week < 12; week++) for (let kind = 0; kind < 2; kind++) {
  const option = make("option", `Week ${week + 1} · ${kind ? "shared infrastructure" : "release candidate"}`);
  option.value = `case-${week}-${kind}`;
  $("case").append(option);
}
const choices = { ...recipe.arms, "Discretionary review · replay only": { policy: "discretionary" } };
for (const [label, config] of Object.entries(choices)) for (const id of ["first", "second"]) {
  const option = make("option", label);
  option.value = config.policy;
  $(id).append(option);
}
select("case").value = "case-3-1";
select("first").value = "continuous";
select("second").value = "oncall";

const duration = minutes => [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)}h`,
  minutes % 60 && `${minutes % 60}m`].filter(Boolean).join(" ") || "0m";
const stamp = minute => `${days[(4 + Math.floor((960 + minute) / 1440)) % 7]} ${clock(minute).slice(5, 16)}`;
const visible = (minute, at) => minute != null && minute <= at;
const reached = (arm, key, at) => visible(arm.explanation?.stages[key]?.at, at);

function largestDelay(arm, key) {
  const minutes = new Map();
  for (const d of arm.critical[key].delays) {
    const label = `${d.stage} · ${d.reason}`;
    minutes.set(label, (minutes.get(label) ?? 0) + d.end - d.start);
  }
  const [label, total] = [...minutes].sort((a, b) => b[1] - a[1])[0];
  return `Longest delay to ${key}: ${label} (${duration(total)} total)`;
}

function milestones(arm, at) {
  if (!visible(arm.explanation?.onset, at)) return [];
  const { onset, stages } = arm.explanation;
  const format = time => visible(time, at) ? stamp(time) : "Pending";
  const labels = { detection: "Detected", acknowledgement: "Acknowledged", inspection: "First inspection",
    ...("authorization" in stages && { authorization: "Authorized" }),
    containment: "Contained", deployment: "Repair deployed", recovery: "Verified" };
  const paths = ["containment", "recovery"].filter(key => reached(arm, key, at));
  const anchor = Object.values(stages).findLast(stage => visible(stage?.at, at))?.event;
  const graph = { now: at, investigation: { anchor,
    observe: (audience, minute, actor) => observeProvenance(arm.episodes, {}, result.seed, audience, Math.min(at, minute), actor) } };
  const controls = incidentControls(h, graph, key => messages[key]);
  controls.refresh(true);
  const pathDetails = paths.map(key => {
    const { delays } = arm.critical[key];
    const longest = delays.reduce((a, b) => a.end - a.start >= b.end - b.start ? a : b);
    return h("details", { class: "critical" },
      h("summary", {}, `Critical path to ${key} · ${duration(stages[key].at - onset)}`),
      h("p", {}, `Longest interval: ${longest.stage} · ${longest.reason}, ${duration(longest.end - longest.start)}`),
      h("ol", {}, delays.map(d => h("li", {}, h("time", {}, stamp(d.start)), ` · ${d.stage} · ${d.reason} · `,
        h("strong", {}, duration(d.end - d.start))))));
  });
  return [
    h("table", { class: "milestones" }, h("caption", {}, `Incident began ${stamp(onset)} UTC`),
      h("thead", {}, h("tr", {}, ["Milestone", "Actual", "Earliest · isolated"].map(t => h("th", {}, t)))),
      h("tbody", {}, Object.entries(labels).map(([key, label]) =>
        h("tr", {}, h("th", { scope: "row" }, label), h("td", {}, format(stages[key]?.at)), h("td", {}, format(arm.earliest[key])))))),
    ...paths.map(key => h("p", {}, largestDelay(arm, key))),
    ...pathDetails,
    h("details", { class: "episodes" }, h("summary", {}, "Episodes · trace the evidence"), controls.el),
  ];
}

function selectHour(hour) {
  input("hour").value = String(hour);
  render();
  input("hour").focus();
}

function render() {
  if (!result) return;
  const hour = Number(input("hour").value), at = hour * 60;
  $("clock").textContent = `${clock(at)} · hour ${hour}`;
  const [first, second] = result.arms;
  const differences = [];
  for (const key of ["detection", "acknowledgement", "containment", "recovery"]) {
    if (!reached(first, key, at) || !reached(second, key, at)) continue;
    const delta = second.explanation.stages[key].at - first.explanation.stages[key].at;
    differences.push(`${key} ${delta ? `${duration(Math.abs(delta))} ${delta < 0 ? "earlier" : "later"}` : "unchanged"}`);
  }
  $("comparison").textContent = differences.length ? `Second policy vs first · ${differences.join(" · ")}` : "";
  $("arms").replaceChildren(...result.arms.map(arm => {
    const frame = arm.calendar[hour - 1], article = document.createElement("article");
    const title = [...select("first").options].find(option => option.value === arm.policy)?.textContent ?? arm.policy;
    article.append(make("h3", title), ...milestones(arm, at));
    const facts = document.createElement("dl");
    for (const [key, value] of [
      ["Local operators", frame.operators.map(local).join("; ")],
      ["Desk coverage", `${frame.deskMinutes} scheduled person-minutes`],
      ["Waiting", `${frame.deskPending} desk · ${frame.authorizationPending} authorization`],
      ["Open work", `${frame.open} total · ${frame.unreleased} unreleased · ${frame.deferredFixes} security fixes`],
      ["This hour", `${frame.deployments} deployments · ${frame.customerMinutes} exposed customer-minutes`],
    ]) facts.append(make("dt", key), make("dd", value));
    article.append(facts, make("h3", "Weekly calendar"));
    article.append(fridayWeek(arm.calendar, hour, selectHour));
    article.append(make("h3", "Incident timeline"));
    const timeline = createTimeline(h, { label: `${title} incident events`, empty: "This incident has not started at this cutoff." });
    timeline.render(incidentTimelineEntries(h, arm.timeline ?? [], at, clock, selectHour));
    timeline.el.classList.add("timeline");
    timeline.el.hidden = false;
    timeline.el.tabIndex = 0;
    article.append(timeline.el);
    return article;
  }));
}

$("hour").addEventListener("input", render);
$("stop").addEventListener("click", () => {
  worker?.terminate();
  worker = null;
  button("stop").disabled = true;
  $("status").textContent = "Replay stopped.";
});
$("controls").addEventListener("submit", event => {
  event.preventDefault();
  worker?.terminate();
  result = null;
  $("results").hidden = true;
  const instance = worker = new Worker("./friday-release-worker.js", { type: "module" });
  button("stop").disabled = false;
  $("status").textContent = "Starting matched replay…";
  instance.onmessage = ({ data }) => {
    if (worker !== instance) return;
    if (data.type === "progress") $("status").textContent = `Simulating hour ${data.completed} of ${data.total}…`;
    else if (data.type === "error") {
      $("status").textContent = `Replay failed: ${data.message}`;
      instance.terminate();
      worker = null;
      button("stop").disabled = true;
    } else if (data.type === "complete") {
      result = data;
      instance.terminate();
      worker = null;
      button("stop").disabled = true;
      input("hour").max = String(data.hours);
      input("hour").value = String(data.hours);
      $("results").hidden = false;
      $("status").textContent = `Replay complete · seed ${data.seed} · ${data.subject}`;
      render();
    }
  };
  instance.onerror = event => {
    if (worker !== instance) return;
    $("status").textContent = `Replay failed: ${event.message}`;
    instance.terminate();
    worker = null;
    button("stop").disabled = true;
  };
  instance.postMessage({ seed: Number(input("seed").value), subject: select("case").value,
    policies: [select("first").value, select("second").value], hours: Number(input("hours").value) });
});

const params = new URLSearchParams(location.search);
if (params.has("extension")) {
  const { followup } = await import("./friday-followup-page.js");
  followup(params);
} else if (params.has("policy")) {
  const policy = params.get("policy");
  const seed = params.get("seed"), hours = params.get("hours");
  if (!Object.values(recipe.arms).some(config => config.policy === policy) ||
      !/^(0|[1-9]\d*)$/.test(seed) || Number(seed) > 0xffffffff ||
      !/^[1-9]\d*$/.test(hours) || Number(hours) > recipe.steps) {
    $("status").textContent = "Invalid study attempt.";
  } else {
    input("seed").value = seed;
    input("hours").value = hours;
    select("first").value = policy;
    select("second").value = policy === "continuous" ? "oncall" : "continuous";
    document.querySelector("form").requestSubmit();
  }
}
