import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("Delivery links the keyboard, map and retained decisions without advancing the world", async ({ evaluate, send }) => {
  const opened = await evaluate(async window => {
    const { document, RepoTown, frames2 } = window;
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;z-index:1000";
    document.body.append(box);
    const data = { name: "sample/delivery", pulls: ["b", "a"].map(id => ({ id, title: `Review ${id}` })) };
    const source = RepoTown.createWorld(data, { seed: 4, economy: false });
    const stock = { open: 7, ciQueued: 3, ciRunning: 1, humanSeats: 5 };
    const row = { at: 12, kind: "rule", actor: "mona", rule: "town.approve", target: "a", head: 2, gate: { reason: "CI busy" },
      outcome: "blocked", before: { ...stock, ciQueued: 2 }, delta: { ciQueued: 1 } };
    let sample = { serial: 1, at: 16, stock, limits: { slots: 2 }, totals: { failures: 1 }, firstSeq: 8, lastSeq: 10,
      items: ["b", "a"].map(id => ({ id, head: 2, repo: data.name, opened: 1, stage: "ci", owner: "mona", waits: ["review"],
        reason: "<test>", route: "mixed", votes: 1, humanGoal: 2, checks: "pending", position: id === "b" ? 1 : 2 })),
      rows: [{ ...row, seq: 8 }, { ...row, seq: 9, target: "removed" }, { ...row, seq: 10, cause: 1 }],
      runs: [{ serial: 9, kind: "pr", target: "a", queuedAt: 5, start: 7, due: 18 }],
      groups: [{ id: 3, tail: "b", position: 1, phase: "missing", sentAt: 5, expires: 60 }],
      limited: true, omitted: { items: 5, rows: 3 }, evicted: 4 };
    const listeners = new Set();
    const world = Object.create(source, {
      pipeline: { get: () => sample }, pipelineGap: { value: 2 },
      on: { value(type, fn) {
        if (type !== "pipeline:changed") return source.on(type, fn);
        listeners.add(fn);
        return () => listeners.delete(fn);
      } },
    });
    const selected = [];
    const v = RepoTown.view(box, null, { world, sound: false, motion: false, active: false, onSelect: item => selected.push(item?.id) });
    const button = () => box.querySelector('[data-dashboard="repotown.delivery:flow"]');
    await v.ui.ready;
    for (let i = 0; i < 50 && !button(); i++) await frames2();
    button().click();
    const dock = box.querySelector(".ccity-delivery");
    const list = () => dock.querySelector(".ccity-delivery-list");
    const filter = (name, value) => {
      const control = dock.querySelector(`[data-filter="${name}"]`);
      control.value = value;
      control.dispatchEvent(new Event("input", { bubbles: true }));
    };
    window.delivery = { v, dock, list, selected, filter, button, box, revision: world.version, time: world.time,
      update(clear = false) {
        sample = clear ? null : { ...sample, serial: 2, at: 18, stock: { ...stock, open: 11 } };
        for (const fn of listeners) fn();
      } };
    const order = () => [...list().children].map(el => el.dataset.target);
    const oldest = order();
    filter("sort", "position");
    const position = order();
    filter("sort", "oldest");
    list().querySelector("button").focus();
    return { oldest, position, hint: dock.textContent.includes("Pick a waiting PR"), limited: dock.textContent.includes("Partial sample"),
      escaped: list().textContent.includes("<test>") && !list().querySelector("test") };
  });
  assert.deepEqual(opened, { oldest: ["a", "b"], position: ["b", "a"], hint: true, limited: true, escaped: true });
  const press = async (key, windowsVirtualKeyCode) => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", {
      type, key, code: key, windowsVirtualKeyCode, text: type === "keyDown" && key === "Enter" ? "\r" : "",
    });
  };
  await press("Enter", 13);
  const linked = await evaluate(async ({ delivery, frames2, document }) => {
    const { selected, dock, list, v, filter, update, revision, time } = delivery;
    const focused = document.activeElement.dataset.target;
    dock.querySelector("section > button").click();
    const decision = document.activeElement.dataset.key, timeline = list().textContent;
    filter("pr", "");
    const historical = list().querySelector("article")?.textContent;
    filter("actor", "ducky");
    const none = list().textContent;
    filter("actor", "mona");
    filter("view", "items");
    filter("stage", "review");
    v.select("b");
    const reverse = list().querySelector('[aria-pressed="true"]')?.dataset.target;
    filter("stage", "");
    filter("view", "runs");
    const run = list().textContent;
    filter("view", "groups");
    const group = list().textContent;
    update();
    filter("view", "debrief");
    for (let i = 0; i < 50 && !dock.querySelector('[data-panel="capacity"] td')?.textContent.includes("11"); i++) await frames2();
    return { selected, focused, decision, timeline, historical, none, reverse, run, group,
      worker: dock.querySelector('[data-panel="capacity"] td')?.textContent, summary: list().textContent,
      local: v.minimapQuery("SELECT open FROM pipeline")[0].open, unchanged: revision === v.world.version && time === v.world.time };
  });
  assert.deepEqual(linked.selected, ["a", "b"]);
  assert.equal(linked.focused, "a");
  assert.equal(linked.decision, "rows:10");
  assert.match(linked.timeline, /town.approve.*CI busy.*Earlier than retained history.*2 \/ \+1 \/ 3/);
  assert.match(linked.historical, /removed.*Historical target/);
  assert.equal(linked.none, "No matches");
  assert.equal(linked.reverse, "b");
  assert.match(linked.run, /7 s.*18 s/);
  assert.match(linked.group, /missing.*60 s/);
  assert.equal(linked.worker, "11");
  assert.equal(linked.local, 11);
  assert.match(linked.summary, /Open PRs711/);
  assert.equal(linked.unchanged, true);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
  const layout = await evaluate(async ({ delivery, frames2 }) => {
    const { box, dock, v, filter, update } = delivery;
    box.style.width = "344px";
    v.ui.setLocale("fr");
    for (let i = 0; i < 60 && !dock.textContent.includes("Choisissez"); i++) await frames2();
    filter("view", "items");
    await frames2();
    const narrow = dock.clientWidth > 0 && dock.scrollWidth <= dock.clientWidth && dock.clientHeight > 0;
    const french = dock.textContent.includes("Choisissez");
    update(true);
    await frames2();
    dock.querySelector("button").focus();
    return { narrow, french, empty: v.minimapQuery("SELECT id FROM pipeline").length, cleared: dock.textContent.includes("Aucun échantillon") };
  });
  assert.deepEqual(layout, { narrow: true, french: true, empty: 0, cleared: true });
  await press("Escape", 27);
  assert.ok(await evaluate(({ delivery, document }) => {
    const { v, box, dock, button } = delivery;
    const restored = !dock.open && document.activeElement === button();
    v.destroy(); box.remove();
    return restored;
  }));
});
