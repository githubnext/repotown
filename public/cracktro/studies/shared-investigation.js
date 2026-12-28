import { elements } from "../../engine/modules/dom.js";
import { sharedDesk } from "../../engine/modules/ecosystem/shared-build.js";

const stamp = seconds => `${Math.floor(seconds / 3600)}:${String(seconds / 60 % 60).padStart(2, "0")}`;
const short = name => name.replace(/^artifact:run:(\d+)\/job\/(\d+)$/, "Build $1.$2");
const choices = { selective: "Selective containment", broad: "Broad quarantine",
  independent: "Independent rebuild", passive: "Passive replay" };

export function investigate(container, trial) {
  const h = elements(container.ownerDocument);
  const button = (label, onclick, attrs = {}) => h("button", { type: "button", onclick, ...attrs }, label);
  const bar = (...items) => h("div", { class: "actions" }, items);
  const option = (value, title) => h("option", { value }, title);
  const time = h("input", { type: "range", min: 0, step: 900, "aria-label": "Evidence cutoff" });
  const clock = h("output"), signal = h("strong"), paths = h("div", { class: "build-paths" });
  const controls = h("div"), detail = h("article"), results = h("div"), status = h("p", { role: "status" });
  const response = h("select", { "aria-label": "Response" },
    Object.entries(choices).map(([value, title]) => option(value, title)));
  const scope = h("select", { "aria-label": "Containment scope" },
    option("all", "All traced services"), option("one", "Selected service only"));
  const lens = h("select", { "aria-label": "Graph" }, option("all", "All relationships"),
    option("software", "Software dependencies"), option("fleet", "Physical execution"), option("chain", "Artifact lineage"));
  let desk, selected, committed, revealed;
  function reset() {
    desk = sharedDesk(trial.seed, trial.config, trial.steps);
    time.max = String(desk.view().at);
    time.value = time.max;
    selected = null;
    committed = revealed = false;
    status.textContent = "";
    results.replaceChildren();
    render();
  }
  function commit() {
    const focus = scope.value === "one" && !scope.disabled ? selected?.repo : null;
    try {
      desk.commit(response.value, focus);
    } catch (error) {
      status.textContent = error.message;
      return;
    }
    committed = true;
    status.textContent = `Committed: ${choices[response.value]} · ${focus ?? "enterprise policy"}.`;
    time.max = String(desk.view().at);
    render();
  }
  function compare() {
    revealed = true;
    const cell = text => h("td", {}, String(text));
    results.replaceChildren(h("div", { class: "heading" }, h("h2", {}, `Outcomes at hour ${trial.steps}`)),
      h("div", { class: "scroll" }, h("table", {},
        h("thead", {}, h("tr", {}, ["Response", "Exposed min¹", "Offline min¹", "Queue min", "Patch min", "Verified",
          "Backlog", "Cost"].map(t => h("th", {}, t)))),
        h("tbody", {}, desk.compare().map(r => h("tr", {}, h("th", { scope: "row" }, choices[r.choice] ?? r.choice),
          [r.customerMinutes, r.outageMinutes, r.queueMinutes, r.patchMinutes, r.verified, r.backlog,
            `$${r.totalDollars.toFixed(2)}`].map(cell)))))),
      h("p", { class: "hint" }, "¹ Customer-minutes. Queue: started jobs only. Patch: total release delay, including outstanding patches. Verified: independent matches. Cost includes labor."));
    render();
  }
  function render() {
    const at = Number(time.value);
    const { receipts, services, possible, decisions } = desk.view(at);
    const builds = receipts.filter(r => r.type === "build");
    const alert = receipts.find(r => r.type === "alert");
    const current = builds.find(r => r.name === selected?.name) ?? builds[0];
    selected = current;
    const service = services.find(s => s.repo === current?.repo);
    const truth = revealed ? desk.reveal(at, current?.environment) : null;
    clock.textContent = `+${stamp(at)} / ${stamp(Number(time.max))}`;
    signal.textContent = alert ? `Anomaly on ${alert.pool} · ${possible.length} possible builds` : "No warning received yet";
    const pick = (row, title, subtitle) => button([title, h("small", {}, subtitle)],
      () => { selected = row; render(); }, { "aria-pressed": String(!!row && row.name === current?.name), disabled: !row });
    const panel = (id, title, entries) => lens.value === "all" || lens.value === id ?
      h("article", { "aria-label": title }, h("h3", {}, title), entries) : null;
    const latest = s => s.repo === current?.repo ? current : builds.findLast(r => r.repo === s.repo);
    const deployment = name => receipts.find(r => r.type === "deployment" && r.name === name);
    paths.replaceChildren(...[
      panel("software", "Software dependencies", services.map(s =>
        pick(latest(s), `${s.dependency} → ${s.repo}`, `${s.team} · ${s.customers} customers`))),
      panel("fleet", "Physical execution", builds.map(r => pick(r, `${r.runner} → ${r.repo}`,
        `${short(r.name)} · ${stamp(r.started)}–${stamp(r.at)}${possible.includes(r.name) ? " · possible" : ""}`))),
      panel("chain", "Artifact lineage", builds.map(r => pick(r, `${r.sha} → ${short(r.name)}`,
        `${r.kind} · ${deployment(r.name) ? `→ ${r.repo} at ${stamp(deployment(r.name).at)}` : "not deployed"}${
          truth?.confirmed.includes(r.name) ? " · confirmed" : ""}`))),
    ].filter(Boolean));
    for (const node of paths.querySelectorAll('[aria-pressed="true"]')) {
      const panel = node.parentElement;
      panel.scrollTop = node.offsetTop - panel.offsetTop - panel.clientHeight / 2;
    }
    detail.replaceChildren(h("h3", {}, current ? `${short(current.name)} · ${service.repo}` : "No build receipts at this time"));
    if (current) {
      const peers = builds.filter(r => r.environment === current.environment && r !== current);
      detail.append(h("div", {}, `Source ${current.sha} → ${current.resources.join(" → ")} → ${current.store}`),
        h("div", {}, `CI passed · ${current.signer} attestation ${current.valid ? "valid" : "invalid"} · ${
          possible.includes(current.name) ? "possible exposure" : "no observed link"}`),
        bar("Same environment:", peers.length ? peers.map(r => button(short(r.name), () => { selected = r; render(); })) : "no other receipt"),
        bar("Restored inputs:", current.restored.length ? current.restored.map(c => {
          const parent = builds.find(r => r.name === c.producer);
          return button(`${c.key} ← ${short(c.producer)}`, () => { selected = parent; render(); }, { disabled: !parent });
        }) : "none"),
        h("div", {}, deployment(current.name)?.resources.join(" → ") ?? "No promotion receipt"));
    }
    if (decisions.length) detail.append(h("p", {}, `Held for rebuild at ${stamp(decisions[0].at)}: ${decisions.map(d => d.repo).join(", ")}`));
    for (const row of receipts.filter(r => r.type === "replacement"))
      detail.append(h("p", {}, `Replaced runners at ${stamp(row.at)}: ${row.pools.join(", ")}`));
    if (truth) detail.append(h("h3", {}, `Ground truth at +${stamp(at)}`),
      h("div", {}, `Common origins: ${Object.keys(truth.common).join(", ") || "none"} · still exposed: ${truth.remaining.map(d => d.repo).join(", ") || "none"}`),
      Object.entries(truth.common).map(([origin, builds]) => h("div", {}, `${origin} → ${builds.map(short).join(", ")}`)),
      h("div", {}, `Rebuild evidence needed: ${truth.rebuild.map(short).join(", ") || "none"}`),
      h("div", {}, `Independent evidence: ${truth.verified.map(v => `${short(v.name)} + ${short(v.witness)}`).join(", ") || "none"}`));
    scope.disabled = ["broad", "passive"].includes(response.value);
    if (committed) controls.replaceChildren(revealed ? h("strong", {}, "Response locked · scrub the timeline to reconstruct the incident") :
      button("Reveal ground truth", compare, { class: "primary" }));
    else if (trial.steps <= 2) controls.replaceChildren("Choose a longer trial to intervene after the warning.");
    else controls.replaceChildren(bar(response, scope, button("Commit response", commit, { class: "primary",
      disabled: !alert || scope.value === "one" && !scope.disabled && !current })),
    h("small", {}, "Selective pauses promotion. Broad withdraws all services and replaces runners. Independent withdraws traced services and reserves a paid verifier. Passive changes nothing."));
  }
  document.body.classList.remove("town");
  container.classList.add("casebook");
  container.append(h("h1", {}, "The Shared Build"),
    h("p", {}, `${trial.arm} · seed ${trial.seed} · Synthetic enterprise. Six services share no software. Do their builds share a cause?`),
    h("div", { class: "setup" }, bar(signal, time, clock, lens, button("Restart case", reset)), controls, status),
    results, paths, detail);
  time.oninput = lens.onchange = response.onchange = scope.onchange = render;
  reset();
}
