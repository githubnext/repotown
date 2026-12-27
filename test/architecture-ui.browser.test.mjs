import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("issue and PR architecture share a bounded, keyboard-accessible map and matrix", async ({ evaluate, send }) => {
  const result = await evaluate(async window => {
    const { document, town, RepoTown: C, frames2 } = window;
    const control = '[data-control="architecture.open"]';
    town.viewer.inspect(town.viewer.model.entities.find(e => e.kind === "issue").id);
    const absent = !town.viewer.el.querySelector(control);
    town.viewer.closeInspector();
    const data = { name: "sample/metro", host: false, people: [{ id: "ducky", avatar: "ducky" }],
      issues: [{ id: "change", title: "Publish platforms" }],
      pulls: [{ id: "patch", title: "Add platform numbers", author: "ducky", state: "open", closes: "change" }] };
    const architecture = {
      version: 1,
      components: [{ id: "api", domain: "api", district: "Transit", reviewers: ["ducky"], coverage: .83 },
        { id: "mobile", district: "Clients", capabilities: ["notices"] }, { id: "suite", kind: "test", district: "Transit" },
        ...Array.from({ length: 70 }, (_, i) => ({ id: `other-${i}`, district: "Elsewhere" }))],
      structural: [{ from: "mobile", to: "api", kind: "interface" }, { from: "suite", to: "api", kind: "test" }],
      behavioral: [{ from: "api", to: "mobile", kind: "event", probability: .65 }],
      evolution: [{ from: "mobile", to: "api", count: 4 }, { from: "api", to: "mobile", count: 1 }],
      changes: [{ target: "change", activities: ["analysis"], operations: [{ type: "interface", component: "api" }] }],
    };
    const world = C.createWorld(data, { seed: 42, simulation: { architecture } });
    const calls = [];
    const playbooks = Object.create(world.playbooks, { architecture: { value(id, actor) {
      calls.push([id, actor]);
      return world.playbooks.architecture(id, actor);
    } } });
    const box = document.body.appendChild(document.createElement("div"));
    const v = C.view(box, null, { world: Object.create(world, { playbooks: { value: playbooks } }), renderer: "none", active: false });
    await v.ui.ready;
    v.inspect("change");
    const open = box.querySelector(control);
    open.focus();
    open.click();
    const d = box.querySelector(".ccity-arch-dialog");
    const select = (key, value) => {
      const input = d.querySelector(`[aria-label="Architecture ${key}"]`);
      input.value = value;
      input.dispatchEvent(new Event("change"));
    };
    const table = () => d.querySelector('table[aria-label="Design Structure Matrix"]');
    const cell = (row, col) => table().rows[row].cells[col];
    const reads = calls.length;
    const actual = { absent, impact: d.querySelector(".ccity-arch-impact").textContent,
      cells: table().querySelectorAll("td").length, partial: d.querySelector('[role="status"]').textContent,
      direction: [cell(2, 1).title, cell(1, 2).innerText], motion: d.querySelector("[data-predicted] svg").getAnimations().length };
    cell(2, 0).querySelector("button").click();
    actual.floors = d.querySelector(".ccity-arch-detail").textContent;
    select("layer", "behavioral");
    actual.runtime = cell(1, 2).title;
    actual.selected = d.querySelector(".ccity-arch-detail strong").textContent;
    select("layer", "evolution");
    actual.pair = [cell(1, 2).innerText, cell(2, 1).innerText];
    select("layer", "coverage");
    actual.coverage = d.querySelector(".ccity-arch-map").textContent;
    [...d.querySelectorAll("button")].find(b => b.textContent === "Next").click();
    actual.next = !table().textContent.includes("mobile");
    select("zoom", "districts");
    d.querySelector(".ccity-arch-lot").click();
    actual.district = [table().rows.length - 1, document.activeElement.classList.contains("ccity-arch-lot")];
    for (let i = 0; i < 4; i++) { world.step(); v.sync(); await frames2(); }
    actual.reads = calls.length - reads;
    select("zoom", "buildings");
    select("perspective", "ducky");
    actual.actor = calls.at(-1);
    actual.hidden = !/Elsewhere|other-|Missed/.test(d.textContent + open.textContent);
    window.architectureTest = { v, box, control, open };
    return actual;
  });
  assert.ok(result.absent && result.next && result.hidden);
  assert.ok(result.cells < 100);
  assert.match(result.partial, /Partial view/);
  assert.match(result.impact, /Intended api.*Predicted mobile.*Tests suite.*Reviewers ducky/);
  assert.deepEqual(result.direction, ["mobile → api · Interface bridge", ""]);
  assert.match(result.floors, /Floors: notices/);
  assert.match(result.runtime, /api → mobile · event · 65%/);
  assert.equal(result.selected, "mobile");
  assert.deepEqual(result.pair, ["4", "4"]);
  assert.match(result.coverage, /83%/);
  assert.deepEqual(result.district, [2, true]);
  assert.deepEqual(result.actor, ["change", "ducky"]);
  assert.equal(result.reads, 0);
  assert.equal(result.motion, 0);
  const escape = async () => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Escape", windowsVirtualKeyCode: 27 });
    await evaluate(({ frames2 }) => frames2());
  };
  await escape();
  assert.deepEqual(await evaluate(({ architectureTest: { v, box, control, open }, document }) => {
    const restored = document.activeElement === open;
    v.inspect("patch");
    box.querySelector(control).click();
    const title = box.querySelector(".ccity-arch-dialog").getAttribute("aria-label");
    v.closeInspector();
    v.editIssue("change");
    box.querySelector(".ccity-is-name").value = "Unsaved title";
    box.querySelector(`.ccity-is ${control}`).click();
    return [restored, title];
  }), [true, "Architecture · PR patch"]);
  await escape();
  assert.deepEqual(await evaluate(({ architectureTest: { v, box } }) => {
    const state = [v.editingIssue(), box.querySelector(".ccity-is-name").value, !box.querySelector(".ccity-arch-dialog[open]")];
    v.destroy();
    box.remove();
    return state;
  }), ["change", "Unsaved title", true]);
});
