import { createActionRuntime } from "../../engine/modules/action-runtime.js";
import { defineActions } from "../../engine/modules/actions.js";
import { commonsArms, commonsFrontier } from "./runner-commons.js";
import { runTrial } from "../../studies.js";

export function exerciseTrial(change = "baseline", transfer = "") {
  const runtime = createActionRuntime({ policy: change === "service" ? "service" : "fair",
    protectedEnvironments: ["release"], pools: [
      { id: "linux", capacity: change === "capacity" ? 2 : 1, labels: ["ubuntu-latest"], price: .003 },
      { id: "accelerated", capacity: 1, reserve: Number(change === "reserve"),
        labels: ["ubuntu-latest", "gpu"], gpu: 1, price: .01 },
    ] });
  const submit = (repository, seconds, fields, workflow = {}) => {
    const spec = defineActions({ on: ["push"], ...workflow,
      jobs: [{ id: "test", steps: [{ step: "test", seconds }], ...fields }] });
    runtime.submit({ type: "push", repository }, "checks", spec);
  };
  if (transfer) {
    for (let i = 0; i < 4; i++) {
      if (transfer === "approval") submit("studio/release", 80, { environment: "release" });
      else submit("studio/release", 100, {}, { concurrency: { group: "publish", queue: "max" } });
    }
  } else {
    const matrix = { shard: Array.from({ length: 12 }, (_, i) => i) };
    submit("studio/docs", 10, { strategy: { matrix } });
    submit("studio/agents", 120, { strategy: { matrix, maxParallel: change === "limit" ? 1 : 12 } });
    submit("studio/models", 50, { runsOn: "gpu", strategy: { matrix } });
  }
  runtime.advance(240);
  runtime.check();
  return runtime.inspect();
}

function comparison(h, trial) {
  const output = h("div");
  const button = h("button", { async onclick() {
    button.disabled = true;
    const rows = {};
    try {
      for (const [arm, config] of Object.entries(commonsArms({ weight: 4 }))) {
        button.textContent = `Running ${arm}…`;
        rows[arm] = (await runTrial({ ...trial, arm, config })).state;
      }
      const best = commonsFrontier(rows);
      output.replaceChildren(h("p", {}, `Separate matched trial · seed ${trial.seed} · ${trial.steps * 30} minutes · ` +
        "six repositories, two Linux runners and one GPU runner. The agent repository has four shares; others have one each."),
      h("div", { class: "scroll" }, h("table", { "aria-label": "Matched scheduling policies" },
        h("thead", {}, h("tr", {}, ["Policy", "Jain", "Utilization", "Value", "CI cost", "Agent cost", "Pareto"].map(t =>
          h("th", { scope: "col" }, t)))),
        h("tbody", {}, Object.entries(rows).map(([arm, r]) => h("tr", {},
          [arm, r.jain.toFixed(3), `${(r.utilization * 100).toFixed(1)}%`, r.value, r.cost.toFixed(2), r.inference,
            best.includes(arm) ? "On frontier" : "Dominated"].map(v => h("td", {}, v))))))),
      h("p", { class: "hint" }, "Frontier: no other policy improves a column without worsening another. " +
        "Protected reserves the GPU; loans allow bounded backfill. Aged promotes old jobs under service-time scheduling."));
      button.remove();
    } catch (error) {
      output.textContent = error.message;
      button.disabled = false;
      button.textContent = "Retry policy comparison";
    }
  } }, "Compare scheduling policies");
  return h("details", {}, h("summary", {}, "Paired policy experiment"), button, output);
}

export function runnerCommons(h, trial) {
  const desk = h("article", { "aria-label": "The Runner Commons" });
  const baseline = exerciseTrial();
  const select = (label, entries) => h("select", { "aria-label": label },
    h("option", { value: "" }, label), Object.entries(entries).map(([value, text]) => h("option", { value }, text)));
  const title = h("h2", {}, "The Runner Commons");
  const reset = h("button", { onclick: start }, "Restart exercise");
  const header = h("div", { class: "heading" }, title, h("a", { href: "#runner-provisioning" }, "The Monday Morning Surge"), reset);
  const status = h("p", { role: "status" });
  const gates = { capacity: "Too few runners", approval: "Waiting for approval", concurrency: "Concurrency group" };
  function transfer() {
    const report = exerciseTrial("baseline", trial.seed % 2 ? "approval" : "concurrency");
    const { waits, eligibleWait } = report.resources;
    const answer = select("What blocks release?", gates);
    const submit = h("button", { class: "primary", onclick() {
      if (!answer.value) { status.textContent = "Choose the cause before revealing the result."; return; }
      const cause = waits.environment ? "approval" : "concurrency";
      answer.disabled = true;
      submit.remove();
      status.textContent = `${answer.value === cause ? "Correct." : "Not this time."} ${gates[cause]}. ` +
        (cause === "approval" ? "Ask an authorized reviewer to inspect the environment." : "Inspect the lock owner before changing serialization.") +
        " Extra runners cannot open that gate.";
    } }, "Commit diagnosis");
    status.textContent = "";
    desk.replaceChildren(header, h("h3", {}, "Transfer · studio/release"),
      h("p", {}, `Four releases, ${report.totals.successful} finished after 4 minutes. The team wants another runner.`),
      h("p", {}, `${report.runners.filter(r => !r.job).length} idle · ${eligibleWait}s eligible wait · ` +
        `${waits.environment ?? 0}s environment wait · ${waits.concurrency ?? 0}s group wait`),
      h("div", { class: "actions" }, answer, submit), status);
    answer.focus();
  }
  function start() {
    const diagnosis = select("Diagnose contention", { ...gates, grants: "Equal grants, unequal runner time" });
    const underserved = select("Least runner time", Object.fromEntries(Object.keys(baseline.repositories).map(id => [id, id])));
    const decision = select("Choose a change", { service: "Share by runner time", limit: "Limit agent parallelism to one",
      reserve: "Reserve the GPU", capacity: "Add a Linux runner" });
    const outcome = h("div");
    const replay = h("button", { class: "primary", onclick() {
      outcome.replaceChildren();
      if (!decision.value || !diagnosis.value || !underserved.value) {
        status.textContent = "Choose a diagnosis, a repository and a change.";
        return;
      }
      if (diagnosis.value !== "grants" || underserved.value !== baseline.fairness.worstRepository) {
        status.textContent = "Compare grants with occupied seconds, including jobs still running.";
        return;
      }
      const after = exerciseTrial(decision.value);
      const docs = r => r.repositories["studio/docs"].grants;
      const solved = docs(after) > docs(baseline) && after.fairness.jain > baseline.fairness.jain;
      status.textContent = `Docs grants: ${docs(baseline)} → ${docs(after)} · Jain fairness: ${baseline.fairness.jain.toFixed(2)} → ` +
        `${after.fairness.jain.toFixed(2)} · CI cost: ${baseline.totals.cost.toFixed(2)} → ${after.totals.cost.toFixed(2)}. ` +
        (solved ? "Both goals met." : "One goal is still unmet. Try another change.");
      if (solved) outcome.append(h("button", { onclick: transfer }, "Investigate a new queue"));
    } }, "Replay 4 minutes");
    status.textContent = "";
    desk.replaceChildren(header,
      h("p", {}, "Three 12-job matrices share a Linux runner and a GPU runner. Only studio/models requires the GPU. " +
        "Give the least-served repository more starts and raise time fairness toward 1. These are experimental policies."),
      h("div", { class: "scroll" }, h("table", { "aria-label": "Runner use at four minutes" },
        h("thead", {}, h("tr", {}, ["Repository", "Grants", "Occupied (s)", "Eligible wait (s)"].map(t => h("th", { scope: "col" }, t)))),
        h("tbody", {}, Object.entries(baseline.repositories).map(([id, row]) =>
          h("tr", {}, [id, row.grants, row.occupied, row.eligibleWait].map(v => h("td", {}, v))))))),
      h("p", { class: "hint" }, "Cumulative job-seconds at four minutes, including unfinished work. No approval or group wait."),
      h("div", { class: "actions" }, diagnosis, underserved, decision, replay), status, outcome);
  }
  start();
  return h("section", {}, desk, comparison(h, trial));
}
