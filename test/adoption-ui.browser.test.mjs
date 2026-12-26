import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";
import example from "../public/examples/adoption.json" with { type: "json" };

cityTest("Product adoption connects cohort readings to user lots and charges resident time for investments", async ({ navigate, evaluate, send }) => {
  const selector = '[data-dashboard="repotown.adoption:overview"]';
  assert.equal(await evaluate(({ document }, selector) => !!document.querySelector(selector), selector), false);
  await send("Emulation.setDeviceMetricsOverride", { width: 1024, height: 760, deviceScaleFactor: 1, mobile: false });
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify(example))}`);
  const result = await evaluate(async ({ document, town, RepoTown }, selector) => {
    const v = town.viewer, board = v.world.playbooks;
    const wait = () => new Promise(requestAnimationFrame);
    await v.ui.ready;
    for (let i = 0; i < 60 && !document.querySelector(selector); i++) await wait();
    document.querySelector(selector).click();
    const dock = document.querySelector(".ccity-adoption");
    const tab = name => [...dock.querySelectorAll("nav button")].find(b => b.textContent === name).click();
    const choose = (label, value) => {
      const field = dock.querySelector(`[aria-label="${label}"]`);
      field.value = value;
      field.dispatchEvent(new Event("change"));
    };
    const act = () => dock.querySelector("article:not([hidden]) button").click();
    const bars = () => [...dock.querySelectorAll("[data-panel=funnel] li")].map(row =>
      Number(row.lastElementChild.textContent.replaceAll(",", "")));
    for (let i = 0; i < 60 && !bars().length; i++) await wait();
    const initial = bars();
    RepoTown.advanceTime(v.debugId, { wall: 120 });
    const { metrics, history, cohorts } = board.adoption();
    for (let i = 0; i < 60 && bars()[2] !== metrics.active; i++) await wait();
    const funnel = bars(), curve = dock.querySelector("[data-panel=curve] pre").textContent;
    const rows = [...dock.querySelectorAll("[data-panel=cohorts] tbody tr")].map(r => [...r.cells].map(c => c.textContent));
    tab("Demand");
    const reports = dock.querySelector("[data-panel=demand-reports] pre").textContent;
    const pressure = dock.querySelector("[data-panel=demand-pressure] pre").textContent;
    const capabilities = [...dock.querySelectorAll("[data-panel=demand-capabilities] tbody tr")].map(r => r.cells[1].textContent);
    const errors = [...dock.querySelectorAll('[role="alert"]')].map(el => el.textContent);
    tab("Decisions");
    choose("Resident", "howl");
    choose("Decision", "reliability");
    act();
    choose("Decision", "rapid");
    act();
    choose("Decision", "onboarding");
    act();
    const { priority, cadenceDays } = board.adoption();
    const busy = dock.querySelector("article:not([hidden]) button").disabled;
    document.querySelector('[data-dashboard="repotown.community:health"]').click();
    const community = document.querySelector(".ccity-community-view").textContent;
    RepoTown.advanceTime(v.debugId, { wall: 8 });
    const onboarding = board.adoption().metrics.onboarding;
    document.querySelector(selector).click();
    tab("Demand");
    const layer = v.minimapLayers().find(l => l.id === "demand");
    const lots = v.minimapQuery(layer.query);
    const report = dock.querySelector('[aria-label="Open user work"]');
    const issue = report.value, title = report.selectedOptions[0].textContent;
    act();
    return { initial, funnel, metrics, history, cohorts, curve, rows, priority, cadenceDays, busy, community, onboarding,
      reports, pressure, capabilities, lots, issue, title, selected: RepoTown.query(v.debugId, "navigation").selected, errors };
  }, selector);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.initial, [9500, 0, 500, 0, 0]);
  assert.deepEqual(result.funnel, ["potential", "trial", "active", "dormant", "former"].map(key => result.metrics[key]));
  assert.ok(result.history.length >= 2 && result.history.every(row => result.curve.includes(`${row.day} d: ${row.active}`)));
  const series = (label, read) => [label, ...result.history.map(row => `${row.day} d: ${read(row)}`)].join("\n");
  assert.equal(result.reports, `${series("Churn", r => r.churn)}\n\n${series("Reports", r => r.reports)}`);
  assert.equal(result.pressure, series("Pressure", r => `${(r.pressure * 100).toFixed(1)} %`));
  assert.equal(result.capabilities.reduce((sum, count) => sum + Number(count.replaceAll(",", "")), 0), result.metrics.unmet);
  for (const cohort of result.cohorts) {
    const row = result.rows.find(r => r[0] === cohort.id);
    assert.deepEqual(row.slice(1), [cohort.need, String(cohort.active), `${(cohort.retention * 100).toFixed(1)} %`, `${(cohort.satisfaction * 100).toFixed(1)} %`]);
  }
  assert.deepEqual([result.priority, result.cadenceDays, result.busy], ["reliability", 1, true]);
  assert.match(result.community, /Invest in onboarding · howl · 120 min left/);
  assert.ok(result.onboarding > result.metrics.onboarding);
  assert.ok(result.lots.some(lot => lot.id === result.issue && result.title.includes(lot.title)));
  assert.equal(result.selected, result.issue);

  await send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
  const readOnly = await evaluate(async ({ document, town, RepoTown }, selector) => {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;width:344px";
    document.body.append(box);
    const viewer = RepoTown.view(box, null, { world: town.viewer.world, editor: false, sound: false, active: false });
    await viewer.ui.ready;
    for (let i = 0; i < 60 && !box.querySelector(selector); i++) await new Promise(requestAnimationFrame);
    if (!box.querySelector(".ccity-adoption-view")) box.querySelector(selector).click();
    const dock = box.querySelector(".ccity-adoption");
    [...dock.querySelectorAll("nav button")].find(b => b.textContent === "Decisions").click();
    const result = [dock.clientWidth > 0 && dock.scrollWidth <= dock.clientWidth, dock.querySelector('[aria-label="Decision"]').checkVisibility()];
    viewer.destroy();
    box.remove();
    return result;
  }, selector);
  assert.deepEqual(readOnly, [true, false]);
});
