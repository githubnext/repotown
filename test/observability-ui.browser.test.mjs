import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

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
      v.inspect(v.world.model.entities.find(e => e.kind === "deployment").id);
      const install = v.el.querySelector('[data-control="airport.observe"]');
      const label = install.textContent;
      install.click();
      RepoTown.advanceTime(v.debugId, { wall: 2 });
      await wait(() => v.world.production.otel && v.el.querySelector(".ccity-otel-view nav:not([hidden])"));
      const box = document.createElement("div");
      box.style.cssText = "position:fixed;inset:0;width:344px";
      document.body.append(box);
      const viewer = RepoTown.view(box, null, { world: v.world, readOnly: true, active: false, sound: false });
      await viewer.ui.ready;
      await wait(() => box.querySelector(".ccity-otel-view"));
      const dock = box.querySelector(".ccity-otel");
      dock.querySelector('[data-key="Collector"]').click();
      const result = [label, dock.scrollWidth <= dock.clientWidth, !!dock.querySelector("form")];
      viewer.destroy();
      box.remove();
      return result;
    });
    assert.deepEqual(result, ["Build Observability Center", true, false]);
});
