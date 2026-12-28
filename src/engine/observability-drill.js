import { startObservation } from "./observability-trial.js";

// The same clock and operator commands as the live center, with a frozen
// workload. Only the end-of-attempt debrief can ask the experiment for a grade.
export function openDrill(h, host, roster) {
  const title = h("h2"), body = h("section"), status = h("p", { role: "status" });
  const button = (label, onclick) => h("button", { type: "button", class: "ccity-context-action", onclick }, label);
  const actions = (...items) => h("div", { class: "ccity-context-actions" }, ...items);
  const dialog = h("dialog", { class: "ccity-details ccity-canary", "aria-label": "Incident lab" },
    h("div", { class: "ccity-details-bar" }, "Observability Center / Training", button("Close", () => dialog.close())),
    title, body, status);
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("keydown", event => event.stopPropagation());
  host.append(dialog);
  const choice = (label, options) => h("select", { "aria-label": label },
    options.map(([value, name]) => h("option", { value }, name)));
  const scenario = choice("Case", Array.from({ length: 7 }, (_, i) => [i, `Case ${i + 1}`]));
  const policy = choice("Collection", [["targeted", "Targeted"], ["minimal", "Minimal"], ["comprehensive", "Comprehensive"]]);
  const mode = choice("On call", [["manual", "I will investigate"], ["closed", "Delegate"], ["passive", "Observe only"]]);
  const suspect = choice("Hypothesis", [["unknown", "Uncertain"], ["dependency", "Dependency"],
    ["regression", "Release regression"], ["overload", "Overload"]]);
  const field = (name, input) => h("label", {}, name, input);
  const form = (...fields) => h("div", { class: "ccity-canary-plan" }, ...fields);
  let trial, level = 1, index, automatic, budget;
  const citations = new Set();
  function setup() {
    title.textContent = "Incident lab";
    body.replaceChildren(h("p", {}, "Investigate a synthetic shift. Cite evidence, propose a cause and validate recovery. " +
      "Replay with a different investment on the same workload. Missing readings are not successes."),
    form(field("Case", scenario), field("Collection", policy), field("On call", mode)),
    actions(button("Start shift", () => {
      index = Number(scenario.value);
      automatic = mode.value !== "manual";
      budget = [0, 300, 200, 125][level];
      citations.clear();
      suspect.value = "unknown";
      trial = startObservation({ seed: 101, policy: policy.value, mode: mode.value, scenario: index, roster,
        overrides: !automatic && index === 1 ? { tail: 0 } : {} });
      advance(5);
    })));
  }
  function advance(count = 1) {
    status.textContent = "";
    let s;
    do { s = trial.step(); } while (--count > 0 && s.at < 8);
    if (s.at >= 8) return debrief(s);
    const { otel, incident, observation } = s;
    const health = otel.collector;
    title.textContent = `Case ${index + 1} · ${s.at} / 8 h`;
    const items = h("div", { class: "ccity-canary-plan" });
    const retained = new Set();
    function evidence(id, label) {
      retained.add(id);
      const input = h("input", { type: "checkbox", checked: citations.has(id) });
      input.onchange = () => { if (input.checked) citations.add(id); else citations.delete(id); };
      items.append(field(label, input));
    }
    for (const row of s.history.slice(-3)) evidence(`deployment:${row.version}`, `${row.at} h · ${row.kind} ${row.version} · ${row.status}`);
    for (const row of otel.metrics.slice(-6))
      evidence(row.id, `${row.at} h · ${row.service} ${row.version} · ${row.cohort} · ${row.failed}/${row.requests} errors`);
    for (const row of otel.logs.slice(-3)) evidence(row.id, `${row.at} h · ${row.service} ${row.version} · ${row.body} × ${row.count}`);
    for (const row of otel.spans.slice(-5))
      evidence(row.id, `${row.at} h · ${row.name} ${row.version} · ${row.durationMs} ms${row.broken ? " · context lost" : ""}`);
    for (const id of citations) if (!retained.has(id)) citations.delete(id);
    const run = (action, extra = {}) => {
      if (!trial.observe({ action, hypothesis: suspect.value, evidence: [...citations], ...extra })) {
        status.textContent = "Check the active incident and the retained evidence before acting.";
        return;
      }
      advance();
    };
    const state = observation?.seen.requests ? `${observation.seen.failed}/${observation.seen.requests} reported errors` : "No fresh reading";
    const latest = otel.knowledge.at(-1);
    body.replaceChildren(h("p", {}, `${state} · ${incident ? `${incident.owner} · ${incident.stage}` : "No open incident"}`),
      h("p", {}, `${health.offline ? "Offline" : health.stale ? "Stale" : "Collecting"} · ${health.queued} queued · ` +
        `${health.dropped} dropped · ${health.rejectedSeries} series rejected · $${otel.cost.total.toFixed(2)} / $${budget}`),
      actions(button("Next 15 min", () => advance()), button("Finish shift", () => advance(32)), button("Restart", setup)),
      latest ? h("p", {}, `${latest.actor}: ${latest.action} · ${latest.outcome ?? latest.hypothesis}`) : h("p", {}, "No investigation yet."),
      h("h3", {}, "Retained evidence"), items);
    if (!automatic) body.append(form(field("Hypothesis", suspect)),
      actions(...[["inspect", "Inspect"], ["diagnose", "Record hypothesis"], ["escalate", "Escalate"],
        ["instrument", "Instrument"], ["sample", "Sample for 1 h"], ["mitigate", "Mitigate"], ["rollback", "Roll back"],
        ["verify", "Verify recovery"], ["declare", "Close without verification"]].map(([action, label]) => button(label, () => run(action)))),
      actions(button("Filter dimensions", () => run("configure", { policy: { dimensions: 1, errorsOnly: true } })),
        button("Add replica", () => run("configure", { policy: { replicas: Math.min(4, otel.policy.replicas + 1) } })),
        button("Sample timeouts", () => run("configure", { policy: { tail: 4, traces: true } }))));
  }
  function debrief(s) {
    const score = trial.grade();
    const diagnosis = s.otel.knowledge.findLast(r => r.action === "diagnose");
    const supported = diagnosis?.evidence.some(id => !id.startsWith("deployment:"));
    const diagnosed = !!score.accuracy && !!supported;
    const validated = !s.incident && s.otel.knowledge.some(r => r.action === "verify" && !r.outcome &&
      r.incident && r.incident === diagnosis?.incident && r.at > diagnosis.at);
    const restored = diagnosed && validated && score.recoveryHours !== null && !score.incorrectCost && score.spend <= budget;
    const result = { index, tick: 32, level, diagnosed, restored, stage: "", next: level,
      consequence: `${score.failed} failures, $${score.spend.toFixed(2)} spent, $${score.incorrectCost} incorrect intervention` };
    if (!automatic) host.dispatchEvent(new CustomEvent("repotown:investigation", { bubbles: true, detail: result }));
    level = result.next;
    title.textContent = `Case ${index + 1} · Shift report`;
    body.replaceChildren(h("p", {}, result.consequence),
      h("p", {}, `Diagnosis: ${diagnosed ? "supported" : "absent, incorrect or unsupported"} · ` +
        `Restoration: ${score.recoveryHours === null ? "not observed by cutoff" : `${score.recoveryHours} h`} · ` +
        `${validated ? "verified" : "not verified"}`),
      h("p", {}, `Evidence coverage ${Math.round(100 * score.coverage)}% · ${score.pages} ${score.pages === 1 ? "page" : "pages"} · ${score.impactBeforeDetection} failures before detection`),
      h("p", {}, automatic ? "Delegated and passive shifts do not earn player mastery." :
        `${result.stage} · ${restored ? "Recovered within budget" : "Review evidence and costs"} · next challenge tier ${level}`),
      actions(button("Replay or change policy", setup), button("Next case", () => { scenario.value = String((index + 1) % 7); setup(); })));
  }
  setup();
  dialog.showModal();
}
