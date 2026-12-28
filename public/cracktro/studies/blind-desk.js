import { elements } from "../../engine/modules/dom.js";
import { blindDesk, blindHistory } from "../../engine/modules/ecosystem/blind-investigator.js";
import { investigationTelemetry } from "../../engine/modules/investigation-telemetry.js";
import { otlp } from "../../engine/modules/otel.js";
import { incidentControls } from "../../engine/modules/ui/layers.js";
import { messages } from "../../engine/modules/ui/locales.js";

const percent = n => `${Math.round(100 * n)}%`;
const label = e => `#${e.id} ${e.type} · ${e.subject ?? "unlinked"}`;
const edgeLabel = e => `#${e.from} → #${e.to}`;
const money = n => `$${n.toFixed(2)}`;

// Unlike immutable provenance, the notebook can have cycles and receipts
// discovered in reverse order. Do not traverse unsupported assumptions.
function episodeGraph(state) {
  const rows = state.evidence.map(e => ({ ...e, at: e.eventAt }));
  const edges = state.edges.filter(e => e.support.length && ["observed", "inferred"].includes(e.status));
  function trace(id, direction) {
    const seen = new Set([id]);
    for (const node of seen) for (const { from, to } of edges) {
      if (direction === "forward" && node === from) seen.add(to);
      if (direction === "backward" && node === to) seen.add(from);
    }
    return rows.filter(e => seen.has(e.id));
  }
  return { now: state.at, investigation: { observe: () => rows }, trace };
}

export async function investigate(RepoTown, container, trial) {
  const h = elements(container.ownerDocument), history = blindHistory(trial.seed);
  const end = Math.floor(trial.steps * history.horizon / 14);
  const section = title => h("article", {}, h("h3", {}, title));
  const button = (name, onclick, primary = false) => h("button", { type: "button", onclick, class: primary ? "primary" : "" }, name);
  const select = (title, options) => h("select", { "aria-label": title }, options.map(([value, name]) => h("option", { value }, name)));
  const bar = (...children) => h("div", { class: "actions" }, ...children);
  const source = select("Signal source", [["", "All sources"], ["audit", "GitHub audit"], ["application", "Application"],
    ["infrastructure", "Infrastructure"]]);
  const time = h("input", { type: "range", min: 0, max: end, value: end, "aria-label": "Historical cutoff" });
  const stamp = h("output"), budget = h("output"), status = h("div", { role: "status" });
  const city = h("div", { class: "district" }), notebook = h("div"), detail = section("Evidence provenance");
  const toolbar = h("div"), result = h("div"), list = section("Available telemetry");
  const confidence = select("Claim confidence", [[.5, "50%"], [.8, "80%"], [.95, "95%"]]);
  const relationship = select("Relationship status", ["inferred", "disputed", "rejected", "unresolved"].map(x => [x, x]));
  const target = select("Link to evidence", []);
  let host, state, selected, reveal;
  document.body.classList.remove("town");
  container.classList.add("casebook");
  container.append(h("h1", {}, "The Blind Investigator"),
    h("p", {}, "Which item should you contain? Follow the receipts. An empty query is not an all-clear."),
    bar(h("label", {}, "Historical cutoff ", time), stamp, button("Start fresh at cutoff", reset),
      button("Advance to cutoff", () => {
        if (state.committed || Number(time.value) <= state.at) {
          status.textContent = "Choose a later minute or start a fresh notebook.";
          return;
        }
        host.desk.advance(Number(time.value));
        state = host.desk.view();
        stamp.textContent = `+${state.at}m`;
        status.textContent = "Clock advanced. Query for new arrivals.";
        render();
      })),
    h("div", { class: "setup" }, budget, toolbar, status), result,
    h("div", { class: "investigation" }, city, detail), notebook, list);
  time.oninput = () => { stamp.textContent = `+${time.value}m selected`; };
  const town = RepoTown.mount(city, { id: "town", data: { name: "demo/investigation", host: false },
    game: { game: "town", seed: trial.seed }, readOnly: true, players: false, playbooks: false,
    islands: false, minimap: false, navigationButtons: false,
    onSelect(entity) {
      const e = state?.evidence.findLast(row => row.source === entity?.id || `house:${row.repo}` === entity?.id);
      if (e) choose(e);
    } });
  window.town = town;
  await town.viewer.ui.ready;
  function choose(e) {
    selected = e;
    render();
  }
  function perform(input) {
    try {
      const before = state.evidence.length;
      host.desk.act(input);
      state = host.desk.view();
      const added = state.evidence.slice(before);
      selected = added.find(e => e.signal) ?? added[0] ?? selected;
      status.textContent = `${input.action} · ${added.length} new receipts`;
    } catch (error) {
      status.textContent = error.message;
      return;
    }
    render();
  }
  function reset() {
    host = blindDesk(history, trial.config);
    host.desk.advance(Number(time.value));
    state = host.desk.view();
    selected = reveal = null;
    source.value = "";
    stamp.textContent = `+${state.at}m`;
    perform({ action: "query" });
  }
  function dashboard() {
    const values = { receipts: state.evidence.length, uncertainty: state.uncertainty,
      queryDollars: state.queryDollars, collectedDollars: state.collectedCost, estimatedImpact: state.nodes.length };
    const rows = Object.entries(values).map(([metric, value]) =>
      ({ id: metric, kind: "trial", metric, value, arm: trial.arm, seed: trial.seed }));
    town.viewer.ui.showStudy({ id: "blind-investigator", metrics: Object.keys(values), rows, steps: trial.steps, seeds: 1 })
      .catch(error => { status.textContent = error.message; });
  }
  function render() {
    const { evidence, remaining, committed } = state;
    const pick = e => h("button", { "aria-pressed": String(selected?.id === e.id), onclick: () => choose(e) }, label(e));
    const command = (title, action) => button(title, () => perform({ action, source: source.value || undefined }));
    budget.textContent = `+${state.at}m · ${remaining.minutes} analyst minutes · ${remaining.attention} attention · ` +
      `${remaining.queries} queries · ${remaining.access} approvals left · ${money(state.queryDollars)} spent / ` +
      `${money(remaining.budget)} left · ${money(state.collectedCost)} collected telemetry`;
    toolbar.replaceChildren(bar(...committed ? [] : [source, command("Query next", "query"), command("Ask team", "request"),
      command("Request 6h access", "access"), button("Commit conclusions", () => {
        host.desk.commit();
        state = host.desk.view();
        status.textContent = "Conclusions locked.";
        render();
      }, true)], button("TownSignal", dashboard)));
    result.replaceChildren();
    if (committed && !reveal) result.append(button("Reveal ground truth", () => {
      reveal = host.desk.reveal();
      render();
    }, true));
    if (reveal) {
      const m = reveal.metrics, costs = host.billing();
      result.append(h("div", { class: "setup" },
        h("h2", {}, "Ground truth · ", reveal.roots.join(", ") || "No incident yet"),
        h("p", { class: `heat ${m.attribution ? "gain" : "loss"}` }, m.attribution ? "Correct attribution" :
          m.falseAttribution ? "Incorrect attribution" : "Attribution unresolved"),
        `Entity recall ${percent(m.entityRecall)} · causal recall ${percent(m.edgeRecall)} · ${m.unnecessary} unnecessary holds · ` +
        `all ingestion ${money(costs.ingestion)} · storage ${money(costs.storage)}`,
        h("p", {}, `Through +${state.at}m: ${reveal.downstream.customerMinutes.toLocaleString()} downstream customer-minutes · ` +
          `${reveal.downstream.blocked} rollouts blocked · ${reveal.downstream.repaired} repaired`),
        h("details", {}, h("summary", {}, `Missing relationships (${reveal.missing.length})`),
          reveal.missing.map(edge => h("div", { class: "heat loss" }, edge))),
        h("details", {}, h("summary", {}, "Affected entities"), reveal.truth.map(text => h("div", {}, text)))));
    }
    const queues = [...new Set(evidence.map(e => e.source))].map(id => ({ id, name: id,
      items: evidence.filter(e => e.source === id).slice(-16).map(e => ({ id: `receipt-${e.id}`, title: label(e) })) }));
    const houses = [...new Set(evidence.map(e => e.repo).filter(Boolean))].map(id =>
      ({ id: `house:${id}`, name: id, type: "Engineering House", neighborhood: "Engineering" }));
    town.viewer.update({ name: "demo/investigation", host: false, queues, houses });
    if (town.viewer.timeTravel) RepoTown.advanceTime("town", { game: 3 });
    town.viewer.setLighting("day");
    if (houses.length) town.viewer.fitEntities([...houses, ...queues].map(row => row.id));
    detail.replaceChildren(h("h3", {}, "Evidence provenance"));
    if (selected) {
      const e = selected;
      detail.append(h("strong", {}, label(e)), h("p", {}, `${e.source} · ${e.org ?? "unknown team"} · ${e.repo ?? "unknown repository"} · ` +
        `${e.actor ?? "unknown actor"} · ${e.origin} × ${e.copies} · ${e.signal ?? "no finding"}`),
      h("small", {}, `Event ${e.eventAt} → observed ${e.observedAt} → ingested ${e.ingestedAt} → discovered ${e.discoveredAt} min`),
      h("p", {}, `Inputs: ${e.inputs.join(", ") || "unknown"} · outputs: ${e.outputs.join(", ") || "unknown"}`));
      if (!committed) {
        const action = (name, action) => button(name, () => perform({ action, id: e.id }));
        target.replaceChildren(...evidence.filter(other => other.id !== e.id).map(other =>
          h("option", { value: other.id }, label(other))));
        detail.append(bar(confidence, button("Attribute", () =>
          perform({ action: "attribute", id: e.id, confidence: Number(confidence.value) }), true),
        action("Inspect", "inspect"), action("Instrument team", "instrument"), action("Escalate", "escalate"),
        action("Contain", "contain"), action("Remediate", "remediate")),
        bar(target, relationship, button("Record link", () =>
          perform({ action: "link", from: e.id, to: Number(target.value), status: relationship.value }))));
      }
    } else detail.append("Query a source to collect evidence. Unavailable evidence remains unknown.");
    const hypotheses = section("Competing hypotheses"), graph = section("Reconstructed graph"), timeline = section("Investigation timeline");
    hypotheses.append(h("p", {}, `Attribution: ${state.root ?? "unknown"} · estimated impact ${state.nodes.length} · ` +
      `${percent(state.uncertainty)} uncertainty · ${state.unknown.length} open references`));
    for (const h0 of state.hypotheses) hypotheses.append(bar(`${h0.subject} · ${percent(h0.confidence)}`,
      ...h0.support.map(id => pick(evidence[id - 1]))));
    const episodes = incidentControls(h, episodeGraph(state), key => messages[key], true);
    episodes.refresh(true);
    const links = state.edges.filter(e => state.nodes.includes(e.from) || e.from === selected?.id || e.to === selected?.id || e.manual);
    for (const edge of links) {
      const correct = reveal?.correctEdges.some(e => e.from === edge.from && e.to === edge.to);
      const verdict = !edge.support.length ? "Unsupported assumption" : !reveal || !["observed", "inferred"].includes(edge.status) ?
        edge.status : correct ? "Correct" : "Incorrect or outside incident";
      graph.append(h("div", { class: `heat ${!edge.support.length || verdict.startsWith("Incorrect") ? "loss" : correct ? "gain" : ""}` },
        `${edgeLabel(edge)} · ${verdict}`, bar(pick(evidence[edge.from - 1]), pick(evidence[edge.to - 1]))));
    }
    if (!links.length) graph.append("No linked evidence selected.");
    timeline.append(h("ol", {}, state.timeline.map(a => h("li", {}, `+${a.at}m · ${a.action} `,
      a.subject ?? a.source ?? (a.id ? `#${a.id}` : a.from ? edgeLabel(a) : "")))),
    h("details", {}, h("summary", {}, "Layers → Episodes"), episodes.el));
    notebook.replaceChildren(h("div", { class: "grid" }, hypotheses, graph, timeline));
    const otel = investigationTelemetry(evidence);
    list.replaceChildren(h("h3", {}, `Available telemetry · ${evidence.length} receipts`),
      h("table", { class: "evidence" }, h("thead", {}, h("tr", {}, ["Source", "Evidence", "Finding", "Origin", "Event / observed / ingested / discovered (min)"]
        .map(text => h("th", {}, text)))), h("tbody", {}, evidence.map(e => h("tr", {}, h("td", {}, e.source),
        h("td", {}, pick(e)), h("td", {}, e.signal ?? "Unknown"), h("td", {}, `${e.origin} × ${e.copies}`),
        h("td", {}, [e.eventAt, e.observedAt, e.ingestedAt, e.discoveredAt].join(" / ")))))),
      ["logs", "traces", "metrics"].map(kind => h("details", { ontoggle(event) {
        const panel = event.currentTarget;
        if (panel.open) panel.querySelector("pre").textContent = JSON.stringify(otlp(otel, kind), null, 2);
      } }, h("summary", {}, `OpenTelemetry ${kind}`), h("pre"))));
  }
  reset();
}
