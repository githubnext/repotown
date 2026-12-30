import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

const overview = '[data-dashboard="repotown.ai-trust:overview"]';

cityTest("Creative and Town show AI trust by default, but Demo does not", async ({ evaluate, navigate }) => {
  // The cityTest fixture starts in Demo.
  assert.equal(await evaluate(({ document }, selector) => !!document.querySelector(selector), overview), false);

  const open = () => evaluate(async (window, selector) => {
    const { town, document } = window;
    const frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await town.viewer.ui.ready;
    let button;
    for (let i = 0; i < 120 && !(button = document.querySelector(selector)); i++) await frames2();
    if (!button) return null;
    button.click();
    const dock = document.querySelector(".ccity-ai-trust");
    for (let i = 0; i < 120 && !dock.querySelector("[data-resident]"); i++) await frames2();
    const residents = [...dock.querySelectorAll("[data-resident]")].map(point => point.dataset.resident);
    const beliefs = dock.querySelector(".ccity-trust-population").textContent;
    const timeline = dock.querySelectorAll(".ccity-trust-nav button")[1];
    timeline.click();
    for (let i = 0; i < 120 && !dock.querySelector(".ccity-trust-view dd"); i++) await frames2();
    return { residents, beliefs, readings: dock.querySelector(".ccity-trust-view").textContent };
  }, overview);
  for (const path of ["?creative&cityTime", "?town&cityTime",
    `?creative&cityTime&config=${encodeURIComponent(JSON.stringify({ game: { features: { sessions: false } } }))}`]) {
    await navigate(path);
    const result = await open();
    assert.ok(result, path);
    assert.deepEqual(result.residents, ["ducky-1", "ducky-2", "mona"]);
    assert.match(result.beliefs, /Trust.*Distrust/);
    assert.match(result.readings, /Active users.*Delegation.*Average trust.*Average distrust/);
  }
});

cityTest("Creative honors explicit AI trust settings and an empty simulation", async ({ evaluate, navigate }) => {
  await navigate(`?creative&cityTime&config=${encodeURIComponent(JSON.stringify({ game: { simulation: { aiTrust: { verificationMinutes: 30 } } } }))}`);
  assert.deepEqual(await evaluate(async ({ town, document }, selector) => {
    await town.viewer.ui.ready;
    const frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (let i = 0; i < 120 && !document.querySelector(selector); i++) await frames2();
    return [!!document.querySelector(selector), town.viewer.world.game.simulation.aiTrust.verificationMinutes];
  }, overview), [true, 30]);
  await navigate(`?creative&cityTime&config=${encodeURIComponent(JSON.stringify({ game: { simulation: {} } }))}`);
  assert.deepEqual(await evaluate(async ({ town, document }, selector) => {
    await town.viewer.ui.ready;
    return [!!document.querySelector(selector), town.viewer.world.playbooks.aiTrust()];
  }, overview), [false, null]);
});

cityTest("AI trust is opt-in and lets keyboard users inspect overlapping developers, evidence and costs", async ({ evaluate, send }) => {
  const population = await evaluate(async window => {
    const { RepoTown, document, frames2 } = window;
    const selector = '[data-dashboard="repotown.ai-trust:overview"]';
    const ordinary = !!document.querySelector(selector);
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;z-index:1000";
    document.body.append(box);
    const source = RepoTown.createWorld({ name: "sample/trust" }, { seed: 4, simulation: { aiTrust: {} } });
    const first = { id: "mona", team: "ui", trust: 0.8, distrust: 0.75, opportunities: 0, delegations: 0, verified: 0,
      beliefs: [], events: [], decisions: [] };
    const sample = { residents: [first, { ...first, id: "ducky", team: "api", opportunities: 4, delegations: 3, verified: 1,
      beliefs: [{ agent: "copilot", task: "db", trust: 0.6, distrust: 0.7, usefulness: 0.4, reliability: 0.5, verificationMinutes: 30, count: 1 }],
      events: [{ at: 32500, agent: "copilot", task: "db", outcome: "incident", work: "<sample>", revision: 1, direct: false, trust: 0.6, distrust: 0.7 }],
      decisions: [{ at: 32400, target: "issue", task: "db", action: "delegate", mandatory: true,
        selected: { rule: "town.delegate", reviews: 2 }, offers: [
        { action: "code", rule: "town.code", score: 6, parts: { skill: 2 }, expectedMinutes: 90, pay: 5 },
        { action: "delegate", rule: "town.delegate", score: 3, parts: { distrust: -5 }, expectedMinutes: 45, pay: 2, reviews: 1 },
        { action: "delegate", rule: "town.delegate", score: 4, parts: { distrust: -3 }, expectedMinutes: 45, pay: 2, reviews: 2, reviewRoute: "human" },
      ] }] }], timeline: [{ time: 32400, active: 0, delegationRate: null }, { time: 32500, active: 1, delegationRate: 0.75, backlog: 2 }],
      economy: { tokens: 2000, debt: 12, incidentCost: 42, net: -20 } };
    const playbooks = Object.create(source.playbooks, { aiTrust: { value: () => sample } });
    const world = Object.create(source, { playbooks: { value: playbooks } });
    const viewer = RepoTown.view(box, null, { world, sound: false, motion: false, active: false });
    await viewer.ui.ready;
    for (let i = 0; i < 60 && !box.querySelector(selector); i++) await frames2();
    box.querySelector(selector).click();
    const dock = box.querySelector(".ccity-ai-trust");
    for (let i = 0; i < 60 && !dock.querySelector('[data-panel="economy"] td'); i++) await frames2();
    const point = dock.querySelector('[data-resident="ducky"]');
    dock.querySelector('[data-resident="mona"]').focus();
    window.trustTest = { dock, box, viewer };
    return { ordinary, coords: [point.style.left, point.style.bottom], points: dock.querySelectorAll("[data-resident]").length,
      empty: dock.textContent.includes("No delegation opportunity"), name: point.getAttribute("aria-label") };
  });
  assert.deepEqual(population, { ordinary: false, coords: ["75%", "80%"], points: 2, empty: true,
    name: "ducky · Distrust 75% · Trust 80% · Delegated 75%" });
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", {
    type, key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39,
  });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
  const inspected = await evaluate(async ({ trustTest, frames2 }) => {
    const { dock, box, viewer } = trustTest;
    box.style.width = "344px";
    await frames2();
    const narrow = dock.clientWidth > 0 && dock.scrollWidth <= dock.clientWidth;
    const text = dock.querySelector(".ccity-trust-population").textContent;
    const picked = [...dock.querySelectorAll("[data-chosen]")].map(el => el.textContent);
    const escaped = !dock.querySelector("sample");
    const team = dock.querySelector("select");
    team.value = "ui";
    team.dispatchEvent(new Event("change"));
    const visible = [...dock.querySelectorAll("[data-resident]")].map(p => p.dataset.resident);
    const [, timeline, economy] = dock.querySelectorAll(".ccity-trust-nav button");
    timeline.click();
    const plots = [...dock.querySelectorAll(".ccity-dashboard-chart")].filter(el => el.clientHeight > 0).length;
    const rates = dock.querySelector(".ccity-trust-view").textContent;
    economy.click();
    const ledger = dock.querySelector('[data-panel="economy"]');
    const result = { narrow, text, picked, escaped, visible, plots, rates, costs: ledger.clientHeight > 0 && ledger.textContent, time: viewer.world.time };
    viewer.destroy();
    box.remove();
    return result;
  });
  assert.ok(inspected.narrow && inspected.escaped);
  assert.match(inspected.text, /Delegated 3 of 4.*required by policy.*town\.code.*90 min.*town\.delegate.*2 coins.*distrust: -3/);
  assert.equal(inspected.picked.length, 1);
  assert.match(inspected.picked[0], /Reviews: 2.*Route: human/);
  assert.match(inspected.text, /copilot · db.*Verify 30 min.*incident · Reported.*<sample>/);
  assert.deepEqual(inspected.visible, ["mona"]);
  assert.equal(inspected.plots, 3);
  assert.match(inspected.rates, /Delegation75%.*Review backlog2/);
  assert.match(inspected.costs, /AI tokens2,000.*Technical debt12.*Modeled incident cost42.*Net benefit-20/);
  assert.equal(inspected.time, 0);
});
