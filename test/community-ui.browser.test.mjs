import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

const scenario = options => `?creative&cityTime&config=${encodeURIComponent(JSON.stringify({
  game: { seed: 42, simulation: { organization: {}, community: { pullsPerWeek: 8 } }, ...options },
}))}`;

cityTest("Community health invests resident time and exposes knowledge, relationships and career in the town", async ({ navigate, evaluate }) => {
  const selector = '[data-dashboard="repotown.community:health"]';
  assert.equal(await evaluate(({ document }, selector) => !!document.querySelector(selector), selector), false);
  await navigate(scenario({}));
  const result = await evaluate(async ({ town, document, RepoTown }, selector) => {
    const v = town.viewer;
    const wait = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    await v.ui.ready;
    for (let i = 0; i < 60 && !document.querySelector(selector); i++) await wait();
    document.querySelector(selector).click();
    const dock = document.querySelector(".ccity-community-view");
    const choose = (name, value) => {
      const field = dock.querySelector(`[aria-label="${name}"]`);
      field.value = value;
      field.dispatchEvent(new Event("change"));
    };
    const start = dock.querySelector("button");
    const work = async (action, seconds) => {
      choose("Intervention", action);
      start.click();
      const busy = start.disabled;
      RepoTown.advanceTime(v.debugId, { wall: seconds });
      await wait();
      return busy;
    };
    const busy = await work("document", 2);
    choose("Contributor", "ducky-2");
    await work("read", 2);
    choose("Intervention", "mentor");
    choose("Learner", "mona");
    await work("mentor", 2);
    for (let i = 0; i < 60 && !dock.textContent.includes("mentored"); i++) await wait();
    const rows = {};
    v.minimap(true);
    document.querySelector(".ccity-town-layer input").click();
    for (const id of ["knowledge", "ownership", "social", "mentorship"]) {
      v.minimapLayer(id);
      await wait();
      rows[id] = v.minimapQuery(v.minimapLayers().find(l => l.id === id).query);
    }
    document.querySelector(".ccity-minimap canvas").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    const mapText = document.querySelector(".ccity-map-data").textContent;
    document.querySelector(".ccity-map-data").close();
    v.inspect("ducky-2");
    return { busy, rows, mapText, text: dock.textContent, inspector: document.querySelector(".ccity-details .ccity-pb-activity").textContent };
  }, selector);
  assert.equal(result.busy, true);
  assert.match(result.text, /documentation .* by ducky-1/);
  assert.match(result.inspector, /Career history.*Knowledge.*Relationships.*mona/);
  assert.match(result.mapText, /learner · from ducky-2/);
  assert.ok(result.rows.knowledge.some(r => r.id === "ducky-2" && r.value > 0));
  assert.ok(result.rows.ownership.some(r => r.status === "sole"));
  assert.ok(result.rows.social.some(r => r.id === "ducky-2" && r.value.includes("mona")));
  assert.ok(result.rows.mentorship.some(r => r.id === "mona" && r.status === "learner" && r.value.includes("ducky-2")));
  await navigate(scenario({ features: { npcEditor: false } }));
  assert.equal(await evaluate(async ({ town, document }, selector) => {
    await town.viewer.ui.ready;
    for (let i = 0; i < 60 && !document.querySelector(selector); i++) await new Promise(requestAnimationFrame);
    document.querySelector(selector).click();
    return document.querySelector(".ccity-community-view button").checkVisibility();
  }, selector), false);
});

cityTest("Invite and promotion are separate, explicit decisions for an eligible outside successor", async ({ evaluate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
  const result = await evaluate(async ({ RepoTown: C, document, frames2 }) => {
    const world = C.createWorld({ ...C.emptyCity("sample/career"), people: [{ id: "ada", avatar: "mona" }], pulls: [], issues: [] },
      { seed: 42, step: 1 / 30, simulation: { meetings: [], flakePercent: 0,
        community: { pullsPerWeek: 21, newcomerPercent: 0, mergedReturnPercent: 100 },
        organization: { onboardingPercent: 100, exitPerTenThousand: 0 } } });
    world.playbooks.enable(C.playbooks[1], ["ada"]);
    for (let i = 0; i < 3 * C.economy.dayLength / world.game.step; i++) world.step();
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;width:344px";
    document.body.append(box);
    const viewer = C.view(box, null, { world, sound: false, active: false });
    await viewer.ui.ready;
    const selector = '[data-dashboard="repotown.community:health"]';
    for (let i = 0; i < 60 && !box.querySelector(selector); i++) await frames2();
    box.querySelector(selector).click();
    const dock = box.querySelector(".ccity-community-view");
    const person = dock.querySelector('[aria-label="Contributor"]');
    const candidate = () => world.playbooks.organization().actors.find(a => a.origin === "outside" && a.merges && a.pulls > 1);
    person.value = candidate().id;
    person.dispatchEvent(new Event("change"));
    const start = dock.querySelector("button");
    start.click();
    const invited = candidate();
    start.click();
    const promoted = candidate();
    const vacancy = !dock.querySelector("[data-warning]").hidden && dock.querySelector("[data-warning]").textContent.includes("No active maintainer");
    await frames2();
    const narrow = dock.clientWidth > 0 && dock.scrollWidth <= dock.clientWidth;
    viewer.destroy();
    box.remove();
    return [invited.invited, invited.maintainer, promoted.stage, promoted.access, vacancy, narrow];
  });
  assert.deepEqual(result, [true, false, "maintainer", "read", false, true]);
});
