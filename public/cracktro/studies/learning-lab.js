import { elements } from "../../engine/modules/dom.js";
import { runTrial, studyValue } from "../../studies.js";
import { breakEven, curve, propagation } from "./learning-plots.js";

const h = elements(document);
const policies = ["none", "personal", "repository", "team", "peer", "enterprise", "platform", "federated", "continuous"];
const interventions = { "": "No change", departure: "Expert leaves", runtime: "Change runtime", publish: "Publish a lesson",
  incorrect: "Share incorrect advice", turnover: "Increase turnover", ...Object.fromEntries(policies.map(p => [p, `Switch to ${p}`])) };
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format;
const display = (state, key) => studyValue({ id: "learning-dividend" }, state[key], key) === null ? "—" : number(state[key]);
const select = (name, options, initial, onchange) => h("select", { "aria-label": name, onchange },
  Object.entries(options).map(([value, label]) => h("option", { value, selected: value === String(initial) }, label)));
const choices = values => Object.fromEntries(values.map(value => [value, value]));
const table = (label, headers, rows) => h("div", { class: "scroll" }, h("table", { "aria-label": label },
  h("thead", {}, h("tr", {}, headers.map(text => h("th", { scope: "col" }, text)))),
  h("tbody", {}, rows.map(row => h("tr", {}, row.map(value => h("td", {}, value)))))));

function provenance(events) {
  const byId = new Map(events.map(e => [e.id, e]));
  const types = [...new Set(events.map(e => e.type))];
  const filter = select("Event type", choices(types), types.includes("validated") ? "validated" : types[0], update);
  const selection = h("select", { "aria-label": "Evidence event", onchange: trace });
  const trail = h("div");
  function trace() {
    const target = events[Number(selection.value)];
    const chain = new Set();
    function visit(e) {
      if (!e || chain.has(e)) return;
      chain.add(e);
      for (const id of e.parents ?? []) visit(byId.get(id));
    }
    visit(target);
    const map = h("div");
    trail.replaceChildren(map, table("Lesson provenance",
      ["Week", "Event", "Owner", "Repository", "Cue", "Lesson", "Runtime", "Worker revision", "Practice",
        "Confidence", "Origin", "Kind", "Retirement reason", "ID", "Parents"],
      events.filter(e => chain.has(e)).map(e => [e.week, e.type, e.owner, e.repo, e.cue, e.lesson, e.version,
        e.revision, e.practice, e.confidence == null ? null : number(e.confidence), e.origin, e.kind, e.reason,
        e.id, e.parents?.join(", ")].map(v => v === "" || v == null ? "—" : String(v)))));
    propagation(map, events, target.lesson).catch(error => { map.textContent = `Graph unavailable: ${error.message}`; });
  }
  function update() {
    selection.replaceChildren(...events.flatMap((e, i) => e.type === filter.value ?
      [h("option", { value: i }, `Week ${e.week} · ${e.repo || e.owner} · ${e.lesson || e.id}`)] : []));
    trace();
  }
  if (!events.length) return h("p", {}, "No knowledge events recorded for this attempt.");
  update();
  return h("section", {}, h("div", { class: "heading" }, h("h3", {}, "Trace a decision"),
    h("div", { class: "actions" }, filter, selection)),
  h("p", { class: "hint" }, "Follow the selected event back through its recorded parents. A publication alone does not prove reuse."), trail);
}

function report(candidate, reference, download) {
  const { strategy, policy, intervention, month } = candidate.config;
  const { events } = JSON.parse(candidate.state.evidence);
  const title = intervention ? `${interventions[intervention]} in month ${month}` : policy;
  const metrics = [["Investigation hours", "investigationHours"], ["Duplicate hours", "duplicateHours"],
    ["First diagnosis (h)", "firstDiagnosis"], ["Later diagnosis (h)", "subsequentDiagnosis"], ["Investment (h)", "investment"],
    ["Retained lessons", "retained"], ["Applications", "applications"], ["Validated", "validatedApplications"],
    ["Transfers", "transfers"], ["Transfer rate", "transferRate"], ["Incorrect", "incorrect"],
    ["Correction hours", "incorrectHours"], ["Expert queue", "expertQueue"], ["Expert saturation", "expertSaturation"],
    ["Duplicate ratio", "duplicateRatio"], ["Cost per lesson ($)", "costPerLesson"],
    ["Validated uses per lesson", "applicationsPerLesson"],
    ["Concentration", "concentration"], ["Survival", "survival"], ["Reuse rate", "reuseRate"],
    ["Worker versions", "workerVersions"], ["Knowledge downtime (repo h)", "knowledgeDowntime"],
    ["Product capacity used (h)", "product"], ["Outstanding work (h)", "backlog"],
    ["Maintenance (h)", "maintenance"], ["Discounted net benefit ($)", "benefit"]];
  return h("section", {},
    h("div", { class: "heading" }, h("h3", {}, `${strategy} · ${policy} · seed ${candidate.seed} · month ${candidate.position.step}`),
      download("Download paired evidence", `learning-${candidate.seed}.json`, { candidate, reference })),
    h("div", { class: "grid" }, curve(events),
      h("article", {}, h("h3", {}, "What changed?"),
        h("p", {}, `Diagnostic hours avoided: ${number(reference.state.investigationHours - candidate.state.investigationHours)}`),
        h("p", {}, `Change in product hours: ${number(candidate.state.product - reference.state.product)}`),
        h("p", {}, `Change in net value: $${number(candidate.state.benefit - reference.state.benefit)}`),
        h("p", { class: "hint" }, "Relative to the matched run. Product time is recorded after paying for learning and is not credited again."))),
    provenance(events),
    table("Matched learning outcomes", ["Measure", reference.config.policy, title],
      metrics.map(([label, key]) => [label, display(reference.state, key), display(candidate.state, key)])),
    h("p", { class: "hint" }, "A dash means no eligible observation. Both workers start from the same synthetic workload."),
    h("details", {}, h("summary", {}, "Monthly comparison"),
      table("Learning over time", ["Month", "Duplicate h · reference", "Duplicate h · selected", "Retained", "Validated",
        "Incorrect", "Expert queue", "Concentration", "Departures", "Survival", "Benefit ($)"],
        candidate.states.map((s, i) => [s.month, number(reference.states[i].duplicateHours),
          ...["duplicateHours", "retained", "validatedApplications", "incorrect", "expertQueue", "concentration",
            "departed", "survival", "benefit"].map(k => display(s, k))]))));
}

export async function learningLab(trial, download, replay = false) {
  const months = Array.from({ length: trial.steps }, (_, i) => i + 1);
  const owner = select("Ownership", choices(["Local", "Templates", "Reusable", "CAO", "Hybrid"]), trial.config.strategy, changed);
  const policy = select("Learning policy", choices(policies), trial.config.policy, changed);
  const action = select("Intervention", interventions, "", changed);
  const month = select("Intervention month", choices(months), Math.min(7, trial.steps), changed);
  const status = h("p", { role: "status" }), output = h("div");
  const compare = h("button", { class: "primary", onclick: run }, "Compare policies");
  const inputs = [owner, policy, action, month];
  function changed() {
    month.disabled = !action.value;
    output.replaceChildren();
    status.textContent = "";
    compare.textContent = action.value ? "Compare with no change" : `Compare with ${policy.value === "none" ? "enterprise" : "none"}`;
  }
  async function run() {
    changed();
    for (const input of [...inputs, compare]) input.disabled = true;
    status.textContent = "Replaying two matched enterprises…";
    const config = { ...trial.config, strategy: owner.value, policy: policy.value };
    const pair = action.value ? [{ ...config, intervention: action.value, month: Number(month.value) }, config] :
      [config, { ...config, policy: config.policy === "none" ? "enterprise" : "none" }];
    try {
      const [candidate, reference] = await Promise.all(pair.map((c, i) =>
        runTrial({ ...trial, trajectory: true, arm: `${c.strategy} ${c.policy}`,
          config: { ...c, trace: i === 0, evidenceMonth: trial.steps } })));
      output.append(report(candidate, reference, download));
      status.textContent = "Comparison complete. Inspect the selected policy’s evidence below.";
    } catch (error) { status.textContent = error.message; }
    finally {
      for (const input of [...inputs, compare]) input.disabled = false;
      month.disabled = !action.value;
    }
  }
  changed();
  if (replay) await run();
  return h("section", {}, h("div", { class: "heading" }, h("h2", {}, "The Learning Dividend · replay lab")),
    h("p", {}, `Seed ${trial.seed} · ${trial.steps} fiscal months · 100 new repositories. Who remembers a fix when the same check fails again?`),
    h("p", { class: "hint" }, "Local teams run their own workflows. Central Agentic Ops (CAO) runs them centrally. Choose who shares lessons independently of who runs the work. With an intervention, only the selected run changes, at the start of the chosen month."),
    h("div", { class: "actions" }, inputs.map(input => h("label", {}, `${input.getAttribute("aria-label")} `, input)), compare),
    status, output, breakEven(select, table));
}
