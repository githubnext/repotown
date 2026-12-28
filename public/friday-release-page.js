import recipe from "./cracktro/studies/friday-release.json" with { type: "json" };
import { FRIDAY_START } from "./cracktro/studies/friday-release-model.js";
import { createIncidentTimeline } from "./friday-release-timeline.js";
import { fridayWeek } from "./friday-week.js";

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
for (const [label, config] of Object.entries(recipe.arms)) for (const id of ["first", "second"]) {
  const option = make("option", label);
  option.value = config.policy;
  $(id).append(option);
}
select("case").value = "case-0-0";
select("first").value = "continuous";
select("second").value = "oncall";

function render() {
  if (!result) return;
  const hour = Number(input("hour").value), at = hour * 60;
  $("clock").textContent = `${clock(at)} · hour ${hour}`;
  $("arms").replaceChildren(...result.arms.map(arm => {
    const frame = arm.calendar[hour - 1], article = document.createElement("article");
    const title = [...select("first").options].find(option => option.value === arm.policy)?.textContent ?? arm.policy;
    article.append(make("h3", title));
    const facts = document.createElement("dl");
    for (const [key, value] of [
      ["Local operators", frame.operators.map(local).join("; ")],
      ["Desk coverage", `${frame.deskMinutes} scheduled person-minutes`],
      ["Waiting", `${frame.deskPending} desk · ${frame.authorizationPending} authorization`],
      ["Open work", `${frame.open} total · ${frame.unreleased} unreleased · ${frame.deferredFixes} security fixes`],
      ["This hour", `${frame.deployments} deployments · ${frame.customerMinutes} exposed customer-minutes`],
    ]) facts.append(make("dt", key), make("dd", value));
    article.append(facts, make("h3", "Weekly calendar"));
    article.append(fridayWeek(arm.calendar, hour, next => {
      input("hour").value = String(next);
      render();
      input("hour").focus();
    }));
    article.append(make("h3", "Incident timeline"));
    article.append(createIncidentTimeline({ events: arm.timeline ?? [], cutoff: at, title, clock }));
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
