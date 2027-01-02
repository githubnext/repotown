import assert from "node:assert/strict";
import { test } from "node:test";
import { heightOf } from "../src/engine/layout.js";
import { signHeight } from "../src/engine/render/atlas.js";
import { cityTest, pageEvaluator } from "./city-browser.mjs";
import { MOTION_TRAIL, MOTION_TRAIL_SPEED, MOTION_TRAIL_STILL } from "../src/engine/render/materials.js";

cityTest("A rejected repository name marks the Add repository field invalid until the player edits it", async ({ evaluate }) => {
  const result = await evaluate(async window => {
    const { RepoTown, document } = window;
    const example = await (await window.fetch("/ecosystem-example.json")).json();
    const city = RepoTown.mount(document.body, { ...example, neighbors: [], motion: false });
    try {
      await city.viewer.ui.ready;
      city.el.querySelector(".ccity-empty-island").click();
      const dialog = city.el.querySelector(".ccity-island-form");
      const input = dialog.querySelector("input");
      const state = () => [input.getAttribute("aria-invalid"), dialog.querySelector("[role=status]").textContent];
      const fresh = state();
      input.value = "not a repo";
      dialog.querySelector("form").requestSubmit();
      await window.frames2();
      const rejected = state(), focused = document.activeElement === input;
      input.value = "org/lib";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return { fresh, rejected, focused, edited: state() };
    } finally {
      city.destroy();
    }
  });
  assert.deepEqual(result.fresh, [null, ""]);
  assert.equal(result.rejected[0], "true");
  assert.match(result.rejected[1], /not a GitHub repository/);
  assert.equal(result.focused, true);
  assert.equal(result.edited[0], null);
  assert.equal(result.edited[1], "");
});

cityTest("Clearing the selection announces the town's people as well as its buildings", async ({ evaluate }) => {
  const result = await evaluate(async window => {
    const { RepoTown, document } = window;
    const city = RepoTown.mount(document.body, { data: { name: "sample/summary", host: false, people: [{ id: "mona", avatar: "mona" }] },
      game: { game: "town", seed: "summary" }, motion: false });
    try {
      await city.viewer.ui.ready;
      const info = city.el.querySelector(".ccity-info");
      const first = info.textContent;
      city.viewer.select("mona");
      city.viewer.select(null);
      return { first, cleared: info.textContent };
    } finally {
      city.destroy();
    }
  });
  assert.match(result.first, /buildings?, 1 person\./);
  assert.equal(result.cleared, result.first);
});

cityTest("The town summary counts the town hall like the minimap and the Buildings list", async ({ evaluate }) => {
  const result = await evaluate(async window => {
    const { RepoTown, document } = window;
    const city = RepoTown.mount(document.body, { data: { name: "sample/count", host: false, runs: [{ id: "ci", name: "Clock checks", status: "failure" }] },
      game: { game: "town", seed: "count-round" }, motion: false });
    try {
      await city.viewer.ui.ready;
      const summary = city.el.querySelector(".ccity-info").textContent;
      const rows = city.el.querySelectorAll("[aria-label='Buildings'] button").length;
      return { summary, rows };
    } finally {
      city.destroy();
    }
  });
  assert.ok(result.rows >= 2, "the Buildings list names the hall and the run");
  assert.match(result.summary, new RegExp(`: ${result.rows} buildings, `));
});

cityTest("The town summary says '1 building' in a one-building town", async ({ evaluate, navigate }) => {
  await navigate("?practice&level=poem-generator&cityTime");
  const text = await evaluate(async ({ town, document }) => {
    await town.viewer.ui.ready;
    return document.querySelector(".ccity-info").textContent;
  });
  assert.match(text, /: 1 building, 1 person\./);
});

cityTest("A work queue with one item is described as '1 item'", async ({ evaluate }) => {
  const result = await evaluate(async window => {
    const { RepoTown, document } = window;
    const label = async (items) => {
      const city = RepoTown.mount(document.body, { data: { name: "sample/queue", host: false, queues: [{ id: "q", name: "Review queue", items }] },
        game: { game: "town", seed: "queue-round" }, motion: false });
      try {
        await city.viewer.ui.ready;
        return [...city.el.querySelectorAll("[aria-label='Buildings'] button")].map(b => b.getAttribute("aria-label") || b.textContent).find(t => /Review queue/.test(t));
      } finally {
        city.destroy();
      }
    };
    return { one: await label([{ id: "a", title: "Fix clock" }]), two: await label([{ id: "a", title: "Fix clock" }, { id: "b", title: "Add tests" }]) };
  });
  assert.match(result.one, /waiting, 1 item$/);
  assert.match(result.two, /waiting, 2 items$/);
});

cityTest("Escape inside the Lab dialog is left to the dialog so it can close", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ document, requestAnimationFrame }) => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    document.querySelector(".lab-toggle").click();
    const dialog = document.querySelector("dialog.lab-panel[open], dialog[open]");
    const escape = () => dialog.querySelector("button").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    return { open: dialog.open, modal: dialog.matches(":modal"), notPrevented: escape() };
  });
  assert.deepEqual(result, { open: true, modal: true, notPrevented: true });
});

cityTest("A simulated session announces its status as a separate sentence from its prompt", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ town, document, requestAnimationFrame }) => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const v = town.viewer;
    document.querySelector('button[data-pick="issues"]').click();
    const row = [...document.querySelectorAll("button")].find(button => button.textContent.startsWith("#1 Fix the station clock"));
    row.dispatchEvent(new MouseEvent("click", { altKey: true, bubbles: true }));
    const start = document.querySelector("dialog[open] .ccity-session");
    start.focus();
    start.click();
    const chat = v.el.querySelector(".ccity-chat");
    const prompt = chat.querySelector("textarea").value;
    chat.querySelector("form").requestSubmit();
    const session = v.model.entities.find(e => e.sessionPrompt);
    v.select(session.id);
    return { prompt, text: v.el.querySelector(".ccity-info").textContent };
  });
  assert.match(result.prompt, /\.$/);
  assert.match(result.text, /^Simulated Copilot session: .*\. Pending/);
  assert.doesNotMatch(result.text, /[.!?],/);
});

cityTest("the live status follows the selected simulated session as it finishes, but never overwrites another announcement", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ town, RepoTown, document, requestAnimationFrame }) => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const v = town.viewer, info = v.el.querySelector(".ccity-info");
    document.querySelector('button[data-pick="issues"]').click();
    const row = [...document.querySelectorAll("button")].find(button => button.textContent.startsWith("#1 Fix the station clock"));
    row.dispatchEvent(new MouseEvent("click", { altKey: true, bubbles: true }));
    const start = document.querySelector("dialog[open] .ccity-session");
    start.focus();
    start.click();
    v.el.querySelector(".ccity-chat form").requestSubmit();
    const session = v.model.entities.find(e => e.sessionPrompt);
    v.select(session.id);
    const pending = info.textContent;
    for (let seconds = 0; seconds < 120 && v.model.byId.get(session.id).state !== "success"; seconds++) RepoTown.advanceTime(v.debugId, { game: 1 });
    const done = info.textContent, finished = v.model.byId.get(session.id).state;
    v.select("bug");
    const other = info.textContent;
    return { pending, done, finished, other };
  });
  assert.match(result.pending, /Pending/);
  assert.equal(result.finished, "success");
  assert.match(result.done, /Completed/);
  assert.doesNotMatch(result.done, /Pending/);
  assert.match(result.other, /^Issue #1 /);
});

cityTest("the live status follows a selected playbook when a resident enables it, but never overwrites another announcement", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ town, requestAnimationFrame }) => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const v = town.viewer, info = v.el.querySelector(".ccity-info");
    await v.ui.ready;
    const assign = (resident, label) => {
      const book = v.model.entities.find(e => e.kind === "playbook" && e.label === label);
      v.editPlaybooks(resident);
      const grid = v.el.querySelector('[data-table="person"]');
      grid.querySelector(`[data-inv="playbook:${book.id.replace(/^playbook:/, "")}"]`).dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
      grid.querySelector(".ccity-wf-result").click();
      v.closeEditor();
      return book.id;
    };
    const review = v.model.entities.find(e => e.kind === "playbook" && e.label === "Review open PRs");
    v.select(review.id);
    const before = info.textContent;
    assign(v.model.people[0].id, "Review open PRs");
    const after = info.textContent, state = v.model.byId.get(review.id).state;
    v.select("bug");
    v.announce("Saved a note.");
    assign(v.model.people[0].id, "Investigate failing PRs");
    return { before, after, state, other: info.textContent };
  });
  assert.match(result.before, /^Playbook Review open PRs: disabled/);
  assert.equal(result.state, "enabled");
  assert.match(result.after, /^Playbook Review open PRs: enabled/);
  assert.equal(result.other, "Saved a note.");
});

cityTest("starting a simulated session from the inspector keeps keyboard focus in the town", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ town, document, requestAnimationFrame }) => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const v = town.viewer;
    document.querySelector('button[data-pick="issues"]').click();
    const row = [...document.querySelectorAll("button")].find(button => button.textContent.startsWith("#1 Fix the station clock"));
    row.dispatchEvent(new MouseEvent("click", { altKey: true, bubbles: true }));
    const start = document.querySelector("dialog[open] .ccity-session");
    start.focus();
    start.click();
    const chat = v.el.querySelector(".ccity-chat");
    const opened = chat.open && document.activeElement === chat.querySelector("textarea");
    chat.querySelector("form").requestSubmit();
    const active = document.activeElement;
    return { opened, closed: !chat.open, canvas: active === v.el.querySelector("canvas.ccity-gl") };
  });
  assert.deepEqual(result, { opened: true, closed: true, canvas: true });
});

cityTest("cancelling a simulated session opened from the inspector keeps keyboard focus in the town", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ town, document, requestAnimationFrame }) => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const v = town.viewer, canvas = v.el.querySelector("canvas.ccity-gl"), chat = v.el.querySelector(".ccity-chat");
    const settle = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    document.querySelector('button[data-pick="issues"]').click();
    const row = [...document.querySelectorAll("button")].find(button => button.textContent.startsWith("#1 Fix the station clock"));
    row.dispatchEvent(new MouseEvent("click", { altKey: true, bubbles: true }));
    const start = document.querySelector("dialog[open] .ccity-session");
    start.focus();
    start.click();
    const opened = chat.open;
    chat.close();
    await settle();
    const out = { opened, closed: !chat.open, canvas: document.activeElement === canvas, sessions: v.model.entities.filter(e => e.lab).length };
    // An opener that is still on screen keeps focus instead.
    const zoom = v.el.querySelector('[data-control="camera.zoomIn"], .ccity-bar button');
    zoom.focus();
    v.buildMenu();
    out.menu = !!v.el.querySelector('.ccity-build-item[data-kind="task"]');
    v.el.querySelector('.ccity-build-item[data-kind="task"]')?.click();
    chat.close();
    await settle();
    out.after = document.activeElement === canvas ? "canvas" : document.activeElement?.tagName;
    return out;
  });
  assert.deepEqual(result, { opened: true, closed: true, canvas: true, sessions: 0, menu: true, after: "canvas" });
});

cityTest("filing or cancelling an issue from the lot menu returns keyboard focus to the town", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ town, document, requestAnimationFrame }) => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const v = town.viewer, canvas = v.el.querySelector("canvas.ccity-gl");
    const out = {};
    for (const finish of ["cancel", "submit"]) {
      canvas.focus();
      if (!v.buildMenu()) throw new Error("no free lot");
      const item = v.el.querySelector('.ccity-build-item[data-kind="issue"]');
      const menuFocus = document.activeElement === v.el.querySelector(".ccity-build-item");
      item.click();
      const form = v.el.querySelector(".ccity-is");
      form.querySelector(".ccity-is-name").value = `Scaffold ${finish}`;
      form.querySelector(`[data-control="issue.${finish}"]`).click();
      out[finish] = { menuFocus, canvas: document.activeElement === canvas };
    }
    return out;
  });
  assert.deepEqual(result, { cancel: { menuFocus: true, canvas: true }, submit: { menuFocus: true, canvas: true } });
});

cityTest("a disabled personal Apply button says why and clears once the player changes a playbook", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ town, RepoTown, document, MouseEvent }) => {
    const v = town.viewer;
    await v.ui.ready;
    document.querySelector('button[data-pick="people"]').click();
    [...document.querySelectorAll(".ccity-pick button")].find(button => button.textContent.startsWith("Ducky")).click();
    const apply = () => v.el.querySelector('[data-table="person"] .ccity-wf-result');
    const read = () => ({ disabled: apply().disabled, title: apply().title, name: apply().getAttribute("aria-label") });
    const control = () => RepoTown.query("town", "navigation").controls.find(c => c.label?.startsWith("Apply playbooks to"));
    const idle = read(), reported = control();
    v.el.querySelector('[data-table="person"] [data-inv="playbook:town.triage"]').dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    const changed = read();
    apply().click();
    return { idle, reported: reported && { enabled: reported.enabled, reason: reported.reason }, changed, applied: read() };
  });
  const name = result.idle.name;
  assert.match(name, /^Apply playbooks to /);
  assert.deepEqual(result.idle, { disabled: true, name, title: `${name}: no changes to apply` });
  assert.deepEqual(result.reported, { enabled: false, reason: `${name}: no changes to apply` });
  assert.deepEqual(result.changed, { disabled: false, name, title: name });
  assert.deepEqual(result.applied, { disabled: true, name, title: `${name}: no changes to apply` });
});

cityTest("a disabled Merge pull request control reports the visible reason in diagnostics", async ({ evaluate, navigate }) => {
  const data = { name: "sample/gate", host: false, people: [{ id: "ducky", avatar: "ducky" }], issues: [],
    pulls: [{ id: "p0", number: 1, checks: "failure" }] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data, game: { seed: "gate" } }))}`);
  const result = await evaluate(async ({ town, RepoTown, document, requestAnimationFrame, MouseEvent }) => {
    await town.viewer.ui.ready;
    document.querySelector('button[data-pick="pulls"]').click();
    [...document.querySelectorAll(".ccity-pick button")].find(button => button.textContent.startsWith("#1"))
      .dispatchEvent(new MouseEvent("click", { altKey: true, bubbles: true }));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const merge = RepoTown.query("town", "navigation").controls.find(control => control.id === "pull.merge");
    const shown = document.querySelector(".ccity-merge-status").textContent;
    return { merge: merge && { enabled: merge.enabled, reason: merge.reason }, shown };
  });
  assert.equal(result.shown, "Review required");
  assert.deepEqual(result.merge, { enabled: false, reason: "Review required" });
});

cityTest("an approved pull request with a simulator shows its merge box on every tab", async ({ evaluate, navigate }) => {
  const data = { name: "sample/ship", host: false, branch: { files: [{ path: "main.tb", content: "clear(0)\nflip()" }] }, issues: [],
    pulls: [{ id: "p0", number: 1, review: "approved", checks: "success" }] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data, game: { seed: "ship" } }))}`);
  const result = await evaluate(async ({ town, document, requestAnimationFrame }) => {
    await town.viewer.ui.ready;
    town.viewer.inspect("p0");
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const details = document.querySelector("dialog.ccity-details[open]");
    const merge = details.querySelector('[data-control="pull.merge"]');
    const tabs = [...details.querySelectorAll("[role=tab]")];
    const seen = tabs.map(tab => {
      tab.click();
      return [tab.textContent, tab.getAttribute("aria-selected"), !!merge.offsetParent, merge.closest(".ccity-merge").innerText.includes("Ready to merge")];
    });
    return { names: tabs.map(tab => tab.textContent), seen };
  });
  assert.ok(result.names.includes("Simulator"), result.names.join());
  assert.deepEqual(result.seen.map(([name, selected, visible, ready]) => [name, selected, visible, ready]),
    result.names.map(name => [name, "true", true, true]));
});

cityTest("Alt+Enter on the city canvas opens details for the selected building", async ({ evaluate, navigate }) => {
  const data = { name: "sample/clock", host: false, issues: [{ id: "bug", number: 1, title: "Fix the station clock" }], pulls: [] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data, game: { seed: "clock" } }))}`);
  const result = await evaluate(async ({ document, requestAnimationFrame, KeyboardEvent }) => {
    const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    await frame();
    const canvas = document.querySelector("canvas.ccity-gl");
    const press = (key, init = {}) => { canvas.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init })); return frame(); };
    const open = () => [...document.querySelectorAll("dialog")].filter(d => d.matches(":modal")).map(d => d.getAttribute("aria-label") || d.querySelector("h2")?.textContent || "");
    const selectedId = () => document.querySelector('.ccity-sr button[aria-pressed="true"]')?.dataset.id;
    const out = {};
    await press("Enter", { altKey: true });
    out.nothingSelected = open();
    for (let i = 0; i < 6 && selectedId() !== "bug"; i++) await press("]");
    out.selected = selectedId();
    await press("Enter", { altKey: true });
    out.details = open();
    document.querySelector("dialog:modal")?.close();
    await frame();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", altKey: true, bubbles: true, cancelable: true }));
    await frame();
    out.elsewhere = open();
    return out;
  });
  assert.deepEqual(result.nothingSelected, [], "nothing is selected yet");
  assert.equal(result.selected, "bug");
  assert.deepEqual(result.details, ["Fix the station clock #1"]);
  assert.deepEqual(result.elsewhere, [], "Alt+Enter away from the city does not open details");
});

cityTest("closing details opened from a HUD picker row with Alt+Enter keeps keyboard focus in the town", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ town, document, requestAnimationFrame, KeyboardEvent, MouseEvent }) => {
    const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    await frame();
    const where = () => { const a = document.activeElement; return a === document.body ? "body" : a.matches("canvas.ccity-gl") ? "canvas" : a.dataset?.pick ?? a.tagName; };
    const out = {};
    for (const mode of ["direct", "related", "refreshedActions", "refreshedSync", "removedRow"]) {
      if (mode === "refreshedActions") await town.viewer.ui.ready;
      const chip = document.querySelector('[data-pick="issues"]');
      if (chip.getAttribute("aria-expanded") !== "true") chip.click();
      await frame();
      const row = document.querySelector('.ccity-build-item[data-id="bug"]') ?? document.querySelector(".ccity-build-item");
      const rowId = row.dataset.id;
      row.focus();
      row.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", altKey: true, bubbles: true, cancelable: true }));
      await frame();
      out[`${mode}Open`] = [...document.querySelectorAll("dialog")].filter(d => d.matches(":modal")).map(d => d.querySelector("h2")?.textContent);
      let handle = null;
      if (mode === "related") {
        const button = text => [...document.querySelector("dialog:modal").querySelectorAll("button")].find(b => (b.getAttribute("aria-label") || b.textContent).startsWith(text));
        button("PR #2").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
        button("PR #2").click();
        await frame();
        button("Back to issue").click();
        await frame();
      } else if (mode === "refreshedActions") {
        handle = town.viewer.ui.install({
          id: "test.focus-refresh", version: 1,
          contributes: [{ id: "note", point: "hud.widgets", widget: { type: "text", label: "Note", value: "ok" } }],
        });
        await handle.ready;
        await frame();
        out.actionsReplacedRow = !row.isConnected;
      } else if (mode === "refreshedSync") {
        town.viewer.world.fileIssue({ title: "Second issue filed while inspecting #1" });
        town.viewer.sync();
        await frame();
        out.syncReplacedRow = !row.isConnected;
      } else if (mode === "removedRow") {
        town.viewer.world.editIssue(rowId, { state: "closed", closeReason: "completed" });
        town.viewer.sync();
        await frame();
        out.removedRowPickerOpen = !document.querySelector(".ccity-pick").hidden;
      }
      document.querySelector("dialog:modal").close();
      await frame();
      out[mode] = where();
      out[`${mode}Id`] = document.activeElement?.dataset?.id ?? null;
      out[`${mode}ExpectedId`] = rowId;
      handle?.dispose();
    }
    return out;
  });
  assert.deepEqual([result.directOpen.length, result.relatedOpen.length, result.refreshedActionsOpen.length, result.refreshedSyncOpen.length, result.removedRowOpen.length], [1, 1, 1, 1, 1], JSON.stringify(result));
  assert.equal(result.direct, "BUTTON", "a picker row that is still there keeps focus");
  assert.equal(result.directId, result.directExpectedId, "direct close focuses the invoking picker row");
  assert.equal(result.related, "canvas", "focus is not lost to the page after the picker row went away");
  assert.equal(result.actionsReplacedRow, true, "replacing UI actions re-renders picker rows while details is open");
  assert.equal(result.refreshedActions, "BUTTON", "direct close regains focus on the surviving picker row after actions refresh");
  assert.equal(result.refreshedActionsId, result.refreshedActionsExpectedId, "actions refresh returns focus to the invoking picker row");
  assert.equal(result.syncReplacedRow, true, "world sync re-renders picker rows while details is open");
  assert.equal(result.refreshedSync, "BUTTON", "direct close regains focus on the surviving picker row after world sync");
  assert.equal(result.refreshedSyncId, result.refreshedSyncExpectedId, "world sync returns focus to the invoking picker row");
  assert.equal(result.removedRowPickerOpen, true, "picker stays open when another issue remains");
  assert.equal(result.removedRow, "canvas", "focus returns to the town canvas when the invoking row is removed");
});

cityTest("Clover names an unknown slash command instead of answering as if it were chat", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ town, document }) => {
    await town.viewer.ui.ready;
    const chat = text => {
      const input = document.querySelector(".clover-line input");
      if (input.form.hidden) document.querySelector(".clover-toggle").click();
      input.value = text;
      input.form.requestSubmit();
      return document.querySelector(".clover-log").lastElementChild.textContent;
    };
    return { unknown: chat("/foo bar"), chat: chat("hello there"), levels: chat("/levels agent-") };
  });
  assert.match(result.unknown, /^\/foo is not a command/);
  assert.doesNotMatch(result.unknown, /Chat about GitHub needs/);
  assert.match(result.chat, /Chat about GitHub needs/);
  assert.doesNotMatch(result.levels, /is not a command/);
});

cityTest("the open Lab control center lists its controls in navigation diagnostics", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ RepoTown, document, requestAnimationFrame }) => {
    const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    await frame();
    const read = () => {
      const nav = RepoTown.query("town", "navigation");
      return { count: nav.controlCount, labels: nav.controls.map(control => control.label), disabled: nav.controls.filter(control => !control.enabled).map(control => control.label) };
    };
    const before = read();
    [...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Lab").click();
    for (let i = 0; i < 120 && !document.querySelector("dialog.lab[open]"); i++) await frame();
    await frame();
    const open = read();
    document.querySelector("dialog.lab").close();
    await frame();
    return { before, open, after: read() };
  });
  assert.equal(result.before.count, 0);
  assert.ok(result.open.count > 0 && result.open.labels.includes("Close") && result.open.labels.includes("Run study"), JSON.stringify(result.open));
  assert.deepEqual(result.open.disabled, ["View study results"]);
  assert.equal(result.after.count, 0);
});

cityTest("the open Layers dialog lists its controls in navigation diagnostics", async ({ evaluate, navigate }) => {
  await navigate("?config=%7B%7D&cityTime");
  const result = await evaluate(async ({ RepoTown, document, requestAnimationFrame }) => {
    const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    await frame();
    const read = () => {
      const nav = RepoTown.query("town", "navigation");
      return { count: nav.controlCount, labels: nav.controls.map(control => control.label), focused: nav.focused?.label };
    };
    const out = { before: read() };
    for (const name of ["Layers"]) {
      document.querySelector(`.ccity-bar button[title="${name}"]`).click();
      await frame();
      out[name] = read();
      document.querySelector("dialog[open]").close();
      await frame();
      out[`${name} closed`] = read();
    }
    return out;
  });
  assert.equal(result.before.count, 0);
  assert.ok(result.Layers.labels.includes("Done") && result.Layers.labels.includes("Episode graph") && result.Layers.labels.includes("Town graph"), JSON.stringify(result.Layers));
  assert.equal(result.Layers.focused, "Done");
  assert.equal(result["Layers closed"].count, 0);
});

cityTest("local assessments run in the browser without external inference", async ({ evaluate }) => {
  const result = await evaluate(async window => {
    const root = "/engine/modules/net/";
    const { createAssessmentRuntime } = await import(`${root}assessment-runtime.js`);
    const { ruleAssessmentProvider } = await import(`${root}assessment-providers.js`);
    const original = window.fetch;
    let requests = 0;
    window.fetch = (...args) => { requests++; return original(...args); };
    const runtime = createAssessmentRuntime({
      provider: ruleAssessmentProvider({ "issue.impact": () => ({ status: "unknown", answer: null }) }),
      timeoutMs: 1000, budget: 1, concurrency: 1, report: error => { throw error; },
    });
    try {
      const answer = await runtime.assess({ decisionId: "issue.impact", entityId: "i",
        entity: { kind: "issue", state: "open", label: "Fix login", body: "Show an error.", labels: [] } });
      return { status: answer.status, requests };
    } finally { runtime.close(); window.fetch = original; }
  });
  assert.deepEqual(result, { status: "unknown", requests: 0 });
});

cityTest("replicated assessment provenance appears in an issue inspector", async ({ evaluate }) => {
  const { before, after } = await evaluate(async window => {
    const C = (await import("/engine/city.js")).default;
    let finish;
    const server = C.createServer({ name: "test/decisions", host: false,
      issues: [{ id: "i", title: "Improve checkout", body: "Show an error when payment fails." }] },
    { simulation: { meetings: [] } }, { playbooks: true, assessments: {
      decisionIds: ["issue.agent-suitability"], timeoutMs: 15000, budget: 1, concurrency: 1,
      provider: { id: "rules", evaluate() { return new Promise(resolve => { finish = resolve; }); } },
    } });
    const channel = new MessageChannel();
    server.serve(channel.port2);
    const client = C.connect(channel.port1);
    await client.ready;
    const element = window.document.createElement("div");
    window.document.body.append(element);
    const viewer = C.view(element, null, { world: client });
    viewer.inspect("i");
    server.step();
    for (let i = 0; i < 100 && !finish; i++)
      await new Promise(resolve => setTimeout(resolve, 5));
    server.flush();
    if (!finish) throw new Error("Assessment provider did not start");
    for (let i = 0; i < 100 && !client.decisions?.entities[0]?.assessments[0]?.pending; i++)
      await new Promise(resolve => setTimeout(resolve, 5));
    await window.frames2();
    const before = element.innerText;
    finish({ status: "answered", answer: "SUITABLE" });
    for (let i = 0; i < 100 && !server.assessmentMetrics().statuses.answered; i++)
      await new Promise(resolve => setTimeout(resolve, 5));
    server.flush();
    for (let i = 0; i < 100 && client.decisions?.entities[0]?.assessments[0]?.status !== "answered"; i++)
      await new Promise(resolve => setTimeout(resolve, 5));
    try {
      await window.frames2();
      return { before, after: element.innerText };
    } finally {
      viewer.destroy();
      element.remove();
      client.close();
      server.close();
      channel.port1.close();
      channel.port2.close();
    }
  });
  assert.match(before, /Pending/);
  assert.match(after, /Assessment: issue\.agent-suitability/);
  assert.match(after, /SUITABLE · Fresh · v1 · rules/);
  assert.match(after, /1\/1 eligible assessments available/);
});

cityTest("the playable decision example delegates only after the player improves the issue", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ location }) => new URL("/examples/decision-intelligence.html", location.href).href);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const status = document.getElementById("status"), body = document.getElementById("body");
    for (let i = 0; i < 100 && status.textContent.includes("Starting"); i++)
      await new Promise(resolve => setTimeout(resolve, 50));
    const initial = status.textContent;
    body.value = "Show a clear payment error and verify it with a test.";
    document.getElementById("issue").requestSubmit();
    for (let i = 0; i < 200 && !/claimed delegation|simulation opened/.test(status.textContent); i++)
      await new Promise(resolve => setTimeout(resolve, 50));
    return { initial, after: status.textContent };
  });
  assert.match(result.initial, /Waiting for an eligible delegation offer/);
  assert.match(result.after, /claimed delegation|simulation opened/);
});

cityTest("a story can cue an installed cut scene, seek it and recast without remounting", async ({ navigate, evaluate }) => {
  const extensions = [{ version: 1, id: "film", contributes: [{ id: "tour", point: "city.cutScenes",
    view: { title: "A tour", scenes: [{ at: 0, target: "$tile" }, { at: 2, target: "$npc" }], defaults: { tile: "#1" } } }] }];
  const mosaic = { cutScene: "film:tour", args: { npc: "m" } };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ extensions, view: { mosaic } }))}`);
  assert.deepEqual(await evaluate(({ town }) => {
    const v = town.viewer;
    const first = v.mosaic.state()[0].target;
    v.mosaic.seek(5);
    const second = v.mosaic.state()[0].target;
    let error;
    try { v.cutScenes.play("film:tour", { npc: "missing" }); } catch (err) { error = err.message; }
    const kept = v.mosaic.state()[0].target;
    v.cutScenes.play("film:tour", { npc: "d" });
    v.mosaic.seek(5);
    return [first, second, error, kept, v.mosaic.state()[0].target];
  }), ["#1", "m", "RepoTown: mosaic: no positioned tile or NPC for missing", "m", "d"]);
});

cityTest("inspector camera stays reachable when resizing an open inspector", async ({ evaluate, send }) => {
  await evaluate(({ town }) => {
    town.viewer.update({ name: "town/cameras", pulls: [{ id: "change", title: "Adjust paddle speed" }] });
    town.viewer.inspect("change");
  });
  for (const width of [375, 1200]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 667, deviceScaleFactor: 1, mobile: false });
    assert.ok(await evaluate(async ({ document, frames2 }) => {
      await frames2();
      const buttons = document.querySelectorAll('.ccity-details[open] [data-control="inspector.camera"]');
      if (buttons.length !== 1) return false;
      const { x, y, width, height } = buttons[0].getBoundingClientRect();
      return buttons[0].contains(document.elementFromPoint(x + width / 2, y + height / 2));
    }));
  }
});

cityTest("camera toolbar reflows at 320px and stays on one row at desktop widths", async ({ evaluate, send }) => {
  await evaluate(({ town }) => Object.assign(town.viewer.el.style, {
    position: "fixed", inset: "0", width: "100vw", height: "100vh", zIndex: "9999",
  }));
  const measure = async width => {
    await send("Emulation.setDeviceMetricsOverride", { width, height: width <= 640 ? 568 : 720, deviceScaleFactor: 1, mobile: false });
    return evaluate(async ({ town, document, frames2 }) => {
      await frames2();
      const bar = town.viewer.el.querySelector(".ccity-bar");
      const rect = bar.getBoundingClientRect();
      const buttons = [...bar.querySelectorAll("button")].filter(button => button.getClientRects().length);
      return {
        buttons: buttons.map(button => {
          const { left, right, top, bottom, width } = button.getBoundingClientRect();
          const hit = button.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
          return { label: button.getAttribute("aria-label") || button.title || button.textContent, left, right, width, hit };
        }),
        left: rect.left,
        right: rect.right,
        clientWidth: bar.clientWidth,
        scrollWidth: bar.scrollWidth,
        tops: [...new Set(buttons.map(button => Math.round(button.getBoundingClientRect().top)))],
      };
    });
  };
  const check = async (width, nextView) => {
    const bar = await measure(width);
    assert.ok(bar.left >= 0 && bar.right <= width, `the toolbar fits at ${width}px`);
    assert.ok(bar.scrollWidth <= bar.clientWidth, `the toolbar does not scroll horizontally at ${width}px`);
    for (const { label, left, right, width: buttonWidth, hit } of bar.buttons) {
      assert.ok(buttonWidth > 0 && left >= 0 && right <= width && hit, `${label} is reachable at ${width}px`);
    }
    for (const label of ["Zoom out", "Zoom in", "Fit the city", "Full screen", "Sound", nextView, "Layers", "Trace slice"]) {
      assert.ok(bar.buttons.some(button => button.label.startsWith(label)), `${label} is visible at ${width}px`);
    }
    if (width === 320) assert.ok(bar.tops.length > 1, "the toolbar wraps onto multiple rows");
    else assert.equal(bar.tops.length, 1, "the toolbar stays on one row at desktop width");
  };

  await check(320, "Switch to episode graph");
  await evaluate(({ town }) => town.viewer.update({ name: "octo/toolbar" }));
  await check(1280, "Switch to episode graph");

  await evaluate(({ town }) => {
    const { viewer } = town;
    viewer.update({ name: "octo/toolbar", issues: [{ id: "bug", title: "Bug" }],
      pulls: [{ id: "fix", title: "Fix", closes: "bug" }] });
    viewer.el.querySelector('.ccity-bar button[title="Layers"]').click();
    const panel = viewer.el.querySelector(".ccity-layers");
    const closes = panel.querySelector('input[data-layer$="closes"]');
    if (!closes.checked) closes.click();
    panel.querySelector("form button").click();
  });
  for (const [view, nextView, tile] of [
    ["Switch to episode graph", "Switch to town graph", "bug"],
    ["Switch to town graph", "Switch to isometric view", "branch"],
  ]) {
    await evaluate(async ({ town, frames2 }, view, tile) => {
      const el = town.viewer.el;
      el.querySelector(`.ccity-bar button[aria-label="${view}"]`).click();
      for (let i = 0; i < 240; i++) {
        if (el.querySelector(`[data-tile="0:${tile}"]`)) return;
        await frames2();
      }
      throw new Error(`${view}: ${el.querySelector(".ccity-graph-notice")?.textContent || `missing tile ${tile}`}`);
    }, view, tile);
    await check(320, nextView);
    await check(1280, nextView);
  }
});

cityTest("embedded camera toolbar controls stay reachable inside a desktop page", async ({ evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  const layouts = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;left:0;top:0;width:400px;height:300px;z-index:2147483647";
    document.body.append(box);
    const viewer = RepoTown.view(box, { name: "octo-org/linked", pulls: [{ id: "p", title: "Update", number: 13, size: 42 }] });
    try {
      await viewer.ui.ready;
      const bar = viewer.el.querySelector(".ccity-bar");
      const layouts = [];
      for (const width of [400, 641, 768, 1024]) {
        box.style.width = `${width}px`;
        await frames2();
        const controls = [...bar.querySelectorAll("button,a[href]")].filter(control => control.getClientRects().length)
          .map(control => {
            const { left, right, top, bottom } = control.getBoundingClientRect();
            const label = control.getAttribute("aria-label") || control.title || control.textContent;
            return { label, reachable: left >= 0 && right <= width && right > left &&
              control.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)) };
          });
        layouts.push({ width, controls, overflows: bar.scrollWidth > bar.clientWidth });
      }
      return layouts;
    } finally {
      viewer.destroy();
      box.remove();
    }
  });
  for (const { width, controls, overflows } of layouts) {
    assert.deepEqual(controls.filter(control => !control.reachable).map(control => control.label), [],
      `all toolbar controls are reachable in the ${width}px embed`);
    assert.equal(overflows, false, `the toolbar does not overflow in the ${width}px embed`);
    for (const label of ["Rotate left", "Rotate right", "Zoom out", "Zoom in", "Fit the city", "Full screen",
      "Sound", "Switch to episode graph", "Layers", "Open octo-org/linked on GitHub", "Trace slice"]) {
      assert.ok(controls.some(control => control.label.startsWith(label)), `${label} is visible in the ${width}px embed`);
    }
  }
});

cityTest("trend counter pickers read as one label in diagnostics", async ({ navigate, evaluate }) => {
  await navigate("?cityTime&config=%7B%7D");
  const { count, label } = await evaluate(({ document, RepoTown }) => {
    const button = document.querySelector('button[data-pick="issues"]');
    button?.focus();
    return { count: button?.querySelector("b")?.textContent ?? null, label: RepoTown.query("town", "navigation").focused?.label ?? null };
  });
  assert.ok(count, "the open issues picker is enabled");
  assert.equal(label, `${count} open issues`);
});

cityTest("keyboard focus stays in the city when a focused island scrolls out of view", async ({ navigate, evaluate, send }) => {
  await navigate("?cityTime&config=%7B%7D");
  await evaluate(window => {
    window.frames2 = () => new Promise(r => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));
  });
  const press = async () => {
    const key = { key: "]", code: "BracketRight", windowsVirtualKeyCode: 221 };
    await send("Input.dispatchKeyEvent", { type: "keyDown", text: "]", ...key });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  };
  const settle = () => evaluate(async ({ frames2 }) => frames2());
  assert.ok(await evaluate(async ({ document, frames2 }) => {
    for (let i = 0; i < 60; i++) {
      const island = document.querySelector(".ccity-empty-island:not([hidden])");
      if (island) {
        island.focus();
        return true;
      }
      await frames2();
    }
    return false;
  }), "an empty island is visible to focus");
  await press();
  await settle();
  assert.ok(await evaluate(({ document, town }) => town.viewer.el.contains(document.activeElement)),
    "focus stays in the city after the building step hides the island");
  const first = await evaluate(({ RepoTown }) => RepoTown.query("town", "navigation").selected);
  await press();
  await settle();
  const second = await evaluate(({ RepoTown }) => RepoTown.query("town", "navigation").selected);
  assert.notEqual(second, first, "a second bracket press still steps through buildings");
});

cityTest("the repository map toggle keeps its visible label in its accessible name", async ({ navigate, evaluate }) => {
  await navigate("?islands&cityTime&config=%7B%7D");
  const states = await evaluate(async ({ document }) => {
    const read = () => {
      const toggle = document.querySelector(".ccity-island-nav");
      return { label: toggle?.textContent ?? null, name: toggle?.getAttribute("aria-label") ?? null, pressed: toggle?.getAttribute("aria-pressed") ?? null };
    };
    const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const states = [read()];
    document.querySelector(".ccity-island-nav")?.click();
    await settle();
    states.push(read());
    document.querySelector(".ccity-island-nav")?.click();
    await settle();
    states.push(read());
    return states;
  });
  assert.notEqual(states[0].pressed, states[1].pressed, "the repository map toggle changes its pressed state");
  for (const { label, name, pressed } of states) assert.ok(name?.includes(label), `pressed ${pressed}: "${name}" includes its visible label "${label}"`);
  assert.ok(states.some(({ label, pressed }) => label === "Return to town" && pressed === "true"));
});

cityTest("the repository map toggle announces entering and leaving the map", async ({ navigate, evaluate }) => {
  await navigate("?islands&cityTime&config=%7B%7D");
  const said = await evaluate(async ({ document }) => {
    const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const info = () => document.querySelector(".ccity-info").textContent;
    const toggle = () => document.querySelector(".ccity-island-nav");
    const states = [];
    for (let i = 0; i < 2; i++) {
      toggle().click();
      await settle();
      states.push({ pressed: toggle().getAttribute("aria-pressed"), said: info() });
    }
    return states;
  });
  assert.notEqual(said[0].pressed, said[1].pressed, "the toggle alternates between map and town");
  for (const { pressed, said: text } of said) {
    if (pressed === "true") assert.match(text, /repository map/i, `entering the map is announced, not left at "${text}"`);
    else assert.match(text, /sample\/playtest: town view/, `returning names the town, not "${text}"`);
  }
});

cityTest("N does not open a minimap that the repository map hides", async ({ navigate, evaluate, send }) => {
  await navigate("?islands&cityTime&config=%7B%7D");
  const settle = () => evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const press = async () => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "n", code: "KeyN" });
    await settle();
  };
  const read = () => evaluate(({ town, document }) => ({
    minimap: town.viewer.minimap(),
    said: document.querySelector(".ccity-info").textContent,
  }));
  const pressed = () => evaluate(({ document }) => document.querySelector(".ccity-island-nav").getAttribute("aria-pressed"));
  if (await pressed() !== "true") {
    await evaluate(({ document }) => document.querySelector(".ccity-island-nav").click());
    await settle();
  }
  assert.equal(await pressed(), "true", "the repository map is open");
  await evaluate(({ town }) => town.viewer.el.querySelector(".ccity-gl").focus());
  await press();
  const overview = await read();
  assert.equal(overview.minimap, false, "N leaves the minimap closed while the repository map hides it");
  assert.doesNotMatch(overview.said, /Minimap shown/, `N does not announce a minimap that is not drawn, said "${overview.said}"`);
  await evaluate(({ document }) => document.querySelector(".ccity-island-nav").click());
  await settle();
  await evaluate(({ town }) => town.viewer.el.querySelector(".ccity-gl").focus());
  await press();
  assert.equal(await evaluate(({ town }) => town.viewer.minimap()), true, "N still opens the minimap in the town view");
});

cityTest("inspector cameras wait for idle and selecting a pane returns to play without detaching", async ({ navigate, evaluate, send }) => {
  await navigate("?cityTime&config=%7B%7D");
  const result = await evaluate(({ town, RepoTown, document }) => {
    const v = town.viewer, find = selector => v.el.querySelector(selector);
    const advance = wall => RepoTown.advanceTime(v.debugId, { wall });
    const toggle = () => find('[data-control="inspector.camera"]').click();
    const inspect = id => {
      find(".ccity-cameras").click();
      find(`.ccity-pick button[data-id="${id}"]`).click();
    };
    v.inspect("#1");
    const issue = find('[data-control="inspector.close"]').previousElementSibling.title;
    toggle();
    const playable = !v.mosaic && !v.el.classList.contains("ccity-zen") && !find(".ccity-cover").inert;
    advance(9);
    const before = v.camera().zoom;
    find("canvas.ccity-gl").dispatchEvent(new KeyboardEvent("keydown", { key: "+", bubbles: true }));
    advance(9);
    const delayed = !v.mosaic && v.camera().zoom > before;
    advance(1);
    const tile = v.mosaic.state()[0].target;
    inspect("m");
    advance(11);
    const reading = !v.mosaic && find(".ccity-details").open;
    toggle();
    inspect("d");
    toggle();
    advance(10);
    const wall = v.mosaic.state();
    advance(4);
    const moved = v.mosaic.state()[1].camera;
    const r = find("canvas.ccity-gl").getBoundingClientRect();
    const x = r.left + r.width * 5 / 6, y = r.top + r.height / 4;
    return { issue, tile, playable, delayed, reading, wall, moved, x, y, hit: document.elementFromPoint(x, y).dataset.id };
  });
  assert.equal(result.issue, "Attach camera");
  assert.ok(result.playable && result.delayed && result.reading);
  assert.deepEqual(result.wall.map(p => p.target), [result.tile, "m", "d"]);
  assert.notDeepEqual(result.moved, result.wall[1].camera);
  assert.equal(result.hit, "m");
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, x: result.x, y: result.y, button: "left", clickCount: 1 });
  }
  assert.deepEqual(await evaluate(({ town, RepoTown }) => {
    const v = town.viewer, advance = wall => RepoTown.advanceTime(v.debugId, { wall });
    const picked = [v.mosaic, v.glowing(), v.el.classList.contains("ccity-zen")];
    advance(9);
    const waiting = !v.mosaic;
    advance(1);
    const targets = v.mosaic.state().map(p => p.target);
    v.el.querySelector(".ccity-exit-mosaic").click();
    return [...picked, waiting, targets, v.mosaic];
  }), [null, "m", false, true, [result.tile, "m", "d"], null]);
});

cityTest("idle panes fly out of the town and rejoin as soon as a view is selected", async ({ navigate, evaluate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await navigate("?cityTime&config=%7B%7D");
  const result = await evaluate(({ town, RepoTown }) => {
    const v = town.viewer, advance = wall => RepoTown.advanceTime(v.debugId, { wall });
    const labels = v.el.querySelector(".ccity-labels");
    const divider = () => {
      const pixels = labels.getContext("2d").getImageData(labels.width * 2 / 3 - 10, 0, 20, 1).data;
      return pixels.filter((alpha, i) => i % 4 === 3 && alpha === 255).length;
    };
    for (const id of ["#1", "m", "d"]) {
      v.inspect(id);
      v.el.querySelector('[data-control="inspector.camera"]').click();
    }
    advance(10);
    const start = v.mosaic.state()[0], townWidth = labels.clientWidth / v.camera().zoom;
    advance(0.45);
    const opening = divider(), halfway = v.mosaic.state()[0];
    advance(0.55);
    const open = divider(), end = v.mosaic.state()[0];
    v.el.querySelector('.ccity-camera-views [data-id="m"]').click();
    const picked = !v.mosaic && v.glowing() === "m";
    advance(0.3);
    const closing = divider();
    advance(0.4);
    const closed = divider();
    advance(9.31);
    advance(0.45);
    const interrupted = divider();
    v.el.querySelector(".ccity-exit-mosaic").click();
    advance(0.01);
    const reversing = divider();
    advance(0.6);
    return { start, townWidth, halfway, end, opening, open, picked, closing, closed, interrupted, reversing, returned: divider() };
  });
  assert.ok(Math.abs(result.start.camera.w - result.townWidth * result.start.rect[2]) < 1e-6);
  assert.ok(result.start.camera.w > result.halfway.camera.w && result.halfway.camera.w > result.end.camera.w);
  assert.ok(result.opening > 0 && result.opening < result.open);
  assert.ok(result.picked && result.closing > 0 && result.closing < result.open);
  assert.equal(result.closed, 0);
  assert.ok(result.reversing > 0 && result.reversing <= result.interrupted && result.interrupted < result.open);
  assert.equal(result.returned, 0);
});

cityTest("sparse gamepads get independent cursors and live mosaic cameras", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown, navigator, frames2 }) => {
    const v = town.viewer, find = selector => v.el.querySelector(selector);
    const device = index => ({ index, connected: true, axes: [0, 0], buttons: [{ pressed: false }, { pressed: false }] });
    const first = device(0), other = device(3), devices = [first, null, null, other];
    Object.defineProperty(navigator, "getGamepads", { value: () => devices });
    window.dispatchEvent(new Event("gamepadconnected"));
    await frames2();
    const one = find('[data-pad="0"]'), four = find('[data-pad="3"]');
    const initial = [one.textContent, four.textContent, find(".ccity-cameras").textContent];
    const x = one.style.left, y = four.style.left;
    first.axes[0] = 0.1;
    other.axes[0] = 1;
    await frames2();
    const independent = one.style.left === x && parseFloat(four.style.left) > parseFloat(y);
    other.axes[0] = 0;
    v.focus("pull-123");
    await frames2();
    const map = find(".ccity-gl").getBoundingClientRect();
    const target = v.pick(map.width / 2, map.height / 2);
    first.buttons[0].pressed = true;
    await frames2();
    const selected = RepoTown.query("town", "navigation").selected;
    first.buttons[0].pressed = false;
    first.buttons[1].pressed = true;
    await frames2();
    first.buttons[1].pressed = false;
    const advance = () => RepoTown.advanceTime(v.debugId, { wall: 11 });
    advance();
    const before = v.mosaic.state();
    const panes = [...v.el.querySelectorAll(".ccity-camera-views button")].map(b => b.title);
    other.axes[0] = -1;
    await frames2();
    other.axes[0] = 0;
    const tracked = JSON.stringify(before) !== JSON.stringify(v.mosaic.state());
    first.buttons[0].pressed = true;
    await frames2();
    const returned = !v.mosaic;
    devices[0] = null;
    await frames2();
    advance();
    const solo = v.mosaic.state()[0].target;
    devices[3] = null;
    await frames2();
    return { initial, independent, target, selected, panes, tracked, returned, solo,
      removed: !v.mosaic && !find(".ccity-gamepad") && find(".ccity-cameras").hidden };
  });
  assert.deepEqual(result.initial, ["P1", "P4", "Cameras (2)"]);
  assert.ok(result.independent);
  assert.ok(result.target);
  assert.equal(result.selected, result.target);
  assert.deepEqual(result.panes, ["View Gamepad 1", "View Gamepad 4"]);
  assert.ok(result.tracked);
  assert.ok(result.returned);
  assert.equal(result.solo, "gamepad:3");
  assert.ok(result.removed);
});

cityTest("controller cameras share the four slots with inspected subjects without displacing them", async ({ navigate, evaluate }) => {
  await navigate("?cityTime&config=%7B%7D");
  const result = await evaluate(({ town, RepoTown, navigator }) => {
    const v = town.viewer, find = selector => v.el.querySelector(selector);
    v.inspect("#1");
    find('[data-control="inspector.camera"]').click();
    v.inspect("m");
    const attach = find('[data-control="inspector.camera"]');
    const devices = Array.from({ length: 4 }, (_, index) => ({ index, connected: true, axes: [], buttons: [] }));
    Object.defineProperty(navigator, "getGamepads", { value: () => devices });
    const advance = wall => RepoTown.advanceTime(v.debugId, { wall });
    advance(0);
    const capped = attach.disabled;
    v.closeInspector();
    const manage = i => {
      find(".ccity-cameras").click();
      return find(`.ccity-pick [data-id="gamepad:${i}"]`);
    };
    const full = manage(3).disabled;
    find('.ccity-pick [data-id="gamepad:0"]').click();
    manage(3).click();
    advance(11);
    const tracked = v.mosaic.state().map(p => p.target);
    const rings = [...v.el.querySelectorAll(".ccity-gamepad")];
    find('.ccity-camera-views [data-id="gamepad:3"]').click();
    advance(0);
    return { full, capped, tracked, returned: !v.mosaic && rings.length === 4 && rings.every(r => !r.hidden) };
  });
  assert.deepEqual(result, { full: true, capped: true, tracked: ["bug", "gamepad:1", "gamepad:2", "gamepad:3"], returned: true });
});

cityTest("camera delay, Escape and detaching work across repeated idle cycles", async ({ navigate, evaluate }) => {
  await navigate("?cityTime&config=%7B%7D");
  assert.deepEqual(await evaluate(({ town, RepoTown, document }) => {
    const v = town.viewer, find = selector => v.el.querySelector(selector);
    const advance = wall => RepoTown.advanceTime(v.debugId, { wall });
    const toggle = id => {
      v.inspect(id);
      const button = find('[data-control="inspector.camera"]');
      button.click();
      return button.title;
    };
    toggle("#1");
    find(".ccity-cameras").click();
    const delay = find(".ccity-camera-delay select");
    delay.value = "5";
    delay.dispatchEvent(new Event("change", { bubbles: true }));
    advance(6);
    const picking = !v.mosaic && v.pickingVital() === "cameras";
    find('.ccity-pick button[data-id="m"]').click();
    find('[data-control="inspector.camera"]').click();
    advance(5);
    const r = find("canvas.ccity-gl").getBoundingClientRect();
    const halves = [0.25, 0.75].map(y => document.elementFromPoint(r.left + r.width / 2, r.top + y * r.height).dataset.id);
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    const escaped = !v.mosaic;
    advance(5);
    const returned = !!v.mosaic;
    const detach = toggle("#1");
    advance(5);
    const solo = v.mosaic.state()[0].target;
    toggle("m");
    advance(20);
    return [picking, halves.sort(), escaped, returned, detach, solo, v.mosaic, find(".ccity-cameras").hidden];
  }), [true, ["bug", "m"], true, true, "Detach camera", "m", null, true]);
});

cityTest("a phone can select all four live views and must detach one before adding another", async ({ navigate, evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 667, deviceScaleFactor: 1, mobile: true });
  await navigate("?cityTime&config=%7B%7D");
  const result = await evaluate(({ town, RepoTown, document }) => {
    const v = town.viewer;
    const camera = id => {
      v.inspect(id);
      return v.el.querySelector('[data-control="inspector.camera"]');
    };
    for (const id of ["#1", "m", "d", "branch"]) camera(id).click();
    const full = camera("fix").disabled;
    camera("#1").click();
    camera("fix").click();
    RepoTown.advanceTime(v.debugId, { wall: 10 });
    const canvas = v.el.querySelector("canvas.ccity-gl").getBoundingClientRect();
    const hits = v.mosaic.state().map(({ rect: [x, y, w, h] }) => {
      const hit = document.elementFromPoint(canvas.left + (x + w / 2) * canvas.width, canvas.top + (y + h / 2) * canvas.height);
      return hit.dataset.id;
    });
    return { full, hits };
  });
  assert.deepEqual(result, { full: true, hits: ["m", "d", "branch", "fix"] });
});

cityTest("mosaic resolves issue tiles and follows moving NPCs while the edit is held", async ({ navigate, evaluate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const mosaic = { scenes: [{ at: 0, target: "#1" }, { at: 2, target: "m" }, { at: 5, targets: ["m", "d"] }] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ view: { mosaic } }))}`);
  const result = await evaluate(({ town, RepoTown }) => {
    const v = town.viewer, edit = v.mosaic;
    const tile = edit.state()[0];
    edit.seek(4);
    const start = edit.state()[0];
    RepoTown.advanceTime(v.debugId, { wall: 4 });
    const moved = edit.state()[0], frame = v.world.frame;
    v.snapshot();
    const repeated = edit.state()[0], after = v.world.frame;
    edit.seek(7);
    RepoTown.advanceTime(v.debugId, { wall: 3 });
    const pair = edit.state();
    RepoTown.advanceTime(v.debugId, { wall: 2 });
    return { tile, start, moved, repeated, frame, after, pair, joined: edit.state() };
  });
  assert.equal(result.tile.target, "#1");
  assert.equal(result.moved.target, "m");
  assert.ok(result.start.camera.x - result.moved.camera.x > 2);
  assert.deepEqual(result.repeated, result.moved);
  assert.equal(result.after, result.frame);
  assert.deepEqual(result.pair.map(p => p.target), ["m", "d"]);
  assert.equal(result.joined.length, 1);
});

cityTest("a cut scene transitions from a split to a live target wall", async ({ navigate, evaluate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const extensions = [{ version: 1, id: "film", contributes: [{ id: "wall", point: "city.cutScenes",
    view: { title: "Wall", scenes: [
      { at: 0, targets: ["$a", "$b"] },
      { at: 2, targets: ["$a", "$b", "$c"], layout: { principal: 2, slots: [1, 0] } },
    ] } }] }];
  const mosaic = { cutScene: "film:wall", args: { a: "m", b: "d", c: "#1" } };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ extensions, view: { mosaic } }))}`);
  const result = await evaluate(({ town }) => {
    const edit = town.viewer.mosaic;
    edit.seek(3);
    const during = edit.state();
    edit.seek(4);
    const after = edit.state();
    const image = town.viewer.snapshot();
    return { boundary: during[0].left, after: after.map(p => [p.target, p.rect]), image: image.startsWith("data:image/") };
  });
  assert.equal(result.boundary, 0.5);
  assert.deepEqual(result.after, [["m", [2 / 3, 0.5, 1 - 2 / 3, 0.5]],
    ["d", [2 / 3, 0, 1 - 2 / 3, 0.5]], ["#1", [0, 0, 2 / 3, 1]]]);
  assert.equal(result.image, true);
});

cityTest("mosaic wipes reveal the new camera without rescaling either half or advancing the town", async ({ navigate, evaluate, send }) => {
  const mosaic = { scenes: [
    { at: 0, panes: [{ id: "wide", camera: { x: 0, z: 0, w: 28 } }] },
    { at: 2, transition: { type: "wipe", duration: 2 }, panes: [
      { id: "a", rect: [0, 0, 0.5, 1], camera: { x: -3, z: 0, w: 10 } },
      { id: "b", rect: [0.5, 0, 0.5, 1], camera: { x: 3, z: 0, w: 10, yaw: 90 } },
    ] },
  ] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ view: { mosaic } }))}`);
  assert.equal(await evaluate(({ town }) => {
    const v = town.viewer;
    v.mosaic.seek(3);
    return v.mosaic.state().length;
  }), 2);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const result = await evaluate(async ({ town, document, RepoTown }) => {
    const v = town.viewer;
    v.mosaic.seek(0);
    v.mosaic.play();
    RepoTown.advanceTime(v.debugId, { wall: 3 });
    const frame = v.world.frame, boundary = v.mosaic.state()[0].left;
    const sample = async time => {
      v.mosaic.seek(time);
      const image = new Image();
      image.src = v.snapshot(); await image.decode();
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.canvas.width = image.width / 2; ctx.canvas.height = image.height;
      return [0, 1].map(i => {
        ctx.drawImage(image, -i * ctx.canvas.width, 0);
        return ctx.canvas.toDataURL();
      });
    };
    const before = await sample(0), during = await sample(3), after = await sample(4);
    const labels = v.el.querySelector(".ccity-labels");
    const pixels = labels.getContext("2d").getImageData(0, 0, labels.width, 1).data;
    const divider = Array.from(pixels).filter((alpha, i) => i % 4 === 3 && alpha === 255).length;
    return [v.stats().renderer, boundary, divider, v.world.frame === frame, before[0] !== after[0], before[1] !== after[1],
      after[0] !== after[1], during[0] === after[0], during[1] === before[1]];
  });
  assert.deepEqual(result, ["webgl", 0.5, 12, true, true, true, true, true, true]);
});

cityTest("slanted splits clip both live shots and keep a constant-width rotating gutter", async ({ navigate, evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 800, height: 500, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const panes = [{ id: "west", camera: { x: -3, z: 0, w: 20 } }, { id: "east", camera: { x: 3, z: 0, w: 20 } }];
  const mosaic = { gutter: 10, scenes: [
    { at: 0, panes, split: 45 }, { at: 2, panes, split: -45, transition: { type: "fly", duration: 2 } },
    { at: 5, panes: [panes[0]] },
  ] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ view: { mosaic } }))}`);
  const result = await evaluate(async ({ town, document, RepoTown }) => {
    const v = town.viewer, results = [];
    RepoTown.advanceTime(v.debugId, { wall: 4 });
    const ctx = document.createElement("canvas").getContext("2d");
    for (const time of [0, 3, 4, 7, 0]) {
      v.mosaic.seek(time);
      const image = new Image(); image.src = v.snapshot(); await image.decode();
      ctx.canvas.width = image.width; ctx.canvas.height = image.height;
      ctx.drawImage(image, 0, 0);
      const x = image.width / 2, y = image.height / 2;
      const row = new Uint32Array(ctx.getImageData(0, y - 100, image.width, 1).data.buffer);
      const center = new Uint32Array(ctx.getImageData(x, y, 1, 1).data.buffer)[0];
      const seam = x + (time === 0 ? 100 : time === 4 ? -100 : 0);
      const solid = row.slice(seam - 12, seam + 12).filter(color => color === center).length;
      const layer = v.el.querySelector(".ccity-labels").getContext("2d");
      const opaque = offset => {
        const pixels = layer.getImageData(x + offset, y - 100, 60, 200).data;
        let count = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i] === 255) count++;
        return count;
      };
      results.push([solid, opaque(-220), opaque(160)]);
    }
    return results;
  });
  for (const index of [0, 2, 4]) {
    assert.ok(result[index][0] >= 12 && result[index][0] <= 15, JSON.stringify(result));
    assert.equal(result[index][1], 12000);
    assert.ok(result[index][2] < 6000);
  }
  assert.equal(result[1][0], 10);
  assert.ok(result[3][1] < 6000);
  assert.equal(result[0][0], result[4][0]);
});

test("cityTest and browser evaluation reject script strings before contacting Chrome", async () => {
  // @ts-expect-error Verify the runtime guard for untyped callers.
  assert.throws(() => cityTest("invalid", "document.title"), TypeError);
  const evaluate = pageEvaluator(() => assert.fail("Unexpected browser command"));
  // @ts-expect-error Verify the runtime guard for untyped callers.
  await assert.rejects(evaluate("document.title"), TypeError);
});

cityTest("browser callbacks receive fixture data by value and surface rejected promises", async ({ evaluate }) => {
  const fixture = { label: "a `quoted` ${value}\nline", items: [1] };
  const result = await evaluate(async ({ frames2 }, data, item) => {
    await frames2();
    data.items.push(item);
    return data;
  }, fixture, 2);
  assert.deepEqual(result, { label: fixture.label, items: [1, 2] });
  assert.deepEqual(fixture.items, [1]);
  await assert.rejects(evaluate(async () => { throw new Error("page failure"); }), /page failure/);
});

cityTest("the factory scan material moves in WebGL and holds its pattern in reduced motion", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, location }) => {
    const root = `${location.origin}/engine/modules/render`;
    const { meshProgram } = await import(`${root}/webgl.js`);
    const { buffer, quad, packColor } = await import(`${root}/mesh.js`);
    const { FACTORY_SCAN, FACTORY_SCAN_STILL } = await import(`${root}/materials.js`);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const gl = canvas.getContext("webgl", { antialias: false });
    if (!gl) throw new Error("The scan material needs WebGL");
    const prog = meshProgram(gl);
    const vbo = gl.createBuffer();
    const mvp = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    function draw(material, time) {
      const mesh = buffer();
      quad(mesh, [-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], packColor([0, 0.5, 1], 0.32, material), -1000);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.view(), gl.STATIC_DRAW);
      prog.use(mvp, time, 0, false, [1, 1, 1]);
      prog.bind();
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      const pixels = new Uint8Array(32 * 4);
      gl.readPixels(0, 16, 32, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return [...pixels].filter((_, i) => i % 4 === 3);
    }
    return {
      idle: draw(1, 0),
      moving: [draw(FACTORY_SCAN, 0), draw(FACTORY_SCAN, 1)],
      still: [draw(FACTORY_SCAN_STILL, 0), draw(FACTORY_SCAN_STILL, 1)],
    };
  });
  assert.equal(new Set(result.idle).size, 1, "plain emission is unaffected");
  assert.ok(new Set(result.still[0]).size > 1, "the fixed frame still shows a scan pattern");
  assert.deepEqual(result.still[0], result.still[1]);
  assert.notDeepEqual(result.moving[0], result.moving[1]);

  // Compare WebGL pixel centers against the exact-real model in spec/FactoryScan.fst.
  const fract = x => x - Math.floor(x);
  const smoothstep = (lo, hi, x) => {
    const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  };
  const lines = 1 - smoothstep(0.08, 0.3, Math.abs(fract((16.5 / 16 - 1) * 12) - 0.5));
  for (const { phase, row } of [
    { phase: 0, row: result.still[0] }, { phase: 0, row: result.moving[0] }, { phase: 0.45, row: result.moving[1] },
  ]) {
    row.forEach((alpha, i) => {
      const x = (i + 0.5) / 16 - 1;
      const beam = 1 - smoothstep(0.06, 0.28, Math.abs(fract(x * 2 - phase) - 0.5));
      const expected = 255 * 0.32 * (0.3 + 0.7 * beam * (0.65 + 0.35 * lines));
      assert.ok(Math.abs(alpha - expected) <= 2, `pixel ${i}, phase ${phase}: expected ${expected}, got ${alpha}`);
    });
  }
});

cityTest("the motion trail material moves its highlight and holds it in reduced motion", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, location }, materialIds) => {
    const root = `${location.origin}/engine/modules/render`;
    const { meshProgram } = await import(`${root}/webgl.js`);
    const { buffer, packColor } = await import(`${root}/mesh.js`);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const gl = canvas.getContext("webgl", { antialias: false });
    if (!gl) throw new Error("The motion trail needs WebGL");
    const prog = meshProgram(gl), vbo = gl.createBuffer();
    const mvp = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    function draw(material, time) {
      const mesh = buffer(), vertices = [
        [-1, -1, 0, 0], [1, -1, 0, 0.999], [1, 1, 0, 0.999],
        [-1, -1, 0, 0], [1, 1, 0, 0.999], [-1, 1, 0, 0],
      ];
      for (const [x, y, z, progress] of vertices) {
        mesh.v(x, y, z, 0, 0, 1, packColor([0.3, 0.5, 0.8], 0.7, material + progress), -1000);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.view(), gl.STATIC_DRAW);
      prog.use(mvp, time, 0, false, [1, 1, 1]);
      prog.bind();
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      const pixels = new Uint8Array(32 * 4);
      gl.readPixels(0, 16, 32, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return Array.from({ length: 32 }, (_, i) => [...pixels.slice(i * 4, i * 4 + 4)]);
    }
    return {
      moving: [draw(materialIds.motion, 0), draw(materialIds.motion, 1)],
      still: [draw(materialIds.still, 0), draw(materialIds.still, 1)],
    };
  }, { motion: MOTION_TRAIL, still: MOTION_TRAIL_STILL });
  assert.notDeepEqual(result.moving[0], result.moving[1], "the highlight follows moving time");
  assert.deepEqual(result.still[0], result.still[1], "reduced motion keeps a deterministic trail");

  const fract = x => x - Math.floor(x);
  const smoothstep = (lo, hi, x) => {
    const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  };
  for (const { phase, row } of [
    { phase: 0, row: result.still[0] }, { phase: 0, row: result.moving[0] }, { phase: MOTION_TRAIL_SPEED, row: result.moving[1] },
  ]) {
    row.forEach(([red, green, blue, alpha], i) => {
      const progress = (i + 0.5) / row.length * 0.999;
      const beam = 1 - smoothstep(0.055, 0.24, Math.abs(fract(progress - phase) - 0.5));
      const trail = 0.28 + 0.72 * beam;
      const expectedAlpha = 255 * 0.7 * trail;
      const tint = 0.18 + 0.42 * trail;
      const expectedColor = [0.3, 0.5, 0.8].map(channel => 255 * (channel + (1 - channel) * tint));
      assert.ok(Math.abs(alpha - expectedAlpha) <= 2, `pixel ${i}, phase ${phase}: expected alpha ${expectedAlpha}, got ${alpha}`);
      for (const [channel, expected] of [red, green, blue].map((value, j) => [value, expectedColor[j]])) {
        assert.ok(Math.abs(channel - expected) <= 2, `pixel ${i}, phase ${phase}: expected color ${expected}, got ${channel}`);
      }
    });
  }
});

cityTest("an NPC edit raises the same draft's WebGL beams without moving its foundation", async ({ evaluate }) => {
  const [start, edited] = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div");
    box.style.cssText = "width:640px;height:480px";
    document.body.append(box);
    const v = RepoTown.view(box, { name: "octo/growth" }, {
      game: { seed: 4, economy: false }, motion: false, sound: false, minimap: false
    });
    try {
      await frames2();
      const issue = v.world.fileIssue({ title: "Add dark mode", assignee: "copilot" });
      const canvas = v.el.querySelector(".ccity-gl");
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const width = ctx.canvas.width = canvas.clientWidth, height = ctx.canvas.height = canvas.clientHeight;
      // Selection changes only this mesh in the WebGL canvas, excluding labels and the agent.
      function pixels(id) {
        v.select(id);
        v.snapshot();
        ctx.drawImage(canvas, 0, 0, width, height);
        return new Uint32Array(ctx.getImageData(0, 0, width, height).data.buffer);
      }
      const samples = [];
      for (let i = 0; i < 80 && samples.length < 2; i++) {
        RepoTown.advanceTime(v.debugId, { game: 0.25 });
        const pr = v.model.entities.find(e => e.closes === issue);
        if (!pr || pr.size === samples.at(-1)?.size) continue;
        if (!samples.length) {
          v.select(pr.id);
          v.focus(pr.id);
          v.zoom(110 / v.camera().zoom);
        }
        const plain = pixels(null), selected = pixels(pr.id);
        const changed = (color, j) => color !== selected[j];
        samples.push({ id: pr.id, branch: pr.branch, state: pr.state, size: pr.size, renderer: v.stats().renderer,
          top: Math.floor(plain.findIndex(changed) / width), bottom: Math.floor(plain.findLastIndex(changed) / width) });
      }
      return samples;
    } finally { v.destroy(); box.remove(); }
  });
  assert.equal(start.renderer, "webgl");
  assert.equal(start.size, 0);
  assert.equal(start.state, "draft");
  assert.deepEqual([edited.id, edited.branch, edited.state], [start.id, start.branch, "draft"]);
  assert.ok(edited.size > 0 && edited.top >= 0 && edited.top < start.top);
  assert.equal(edited.bottom, start.bottom);
});

cityTest("a building born during a time-travel jump has grown in when the jump ends", async ({ evaluate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const [jumped, settled] = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div");
    box.style.cssText = "width:640px;height:480px";
    document.body.append(box);
    const start = async () => {
      const v = RepoTown.view(box, { name: "octo/jump" }, { game: { seed: 4, economy: false }, sound: false, minimap: false });
      await frames2();
      return { v, issue: v.world.fileIssue({ title: "Add dark mode", assignee: "copilot" }) };
    };
    // Find when the agent opens its pull request, then replay the same seed in one jump that ends well after it.
    let { v, issue } = await start(), seconds = 0;
    while (seconds < 200 && !v.model.entities.some(e => e.closes === issue)) RepoTown.advanceTime(v.debugId, { game: 1 }), seconds++;
    v.destroy();
    ({ v, issue } = await start());
    try {
      RepoTown.advanceTime(v.debugId, { game: seconds + 4 });
      const pr = v.model.entities.find(e => e.closes === issue);
      v.fitEntities([pr.id]);
      const canvas = v.el.querySelector(".ccity-gl");
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const width = ctx.canvas.width = canvas.clientWidth, height = ctx.canvas.height = canvas.clientHeight;
      function pixels(id) {
        v.select(id);
        v.snapshot();
        ctx.drawImage(canvas, 0, 0, width, height);
        return new Uint32Array(ctx.getImageData(0, 0, width, height).data.buffer);
      }
      // Selection repaints only the selected mesh, so the changed area measures how much of the building is drawn.
      const area = () => { const plain = pixels(null), selected = pixels(pr.id); return plain.filter((c, j) => c !== selected[j]).length; };
      const jumped = area();
      RepoTown.advanceTime(v.debugId, { wall: 1.6 });
      return [jumped, area()];
    } finally { v.destroy(); box.remove(); }
  });
  assert.ok(settled > 0);
  assert.ok(jumped >= settled * 0.5, `drawn area ${jumped} right after the jump, ${settled} once settled`);
});

cityTest("fitting a sparse town keeps its outer streets and parkland inside the viewport", async ({ evaluate }) => {
  const frames = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div");
    box.style.cssText = "width:918px;height:534px";
    document.body.append(box);
    const v = RepoTown.view(box, { name: "sample/camera", issues: [{ id: "issue", title: "Station clock" }] },
      { game: { seed: 1, economy: false }, sound: false, minimap: false, motion: false, inset: { top: 48, bottom: 36 } });
    try {
      const canvas = box.querySelector(".ccity-gl");
      const edges = () => {
        const { clientWidth: width, clientHeight: height } = canvas;
        const { minBx, maxBx, minBz, maxBz } = v.layout.bounds;
        const { x, z, yaw, pitch, zoom } = v.camera();
        const angle = yaw * Math.PI / 180, tilt = pitch * Math.PI / 180;
        const corners = [3 * minBx - 2.5, 3 * maxBx + 2.5].flatMap(px => [3 * minBz - 2.5, 3 * maxBz + 2.5].map(pz => [
          width / 2 + ((px - x) * Math.cos(angle) - (pz - z) * Math.sin(angle)) * zoom,
          height / 2 + ((px - x) * Math.sin(angle) + (pz - z) * Math.cos(angle)) * Math.sin(tilt) * zoom,
        ]));
        return { selected: v.selected ?? null, margins: corners.flatMap(([sx, sy]) => [sx, width - sx, sy - 48, height - 36 - sy]) };
      };
      await frames2();
      const initial = edges();
      v.zoom(2);
      v.rotate();
      canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "0", bubbles: true }));
      const fitted = edges();
      box.style.height = "320px";
      await frames2();
      return { initial, fitted, resized: edges() };
    } finally { v.destroy(); box.remove(); }
  });
  for (const [name, { selected, margins }] of Object.entries(frames)) {
    assert.equal(selected, null);
    assert.ok(Math.min(...margins) > 0, `${name}: minimum clearance ${Math.min(...margins)}px`);
  }
});

cityTest("the fitted camera follows a growing town until the player moves it", async ({ evaluate }) => {
  const [start, grown, moved, kept] = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div");
    box.style.cssText = "width:640px;height:480px";
    document.body.append(box);
    const data = n => ({ name: "octo/grow", pulls: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, title: `Change ${i}`, state: "merged", size: 40 })) });
    const v = RepoTown.view(box, data(1), { game: { seed: 1, economy: false }, sound: false, minimap: false, motion: false });
    try {
      await frames2();
      const start = v.camera().zoom;
      v.update(data(40));
      const grown = v.camera().zoom;
      v.zoom(1.5);
      const moved = v.camera().zoom;
      v.update(data(120));
      return [start, grown, moved, v.camera().zoom];
    } finally { v.destroy(); box.remove(); }
  });
  assert.ok(grown < start * 0.9, `zoom ${start} -> ${grown}`);
  assert.equal(kept, moved);
});

cityTest("finished work hides its sign until the camera is at street level", async ({ evaluate }) => {
  const [far, near] = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div");
    box.style.cssText = "width:640px;height:480px";
    document.body.append(box);
    const v = RepoTown.view(box, { name: "octo/signs", issues: [{ id: "done", title: "Done", state: "closed" }, { id: "todo", title: "Todo" }],
      pulls: [{ id: "shipped", title: "Shipped", state: "merged", size: 40 }, { id: "wip", title: "Open", state: "open", size: 40 }] },
    { game: { seed: 1, economy: false }, sound: false, minimap: false, motion: false });
    try {
      await frames2();
      const triangles = zoom => { v.zoom(zoom / v.camera().zoom); v.snapshot(); return v.stats().triangles; };
      return [triangles(20), triangles(80)];
    } finally { v.destroy(); box.remove(); }
  });
  // Two quads: the merged pull request's and the completed issue's signs.
  assert.equal(near - far, 4);
});

cityTest("Selection highlights the factory surface without painting the road", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, frames2, document }) => {
    const v = town.viewer;
    const factory = v.model.entities.find(e => e.kind === "agent" && v.layout.lots.get(e.id)?.slot === 2);
    v.select(factory.id);
    v.focus(factory.id);
    await frames2();
    const sample = async () => {
      const image = new Image();
      image.src = v.snapshot(); await image.decode();
      const ctx = document.createElement("canvas").getContext("2d");
      const scale = image.width / v.el.querySelector(".ccity-gl").clientWidth;
      const { zoom, pitch } = v.camera();
      const offset = zoom * scale * Math.sin(pitch * Math.PI / 180);
      // The wide factory's cursor halo extends past the near edge of the road.
      return [-1.1, 1.1, 1.35].map(side => {
        ctx.drawImage(image, image.width / 2 - 6, image.height / 2 + side * offset - 6, 12, 12, 0, 0, 12, 12);
        return ctx.canvas.toDataURL();
      });
    };
    const [roof, road] = await sample();
    v.select(null);
    const [plainRoof, plainRoad, beyondHalo] = await sample();
    v.setKeyboardCursor(true);
    const cursor = v.moveCursor(0, 0);
    const [cursorRoof, , cursorRoad] = await sample();
    v.setKeyboardCursor(false);
    const [restoredRoof] = await sample();
    v.select(factory.id);
    const [selectedRoof] = await sample();
    return { steady: roof === selectedRoof, highlighted: roof !== plainRoof, clear: road === plainRoad,
      textured: cursor.tile.id === factory.id && cursorRoof !== plainRoof, roadClear: cursorRoad === beyondHalo,
      restored: restoredRoof === plainRoof };
  });
  assert.deepEqual(result, { steady: true, highlighted: true, clear: true, textured: true, roadClear: true, restored: true });
});

cityTest("Town Hall occludes a street circuit until the camera turns around", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div");
    box.style.cssText = "width:800px;height:600px";
    document.body.append(box);
    const v = RepoTown.view(box, { issues: [{ id: "left", related: [{ relation: "blocks", ref: "right" }] }, { id: "right" }] }, {
      motion: false, map: { grid: "1H2", pins: { 1: "left", 2: "right" }, townHall: "capital" }
    });
    try {
      v.focus("branch");
      await frames2();
      // Keep the grayscale basemap constant while toggling only the circuit.
      v.el.querySelector('[data-layer="repotown.hud:layers.closes"]').click();
      const input = v.el.querySelector('[data-layer="repotown.hud:layers.blocks"]');
      // The road at z=-1.5 crosses the camera's centre line at x=-1.5.
      // At 45 degrees this point is directly behind the clock tower.
      const sample = async side => {
        const image = new Image();
        image.src = v.snapshot(); await image.decode();
        const scale = image.width / v.el.querySelector(".ccity-gl").clientWidth;
        const ctx = document.createElement("canvas").getContext("2d");
        const p = v.locate("branch"), { zoom, pitch } = v.camera(), angle = pitch * Math.PI / 180;
        const height = v.layout.lots.get("branch").hall.height;
        const y = p.y + zoom * (height / 2 * Math.cos(angle) + side * 1.5 * Math.SQRT2 * Math.sin(angle));
        ctx.drawImage(image, p.x * scale - 6, y * scale - 6, 12, 12, 0, 0, 12, 12);
        return ctx.canvas.toDataURL();
      };
      const behind = await sample(-1);
      input.click();
      const hidden = behind === await sample(-1);
      v.rotate(2);
      await frames2();
      const front = await sample(1);
      input.click();
      return { hidden, visible: front !== await sample(1) };
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result, { hidden: true, visible: true });
});

cityTest("city bars follow query matches on buildings and people without a minimap", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); box.style.cssText = "width:800px;height:600px"; document.body.append(box);
    const data = number => ({ name: "octo/bars", people: [{ id: "m", avatar: "mona" }],
      issues: [{ id: "i", number }, { id: "closed", state: "closed" }] });
    const v = RepoTown.view(box, data(4), { minimap: false, motion: false });
    try {
      const manifest = query => ({ version: 1, id: "custom", contributes: [
        { id: "activity", point: "city.bars", view: { query, max: 10, bands: [{ min: 0, tone: "info" }] } }
      ] });
      const ext = v.ui.install(manifest("SELECT number AS value FROM issues WHERE state = 'open' UNION SELECT id FROM halls UNION SELECT busy AS value FROM people"));
      const read = () => { v.snapshot(); return Object.fromEntries(v.healthBars().map(b => [b.id, b.health])); };
      await frames2();
      const initial = read();
      v.update(data(12));
      const updated = read();
      let rejected = false;
      try { ext.reload(manifest("SELECT id FROM unknown")); } catch { rejected = true; }
      const retained = read();
      ext.dispose();
      return { initial, updated, rejected, retained, removed: read() };
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result.initial, { i: 40, branch: 100, m: 0 });
  assert.deepEqual(result.updated, { i: 100, branch: 100, m: 0 });
  assert.ok(result.rejected);
  assert.deepEqual(result.retained, result.updated);
  assert.deepEqual(result.removed, {});
});

cityTest("district names stay horizontal and disappear in close-ups", async ({ evaluate }) => {
  const labels = await evaluate(({ town }) => {
    const v = town.viewer, ctx = v.el.querySelector(".ccity-labels").getContext("2d");
    const fillText = ctx.fillText, angles = [];
    ctx.fillText = function (text, ...args) {
      if (text.replaceAll("\u2009", "") === "ISSUES") angles.push(this.getTransform().b);
      fillText.call(this, text, ...args);
    };
    const at = zoom => {
      angles.length = 0;
      v.zoom(zoom / v.camera().zoom);
      v.snapshot();
      return [...angles];
    };
    try {
      const townView = at(50);
      v.rotate(1);
      return [townView, at(100), at(50)];
    } finally { ctx.fillText = fillText; }
  });
  assert.deepEqual(labels, [[0], [], [0]]);
});

cityTest("the Shipyard dock has no floating label", async ({ evaluate }) => {
  const labels = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div"); box.style.cssText = "width:800px;height:600px"; document.body.append(box);
    const v = RepoTown.view(box, { name: "octo/releases", releases: [{ id: "release", tag: "v1", name: "v1" }] },
      { renderer: "none", motion: false, sound: false });
    const ctx = v.el.querySelector(".ccity-labels").getContext("2d"), texts = [], fillText = ctx.fillText.bind(ctx);
    ctx.fillText = (text, ...args) => { texts.push(String(text)); fillText(text, ...args); };
    try { v.snapshot(); return texts; }
    finally { v.destroy(); box.remove(); }
  });
  assert.equal(labels.includes("Shipyard"), false);
});

cityTest("dependency title text and its linked reference share a baseline", async ({ evaluate }) => {
  const offset = await evaluate(async ({ town, document }) => {
    const v = town.viewer;
    v.el.querySelector('.ccity-sr [data-id="dep-vite"]').click();
    await document.fonts.ready;
    const heading = v.el.querySelector(".ccity-details[open] h2");
    const top = node => {
      const range = document.createRange();
      range.selectNode(node);
      return range.getBoundingClientRect().top;
    };
    return top(heading.querySelector("a").firstChild) - top(heading.firstChild);
  });
  assert.equal(offset, 0, "title and reference text should sit at the same height");
});

cityTest("the Star button confirms GitHub writes and follows the signed-in account", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); document.body.append(box);
    const writes = [];
    const state = { mode: "write", repo: "octo/repo", data: { name: "octo/repo", stars: 5801 }, starred: false, version: 1 };
    const client = RepoTown.live({ token: "t".repeat(32), fetch: async (_, init) => {
      if (init.method !== "POST") return Response.json(state);
      const action = JSON.parse(init.body);
      writes.push(action);
      if (writes.length === 3) return Response.json({ error: "Star refused" }, { status: 403 });
      state.starred = action.starred;
      state.data.stars += action.starred ? 1 : -1;
      state.version++;
      return Response.json({ ok: true, changed: true, state });
    } });
    await client.refresh();
    const v = RepoTown.view(box, null, { live: client, renderer: "none", sound: false });
    box.querySelector('[data-id="branch"]').click();
    box.querySelector('.ccity-details[open] [role=tab]:last-child').click();
    const button = box.querySelector(".ccity-stars");
    const settled = async () => {
      for (let i = 0; i < 100 && button.getAttribute("aria-disabled") === "true"; i++) await frames2();
    };
    const out = { initial: button.textContent, exact: button.title.includes((5801).toLocaleString()), writes };
    button.click();
    out.asked = !box.querySelector(".ccity-details").open && document.activeElement === box.querySelector(".ccity-real-actions button:first-child");
    box.querySelector(".ccity-real-actions button:first-child").click(); await settled();
    out.cancelled = writes.length === 0 && document.activeElement === button;
    button.click(); box.querySelector(".ccity-real-yes").click(); button.click(); await settled();
    out.added = [button.textContent, button.getAttribute("aria-pressed"), v.model.stars];
    button.click(); await settled();
    out.removed = [button.textContent, button.getAttribute("aria-pressed"), v.model.stars];
    button.click(); await settled();
    out.failed = [button.textContent, box.querySelector(".ccity-details[open] [role=status]").textContent];
    v.destroy();
    state.mode = "read"; state.version++; await client.refresh();
    const reader = RepoTown.view(box, null, { live: client, renderer: "none", sound: false });
    box.querySelector('[data-id="branch"]').click();
    const readButton = box.querySelector(".ccity-stars");
    readButton.click(); await frames2();
    out.readOnly = readButton.disabled;
    reader.destroy(); box.remove();
    return out;
  });
  assert.deepEqual(result, { initial: "5.8k Stars", exact: true, asked: true, cancelled: true, readOnly: true,
    writes: [true, false, true].map(starred => ({ type: "repo.star", starred })),
    added: ["5.8k Starred", "true", 5802], removed: ["5.8k Stars", "false", 5801], failed: ["5.8k Stars", "GitHub said no: Star refused"] });
});

cityTest("Town Hall opens from the fallback list and follows stars and default-branch CI", async ({ evaluate }) => {
  const states = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div"); document.body.append(box);
    const v = RepoTown.view(box, { name: "octo/repo" }, { renderer: "none", sound: false });
    v.el.querySelector('.ccity-sr [data-id="branch"]').click();
    const dialog = v.el.querySelector(".ccity-details[open]");
    dialog.querySelector('[role=tab]:last-child').click();
    const states = ["pending", "running", "failure", "success"].map((status, stars) => {
      v.update({ name: "octo/repo", stars, branch: { name: "Release", status } });
      return [dialog.querySelector(".ccity-stars").textContent, dialog.querySelector("dl").textContent];
    });
    v.destroy(); box.remove();
    return states;
  });
  assert.deepEqual(states, [["0 Stars", "Default branchReleaseCIpending"], ["1 Star", "Default branchReleaseCIrunning"],
    ["2 Stars", "Default branchReleaseCIfailing"], ["3 Stars", "Default branchReleaseCIpassing"]]);
});

cityTest("Town Hall browses nested source as text and keeps the file open across CI updates", async ({ evaluate }) => {
  const result = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div"); document.body.append(box);
    const branch = { name: "dev", files: [{ path: "src/app.js", content: "<b>text</b>" }] };
    const v = RepoTown.view(box, { branch }, { renderer: "none", sound: false });
    box.querySelector('[data-id="branch"]').click();
    box.querySelector('.ccity-details[open] [role=tab]:last-child').click();
    const pane = box.querySelector(".ccity-source");
    const entry = () => pane.querySelector("[aria-live] button");
    entry().click(); entry().click();
    v.update({ branch: { ...branch, status: "running" } });
    const out = [pane.querySelector("pre").textContent, !!pane.querySelector("b")];
    pane.querySelector("button").click();
    out.push(document.activeElement === entry(), entry().textContent);
    v.update({ branch: { name: "other" } });
    out.push(box.querySelector(".ccity-source").textContent);
    v.destroy(); box.remove();
    return out;
  });
  assert.deepEqual(result, ["<b>text</b>", false, true, "app.js", "SourceNo source files available."]);
});

cityTest("Town Hall Code previews main.tb before README.md and Back restores the root file list", async ({ evaluate }) => {
  const result = await evaluate(({ town, document }) => {
    const v = town.viewer;
    const files = [{ path: "README.md", content: "# Game <b>notes</b>" }, { path: "src/main.tb", content: "nested" }];
    function preview(files) {
      v.update({ name: "octo/preview", branch: { files } });
      v.inspect("branch");
      const code = v.el.querySelector('.ccity-details [role=tab][id$="-code"]');
      code.click();
      const pane = v.el.querySelector(".ccity-source");
      const pre = pane.querySelector("pre");
      const reading = [document.activeElement === code, pre.textContent, !!pre.querySelector("b"), !!pre.querySelector(".ccity-tb-function")];
      pane.querySelector(".ccity-source-path button").click();
      return [...reading, document.activeElement.textContent, pane.querySelectorAll("[aria-live] button").length];
    }
    return [preview(files), preview([...files, { path: "main.tb", content: "flip()" }])];
  });
  assert.deepEqual(result, [[true, "# Game <b>notes</b>", false, false, "README.md", 2],
    [true, "flip()", false, true, "main.tb", 3]]);
});

cityTest("Town Hall floats a CI icon and reveals repository details only on interaction", async ({ send, evaluate }) => {
  const hall = { kind: "hall" };
  const at = await evaluate(async ({ town, frames2, document }, signOffset) => {
    const v = town.viewer;
    v.rotate(); v.focus("branch"); await frames2();
    const p = v.locate("branch"), { zoom, pitch } = v.camera();
    const canvas = v.el.querySelector(".ccity-gl"), rect = canvas.getBoundingClientRect();
    const y = p.y - signOffset * zoom * Math.cos(pitch * Math.PI / 180);
    const sign = async () => {
      const image = new Image(); image.src = v.snapshot(); await image.decode();
      const ctx = document.createElement("canvas").getContext("2d"), scale = image.width / canvas.clientWidth;
      ctx.drawImage(image, p.x * scale - 14, y * scale - 14, 28, 28, 0, 0, 28, 28);
      const pixels = ctx.getImageData(0, 0, 28, 28).data;
      const green = threshold => pixels.filter((r, i) => i % 4 === 0 && pixels[i + 1] > Math.max(r, pixels[i + 2]) + threshold).length;
      return { vivid: green(40), visible: green(5) };
    };
    const normal = await sign(), wire = v.el.querySelector('[data-layer="repotown.hud:layers.closes"]');
    wire.click();
    const muted = await sign();
    wire.click();
    return { x: rect.left + p.x, y: rect.top + y, normal, muted,
      fixed: !!v.el.querySelector(".ccity-repo-tile,.ccity-hud :is(.ccity-title,.ccity-stars,.ccity-ci),.ccity-tip:not([hidden])") };
  }, signHeight(hall) - heightOf(hall) / 2);
  assert.equal(at.fixed, false);
  assert.ok(at.normal.vivid > 100, "the passing CI sign renders above the tower");
  assert.ok(at.muted.vivid < 10 && at.muted.visible > 100, "the layer mutes the green sign without hiding it");
  const mouse = type => send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
  await mouse("mouseMoved");
  const tip = await evaluate(({ town }) => town.viewer.el.querySelector(".ccity-tip:not([hidden])").textContent);
  assert.match(tip, /Capitalocto-org\/hello-cityDefault branchmainCIpassing/);
  assert.ok(tip.includes(await evaluate(() => "Stars" + (5800).toLocaleString())));
  await mouse("mousePressed"); await mouse("mouseReleased");
  assert.deepEqual(await evaluate(({ town }) => {
    const dialog = town.viewer.el.querySelector(".ccity-details[open]"), button = dialog.querySelector(".ccity-stars");
    dialog.querySelector('[role=tab]:last-child').click();
    button.click();
    return [dialog.querySelector("h2").textContent, button.getAttribute("aria-pressed")];
  }), ["octo-org/hello-city main", "true"]);
});

cityTest("repo city renders WebGL, picks, rotates, changes themes, falls back and links to GitHub", async ({ send, evaluate }) => {
  const budget = await evaluate(async ({ document, RepoTown }) => {
    const box = document.createElement("div"); document.body.append(box);
    /** @type {() => void} */
    let notify;
    const live = { mode: "read", repo: "octo/live", data: { name: "octo/live" }, version: 1, labels: [],
      act: async () => ({}), on(fn) { notify = fn; return () => {}; }, start() {}, stop() {} };
    const v = RepoTown.view(box, null, { live, renderer: "none", sound: false });
    live.rateLimits = { rest: { remaining: 80, limit: 100, reset: 100 }, graphql: { remaining: 5, limit: 500, reset: 100, low: true } };
    notify(); await v.ui.ready;
    const out = { stats: v.el.querySelector(".ccity-stats").textContent, alert: v.el.querySelector(".ccity-budget").textContent,
      points: v.world.rateLimits.graphql.remaining };
    live.rateLimits.graphql = { remaining: 500, limit: 500, reset: 200, low: false };
    notify(); await v.ui.ready;
    out.recovered = v.el.querySelector(".ccity-budget").textContent;
    v.destroy(); box.remove();
    return out;
  });
  assert.match(budget.stats, /80\/100REST.*5\/500GraphQL/);
  assert.equal(budget.points, 5);
  assert.match(budget.alert, /GraphQL low: polling slowed/);
  assert.equal(budget.recovered, "");

  const stars = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div"); document.body.append(box);
    const v = RepoTown.view(box, { name: "octo/repo" }, { renderer: "none", sound: false });
    v.el.querySelector('[data-id="branch"]').click();
    const counts = [0, 1, 999, 5801, 1200000, undefined].map(stars => {
      v.update({ name: "octo/repo", stars });
      const badge = v.el.querySelector(".ccity-details .ccity-stars:not([hidden])");
      return badge && badge.textContent;
    });
    v.update({ name: "octo/repo", stars: 0 });
    const button = v.el.querySelector(".ccity-stars");
    button.click();
    v.update({ name: "octo/repo", stars: 0 });
    counts.push(button.textContent);
    button.click();
    counts.push(button.textContent);
    v.destroy(); box.remove();
    return counts;
  });
  assert.deepEqual(stars, ["0 Stars", "1 Star", "999 Stars", "5.8k Stars", "1.2M Stars", null, "1 Starred", "0 Stars"]);

  const initial = await evaluate(window => ({ stats: window.town.viewer.stats(), errors: window.errors,
    octicons: window.town.viewer.el.querySelectorAll(".ccity-stats svg.ccity-oct path").length,
    faces: [...window.town.viewer.el.querySelectorAll(".ccity-stats img.ccity-face")].filter(i => i.naturalWidth > 0).length }));
  assert.deepEqual(initial.errors, []);
  assert.equal(initial.stats.renderer, "webgl");
  assert.ok(initial.stats.entities > 10 && initial.stats.triangles > 1000);
  assert.ok(initial.octicons >= 6, "HUD vital signs carry Octicons");
  assert.equal(initial.faces, 2, "HUD shows the Mona and Ducky avatars");

  // Count GitHub state colours in the rendered frame: purple (merged/done), green (open/ok) and the background.
  const colours = () => evaluate(({ document, town }) => new Promise(resolve => {
    const img = new Image(); img.onload = () => {
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d"); ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data, near = (i, [r, g, b]) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 40;
      let done = 0, open = 0;
      for (let i = 0; i < d.length; i += 4) { if (near(i, [171, 125, 248]) || near(i, [130, 80, 223])) done++; if (near(i, [63, 185, 80]) || near(i, [26, 127, 55])) open++; }
      resolve({ done, open, corner: [d[0], d[1], d[2]] });
    };
    img.src = town.viewer.snapshot();
  }));
  const night = await colours();
  assert.ok(night.done > 250, `merged towers and signs are Primer purple (${night.done})`);
  assert.ok(night.open > 200, `open signs are Primer green (${night.open})`);

  const flows = await evaluate(async ({ document, RepoTown }) => {
    const box = document.createElement("div"); box.style.cssText = "position:fixed;inset:0;width:600px;height:400px"; document.body.append(box);
    const data = { name: "octo/roads", issues: [{ id: "i", title: "Fix clock" }], pulls: [{ id: "p", title: "Repair" }] };
    const v = RepoTown.view(box, data, { motion: false, sound: false });
    const before = v.snapshot();
    v.update({ ...data, flows: [{ from: "i", to: "p" }, { from: "p", to: "branch", active: false }] });
    await v.ui.ready;
    const out = { count: v.stats().flows, unchanged: v.snapshot() === before, legend: v.el.querySelector(".ccity-legend").textContent };
    v.destroy(); box.remove();
    return out;
  });
  assert.equal(flows.count, 2);
  assert.ok(flows.unchanged, "active and inactive flows leave the map clear");
  assert.doesNotMatch(flows.legend, /Packets/);

  // Buildings that report a health carry a HUD progress bar coloured by it; floors of a feature do not.
  const { bars, custom, hidden, restored } = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); box.style.cssText = "position:fixed;left:0;top:0;width:800px;height:600px"; document.body.append(box);
    const v = RepoTown.view(box, { name: "octo/health", features: [{ id: "f", title: "Feature" }], pulls: [
      { id: "a", title: "Sound", state: "merged", feature: "f", health: 90 }, { id: "b", title: "Worn", state: "merged", feature: "f", health: 70 },
      { id: "t", title: "Shoddy tower", state: "open", health: 30 }, { id: "u", title: "Unrated tower", state: "open" }] }, { motion: false, links: false });
    v.fit(); await frames2(); v.snapshot();
    const labels = v.el.querySelector("canvas.ccity-labels"), ratio = labels.width / labels.clientWidth, ctx = labels.getContext("2d");
    const read = () => v.healthBars().map(b => {
      const d = ctx.getImageData(Math.round((b.x - b.width / 2 + 2) * ratio), Math.round(b.y * ratio), 1, 1).data;
      return { id: b.id, health: b.health, pixel: [d[0], d[1], d[2]] };
    });
    const bars = read();
    const manifest = bands => ({ version: 1, id: "quality", contributes: [
      { id: "rating", point: "city.bars", view: { query: "SELECT health AS value FROM pulls", bands } }
    ] });
    const extension = v.ui.install(manifest([{ min: 0, tone: "fail" }, { min: 30, tone: "ok" }]));
    await frames2();
    const custom = read();
    extension.reload(manifest([]));
    await frames2();
    const hidden = read();
    extension.dispose();
    await frames2();
    const restored = read();
    v.destroy(); box.remove(); return { bars, custom, hidden, restored };
  });
  assert.deepEqual(bars.map(b => [b.id, b.health]).sort(), [["f", 80], ["t", 30]], "the feature and the rated tower show their health; floors and unrated towers do not");
  const tone = { f: [63, 185, 80], t: [248, 81, 73] };
  for (const b of bars) assert.ok(b.pixel.every((v, i) => Math.abs(v - tone[b.id][i]) < 40), `${b.id} bar is filled with its health colour (${b.pixel})`);
  assert.deepEqual(custom.find(b => b.id === "t").pixel, bars.find(b => b.id === "f").pixel, "the custom minimum is inclusive");
  assert.deepEqual(hidden, bars.filter(b => b.id === "f"), "hiding PR bars leaves feature health intact");
  assert.deepEqual(restored, bars);

  // Real pointer input selects the building under the cursor (the first one not covered by a HUD panel); locate() is in
  // unscaled canvas pixels.
  const { at, hit } = await evaluate(({ town, document }) => {
    const canvas = town.viewer.el.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect();
    for (const e of town.viewer.model.entities) {
      if (e.kind === "hall") continue;
      const p = town.viewer.locate(e.id), scale = r.width / canvas.clientWidth, at = { x: r.x + p.x * scale, y: r.y + p.y * scale };
      if (document.elementFromPoint(at.x, at.y) === canvas) return { at, hit: town.viewer.pick(p.x, p.y) };
    }
  });
  assert.ok(hit, "a building is under its own location (or one occluding it)");
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", clickCount: 1 });
  assert.equal(await evaluate(({ town }, hit) => town.viewer.el.querySelector(`[data-id="${hit}"]`).getAttribute("aria-pressed"), hit), "true");
  // The click zooms in on it; frame the whole city again for the colour checks below.
  await new Promise(r => setTimeout(r, 500));
  assert.ok(await evaluate(({ town }, hit) => town.viewer.camera().zoom >= 60 && town.viewer.glowing() === hit, hit), "the click centres on the building and makes it glow");
  assert.ok(await evaluate(({ town }) => {
    const button = town.viewer.el.querySelector('.ccity-bar button[aria-label="Fit the city (0)"]');
    const zoom = town.viewer.camera().zoom;
    button.click();
    return !button.textContent && !!button.querySelector("svg.ccity-oct path") && town.viewer.camera().zoom < zoom;
  }), "the Fit Octicon frames the whole city");
  await new Promise(r => setTimeout(r, 500));

  const before = await evaluate(({ town }) => town.viewer.camera().yaw);
  const [rotateLeft, rotateRight, minus, plus] = await evaluate(({ town }) => ["Rotate left", "Rotate right", "Zoom out", "Zoom in"].map(label => {
    const button = town.viewer.el.querySelector('.ccity-bar button[aria-label^="' + label + '"]');
    const { width, height } = button.querySelector("path").getBoundingClientRect();
    button.click();
    const { yaw, zoom } = town.viewer.camera();
    return { width, height, yaw, zoom };
  }));
  assert.ok([rotateLeft, rotateRight, minus, plus].every(icon => icon.width >= 14), "camera icons span at least 14px before stroke");
  assert.ok([rotateLeft, rotateRight, plus].every(icon => icon.height >= 14));
  assert.deepEqual([rotateLeft.yaw, rotateRight.yaw], [before - 90, before]);
  assert.ok(minus.zoom < rotateRight.zoom && plus.zoom > minus.zoom);
  await evaluate(({ town }) => town.viewer.rotate(1));
  assert.equal(await evaluate(({ town }) => town.viewer.camera().yaw), before + 90);

  // Updates keep surviving lots in place.
  const kept = await evaluate(window => {
    const issue = window.town.viewer.model.entities.find(e => e.kind === "issue").id, was = { ...window.town.viewer.layout.lots.get(issue) };
    window.town.viewer.update({ ...window.citySim.snapshot(), events: [] });
    const now = window.town.viewer.layout.lots.get(issue);
    return { same: !now || (now.x === was.x && now.z === was.z), errors: window.errors };
  });
  assert.deepEqual(kept, { same: true, errors: [] });

  // Switching the palette re-themes the city: light background and the light Primer purple.
  await evaluate(({ citySim, frames2 }) => { citySim.skin("daylight"); return frames2(); });
  const day = await colours();
  assert.ok(day.corner.every(v => v > 200), `daylight background is light (${day.corner})`);
  assert.ok(day.done > 300, "merged towers stay purple in the light theme");

  const full = () => evaluate(({ town }) => (b => ({ text: b.textContent, label: b.getAttribute("aria-label"), pressed: b.getAttribute("aria-pressed") }))(town.viewer.el.querySelector("button.ccity-full")));
  assert.equal(await evaluate(window => {
    const rect = window.document.querySelector("main .ccity-gl").getBoundingClientRect();
    return rect.width === innerWidth && rect.height === innerHeight && !window.CracktroDeck;
  }), true);
  assert.deepEqual(await full(), { text: "\u26F6", label: "Full screen (F)", pressed: "false" });

  const shared = await evaluate(window => {
    const box = window.document.createElement("div");
    window.document.body.append(box);
    /** @type {{ message(from: string, body: string): void, reset(): void }} */
    let handlers;
    /** @type {{ actor: string }} */
    let reply;
    /** @type {(state: object, status: string) => void} */
    let notify;
    let off = 0, closed = 0, status = "live";
    const channels = [];
    const room = {
      state: () => ({ participants: [{ id: "p1", login: "mona", anonymous: true }] }),
      status: () => status,
      on(fn) { notify = fn; fn(this.state(), status); return () => off++; },
      pipe(ch, h) {
        channels.push(ch);
        handlers = h;
        return { send(_to, body) { reply = JSON.parse(body); }, close() { closed++; } };
      },
      close() { throw Error("closed the host room"); },
    };
    const game = window.RepoTown.mount(box, { data: { name: "sample/shared" }, room, renderer: "none" });
    handlers.message("p1", JSON.stringify({ op: "join" }));
    const actor = reply.actor, world = game.viewer.world, joined = !!world.npc(actor);
    handlers.reset();
    const released = !world.npc(actor);
    for (status of ["offline", "connecting", "live"]) notify(room.state(), status);
    handlers.message("p1", JSON.stringify({ op: "join" }));
    const rejoined = !!world.npc(reply.actor);
    game.viewer.cancel();
    const gone = !world.npc(reply.actor);
    game.viewer.resume();
    game.destroy();
    window.CracktroRoom = room;
    try {
      const other = window.RepoTown.mount(box, { data: { name: "sample/implicit" }, renderer: "none" });
      other.destroy();
    } finally { delete window.CracktroRoom; box.remove(); }
    return { joined, released, rejoined, gone, channels, off, closed };
  });
  assert.deepEqual(shared, { joined: true, released: true, rejoined: true, gone: true, channels: ["city-play", "city-play", "city-play"], off: 2, closed: 3 });

  // A mounted history playlist starts at the configured position and steps through frames while active,
  // and a playlist URL that fails to load leaves a status message instead of a city.
  const replayed = await evaluate(async window => {
    const box = window.document.createElement("div"); box.style.cssText = "width:400px;height:300px"; window.document.body.append(box);
    const start = { name: "octo/city", issues: [{ id: "i1", number: 1, title: "Bug" }] };
    const frames = [
      { time: "Mon", text: "Pull request opened", ops: [{ op: "put", key: "pulls/p1", value: { id: "p1", number: 2, title: "Fix", closes: "i1" } }] },
      { time: "Tue", text: "Merged", ops: [{ op: "merge", key: "pulls/p1", value: { state: "merged" } }, { op: "merge", key: "issues/i1", value: { state: "closed" } }] },
    ];
    const seen = [];
    const s = window.RepoTown.mount(box, { id: "hist", playlist: { format: window.RepoTown.playlist.format, version: 1, start, frames }, renderer: "none",
      replay: { interval: 0.05, onFrame: f => seen.push(f.position) } });

    const first = s.viewer.model.entities.filter(e => e.kind === "pull").length;
    const started = s.player.playing;
    await new Promise(r => setTimeout(r, 400));
    const end = { position: s.player.position, playing: s.player.playing, merged: s.viewer.model.entities.find(e => e.id === "p1")?.state };
    s.destroy();
    const bad = window.RepoTown.mount(box, { id: "bad", playlist: "missing/history.json", renderer: "none" });
    await bad.loading;
    const error = { viewer: bad.viewer, message: bad.el.querySelector(".ccity-error")?.textContent };
    bad.destroy(); box.remove();
    return { first, started, end, seen, error, errors: window.errors };
  });
  assert.deepEqual(replayed, {
    first: 0, started: true, end: { position: 2, playing: false, merged: "merged" }, seen: [0, 1, 2, 2],
    error: { viewer: null, message: "City history unavailable: missing/history.json: HTTP 404" }, errors: [],
  });

  const fallback = await evaluate(({ document, RepoTown, citySim }) => {
    const div = document.createElement("div"); div.style.cssText = "width:400px;height:300px"; document.body.append(div);
    const v = RepoTown.view(div, citySim.snapshot(), { renderer: "none" });
    const out = { renderer: v.stats().renderer, buttons: v.el.querySelectorAll(".ccity-sr button").length };
    v.destroy(); out.removed = !div.contains(v.el); div.remove(); return out;
  });
  assert.equal(fallback.renderer, "none");
  assert.ok(fallback.buttons > 10, "building list stays navigable without WebGL");
  assert.equal(fallback.removed, true);

  const architecture = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const div = document.createElement("div"); div.style.cssText = "width:800px;height:600px"; document.body.append(div);
    const base = { id: "base", feature: "f", state: "draft", size: 0 };
    const data = { features: [{ id: "f" }], pulls: [
      base,
      { id: "upper", feature: "f", state: "open", review: "approved", checks: "success" },
      ...Array.from({ length: 100 }, (_, i) => ({ id: "gallery-" + i, state: "merged", size: [0, 40, 180, 650][i % 4] }))
    ] };
    const v = RepoTown.view(div, data);
    await frames2();
    const conflict = v.el.querySelector('[data-id="upper"]');
    conflict.focus();
    const out = { hallButton: !!v.el.querySelector('[data-id="branch"]'), conflict: conflict.textContent,
      tooltip: v.el.querySelector(".ccity-tip").textContent,
      descriptions: [...v.el.querySelectorAll(".ccity-sr button")].map(b => b.textContent).join(" "),
      rendered: v.stats() };
    const lower = () => v.el.querySelector('[data-id="base"]').textContent;
    out.before = lower();
    base.size = 600;
    v.update(data);
    await frames2();
    out.after = lower();
    v.destroy();
    div.style.setProperty("--city-accent", "#00ff00");
    const empty = RepoTown.view(div, { branch: { name: "main" } });
    await frames2();
    const at = empty.locate("branch");
    const image = new Image(); image.src = empty.snapshot(); await image.decode();
    const ctx = document.createElement("canvas").getContext("2d"), scale = image.width / div.clientWidth;
    ctx.drawImage(image, at.x * scale - 20, at.y * scale - 20, 40, 40, 0, 0, 40, 40);
    const pixels = ctx.getImageData(0, 0, 40, 40).data;
    out.roof = pixels.filter((r, i) => i % 4 === 0 && pixels[i + 1] > Math.max(r, pixels[i + 2]) + 60).length;
    out.plazaPick = empty.pick(at.x, at.y);
    for (const key of ["]", "Enter"]) empty.el.querySelector("canvas.ccity-gl").dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    out.opened = !!empty.el.querySelector(".ccity-details[open]");
    out.emptyButtons = empty.el.querySelectorAll(".ccity-sr button").length;
    empty.destroy(); div.remove();
    return out;
  });
  assert.equal(architecture.hallButton, true);
  assert.ok(architecture.roof > 100, "Town Hall's accent roof renders in the empty plaza");
  assert.equal(architecture.plazaPick, "branch");
  assert.equal(architecture.emptyButtons, 3, "the empty plaza lists the Town Hall plus the Meeting room and Cafeteria");
  assert.equal(architecture.opened, true);
  assert.equal(architecture.rendered.renderer, "webgl");
  assert.ok(architecture.rendered.triangles > 10000, "the full architectural gallery renders geometry");
  assert.match(architecture.before, /House/);
  assert.match(architecture.after, /Empire State Building/);
  assert.match(architecture.conflict, /merge conflict/);
  assert.match(architecture.tooltip, /merge the constructions below first/);
  for (const label of ["House", "Apartment", "High rise", "Empire State Building"]) {
    assert.ok(architecture.descriptions.includes(label), `${label} is accessible in the building list`);
  }

  const linked = await evaluate(window => {
    const div = window.document.createElement("div"); div.style.cssText = "width:400px;height:300px"; window.document.body.append(div);
    const v = window.RepoTown.view(div, { name: "octo-org/linked", issues: [{ id: "i", number: 12 }], pulls: [{ id: "p", number: 13, closes: "#12" }],
      features: [{ id: "f", title: "Dark mode" }], agents: [{ id: "a", name: "Triage", engine: "copilot" }], people: [{ id: "m", avatar: "mona" }] }, { renderer: "none" });
    const a = v.el.querySelector("a.ccity-gh"), opened = [], open = window.open;
    const link = () => ({ hidden: a.hidden, href: a.href, text: a.textContent, rel: a.rel, target: a.target });
    const repo = link();
    v.select("#13");
    const pull = link();
    window.open = (...args) => { opened.push(args); return null; };
    v.el.querySelector(".ccity-gl").dispatchEvent(new KeyboardEvent("keydown", { key: "o", bubbles: true }));
    v.el.querySelector('.ccity-sr [data-id="i"]').dispatchEvent(new MouseEvent("click", { ctrlKey: true }));
    const unchanged = a.textContent === pull.text && !v.el.querySelector("dialog[open]");
    // Items without a page of their own still lead back to GitHub: a search, the Actions tab or the repository.
    const fallback = ["f", "a", "m"].map(id => { v.select(id); return { href: a.href, text: a.textContent }; });
    const focusTip = id => { const b = v.el.querySelector(`.ccity-sr button[data-id="${id}"]`); b.focus(); const t = v.el.querySelector(".ccity-tip-gh")?.textContent; b.blur(); return t; };
    const tips = { pull: focusTip("p"), feature: focusTip("f") };
    v.editWorkflow("a");
    const wf = v.el.querySelector('[data-table="agent"] h2 a'), editor = { href: wf.href, text: wf.textContent, target: wf.target };
    window.open = open;
    v.destroy(); div.remove();
    return { repo, pull, opened, unchanged, fallback, tips, editor };
  });
  assert.deepEqual(linked.repo, { hidden: false, href: "https://github.com/octo-org/linked", text: "octo-org/linked \u2197", rel: "noopener noreferrer", target: "_blank" });
  assert.equal(linked.pull.href, "https://github.com/octo-org/linked/pull/13");
  assert.equal(linked.pull.text, "#13 \u2197");
  assert.equal(linked.unchanged, true);
  assert.deepEqual(linked.opened, [
    ["https://github.com/octo-org/linked/pull/13", "_blank", "noopener,noreferrer"],
    ["https://github.com/octo-org/linked/issues/12", "_blank", "noopener,noreferrer"],
  ]);
  assert.deepEqual(linked.fallback, [
    { href: `https://github.com/search?type=issues&q=${encodeURIComponent('repo:octo-org/linked "Dark mode"')}`, text: "Search \u2197" },
    { href: "https://github.com/octo-org/linked/actions", text: "Actions \u2197" },
    { href: "https://github.com/octo-org/linked", text: "octo-org/linked \u2197" }]);
  const mod = await evaluate(({ navigator }) => /mac|iphone|ipad|ipod/i.test(navigator.userAgentData?.platform || navigator.platform || "") ? "\u2318" : "Ctrl");
  const inspectHint = mod === "Ctrl" ? "Alt-click or Alt+Enter" : "Option-click or Option+Return";
  assert.equal(linked.tips.pull, `${inspectHint} for details \u00B7 ${mod}-click \u2197 github.com/octo-org/linked/pull/13`);
  assert.equal(linked.tips.feature, `${inspectHint} for details \u00B7 ${mod}-click \u2197 github.com/search`);
  assert.deepEqual(linked.editor, { href: "https://github.com/octo-org/linked/actions", text: "a", target: "_blank" }, "a workflow without a run links its ID to Actions");

  const titles = await evaluate(async ({ document, RepoTown, navigator }) => {
    const box = document.createElement("div"); box.style.cssText = "width:400px;height:600px"; document.body.append(box);
    const v = RepoTown.view(box, { name: "octo-org/linked", issues: [{ id: "i", number: 12, title: "Fix it" }],
      memories: [{ id: "memory/notes", files: [{ path: "notes.md", content: "Hello" }] }] }, { renderer: "none" });
    let copied;
    navigator.clipboard.writeText = async value => { copied = value; };
    try {
      v.el.querySelector('.ccity-sr button[data-id="i"]').click();
      const permit = v.el.querySelector(".ccity-is"), heading = permit.querySelector("h2");
      const a = heading.querySelector("a"), copy = heading.querySelector('button[aria-label="Copy GitHub link"]');
      let follows;
      permit.addEventListener("click", e => { follows = !e.defaultPrevented; e.preventDefault(); }, { once: true });
      a.click();
      copy.click();
      await Promise.resolve();
      const out = { heading: heading.textContent, ref: a.textContent, href: a.href, target: a.target, rel: a.rel,
        follows, muted: getComputedStyle(a).color === getComputedStyle(permit.querySelector(".ccity-is-about")).color,
        underlined: getComputedStyle(a).textDecorationLine === "underline",
        icon: !!copy.querySelector("svg") && copy.offsetWidth > 0, copied, status: permit.querySelector(".ccity-wf-head [role=status]").textContent,
        editing: v.editingIssue(), links: permit.querySelectorAll("a[href]").length };
      v.closeIssue(); v.newIssue();
      out.filing = heading.textContent === "File an issue" && !heading.querySelector("a,button") && !permit.querySelector(".ccity-is-gh").hidden;
      v.closeIssue();
      v.select("memory/notes");
      v.el.querySelector("canvas.ccity-gl").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      const memory = v.el.querySelector("dialog:modal");
      memory.querySelector('h2 button[aria-label="Copy GitHub link"]').click();
      out.memory = { heading: memory.querySelector("h2").textContent, href: memory.querySelector("h2 a").href, copied,
        file: memory.querySelector(".ccity-memory-files pre").textContent };
      memory.close();
      return out;
    } finally { delete navigator.clipboard.writeText; v.destroy(); box.remove(); }
  });
  const issueUrl = "https://github.com/octo-org/linked/issues/12";
  const branchUrl = "https://github.com/octo-org/linked/tree/memory/notes";
  assert.deepEqual(titles, { heading: "Fix it #12", ref: "#12", href: issueUrl, target: "_blank", rel: "noopener noreferrer",
    follows: true, muted: true, underlined: true, icon: true, copied: issueUrl, status: "Copied!", editing: "i", links: 1, filing: true,
    memory: { heading: "memory/notes", href: branchUrl, copied: branchUrl, file: "Hello" } });

  // A synthetic city's items have no GitHub pages: they link to the page that says they are fictional.
  const fictional = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div"); box.style.cssText = "width:400px;height:600px"; document.body.append(box);
    const v = RepoTown.view(box, { name: "octo-org/hello-city", host: false, issues: [{ id: "i", number: 12, title: "Fix it" }], pulls: [{ id: "p", title: "Faster" }],
      memories: [{ id: "memory/docs" }] }, { renderer: "none" });
    const open = id => {
      v.select(id);
      const item = v.el.querySelector(`.ccity-sr button[data-id="${id}"]`);
      if (item) item.dispatchEvent(new MouseEvent("click", { altKey: true }));
      else v.el.querySelector("canvas.ccity-gl").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      const dialog = v.el.querySelector("dialog:modal"), a = dialog.querySelector("h2 a"), url = new URL(a.href), q = Object.fromEntries(url.searchParams);
      const out = { path: url.pathname.replace(/^.*\//, ""), ...q, text: a.textContent, copy: !!dialog.querySelector('h2 button[aria-label="Copy link"]'),
        toolbar: v.el.querySelector("a.ccity-gh").textContent };
      dialog.close();
      return out;
    };
    try {
      v.select("i");
      const a = v.el.querySelector("a.ccity-gh"), issue = [a.textContent, new URL(a.href).searchParams.get("real")];
      return { memory: open("memory/docs"), pull: open("p"), issue };
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(fictional.memory, { path: "fictional.html", kind: "Repo memory", name: "memory/docs", repo: "octo-org/hello-city",
    real: "https://github.com/octo-org/hello-city/tree/memory/docs", text: "memory/docs", copy: true, toolbar: "memory/docs \u2197" });
  assert.deepEqual(fictional.pull, { path: "fictional.html", kind: "Pull request", name: "Faster", repo: "octo-org/hello-city",
    real: `https://github.com/search?type=issues&q=${encodeURIComponent('repo:octo-org/hello-city is:pr "Faster"')}`, text: "p", copy: true, toolbar: "Faster \u2197" });
  assert.deepEqual(fictional.issue, ["#12 \u2197", "https://github.com/octo-org/hello-city/issues/12"]);

  // Alt-click inspects; native link gestures leave selection and camera alone.
  // Real input goes through CDP; a document listener records whether
  // the viewer let the browser follow the link, then cancels it so no tab opens during the test.
  const target = await evaluate(window => {
    const div = window.document.createElement("div"); div.id = "cover-city"; div.style.cssText = "position:fixed;left:0;top:0;width:400px;height:300px;z-index:2147483647"; window.document.body.append(div);
    const v = window.coverCity = window.RepoTown.view(div, { name: "octo-org/linked", pulls: [{ id: "p", title: "Update <code>", number: 13, size: 42 }] });
    window.followed = [];
    for (const type of ["click", "auxclick"]) window.document.addEventListener(type, e => { if (e.target.closest?.("#cover-city a.ccity-cover")) { window.followed.push({ type, button: e.button, follows: !e.defaultPrevented }); e.preventDefault(); } });
    const canvas = div.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect(), p = v.locate("p"), scale = r.width / canvas.clientWidth;
    const at = { x: r.x + p.x * scale, y: r.y + p.y * scale };
    const top = window.document.elementFromPoint(at.x, at.y);
    return { at, under: top === canvas, top: top?.className, hit: v.pick(p.x, p.y) };
  });
  assert.ok(target.under && target.hit === "p", `the pull request is under its own location: ${JSON.stringify(target)}`);
  const click = async (button, modifiers = 0) => {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...target.at, modifiers });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...target.at, button, clickCount: 1, modifiers });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...target.at, button, clickCount: 1, modifiers });
    return evaluate(({ followed, coverCity }) => { const out = { followed: followed.splice(0), selected: coverCity.el.querySelector("a.ccity-gh").textContent }; coverCity.select(null); return out; });
  };
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...target.at });
  const hovered = await evaluate(({ document }) => document.querySelector("#cover-city a.ccity-cover").href);
  const camera = await evaluate(({ coverCity }) => coverCity.camera());
  const native = await click("left", mod === "Ctrl" ? 2 : 4);
  assert.deepEqual(native, { followed: [{ type: "click", button: 0, follows: true }], selected: "octo-org/linked \u2197" });
  assert.deepEqual(await evaluate(({ coverCity }) => coverCity.camera()), camera);
  assert.equal(await evaluate(({ coverCity }) => !!coverCity.el.querySelector("dialog[open]")), false);
  const inspect = await click("left", 1);
  assert.deepEqual(inspect, { followed: [{ type: "click", button: 0, follows: false }], selected: "octo-org/linked \u2197" });
  assert.deepEqual(await evaluate(window => window.errors), []);
  const detail = await evaluate(async ({ coverCity, navigator }) => {
    const dialog = coverCity.el.querySelector("dialog:modal"), a = dialog.querySelector("h2 a");
    let copied;
    const clipboard = navigator.clipboard;
    clipboard.writeText = async value => { copied = value; };
    try {
      dialog.querySelector('button[aria-label="Copy GitHub link"]').click();
      await Promise.resolve();
      return { title: dialog.querySelector("h2").textContent, href: a.href, copied, status: dialog.querySelector('[role=status]').textContent,
        size: [...dialog.querySelectorAll("dd")].some(d => d.textContent === "42 lines") };
    } finally { delete clipboard.writeText; }
  });
  assert.deepEqual(detail, { title: "Update <code> #13", href: hovered, copied: hovered, status: "Copied!", size: true });
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate(({ coverCity, document }) => !coverCity.el.querySelector("dialog[open]") && document.activeElement === coverCity.el.querySelector("canvas.ccity-gl")), true);
  const clicks = { shift: await click("left", 8), middle: await click("middle"), plain: await click("left") };
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
  const left = await evaluate(({ document, coverCity }) => { const a = document.querySelector("#cover-city a.ccity-cover"), out = a.hasAttribute("href"); coverCity.destroy(); document.getElementById("cover-city").remove(); return out; });
  assert.equal(hovered, "https://github.com/octo-org/linked/pull/13", "the map links to the item under the mouse");
  assert.deepEqual(clicks.plain, { followed: [{ type: "click", button: 0, follows: false }], selected: "#13 \u2197" }, "a plain click selects and does not follow the link");
  assert.deepEqual(clicks.shift, { followed: [{ type: "click", button: 0, follows: true }], selected: "octo-org/linked \u2197" });
  assert.deepEqual(clicks.middle, { followed: [{ type: "auxclick", button: 1, follows: true }], selected: "octo-org/linked \u2197" }, "a middle click is left to the browser");
  assert.equal(left, false, "the map is not a link when the mouse is off the items");
  await send("Emulation.setUserAgentOverride", {
    userAgent: await evaluate(({ navigator }) => navigator.userAgent), platform: "Win32",
    userAgentMetadata: { platform: "Windows", platformVersion: "10.0.0", architecture: "x86", model: "", mobile: false },
  });
  const local = await evaluate(async ({ document, RepoTown, navigator }) => {
    const box = document.createElement("div"); document.body.append(box);
    const v = RepoTown.view(box, { name: "octo/local", issues: [{ id: "road", title: "Pave road" }, { id: "i", number: 12 }] }, { links: false });
    let copied;
    navigator.clipboard.writeText = async value => { copied = value; };
    try {
      const item = v.el.querySelector('.ccity-sr button[data-id="road"]');
      item.focus();
      const hint = v.el.querySelector(".ccity-tip-gh").textContent;
      item.dispatchEvent(new MouseEvent("click", { altKey: true }));
      const dialog = v.el.querySelector("dialog:modal");
      dialog.querySelector('button[aria-label="Copy item ID"]').click();
      dialog.querySelector('button[aria-label="Close"]').click();
      const out = { hint, copied, linked: !!dialog.querySelector("a"), open: dialog.open };
      v.editIssue("i");
      const permit = v.el.querySelector(".ccity-is"), ref = permit.querySelector("h2 .ccity-item-ref span");
      permit.querySelector('h2 button[aria-label="Copy item ID"]').click();
      return { ...out, ref: copied, linkedIssue: !!permit.querySelector("h2 a"),
        muted: getComputedStyle(ref).color === getComputedStyle(permit.querySelector(".ccity-is-about")).color };
    } finally { delete navigator.clipboard.writeText; v.destroy(); box.remove(); }
  });
  await send("Emulation.setUserAgentOverride", { userAgent: "" });
  assert.deepEqual(local, { hint: "Alt-click or Alt+Enter for details", copied: "road", linked: false, open: false, ref: "#12", linkedIssue: false, muted: true });

  const sound = await evaluate(({ document, RepoTown }) => {
    localStorage.removeItem("repotown-city-sound");
    const div = document.createElement("div"); div.style.cssText = "width:400px;height:300px"; document.body.append(div);
    const v = RepoTown.view(div, { name: "octo-org/sound", issues: [{ id: "i1" }] }, { renderer: "none" });
    const canvas = v.el.querySelector(".ccity-gl"), button = v.el.querySelector('.ccity-full + button[aria-label="Sound (M)"]');
    const icon = () => button.querySelector("svg.ccity-oct path").getAttribute("d");
    const mutedIcon = icon(), out = { muted: v.sound.muted };
    button.click();
    out.changed = icon() !== mutedIcon;
    Object.assign(out, { playing: v.sound.playing, cue: v.sound.ui("select", { id: "i1" }), stored: localStorage.getItem("repotown-city-sound") });
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true }));
    out.after = v.sound.playing;
    out.restored = icon() === mutedIcon;
    const quiet = RepoTown.view(div, { name: "octo-org/quiet" }, { renderer: "none", sound: false });
    out.off = quiet.sound === null;
    quiet.destroy(); v.destroy();
    div.remove(); localStorage.removeItem("repotown-city-sound");
    return out;
  });
  assert.deepEqual(sound, { muted: true, changed: true, playing: true, cue: true, stored: "on", after: false, restored: true, off: true });
});

cityTest("the minimap starts collapsed and can be opened by players or options", async ({ send, evaluate }) => {
  assert.equal(await evaluate(({ town }) => town.viewer.minimap()), false);
  await evaluate(({ town, frames2 }) => { town.viewer.el.querySelector(".ccity-minimap summary").click(); return frames2(); });
  assert.equal(await evaluate(({ town }) => town.viewer.minimap()), true, "Map expands the collapsed panel");
  await evaluate(({ town }) => town.viewer.el.querySelector(".ccity-gl").focus());
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "n", code: "KeyN" });
  assert.equal(await evaluate(({ town }) => town.viewer.minimap()), false, "N collapses the panel");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "n", code: "KeyN" });
  assert.equal(await evaluate(({ town }) => town.viewer.minimap()), true, "N expands the panel");
  await evaluate(({ town }) => town.viewer.el.querySelector('.ccity-minimap [data-layer="status"]').focus());
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "n", code: "KeyN" });
  const closed = await evaluate(({ frames2, RepoTown }) => frames2().then(() => RepoTown.query("town", "navigation")));
  assert.partialDeepStrictEqual(closed, { focused: { id: "minimap.toggle", label: "Map" }, minimap: { open: false } });
  assert.deepEqual(closed.items.map(row => row.type), ["closeMap", "openMap", "closeMap", "openMap"]);

  const configured = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div"); document.body.append(box);
    try {
      return [{}, { open: false }, { open: true }].map(minimap => {
        const v = RepoTown.view(box, { name: "octo/minimap" }, { renderer: "none", sound: false, minimap });
        const open = v.minimap();
        v.destroy();
        return open;
      });
    } finally { box.remove(); }
  });
  assert.deepEqual(configured, [false, false, true]);
});

cityTest("tutorial framing centers the town and its targets beside the visible minimap", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;left:40px;top:0;width:800px;height:600px;transform:scale(.75)";
    document.body.append(box);
    const v = RepoTown.view(box, { name: "demo/tutorial", issues: [{ id: "one" }, { id: "two" }] },
      { motion: false, minimap: { open: true } });
    try {
      await frames2();
      const canvas = v.el.querySelector(".ccity-gl"), panel = v.el.querySelector(".ccity-minimap");
      const rect = canvas.getBoundingClientRect();
      const free = (panel.getBoundingClientRect().left - rect.left) * canvas.clientWidth / rect.width;
      const hall = () => v.locate("branch").x;
      // The hall's distance from the town center in world units is independent of zoom.
      const offset = w => (hall() - w / 2) / v.camera().zoom;
      const initial = offset(free);
      v.minimap(false);
      const full = offset(canvas.clientWidth);
      v.minimap(true);
      const reopened = offset(free);
      v.focus("branch");
      const focused = hall(), camera = v.camera();
      v.minimap(false);
      const preserved = v.camera();
      v.minimap(true);
      v.fitEntities(["branch"]);
      const group = hall();
      v.fit();
      const fitted = offset(free);
      box.style.width = "500px";
      await frames2();
      return { initial, full, reopened, focused, camera, preserved, group, fitted, free,
        hidden: panel.hidden, narrow: offset(canvas.clientWidth) };
    } finally { v.destroy(); box.remove(); }
  });
  for (const key of ["initial", "reopened", "fitted", "narrow"]) {
    assert.ok(Math.abs(result[key] - result.full) < 0.01, `${key} centers the town in the available width`);
  }
  assert.ok(result.hidden);
  assert.ok(Math.abs(result.focused - result.free / 2) < 1);
  assert.ok(Math.abs(result.group - result.free / 2) < 1);
  assert.deepEqual(result.preserved, result.camera, "toggling the map does not reset a custom camera");
});

cityTest("the minimap switches data layers, recentres the camera and selects buildings", async ({ send, evaluate }) => {
  await evaluate(({ town, frames2 }) => { town.viewer.minimap(true); town.viewer.minimapLayer("status"); return frames2(); });
  const panel = await evaluate(({ town }) => { const m = town.viewer.el.querySelector(".ccity-minimap"); const c = m.querySelector("canvas"); const r = c.getBoundingClientRect();
    return { open: m.open, layers: [...m.querySelectorAll("[data-layer]")].map(b => b.dataset.layer), width: c.width, rect: { x: r.left, y: r.top, w: r.width, h: r.height } }; });
  assert.equal(panel.open, true);
  assert.deepEqual(panel.layers, ["status", "activity", "developer-flow", "health-map", "attention", "debt", "interest", "delivery", "adoption"]);
  assert.deepEqual(await evaluate(({ town }) => town.viewer.minimapQuery("SELECT id FROM pipelineItems")), []);
  assert.ok(panel.width > 0 && panel.rect.w > 0, "the minimap canvas is drawn");

  const layer = await evaluate(({ town }) => { const out = town.viewer.minimapLayer("attention"); const pressed = town.viewer.el.querySelector(".ccity-minimap [aria-pressed=true]").dataset.layer; return { out, pressed }; });
  assert.deepEqual(layer, { out: "attention", pressed: "attention" });
  await evaluate(({ town, frames2 }) => { town.viewer.el.querySelector('.ccity-minimap [data-layer="activity"]').click(); return frames2(); });
  assert.equal(await evaluate(({ town }) => town.viewer.minimapLayer()), "activity");

  // A game designer's layer: a query whose rows project to title, url and status, drawn like the built-in ones.
  const custom = await evaluate(async ({ town, frames2 }) => {
    const pulls = town.viewer.minimapQuery("SELECT title, url, state AS status FROM pulls");
    const listed = town.viewer.minimapLayers({ reviews: { name: "Reviews", query: "SELECT title, url, state AS status FROM pulls WHERE state IN ('open', 'draft')", tones: { draft: "warn" }, empty: "No reviews" } });
    town.viewer.minimapLayer("reviews"); await frames2();
    const m = town.viewer.el.querySelector(".ccity-minimap"), open = town.viewer.model.entities.filter(e => e.kind === "pull" && (e.state === "open" || e.state === "draft"));
    const out = { pulls: pulls.length, ids: listed.map(l => l.id), ghql: listed.at(-1).ghql, caption: m.querySelector(".ccity-minimap-caption").textContent, open: open.length,
      pressed: m.querySelector("[aria-pressed=true]").dataset.layer };
    try { town.viewer.minimapLayers({ broken: { name: "Broken", query: "SELECT title FROM pulls" } }); } catch (error) { out.missing = error.message; }
    try { town.viewer.minimapLayers({ broken: { name: "Broken", query: "SELECT workflow AS status FROM agents" } }); } catch (error) { out.object = error.message; }
    out.after = town.viewer.minimapLayers({ reviews: false, attention: false }).map(l => l.id);
    out.fallback = town.viewer.minimapLayer();
    town.viewer.minimapLayers({ attention: { name: "Attention", query: "SELECT title, url, attention AS status FROM entities WHERE attention IS NOT NULL" } });
    town.viewer.minimapLayer("activity");
    return out;
  });
  assert.ok(custom.pulls > 0 && custom.open > 0, "the city has pull requests to query");
  assert.deepEqual(custom.ids, [...panel.layers, "reviews"]);
  assert.match(custom.ghql, /pulls\(where: \{state: \{_in: \["open", "draft"\]\}\}\) \{ title url status: state id \}/);
  assert.equal(custom.caption, `Reviews: ${custom.open} building${custom.open === 1 ? "" : "s"}`);
  assert.equal(custom.pressed, "reviews");
  assert.match(custom.missing, /select a status column from pulls/);
  assert.match(custom.object, /status \(workflow\) is an object/);
  assert.deepEqual(custom.after, panel.layers.filter(id => id !== "attention"));
  assert.equal(custom.fallback, "status", "removing the active layer falls back to the first one");

  const click = async (x, y) => {
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
  };
  const target = await evaluate(({ town }) => { const e = town.viewer.model.entities.find(e => town.viewer.minimapLocate(e.id));
    const rect = town.viewer.el.querySelector(".ccity-minimap canvas").getBoundingClientRect();
    return { id: e.id, at: town.viewer.minimapLocate(e.id), x: rect.left, y: rect.top }; });
  assert.ok(target.at, "a building has a minimap dot");
  await click(target.x + target.at.x, target.y + target.at.y);
  await evaluate(({ frames2 }) => frames2());
  assert.equal(await evaluate(({ RepoTown }) => RepoTown.diagnostics().cities.find(c => c.selected)?.selected ?? null), target.id, "clicking a dot selects its building");

  await evaluate(({ town, frames2 }) => { town.viewer.select(null); return frames2(); });
  const before = await evaluate(({ town }) => town.viewer.camera());
  const free = await evaluate(({ town }) => { const r = town.viewer.el.querySelector(".ccity-minimap canvas").getBoundingClientRect(); const ids = town.viewer.model.entities.map(e => town.viewer.minimapLocate(e.id)).filter(Boolean);
    for (const [fx, fy] of [[0.1, 0.9], [0.9, 0.9], [0.1, 0.1], [0.5, 0.95]]) { const x = r.width * fx, y = r.height * fy; if (ids.every(p => Math.hypot(p.x - x, p.y - y) > 10)) return { x: r.left + x, y: r.top + y }; } });
  await click(free.x, free.y);
  await evaluate(() => new Promise(r => setTimeout(r, 900)));
  const after = await evaluate(({ town }) => town.viewer.camera());
  assert.ok(Math.hypot(after.x - before.x, after.z - before.z) > 1, "clicking the ground recentres the camera");

  await evaluate(({ town }) => town.viewer.el.querySelector("canvas.ccity-gl").focus());
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "n", code: "KeyN", text: "n" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "n", code: "KeyN" });
  assert.equal(await evaluate(({ town }) => town.viewer.minimap()), false, "N hides the minimap");
  assert.equal(await evaluate(({ town }) => town.viewer.minimap(true)), true);

  const small = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const boxes = [0, 1].map(() => { const box = document.createElement("div"); box.style.cssText = "position:fixed;left:0;top:0;width:400px;height:300px"; return document.body.appendChild(box); });
    const [v, off] = [RepoTown.view(boxes[0], { name: "octo-org/small" }), RepoTown.view(boxes[1], { name: "octo-org/off" }, { minimap: false })]; await frames2();
    try { return { hidden: v.el.querySelector(".ccity-minimap").hidden, off: off.minimap() }; } finally { v.destroy(); off.destroy(); boxes.forEach(b => b.remove()); }
  });
  assert.deepEqual(small, { hidden: true, off: false }, "small viewers leave the minimap out and minimap: false disables it");
});

cityTest("the bank vault lists secret names and variables in tabs without secret values", async ({ evaluate }) => {
  const result = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div"); box.style.cssText = "width:600px;height:600px"; document.body.append(box);
    const v = RepoTown.view(box, { name: "octo-org/linked", secrets: [{ name: "NPM_TOKEN", updatedAt: "2026-03-14T09:12:00Z" }],
      variables: [{ name: "REGION", value: "eu-west" }, { name: "NODE_VERSION", value: "22" }] }, { renderer: "none" });
    try {
      v.select("actions:secrets");
      v.el.querySelector("canvas.ccity-gl").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      const dialog = v.el.querySelector("dialog:modal"), tabs = [...dialog.querySelectorAll('[role="tab"]')];
      const shown = () => [...dialog.querySelectorAll('[role="tabpanel"]:not([hidden]) li > code:first-child')].map(c => c.textContent);
      const out = { heading: dialog.querySelector("h2 a").href, tabs: tabs.map(t => [t.textContent, t.getAttribute("aria-selected")]), secrets: shown() };
      tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      out.variables = shown();
      out.values = [...dialog.querySelectorAll('[role="tabpanel"]:not([hidden]) li')].map(li => li.textContent);
      out.focused = document.activeElement === tabs[1];
      dialog.close();
      return out;
    } finally { v.destroy(); box.remove(); }
  });
  assert.equal(result.heading, "https://github.com/octo-org/linked/settings/secrets/actions");
  assert.deepEqual(result.tabs, [["Secrets1", "true"], ["Variables2", "false"]]);
  assert.deepEqual(result.secrets, ["NPM_TOKEN"]);
  assert.deepEqual(result.variables, ["REGION", "NODE_VERSION"]);
  assert.ok(result.values.some(text => text.includes("eu-west")), "variable values are shown");
  assert.ok(result.focused, "arrow keys move between tabs");
});

cityTest("the crafted agent's result slot names its queued runs, not just a visible count", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer;
    v.editWorkflow("aw-docs");
    const slot = v.el.querySelector('.ccity-wf[data-table="agent"] .ccity-wf-result');
    const label = () => slot.getAttribute("aria-label");
    const before = label();
    slot.click();
    const one = label(), badge = slot.querySelector(".ccity-wf-count")?.textContent;
    slot.click();
    return { before, one, badge, two: label() };
  });
  assert.match(result.before, /Run it now\.$/);
  assert.equal(result.badge, "1");
  assert.match(result.one, /1 run queued\. Run it now\.$/);
  assert.match(result.two, /2 runs queued\. Run it now\.$/);
});

cityTest("a rejected Trace query is marked invalid until it is edited or accepted", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer, form = v.el.querySelector(".ccity-trace-setup");
    const query = form.querySelector('input[aria-label="Trace query"]');
    const state = () => ({ invalid: query.getAttribute("aria-invalid"), alert: form.querySelector('[role="alert"]').textContent });
    const type = value => { query.value = value; query.dispatchEvent(new Event("input", { bubbles: true })); };
    const submit = () => form.dispatchEvent(new Event("submit", { cancelable: true }));
    const fresh = state();
    type("SELECT nope FROM issues");
    submit();
    const rejected = state();
    type("SELECT id FROM issues");
    const edited = state();
    type("SELECT nope FROM issues");
    submit();
    type("SELECT id FROM issues");
    submit();
    return { fresh, rejected, edited, accepted: state() };
  });
  assert.equal(result.fresh.invalid, null);
  assert.equal(result.rejected.invalid, "true");
  assert.match(result.rejected.alert, /query syntax error/);
  assert.equal(result.edited.invalid, null);
  assert.equal(result.edited.alert, "");
  assert.equal(result.accepted.invalid, null);
  assert.equal(result.accepted.alert, "");
});
