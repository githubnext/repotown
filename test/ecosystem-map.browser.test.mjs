import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("The Trusted Maintainer shows decision-time evidence only to the appropriate audience", async ({ evaluate, navigate }) => {
  await navigate("?demo&cityTime&incident=trusted");
  const result = await evaluate(async ({ town }) => {
    const v = town.viewer, get = s => v.el.querySelector(s);
    const frame = () => new Promise(r => requestAnimationFrame(r));
    await v.ui.ready;
    get('[title="Layers"]').click();
    await frame();
    get('[data-layer="repotown.hud:layers.episodes"]').click();
    await frame();
    const event = get('[aria-label="Trace event"]');
    const decision = [...event.options].find(o => o.text.includes("security-decision · anchor@1.0.9"));
    event.value = decision.value;
    event.dispatchEvent(new Event("change"));
    const trace = get(".ccity-provenance ol").innerText;
    const source = get('[aria-label="Evidence source"]');
    source.value = "public";
    source.dispatchEvent(new Event("change"));
    return { trace, visible: event.textContent, now: v.world.ecosystem.now };
  });
  assert.match(result.trace, /direct · objection/);
  assert.match(result.trace, /identity assurance/);
  assert.match(result.trace, /Proceed without verification · Trust .*fatigue .*review load/);
  assert.doesNotMatch(result.visible, /security-decision|inspected|impersonation|suspected/);
  assert.equal(result.now, 14 * 1440);
});

cityTest("Episodes replays investigator and participant evidence without changing the deployed town", async ({ evaluate, navigate }) => {
  await navigate("?demo&cityTime&incident=ordinary");
  const result = await evaluate(async ({ town }) => {
    const v = town.viewer, get = s => v.el.querySelector(s);
    const frame = () => new Promise(r => requestAnimationFrame(r));
    const change = (label, value, type = "change") => {
      const element = get(`[aria-label="${label}"]`);
      element.value = value;
      element.dispatchEvent(new Event(type));
    };
    await v.ui.ready;
    get('[title="Layers"]').click();
    await frame();
    get('[data-layer="repotown.hud:layers.episodes"]').click();
    await frame();
    const trace = () => get(".ccity-provenance ol").innerText;
    const causes = trace();
    const event = get('[aria-label="Trace event"]');
    const origin = [...event.options].find(o => o.text.includes("available · anchor@1.0.1"));
    change("Trace event", origin.value);
    change("Trace direction", "forward");
    change("Trace links", "materials");
    const impact = trace();
    change("Evidence minute", "600", "input");
    const early = trace();
    change("Evidence source", "npc");
    change("Participant ID", "pip", "input");
    const participant = event.textContent;
    change("Evidence source", "public");
    const publicLog = event.textContent;
    get(".ccity-layers").close();
    const dashboard = '[data-dashboard="repotown.provenance:overview"]';
    for (let i = 0; i < 120 && !get(dashboard); i++) await frame();
    get(dashboard).click();
    for (let i = 0; i < 120 && !get('[data-panel="evidence"] td'); i++) await frame();
    return { causes, impact, early, participant, publicLog, now: v.world.ecosystem.now,
      dashboard: get('[data-panel="evidence"]').innerText };
  });
  assert.match(result.causes, /delegated.*release agent/);
  assert.match(result.impact, /market\/tickets:customers/);
  assert.doesNotMatch(result.early, /market\/tickets:customers/);
  assert.match(result.participant, /reviewed.*pip/);
  assert.doesNotMatch(result.participant, /reviewed.*ducky/);
  assert.doesNotMatch(result.publicLog, /reviewed|discovered|disclosed/);
  assert.match(result.dashboard, /verified/);
  assert.doesNotMatch(result.dashboard, /susceptibility|compromised|faults/);
  assert.equal(result.now, 2880);
});

cityTest("Ecosystem reports and repairs follow tick order, not the selected island's frame size", async ({ evaluate }) => {
  const [fine, coarse] = await evaluate(async ({ document, RepoTown }) => {
    const example = await (await fetch("/ecosystem-example.json")).json();
    const { repositories } = example.game.simulation.ecosystem;
    repositories[0].policy.repairMinutes = 60;
    repositories[1].policy.report = false;
    Object.assign(example.neighbors[0].game, { step: 1 / 50, cast: { ducky: "dependencyMaintainer" } });
    example.neighbors[1].game.step = 0.2;
    async function run(slot) {
      const worlds = [], ticks = [];
      const city = RepoTown.mount(document.body, { ...example, motion: false, renderBudget: { maxRepos: 1 },
        onReady({ world }) {
          const index = repositories.findIndex(r => r.name === world.model.name);
          worlds[index] = world;
          world.onStep(() => ticks.push([Math.round(world.time * 1000), index]));
        } });
      await city.viewer.ui.ready;
      if (slot) city.el.querySelector(`[data-island="${slot}"]`).click();
      worlds[0].release({ tag: "v1.0.1" }, "mona");
      // Manual time feeds one frame per selected town tick: 1/30 s at home, 0.2 s on tickets.
      RepoTown.advanceTime(city.viewer.debugId, { game: 8 });
      const events = worlds[0].ecosystem.view().history.map(({ type, at }) => [type, at]);
      const ordered = ticks.every(([time, index], i) => !i || time > ticks[i - 1][0] ||
        time === ticks[i - 1][0] && index > ticks[i - 1][1]);
      const frames = worlds.map(w => w.frame);
      city.destroy();
      return { events, ordered, frames };
    }
    return [await run(0), await run(2)];
  });
  assert.ok(fine.events.some(([type]) => type === "reported"));
  assert.equal(fine.events.filter(([type]) => type === "published").length, 2);
  assert.deepEqual(coarse.events, fine.events);
  assert.deepEqual(coarse.frames, [240, 400, 40]);
  assert.ok(fine.ordered && coarse.ordered);
});

cityTest("A public island can join an ecosystem map without synthetic state", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async window => {
    const { RepoTown, document, fetch } = window;
    const example = await (await fetch("/ecosystem-example.json")).json();
    const city = RepoTown.mount(document.body, { ...example, neighbors: [], motion: false });
    try {
      await city.viewer.ui.ready;
      window.fetch = async url => ({ ok: true, json: async () => url.endsWith("/org/lib") ? { full_name: "org/lib" } : [] });
      city.el.querySelector(".ccity-empty-island").click();
      const dialog = city.el.querySelector(".ccity-island-form");
      dialog.querySelector("input").value = "org/lib";
      dialog.querySelector("form").requestSubmit();
      await window.frames2();
      if (dialog.open) throw new Error(dialog.querySelector("[role=status]").textContent);
      return [city.viewer.model.name, city.viewer.world.live, city.viewer.world.ecosystem];
    } finally {
      window.fetch = fetch;
      city.destroy();
    }
  }), ["org/lib", true, null]);
});

cityTest("Ecosystem islands carry a published package without installing it for the player", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;--city-bg:white;--city-fg:black";
    document.body.append(box);
    const publisher = "demo/shipyard", consumer = "demo/consumer";
    const ecosystem = {
      repositories: [{ name: publisher }, { name: consumer, dependencies: [{ name: "parcel", range: "^1.0.0" }] }],
      packages: [{ name: "parcel", repo: publisher, versions: [{ version: "1.0.0" }] }],
    };
    const city = RepoTown.mount(box, { data: { name: publisher, host: false }, neighbors: [{ data: { name: consumer, host: false } }],
      game: { game: "town", maxRepos: 2, simulation: { ecosystem } }, islands: "map",
      motion: false, minimap: { open: true, layer: "ecosystem" } });
    await city.viewer.ui.ready;
    await frames2();
    const graph = city.viewer.world.ecosystem;
    graph.publish("parcel", { version: "1.1.0" }, "Ada");
    graph.advanceTo(1);
    RepoTown.advanceTime(city.viewer.debugId, { wall: 1 });
    await frames2();
    const ship = box.querySelector(".ccity-delivery");
    const map = box.querySelector(".ccity-ecosystem-map");
    const visible = map.checkVisibility() && map.clientWidth >= map.scrollWidth;
    const title = ship.title;
    ship.click();
    await frames2();
    const dock = city.viewer.model.entities.find(e => e.kind === "dependency");
    const outcome = [visible, title, city.viewer.model.name, dock.version, dock.latest, city.viewer.glowing() === dock.id];
    city.viewer.inspect(dock.id);
    box.querySelector(".ccity-details .ccity-session").click();
    await frames2();
    outcome.push(city.viewer.minimapLayer(), city.viewer.el.querySelector('[aria-label="Filter ecosystem"]').value);
    city.destroy();
    box.remove();
    return outcome;
  });
  assert.deepEqual(result, [true, "demo/shipyard → demo/consumer: parcel@1.1.0 · defer", "demo/consumer", "1.0.0", "1.1.0", true, "ecosystem", "parcel"]);
});

cityTest("Ecosystem map traces public installs, deployment lag and causes without rewinding the town", async ({ evaluate, send }) => {
  const result = await evaluate(async ({ document, RepoTown, town, frames2 }) => {
    const ordinary = town.viewer.minimapLayers().some(l => l.id === "ecosystem");
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0";
    document.body.append(box);
    const repositories = Array.from({ length: 100 }, (_, i) => ({ name: `demo/repo-${i}`, maintainers: ["Ada"], users: i }));
    Object.assign(repositories[1], { dependencies: [{ name: "router", range: "^2.0.0", criticality: 0.75 }],
      policy: { mode: "automated", autoMerge: true, capacity: 1440, reviewMinutes: 1 } });
    const packages = [
      { name: "parcel", repo: repositories[0].name, versions: [{ version: "1.0.0" }] },
      { name: "router", repo: repositories[2].name, versions: [{ version: "2.1.0", dependencies: [{ name: "parcel", range: "^1.0.0" }] }] },
    ];
    const world = RepoTown.createWorld({ name: repositories[0].name, host: false },
      { game: "town", simulation: { ecosystem: { repositories, packages } } });
    world.ecosystem.advanceTo(60);
    world.ecosystem.publish("parcel", { version: "1.1.0" }, "Ada");
    world.ecosystem.advanceTo(100);
    const city = RepoTown.view(box, null, { world, motion: false, minimap: { open: true, layer: "ecosystem" } });
    await city.ui.ready;
    await frames2();
    const get = label => box.querySelector(`[aria-label="${label}"]`);
    const choose = (label, value, type = "change") => {
      const el = get(label);
      el.value = value;
      el.dispatchEvent(new Event(type));
    };
    const panel = get("Package inspection"), firstPage = get("Repository").length;
    const canvas = box.querySelector(".ccity-minimap-view");
    canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -1 }));
    const zoomed = get("Repository").length;
    canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: 1 }));
    const visible = panel.checkVisibility() && box.querySelector(".ccity-minimap-view").getAttribute("aria-label").includes("100 repos");
    get("Next repositories").click();
    const second = get("Repository").value;
    choose("Dependency filter", "transitive");
    const trace = panel.textContent;
    choose("Filter ecosystem", "parcel@1.1.0", "input");
    const installed = get("Repository").length;
    choose("Ecosystem layer", "deployed");
    const deployed = panel.textContent;
    choose("Filter ecosystem", "", "input");
    get("Trace cause").click();
    const check = panel.textContent;
    choose("Ecosystem event", "0", "input");
    const origin = panel.textContent;
    get("Return to live ecosystem").click();
    const live = panel.textContent;
    choose("Ecosystem layer", "shared");
    const shared = panel.textContent;
    choose("Ecosystem layer", "criticality");
    const peak = panel.textContent;
    choose("Ecosystem layer", "reverse");
    return { ordinary, visible, firstPage, zoomed, second, trace, installed, deployed, check, origin, live, shared, peak,
      dependents: panel.textContent, now: world.ecosystem.now };
  });
  assert.equal(result.ordinary, false);
  assert.equal(result.visible, true);
  assert.equal(result.firstPage, 18);
  assert.equal(result.zoomed, 9);
  assert.equal(result.second, "demo/repo-18");
  assert.match(result.trace, /via router@2.1.0/);
  assert.match(result.trace, /Installed 1.1.0 · deployed 1.0.0/);
  assert.equal(result.installed, 2);
  assert.match(result.deployed, /No matching repositories/);
  assert.match(result.check, /Replay · \+70m · demo\/repo-1 · passed/);
  assert.doesNotMatch(result.check, /installed/i);
  assert.match(result.origin, /Replay · \+60m · demo\/repo-0 · published/);
  assert.doesNotMatch(result.origin, /installed/i);
  assert.match(result.live, /Latest · \+76m · demo\/repo-1 · installed/);
  assert.equal(result.now, 100);
  assert.match(result.shared, /Ada \(100 repos\)/);
  assert.match(result.peak, /Criticality: 75%/);
  assert.match(result.dependents, /demo\/repo-2 · 1 direct dependent/);

  await send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
  assert.equal(await evaluate(({ document }) => {
    const map = document.querySelector(".ccity-ecosystem-map");
    map.querySelector(".ccity-minimap-view").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    return document.activeElement.getAttribute("aria-label") === "Repository" && map.scrollWidth <= map.clientWidth;
  }), true);
});
