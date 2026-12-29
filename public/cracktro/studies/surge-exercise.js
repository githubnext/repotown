import { provisioningWorkload, regimes } from "./provisioning-workload.js";

export function surgeExercise(h, seed) {
  const desk = h("article", { "aria-label": "The Monday Morning Surge" });
  function start(transfer = false) {
    const scenario = transfer ? "transfer" : "exercise";
    const { budget, latency, idlePrice = .001, scheduled } = regimes[scenario];
    const select = (label, values) => h("select", { "aria-label": label },
      h("option", { value: "" }, label), values.map(value => h("option", { value: String(value) }, String(value))));
    const policy = select("Provisioning", ["reactive", "scheduled", "predictive", "hybrid", "budget-constrained"]);
    const warm = select("Warm self-hosted Linux runners", [0, 1, 2, 3]);
    const up = select("Scale up by at least", [1, 2, 3]);
    const down = select("Scale down by at least", [1, 2, 3]);
    const controls = [policy, warm, up, down];
    const result = h("div"), status = h("p", { role: "status" });
    const run = h("button", { class: "primary", onclick() {
      if (controls.some(input => !input.value)) {
        status.textContent = "Select a policy, warm reserve and both thresholds.";
        return;
      }
      const w = provisioningWorkload({ scenario, scaling: policy.value, warm: Number(warm.value),
        up: Number(up.value), down: Number(down.value) }, seed + Number(transfer));
      const rows = [];
      for (const time of [1020, 1800, 3600]) {
        w.advance(time);
        rows.push(w.observe());
      }
      const last = rows.at(-1);
      const labels = ["09:17", "09:30", "10:00"];
      const columns = ["Clock", "Capacity wait", "Startup wait", "Forecast MAE", "Agent share", "Review", "Integration", "Spent"];
      const evidence = [
        ["Insufficient capacity", last.capacityWait > 900, "over 900 s waiting without a pending runner"],
        ["Slow provisioning", last.pendingWait > 900, "over 900 s waiting for pending runners"],
        ["Forecast miss", last.coverage < .8, "under 80% interval coverage"],
        ["Excessive dispatch", last.agentTime > last.occupied / 2, "agents used over half of occupied time"],
        ["Downstream congestion", last.reviewQueue + last.integrationQueue > 5, "more than five changes waiting or in service"],
      ];
      const boxes = evidence.map(() => h("input", { type: "checkbox" }));
      const grade = h("button", { onclick() {
        const misses = evidence.filter(([, expected], i) => boxes[i].checked !== expected);
        status.textContent = `${5 - misses.length}/5 signals identified. ` +
          (misses.length ? `Recheck: ${misses.map(([name]) => name).join(", ")}.` : "All signals match the cutoff.");
        boxes.forEach(box => { box.disabled = true; });
        grade.replaceWith(h("button", { onclick: () => start(true) }, transfer ? "Retry transfer" : "Try unseen workload"));
      } }, "Commit diagnosis");
      controls.forEach(input => { input.disabled = true; });
      run.remove();
      status.textContent = "";
      result.replaceChildren(h("p", {}, "An unscheduled batch arrived. Compare cumulative runner-seconds with downstream queues."),
        h("div", { class: "scroll" }, h("table", { "aria-label": "Surge observations" },
          h("thead", {}, h("tr", {}, columns.map(name => h("th", { scope: "col" }, name)))),
          h("tbody", {}, rows.map((r, i) => h("tr", {}, [labels[i], Math.round(r.capacityWait), Math.round(r.pendingWait),
            Math.round(r.error), `${(100 * r.agentTime / (r.occupied || 1)).toFixed(1)}%`, r.reviewQueue, r.integrationQueue,
            r.infrastructure.toFixed(2)].map(value => h("td", {}, String(value)))))))),
        h("p", {}, `10:00 · ${(last.coverage * 100).toFixed(1)}% forecast coverage · ${last.violations} missed deadlines · ` +
          `${last.merged} delivered · ${last.value} value · ${last.backlog} unfinished runs.`),
        h("h3", {}, "Which warning thresholds were crossed by 10:00?"),
        ...evidence.map(([name, , rule], i) => h("div", {}, h("label", {}, boxes[i], ` ${name} — ${rule}`))), grade);
    } }, "Run Monday");
    desk.replaceChildren(h("div", { class: "heading" }, h("h2", {}, transfer ? "Transfer · A different Monday" : "The Monday Morning Surge"),
      h("button", { onclick: () => start(transfer) }, "Restart")),
    h("p", {}, `You operate the self-hosted Linux and GPU fleets (for example Actions Runner Controller scale sets). ` +
      `09:00 UTC · ${budget} infrastructure credits. Four repositories each schedule ${scheduled} agent ${scheduled === 1 ? "job" : "jobs"} at 09:15. ` +
      `Mean startup ${latency} s; idle Linux costs ${idlePrice} credits/s. Protect delivery without exhausting the budget.`),
    h("div", { class: "setup actions" }, controls.map(input => h("label", {}, input.getAttribute("aria-label"), " ", input)), run),
    result, status);
  }
  start();
  return desk;
}
