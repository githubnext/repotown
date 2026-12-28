import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";
import { emptyCity } from "../src/engine/picker.js";

cityTest("OTel feeds follow delivered workflow evidence without airport metrics and disappear on expiration", async ({ navigate, evaluate }) => {
  const data = { ...emptyCity("sample/feeds"), deployments: [{ id: "site" }], issues: [{ id: "otel:center" }],
    agents: ["writer", "silent"].map(id => ({ id, engine: "copilot", workflow: { model: "router/balanced", outputs: [] } })),
    flows: [{ from: "silent", to: "site", label: "otel-feed" }] };
  const game = { seed: 13, production: { delay: 0, observability: { metrics: false, traces: false, errorsOnly: false,
    logs: false, logTTL: 24, services: { writer: { logs: true } } } } };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data, game }))}`);
  const result = await evaluate(async ({ town, RepoTown }) => {
    const v = town.viewer, layers = v.el.querySelector(".ccity-layers");
    const wait = async fn => {
      for (let i = 0; i < 100; i++) { if (fn()) return; await new Promise(requestAnimationFrame); }
      throw new Error(`Waiting for feed: ${layers.innerText} · ${v.world.production?.at}`);
    };
    await v.ui.ready;
    const station = () => v.model.entities.find(e => e.kind === "observatory");
    await wait(() => station());
    const center = station().id, original = v.layout.lots.get(center);
    if (!original || v.model.byId.get("otel:center").kind !== "issue") throw new Error("Station replaced a repository lot");
    const show = () => v.el.querySelector('[title="Layers"]').click();
    show();
    // The collector lot can appear before the analytics worker activates its layer.
    const toggle = () => layers.querySelector('[data-layer="repotown.otel:feeds"]');
    const count = () => toggle()?.parentElement.lastChild.textContent;
    await wait(() => count() === "0");
    const source = layers.querySelector('[aria-label="OTel source"]');
    const initial = toggle().checked;
    toggle().click();
    await wait(() => layers.innerText.includes("No retained signals"));
    v.world.dispatch("silent");
    v.world.dispatch("writer");
    const advance = wall => RepoTown.advanceTime(v.debugId, { wall });
    advance(8);
    await wait(() => count() === "1" && v.world.production.at >= 4.75 && !v.world.productionPending);
    const choices = [...source.options].map(o => o.value);
    const lot = v.layout.lots.get(center);
    if (!lot || original.x !== lot.x || original.z !== lot.z || v.model.entities.filter(e => e.kind === "observatory").length !== 1)
      throw new Error("Dispatch moved or duplicated the station");
    const drawn = v.snapshot();
    toggle().click();
    const changed = drawn !== v.snapshot();
    toggle().click();
    await wait(() => source.clientWidth);
    layers.querySelector(".ccity-layer-controls button").click();
    const dock = () => v.el.querySelector(".ccity-otel-view");
    await wait(() => dock()?.dataset.view === "Logs" && dock().textContent.includes("gen_ai.request.model"));
    const selected = dock().querySelector('[aria-label="Service"]').value;
    if (!v.world.observe({ action: "configure", policy: { offline: true } })) throw new Error("Collector still busy");
    show();
    advance(2);
    await wait(() => layers.innerText.includes("Collector offline"));
    const offline = count();
    advance(10);
    await wait(() => count() === "0" && source.hidden);
    layers.querySelector(".ccity-layer-controls button:last-child").click();
    await wait(() => dock()?.dataset.view === "Collector" && dock().querySelector('[aria-label="writer logs"]'));
    return { initial, changed, choices, selected, offline, map: v.minimap() };
  });
  assert.deepEqual(result, { initial: false, changed: true, choices: ["writer"], selected: "writer", offline: "1", map: false });
});

cityTest("Clover runs bounded local OTel queries on retained evidence only", async ({ navigate, evaluate }) => {
  const data = { ...emptyCity("sample/chat"), deployments: [{ id: "site" }],
    agents: [{ id: "writer", engine: "copilot", workflow: { model: "router/balanced", outputs: [] } }] };
  const game = { seed: 13, production: { delay: 0, observability: { traces: false, errorsOnly: false, logs: true,
    services: { writer: { metrics: false }, airport: { logs: false } } } } };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data, game }))}`);
  const result = await evaluate(async ({ town, document, RepoTown }) => {
    const v = town.viewer;
    await v.ui.ready;
    const wait = async check => {
      for (let i = 0; i < 120; i++) { if (check()) return; await new Promise(requestAnimationFrame); }
      throw new Error(`Waiting for Clover evidence at ${v.world.production?.at}`);
    };
    await wait(() => v.world.production?.otel);
    v.world.dispatch("writer");
    RepoTown.advanceTime(v.debugId, { wall: 9 });
    await wait(() => v.world.production.at >= 5 && !v.world.productionPending);
    document.querySelector(".clover-toggle").click();
    const input = document.querySelector(".clover-line input");
    const chat = text => {
      input.value = text;
      input.form.requestSubmit();
      return document.querySelector(".clover-log").lastElementChild.textContent;
    };
    const sql = "SELECT SUM(requests) AS served FROM otelMetrics WHERE service = 'airport' AND complete";
    const at = v.world.production.at;
    return {
      help: chat("/otel"), tables: chat("/otel tables"),
      expected: v.minimapQuery(sql)[0].served, sum: chat(`/otel ${sql}`),
      limited: chat("/otel SELECT at FROM otelMetrics ORDER BY at DESC"),
      logs: chat("/otel SELECT gen_ai_agent_name, gen_ai_request_model FROM otelLogs WHERE service = 'writer'"),
      missing: chat("/otel SELECT COUNT(*) AS failures FROM otelSpans WHERE error"),
      unknown: chat("/otel SELECT failed FROM otelServices WHERE service = 'writer'"),
      blocked: chat("/otel SELECT id FROM otelSpans UNION SELECT id FROM production"),
      invalid: chat("/otel DELETE FROM otelMetrics"),
      literal: chat("/otel SELECT 'a  #42' AS note FROM otelCollector"),
      linked: !!document.querySelector(".clover-log > :last-child a, .clover-log > :last-child button"),
      unchanged: v.world.production.at === at && document.activeElement === input,
    };
  });
  assert.match(result.help, /SELECT service, status/);
  assert.match(result.tables, /otelHistograms.*otelLogs.*otelCollector/);
  assert.ok(result.expected > 0 && result.sum.includes(`served: ${result.expected}`), JSON.stringify(result));
  assert.match(result.limited, /Showing the first 10/);
  assert.match(result.logs, /gen_ai_agent_name: "writer".*gen_ai_request_model: "router\/balanced"/);
  assert.match(result.missing, /No matching rows.*zero failures/);
  assert.match(result.unknown, /failed: unknown/);
  assert.match(result.blocked, /unknown table production/);
  assert.match(result.invalid, /query syntax error/);
  assert.ok(result.literal.includes("a  #42"));
  assert.ok(!result.linked && result.unchanged);
});

cityTest("Observability joins retained airport intervals to trace, map, investigation and collector policy", async ({ navigate, evaluate }) => {
  await navigate("?demo&production&cityTime&observability&dashboard=repotown.otel:overview");
  const result = await evaluate(async ({ town, document, RepoTown }) => {
    const v = town.viewer;
    const frame = () => new Promise(requestAnimationFrame);
    const dock = () => v.el.querySelector(".ccity-otel-view");
    async function wait(condition, label) {
      for (let i = 0; i < 64; i++) { if (condition()) return; await frame(); }
      throw new Error(`${label} · ${v.el.querySelector(".ccity-dashboard")?.textContent.slice(-500)}`);
    }
    const button = name => [...dock().querySelectorAll("button")].find(b => b.textContent.startsWith(name));
    const click = name => {
      const target = button(name);
      target.scrollIntoView({ block: "center", behavior: "instant" });
      const { x, y, width, height } = target.getBoundingClientRect();
      if (!target.contains(document.elementFromPoint(x + width / 2, y + height / 2)))
        throw new Error(`Control is obscured: ${name}`);
      target.click();
    };
    const field = name => dock().querySelector(`[aria-label="${name}"]`);
    await v.ui.ready;
    await wait(() => v.world.production?.otel && dock(), "dashboard");
    const advance = wall => RepoTown.advanceTime(v.debugId, { wall });
    await wait(() => v.el.querySelector('[data-panel="queue"]'), "initial worker snapshot");
    advance(8);
    await wait(() => v.world.production.at >= 4.75 && v.world.production.otel.exemplars.length &&
      dock().textContent.includes(`0 h–${v.world.production.at} h`) && dock().querySelector("dd")?.textContent !== "—", "samples");
    const airport = v.world.model.entities.find(e => e.kind === "deployment").id;
    const rows = v.minimapQuery("SELECT recordId, service, requests FROM otelMetrics WHERE service = 'airport'");
    const map = v.minimapQuery(v.minimapLayers().find(l => l.id === "observability").query);
    const center = v.model.entities.find(e => e.kind === "observatory");
    if (!map.some(r => r.id === center.id && r.title === center.label)) throw new Error("Map missing collector");
    click("Metrics");
    click("Pin evidence");
    click("Exemplar");
    const trace = dock().querySelector("[data-span]").dataset.span;
    if (!dock().textContent.includes("· Critical")) throw new Error("No critical path");
    click("Show in town");
    const applied = v.minimapLayer();
    click("Related logs");
    const related = dock().textContent.includes("All retained logs");
    click("Incidents");
    const pinned = dock().textContent.includes("Pinned evidence · 1/16");
    click("Traces");
    if (dock().querySelector("[data-span]")?.dataset.span !== trace) throw new Error("Lost trace context");
    click("Collector");
    const input = field("Head rate (0–1)");
    input.focus();
    input.value = ".25";
    advance(10);
    await wait(() => v.world.production.at >= 10.75, "next frame");
    const preserved = input === document.activeElement && input.valueAsNumber === .25;
    click("Apply policy");
    const status = dock().querySelector('[role="status"]').textContent;
    if (!status.includes("requested")) throw new Error(`Policy not accepted: ${status}`);
    advance(14);
    await wait(() => v.world.production.otel.policy.head === .25, "policy");
    await wait(() => v.el.querySelector('[data-panel="queue"] svg'), "worker chart");
    click("Incident drill");
    const lab = v.el.querySelector('dialog[aria-label="Incident lab"][open]');
    const act = name => [...lab.querySelectorAll("button")].find(b => b.textContent === name).click();
    act("Start shift");
    act("Next 15 min");
    const symptom = [...lab.querySelectorAll("label")].find(l => l.textContent.includes("v2 · batch"));
    symptom.querySelector("input").click();
    lab.querySelector('[aria-label="Hypothesis"]').value = "regression";
    for (const name of ["Record hypothesis", "Roll back", "Next 15 min", "Verify recovery", "Finish shift"]) act(name);
    if (!lab.textContent.includes("Recovered within budget") || !lab.textContent.includes("next challenge tier 2"))
      throw new Error(lab.textContent);
    lab.close();
    click("Services");
    click("Inspect");
    return { rows, map, airport, trace, applied, related, pinned, preserved,
      selected: RepoTown.query(v.debugId, "navigation").selected };
  });

  assert.ok(result.rows.length && result.rows.every(r => r.recordId && r.id === result.airport));
  assert.ok(result.map.some(r => r.id === result.airport));
  assert.equal(result.selected, result.airport);
  assert.equal(result.applied, "observability");
  assert.ok(result.trace && result.related && result.pinned && result.preserved);
});

cityTest("The production inspector installs the Center; a narrow read-only viewer can inspect but not configure it", async ({ navigate, evaluate, send }) => {
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
    await navigate("?demo&production&cityTime");
    const result = await evaluate(async ({ document, town, RepoTown }) => {
      const v = town.viewer;
      async function wait(condition) {
        for (let i = 0; i < 60; i++) { if (condition()) return; await new Promise(requestAnimationFrame); }
        throw new Error("Waiting for Observability Center");
      }
      await v.ui.ready;
      await wait(() => v.world.production);
      const airport = v.world.model.entities.find(e => e.kind === "deployment").id;
      const station = () => v.model.entities.find(e => e.kind === "observatory");
      if (station()) throw new Error("Station visible before installation");
      v.inspect(airport);
      const install = v.el.querySelector('[data-control="airport.observe"]');
      const label = install.textContent;
      install.click();
      RepoTown.advanceTime(v.debugId, { wall: 2 });
      await wait(() => station() && v.el.querySelector(".ccity-otel-view nav:not([hidden])"));
      const center = station().id, lot = v.layout.lots.get(center), site = v.layout.lots.get(airport);
      if (v.world.model.byId.has(center) || !site.airport || lot.x === site.x && lot.z === site.z)
        throw new Error("Expected a separate, viewer-only receiving station");
      const sample = RepoTown.query(v.debugId, { what: "tile", ref: center });
      if (sample.contribution !== "repotown.tiles:observatory" || !sample.triangles) throw new Error("No dish geometry");
      v.el.querySelector(`button[data-id="${center}"]`).click();
      await wait(() => v.el.querySelector(".ccity-otel-view")?.dataset.view === "Collector");
      const box = document.createElement("div");
      box.style.cssText = "position:fixed;inset:0;width:344px";
      document.body.append(box);
      const viewer = RepoTown.view(box, null, { world: v.world, readOnly: true, active: false, sound: false });
      await viewer.ui.ready;
      await wait(() => box.querySelector(".ccity-otel-view"));
      const dock = box.querySelector(".ccity-otel");
      viewer.inspect(center);
      await wait(() => box.querySelector(".ccity-otel-view")?.dataset.view === "Collector");
      const result = [label, dock.scrollWidth <= dock.clientWidth, !!dock.querySelector("form")];
      viewer.destroy();
      box.remove();
      return result;
    });
    assert.deepEqual(result, ["Build Observability Center", true, false]);
});
