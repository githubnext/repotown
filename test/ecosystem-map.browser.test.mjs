import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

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
