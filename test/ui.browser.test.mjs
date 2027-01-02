import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cityTest } from "./city-browser.mjs";
import { startPreview } from "../src/runtime/serve.mjs";

cityTest("reactive rendering preserves keyed edits and refreshes handlers until teardown", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, location }) => {
    const { render, state } = await import(new URL("/engine/modules/ui/reactive.js", location.href).href);
    const root = document.createElement("div");
    document.body.append(root);
    const owner = new AbortController();
    const rows = state(["a", "b"]);
    const clicks = [];
    render(root, h => rows.get().map((id, index) => h("div", { "data-key": id },
      h("input", { "aria-label": id }),
      h("select", { value: index }, h("option", { value: 0 }, "First"), h("option", { value: 1 }, "Second")),
      h("button", { onclick: () => clicks.push([id, index]) }, id, ": ", index)
    )), { signal: owner.signal });
    const row = root.lastElementChild;
    const input = row.querySelector("input");
    const button = row.querySelector("button");
    const select = row.querySelector("select");
    const initial = select.value;
    input.value = "draft";
    input.focus();
    rows.set(["b", "c"]);
    button.click();
    owner.abort();
    rows.set([]);
    return {
      retained: root.firstElementChild === row && row.querySelector("button") === button,
      focused: document.activeElement === input, value: input.value,
      selection: [initial, select.value], labels: [...root.querySelectorAll("button")].map(el => el.textContent), clicks,
    };
  });
  assert.deepEqual(result, {
    retained: true, focused: true, value: "draft", selection: ["1", "0"], labels: ["b: 0", "c: 1"], clicks: [["b", 0]],
  });
});

cityTest("closing or reopening an issue from its editor announces that, not a generic save", async ({ evaluate }) => {
  const out = await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer;
    v.update({ name: "town/issue-state", issues: [{ id: "bug", number: 1, title: "Fix the clock" }] });
    const info = v.el.querySelector(".ccity-info");
    const state = () => v.el.querySelector(".ccity-is-state");
    const out = [];
    v.editIssue("bug"); await frames2();
    state().click(); await frames2();
    out.push(info.textContent, v.world.model.byId.get("bug").state);
    v.editIssue("bug"); await frames2();
    state().click(); await frames2();
    out.push(info.textContent, v.world.model.byId.get("bug").state);
    v.editIssue("bug"); await frames2();
    const title = v.el.querySelector(".ccity-is input");
    title.value = "Fix the station clock"; title.dispatchEvent(new Event("input"));
    v.el.querySelector(".ccity-is-file").click(); await frames2();
    out.push(info.textContent);
    return out;
  });
  assert.deepEqual(out, ["Closed #1.", "closed", "Reopened #1.", "open", "Saved #1."]);
});

cityTest("closing a pull request keeps keyboard focus in its review bar", async ({ evaluate }) => {
  const out = await evaluate(async ({ town, document, frames2 }) => {
    const v = town.viewer;
    v.update({ name: "town/close", pulls: [
      { id: "fix", number: 3, title: "Fix it", review: "approved", checks: "success" },
      { id: "alt", number: 4, title: "Alt", review: "approved", checks: "success" }] });
    v.inspect("fix");
    const root = v.el.querySelector(".ccity-review"), close = v.el.querySelector('.ccity-details [data-control="pull.close"]');
    close.focus();
    close.click();
    v.world.step(); await frames2();
    const summary = root.querySelector("summary");
    return [v.world.model.byId.get("fix").state, close.hidden, summary.innerText, document.activeElement === summary,
      v.world.model.byId.get("alt").state];
  });
  assert.deepEqual(out, ["closed", true, "You closed this pull request (1)", true, "open"]);
});

cityTest("a resident's details dialog is named after the resident, not the internal person ID", async ({ evaluate }) => {
  const out = await evaluate(({ town }) => {
    const v = town.viewer, dialog = v.el.querySelector(".ccity-details");
    v.update({ name: "sample/person", people: [{ id: "m", label: "Maintainer", avatar: "mona" }] });
    v.inspect("m");
    const h2 = dialog.querySelector("h2");
    return { name: h2.getAttribute("aria-label"), text: h2.textContent };
  });
  assert.deepEqual(out, { name: "Person details: Mona (Maintainer)", text: "Mona (Maintainer)" });
});

cityTest("a simulated Copilot session's details dialog is named like its Buildings row, not an agentic workflow", async ({ evaluate }) => {
  const out = await evaluate(({ town }) => {
    const v = town.viewer, chat = v.el.querySelector(".ccity-chat"), dialog = v.el.querySelector(".ccity-details");
    v.update({ name: "octo/test", issues: [{ id: "i", number: 4, title: "Clock" }] });
    v.el.querySelector('.ccity-sr [data-id="i"]').dispatchEvent(new MouseEvent("click", { altKey: true }));
    v.el.querySelector("dialog[open] .ccity-session").click();
    chat.querySelector("textarea").value = "Fix the clock";
    chat.querySelector("form").requestSubmit();
    const lab = v.model.entities.find(e => e.lab);
    v.inspect(lab.id);
    const row = v.el.querySelector('.ccity-sr [data-id="' + lab.id + '"]');
    return { name: dialog.querySelector("h2").getAttribute("aria-label"), row: row.textContent.slice(0, 40) };
  });
  assert.match(out.name, /^Simulated Copilot session details: Fix the clock/);
  assert.match(out.row, /^Simulated Copilot session: Fix the clock/);
});

cityTest("Planetarium cut scenes are discoverable, playable and stoppable without changing the PR", async ({ navigate, evaluate }) => {
  const data = { name: "local/film", pulls: [{ id: "patch", title: "Fix", state: "draft" }],
    planetariums: [{ id: "north", name: "Cinema", contributes: [{ id: "watch", point: "city.cutScenes",
      view: { title: "Watch PR", scenes: [{ at: 0, target: "$pr" }] } }] }] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data }))}`);
  assert.deepEqual(await evaluate(({ town, RepoTown }) => {
    const v = town.viewer;
    const listing = RepoTown.query("town", { what: "ui", customOnly: true, match: "city.cutScenes" }).contributions.items;
    v.inspect("north");
    const dialog = v.el.querySelector(".ccity-details[open]");
    dialog.querySelector('input[name="pr"]').value = "patch";
    dialog.querySelector(".ccity-ext-scene button").click();
    v.snapshot();
    const target = v.mosaic.state()[0].target;
    v.el.querySelector(".ccity-stop-scene").click();
    const result = [listing[0].title, v.cutScenes.list()[0].id, target, v.mosaic, v.world.model.byId.get("patch").state];
    v.cutScenes.play("north:watch", { pr: "patch" });
    const state = RepoTown.toState(v.world.model);
    state.planetariums = [];
    v.update(state);
    return [...result, v.mosaic, v.cutScenes.list()];
  }), ["Watch PR", "north:watch", "patch", null, "draft", null, []]);
});

cityTest("project queries follow issues and PRs, guard moves and survive failed reloads", async ({ evaluate }) => {
  const result = await evaluate(({ town, RepoTown, document }) => {
    const v = town.viewer;
    const data = { name: "sample/test", issues: [
      { id: "clock", title: "Fix the clock", labels: ["area", "Ready", "waiting"] },
      { id: "bell", title: "Ring the bell", assignee: "mona" },
    ], pulls: [{ id: "patch", title: "Repair", state: "draft" }] };
    v.update(data);
    const manifest = { version: 1, id: "demo", contributes: [{ id: "work", point: "projects", view: {
      title: "Work", dock: "left", columns: [
        { id: "todo", title: "To do", label: null },
        { id: "ready", title: "Ready", label: "ready" },
        { id: "waiting", title: "Waiting", label: "waiting", accept: "SELECT id FROM issues WHERE assignee = 'mona'" },
        { id: "review", title: "Review", query: "SELECT id FROM pulls WHERE state = 'open'" },
        { id: "done", title: "Done", query: "SELECT id FROM issues WHERE state = 'closed' UNION SELECT id FROM pulls WHERE state = 'merged'" },
      ],
    } }] };
    const handle = v.ui.install(manifest);
    const button = () => v.el.querySelector('[data-project="demo:work"]');
    button().click();
    const board = v.el.querySelector(".ccity-project");
    const card = id => board.querySelector(`[data-card="${id}"]`);
    const locationOf = id => card(id)?.closest("section").dataset.column ?? null;
    const choices = id => [...card(id).querySelectorAll("option")].map(option => option.value).filter(Boolean);
    const move = (id, target) => {
      const select = card(id).querySelector("select");
      select.value = target;
      select.dispatchEvent(new Event("change"));
    };
    const initial = [board.dataset.side, locationOf("clock"), locationOf("patch"), choices("clock"), choices("bell")];
    move("clock", "todo");
    move("bell", "waiting");
    const labels = ["clock", "bell"].map(id => v.model.byId.get(id).labels);
    v.world.editIssue("bell", { state: "closed" });
    v.sync();
    const closed = [locationOf("bell"), choices("bell"), v.model.byId.get("bell").labels];
    v.update({ ...data, pulls: [{ ...data.pulls[0], state: "open" }] });
    const review = [locationOf("patch"), choices("patch")];
    const invalid = structuredClone(manifest);
    invalid.contributes[0].view.columns[3].query = "DELETE FROM pulls";
    let rejected = false;
    try { handle.reload(invalid); } catch (error) { rejected = error.message.includes(".query:"); }
    const retained = rejected && board.open && locationOf("patch") === "review";
    manifest.contributes[0].view.title = "Revised";
    handle.reload(manifest);
    const revised = board.querySelector("h2").textContent;
    handle.dispose();
    const removed = !button() && !board.open && !new URL(location.href).searchParams.has("project");
    const box = document.body.appendChild(document.createElement("div"));
    const read = RepoTown.view(box, data, { renderer: "none", issues: false, extensions: [manifest] });
    try {
      box.querySelector("[data-project]").click();
      const passive = !!box.querySelector("[data-card]") && !box.querySelector(".ccity-project select,[data-card][draggable=true]");
      return { initial, labels, closed, review, retained, revised, removed, passive };
    } finally { read.destroy(); box.remove(); }
  });
  assert.deepEqual(result, {
    initial: ["left", "ready", null, ["todo"], ["ready", "waiting"]],
    labels: [["area"], ["waiting"]], closed: ["done", [], ["waiting"]], review: ["review", []],
    retained: true, revised: "Revised", removed: true, passive: true,
  });
});

cityTest("the built-in agentic workflows project appears with factories and tracks their items", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer;
    const button = () => v.el.querySelector('[data-project="repotown.workflows:agentic"]');
    v.update({ name: "sample/test", issues: [{ id: "bug", title: "Bug" }] });
    const hidden = !button();
    v.update({ name: "sample/test", agents: [{ id: "triage", name: "Triage", engine: "copilot", status: "running" }],
      pulls: [{ id: "fix", title: "Fix", state: "merged", agentWorkflow: "triage" }] });
    button().click();
    const board = v.el.querySelector(".ccity-project");
    const lane = id => [...board.querySelectorAll(`[data-card="${id}"]`)].map(card => card.closest("section").dataset.column);
    const title = board.querySelector('[data-card="fix"] button').title;
    return { hidden, triage: lane("triage"), fix: lane("fix"), title };
  });
  assert.deepEqual(result, { hidden: true, triage: ["running"], fix: ["adopted"], title: "merged pull request fix: Fix · from Triage" });
});

cityTest("changing the selection keeps keyboard focus on a focused project button", async ({ evaluate }) => {
  const result = await evaluate(({ town, document }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", issues: [{ id: "bug", title: "Bug" }],
      agents: [{ id: "triage", name: "Triage", engine: "copilot", status: "running" }],
      pulls: [{ id: "fix", title: "Fix", state: "open", agentWorkflow: "triage" }] });
    const button = v.el.querySelector('[data-project="repotown.workflows:agentic"]');
    button.focus();
    const dock = button.parentNode, before = [...dock.parentNode.children].indexOf(dock);
    v.select("fix");
    v.select("bug");
    return { focused: document.activeElement === button, connected: button.isConnected,
      moved: [...dock.parentNode.children].indexOf(dock) !== before };
  });
  assert.deepEqual(result, { focused: true, connected: true, moved: false });
});

cityTest("UI worker evaluates analytics requests off the main thread", async ({ evaluate }) => {
  const result = await evaluate(async ({ Worker }) => {
    const worker = new Worker("/engine/modules/ui/worker.js", { type: "module" });
    let request = 0;
    const send = payload => new Promise((resolve, reject) => {
      const current = ++request;
      const timeout = setTimeout(() => reject(new Error("worker timed out")), 5000);
      const listener = ({ data }) => {
        if (data.request !== current) return;
        clearTimeout(timeout);
        worker.removeEventListener("message", listener);
        data.error ? reject(new Error(data.error)) : resolve(data.result);
      };
      worker.addEventListener("message", listener);
      worker.postMessage({ protocol: "repotown.analytics/1", id: 1, request: current, ...payload });
    });
    try {
      await send({ op: "subscribe", subscription: "panel", sql: "SELECT COUNT(*) AS n FROM pulls" });
      await send({ op: "state", simulation: "town", revision: 1, time: 12, tables: { pulls: [{ id: "p" }] } });
      return await send({ op: "snapshot", subscriptions: ["panel"] });
    } finally { worker.terminate(); }
  });
  assert.equal(result.revision, 1);
  assert.equal(result.time, 12);
  assert.deepEqual(result.results[0].rows, [{ n: 1 }]);
});

cityTest("policy reports replace fixed-axis dashboards without advancing the town or installing a model", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown, frames2 }) => {
    const v = town.viewer, start = v.world.frame, query = what => RepoTown.query(v.debugId, { what });
    const report = { version: 1, experiment: "a".repeat(64), state: "Trained", model: null, artifacts: { history: [] },
      rows: [1, 2].map(step => ({ panel: "loss", label: "Epoch " + step, value: 1 / step, step, detail: "Training", low: null, high: null })) };
    await v.ui.loadPolicyReport(report);
    const button = () => v.el.querySelector('[data-dashboard="policy.lab:learning"]');
    for (let i = 0; i < 60 && !button(); i++) await frames2();
    button().click();
    const dialog = v.el.querySelector(".ccity-dashboard");
    const chart = () => dialog.querySelector('[data-panel="trend"] svg[role="img"]');
    for (let i = 0; i < 60 && !chart(); i++) await frames2();
    const label = chart()?.getAttribute("aria-label"), table = dialog.querySelector("table caption")?.textContent;
    const read = () => RepoTown.query(v.debugId, { what: "dashboardSnapshot", ref: "policy.lab:learning" });
    const before = await read();
    let invalid;
    try { await v.ui.loadPolicyReport({ ...report, rows: [{ ...report.rows[0], step: "future" }] }); }
    catch (error) { invalid = error.message; }
    const preserved = (await read()).contextRevision === before.contextRevision;
    await v.ui.loadPolicyReport({ ...report, state: "Rejected", rows: report.rows.slice(0, 1) });
    for (let i = 0; i < 60 && !dialog.querySelector('[role="status"]').textContent.includes("Rejected"); i++) await frames2();
    const after = await read();
    return { label, table, invalid, preserved, refreshed: after.contextRevision > before.contextRevision,
      epoch: after.panelsById.trend.domain.end, status: dialog.querySelector('[role="status"]').textContent,
      range: !!dialog.querySelector('[aria-label="Simulation time range"]'), n: v.el.querySelectorAll("[data-dashboard]").length,
      unchanged: v.world.frame === start, metadata: await query("policyReport") };
  });
  assert.match(result.label, /1 epoch to 2 epoch/);
  assert.equal(result.table, "loss");
  assert.match(result.invalid, /Invalid policy report/);
  assert.ok(result.preserved && result.refreshed && result.unchanged);
  assert.equal(result.epoch, "1 epoch");
  assert.equal(result.range, false);
  assert.equal(result.n, 3);
  assert.match(result.status, /Rejected/);
  assert.equal(result.metadata.model, null);
  assert.deepEqual(result.metadata.available, ["history"]);
});

cityTest("dashboard toggles remain visible in repository overview", async ({ evaluate, navigate }) => {
  const config = JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8"));
  config.game = { game: "town", seed: "overview-dashboard", maxRepos: 3 };
  await navigate(`?islands&cityTime&config=${encodeURIComponent(JSON.stringify(config))}`);
  assert.deepEqual(await evaluate(async ({ town }) => {
    const viewer = town.viewer;
    for (let i = 0; i < 120 && !viewer.el.querySelector('[data-dashboard="community:overview"]'); i++) {
      await new Promise(requestAnimationFrame);
    }
    const toggle = viewer.el.querySelector('[data-dashboard="community:overview"]');
    for (let i = 0; i < 120 && !viewer.el.classList.contains("ccity-overview"); i++) {
      await new Promise(requestAnimationFrame);
    }
    return [viewer.el.classList.contains("ccity-overview"), toggle.checkVisibility(),
      getComputedStyle(viewer.el.querySelector(".ccity-foot")).display !== "none"];
  }), [true, true, true]);
});

cityTest("dashboard label columns and progress stats render semantic tones", async ({ evaluate, navigate }) => {
  const config = JSON.parse(await readFile(new URL("../public/examples/findings-dashboard.json", import.meta.url), "utf8"));
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify(config))}`);
  const labels = await evaluate(async ({ town, requestAnimationFrame }) => {
    const frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const el = town.viewer.el;
    for (let i = 0; i < 120 && !el.querySelector('[data-dashboard="findings:verdicts"]'); i++) await frames2();
    el.querySelector('[data-dashboard="findings:verdicts"]').click();
    for (let i = 0; i < 120 && !el.querySelector(".ccity-dashboard-label"); i++) await frames2();
    const row = [...el.querySelectorAll('[data-panel="findings"] tbody tr')].find(tr => tr.textContent.includes("POST reveals"));
    const pill = row.querySelector(".ccity-dashboard-label");
    const bar = el.querySelector('[data-panel="verified"] [role="progressbar"]');
    return { progress: [bar.dataset.tone, bar.getAttribute("aria-valuetext"), bar.firstElementChild.style.width],
      cells: [...row.querySelectorAll(".ccity-dashboard-label")].map(node => `${node.textContent}:${node.dataset.tone}`),
      colored: getComputedStyle(pill).color !== getComputedStyle(row).color };
  });
  assert.deepEqual(labels, { progress: ["ok", "9 / 10 findings", "90%"], cells: ["PENDING:run", "low:info", "api:idle"], colored: true });
});

cityTest("dashboard plots distinguish lines, log scales, ordered bars, scatter markers, box plots and histogram bins", async ({ evaluate, navigate }) => {
  const config = JSON.parse(await readFile(new URL("../public/examples/charts-dashboard.json", import.meta.url), "utf8"));
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify(config))}&dashboard=charts:pulls`);
  const result = await evaluate(async ({ town, document }) => {
    await town.viewer.ui.ready;
    const dock = document.querySelector(".ccity-dashboard");
    for (let i = 0; i < 120 && !dock.querySelector(".ccity-dashboard-bin"); i++) await new Promise(resolve => requestAnimationFrame(resolve));
    const plot = kind => dock.querySelector(`[data-kind="${kind}"] .ccity-dashboard-plot-svg`);
    const scatter = plot("scatter");
    const details = dock.querySelector('[data-kind="histogram"] details');
    details.querySelector("summary").click();
    const spread = dock.querySelector('[data-kind="boxplot"]');
    spread.querySelector("summary").click();
    return {
      boxes: [...spread.querySelectorAll("svg")].map(svg => svg.getAttribute("aria-label")),
      quartiles: spread.querySelector("details[open] pre").textContent,
      range: !!dock.querySelector('input[type="range"]'),
      line: plot("line").querySelector("path").getAttribute("d"),
      log: plot("logline").getAttribute("aria-label"),
      bars: [...dock.querySelectorAll(".ccity-dashboard-bars li")].map(row =>
        [row.firstElementChild.textContent, row.lastElementChild.textContent, row.querySelector("i").getBoundingClientRect().width]),
      markers: [...scatter.querySelectorAll(".ccity-dashboard-point")].map(node => node.tagName),
      connected: !!scatter.querySelector(".ccity-dashboard-line"),
      counts: [...plot("histogram").querySelectorAll("rect")].map(rect => rect.getBoundingClientRect().height),
      readings: details.open && details.querySelector("pre").textContent,
    };
  });
  assert.equal(result.range, false);
  assert.equal(result.boxes.length, 3);
  assert.match(result.boxes[0], /merged: Min 85 % · Q1 88.25 % · Median 91.5 % · Q3 94.75 % · Max 98 %/);
  assert.match(result.quartiles, /merged\nMin 85 % · Q1 88.25 %/);
  assert.doesNotMatch(result.quartiles, /draft/);
  assert.equal(result.line.split("L").length, 6);
  assert.match(result.log, /logarithmic Y axis/);
  assert.deepEqual(result.bars.map(([name, count]) => [name, count]), [["open", "3"], ["merged", "2"], ["draft", "1"]]);
  assert.ok(result.bars[0][2] > result.bars[1][2] && result.bars[1][2] > result.bars[2][2]);
  assert.deepEqual(result.markers, ["circle", "rect", "rect", "polygon", "polygon", "polygon"]);
  assert.equal(result.connected, false);
  assert.deepEqual(result.counts.map(height => Math.round(height * 3 / result.counts[4])), [1, 0, 1, 1, 3]);
  assert.match(result.readings, /\[90 %, 98 %\]: 3/);
});

cityTest("closing a dashboard cancels its pending snapshot", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, frames2 }) => {
    const { dashboardOverlay } = await import(new URL("/engine/modules/ui/dashboard-overlay.js", location.href).href);
    const h = (tag, attributes = {}, ...children) => {
      const el = document.createElement(tag);
      for (const [key, value] of Object.entries(attributes)) {
        if (typeof value === "boolean") el[key] = value;
        else el.setAttribute(key, value);
      }
      el.append(...children.flat(Infinity).filter(value => value != null));
      return el;
    };
    const host = document.createElement("div"), foot = document.createElement("div"), buttonDock = document.createElement("div");
    const mapButton = document.createElement("details");
    mapButton.className = "ccity-minimap";
    foot.append(buttonDock, mapButton);
    document.body.append(host, foot);
    /** @type {AbortSignal} */
    let activeSignal;
    const request = (message, signal) => {
      if (message.op === "listDashboards") return Promise.resolve({ dashboards: [{ id: "demo:one", name: "One" }] });
      if (message.op === "getDashboard") return Promise.resolve({
        definition: { title: "One", variables: [], panels: [] },
        variables: {}, range: { duration: 300 },
      });
      if (message.op === "dashboardSnapshot") return new Promise((_resolve, reject) => {
        activeSignal = signal;
        signal.addEventListener("abort", () => reject(new Error("cancelled")), { once: true });
      });
      throw new Error("unexpected request");
    };
    const overlay = dashboardOverlay({ h, doc: document, map: host, buttonDock, dialogId: "cancel-dashboard",
      request, beforeSnapshot: () => Promise.resolve() });
    overlay.changed();
    for (let i = 0; i < 60 && !buttonDock.querySelector("button"); i++) await frames2();
    buttonDock.querySelector("button").click();
    for (let i = 0; i < 60 && !activeSignal; i++) await frames2();
    buttonDock.querySelector("button").click();
    await frames2();
    const result = { aborted: activeSignal?.aborted, status: host.querySelector('[role="status"]').textContent };
    overlay.destroy(); host.remove(); foot.remove();
    return result;
  });
  assert.equal(result.aborted, true);
  assert.doesNotMatch(result.status, /cancelled/);
});

cityTest("each dashboard toggle docks on its preferred side and switches without a selector", async ({ evaluate }) => {
  const result = await evaluate(async window => {
    const { dashboardOverlay } = await import(new URL("/engine/modules/ui/dashboard-overlay.js", location.href).href);
    const previous = window.location.href;
    window.history.replaceState(window.history.state, "", "?dashboard=demo%3Atwo");
    const h = (tag, attributes = {}, ...children) => {
      const el = window.document.createElement(tag);
      for (const [key, value] of Object.entries(attributes)) {
        if (key === "style" && typeof value === "object") Object.assign(el.style, value);
        else if (typeof value === "boolean") el[key] = value;
        else el.setAttribute(key, value);
      }
      el.append(...children.flat(Infinity).filter(value => value != null));
      return el;
    };
    const host = window.document.createElement("div"), foot = window.document.createElement("div"), buttonDock = window.document.createElement("div");
    const mapButton = window.document.createElement("details");
    mapButton.className = "ccity-minimap";
    foot.append(buttonDock, mapButton);
    window.document.body.append(host, foot);
    let dashboards = [{ id: "demo:one", name: "One" }];
    const def = (panelId, title) => ({
      definition: { title, panels: [{ id: panelId, title, type: "stat", targets: [] }] },
      variables: {}, range: { duration: 300 },
    });
    const request = message => {
      if (message.op === "listDashboards") return Promise.resolve({ dashboards });
      if (message.op === "getDashboard") return Promise.resolve(message.dashboard === "demo:one" ?
        def("p1", "One") : def("p2", "Two"));
      if (message.op === "dashboardSnapshot") {
        const panelId = message.dashboard === "demo:one" ? "p1" : "p2";
        return Promise.resolve({ dashboard: message.dashboard, definitionRevision: message.dashboard === "demo:one" ? 1 : 2,
          timeText: "0", revision: 1, timeRange: { duration: 300 }, variables: {},
          panelsById: { [panelId]: { kind: "stat", values: [{ query: "q", text: message.dashboard }] } } });
      }
      throw new Error("unexpected " + message.op);
    };
    const overlay = dashboardOverlay({ h, doc: window.document, map: host, buttonDock, dialogId: "switch-dashboard",
      request, beforeSnapshot: () => Promise.resolve() });
    const active = () => host.querySelector(".ccity-dashboard-stats strong")?.textContent;
    const pressed = () => [...buttonDock.querySelectorAll("button")].map(button => button.getAttribute("aria-pressed"));
    try {
      overlay.changed();
      for (let i = 0; i < 60 && !buttonDock.querySelector("button"); i++) await window.frames2();
      buttonDock.querySelector("button").click();
      for (let i = 0; i < 60 && active() !== "demo:one"; i++) await window.frames2();
      dashboards = [{ id: "demo:one", name: "One" }, { id: "demo:two", name: "Two", dock: "left" }];
      overlay.changed();
      for (let i = 0; i < 60 && (buttonDock.querySelectorAll("button").length < 2 || active() !== "demo:one"); i++) await window.frames2();
      const dialog = host.querySelector("dialog");
      const before = [active(), dialog.dataset.side, pressed()];
      const names = [...buttonDock.querySelectorAll("button")].map(button => button.textContent);
      buttonDock.querySelectorAll("button")[1].click();
      for (let i = 0; i < 60 && active() !== "demo:two"; i++) await window.frames2();
      const after = [active(), dialog.dataset.side, pressed()];
      const selector = !!dialog.querySelector("select");
      dashboards = dashboards.slice(0, 1);
      overlay.changed();
      for (let i = 0; i < 60 && dialog.open; i++) await window.frames2();
      return { before, names, after, selector, removed: !buttonDock.querySelector('[data-dashboard="demo:two"]') && !dialog.open,
        remaining: [...buttonDock.querySelectorAll("button")].map(button => button.textContent),
        dockBeforeMap: foot.children[0] === buttonDock && foot.children[1] === mapButton,
        url: new URL(window.location.href).searchParams.get("dashboard") };
    } finally {
      overlay.destroy(); host.remove(); foot.remove();
      window.history.replaceState(window.history.state, "", previous);
    }
  });
  assert.deepEqual(result, { before: ["demo:one", "right", ["true", "false"]], names: ["One", "Two"],
    after: ["demo:two", "left", ["false", "true"]], selector: false, removed: true, remaining: ["One"],
    dockBeforeMap: true, url: null });
});

cityTest("dashboard inspection waits for initial worldState and destroy during persist does not hang", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const definition = { apiVersion: "repotown.dev/v1alpha2", title: "Live", panels: [{
      id: "pulls", title: "Open", type: "stat", targets: [{ refId: "count", rawSql: "SELECT COUNT(*) AS value FROM pulls" }]
    }] };
    const manifest = id => ({ version: 1, id, contributes: [{ id: "live", point: "dashboards", view: definition }] });
    const box = document.body.appendChild(document.createElement("div"));
    const first = RepoTown.view(box, { name: "sample/first", pulls: [{ id: "p1", state: "open" }] }, { renderer: "none", sound: false });
    const second = RepoTown.view(box, { name: "sample/second", pulls: [] }, { renderer: "none", sound: false });
    try {
      const installing = first.ui.install(manifest("first.demo"));
      const snapshot = await RepoTown.query(first.debugId, { what: "dashboardSnapshot", ref: "first.demo:live" });
      await installing.ready;
      /** @type {() => void} */
      let releaseSave;
      const saving = second.ui.install(manifest("second.demo"), () => new Promise(resolve => { releaseSave = () => resolve(undefined); }));
      for (let i = 0; i < 60 && !releaseSave; i++) await frames2();
      second.destroy();
      releaseSave();
      await saving.ready;
      return { value: snapshot.panelsById.pulls.values[0].value };
    } finally { first.destroy(); second.destroy(); box.remove(); }
  });
  assert.deepEqual(result, { value: 1 });
});

cityTest("dashboard contributions activate atomically after worker validation", async ({ evaluate }) => {
  const result = await evaluate(async window => {
    const definition = { apiVersion: "repotown.dev/v1alpha2", title: "Community", panels: [{
      id: "pulls", title: "Open", type: "stat", targets: [{ refId: "count", rawSql: "SELECT COUNT(*) AS value FROM pulls" }]
    }] };
    const manifest = view => ({ version: 1, id: "dashboard.demo", contributes: [
      { id: "community", point: "dashboards", view },
      { id: "notice", point: "hud.widgets", widget: { type: "text", value: view.title } }
    ] });
    const ui = window.town.viewer.ui, handle = ui.install(manifest(definition));
    try {
      await handle.ready; await ui.ready;
      const before = window.town.viewer.el.textContent.includes("Community");
      const button = () => window.town.viewer.el.querySelector('[data-dashboard="dashboard.demo:community"]');
      for (let i = 0; i < 60 && !button(); i++) await window.frames2();
      const trigger = button();
      const camera = JSON.stringify(window.town.viewer.camera()), selected = window.town.viewer.selected;
      trigger.focus();
      trigger.click();
      const dialog = window.town.viewer.el.querySelector(".ccity-dashboard");
      for (let i = 0; i < 60 && !dialog.querySelector(".ccity-dashboard-stats strong"); i++) await window.frames2();
      const opened = dialog.open && dialog.querySelector(".ccity-dashboard-stats strong")?.textContent;
      const addressable = new URL(window.location.href).searchParams.get("dashboard");
      const listed = await window.RepoTown.query(window.town.viewer.debugId, { what: "dashboards" });
      const inspected = await window.RepoTown.query(window.town.viewer.debugId,
        { what: "dashboardPanel", ref: "dashboard.demo:community", panel: "pulls" });
      const snapshot = await window.RepoTown.query(window.town.viewer.debugId,
        { what: "dashboardSnapshot", ref: "dashboard.demo:community" });
      const inspectedAgain = await window.RepoTown.query(window.town.viewer.debugId,
        { what: "dashboardSnapshot", ref: "dashboard.demo:community" });
      const concurrent = await Promise.all(Array.from({ length: 40 }, () => window.RepoTown.query(window.town.viewer.debugId,
        { what: "dashboardSnapshot", ref: "dashboard.demo:community" })));
      const expected = window.town.viewer.world.model.entities.filter(entity => entity.kind === "pull").length;
      const time = window.town.viewer.world.time;
      window.RepoTown.advanceTime(window.town.viewer.debugId, { wall: 1 });
      const later = await window.RepoTown.query(window.town.viewer.debugId,
        { what: "dashboardSnapshot", ref: "dashboard.demo:community" });
      const invalid = structuredClone(definition);
      invalid.title = "Invalid dashboard";
      invalid.panels[0].targets[0].rawSql = "DELETE FROM pulls";
      const error = await handle.reload(manifest(invalid)).then(() => null, error => error.message);
      const retained = window.town.viewer.el.textContent.includes("Community") && !window.town.viewer.el.textContent.includes("Invalid dashboard");
      const afterFailure = await window.RepoTown.query(window.town.viewer.debugId, { what: "dashboard", ref: "dashboard.demo:community" });
      definition.title = "Repaired dashboard";
      const reloading = handle.reload(manifest(definition));
      const duringReload = await window.RepoTown.query(window.town.viewer.debugId,
        { what: "dashboardSnapshot", ref: "dashboard.demo:community" });
      const atomic = window.town.viewer.el.textContent.includes("Repaired dashboard") &&
        duringReload.definitionRevision > snapshot.definitionRevision;
      await reloading; await ui.ready;
      const repaired = window.town.viewer.el.textContent.includes("Repaired dashboard");
      for (let i = 0; i < 60 && dialog.querySelector("h2")?.textContent !== "Repaired dashboard"; i++) await window.frames2();
      const refreshed = dialog.querySelector("h2")?.textContent;
      trigger.click();
      await window.frames2();
      const focus = window.document.activeElement === trigger;
      const preserved = JSON.stringify(window.town.viewer.camera()) === camera && window.town.viewer.selected === selected;
      await handle.dispose();
      const afterRemoval = await window.RepoTown.query(window.town.viewer.debugId, { what: "dashboards" });
      const pending = ui.install({ ...manifest(definition), id: "dashboard.pending" });
      const completion = pending.ready.catch(error => error.message);
      await pending.dispose();
      const pendingError = await completion;
      const afterPending = await window.RepoTown.query(window.town.viewer.debugId, { what: "dashboards" });
      return { before, error, retained, repaired, removed: !window.town.viewer.el.querySelector(".ccity-stats").textContent.includes("Repaired dashboard"),
        listed: listed.dashboards.some(d => d.id === "dashboard.demo:community"), sql: inspected.queries[0].sql, opened, addressable, focus, preserved, refreshed, atomic,
        value: snapshot.results[0].rows[0].value, expected, time, laterTime: later.time,
        stateRevision: snapshot.simulationStateRevision, repeatedRevision: inspectedAgain.simulationStateRevision,
        concurrentRevisions: [...new Set(concurrent.map(item => item.revision))].length,
        retainedName: afterFailure.definition.title,
        pendingError, pendingRemoved: !afterPending.dashboards.some(d => d.id === "dashboard.pending:community"),
        unlisted: !afterRemoval.dashboards.some(d => d.id === "dashboard.demo:community") };
    } finally { await handle.dispose(); }
  });
  assert.equal(result.before, true);
  assert.match(result.error, /dashboard dashboard\.demo:community: extension\.contributes\[0\]\.view\.panels\[0\]\.targets\[0\]\.rawSql: query syntax error/);
  assert.equal(result.retained, true);
  assert.equal(result.repaired, true);
  assert.equal(result.removed, true);
  assert.equal(result.listed, true);
  assert.equal(result.sql, "SELECT COUNT(*) AS value FROM pulls");
  assert.equal(result.value, result.expected);
  assert.deepEqual(result.repeatedRevision, result.stateRevision);
  assert.ok(result.concurrentRevisions <= 2);
  assert.equal(result.opened, String(result.expected));
  assert.equal(result.addressable, "dashboard.demo:community");
  assert.equal(result.focus, true);
  assert.equal(result.preserved, true);
  assert.equal(result.refreshed, "Repaired dashboard");
  assert.equal(result.atomic, true);
  assert.ok(result.laterTime > result.time);
  assert.equal(result.retainedName, "Community");
  assert.equal(result.unlisted, true);
  assert.match(result.pendingError, /disposed during reload/);
  assert.equal(result.pendingRemoved, true);
});

cityTest("dashboard activation protects picker ownership, retained samples and cleanup under load", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown, frames2 }) => {
    const v = town.viewer, query = (what, ref) => RepoTown.query(v.debugId, { what, ref });
    const manifest = (id, interval = 1) => ({ version: 1, id, contributes: [
      { id: "sharedpicker", point: "picker.views", view: { heading: id, filter: { kind: "pull" } } },
      { id: "count", point: "metrics", view: { query: "SELECT COUNT(*) AS value FROM pulls", interval, capacity: 8 } }
    ] });
    const first = v.ui.install(manifest("first")), other = v.ui.install(manifest("other"));
    const conflict = await other.ready.then(() => null, error => error.message);
    await first.ready;
    await other.dispose();
    const owner = v.ui.savedSearches.find(item => item.search.id === "sharedpicker").search.heading;
    await frames2();
    RepoTown.advanceTime(v.debugId, { wall: 2 });
    await frames2();
    const before = await query("dashboardHistory", "first:count");
    const invalid = manifest("first", 4);
    const duplicate = { id: "status", point: "minimap.layers", layer: { name: "Duplicate", picker: "sharedpicker" } };
    const rejected = await first.reload({ ...invalid, contributes: [...invalid.contributes, duplicate] }).then(() => null, error => error.message);
    const after = await query("dashboardHistory", "first:count");
    const burst = Array.from({ length: 64 }, () => query("dashboardMetrics"));
    const disposal = first.dispose();
    await Promise.all([...burst, first.dispose(), disposal]);
    return { conflict, owner, rejected, before, after, remaining: (await query("dashboardMetrics")).metrics };
  });
  assert.match(result.conflict, /duplicate picker sharedpicker/);
  assert.equal(result.owner, "first");
  assert.match(result.rejected, /duplicate minimap layer status/);
  assert.ok(result.before.samples.length);
  assert.deepEqual(result.after, result.before);
  assert.deepEqual(result.remaining, []);
});

cityTest("community dashboard supports filters and renders accessible, responsive Primer charts", async ({ evaluate, navigate, send }) => {
  const config = JSON.stringify(JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8")));
  const search = `?cityTime&config=${encodeURIComponent(config)}`;
  await navigate(search);
  await evaluate(window => { window.frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
  const result = await evaluate(async ({ town, frames2, RepoTown, document, location }) => {
    const viewer = town.viewer, button = () => viewer.el.querySelector('[data-dashboard="community:overview"]');
    for (let i = 0; i < 120 && !button(); i++) await frames2();
    for (let i = 0; i < 3; i++) {
      RepoTown.advanceTime(viewer.debugId, { wall: 5 });
      await RepoTown.query(viewer.debugId, { what: "dashboardSnapshot", ref: "community:overview" });
    }
    button().focus(); button().click();
    const dialog = viewer.el.querySelector(".ccity-dashboard");
    for (let i = 0; i < 120 && !dialog.querySelector(".ccity-dashboard-chart svg"); i++) await frames2();
    const chart = dialog.querySelector(".ccity-dashboard-chart");
    const svg = chart.querySelector(".ccity-dashboard-plot svg");
    const visual = {
      label: svg.getAttribute("aria-label"),
      gridlines: svg.querySelectorAll(".ccity-dashboard-gridline").length,
      lineStyles: [...svg.querySelectorAll(".ccity-dashboard-line")].map(line => line.getAttribute("stroke-dasharray")),
      legend: [...chart.querySelectorAll(".ccity-dashboard-legend li")].map(item => ({
        name: item.textContent.trim(),
        dash: item.querySelector(".ccity-dashboard-line").getAttribute("stroke-dasharray"),
        marker: item.querySelector(".ccity-dashboard-point").tagName,
      })),
      axes: [...chart.querySelectorAll(".ccity-dashboard-y-axis span,.ccity-dashboard-axis>div span")].map(label => label.textContent),
      background: getComputedStyle(dialog).backgroundColor,
    };
    viewer.el.style.setProperty("--_cc-bg", "#ffffff");
    viewer.el.style.setProperty("--_cc-fg", "#1f2328");
    viewer.el.style.setProperty("--_cc-line", "#d1d9e0");
    viewer.el.style.setProperty("--_cc-muted", "#424a53");
    viewer.el.style.setProperty("--_cc-info", "#0969da");
    visual.localSurface = getComputedStyle(dialog.querySelector(".ccity-dashboard-card")).backgroundColor;
    visual.light = getComputedStyle(svg.querySelector(".ccity-dashboard-line")).stroke;
    viewer.el.style.setProperty("--_cc-bg", "#0d1117");
    viewer.el.style.setProperty("--_cc-fg", "#f0f6fc");
    viewer.el.style.setProperty("--_cc-line", "#3d444d");
    viewer.el.style.setProperty("--_cc-muted", "#9198a1");
    viewer.el.style.setProperty("--_cc-info", "#79c0ff");
    visual.dark = getComputedStyle(svg.querySelector(".ccity-dashboard-line")).stroke;
    for (const token of ["--_cc-bg", "--_cc-fg", "--_cc-line", "--_cc-muted", "--_cc-info"]) viewer.el.style.removeProperty(token);
    const toggle = dialog.querySelector('[data-control="dashboards.toggle"]');
    toggle.focus();
    const card = chart.closest("section"), table = dialog.querySelector(".ccity-dashboard-table");
    const distribution = card.querySelector("details");
    distribution.querySelector("summary").click();
    const previousBox = distribution.querySelector(".ccity-boxplot");
    card.style.height = "60px"; table.style.width = "60px";
    card.scrollTop = 20; table.scrollLeft = 10;
    const status = dialog.querySelector('[role="status"]'), previous = status.textContent;
    RepoTown.advanceTime(viewer.debugId, { wall: 5 });
    await RepoTown.query(viewer.debugId, { what: "dashboardSnapshot", ref: "community:overview" });
    for (let i = 0; i < 120 && status.textContent === previous; i++) await frames2();
    visual.interaction = [status.textContent !== previous, !chart.isConnected, toggle === document.activeElement,
      card.scrollTop, table.scrollLeft, table.isConnected];
    if (!distribution.isConnected || !distribution.open || !previousBox || previousBox.isConnected ||
      !distribution.querySelector(".ccity-boxplot svg")) throw new Error("Distribution did not refresh in place");
    card.style.height = ""; table.style.width = "";
    const history = await RepoTown.query(viewer.debugId, { what: "dashboardHistory", ref: "community:open-pulls" });
    const metrics = await RepoTown.query(viewer.debugId, { what: "dashboardMetrics" });
    const initial = await RepoTown.query(viewer.debugId, { what: "dashboardSnapshot", ref: "community:overview" });
    const input = dialog.querySelector('input[type="text"]');
    input.value = "merged"; input.dispatchEvent(new Event("change"));
    let filtered;
    for (let i = 0; i < 120; i++) {
      await frames2();
      filtered = await RepoTown.query(viewer.debugId, { what: "dashboard", ref: "community:overview" });
      if (filtered.variables.state === "merged") break;
    }
    const merged = await RepoTown.query(viewer.debugId, { what: "dashboardSnapshot", ref: "community:overview" });
    const range = dialog.querySelector('input[type="range"][aria-label="Simulation time range"]');
    const stops = [];
    for (let i = 0; i <= Number(range.max); i++) {
      range.value = String(i);
      range.dispatchEvent(new Event("input"));
      stops.push(range.getAttribute("aria-valuetext"));
    }
    range.value = "0"; range.dispatchEvent(new Event("change"));
    for (let i = 0; i < 120 && new URL(location.href).searchParams.get("dashboardRange") !== "300"; i++) await frames2();
    return { open: dialog.open, chart: !!dialog.querySelector("svg"), visual, history: history.samples.length,
      metric: metrics.metrics.find(metric => metric.id === "community:open-pulls"),
      count: initial.results[0].rows[0].value, attention: merged.results.find(result => result.panel === "attention"),
      throughput: initial.panelsById.throughput,
      state: filtered.variables.state,
      url: new URL(location.href).searchParams.get("dashboardVar.state"),
      range: new URL(location.href).searchParams.get("dashboardRange"), stops };
  });
  await send("Emulation.setEmulatedMedia", { features: [
    { name: "prefers-reduced-motion", value: "reduce" }, { name: "forced-colors", value: "active" },
  ] });
  result.visual.forced = await evaluate(({ town, document }) => {
    const dialog = town.viewer.el.querySelector(".ccity-dashboard"), line = dialog.querySelector(".ccity-dashboard-line");
    const sample = document.createElement("span");
    sample.style.color = "Highlight"; sample.style.backgroundColor = "Canvas"; dialog.append(sample);
    const result = { stroke: getComputedStyle(line).stroke, highlight: getComputedStyle(sample).color,
      background: getComputedStyle(dialog).backgroundColor, canvas: getComputedStyle(sample).backgroundColor };
    sample.remove();
    return result;
  });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: false });
  result.visual.narrow = await evaluate(({ town }) => {
    const dialog = town.viewer.el.querySelector(".ccity-dashboard");
    return { grid: getComputedStyle(dialog.querySelector(".ccity-dashboard-grid")).display,
      plot: dialog.querySelector(".ccity-dashboard-plot").getBoundingClientRect().width,
      width: dialog.getBoundingClientRect().width };
  });
  await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 2, mobile: false });
  assert.equal(result.open, true);
  assert.equal(result.chart, true);
  assert.deepEqual(result.visual.interaction, [true, true, true, 20, 10, true]);
  assert.equal(result.metric.type, "number");
  assert.equal(result.metric.extension, "community");
  assert.match(result.visual.label, /Dash and point-marker combinations distinguish up to 64 series/);
  assert.equal(result.visual.gridlines, 5);
  assert.ok(result.visual.lineStyles.length > 0);
  assert.equal(new Set(result.visual.lineStyles).size, result.visual.lineStyles.length);
  assert.equal(result.visual.legend.length, result.visual.lineStyles.length);
  assert.deepEqual(result.visual.legend.map(item => item.dash), result.visual.lineStyles);
  assert.ok(result.visual.legend.every(item => item.name && item.marker));
  assert.match(result.visual.background, /\/ 0\.55\)/);
  assert.equal(result.visual.localSurface, "color(srgb 1 1 1 / 0.72)");
  assert.ok(result.visual.axes[0] && result.visual.axes[1]);
  assert.equal(result.visual.light, "rgb(9, 105, 218)");
  assert.equal(result.visual.dark, "rgb(121, 192, 255)");
  assert.equal(result.visual.forced.stroke, result.visual.forced.highlight);
  assert.equal(result.visual.forced.background, result.visual.forced.canvas);
  assert.equal(result.visual.narrow.grid, "grid");
  assert.ok(result.visual.narrow.plot > 0);
  assert.ok(result.visual.narrow.width <= 296);
  assert.ok(result.history >= 2);
  assert.equal(typeof result.count, "number");
  assert.equal(result.attention.error, null);
  assert.deepEqual(result.attention.rows.map(row => [row.title, row.health, row.status]), [
    ["Search guide", 65, "Needs attention"],
    ["Accessibility", 75, "Healthy"],
    ["Examples", 80, "Healthy"],
    ["Release notes", 88, "Healthy"],
    ["API guide", 95, "Healthy"],
  ]);
  assert.equal(result.throughput.error, null);
  assert.ok(result.throughput.series[0].points.some(point => typeof point.value === "number"));
  assert.equal(result.state, "merged");
  assert.equal(result.url, "merged");
  assert.equal(result.range, "300");
  assert.deepEqual(result.stops, ["Last 5 minutes", "Last hour", "Last 6 hours", "Last day", "Last month"]);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate(({ town }) => town.viewer.el.querySelector(".ccity-dashboard").open), false);
  await navigate(`${search}&dashboard=community%3Aoverview&dashboardVar.state=merged&dashboardRange=900`);
  await evaluate(window => { window.frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
  assert.deepEqual(await evaluate(async ({ town, frames2 }) => {
    const dialog = town.viewer.el.querySelector(".ccity-dashboard");
    for (let i = 0; i < 120 && (!dialog.open || !dialog.querySelector('input[type="text"]')); i++) await frames2();
    return [dialog.open, dialog.querySelector('input[type="text"]')?.value,
      dialog.querySelector('[aria-label="Simulation time range"]')?.getAttribute("aria-valuetext")];
  }), [true, "merged", "Last 900 seconds"]);
});

cityTest("dashboard cards follow array order even when a later stat fits an earlier gap", async ({ evaluate, navigate }) => {
  const config = JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8"));
  const pulse = config.extensions[0].contributes.find(entry => entry.id === "pulse").view;
  const [open, health, trend] = pulse.panels;
  pulse.panels = [open, trend, health];
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify(config))}&dashboard=community%3Apulse`);
  const cards = await evaluate(async ({ town }) => {
    const dialog = town.viewer.el.querySelector(".ccity-dashboard");
    for (let i = 0; i < 240 && !dialog.querySelector("[data-panel]"); i++) await new Promise(requestAnimationFrame);
    return [...dialog.querySelectorAll("[data-panel]")].map(card => [card.dataset.panel, card.getBoundingClientRect().top]);
  });
  assert.deepEqual(cards.map(([id]) => id), ["open", "trend", "health"]);
  assert.ok(cards[0][1] < cards[1][1] && cards[1][1] < cards[2][1]);
});

cityTest("dashboards dock compactly beside the HUD, collapse like the minimap and leave the town interactive", async ({ evaluate, navigate, send }) => {
  const config = JSON.stringify(JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8")));
  await navigate(`?cityTime&config=${encodeURIComponent(config)}&dashboard=community%3Apulse`);
  await evaluate(window => { window.frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
  const docked = await evaluate(async ({ town, frames2 }) => {
    const viewer = town.viewer, dialog = viewer.el.querySelector(".ccity-dashboard");
    for (let i = 0; i < 240 && (!dialog.open || !dialog.querySelector(".ccity-dashboard-card")); i++) await frames2();
    await frames2();
    const box = dialog.getBoundingClientRect(), map = viewer.el.querySelector(".ccity-map").getBoundingClientRect();
    const bar = viewer.el.querySelector(".ccity-bar").getBoundingClientRect();
    const minimap = viewer.el.querySelector(".ccity-minimap").getBoundingClientRect();
    const toggle = dialog.querySelector('[data-control="dashboards.toggle"]');
    const buttonDock = viewer.el.querySelector(".ccity-dashboard-dock");
    const zoom = viewer.camera().zoom;
    viewer.el.querySelector(".ccity-gl").focus();
    return { open: dialog.open, modal: dialog.matches(":modal"), expanded: toggle.getAttribute("aria-expanded"),
      pressed: viewer.el.querySelector('[data-dashboard="community:pulse"]').getAttribute("aria-pressed"),
      buttonsBeforeMap: buttonDock.nextElementSibling === viewer.el.querySelector(".ccity-minimap"),
      right: Math.round(map.right - box.right), width: box.width, belowBar: box.top >= bar.bottom, aboveMinimap: box.bottom <= minimap.top,
      stats: [...dialog.querySelectorAll('[data-kind="stat"]')].map(card => Math.round(card.getBoundingClientRect().width)), zoom };
  });
  assert.deepEqual([docked.open, docked.modal, docked.expanded, docked.pressed], [true, false, "true", "true"]);
  assert.equal(docked.right, 10);
  assert.equal(docked.buttonsBeforeMap, true);
  assert.ok(docked.width <= 296);
  assert.ok(docked.belowBar && docked.aboveMinimap);
  assert.equal(docked.stats.length, 2);
  assert.ok(docked.stats.every(width => width < docked.width / 2));
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "+", text: "+", code: "Equal" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "+", code: "Equal" });
  assert.ok(await evaluate(({ town }) => town.viewer.camera().zoom) > docked.zoom, "town keys still work while docked");
  const fullSize = await evaluate(async ({ town, frames2 }) => {
    const dialog = town.viewer.el.querySelector(".ccity-dashboard"), button = dialog.querySelector(".ccity-dashboard-size");
    const chart = dialog.querySelector(".ccity-dashboard-plot-svg");
    const compactChartHeight = chart.getBoundingClientRect().height;
    button.click();
    await frames2();
    const rect = dialog.getBoundingClientRect();
    const viewport = { width: innerWidth, height: innerHeight };
    const fullChartHeight = chart.getBoundingClientRect().height;
    const buttonLabel = button.getAttribute("aria-label");
    const full = dialog.hasAttribute("data-full-size");
    button.click();
    await frames2();
    return { full, fullRect: [rect.left, rect.top, rect.right, rect.bottom],
      viewport, compactChartHeight, fullChartHeight, buttonLabel, restored: !dialog.hasAttribute("data-full-size") };
  });
  assert.deepEqual(fullSize.fullRect, [10, 10, fullSize.viewport.width - 10, fullSize.viewport.height - 10]);
  assert.ok(fullSize.fullChartHeight > fullSize.compactChartHeight);
  assert.equal(fullSize.buttonLabel, "Restore docked dashboard");
  assert.deepEqual([fullSize.full, fullSize.restored], [true, true]);
  await evaluate(({ town }) => {
    const dialog = town.viewer.el.querySelector(".ccity-dashboard"), size = dialog.querySelector(".ccity-dashboard-size");
    size.click();
    size.focus();
  });
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  assert.deepEqual(await evaluate(({ town }) => {
    const dialog = town.viewer.el.querySelector(".ccity-dashboard");
    return [dialog.open, dialog.hasAttribute("data-full-size"), dialog.querySelector(".ccity-dashboard-size") === document.activeElement];
  }), [true, false, true]);
  const toggled = await evaluate(async ({ town, frames2, location }) => {
    const dialog = town.viewer.el.querySelector(".ccity-dashboard"), toggle = dialog.querySelector('[data-control="dashboards.toggle"]');
    const expandedWidth = dialog.getBoundingClientRect().width;
    toggle.click();
    await frames2();
    const collapsed = { expanded: toggle.getAttribute("aria-expanded"), open: dialog.open, modal: dialog.matches(":modal"),
      cards: [...dialog.querySelectorAll(".ccity-dashboard-card")].filter(card => card.offsetParent).length,
      narrower: dialog.getBoundingClientRect().width < expandedWidth, height: dialog.getBoundingClientRect().height,
      url: new URL(location.href).searchParams.get("dashboardCollapsed") };
    toggle.click();
    await frames2();
    toggle.focus();
    return { collapsed, expanded: toggle.getAttribute("aria-expanded"),
      cards: [...dialog.querySelectorAll(".ccity-dashboard-card")].filter(card => card.offsetParent).length,
      url: new URL(location.href).searchParams.get("dashboardCollapsed") };
  });
  assert.deepEqual([toggled.collapsed.expanded, toggled.collapsed.open, toggled.collapsed.modal, toggled.collapsed.cards,
    toggled.collapsed.narrower, toggled.collapsed.url], ["false", true, false, 0, true, "1"]);
  assert.ok(toggled.collapsed.height < 48);
  assert.deepEqual([toggled.expanded, toggled.cards > 0, toggled.url], ["true", true, null]);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  assert.deepEqual(await evaluate(({ frames2, town, location }) => frames2().then(() => [town.viewer.el.querySelector(".ccity-dashboard").open,
    new URL(location.href).searchParams.get("dashboard")])), [false, null]);
  await navigate(`?cityTime&config=${encodeURIComponent(config)}&dashboard=community%3Apulse&dashboardCollapsed=1`);
  await evaluate(window => { window.frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
  assert.deepEqual(await evaluate(async ({ town, frames2 }) => {
    const dialog = town.viewer.el.querySelector(".ccity-dashboard");
    for (let i = 0; i < 240 && (!dialog.open || !dialog.querySelector("h2").textContent); i++) await frames2();
    return [dialog.open, dialog.querySelector('[data-control="dashboards.toggle"]').getAttribute("aria-expanded"), dialog.querySelector("h2").textContent];
  }), [true, "false", "Community pulse"]);
});

cityTest("read-only embedded towns allow dashboard filters without protected writes", async ({ evaluate }) => {
  const config = JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8"));
  const result = await evaluate(async ({ document, RepoTown, frames2 }, config) => {
    const box = document.createElement("div");
    box.style.cssText = "width:800px;height:600px";
    document.body.append(box);
    let writes = 0;
    const data = { ...config.data, name: "octo/readonly", host: "https://github.com" };
    const live = { mode: "read", repo: data.name, data, version: 1, labels: [],
      act: async () => { writes++; throw new Error("read only"); }, on: () => () => {}, start() {}, stop() {} };
    const viewer = RepoTown.view(box, null, { live, renderer: "none", sound: false });
    try {
      const handle = viewer.ui.install(config.extensions[0]);
      await handle.ready;
      const before = JSON.stringify(RepoTown.toState(viewer.world.model));
      const button = () => box.querySelector('[data-dashboard="community:overview"]');
      for (let i = 0; i < 240 && !button(); i++) await frames2();
      button().click();
      const dialog = box.querySelector(".ccity-dashboard");
      for (let i = 0; i < 240 && !dialog.querySelector('input[type="text"]'); i++) await frames2();
      const input = dialog.querySelector('input[type="text"]');
      input.value = "draft"; input.dispatchEvent(new Event("change"));
      let dashboard;
      for (let i = 0; i < 240; i++) {
        await frames2();
        dashboard = await RepoTown.query(viewer.debugId, { what: "dashboard", ref: "community:overview" });
        if (dashboard.variables.state === "draft") break;
      }
      const snapshot = await RepoTown.query(viewer.debugId, { what: "dashboardSnapshot", ref: "community:overview" });
      const save = await viewer.planetariums.save(config.extensions[0], "Not allowed").then(() => "saved", error => error.message);
      return { readOnly: viewer.world.live, state: snapshot.variables.state, count: snapshot.results[0].rows[0].value,
        unchanged: before === JSON.stringify(RepoTown.toState(viewer.world.model)), writes, save };
    } finally { viewer.destroy(); box.remove(); }
  }, config);
  assert.deepEqual(result, { readOnly: true, state: "draft", count: 2, unchanged: true, writes: 0,
    save: "Cannot save a Planetarium in this town." });
});

cityTest("dashboard Planetariums reconcile a pending revert and preserve history on failed saves", async ({ evaluate, navigate }) => {
  const tile = { id: "north", name: "North", contributes: [
    { id: "count", point: "metrics", view: { query: "SELECT COUNT(*) AS value FROM pulls", interval: 1, capacity: 16 } },
  ] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data: { name: "local/sky", planetariums: [tile] } }))}`);
  const result = await evaluate(async ({ town, RepoTown }) => {
    const v = town.viewer, query = what => RepoTown.query(v.debugId, { what, ref: "north:count" });
    await v.planetariums.ready;
    await query("dashboardMetrics");
    const state = RepoTown.toState(v.world.model), changed = structuredClone(state);
    changed.planetariums[0].contributes[0].view.interval = 5;
    v.update(changed);
    v.update(state);
    await v.planetariums.sync();
    const interval = v.planetariums.manifest("north").contributes[0].view.interval;
    let before;
    for (let i = 0; i < 5 && !before?.samples.length; i++) {
      RepoTown.advanceTime(v.debugId, { wall: 3 });
      before = await query("dashboardHistory");
    }
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => { throw new Error("Storage full"); };
    let error;
    try { await v.planetariums.save(changed.planetariums[0], "Change sampling"); }
    catch (failure) { error = failure.message; }
    finally { IDBObjectStore.prototype.put = put; }
    return { interval, error, before, after: await query("dashboardHistory"), metrics: (await query("dashboardMetrics")).metrics };
  });
  assert.equal(result.interval, 1);
  assert.match(result.error, /Storage full/);
  assert.ok(result.before.samples.length);
  assert.deepEqual(result.after, result.before);
  assert.equal(result.metrics[0].interval, 1);
});

cityTest("town load installs embedded Planetariums without Clover and follows tile changes", async ({ evaluate, navigate }) => {
  const planetariums = ["north", "south"].map(id => ({ id, name: `${id} dome`, contributes: [
    { id, point: "picker.views", view: { heading: `${id} issues`, filter: { kind: "issue" } } },
  ] }));
  await navigate(`?config=${encodeURIComponent(JSON.stringify({ data: { name: "local/sky", planetariums }, game: { features: { clover: false } } }))}`);
  assert.deepEqual(await evaluate(async ({ town, RepoTown, document }) => {
    const v = town.viewer;
    await v.ui.ready;
    const headings = () => v.ui.savedSearches.filter(({search}) => ["north", "south"].includes(search.id)).map(({search}) => search.heading);
    const before = headings();
    const state = RepoTown.toState(v.world.model);
    const lot = v.layout.lots.get("north");
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => { throw new Error("Storage full"); };
    const revision = structuredClone(state.planetariums[0]);
    revision.contributes[0].view.heading = "Not saved";
    let failure;
    try { await v.planetariums.save(revision, "New summary"); }
    catch (error) { failure = error.message; }
    finally { IDBObjectStore.prototype.put = put; }
    const restored = headings();
    const original = v.model.byId.get("north").contributes[0].view.heading;
    v.inspect("north");
    state.planetariums.pop();
    state.planetariums[0].contributes[0].view.heading = "Updated";
    v.update(state);
    const after = headings();
    return [!!document.querySelector(".clover-toggle"), before, failure, restored, original, after, !!lot, v.layout.lots.has("south"),
      document.querySelector(".ccity-details pre").textContent.includes("Updated")];
  }), [false, ["north issues", "south issues"], "Could not save the Planetarium: Storage full",
    ["north issues", "south issues"], "north issues", ["Updated"], true, false, true]);
});

cityTest("goal widgets bind outside campaigns and follow host command and extension lifetimes", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town }) => {
    const v = town.viewer;
    const manifest = { version: 1, id: "lesson.queue", contributes: [{
      id: "review", point: "hud.widgets", widget: {
        type: "goal", label: "Review <b>work</b>", value: { template: "{running} running" },
        title: "Check the queue", avatar: "ducky", command: "goal"
      }
    }] };
    const ext = v.ui.install(manifest);
    await v.ui.ready;
    const card = v.el.querySelector(".ccity-goal");
    const before = [card.querySelector("h2").innerText, card.querySelector("p").innerText,
      /^\d+ running$/.test(card.querySelector("small").innerText), !!card.querySelector("button")];
    let clicks = 0;
    v.setCommand("goal", { label: "Review", run: () => clicks++ });
    card.querySelector("button").click();
    v.setCommand("goal", null);
    const removed = !card.querySelector("button");
    ext.reload(manifest);
    await v.ui.ready;
    const count = v.el.querySelectorAll(".ccity-goal").length;
    ext.dispose();
    return [...before, clicks, removed, count, !!v.el.querySelector(".ccity-goal")];
  }), ["Review <b>work</b>", "Check the queue", true, false, 1, true, 1, false]);
});

cityTest("goal navigation has a full-width button-sized target in both themes", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, citySim, frames2, document }) => {
    const v = town.viewer;
    const ext = v.ui.install({ version: 1, id: "lesson.next", contributes: [{
      id: "next", point: "hud.widgets", widget: { type: "goal", label: "Done", command: "goal" }
    }] });
    await v.ui.ready;
    v.setCommand("goal", { complete: true, label: "Next: another level →", href: "?level=next" });
    const card = v.el.querySelector(".ccity-goal"), link = card.querySelector("a");
    const results = [];
    for (const skin of ["night", "daylight"]) {
      citySim.skin(skin);
      await frames2();
      const rect = link.getBoundingClientRect(), parent = card.getBoundingClientRect(), style = getComputedStyle(link);
      link.focus();
      results.push([link.getAttribute("href"), rect.width >= parent.width - 22, rect.height >= 32,
        style.borderTopStyle !== "none", style.textDecorationLine, document.activeElement === link,
        document.elementFromPoint(rect.right - 4, rect.top + rect.height / 2) === link]);
    }
    citySim.skin("night");
    ext.dispose();
    return results;
  });
  assert.deepEqual(result, Array(2).fill(["?level=next", true, true, true, "none", true, true]));
});

cityTest("GitHub notifications quietly seed, alert on new revisions and clear only locally", async ({ evaluate }) => {
  assert.equal(await evaluate(({ document }) => !!document.querySelector(".ccity-bell")), false);
  const result = await evaluate(async ({ document, RepoTown }) => {
    const box = document.createElement("div"); document.body.append(box);
    const issue = { id: "issue-1", number: 1, title: "Fix the parser" };
    const item = { id: "7", target: issue.id, title: "<img> Parser", updated: "2026-01-01T00:00:00Z", reason: "mention" };
    const feed = { items: [item], unavailable: false }, requests = [];
    const client = RepoTown.live({ token: "t".repeat(32), fetch: async (_url, init) => {
      requests.push(init.method || "GET");
      return Response.json({ mode: "read", repo: "octo/repo", version: 1, notifications: feed,
        data: { name: "octo/repo", issues: [issue] } });
    } });
    await client.refresh();
    const v = RepoTown.view(box, null, { live: client, active: false, renderer: "none", sound: false });
    await v.ui.ready;
    const find = s => box.querySelector(s), bell = find(".ccity-bell"), panel = find(".ccity-notifications");
    const out = [bell.textContent, panel.hidden];
    bell.click();
    out.push(find(".ccity-notice strong").textContent, !panel.querySelector("img"));
    find(".ccity-notice > button:last-child").click();
    await client.refresh();
    out.push(panel.innerText.includes("No new notifications"), bell.textContent);
    panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    out.push(panel.hidden, document.activeElement === bell);
    item.updated = "2026-01-02T00:00:00Z";
    await client.refresh();
    out.push(!panel.hidden, !panel.querySelector("header"), bell.textContent);
    find(".ccity-notice-open").click();
    out.push(find(".ccity-details").open, panel.hidden);
    find(".ccity-details").close();
    feed.items.push({ ...item, id: "8", target: null });
    await client.refresh();
    bell.click();
    out.push(panel.querySelectorAll("article").length);
    panel.querySelector("header button").click();
    out.push(bell.textContent, requests.every(method => method === "GET"));
    v.destroy(); box.remove();
    return out;
  });
  assert.deepEqual(result, ["1", true, "<img> Parser", true, true, "", true, true, true, true, "1", true, true, 2, "", true]);
});

cityTest("notification recipes preview locally and filter future alerts only after Apply", async ({ evaluate }) => {
  await evaluate(async window => {
    const box = window.document.createElement("div"); window.document.body.append(box);
    const thread = { id: "1", type: "Issue", title: "Update parser", reason: "subscribed", updated: new Date().toISOString() };
    window.inbox = { items: [thread, { ...thread, id: "2", reason: "mention" },
      { ...thread, id: "3", type: "PullRequest" }, { ...thread, id: "4", title: "Fix tests" }], unavailable: false };
    window.live = window.RepoTown.live({ token: "t".repeat(32), fetch: async () => Response.json({
      mode: "read", repo: "octo/repo", version: 1, data: { name: "octo/repo" }, notifications: window.inbox,
    }) });
    await window.live.refresh();
    // Drive refreshes explicitly so a mount-time poll cannot coalesce with a fixture update.
    window.mountInbox = () => window.RepoTown.view(box, null, { live: window.live, active: false, renderer: "none", sound: false });
    window.v = window.mountInbox();
    await window.v.ui.ready;
    window.q = selector => box.querySelector(selector);
    window.click = label => [...box.querySelectorAll("dialog[open] button")].find(b => b.textContent === label).click();
    window.recipe = label => ({ version: 1, id: "sample.inbox", contributes: [
      { id: "updates", point: "notifications.filters", view: { label, types: ["Issue"], reasons: ["subscribed"], titleContains: "PARSER" } }
    ] });
    window.ext = window.v.ui.install(window.recipe("Updates"));
    window.q(".ccity-bell").click();
    window.q(".ccity-notice-edit").click();
    window.click("Updates");
  });
  assert.deepEqual(await evaluate(({ q }) => [q("dialog[open] [role=status]").textContent, q(".ccity-bell").textContent]),
    ["Would hide 1 of 4 notifications", "4"]);
  assert.deepEqual(await evaluate(({ ext, recipe, click, q }) => {
    ext.reload(recipe("Reloaded")); click("Reloaded"); click("Mentions"); ext.dispose();
    return [q("dialog[open]").textContent.includes("Reloaded"), q("dialog[open] [role=status]").textContent];
  }),
    [false, "Would hide 2 of 4 notifications"]);
  assert.equal(await evaluate(({ click, q }) => { click("Cancel"); return q(".ccity-bell").textContent; }), "4");
  assert.equal(await evaluate(({ q, click }) => {
    q(".ccity-notice-edit").click(); click("Watched issues");
    const input = q("dialog[open] input"); input.value = "PARSER"; input.dispatchEvent(new Event("input"));
    click("Apply filter"); return q(".ccity-bell").textContent;
  }), "3");
  assert.deepEqual(await evaluate(async window => {
    window.v.destroy(); window.v = window.mountInbox(); await window.v.ui.ready;
    window.inbox.items.unshift({ ...window.inbox.items[0], id: "5" });
    await window.live.refresh();
    return [window.q(".ccity-bell").textContent, window.q(".ccity-notifications").hidden, window.q(".ccity-notice-status").textContent];
  }), ["3", true, ""]);
  assert.equal(await evaluate(({ q, click }) => {
    q(".ccity-bell").click(); q(".ccity-notice-edit").click();
    click("Reset"); click("Apply filter"); return q(".ccity-bell").textContent;
  }), "5");
  await evaluate(({ v }) => v.destroy());
});

cityTest("Ticker extensions render events; the bundled HUD has no default ticker", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, Worker, RepoTown }) => {
    const v = town.viewer, messages = [], post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(...args) { messages.push(JSON.stringify(args[0])); return post.apply(this, args); };
    try {
      const read = el => [el.querySelector("b")?.textContent ?? "", el.lastChild.textContent];
      const update = async events => {
        v.update({ name: "sample/clock", host: false, events });
        await v.ui.ready;
      };
      await update([{ text: "Older event" }, { text: "Private event <b>text</b>", time: "12:10" }]);
      const noDefault = !v.el.querySelector(".ccity-ticker");
      const manifest = label => ({ version: 1, id: "sample.ticker", contributes: [{
        id: "activity", point: "hud.widgets", widget: {
          type: "ticker", label, value: { template: "{eventText} at {eventTime}" },
          visible: { field: "eventTime" }
        }
      }] });
      const ext = v.ui.install(manifest("Activity"));
      await v.ui.ready;
      const nodes = [...v.el.querySelectorAll(".ccity-foot > .ccity-ticker")];
      const ticker = nodes[0], configured = read(ticker);
      ext.reload(manifest("Updates"));
      await v.ui.ready;
      const updatedTicker = v.el.querySelector(".ccity-ticker");
      const reloaded = read(updatedTicker);
      const safe = updatedTicker.querySelectorAll("b").length === 1 && updatedTicker.querySelector("b").textContent === "Updates" &&
        updatedTicker.lastChild.textContent === "Private event <b>text</b> at 12:10";
      await update([{ text: "Untimed event" }]);
      const hidden = !v.el.querySelector(".ccity-ticker");
      ext.dispose();
      await v.ui.ready;
      await update([]);
      const empty = !v.el.querySelector(".ccity-ticker");
      await update([{ text: "Back again", time: "12:11" }]);
      const absentAfterDisposal = !v.el.querySelector(".ccity-ticker");
      const defaultContribution = RepoTown.query("town", { what: "ui", match: "advisor" }).contributions.items
        .some(c => c.id === "advisor");
      return { noDefault, configured, reloaded, safe, hidden, empty, absentAfterDisposal,
        defaultContribution,
        private: !messages.some(m => /Private event|12:10|Untimed event|Back again|12:11/.test(m)) };
    } finally { Worker.prototype.postMessage = post; }
  });
  assert.deepEqual(result, {
    noDefault: true,
    configured: ["Activity", "Private event <b>text</b> at 12:10"],
    reloaded: ["Updates", "Private event <b>text</b> at 12:10"], safe: true,
    hidden: true, empty: true, absentAfterDisposal: true, defaultContribution: false, private: true,
  });
});

cityTest("HUD numbers animate only changed readings, independently of economy coins", async ({ evaluate, send }) => {
  const update = async ({ town, RepoTown }) => {
    const v = town.viewer;
    const numbers = ["aic", "operational-value", "issue-opened"].map(icon =>
      v.el.querySelector(`[data-counter-icon="${icon}"] b`));
    const before = numbers.map(node => node.textContent);
    v.world.dispatch("aw-docs");
    RepoTown.advanceTime("town", { game: 8 });
    await v.ui.ready;
    return numbers.map((node, i) => [node.textContent !== before[i], node.getAnimations({ subtree: true }).length]);
  };
  assert.deepEqual(await evaluate(update), [[true, 0], [true, 0], [false, 0]]);
  await send("Emulation.setEmulatedMedia", { features: [] });
  assert.deepEqual(await evaluate(update), [[true, 1], [true, 1], [false, 0]]);
  assert.deepEqual(await evaluate(async ({ town }) => {
    const v = town.viewer;
    const readings = [];
    for (const count of [1, 5]) {
      v.update({ name: "sample/issues", issues: Array.from({ length: count }, (_, i) => ({ id: `i-${i}`, title: `Issue ${i}` })) });
      await v.ui.ready;
      const label = v.el.querySelector('[data-counter-icon="issue-opened"] b');
      const reel = label.querySelector(".ccity-reel");
      const [cycle] = reel.getAnimations({ subtree: true });
      cycle.pause();
      const frames = cycle.effect.getKeyframes();
      readings.push([label.textContent, frames.map(frame => {
        cycle.currentTime = frame.computedOffset * (cycle.effect.getTiming().duration - 1);
        return getComputedStyle(reel, "::before").content;
      })]);
    }
    return readings;
  }), [["1", ['"9"', '"8"', '"7"', '"6"', '"5"', '"4"', '"3"', '"2"', '"1"']], ["5", ['"1"', '"2"', '"3"', '"4"', '"5"']]]);
});

cityTest("read-only trend counters record distinct values and describe their accessible chart", async ({ evaluate }) => {
  const result = await evaluate(async ({ town }) => {
    const v = town.viewer;
    const update = async count => {
      v.update({ name: "sample/trend", issues: Array.from({ length: count }, (_, i) => ({ id: "issue-" + i, title: "Issue " + i })) });
      await v.ui.ready;
    };
    await update(0);
    const ext = v.ui.install({ version: 1, id: "sample.trends", contributes: [{
      id: "issue-trend", point: "hud.widgets", widget: {
        type: "counter", label: "Trend issues", value: { field: "openIssues" }, trend: { samples: 4 }
      }
    }] });
    await v.ui.ready;
    await update(1);
    await update(3);
    await update(2);
    const root = [...v.el.querySelectorAll(".ccity-trend")].find(el => el.textContent.includes("Trend issues"));
    const control = root.querySelector(".ccity-chip"), tip = root.querySelector('[role="tooltip"]');
    const id = control.getAttribute("aria-describedby");
    const chart = tip.querySelector(".ccity-ui-history");
    const chartHeight = getComputedStyle(chart).height;
    const accessibleChart = tip.querySelector('[role="img"]').getAttribute("aria-label");
    const role = control.getAttribute("role"), name = control.getAttribute("aria-label"), tabIndex = control.tabIndex;
    ext.dispose();
    return { value: control.querySelector("b").textContent, samples: chart.children.length,
      chartHeight, chartLabel: accessibleChart, described: id === tip.id, role, name, tabIndex };
  });
  assert.deepEqual(result, {
    value: "2", samples: 4, chartLabel: "Trend issues trend: 0, 1, 3, 2",
    chartHeight: "42px",
    described: true, role: "group", name: "2 Trend issues", tabIndex: -1,
  });
});

cityTest("activity widgets fill contribution cells per bucket from counter increases", async ({ evaluate }) => {
  const result = await evaluate(async ({ town }) => {
    const v = town.viewer;
    const update = async (open, closed) => {
      v.update({ name: "sample/activity", issues: [
        ...Array.from({ length: open }, (_, i) => ({ id: "open-" + i, title: "Open " + i })),
        ...Array.from({ length: closed }, (_, i) => ({ id: "closed-" + i, title: "Closed " + i, state: "closed" })),
      ] });
      await v.ui.ready;
    };
    await update(1, 0);
    const ext = v.ui.install({ version: 1, id: "sample.activity", contributes: [{
      id: "opened", point: "hud.widgets", widget: {
        type: "activity", label: "Issues opened", value: { field: "openIssues" },
        activity: { bucket: { template: "Wave {closedIssues}" }, cells: 6, rows: 3 },
      },
    }] });
    await v.ui.ready;
    await update(3, 0);
    await update(4, 0);
    await update(2, 1);
    await update(5, 1);
    const chip = v.el.querySelector(".ccity-ui-activity"), grid = chip.querySelector('.ccity-activity[role="img"]');
    const cells = [...grid.children].map(cell => [cell.dataset.level, cell.title]);
    const rows = getComputedStyle(grid).gridTemplateRows.split(" ").length;
    const [empty, full] = [grid.children[0], grid.children[4]].map(cell => getComputedStyle(cell).backgroundColor);
    const label = grid.getAttribute("aria-label"), text = chip.textContent;
    ext.dispose();
    return { cells, label, text, rows, distinct: empty !== full, removed: !v.el.querySelector(".ccity-ui-activity") };
  });
  assert.deepEqual(result, {
    cells: [["0", "No reading"], ["0", "No reading"], ["0", "No reading"], ["0", "No reading"], ["4", "Wave 0: 3"], ["4", "Wave 1: 3"]],
    label: "Issues opened: 3 in Wave 1; busiest 3 across 2 recent cells", text: "Issues opened", rows: 3, distinct: true, removed: true,
  });
});

cityTest("activity dashboard panels draw a labeled contribution graph with a legend", async ({ evaluate, navigate }) => {
  const config = JSON.stringify(JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8")));
  await navigate(`?cityTime&config=${encodeURIComponent(config)}&dashboard=community%3Aoverview`);
  const panel = await evaluate(async ({ town, RepoTown }) => {
    const dialog = town.viewer.el.querySelector(".ccity-dashboard");
    const graph = () => dialog.querySelector('[data-panel="merges"] .ccity-activity[role="img"]');
    for (let i = 0; i < 240 && !graph(); i++) await new Promise(requestAnimationFrame);
    RepoTown.advanceTime(town.viewer.debugId, { game: 600 });
    for (let i = 0; i < 600 && graph().childElementCount < 11; i++) await new Promise(requestAnimationFrame);
    const card = dialog.querySelector('[data-panel="merges"]'), grid = card.querySelector('.ccity-activity[role="img"]');
    const cell = grid.firstElementChild.getBoundingClientRect();
    return { kind: card.dataset.kind, cells: grid.childElementCount, size: [Math.round(cell.width), Math.round(cell.height)],
      fits: grid.getBoundingClientRect().right <= card.getBoundingClientRect().right,
      label: grid.getAttribute("aria-label"), legend: card.querySelector(".ccity-activity-legend").textContent,
      swatches: card.querySelectorAll(".ccity-activity-legend i").length };
  });
  assert.equal(panel.kind, "activity");
  assert.equal(panel.cells, 11, "one cell per simulated minute across the first ten minutes");
  assert.deepEqual(panel.size, [9, 9]);
  assert.ok(panel.fits, "the docked graph fits its card");
  assert.match(panel.label, /^Activity from Day 1 00:00 to Day 1 00:10 in 1 minute cells\. /);
  assert.equal(panel.legend, "LessMore");
  assert.equal(panel.swatches, 5);
});

cityTest("calendar activity displays labeled UTC days in a keyboard-accessible month grid", async ({ evaluate, navigate }) => {
  const config = JSON.parse(await readFile(new URL("../public/examples/community-dashboard.json", import.meta.url), "utf8"));
  const panel = config.extensions[0].contributes.find(row => row.id === "overview").view.panels.find(row => row.id === "merges");
  panel.options = { unit: "merges", aggregate: "increase", layout: "calendar",
    calendar: { startDate: "2026-12-25T16:00:00Z", dayLength: 600 } };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify(config))}&dashboard=community%3Aoverview`);
  const result = await evaluate(async ({ town, RepoTown }) => {
    const card = () => town.viewer.el.querySelector('[data-panel="merges"]');
    for (let i = 0; i < 240 && !card()?.querySelector(".ccity-calendar"); i++) await new Promise(requestAnimationFrame);
    const region = card().querySelector(".ccity-calendar-months");
    region.focus();
    RepoTown.advanceTime(town.viewer.debugId, { game: 600 });
    for (let i = 0; i < 240 && !region.getAttribute("aria-label").includes("2026-12-26"); i++) await new Promise(requestAnimationFrame);
    const table = region.querySelector("table");
    const friday = [...table.querySelectorAll("td")].find(el => el.getAttribute("aria-label")?.startsWith("2026-12-25"));
    return { caption: table.caption.textContent, headings: [...table.querySelectorAll("th")].map(el => el.textContent),
      range: region.getAttribute("aria-label"),
      friday: friday?.getAttribute("aria-label"), weekday: friday && [...friday.parentElement.children].indexOf(friday),
      summary: card().textContent, focused: region === region.ownerDocument.activeElement };
  });
  assert.equal(result.caption, "December 2026 UTC");
  assert.match(result.range, /2026-12-25 to 2026-12-26 UTC/);
  assert.deepEqual(result.headings, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  assert.equal(result.weekday, 4);
  assert.match(result.friday, /^2026-12-25 UTC: \d+ merges \(partial day\)$/);
  assert.match(result.summary, /\* partial day/);
  assert.ok(result.focused);
});

cityTest("islands sharing a canvas resolve tile overrides per viewer, even with identical entity IDs", async ({ evaluate }) => {
  const counts = await evaluate(({ town, RepoTown, document }) => {
    town.destroy();
    const viewers = [];
    const data = name => ({ ...RepoTown.emptyCity(name), issues: [{ id: "same", state: "open", title: "An issue" }] });
    const map = RepoTown.mount(document.querySelector("main"), { data: data("octo/home"),
      game: RepoTown.defineGame({ maxRepos: 2 }), islands: "map", neighbors: [{ data: data("octo/away") }],
      onReady: viewer => viewers.push(viewer) });
    try {
      const home = map.viewer, away = viewers.find(v => v !== home);
      const count = () => { home.snapshot(); return home.stats().triangles; };
      const extension = { version: 1, id: "alternate", contributes: [
        { id: "plot", point: "city.tiles", view: { kind: "issue", ref: "same", draws: [
          { mode: "LINES", vertices: [0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 0] },
        ] } },
      ] };
      const original = count(), neighbor = away.ui.install(extension);
      const one = count(), local = home.ui.install(extension);
      const both = count();
      neighbor.dispose();
      const other = count();
      local.dispose();
      return { original, one, both, other, restored: count() };
    } finally { map.destroy(); }
  });
  assert.ok(counts.original > counts.one && counts.one > counts.both);
  assert.equal(counts.one, counts.other);
  assert.equal(counts.original, counts.restored);
});

cityTest("startup scenery geometry applies inside open and park tiles until the whole lot is replaced", async ({ evaluate, navigate }) => {
  const draws = [{ mode: "LINES", tone: "accent", vertices: [
    0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0,
    0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 0,
  ] }];
  const config = { extensions: [{ version: 1, id: "grove", contributes: [
    { id: "fill", point: "lots", lot: { district: "open", scenes: ["trees"] } },
    { id: "trees", point: "city.tiles", view: { kind: "trees", draws } },
  ] }] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify(config))}`);
  const result = await evaluate(async ({ RepoTown, town }, draws) => {
    await town.viewer.ui.ready;
    const sample = kind => {
      const { triangles, lines } = RepoTown.query("town", { what: "tile", kind });
      return [triangles, lines];
    };
    const original = town.viewer.snapshot();
    const handle = town.viewer.ui.install({ version: 1, id: "bare", contributes: [
      { id: "lot", point: "city.tiles", view: { kind: "open", draws } },
    ] });
    const replaced = sample("open"), changed = original !== town.viewer.snapshot();
    handle.dispose();
    return { replaced, changed, open: sample("open"), park: sample("park"), restored: original === town.viewer.snapshot() };
  }, draws);
  assert.deepEqual(result, { replaced: [0, 1], changed: true, open: [2, 1], park: [2, 1], restored: true });
});

cityTest("tile explorer browses installed tiles and Clover opens a filtered catalog", async ({ evaluate }) => {
  const result = await evaluate(({ town, document }) => {
    const v = town.viewer;
    v.browseActions();
    v.el.querySelector('[data-control="tileExplorer"]').click();
    const dialog = v.el.querySelector(".ccity-tile-explorer");
    const filter = dialog.querySelector("input"), list = dialog.querySelector('[aria-label="Tile"]');
    const states = dialog.querySelector('[aria-label="Tile state"]');
    const kinds = [...list.options].map(option => option.value);
    const failures = [];
    for (const kind of kinds) {
      list.value = kind;
      list.dispatchEvent(new Event("change"));
      for (const state of [...states.options].map(option => option.value).concat(states.options.length ? [] : [""])) {
        states.value = state;
        states.dispatchEvent(new Event("change"));
        if (dialog.querySelector('[role="status"]').textContent.includes("Preview unavailable")) failures.push(`${kind}:${state}`);
      }
    }
    list.value = "pull";
    list.dispatchEvent(new Event("change"));
    const pullStates = [...states.options].map(option => option.value);
    states.value = pullStates.at(-1);
    states.dispatchEvent(new Event("change"));
    const statePreview = dialog.querySelector("img").alt;
    filter.value = "no such tile";
    filter.dispatchEvent(new Event("input"));
    const empty = dialog.querySelector('[role="status"]').textContent;
    dialog.close();
    v.el.querySelector(".clover-toggle").click();
    const input = v.el.querySelector(".clover-line input");
    input.value = "/tiles trees";
    input.form.requestSubmit();
    const handle = v.ui.install({ version: 1, id: "explorer.test", contributes: [{
      id: "trees", point: "city.tiles", view: { kind: "trees", draws: [{ mode: "LINES", vertices: [
        0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 0,
      ] }] },
    }] });
    const installed = dialog.querySelector('[role="status"]').textContent;
    handle.dispose();
    const restored = dialog.querySelector('[role="status"]').textContent;
    return { kinds, failures, pullStates, statePreview, empty, open: dialog.open,
      filtered: [...list.options].map(option => option.value), selected: list.value,
      chatPreview: dialog.querySelector("img").alt, focused: document.activeElement === filter, installed, restored };
  });
  assert.ok(result.kinds.includes("hall") && result.kinds.includes("trees") && result.kinds.includes("water"));
  assert.deepEqual(result.failures, []);
  assert.ok(result.pullStates.length > 1);
  assert.ok(result.statePreview.includes(result.pullStates.at(-1)));
  assert.equal(result.empty, "No matching tiles.");
  assert.equal(result.open, true);
  assert.deepEqual(result.filtered, ["trees"]);
  assert.equal(result.selected, "trees");
  assert.match(result.chatPreview, /trees/);
  assert.equal(result.focused, true);
  assert.match(result.installed, /explorer\.test:trees/);
  assert.match(result.restored, /repotown\.tiles:trees/);
});

cityTest("tile explorer downloads the selected tile and state as a multicolor 3MF", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, URL, HTMLAnchorElement, DecompressionStream, Response }) => {
    const v = town.viewer;
    v.exploreTiles();
    const dialog = v.el.querySelector(".ccity-tile-explorer");
    const filter = dialog.querySelector("input"), list = dialog.querySelector('[aria-label="Tile"]');
    const states = dialog.querySelector('[aria-label="Tile state"]');
    const button = [...dialog.querySelectorAll("button")].find(el => el.textContent.includes("3MF"));
    const status = dialog.querySelector('[aria-label="Download status"]');
    const createObjectURL = URL.createObjectURL, click = HTMLAnchorElement.prototype.click;
    let blob, filename;
    URL.createObjectURL = file => { blob = file; return createObjectURL.call(URL, file); };
    HTMLAnchorElement.prototype.click = function() { filename = this.download; };
    const change = (el, value) => { el.value = value; el.dispatchEvent(new Event("change")); };
    async function unzip(file) {
      const data = new DataView(await file.arrayBuffer()), entries = {};
      for (let pos = 0; data.getUint32(pos, true) === 0x04034b50;) {
        const start = pos + 30 + data.getUint16(pos + 26, true), end = start + data.getUint32(pos + 18, true);
        const name = new TextDecoder().decode(new Uint8Array(data.buffer, pos + 30, data.getUint16(pos + 26, true)));
        entries[name] = await new Response(new Blob([new Uint8Array(data.buffer, start, end - start)]).stream()
          .pipeThrough(new DecompressionStream("deflate-raw"))).text();
        pos = end;
      }
      return entries;
    }
    async function download() {
      blob = filename = null;
      button.click();
      for (let i = 0; i < 500 && !status.textContent; i++) await new Promise(resolve => setTimeout(resolve, 5));
      if (!blob) return { error: status.textContent || "timed out" };
      const parts = await unzip(blob), model = parts["3D/3dmodel.model"];
      const palette = [...model.matchAll(/<m:color color="(#[0-9A-F]{8})"/g)].map(m => m[1]);
      const points = [...model.matchAll(/<vertex x="(.+?)" y="(.+?)" z="(.+?)"/g)].map(m => m.slice(1).map(Number));
      const edges = new Set(), used = new Set(), max = [0, 0, 0];
      let volume = 0, duplicates = 0;
      for (const m of model.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)" pid="1" p1="(\d+)" p2="\4" p3="\4"/g)) {
        const ids = m.slice(1, 4).map(Number), [p, q, r] = ids.map(id => points[id]);
        used.add(Number(m[4]));
        ids.forEach((id, i) => {
          const edge = `${id}>${ids[(i + 1) % 3]}`;
          if (edges.has(edge)) duplicates++;
          edges.add(edge);
        });
        volume += (p[0] * (q[1] * r[2] - q[2] * r[1]) + p[1] * (q[2] * r[0] - q[0] * r[2]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
      }
      for (const p of points) p.forEach((n, i) => { max[i] = Math.max(max[i], n); });
      const closed = !duplicates && [...edges].every(edge => edges.has(edge.split(">").reverse().join(">")));
      const colored = edges.size === 3 * model.split("<triangle ").slice(1).length;
      const top = points.filter(p => p[2] === max[2]);
      const tip = [0, 1].map(i => Math.max(...top.map(p => p[i])) - Math.min(...top.map(p => p[i])));
      const settings = JSON.parse(parts["Metadata/project_settings.config"]);
      return { filename, settings, palette, used: [...used].sort(), closed, colored, max, volume, tip };
    }
    try {
      const files = {};
      for (const kind of [...list.options].map(option => option.value)) {
        change(list, kind);
        for (const state of states.options.length ? [...states.options].map(option => option.value) : [""]) {
          if (state) change(states, state);
          files[state ? `${kind}-${state}` : kind] = await download();
        }
      }
      change(list, "trees");
      const cleared = status.textContent;
      const handle = v.ui.install({ version: 1, id: "print.test", contributes: [{ id: "trees", point: "city.tiles", view: {
        kind: "trees", draws: [{ mode: "TRIANGLES", vertices: [
          [-0.5, -0.5], [0.5, -0.5], [0, 0.5],
        ].flatMap(([x, z]) => [x, 1, z, 0, 1, 0, 1, 0, 0, 1, 0]) }] } }] });
      const custom = await download();
      handle.reload({ version: 1, id: "print.test", contributes: [{ id: "trees", point: "city.tiles", view: {
        kind: "trees", draws: [{ mode: "TRIANGLES", vertices: [
          [-0.02, -0.02], [0.02, -0.02], [0.02, 0.02], [-0.02, -0.02], [0.02, 0.02], [-0.02, 0.02],
        ].flatMap(([x, z]) => [x, 1, z, 0, 1, 0, 1, 0, 0, 1, 0]) }] } }] });
      const mast = await download();
      handle.dispose();
      blob = null;
      button.click();
      change(list, "water");
      await new Promise(resolve => setTimeout(resolve, 500));
      const stale = [blob, status.textContent];
      filter.value = "no such tile";
      filter.dispatchEvent(new Event("input"));
      return { files, cleared, custom, mast, stale, disabled: button.disabled };
    } finally {
      URL.createObjectURL = createObjectURL;
      HTMLAnchorElement.prototype.click = click;
    }
  });
  for (const [name, file] of Object.entries(result.files)) {
    assert.ok(file.closed && file.colored && file.volume > 0, `${name}: ${JSON.stringify(file)}`);
    assert.ok(file.palette.length <= 4, `${name}: ${file.palette}`);
    assert.deepEqual(file.used, file.palette.map((_, i) => i), `${name} uses every filament it asks for`);
    assert.equal(file.filename, `repotown-${name}.3mf`);
    assert.deepEqual(file.settings.filament_colour, file.palette.map(color => color.slice(0, 7)), name);
    assert.equal(file.settings.enable_prime_tower, file.palette.length > 1 ? "1" : "0", name);
  }
  const { files } = result;
  assert.deepEqual(files.trees.max.slice(0, 2), [7.8, 7.8]);
  assert.deepEqual(files.water.max.slice(0, 2), [15.8, 15.8]);
  assert.equal(files.trees.palette.length, 2, "dark foliage stays distinct from dark ground");
  assert.ok(files["hall-success"].palette.length > 1);
  assert.notDeepEqual(files["issue-open"].palette, files["issue-closed"].palette);
  assert.notEqual(files["feature-planned"].volume, files["feature-shipped"].volume);
  assert.equal(result.custom.palette.at(-1), "#FF0000FF");
  assert.ok(result.mast.closed && Math.min(...result.mast.tip) >= 0.7, `a mast is wide enough to print: ${result.mast.tip}`);
  assert.equal(result.cleared, "");
  assert.deepEqual(result.stale, [null, ""]);
  assert.equal(result.disabled, true);
});

cityTest("lot themes stack by field and restore the city and minimap on disposal", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer;
    v.minimap(true);
    await frames2();
    const map = v.el.querySelector(".ccity-minimap-view");
    const capture = () => [v.snapshot(), map.toDataURL()];
    const style = (id, patch) => ({ version: 1, id, contributes: [
      { id: "plots", point: "lots", lot: { district: "issue", ...patch } }
    ] });
    const [city, mini] = capture();
    const color = v.ui.install(style("color", { tone: "agent" }));
    const [purple, tinted] = capture();
    const paving = v.ui.install(style("paving", { pattern: "plain", scenes: ["lawn"] }));
    const [plain, sameTint] = capture();
    paving.reload(style("paving", { pattern: "grid", scenes: ["trees"] }));
    const [grid] = capture();
    let rejected = false;
    try { paving.reload(style("paving", { pattern: "invalid" })); } catch { rejected = true; }
    const retained = capture()[0] === grid;
    paving.dispose();
    const restored = capture()[0] === purple;
    color.dispose();
    const [original, originalMap] = capture();
    return [city !== purple, mini !== tinted, plain !== purple, sameTint === tinted,
      grid !== plain, rejected, retained, restored, city === original, mini === originalMap];
  }), Array(10).fill(true));
});

cityTest("ui diagnostics distinguish hidden, empty, rejected and disposed contributions without opening a picker", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown }) => {
    const v = town.viewer;
    const manifest = state => ({ version: 1, id: "probe", contributes: [
      { id: "list", point: "picker.views", view: { heading: "Private heading", filter: { kind: "pull", state } } },
      { id: "notice", point: "hud.widgets", widget: { type: "badge", value: "Private prompt", visible: { pickerCount: "list", above: 0 } } },
      { id: "places", point: "minimap.layers", layer: { name: "Private layer", picker: "list" } }
    ] });
    v.update({ name: "sample/test", pulls: [] });
    const ext = v.ui.install(manifest("open"));
    v.minimap(true); v.minimapLayer("places");
    const read = async () => {
      await v.ui.ready;
      const before = [v.minimap(), v.minimapLayer(), v.pickingVital(), RepoTown.query("town", "state").frame];
      const data = RepoTown.query("town", { what: "ui", match: "PROBE" });
      const after = [v.minimap(), v.minimapLayer(), v.pickingVital(), RepoTown.query("town", "state").frame];
      if (JSON.stringify(before) !== JSON.stringify(after)) throw Error("query changed viewer");
      return data;
    };
    const empty = await read();
    v.update({ name: "sample/test", pulls: [{ id: "one", title: "Private title", state: "open" }] });
    const updated = await read();
    try { ext.reload(manifest("Private invalid input")); } catch (e) { if (!(e instanceof TypeError)) throw e; }
    const rejected = await read();
    ext.reload(manifest("draft"));
    const reloaded = await read();
    ext.dispose();
    return { empty, updated, rejected, reloaded, disposed: await read() };
  });
  const { empty, updated, rejected, reloaded, disposed } = result;
  assert.doesNotMatch(JSON.stringify(result), /Private|sample\/test/);
  assert.deepEqual(empty.extensions.items, ["probe"]);
  assert.deepEqual(empty.minimap, { open: true, layer: "places", picker: "list", listCount: 0 });
  assert.equal(updated.minimap.listCount, 1);
  assert.deepEqual(empty.contributions.items.map(c => [c.mounted, c.open, c.enabled]),
    [[null, null, null], [false, null, null], [null, null, null]]);
  assert.deepEqual(empty.contributions.items.map(c => [c.id, c.point, c.visible]),
    [["list", "picker.views", null], ["notice", "hud.widgets", false], ["places", "minimap.layers", null]]);
  assert.deepEqual([empty, updated, rejected, reloaded].map(data => [data.pickers.items[0].count, data.contributions.items[1].visible]),
    [[0, false], [1, true], [1, true], [0, false]]);
  assert.deepEqual(rejected.diagnostics.items, [{ id: "probe", contribution: "list", reason: "invalid", path: "extension.contributes[0].view.filter.state" }]);
  assert.deepEqual([disposed.extensions.total, disposed.contributions.total, disposed.pickers.total], [0, 0, 0]);
  assert.notEqual(disposed.minimap.layer, "places");
});

cityTest("ui diagnostics separate mounted roots, visible content and enabled actions", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown }) => {
    const v = town.viewer;
    const update = async issues => {
      v.update({ name: "sample/test", issues });
      await v.ui.ready;
    };
    v.ui.install({ version: 1, id: "probe", contributes: [
      { id: "key", point: "legend.items", item: { markers: [{ tone: "ok" }], value: "Issues", picker: "issues" } },
      { id: "total", point: "hud.widgets", widget: { type: "counter", label: "Issues", picker: "issues" } },
      { id: "info", point: "inspector.sections", widget: { type: "field", label: "Kind", value: { field: "itemKind" } } }
    ] });
    const read = id => {
      const { mounted, visible, open, enabled } = RepoTown.query("town", { what: "ui", match: id, limit: 500 })
        .contributions.items.find(c => c.id === id);
      return [mounted, visible, open, enabled];
    };
    await update([]);
    const legend = v.el.querySelector(".ccity-legend");
    legend.open = false;
    const closed = [read("legend"), read("key"), read("total"), read("info")];
    legend.open = true;
    const empty = read("key");
    await update([{ id: "one", title: "Issue", state: "open" }]);
    const active = [read("key"), read("total")];
    legend.style.display = "none";
    const hidden = read("key");
    v.el.querySelector('.ccity-sr [data-id="one"]').dispatchEvent(new MouseEvent("click", { altKey: true }));
    const inspected = read("info");
    v.el.querySelector(".ccity-details").close();
    const dismissed = read("info");
    await update([]);
    return { closed, empty, active, hidden, inspected, dismissed, inactive: read("total"), picker: v.pickingVital() };
  });
  assert.deepEqual(result, {
    closed: [[true, true, false, true], [true, false, false, false], [true, true, null, false], [false, false, false, null]],
    empty: [true, true, true, false], active: [[true, true, true, true], [true, true, null, true]],
    hidden: [true, false, true, true], inspected: [true, true, true, null], dismissed: [true, false, false, null],
    inactive: [true, true, null, false], picker: null,
  });
});

cityTest("built-in saved searches retain their picker keys and special HUD totals", async ({ evaluate }) => {
  const expected = {
    pulls: ["pr"], blocked: ["pr"], closedIssues: ["closed"],
    issues: ["open"], merged: ["merged"], features: ["feature"], running: ["build"], failing: ["failure"],
    deployments: ["prod"], releases: ["release"], dependencies: ["old", "alert"], memories: ["memory/default"],
    queues: ["queue"], alerts: ["alert"], agentsRunning: ["active"], agentsFailing: ["failed"], outdated: ["old"],
    agents: ["active", "failed"], people: ["visitor"],
  };
  const result = await evaluate(async ({ town }, keys) => {
    const v = town.viewer;
    v.update({ name: "sample/test", issues: [{ id: "open" }, { id: "closed", state: "closed" }],
      pulls: [{ id: "merged", state: "merged" }, { id: "pr" }], features: [{ id: "feature" }],
      runs: [{ id: "build", status: "running" }, { id: "failure", status: "failure" }],
      deployments: [{ id: "prod" }], releases: [{ id: "release", tag: "v1" }],
      dependencies: [{ id: "old", state: "outdated" }, { id: "alert", state: "alert" }],
      memories: [{ id: "memory/default" }], queues: [{ id: "queue", items: [{ id: "1" }, { id: "2" }] }],
      people: [{ id: "visitor", avatar: "mona" }],
      agents: [{ id: "failed", engine: "copilot", status: "failure" }, { id: "active", engine: "copilot", status: "running" }]
    });
    await v.ui.ready;
    const rows = {};
    for (const key of keys) {
      if (v.pickVital(key)) rows[key] = [...v.el.querySelectorAll(".ccity-pick-items button")].map(b => b.dataset.id);
      v.closeVital();
    }
    const count = key => v.el.querySelector('[data-pick="' + key + '"] b').textContent;
    return [rows, v.ui.searchHeadings.length, count("queues"), count("agents")];
  }, Object.keys(expected));
  assert.deepEqual(result, [expected, Object.keys(expected).length, "2", "1/2"]);
});

cityTest("built-in blocked PRs and alerts show review and severity or fall back to state", async ({ evaluate }) => {
  const result = await evaluate(async ({ town }) => {
    const v = town.viewer;
    v.update({ name: "sample/test",
      features: [{ id: "stack" }],
      pulls: [{ id: "reviewed", review: "changes" }, { id: "unreviewed" },
        { id: "base", number: 12, feature: "stack", review: "approved" },
        { id: "top", number: 13, feature: "stack", review: "approved" }],
      dependencies: [{ id: "lib", state: "alert", severity: "high" }, { id: "pkg", state: "alert" }]
    });
    await v.ui.ready;
    return ["blocked", "alerts"].map(key => {
      v.pickVital(key);
      const rows = [...v.el.querySelectorAll(".ccity-pick-items button")].map(b => [b.dataset.id, b.querySelector("small").textContent]);
      v.closeVital();
      return rows;
    });
  });
  assert.deepEqual(result, [
    [["reviewed", "changes"], ["unreviewed", "open"], ["top", "Blocked by #12"]],
    [["lib", "high"], ["pkg", "alert"]],
  ]);
});

cityTest("HUD counter tooltips show live values and descriptions without replacing the picker", async ({ evaluate, send }) => {
  const { x, y } = await evaluate(async ({ town }) => {
    const v = town.viewer;
    v.update({ name: "sample/tooltip", pulls: [{ id: "waiting" }] });
    await v.ui.ready;
    const chip = v.el.querySelector('.ccity-stats [data-pick="blocked"]');
    const rect = chip.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  const move = (x, y) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await move(x, y);
  const hover = await evaluate(({ town, document }) => {
    const chip = town.viewer.el.querySelector('.ccity-stats [data-pick="blocked"]');
    const tip = document.getElementById(chip.getAttribute("aria-describedby"));
    return {
      visible: !tip.hidden, nativeTitle: chip.hasAttribute("title"),
      lines: [...tip.children].map(node => node.textContent),
      tipY: tip.getBoundingClientRect().top + 2,
    };
  });
  assert.equal(hover.visible, true);
  assert.equal(hover.nativeTitle, false);
  assert.deepEqual(hover.lines, [
    "1 blocked PRs", "Open pull requests awaiting approval or earlier constructions to merge",
    "Choose one to centre the view on it",
  ]);
  await move(x, hover.tipY);
  assert.equal(await evaluate(({ town }) => !!town.viewer.el.querySelector(".ccity-counter-tip:not([hidden])")), true);
  await move(0, 0);
  assert.deepEqual(await evaluate(async ({ town, document }) => {
    const v = town.viewer;
    const chip = v.el.querySelector('.ccity-stats [data-pick="blocked"]');
    const tip = document.getElementById(chip.getAttribute("aria-describedby"));
    const out = [tip.hidden];
    chip.focus();
    out.push(!tip.hidden);
    v.update({ name: "sample/tooltip", pulls: [{ id: "waiting" }, { id: "also-waiting" }] });
    await v.ui.ready;
    out.push(tip.firstElementChild.textContent);
    chip.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    out.push(tip.hidden, document.activeElement === chip);
    chip.click();
    out.push(v.pickingVital());
    return out;
  }), [true, true, "2 blocked PRs", true, true, "blocked"]);
});

cityTest("saved searches filter by rendered plain-text facts and override queue and person defaults", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", people: [{ id: "visitor", avatar: "mona" }], queues: [{ id: "work", items: [{ id: "1" }] }],
      issues: Array.from({ length: 9 }, (_, i) => ({ id: "i" + i, title: i ? "Other" : "<b>Clock</b> $&" })) });
    const view = (id, kind, template) => ({ id, point: "picker.views", view: { heading: id, filter: { kind }, secondary: { template } } });
    v.ui.install({ version: 1, id: "details", contributes: [
      view("plots", "issue", "Topic: {itemLabel} / {itemAssignee}"),
      view("visitors", "person", "Guest: {itemId}"), view("jobs", "queue", "Queue: {itemId}")
    ] });
    await v.ui.ready;
    const detail = key => {
      v.pickVital(key);
      const text = v.el.querySelector(".ccity-pick-items small")?.textContent;
      v.closeVital();
      return text ?? null;
    };
    const defaults = ["people", "queues", "visitors", "jobs"].map(detail);
    v.pickVital("plots");
    const filter = v.el.querySelector(".ccity-pick-filter");
    filter.value = "topic: <b>clock";
    filter.dispatchEvent(new Event("input"));
    return [...defaults, ...Array.from(v.el.querySelectorAll(".ccity-pick-items small"), el => el.textContent)];
  }), [null, "1 waiting", "Guest: visitor", "Queue: work", "Topic: <b>Clock</b> $& / —"]);
});

cityTest("Clover opens exact built-in PR and issue searches with the HUD's live matches", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer, el = v.el, input = el.querySelector(".clover-line input");
    const failed = { checks: "failure", review: "changes" };
    v.update({ name: "sample/test", issues: [{ id: "open" }, { id: "done", state: "closed" }],
      features: [{ id: "stack" }], pulls: [
        { id: "base", feature: "stack", review: "approved" },
        { id: "top", feature: "stack", ...failed },
        { id: "draft", feature: "stack", state: "draft", ...failed },
        { id: "merged", state: "merged", ...failed }, { id: "closed", state: "closed", ...failed }
      ] });
    await v.ui.ready;
    const out = {};
    for (const heading of ["Open pull requests", "Blocked pull requests", "Pull requests with failing checks",
      "Pull requests with changes requested", "Pull requests with merge conflicts", "Closed issues"]) {
      el.querySelector(".clover-toggle").click();
      input.value = "/clover " + heading;
      input.dispatchEvent(new Event("input"));
      el.querySelector(".clover-suggestions button").click();
      input.form.requestSubmit();
      await frames2();
      out[v.pickingVital()] = [...el.querySelectorAll(".ccity-pick-items button")].map(b => b.dataset.id);
      v.closeVital();
    }
    return [out, ...["pulls", "blocked"].map(key => el.querySelector('[data-pick="' + key + '"]').textContent.trim())];
  });
  assert.deepEqual(result, [{
    pulls: ["base", "top", "draft"], blocked: ["top"], checksFailing: ["top", "draft"],
    changesRequested: ["top", "draft"], conflicts: ["top", "draft"], closedIssues: ["done"],
  }, "3PRs (1 draft)", "1blocked PRs"]);
});

cityTest("agent headings follow labs in Clover and on the map; People excludes unselectable walkers", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town }) => {
    const v = town.viewer;
    const update = lab => v.update({ name: "sample/test", agents: [{ id: "a", engine: "copilot", lab }],
      people: [{ id: "visitor", avatar: "mona" }] });
    update(false);
    v.ui.install({ version: 1, id: "staff", contributes: [
      { id: "staff", point: "minimap.layers", layer: { name: "Staff", picker: "agents" } }
    ] });
    v.minimap(true); v.minimapLayer("staff");
    const list = v.el.querySelector(".ccity-minimap-footer button");
    list.click();
    const headings = () => [v.ui.searches.find(s => s.id === "agents").heading, list.title,
      v.el.querySelector(".ccity-pick .ccity-build-head").textContent];
    const before = headings();
    update(true);
    const after = headings();
    v.model.people.push({ id: "walker", kind: "person", avatar: "ducky" });
    v.el.querySelector('.ccity-stats [data-pick="people"]').click();
    return [before, after, v.pickingVital(), [...v.el.querySelectorAll(".ccity-pick-items button")].map(b => b.dataset.id)];
  }), [Array(3).fill("Agentic workflows"), Array(3).fill("Agents"), "people", ["visitor"]]);
});

cityTest("the bundled HUD leaves sixteen saved search slots across extensions", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town }) => {
    const ui = town.viewer.ui;
    const manifest = (id, n) => ({ version: 1, id, contributes: Array.from({ length: n }, (_, i) => ({
      point: "picker.views", id: id + i, view: { heading: id + i, filter: { kind: "issue" } }
    })) });
    const a = ui.install(manifest("first", 8)), b = ui.install(manifest("second", 8));
    try {
      b.reload(manifest("second", 9));
      throw new Error("accepted too many views");
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return [error.message, ui.searches.filter(s => s.id.startsWith("second")).length];
    } finally { a.dispose(); b.dispose(); }
  }), ["UI exceeds 45 picker views", 8]);
});

cityTest("Clover and the map share severity matches; Escape restores Clover or the canvas", async ({ evaluate, send }) => {
  assert.deepEqual(await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", dependencies: ["low", "high", "critical", "moderate"].map(severity =>
      ({ id: severity, severity, state: "alert" })), pulls: [
        { id: "waiting", checks: "pending" }, { id: "draft", state: "draft", checks: "running" },
        { id: "done", state: "merged", checks: "running" }, { id: "closed", state: "closed", checks: "pending" },
        { id: "passing", checks: "success" }, { id: "missing" }
      ] });
    v.ui.install({ version: 1, id: "risk", contributes: [
      { point: "picker.views", id: "urgent", view: { heading: "Urgent alerts", filter: { kind: "dependency", severity: ["high", "critical"] } } },
      { point: "minimap.layers", id: "risk", layer: { name: "Risk", picker: "urgent" } },
      { point: "hud.widgets", id: "total", widget: { type: "badge", title: "Urgent", value: { pickerCount: "urgent" } } }
    ] });
    v.minimap(true); v.minimapLayer("risk"); await v.ui.ready; await frames2();
    const rows = () => [...v.el.querySelectorAll(".ccity-pick-items button")].map(b => b.dataset.id);
    const out = [v.ui.searches.find(s => s.id === "checksRunning"), v.el.querySelector("[title=Urgent]").textContent,
      v.el.querySelector(".ccity-minimap-caption").textContent];
    v.pickVital("checksRunning"); out.push(rows()); v.closeVital();
    v.el.querySelector(".ccity-minimap-footer button").click(); out.push(rows()); v.closeVital();
    return [...out, v.guide("list:urgent").label, rows()];
  }), [{ id: "checksRunning", heading: "Pull requests with checks in progress" }, "2", "Risk: 2 buildings",
    ["waiting", "draft"], ["high", "critical"], "Search urgent alerts", ["high", "critical"]]);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape" });
  assert.ok(await evaluate(({ document }) => document.activeElement.matches(".clover-toggle")));
  await evaluate(({ town }) => { town.viewer.el.querySelector(".clover-toggle").remove(); return town.viewer.guide("list:urgent"); });
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape" });
  assert.ok(await evaluate(({ document }) => document.activeElement.matches(".ccity-gl")));
});

cityTest("Clover completes nonempty saved search headings without a widget or a model", async ({ evaluate }) => {
  const result = await evaluate(({ town, document }) => {
    const v = town.viewer, input = v.el.querySelector(".clover-line input");
    v.el.querySelector(".clover-toggle").click();
    const type = text => {
      input.value = text;
      input.dispatchEvent(new Event("input"));
      return [...v.el.querySelectorAll(".clover-suggestions button")].map(b => b.textContent);
    };
    const manifest = state => ({ version: 1, id: "sample", contributes: [
      { point: "picker.views", id: "triage", view: { heading: "Triage inbox", filter: { kind: "pull", state } } }
    ] });
    const ext = v.ui.install(manifest("open"));
    /** @type {unknown[]} */
    const out = [type("opEN i"), type("/clover triage i")];
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    out.push(input.value, document.activeElement === input);
    ext.reload(manifest("draft"));
    out.push(type("tri"));
    ext.reload(manifest("open"));
    out.push(type("tri"));
    ext.dispose();
    out.push(type("tri"));
    return out;
  });
  assert.deepEqual(result, [["Open issues"], ["Triage inbox"], "/clover Triage inbox ", true, [], ["Triage inbox"], []]);
});

cityTest("Clover finds words and aliases, and Browse keeps empty searches visible across updates", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer, el = v.el, input = el.querySelector(".clover-line input");
    const update = checks => v.update({ name: "octo/test", pulls: [{ id: "p", checks }] });
    update("success");
    const ext = v.ui.install({ version: 1, id: "team", contributes: [
      { point: "picker.views", id: "waiting", view: { heading: "Changes awaiting approval", aliases: ["sign off"], filter: { kind: "pull", checks: "failure" } } }
    ] });
    el.querySelector(".clover-toggle").click();
    const suggest = text => {
      input.value = text;
      input.dispatchEvent(new Event("input"));
      return [...el.querySelectorAll(".clover-suggestions button")].map(b => b.textContent);
    };
    const out = [suggest("sign")];
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "k", altKey: true, bubbles: true }));
    const filter = el.querySelector(".ccity-catalog input");
    filter.value = "SIGN"; filter.dispatchEvent(new Event("input"));
    const row = () => el.querySelector(".ccity-catalog [data-search=waiting]");
    out.push(row().disabled, row().querySelector("small").textContent);
    update("failure");
    out.push(row().disabled, row().querySelector("small").textContent);
    row().click();
    out.push(v.pickingVital());
    v.closeVital();
    el.querySelector(".clover-toggle").click();
    out.push(suggest("approv"), suggest("/clover sign off"));
    const actions = v.guideActions();
    ext.dispose();
    return { out, actions };
  });
  assert.deepEqual(result.out, [[], true, "0 matches", false, "1 match", "waiting", ["Changes awaiting approval"], ["Changes awaiting approval"]]);
  assert.equal(result.actions.find(action => action.id === "list:waiting")?.keywords, "sign off");
});

cityTest("one contextual action follows the picker row, inspector and Clover selection, with keyboard return", async ({ evaluate, send }) => {
  await evaluate(window => {
    const v = window.town.viewer, el = v.el, dialog = el.querySelector(".ccity-details");
    const update = state => v.update({ name: "sample/test", features: [{ id: "stack" }], pulls: [
      { id: "base", feature: "stack", title: "Base", state },
      { id: "top", feature: "stack", title: "Top" }
    ] });
    update("open");
    const manifest = { version: 1, id: "team", contributes: [
      { id: "blocker", point: "actions", action: { title: "Show blocking PR", command: "inspect.blockingPR",
        placements: ["picker", "inspector", "clover"], when: { field: "itemKind", equals: "pull" },
        enablement: { field: "itemBlockingPR" } } }
    ] };
    const ext = v.ui.install(manifest);
    const button = root => root.querySelector('[data-action="team:blocker"][data-id=top]');
    v.select("branch"); v.pickVital("pulls");
    button(el.querySelector(".ccity-pick")).focus();
    Object.assign(window, { v, el, dialog, update, ext, button });
  });
  const enter = async () => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  };
  await enter();
  assert.deepEqual(await evaluate(({ dialog, RepoTown }) => [dialog.open, dialog.querySelector("h2").textContent, RepoTown.query("town","state").selected]), [true, "Base base", "branch"]);
  await evaluate(({ dialog }) => dialog.querySelector(".ccity-details-bar .ccity-relation").focus());
  await enter();
  assert.ok(await evaluate(({ document, button, dialog }) => document.activeElement === button(dialog)));
  await enter();
  assert.ok(await evaluate(({ dialog }) => dialog.querySelector("h2").textContent.startsWith("Base")));
  assert.deepEqual(await evaluate(async window => {
    window.dialog.close(); await window.frames2(); window.v.closeVital(); window.v.browseActions();
    const catalog = window.el.querySelector(".ccity-catalog");
    const out = [!!catalog.querySelector("[data-action]")];
    window.v.select("top");
    const stale = window.button(catalog);
    out.push(stale.disabled, window.RepoTown.query("town",{what:"ui",match:"team"}).contributions.items[0].enabled);
    window.update("merged");
    out.push(window.button(catalog).disabled);
    window.update("open");
    window.ext.dispose();
    stale.click();
    out.push(!!window.button(catalog), window.dialog.open);
    return out;
  }), [false, false, true, true, false, false]);
});

cityTest("action aliases supplement visible text without changing the draft", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town }) => {
    const v = town.viewer;
    v.update({ name: "octo/test", pulls: [{ id: "p", number: 7, checks: "failure" }] });
    v.select("p"); v.browseActions();
    const catalog = v.el.querySelector(".ccity-catalog"), input = catalog.querySelector("input");
    const find = query => {
      input.value = query; input.dispatchEvent(new Event("input"));
      return catalog.querySelector('[data-action="repotown.hud:investigate-checks"]');
    };
    const visible = find("ailing che"), alias = find(" DeBuG ");
    alias.click();
    return [visible.textContent, alias.textContent, v.el.querySelector(".ccity-chat textarea").value];
  }), ["Draft session: Investigate failing checks", "Draft session: Investigate failing checks", "Work on pull request octo/test#7."]);
});

cityTest("the actions browser drops section headings that have nothing under them while filtering", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town }) => {
    const v = town.viewer;
    v.update({ name: "octo/test", pulls: [{ id: "p", number: 7, checks: "failure" }] });
    v.browseActions();
    const catalog = v.el.querySelector(".ccity-catalog"), input = catalog.querySelector("input");
    const headings = () => [...catalog.querySelectorAll("h3")].map(h => h.textContent);
    const out = [headings()];
    input.value = "zzzz"; input.dispatchEvent(new Event("input"));
    out.push(headings(), catalog.querySelector(".ccity-catalog-results p")?.textContent);
    input.value = "tile"; input.dispatchEvent(new Event("input"));
    out.push(headings());
    return out;
  }), [
    ["Explore", "Select a town item to see actions", "Saved searches"],
    ["Saved searches"], "No matching searches",
    ["Explore", "Saved searches"],
  ]);
});

cityTest("Clover submits only the selected live search, not an edited or stale completion", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer, input = v.el.querySelector(".clover-line input");
    const manifest = { version: 1, id: "sample", contributes: ["one", "two"].map(id => ({
      point: "picker.views", id, view: { heading: "Merge these", filter: { kind: id === "one" ? "issue" : "pull" } }
    })) };
    const ext = v.ui.install(manifest);
    const type = text => { input.value = text; input.dispatchEvent(new Event("input")); };
    const start = () => {
      v.closeVital();
      if (input.form.hidden) v.el.querySelector(".clover-toggle").click();
      type("/clover merge th");
      return [...v.el.querySelectorAll(".clover-suggestions button")];
    };
    const submit = async () => {
      input.form.requestSubmit();
      await frames2();
      return [v.pickingVital(), v.el.querySelector(".clover-log").lastElementChild.textContent];
    };
    const buttons = start(), out = [buttons.map(b => b.textContent)];
    buttons[1].click();
    out.push((await submit())[0]);
    start();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    out.push((await submit())[0]);
    start()[0].click();
    ext.reload(manifest);
    out.push(await submit());
    start()[1].click();
    type(input.value + "now");
    out.push(await submit());
    start();
    type("/clover Merge these");
    out.push(await submit());
    start()[1].click();
    v.update({ name: "sample/test", issues: [{ id: "issue" }] });
    out.push(await submit());
    start()[0].click();
    ext.dispose();
    out.push(await submit());
    return out;
  });
  assert.deepEqual(result.slice(0, 3), [["Merge these (one)", "Merge these (two)"], "two", "one"]);
  for (const [key, message] of [result[3], result[6], result[7]]) {
    assert.equal(key, null);
    assert.match(message, /no longer available/);
  }
  for (const [key, message] of result.slice(4, 6)) {
    assert.equal(key, null);
    assert.match(message, /Choose a saved search/);
  }
});

cityTest("stack searches share live matches with legend, counts, inspector and map", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, frames2, document }) => {
    const v = town.viewer, el = v.el;
    const update = state => v.update({ name: "sample/test", features: [{ id: "stack", title: "Search" }],
      dependencies: [{ id: "pkg", severity: "high" }], pulls: [
        { id: "base", feature: "stack", state, title: "Base", review: "approved" },
        { id: "closed", feature: "stack", state: "closed" },
        { id: "top", feature: "stack", title: "Top", state: "open", review: "approved", checks: "success" },
        { id: "draft", feature: "stack", state: "draft" }
      ] });
    update("open");
    const view = (id, filter, secondary) => ({ id, point: "picker.views", view: { heading: id, filter, secondary } });
    v.ui.install({ version: 1, id: "sample", contributes: [
      view("cross", { kind: "pull", state: ["open", "draft"], conflict: true, ready: false }, "checks"),
      view("blockedStack", { kind: "pull", blocked: true }, "review"),
      view("green", { kind: "pull", blocked: false, ready: true }, "checks"),
      view("risk", { kind: "dependency" }, "severity"),
      { id: "count", point: "hud.widgets", widget: { type: "badge", title: "Conflicts", value: { pickerCount: "cross" } } },
      { id: "hint", point: "inspector.sections", widget: { type: "section", visible: { itemInPicker: "cross" }, value: "In conflict" } },
      { id: "map", point: "minimap.layers", layer: { name: "Stack", picker: "cross" } }
    ] });
    v.minimap(true); v.minimapLayer("map");
    await v.ui.ready; await frames2();
    const legend = el.querySelector(".ccity-legend");
    legend.open = true;
    const rows = key => {
      if (key === "features" || key === "conflicts") legend.querySelector('[data-pick=' + key + ']').click();
      else v.pickVital(key);
      const matches = [...el.querySelectorAll(".ccity-pick-items button")].map(b => [b.dataset.id, b.querySelector("small").textContent]);
      const result = [v.pickingVital(), matches];
      v.closeVital();
      return result;
    };
    /** @type {unknown[]} */
    const out = ["features", "conflicts", "cross", "blockedStack", "green", "risk"].map(rows);
    const dialog = el.querySelector(".ccity-details");
    el.querySelector(".ccity-sr [data-id=top]").dispatchEvent(new MouseEvent("click", { altKey: true }));
    const snapshot = () => [el.querySelector('[title=Conflicts]').textContent, dialog.innerText.includes("In conflict"),
      el.querySelector(".ccity-minimap-caption").textContent];
    out.push(snapshot());
    const feature = dialog.querySelector("[data-relation=feature]"), blocker = dialog.querySelector("[data-relation=blockingPR]");
    const back = () => dialog.querySelector(".ccity-details-bar .ccity-relation");
    for (const button of [feature, blocker]) {
      button.focus(); button.click();
      out.push([dialog.querySelector("h2").textContent, document.activeElement === back()]);
      back().click();
      out.push(document.activeElement === button);
    }
    blocker.click();
    update("merged");
    await v.ui.ready; await frames2();
    out.push([back().hidden, document.activeElement.title]);
    dialog.close();
    el.querySelector(".ccity-sr [data-id=top]").dispatchEvent(new MouseEvent("click", { altKey: true }));
    out.push(snapshot(), !!dialog.querySelector("[data-relation=blockingPR]"));
    return out;
  });
  assert.deepEqual(result.slice(0, 6), [
    ["features", [["stack", "blocked"]]], ["conflicts", [["top", "open"], ["draft", "draft"]]],
    ["cross", [["top", "success"], ["draft", "draft"]]], ["blockedStack", [["top", "approved"]]],
    ["green", [["base", "open"]]], ["risk", [["pkg", "high"]]],
  ]);
  assert.deepEqual(result[6], ["2", true, "Stack: 2 buildings"]);
  assert.deepEqual(result.slice(7, 12), [["Search stack", true], true, ["Base base", true], true, [true, "Close"]]);
  assert.deepEqual(result[12], ["1", false, "Stack: 1 building"]);
  assert.equal(result[13], false);
});

cityTest("brand contributions are local, reloadable, and cannot replace shipped marks", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, document, RepoTown }) => {
    const { viewer } = town;
    const { ui } = viewer;
    const manifest = (path, id = "sample-mark", owner = "example.brands") => ({ version: 1, id: owner, contributes: [
      { id: "sample-widget", point: "hud.widgets", widget: { type: "icon", icon: id, label: "Sample brand" } },
      { id, point: "brands", brand: { paths: [path] } }
    ] });
    const a = "M2 2h20v20H2z", b = "M4 4h16v16H4z";
    const path = () => [...viewer.el.querySelectorAll(".ccity-chip")].find(el => el.textContent === "Sample brand")
      ?.querySelector("svg[aria-hidden=true] path")?.getAttribute("d") ?? null;
    const box = document.createElement("div");
    document.body.append(box);
    const other = RepoTown.view(box, { name: "Other" }, { renderer: "none" });
    const ext = ui.install(manifest(a));
    const rejects = fn => { try { fn(); return false; } catch (e) { return e instanceof TypeError; } };
    try {
      const installed = path();
      const collision = rejects(() => ui.install(manifest(b, "sample-mark", "example.other")));
      const reserved = rejects(() => ui.install(manifest(b, "net-node", "example.other")));
      const malformed = rejects(() => ext.reload(manifest("<svg/>")));
      const unchanged = path();
      ext.reload(manifest(b));
      const reloaded = path();
      other.ui.install(manifest(a, "sample-mark", "example.other"));
      await other.ui.ready;
      const independent = box.textContent.includes("Sample brand") && path() === b;
      ext.dispose();
      return { point: ui.points.includes("brands"), installed, collision, reserved, malformed, unchanged, reloaded, independent, disposed: path() };
    } finally { ext.dispose(); other.destroy(); box.remove(); }
  });
  assert.deepEqual(result, { point: true, installed: "M2 2h20v20H2z", collision: true, reserved: true, malformed: true,
    unchanged: "M2 2h20v20H2z", reloaded: "M4 4h16v16H4z", independent: true, disposed: null });
});

cityTest("dialog views scope rows to the inspected kind and reload in place", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer, d = v.el.querySelector(".ccity-details");
    v.update({ name: "sample/test", dependencies: [{ id: "pkg", name: "lib", version: "1" }],
      deployments: [{ id: "site", environment: "production", url: "https://example.org/" }],
      releases: [{ id: "ship", tag: "v1", assets: 2, notes: "<b>Notes</b>" }] });
    const manifest = target => ({ version: 1, id: "sample", contributes: [
      { id: "hint", point: "dialog.views", view: { target, rows: [
        { type: "field", label: "Inspecting", value: { field: "itemId" } },
        { type: "section", value: "Check this item" }
      ] } }
    ] });
    const ext = v.ui.install(manifest("dependency"));
    function inspect(id) {
      v.el.querySelector('.ccity-sr [data-id="' + id + '"]').click();
      return d.textContent;
    }
    const pkg = inspect("pkg"), site = inspect("site"), ship = inspect("ship");
    ext.reload(manifest("release"));
    const reloaded = d.open && d.textContent.includes("Inspectingship") && !d.querySelector("b");
    ext.dispose();
    return { pkg, site, ship, reloaded, removed: !d.textContent.includes("Check this item") };
  });
  assert.match(result.pkg, /Version1.*Inspectingpkg.*Check this item/);
  assert.match(result.site, /Environmentproduction.*Siteexample\.org/);
  assert.match(result.ship, /Assets2.*Release notes<b>Notes<\/b>/);
  assert.doesNotMatch(result.site + result.ship, /Inspecting|Check this item|Version1/);
  assert.ok(result.reloaded && result.removed);
});

cityTest("issue templates seed only new drafts and field copy never changes the player's text", async ({ evaluate }) => {
  const result = await evaluate(({ town, document }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", issues: [{ id: "i", title: "Clock $&", body: "Original" }] });
    const rules = (title, body) => ({ version: 1, id: "drafts", contributes: [
      { id: "draft", point: "issue.templates", view: { kind: "issue", title, body, labels: ["bug", "not offered"], assignee: "ducky" } },
      { id: "title", point: "dialog.fields", dialog: { target: "issue", control: "title", order: 10,
        label: "Goal", placeholder: "What changes?", guidance: "Describe <scope>" } }
    ] });
    const ext = v.ui.install(rules("Repair {label}", "Inspect {label}\n<b>Steps</b>"));
    v.newIssue("i");
    const field = v.el.querySelector(".ccity-is-name"), body = v.el.querySelector(".ccity-is-body");
    const out = { draft: field.value, body: body.value, label: field.labels[0].textContent, placeholder: field.placeholder,
      help: document.getElementById(field.getAttribute("aria-describedby")).textContent,
      selected: [...v.el.querySelectorAll('.ccity-is-chip[aria-pressed=true]')].map(b => b.textContent) };
    field.value = "Player"; body.value = "Scope";
    ext.reload(rules("New title", "New {label}"));
    out.retained = [field.value, body.value, document.activeElement === field];
    v.closeIssue(); v.newIssue("i"); out.next = [field.value, body.value];
    v.closeIssue(); v.editIssue("i"); out.edit = [field.value, body.value];
    field.value = "Edited"; ext.dispose();
    out.restored = [field.value, field.labels[0].textContent, field.placeholder, field.hasAttribute("aria-describedby")];
    return out;
  });
  assert.deepEqual(result, { draft: "Repair Clock $&", body: "Inspect Clock $&\n<b>Steps</b>", label: "Goal", placeholder: "What changes?", help: "Describe <scope>",
    selected: ["bug", "Ducky", "Town default (standard)"], retained: ["Player", "Scope", true], next: ["New title", "New Clock $&"], edit: ["Clock $&", "Original"],
    restored: ["Edited", "Title", "What needs doing?", false] });
});

cityTest("town views reorder eligible lot actions and make repo memory keyboard accessible", async ({ evaluate }) => {
  const result = await evaluate(({ town, document }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", memories: [{ id: "memory/docs" }], issues: [{ id: "i", title: "Clock" }] });
    const list = v.el.querySelector('[aria-label="Buildings"]');
    const memory = () => list.querySelector('[data-id="memory/docs"]');
    const out = { heading: memory().previousElementSibling.textContent };
    v.select("i"); v.buildMenu();
    const items = () => [...v.el.querySelectorAll(".ccity-build-item")].map(b => b.textContent);
    out.before = items();
    const ext = v.ui.install({ version: 1, id: "town", contributes: [
      { id: "memory", point: "navigation.groups", view: { kind: "memory", heading: "Notes", order: 0 } },
      { id: "workflow", point: "lots.actions", view: { kind: "agent", label: "Automate", hint: "Create a workflow", order: 0 } },
      { id: "issue", point: "lots.actions", view: { kind: "issue", aboutLabel: "Plan: {label}" } }
    ] });
    out.after = [list.firstElementChild.textContent, ...items(), v.el.querySelector(".ccity-build-item").title, document.activeElement.dataset.kind];
    ext.dispose(); out.restored = items(); v.closeIssue();
    memory().click(); out.open = v.el.querySelector("dialog[open]").textContent.includes("memory/docs");
    return out;
  });
  assert.deepEqual(result.before, ["Issue about Clock", "Agentic workflow 10 AIC", "Actions workflow", "Agent session"]);
  assert.deepEqual(result.after, ["Notes", "Automate 10 AIC", "Plan: Clock", "Actions workflow", "Agent session", "Create a workflow", "issue"]);
  assert.deepEqual(result.restored, result.before);
  assert.equal(result.heading, "Repo memory");
  assert.equal(result.open, true);
});

cityTest("an issue's Buildings row names its assignee and drops it when the issue is unassigned", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer;
    const rows = () => ["i", "j"].map(id => v.el.querySelector(`[aria-label="Buildings"] [data-id="${id}"]`).textContent);
    v.update({ name: "sample/test", issues: [{ id: "i", title: "Clock", assignee: "copilot" }, { id: "j", title: "Gears" }] });
    const assigned = rows();
    v.update({ name: "sample/test", issues: [{ id: "i", title: "Clock" }, { id: "j", title: "Gears", assignee: "copilot" }] });
    return { assigned, swapped: rows() };
  });
  assert.ok(result.assigned[0].includes("Clock: open, assigned to Copilot"), result.assigned[0]);
  assert.ok(!result.assigned[1].includes("assigned"), result.assigned[1]);
  assert.ok(!result.swapped[0].includes("assigned"), result.swapped[0]);
  assert.ok(result.swapped[1].includes("Gears: open, assigned to Copilot"), result.swapped[1]);
});

cityTest("startup locale packs are viewer-local and preserve camera shortcuts", async ({ evaluate, navigate }) => {
  const config = { locale: "fr-CA", extensions: [{ version: 1, id: "french", contributes: [
    { id: "fr", point: "ui.locales", view: { locale: "fr", messages: { "legend.label": "Légende" } } },
  ] }] };
  await navigate(`?config=${encodeURIComponent(JSON.stringify(config))}`);
  assert.deepEqual(await evaluate(async ({ document, RepoTown, town }) => {
    const box = document.createElement("div"); document.body.append(box);
    const v = RepoTown.view(box, {}, { locale: "es-MX", extensions: [{version: 1, id: "spanish", contributes: [
      { id: "es", point: "ui.locales", view: {locale: "es", messages: {
        "legend.label": "Leyenda", "camera.fit": "Ajustar", "minimap.label": "Mapa"
      }} }
    ]}] });
    try {
      await v.ui.ready;
      const legend = viewer => viewer.el.querySelector(".ccity-legend summary").textContent;
      const fit = v.el.querySelector('[aria-keyshortcuts="0"]');
      return [v.ui.locale, v.el.lang, legend(v), legend(town.viewer), fit.title, fit.getAttribute("aria-label"),
        v.el.querySelector('[data-control="minimap.toggle"]').textContent, v.ui.messages["legend.label"]];
    } finally { v.destroy(); box.remove(); }
  }), ["es-MX", "es", "Leyenda", "Légende", "Ajustar (0)", "Ajustar (0)", "Mapa", "Legend"]);
});

cityTest("locale packs layer by language and region without losing the active search or changing repository text", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, document }) => {
    const v = town.viewer, ui = v.ui;
    v.update({ name: "sample/test", issues: Array.from({length: 10}, (_, i) => ({id: "i"+i, title: "Filter " + i})),
      pulls: [{ id: "p", state: "draft", title: "Patch" }] });
    const pack = (locale, messages) => ({version: 1, id: locale.toLowerCase(), contributes: [
      {id: "pack", point: "ui.locales", view: {locale, messages}}
    ]});
    ui.setLocale("fr-ca");
    const region = ui.install(pack("fr-CA", {"issues.heading": "Billets"}));
    const base = ui.install(pack("fr", {
      "issues.heading": "Tickets", "picker.filter": "Filtrer", "picker.empty": "Aucun résultat",
      "counter.issues.label": "<b>tickets</b>", "counter.pulls.label.then": "{drafts} brouillon",
      "navigation.buildings": "Bâtiments", "legend.label": "Légende"
    }));
    await ui.ready;
    v.pickVital("issues");
    const get = s => v.el.querySelector(s);
    const filter = get(".ccity-pick-filter");
    const read = () => [v.el.lang, get(".ccity-pick .ccity-build-head").textContent, filter.placeholder,
      get(".ccity-legend summary").textContent, get(".ccity-sr[role=group]").getAttribute("aria-label")];
    const initial = [ui.locale, ...read(), get('[data-pick="issues"] .ccity-chip-label').textContent,
      get('[data-pick="pulls"] .ccity-chip-label').textContent, get(".ccity-pick-label").textContent.includes("Filter")];
    filter.focus(); filter.value = "absent"; filter.dispatchEvent(new Event("input"));
    region.reload(pack("fr-CA", {"issues.heading": "Demandes"}));
    try { region.reload(pack("fr-CA", {"issues.heading": "{itemLabel}"})); }
    catch (err) { if (!(err instanceof TypeError)) throw err; }
    const changed = [get(".ccity-pick .ccity-build-head").textContent, filter.value, document.activeElement === filter,
      get(".ccity-pick-empty").textContent, ui.diagnostics.at(-1).id];
    region.dispose();
    const fallback = read();
    ui.setLocale("de");
    await ui.ready;
    const english = read();
    ui.setLocale("fr");
    base.dispose();
    await ui.ready;
    return { initial, changed, fallback, english, restored: read() };
  });
  const english = ["en", "Open issues", "Filter", "Legend", "Buildings"];
  assert.deepEqual(result, {
    initial: ["fr-CA", "fr-CA", "Billets", "Filtrer", "Légende", "Bâtiments", "<b>tickets</b>", "1 brouillon", true],
    changed: ["Demandes", "absent", true, "Aucun résultat", "fr-ca"],
    fallback: ["fr", "Tickets", "Filtrer", "Légende", "Bâtiments"], english,
    restored: ["fr", "Tickets ouverts", "Filtrer", "Légende", "Bâtiments"],
  });
});

cityTest("Buildings row templates preserve item identity and keyboard focus", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town, document }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", issues: [{ id: "i", title: "<b>Clock</b> $&" }] });
    const list = v.el.querySelector('[aria-label="Buildings"]');
    const button = () => list.querySelector('[data-id="i"]');
    const original = button().textContent;
    button().focus();
    const manifest = row => ({ version: 1, id: "rows", contributes: [
      { id: "issues", point: "navigation.groups", view: { kind: "issue", row } }
    ] });
    const ext = v.ui.install(manifest("{itemLabel} / {itemAssignee}"));
    const before = [button().textContent, button().childElementCount, document.activeElement === button()];
    ext.reload(manifest("State: {itemState}"));
    const after = [button().textContent, button().getAttribute("aria-label").includes(original), document.activeElement === button()];
    ext.dispose();
    return [before, after, button().textContent === original, !button().hasAttribute("aria-label"), document.activeElement === button()];
  }), [["<b>Clock</b> $& / —", 0, true], ["State: open", true, true], true, true, true]);
});

cityTest("issue dialog contributions reorder existing controls without losing drafts", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town, document }) => {
    const v = town.viewer;
    v.newIssue();
    const form = v.el.querySelector(".ccity-is-form"), title = form.querySelector(".ccity-is-name");
    title.value = "Keep this draft";
    const layout = order => ({ version: 1, id: "sample", contributes: [
      { id: "owner", point: "dialog.users", dialog: { target: "issue", control: "assignee", order } },
      { id: "link", point: "dialog.actions", dialog: { target: "issue", control: "github", order: 50 } },
      { id: "pr", point: "dialog.labels", dialog: { target: "pull", control: "labels", order: -1 } }
    ] });
    const order = () => [...form.querySelectorAll("h3")].map(el => el.textContent);
    const labels = v.ui.install({ version: 1, id: "tags", contributes: [
      { id: "tags", point: "dialog.labels", dialog: { target: "issue", control: "labels", order: 5 } },
      { id: "history", point: "dialog.timeline", dialog: { target: "issue", control: "timeline", order: 70 } }
    ] });
    const ext = v.ui.install(layout(1));
    const before = order(), footer = form.querySelector(".ccity-is-actions");
    const moved = footer.lastElementChild.matches(".ccity-is-gh");
    ext.reload(layout(15));
    const after = order();
    let rejected = false;
    try { ext.reload(layout("bad")); } catch (err) { rejected = err instanceof TypeError; }
    const retained = form.firstElementChild.textContent === "Labels" && form.querySelector(".ccity-is-timeline").nextElementSibling.matches(".ccity-is-status");
    ext.dispose();
    labels.dispose();
    const restored = form.firstElementChild.textContent === "Title" && footer.lastElementChild.matches(".ccity-is-file");
    const focused = document.activeElement === title;
    v.closeIssue();
    return { before, after, moved, rejected, retained, restored, focused, draft: title.value };
  }), { before: ["Assignee", "Debt strategy", "Labels"], after: ["Labels", "Assignee", "Debt strategy"], moved: true,
    rejected: true, retained: true, restored: true, focused: true, draft: "Keep this draft" });
});

cityTest("PR review choices wait for submission and share the draft across compact inspector tabs", async ({ evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 667, deviceScaleFactor: 1, mobile: false });
  await evaluate(async window => {
    const { town, frames2 } = window;
    const files = [{ path: "main.tb", content: "clear(1)\nflip()" }];
    const v = town.viewer;
    v.update({ name: "town/review", branch: { files }, pulls: [{ id: "change", title: "Adjust paddle speed", files, review: "pending" }] });
    v.inspect("change"); v.world.step(); await frames2();
    const inspector = window.inspector = v.el.querySelector(".ccity-details[open]");
    window.control = name => inspector.querySelector('[data-control="pull.' + name + '"]');
    window.review = inspector.querySelector(".ccity-review dialog");
    window.pull = () => v.world.model.byId.get("change");
    window.hardware = () => [...inspector.querySelectorAll(".ccity-byte-shell, .ccity-byte-display, .ccity-byte-controls button")]
      .map(el => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    window.before = JSON.stringify(window.hardware());
    window.control("reviewChanges").focus();
  });
  const press = async (key, windowsVirtualKeyCode, text = "") => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode, text });
  };
  await press("Enter", 13, "\r");
  assert.deepEqual(await evaluate(({ control, inspector, document, review, pull }) => {
    const input = control("review");
    const out = [inspector.querySelector('[role=tab][aria-selected=true]').textContent, document.activeElement === control("comment"),
      control("comment").checked, review.scrollWidth === review.clientWidth, review.scrollHeight === review.clientHeight];
    control("requestChanges").click();
    input.value = "   ";
    control("submit").click();
    out.push(review.open, input.getAttribute("aria-invalid"), document.activeElement === input, review.querySelector("[role=alert]").innerText);
    input.value = "Check the left edge.";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return [...out, pull().review, pull().timeline.length];
  }), ["Simulator", true, true, true, true, true, "true", true, "Write a comment before submitting.", "pending", 0]);
  await press("Escape", 27);
  const out = await evaluate(async ({ town, control, inspector, document, review, pull, hardware, before, frames2 }) => {
    const button = control("reviewChanges"), input = control("review");
    const result = { dismissed: [inspector.open, !review.open, document.activeElement === button, pull().timeline.length] };
    const tab = name => inspector.querySelector('[role=tab][id$="-' + name + '"]').click();
    async function submitAndReopen() {
      control("submit").click();
      await frames2();
      if (inspector.open || document.activeElement !== town.viewer.el.querySelector(".ccity-gl")) throw Error("Review did not return focus to town");
      town.viewer.inspect("change");
      await frames2();
    }
    tab("files"); button.click();
    result.retained = [input.value, control("requestChanges").checked, pull().review];
    await submitAndReopen();
    result.requested = [pull().review, inspector.querySelector(".ccity-review summary").innerText, review.open];
    tab("simulator");
    const summary = inspector.querySelector(".ccity-review summary");
    result.fits = summary.scrollHeight <= summary.clientHeight && summary.scrollWidth <= summary.clientWidth && JSON.stringify(hardware()) === before;
    tab("details"); button.click();
    result.fresh = [input.value, control("comment").checked];
    input.value = "Also try the right edge.";
    await submitAndReopen();
    result.commented = pull().review;
    tab("simulator"); button.click();
    control("approve").click();
    result.pending = [pull().review, pull().timeline.length];
    await submitAndReopen();
    result.approved = [pull().review, JSON.stringify(hardware()) === before, button.getBoundingClientRect().bottom <= innerHeight];
    inspector.querySelector(".ccity-review summary").click();
    result.history = [...inspector.querySelectorAll(".ccity-review details[open] li")].filter(el => el.checkVisibility())
      .map(el => [el.querySelector(".ccity-timeline-heading").innerText.split(" \u00b7 ")[0],
        el.querySelector(".ccity-timeline-body")?.innerText ?? null]);
    return result;
  });
  assert.deepEqual(out, {
    dismissed: [true, true, true, 0], retained: ["Check the left edge.", true, "pending"],
    requested: ["changes", "You requested changes (1)", false], fits: true, fresh: ["", true], commented: "changes",
    pending: ["changes", 2], approved: ["approved", true, true],
    history: [["You requested changes", "Check the left edge."], ["You commented", "Also try the right edge."], ["You approved", null]],
  });
});

cityTest("PR review contributions preserve player input and cannot enable verdicts on draft PRs", async ({ evaluate }) => {
  const out = await evaluate(({ town, document }) => {
    const v = town.viewer;
    v.update({ name: "town/review", pulls: [{ id: "first" }, { id: "second", state: "draft" }, { id: "done", state: "merged",
      timeline: [{ text: "You approved", time: "0:01" }] }] });
    v.inspect("first");
    const root = v.el.querySelector(".ccity-review"), input = root.querySelector("textarea"), dialog = root.querySelector("dialog");
    const control = name => root.querySelector('[data-control="pull.' + name + '"]');
    const order = () => [...dialog.querySelectorAll("input")].map(el => el.value);
    control("reviewChanges").click();
    input.value = "Not ready yet";
    const ext = v.ui.install({ version: 1, id: "team.reviews", contributes: [
      { id: "feedback", point: "dialog.fields", dialog: { target: "pull", control: "review", order: 20,
        label: "Paddle feedback", placeholder: "What happened at the edge?", guidance: "Try both edges before approving." } },
      { id: "changes", point: "dialog.actions", dialog: { target: "pull", control: "requestChanges", order: 5 } }
    ] });
    const result = { installed: [order(), control("comment").checked, input.ariaLabel, input.placeholder,
      document.getElementById(input.getAttribute("aria-describedby")).textContent] };
    control("approve").click();
    ext.dispose();
    result.restored = [order(), control("approve").checked, dialog.open, input.value, input.hasAttribute("aria-describedby")];
    dialog.querySelector("button[type=button]").click();
    v.inspect("second");
    control("reviewChanges").click();
    result.draft = [input.value, control("comment").checked, control("approve").disabled, control("requestChanges").disabled];
    input.value = "Looks promising";
    control("submit").click();
    result.counts = ["first", "second"].map(id => v.world.model.byId.get(id).timeline.length);
    v.inspect("done");
    result.history = [root.querySelector("summary").innerText, control("reviewChanges").getClientRects().length];
    return result;
  });
  assert.deepEqual(out, {
    installed: [["requestChanges", "comment", "approve"], true, "Paddle feedback", "What happened at the edge?", "Try both edges before approving."],
    restored: [["comment", "approve", "requestChanges"], true, true, "Not ready yet", false],
    draft: ["", true, true, true], counts: [0, 1], history: ["You approved (1)", 0],
  });
});

cityTest("players merge an approved PR once its required checks pass", async ({ evaluate }) => {
  const out = await evaluate(async ({ town, document, frames2 }) => {
    const v = town.viewer;
    v.update({ name: "town/merge", issues: [{ id: "bug", number: 1, title: "Fix the clock" }], pulls: [
      { id: "red", number: 2, title: "Red", review: "approved", checks: "failure" },
      { id: "fix", number: 3, title: "Fix it", review: "pending", checks: "success", closes: "bug" },
      { id: "wip", number: 4, title: "Draft", state: "draft" }] });
    v.inspect("red");
    const root = v.el.querySelector(".ccity-review"), merge = v.el.querySelector('.ccity-details [data-control="pull.merge"]');
    const status = () => [merge.hidden, merge.disabled, document.getElementById(merge.getAttribute("aria-describedby")).textContent];
    const result = { red: status() };
    v.inspect("wip");
    result.draft = merge.hidden;
    v.inspect("fix");
    result.review = status();
    root.querySelector('[data-control="pull.reviewChanges"]').click();
    root.querySelector('[data-control="pull.approve"]').click();
    root.querySelector('[data-control="pull.submit"]').click();
    v.world.step(); await frames2();
    result.approved = status();
    merge.focus();
    merge.click();
    v.world.step(); await frames2();
    result.merged = [v.world.model.byId.get("fix").state, v.world.model.byId.get("bug").state, merge.hidden,
      root.querySelector("summary").innerText, document.activeElement === root.querySelector("summary"),
      v.el.querySelector(".ccity-info").textContent];
    return result;
  });
  assert.deepEqual(out, {
    red: [false, true, "Required checks are failing"], draft: true, review: [false, true, "Review required"],
    approved: [false, false, "Ready to merge"], merged: ["merged", "closed", true, "You merged this pull request (2)", true, "Merged #3 and closed #1."],
  });
});

cityTest("submitting a review announces the verdict instead of leaving the old pull request status", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer;
    v.update({ name: "town/review-status", pulls: [
      { id: "fix", number: 3, title: "Fix it", review: "pending", checks: "success" },
      { id: "alt", number: 4, title: "Alt", review: "pending", checks: "success" }] });
    const info = v.el.querySelector(".ccity-info");
    const control = name => v.el.querySelector(`.ccity-review [data-control="pull.${name}"]`);
    const out = {};
    async function review(id, verdict, body) {
      v.inspect(id);
      info.textContent = "stale";
      control("reviewChanges").click();
      control(verdict).click();
      control("review").value = body;
      control("submit").click();
      v.world.step(); await frames2();
      return info.textContent;
    }
    out.approved = await review("fix", "approve", "");
    out.commented = await review("alt", "comment", "Looks odd.");
    out.changes = await review("alt", "requestChanges", "Try again.");
    return out;
  }), { approved: "Approved #3.", commented: "Commented on #4.", changes: "Requested changes on #4." });
});

cityTest("an issue's Development links open the pull requests that will close it", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", issues: [{ id: "i", number: 1, title: "Repair the clock" }],
      pulls: [{ id: "p", number: 2, title: "Fix the clock", closes: "i" }] });
    v.editIssue("i");
    const link = v.el.querySelector(".ccity-is-development button");
    const text = link?.textContent;
    link?.click();
    const result = [text, v.editingIssue(), v.el.querySelector(".ccity-details[open] h2")?.textContent];
    v.closeInspector();
    return result;
  }), ["PR #2 Fix the clock (open)", null, "Fix the clock #2"]);
});

cityTest("the issue timeline shows a Copilot assignment", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", issues: [{ id: "i", title: "Repair the clock" }] });
    v.world.editIssue("i", { assignee: "copilot" }, "Mona");
    v.editIssue("i");
    const timeline = v.el.querySelector(".ccity-is-timeline");
    const result = [timeline.hidden, timeline.textContent.includes("Mona assigned Copilot")];
    v.closeIssue();
    return result;
  }), [false, true]);
});

cityTest("the shared timeline renders ordered rich events without interpreting text as markup", async ({ evaluate, send }) => {
  const result = await evaluate(async ({ document, location, town }) => {
    const { elements } = await import(new URL("/engine/modules/dom.js", location.href).href);
    const { createTimeline } = await import(new URL("/engine/modules/ui/timeline.js", location.href).href);
    const h = elements(document), timeline = createTimeline(h, { label: "Trace events" });
    const link = h("a", { href: "#event" }, "Inspect");
    timeline.el.hidden = false;
    town.viewer.el.append(timeline.el);
    timeline.render([{ text: ["<event> ", link], time: "Day 1", icon: "workflow" },
      { text: "Merged", time: "Jan 1", dateTime: "2026-01-01", body: "Done" }]);
    return { text: [...timeline.el.querySelectorAll("li")].filter(el => el.checkVisibility()).map(el => el.innerText),
      linked: timeline.el.querySelector("a") === link,
      injected: !!timeline.el.querySelector("event"),
      date: timeline.el.querySelector("time")?.dateTime,
      marker: getComputedStyle(timeline.el.querySelector(".ccity-timeline-marker")).display };
  });
  assert.deepEqual(result, { text: ["<event> Inspect \u00b7 Day 1", "Merged \u00b7 Jan 1\nDone"], linked: true,
    injected: false, date: "2026-01-01", marker: "flex" });
  const { nodes } = await send("Accessibility.getFullAXTree");
  const region = nodes.find(node => node.role.value === "region" && node.name.value === "Trace events");
  assert.ok(region, "timeline has a named region");
  const list = nodes.find(node => node.parentId === region.nodeId && node.role.value === "list");
  assert.ok(list, "timeline exposes its list");
  assert.deepEqual(nodes.filter(node => node.parentId === list.nodeId).map(node => node.role.value), ["listitem", "listitem"]);
});

cityTest("The Canary compares delayed cohorts and scores transfer without changing town deployments", async ({ evaluate, navigate }) => {
  await navigate("?demo&production&cityTime");
  const result = await evaluate(async ({ town, document }) => {
    const v = town.viewer;
    await v.ui.ready;
    for (let i = 0; i < 60 && !v.world.production; i++) await new Promise(requestAnimationFrame);
    v.inspect(v.world.model.entities.find(e => e.kind === "deployment").id);
    const before = v.world.production.delivery.ordinary;
    document.querySelector('[data-control="airport.canary"]').click();
    const dialog = document.querySelector(".ccity-canary");
    const click = text => [...dialog.querySelectorAll("button")].find(b => b.textContent === text).click();
    dialog.querySelector('[aria-label="Workload"]').value = "batch";
    click("Start rollout");
    const waiting = dialog.textContent.includes("Waiting for telemetry");
    click("Next 15 min");
    const batch = dialog.textContent.includes("v2 · batch");
    click("Run to end");
    const abort = dialog.textContent.includes("Not delivered");
    click("Next service");
    click("Start rollout");
    click("Run to end");
    const reversed = dialog.textContent.includes("1 rollback");
    click("Next service");
    click("Start rollout");
    click("Run to end");
    const assessed = dialog.textContent.includes("First transfer");
    click("Close");
    return { waiting, batch, abort, reversed, assessed, deployments: v.world.production.delivery.ordinary - before };
  });
  assert.deepEqual(result, { waiting: true, batch: true, abort: true, reversed: true, assessed: true, deployments: 0 });
});

cityTest("Storm Season lets the player choose a debt strategy when filing an issue", async ({ evaluate, navigate }) => {
  await navigate("?level=storm-season&cityTime");
  const issue = await evaluate(async ({ town }) => {
    const v = town.viewer;
    await v.ui.ready;
    if (!v.newIssue()) throw new Error("Storm Season did not enable issue filing");
    const form = v.el.querySelector(".ccity-is-form");
    const group = form.querySelector('[aria-label="Debt strategy"]');
    const choices = [...group.querySelectorAll("button")];
    const rapid = choices.find(button => button.textContent.trim() === "Rapid");
    if (!rapid) throw new Error("Missing Rapid debt strategy");
    rapid.click();
    const selected = [...group.querySelectorAll("button")].find(button => button.textContent.trim() === "Rapid")
      .getAttribute("aria-pressed");
    const help = form.querySelector(".ccity-is-help").textContent;
    const title = form.querySelector(".ccity-is-name");
    title.value = "Add storm safeguards";
    title.dispatchEvent(new Event("input", { bubbles: true }));
    form.querySelector('[data-control="issue.submit"]').click();
    const filed = v.world.model.entities.find(entity => entity.kind === "issue" && entity.label === title.value);
    return { options: choices.map(button => button.textContent.trim()), selected, help, strategy: filed?.work.strategy };
  });
  assert.deepEqual(issue.options, ["Town default (standard)", "Standard", "Rapid", "Refactor"]);
  assert.equal(issue.selected, "true");
  assert.match(issue.help, /adds technical debt/);
  assert.equal(issue.strategy, "rapid");
});

cityTest("a player can take a Copilot issue through feedback to merge in one town", async ({ evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 640, height: 400, deviceScaleFactor: 1, mobile: false });
  const result = await evaluate(({ town, RepoTown }) => {
    const v = town.viewer;
    v.update({ name: "town/delivery", issues: [{ id: "clock", number: 1, title: "Repair the clock" }] });
    v.world.editIssue("clock", { assignee: "copilot" }, "You");
    RepoTown.advanceTime(v.debugId, { game: 40 });
    v.editIssue("clock");
    const link = v.el.querySelector(".ccity-is-development button");
    link.click();
    const panel = v.el.querySelector(".ccity-details[open]");
    const control = name => panel.querySelector(`[data-control="pull.${name}"]`);
    const pull = () => v.world.model.entities.find(e => e.kind === "pull" && e.closes === "clock");
    const ready = pull().state;
    control("reviewChanges").click();
    control("requestChanges").click();
    const input = control("review");
    input.value = "@copilot please cover the clock reset";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    control("submit").click();
    const blocked = control("merge").disabled;
    RepoTown.advanceTime(v.debugId, { game: 40 });
    const revised = pull().timeline.at(-1)?.text;
    const awaitingReview = control("merge").disabled;
    control("reviewChanges").click();
    control("approve").click();
    control("submit").click();
    control("merge").click();
    return { ready, blocked, revised, awaitingReview, pull: pull().state, issue: v.world.model.byId.get("clock").state };
  });
  assert.deepEqual(result, { ready: "open", blocked: true, revised: "Copilot pushed changes to address review feedback",
    awaitingReview: true, pull: "merged", issue: "closed" });
});

cityTest("saved searches share results with counters and Clover across updates, reload and removal", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown, document }) => {
    const v = town.viewer, ui = v.ui;
    const update = n => v.update({ name: "sample/test", pulls: [
      { id: "draft", state: "draft", review: "pending" },
      ...Array.from({ length: n }, (_, i) => ({ id: "open" + i, state: "open", review: "pending", checks: "failure" }))
    ] });
    const items = () => [...v.el.querySelectorAll(".ccity-pick-items button")].map(b => b.dataset.id);
    const pick = key => { v.pickVital(key); const rows = items(); v.closeVital(); return rows; };
    update(1);
    const out = { points: ui.points, drafts: pick("drafts"), reviews: pick("awaitingReview") };
    const manifest = state => ({ version: 1, id: "example", contributes: [
      { id: "failed", point: "picker.views", view: { heading: "Failed PRs", filter: { kind: "pull", state, checks: "failure" } } },
      { id: "chip", point: "hud.widgets", widget: { type: "counter", picker: "failed", label: "Failed PRs" } }
    ] });
    const ext = ui.install(manifest("open"));
    const chip = v.el.querySelector('[data-pick="failed"]');
    chip.click();
    update(2); await ui.ready;
    out.updated = [chip.querySelector("b").textContent, items(), v.pickingVital()];
    const invalid = manifest("draft");
    invalid.contributes[0].view.filter.ready = true;
    try { ext.reload(invalid); } catch (err) {
      out.retained = [err instanceof TypeError && ui.diagnostics.at(-1).message === err.message && err.message.includes(".view.filter.state:"),
        chip.isConnected, v.pickingVital(), items()];
    }
    const other = ui.install({ version: 1, id: "other", contributes: [
      { id: "original", point: "picker.views", view: { heading: "Original", filter: { kind: "pull" } } }
    ] });
    try { other.reload({ ...manifest("draft"), id: "other" }); } catch {
      out.duplicate = [RepoTown.query("town", { what: "ui", match: "other" }).diagnostics.items[0],
        ui.searches.some(s => s.id === "original"), v.pickingVital()];
    }
    chip.click();
    out.focus = document.activeElement === chip;
    ext.reload(manifest("draft"));
    out.empty = !v.pickVital("failed") && !v.guide("list:failed");
    ext.reload(manifest("open"));
    out.guide = [v.guide("list:failed").label, items()];
    ext.dispose();
    out.removed = !v.pickingVital() && !v.guide("list:failed") && !v.el.querySelector('[data-pick="failed"]');
    return out;
  });
  assert.deepEqual(result, {
    points: ["hud.widgets", "minimap.layers", "picker.views", "inspector.sections", "session.context", "alerts", "legend.items", "brands", "actions", "session.review", "interactions", "dialog.fields", "dialog.timeline", "dialog.labels", "dialog.users", "dialog.actions", "dialog.views", "lots", "craft.recipes", "issue.templates", "lots.actions", "navigation.groups", "queue.review", "minimap.attention", "crafting.tabs", "city.bars", "notifications.filters", "queue.cards", "ui.locales", "settings.controls", "session.prompts", "city.layers", "tooltip.fields", "clover.projections", "dashboards", "projects", "metrics", "city.tiles", "city.cutScenes", "city.cutSceneGraphics", "city.cards", "city.decks", "city.cardGames"],
    drafts: ["draft"], reviews: ["open0"], updated: ["2", ["open0", "open1"], "failed"],
    retained: [true, true, "failed", ["open0", "open1"]],
    duplicate: [{ id: "other", contribution: "failed", reason: "duplicate", path: "extension.contributes[0].id" }, true, "failed"],
    focus: true, empty: true, guide: ["Search failed prs", ["open0", "open1"]], removed: true,
  });
});

cityTest("live pickers keep filter text and focus across the eight-item threshold", async ({ evaluate }) => {
  const result = await evaluate(({ town, document, RepoTown }) => {
    const v = town.viewer, filter = v.el.querySelector(".ccity-pick-filter");
    const update = length => v.update({ name: "sample/test", pulls: [{ id: "pr", state: "draft" }],
      issues: Array.from({ length }, (_, i) => ({ id: "issue" + i, title: "Report " + i })) });
    const rows = () => [...v.el.querySelectorAll(".ccity-pick-items button")].map(b => b.dataset.id);
    const key = key => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    const type = value => { filter.value = value; filter.dispatchEvent(new Event("input")); };
    update(9);
    v.pickVital("issues");
    update(8);
    const out = { focused: !filter.hidden && document.activeElement === filter };
    update(9);
    type("Report 2");
    key("ArrowDown");
    const filtered = RepoTown.query("town", "navigation");
    out.filtered = [filtered.focused.id, filtered.controls.map(c => c.id), filtered.controlCount];
    update(8);
    out.shrunk = [filter.hidden, rows(), document.activeElement.dataset.id];
    key("ArrowUp");
    type("Report 8");
    out.empty = [document.activeElement === filter, v.el.querySelector(".ccity-pick-empty")?.textContent];
    update(9);
    out.grown = [filter.value, rows()];
    v.pickVital("drafts");
    out.switched = [filter.hidden, filter.value, document.activeElement.dataset.id];
    return out;
  });
  assert.deepEqual(result, {
    focused: true, filtered: ["issue2", ["picker.filter", "issue2"], 2],
    shrunk: [false, ["issue2"], "issue2"], empty: [true, "No matches"],
    grown: ["Report 8", ["issue8"]], switched: [true, "", "pr"],
  });
});

cityTest("picker bindings follow count and membership changes independently", async ({ evaluate }) => {
  const result = await evaluate(async ({ town }) => {
    const v = town.viewer, ui = v.ui;
    const update = (...failed) => v.update({ name: "sample/test", pulls: ["one", "two"].map(id =>
      ({ id, state: "open", checks: failed.includes(id) ? "failure" : "success" })) });
    const count = { pickerCount: "failed" };
    const manifest = checks => ({ version: 1, id: "sample", contributes: [
      { id: "badge", point: "hud.widgets", widget: { type: "badge", title: "Check count", value: count,
        visible: { pickerCount: "checksFailing", above: 0 }, highlight: { when: { ...count, equals: 2 }, tone: "fail" } } },
      { id: "hint", point: "inspector.sections", widget: { type: "section", visible: { itemInPicker: "failed" },
        value: { when: { itemInPicker: "checksFailing" }, then: "Checks failed", else: "Checks passed" } } },
      { id: "failed", point: "picker.views", view: { heading: "Check results", filter: { kind: "pull", checks } } }
    ] });
    update("one");
    const ext = ui.install(manifest("failure"));
    v.el.querySelector('.ccity-sr [data-id="one"]').dispatchEvent(new MouseEvent("click", { altKey: true }));
    const snapshot = async () => {
      await ui.ready;
      const badge = v.el.querySelector('[title="Check count"]');
      if (badge) assertHighlight(badge);
      return [badge?.textContent ?? null, !!badge?.classList.contains("ccity-live-error"),
        v.el.querySelector(".ccity-details[open] .ccity-inspector section")?.textContent ?? null];
    };
    function assertHighlight(badge) {
      const highlighted = badge.textContent === "2";
      if ((getComputedStyle(badge).outlineStyle === "dashed") !== highlighted ||
          badge.hasAttribute("aria-description") !== highlighted) throw new Error("Missing or stale non-color highlight");
    }
    const out = [await snapshot()];
    update("two"); out.push(await snapshot());
    update("one", "two"); out.push(await snapshot());
    update(); out.push(await snapshot());
    ext.reload(manifest("success")); out.push(await snapshot());
    update("two"); out.push(await snapshot());
    ext.dispose(); out.push(await snapshot());
    return out;
  });
  assert.deepEqual(result, [
    ["1", false, "Checks failed"], ["1", false, null], ["2", true, "Checks failed"], [null, false, null],
    [null, false, "Checks passed"], ["1", false, "Checks passed"], [null, false, null],
  ]);
});

cityTest("alert and legend pickers retain their labels, keyboard focus and live matches", async ({ evaluate, send }) => {
  await evaluate(async window => {
    const v = window.town.viewer;
    window.changeIssues = async (...ids) => {
      v.update({ name: "sample/test", issues: ids.map(id => ({ id, title: id })) });
      await v.ui.ready;
    };
    await window.changeIssues("first", "second");
    v.ui.install({ version: 1, id: "lesson", contributes: [
      { id: "notice", point: "alerts", widget: { type: "badge", value: { template: "Open: {openIssues}" }, picker: "issues" } },
      { id: "key", point: "legend.items", item: { markers: [{ tone: "ok" }], value: "Issue plots", picker: "plots" } },
      { id: "plots", point: "picker.views", view: { heading: "Issue plots", filter: { kind: "issue" } } }
    ] });
    await v.ui.ready;
    v.el.querySelector(".ccity-legend").open = true;
    window.triggers = [...v.el.querySelectorAll(".ccity-alert-action button, .ccity-legend button[data-pick=plots]")];
  });
  assert.deepEqual(await evaluate(({ triggers }) => [
    triggers[0].previousElementSibling.getAttribute("role"), triggers[0].previousElementSibling.textContent,
    !!triggers[0].closest("[role=alert]"), triggers[1].textContent
  ]), ["alert", "Open: 2", false, "Issue plots"]);
  for (const i of [0, 1]) {
    await evaluate(({ triggers }, i) => triggers[i].focus(), i);
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
    assert.deepEqual(await evaluate(({ town, triggers, document }, i) => [town.viewer.pickingVital(), triggers[i].ariaExpanded, document.activeElement.dataset.id], i),
      [i ? "plots" : "issues", "true", "first"]);
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape" });
    assert.ok(await evaluate(({ document, triggers }, i) => document.activeElement === triggers[i] && triggers[i].ariaExpanded === "false", i));
  }
  assert.deepEqual(await evaluate(async ({ triggers, changeIssues, document, town }) => {
    triggers[1].click();
    await changeIssues("second");
    const focused = document.activeElement.dataset.id;
    document.activeElement.click();
    triggers[0].click();
    const selected = document.querySelector(".ccity-pick-items [aria-pressed=true]")?.dataset.id;
    await changeIssues();
    const empty = [town.viewer.pickingVital(), ...triggers.map(b => b.disabled), triggers[0].previousElementSibling.textContent];
    await changeIssues("third");
    return [focused, selected, empty, ...triggers.map(b => b.isConnected && !b.disabled)];
  }), ["second", "second", [null, true, true, "Open: 0"], true, true]);
});

cityTest("read-only replay details load on dialog open, keep the excerpt on errors and render current text literally", async ({ evaluate, send, waitForNavigation }) => {
  let calls = 0;
  const preview = await startPreview({ port: 0, multiplayer: { port: 0, host: "127.0.0.1",
    replay: { name: "sample/test", stars: 1, issues: [{ id: "issue-1", number: 1, title: "Recorded title", body: "First sentence." }] } },
    async resolveReplayItem(_repo, { id }) {
      if (++calls === 1) throw Error("Offline");
      return { title: `Current ${id}`, body: "More text <b>here</b>" };
    } });
  try {
    const loaded = waitForNavigation();
    await send("Page.navigate", { url: preview.play });
    await loaded;
    assert.deepEqual(await evaluate(async window => {
      for (let i = 0; i < 100 && !window.town?.viewer; i++) await new Promise(r => setTimeout(r, 20));
      const v = window.town.viewer;
      await v.ui.ready;
      window.citySim.skin("daylight");
      v.select("issue-1");
      v.el.querySelector(".ccity-sr [data-id=branch]").dispatchEvent(new MouseEvent("click", { altKey: true }));
      const dialog = v.el.querySelector(".ccity-details");
      const disabled = dialog.querySelector(".ccity-stars").disabled;
      dialog.close();
      return [window.location.hash, disabled, v.el.textContent.includes("Replay (read only)")];
    }), ["", true, true]);
    assert.equal(calls, 0);
    assert.deepEqual(await evaluate(async ({ town, citySim }) => {
      const v = town.viewer, dialog = v.el.querySelector(".ccity-details");
      v.el.querySelector(".ccity-sr [data-id=issue-1]").dispatchEvent(new MouseEvent("click", { altKey: true }));
      const button = dialog.querySelector('[data-control="replay.item"]');
      async function settled() {
        await Promise.resolve();
        for (let i = 0; i < 100 && button.disabled; i++) await new Promise(r => setTimeout(r, 20));
      }
      await settled();
      const offline = dialog.textContent.includes("Offline") && dialog.querySelector("article p").textContent === "First sentence." && !button.disabled;
      citySim.skin("night");
      button.click();
      await settled();
      const current = button.nextElementSibling;
      const result = [offline, current.textContent, !current.querySelector("b"), v.world.resolve("issue-1").body];
      button.click();
      dialog.close();
      for (let i = 0; i < 100 && current.isConnected; i++) await new Promise(r => setTimeout(r, 20));
      return [...result, current.hidden, current.isConnected];
    }), [true, "Current issue-1More text <b>here</b>", true, "First sentence.", true, false]);
    assert.equal(calls, 2);
  } finally { preview.server.close(); }
});

cityTest("work dialogs show state, branch direction and safe descriptions across navigation", async ({ evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 700, deviceScaleFactor: 1, mobile: false });
  assert.deepEqual(await evaluate(({ town }) => {
    const v = town.viewer, d = v.el.querySelector(".ccity-details");
    const branch = "fix/" + "a".repeat(120);
    v.update({ name: "sample/test", issues: [{ id: "bug", state: "closed", closeReason: "not planned", body: "Original" }],
      pulls: [{ id: "fix", title: "Fix", number: 12, branch, base: "release", state: "draft", author: "mona",
        closes: "bug", body: "Try \x60run\x60\n\n- <img src=x>\n- Done" }] });
    v.el.querySelector(".ccity-sr [data-id=fix]").dispatchEvent(new MouseEvent("click", { altKey: true }));
    const state = () => d.querySelector(".ccity-work-state").textContent;
    const out = [state(), d.querySelector(".ccity-work-meta").textContent === "Draftrelease\u2190" + branch,
      d.querySelector("article header").textContent, d.querySelector("article code").textContent,
      d.querySelector("li").textContent, !d.querySelector("li img"), d.scrollWidth === d.clientWidth];
    d.querySelector("[data-relation=closes]").click();
    return [...out, state(), !d.querySelector(".ccity-work-meta code"), d.querySelector("article p").textContent];
  }), ["Draft", true, "Mona", "run", "<img src=x>", true, true, "Closed as not planned", true, "Original"]);
});

cityTest("parent links appear without interaction, yield to explicit layers and follow updates", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer;
    const show = async linked => {
      v.update({ name: "demo/repo", issues: [{ id: "parent" },
        { id: "child", related: linked ? [{ relation: "parent", ref: "parent" }] : [] }] });
      await frames2();
      return v.snapshot();
    };
    const plain = await show(false), linked = await show(true);
    const layer = v.el.querySelector('[data-layer="repotown.hud:layers.closes"]');
    const automatic = !v.selected && !layer.checked && linked !== plain;
    layer.click(); await frames2();
    const manual = v.snapshot(), hidden = manual === await show(false);
    await show(true);
    layer.click(); await frames2();
    return [automatic, hidden, v.snapshot() === linked, await show(false) === plain];
  }), [true, true, true, true]);
});

cityTest("city layers draw independent street circuits and track extensions and town updates", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer, panel = v.el.querySelector(".ccity-layers"), canvas = v.el.querySelector(".ccity-labels");
    const update = include => v.update({ name: "demo/repo", issues: [{ id: "issue", number: 12 }],
      pulls: [{ id: "fix", number: 14, closes: "issue" }], runs: include ? [{ id: "build" }] : [],
      flows: [{ from: "branch", to: "issue", label: "publishes" }] });
    const manifest = name => ({ version: 1, id: "team.delivery", contributes: [{
      id: "publishing", point: "city.layers", layer: { name, tone: "info", enabled: true, flow: "publishes",
        connections: [{ from: "#12", to: "build" }, { from: "branch", to: "issue" }] }
    }] });
    update(true);
    v.el.querySelector('[title="Layers"]').click();
    const input = key => panel.querySelector('[data-layer="' + key + '"]');
    const builtIn = () => input("repotown.hud:layers.closes"), custom = () => input("team.delivery:publishing");
    await frames2();
    const baseline = v.snapshot(), labels = canvas.toDataURL();
    const result = [panel.open, builtIn().checked, builtIn().nextElementSibling.textContent,
      builtIn().parentElement.lastChild.textContent, !panel.querySelector("details, ul")];
    builtIn().click(); await frames2();
    const single = v.snapshot();
    if (canvas.toDataURL() !== labels) throw new Error("Street wires painted on top of the 3D scene");
    const ext = v.ui.install(manifest("Publishing")); await frames2();
    result.push(single !== baseline, custom().checked, custom().parentElement.lastChild.textContent, v.snapshot() !== single);
    custom().click(); await frames2();
    result.push(v.snapshot() === single);
    ext.reload(manifest("Renamed")); await frames2();
    result.push(!custom().checked, panel.innerText.includes("Renamed"));
    custom().click(); update(false); await frames2();
    result.push(custom().parentElement.lastChild.textContent);
    ext.dispose(); update(true); await frames2();
    result.push(!custom(), builtIn().checked);
    builtIn().click(); panel.querySelector("button").click(); await frames2();
    return [...result, !panel.open, v.snapshot() === baseline];
  }), [true, false, "Closing PRs", "1", true, true, true, "2", true, true, true, true, "1", true, true, true, true]);
});

cityTest("Episode graph loads on demand, follows enabled layers and tours back to a tile", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town, frames2, performance }) => {
    const v = town.viewer, panel = v.el.querySelector(".ccity-layers");
    const get = selector => v.el.querySelector(selector);
    const wait = async predicate => {
      for (let i = 0; i < 240; i++) {
        if (predicate()) return;
        await frames2();
      }
      throw new Error(panel.innerText);
    };
    const update = withRun => v.update({ name: "octo/home", issues: [{ id: "bug", title: "Bug" }],
      pulls: [{ id: "fix", title: "Fix", closes: "bug" }], runs: withRun ? [{ id: "ci", name: "Checks", for: "fix" }] : [] });
    update(true);
    performance.clearResourceTimings();
    v.el.querySelector('[title="Layers"]').click();
    await frames2();
    const loaded = () => performance.getEntriesByType("resource").some(entry => entry.name.endsWith("/ui/episode-graph.js"));
    const out = [loaded()];
    get('[data-graph="graph"]').click();
    const count = () => get(".ccity-graph-caption")?.textContent;
    await wait(() => count() === "Tiles: 3 · Connections: 2");
    const canvas = get(".ccity-graph-stage canvas");
    out.push(loaded(), !canvas.getContext("webgl").isContextLost(), get('[data-layer$="episodes"]').checked);
    get('[title="Layers"]').click();
    get('[data-layer$="closes"]').click();
    await wait(() => count() === "Tiles: 3 · Connections: 3");
    get('[data-layer$="episodes"]').click();
    await wait(() => count() === "Tiles: 2 · Connections: 1");
    out.push(!get('[data-tile="0:ci"]'));
    get('[data-layer$="closes"]').click();
    await wait(() => !get("[data-tile]") && get(".ccity-graph-notice").textContent.startsWith("No connections"));
    get('[data-layer$="episodes"]').click();
    await wait(() => count() === "Tiles: 3 · Connections: 2");
    update(false);
    await wait(() => count() === "Tiles: 2 · Connections: 1");
    get('[title="Next connection"]').click();
    out.push(count(), get('[data-tile][aria-pressed="true"]').dataset.tile);
    get('[title="Show in town"]').click();
    await frames2();
    return [...out, panel.open, v.glowing()];
  }), [false, true, true, true, true, "Fix → Bug · Episodes · closes", "0:bug", false, "bug"]);
});

cityTest("The map view icon cycles through both graphs and back without opening Layers", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, frames2, document }) => {
    const v = town.viewer, get = selector => v.el.querySelector(selector);
    v.update({ name: "octo/home", issues: [{ id: "bug", title: "Bug" }],
      pulls: [{ id: "fix", title: "Fix", closes: "bug" }] });
    const cycle = get('.ccity-bar [aria-label="Switch to episode graph"]');
    const panel = get(".ccity-layers"), townCanvas = get(".ccity-gl");
    const icons = new Set(), views = [];
    const click = async ready => {
      icons.add(cycle.querySelector("svg").innerHTML);
      cycle.click();
      for (let i = 0; i < 240 && !ready(); i++) await frames2();
      if (!ready()) throw Error(get(".ccity-graph-notice")?.textContent || cycle.title);
      views.push([cycle.getAttribute("aria-label"), panel.open, document.activeElement === cycle]);
    };
    cycle.focus();
    await click(() => get('[data-tile="0:bug"]'));
    const graphCanvas = get(".ccity-graph-stage canvas");
    const episode = !get('[data-tile="0:branch"]') && get('[data-layer$="episodes"]').checked;
    await click(() => get('[data-tile="0:branch"]'));
    const townGraph = get(".ccity-graph-stage canvas") === graphCanvas && !!get('[data-layer="membership"]');
    await click(() => !get(".ccity-graph-stage"));
    const restored = get(".ccity-gl") === townCanvas && !get('[data-layer$="episodes"]').checked;
    return { views, icons: icons.size, episode, townGraph, restored };
  });
  assert.deepEqual(result, { views: [["Switch to town graph", false, true], ["Switch to isometric view", false, true],
    ["Switch to episode graph", false, true]], icons: 3, episode: true, townGraph: true, restored: true });
});

cityTest("Graph views share the town map, HUD, camera controls and selected building", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown, document, frames2, KeyboardEvent }) => {
    const v = town.viewer, get = selector => v.el.querySelector(selector);
    const map = get(".ccity-map"), hud = get(".ccity-hud"), foot = get(".ccity-foot"), canvas = get(".ccity-gl");
    const layers = get('[title="Layers"]'), panel = get(".ccity-layers");
    const control = key => hud.querySelector(`[aria-keyshortcuts="${key}"]`);
    const hit = el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    };
    v.update({ name: "octo/home", issues: [{ id: "bug", title: "Bug" }],
      pulls: [{ id: "fix", title: "Fix", closes: "bug" }] });
    v.select("bug");
    layers.click();
    await frames2();
    panel.querySelector('[data-graph="towngraph"]').click();
    const tile = () => get('[data-tile="0:bug"]');
    for (let i = 0; i < 240 && !tile(); i++) await frames2();
    const stage = get(".ccity-graph-stage"), hall = get('[data-tile="0:branch"]');
    const shared = !panel.open && stage.parentElement === map && stage.clientWidth === map.clientWidth &&
      stage.clientHeight === map.clientHeight && document.activeElement === stage &&
      get(".ccity-hud") === hud && get(".ccity-foot") === foot && hit(layers) && hit(control("Plus"));
    const selected = tile().getAttribute("aria-pressed");
    const size = tile().offsetWidth;
    control("Plus").click();
    const zoomed = tile().offsetWidth > size;
    control("0").click();
    const fitted = tile().offsetWidth === size, before = tile().style.transform;
    control("R").click();
    for (let i = 0; i < 240 && tile().style.transform === before; i++) await frames2();
    const rotated = tile().style.transform !== before;
    layers.click();
    const options = panel.open && panel.querySelector("select").checkVisibility();
    panel.querySelector("form button").click();
    await frames2();
    const resumed = !panel.open && stage.isConnected && hit(hall);
    hall.click();
    const selection = () => RepoTown.query(v.debugId, "state").selected;
    const centered = selection() === "branch" && hall.getAttribute("aria-pressed") === "true";
    stage.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await frames2();
    const restored = !stage.isConnected && get(".ccity-gl") === canvas && document.activeElement === canvas &&
      get(".ccity-hud") === hud && selection() === "branch" && v.camera().yaw === 135;
    return { shared, selected, zoomed, fitted, rotated, options, resumed, centered, restored };
  });
  assert.deepEqual(result, { shared: true, selected: "true", zoomed: true, fitted: true, rotated: true,
    options: true, resumed: true, centered: true, restored: true });
});

cityTest("Graph views support pinch zoom, touch panning and tile taps", async ({ evaluate, send }) => {
  await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer;
    v.update({ name: "octo/home", issues: [{ id: "bug", title: "Bug" }],
      pulls: [{ id: "fix", title: "Fix", closes: "bug" }] });
    v.el.querySelector('[aria-label="Switch to episode graph"]').click();
    for (let i = 0; i < 240 && !v.el.querySelector('[data-tile="0:bug"]'); i++) await frames2();
  });
  const touch = (type, touchPoints) => send("Input.dispatchTouchEvent", { type, touchPoints });
  const measure = () => evaluate(({ town, document }) => {
    const tile = town.viewer.el.querySelector('[data-tile="0:bug"]');
    const r = tile.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width,
      selected: tile.getAttribute("aria-pressed"), hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.dataset.tile };
  });
  for (const kind of ["episode", "town"]) {
    if (kind === "town") {
      await evaluate(async ({ town, frames2 }) => {
        town.viewer.el.querySelector('[aria-label="Switch to town graph"]').click();
        for (let i = 0; i < 240 && !town.viewer.el.querySelector('[data-tile="0:branch"]'); i++) await frames2();
      });
    }
    if (kind === "episode") {
      const tile = await measure();
      await touch("touchStart", [{ x: tile.x, y: tile.y, id: 4 }]);
      await touch("touchEnd", []);
      assert.equal((await measure()).selected, "true", "tapping a tile selects it");
    }
    const before = await measure();
    const x = before.x, y = before.y;
    assert.equal(before.hit, "0:bug", `${kind}: pinch starts on a tile`);
    await touch("touchStart", [{ x, y, id: 1 }]);
    await touch("touchStart", [{ x, y, id: 1 }, { x: x + 80, y, id: 2 }]);
    await touch("touchMove", [{ x: x - 30, y, id: 1 }, { x: x + 110, y, id: 2 }]);
    await evaluate(async ({ frames2 }) => { await frames2(); });
    const zoomed = await measure();
    assert.ok(Math.abs(zoomed.width / before.width - 1.75) < 0.02, `${kind}: pinch zoom`);
    assert.ok(Math.abs(zoomed.x - (x - 30)) < 2, `${kind}: pinch anchor`);
    await touch("touchMove", [{ x: x - 10, y, id: 1 }, { x: x + 90, y, id: 2 }]);
    await evaluate(async ({ frames2 }) => { await frames2(); });
    const zoomedOut = await measure();
    assert.ok(zoomedOut.width < zoomed.width && zoomedOut.width > before.width, `${kind}: pinch zooms out`);
    await touch("touchEnd", [{ x: x - 10, y, id: 1 }]);
    const liftedOne = await measure();
    await touch("touchMove", [{ x: x + 110, y: y + 15, id: 2 }]);
    await evaluate(async ({ frames2 }) => { await frames2(); });
    const continued = await measure();
    assert.ok(Math.abs(continued.x - liftedOne.x - 20) < 2 && Math.abs(continued.y - liftedOne.y - 15) < 2,
      `${kind}: remaining finger pans without jumping`);
    await touch("touchEnd", [{ x: x + 110, y: y + 15, id: 2 }]);
    assert.equal((await measure()).selected, before.selected, `${kind}: pinch does not select a tile`);
    const lifted = await measure();
    await touch("touchStart", [{ x: lifted.x, y: lifted.y, id: 3 }]);
    await touch("touchMove", [{ x: lifted.x + 20, y: lifted.y + 15, id: 3 }]);
    await evaluate(async ({ frames2 }) => { await frames2(); });
    const panned = await measure();
    assert.ok(Math.abs(panned.x - lifted.x - 20) < 2 && Math.abs(panned.y - lifted.y - 15) < 2,
      `${kind}: one finger pans without jumping`);
    await touch("touchEnd", [{ x: lifted.x + 20, y: lifted.y + 15, id: 3 }]);
    assert.equal((await measure()).selected, before.selected, `${kind}: drag does not select a tile`);
  }
});

cityTest("Live graph updates keep settled tiles and the player's zoom while routing new links", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, frames2, document }) => {
    const v = town.viewer, get = selector => v.el.querySelector(selector);
    const update = (ids, closes) => v.update({ name: "octo/home", issues: ids.map(id => ({ id, title: id })),
      pulls: [{ id: "fix", title: "Fix", closes }] });
    const wait = async text => {
      for (let i = 0; i < 240; i++) {
        await frames2();
        if (get(".ccity-graph-caption")?.textContent === text) return;
      }
      throw Error(get(".ccity-graph-notice")?.textContent || get(".ccity-graph-caption")?.textContent);
    };
    update(["a", "b"], "a");
    get('[title="Layers"]').click();
    get('[data-layer$="closes"]').click();
    get('[data-graph="towngraph"]').click();
    await wait("Tiles: 6 · Connections: 6");
    const tile = id => get(`[data-tile="0:${id}"]`);
    v.zoom(1.4);
    tile("b").focus();
    const pose = () => ["branch", "b", "fix"].map(id => [tile(id).style.transform, tile(id).style.width]);
    const initial = pose();
    update(["b", "a"], null);
    await wait("Tiles: 6 · Connections: 5");
    const rewired = pose();
    update(["b", "c", "d"], "c");
    await wait("Tiles: 7 · Connections: 7");
    const positions = [...v.el.querySelectorAll("[data-tile]")].map(el => el.style.transform);
    return { initial, rewired, grown: pose(), distinct: new Set(positions).size, focused: document.activeElement === tile("b"),
      removed: !tile("a"), added: !!tile("c") && !!tile("d") };
  });
  assert.deepEqual(result.rewired, result.initial);
  assert.deepEqual(result.grown, result.initial);
  assert.equal(result.distinct, 7);
  assert.ok(result.focused && result.removed && result.added);
});

cityTest("Episode graph extends the grid, moves tiles, then draws the routes and keeps a tour across layouts", async ({ evaluate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 720, deviceScaleFactor: 1, mobile: false });
  const result = await evaluate(async window => {
    const { town, frames2 } = window, v = town.viewer, get = selector => v.el.querySelector(selector);
    v.update({ name: "octo/home", issues: [{ id: "bug", title: "Bug" }],
      pulls: [{ id: "fix", title: "Fix", closes: "bug" }], runs: [{ id: "ci", name: "Checks", for: "fix" }] });
    get('[title="Layers"]').click();
    await frames2();
    // Step the animation independently of the time spent in the layout worker.
    const raf = window.requestAnimationFrame.bind(window), frames = new Map();
    let now = 0, id = 0;
    window.performance.now = () => now;
    window.requestAnimationFrame = callback => { frames.set(++id, callback); return id; };
    window.cancelAnimationFrame = key => frames.delete(key);
    const at = ms => {
      now = ms;
      const batch = [...frames.values()];
      frames.clear();
      for (const draw of batch) draw(now);
    };
    const wait = async ready => {
      for (let i = 0; i < 240; i++) {
        at(now);
        if (ready()) return;
        await new Promise(raf);
      }
      throw new Error(get(".ccity-layers").innerText);
    };
    get('[data-graph="graph"]').click();
    const tile = () => get('[data-tile="0:bug"]');
    await wait(tile);
    const position = () => tile().style.transform;
    const grid = get(".ccity-graph-grid"), lot = position(), initial = grid.style.clipPath;
    at(200);
    const extending = grid.style.clipPath !== initial && grid.style.clipPath !== "none" && position() === lot;
    at(700);
    const moving = position(), extended = grid.style.clipPath === "none";
    const canvas = get(".ccity-graph-stage canvas"), gl = canvas.getContext("webgl");
    const pixels = new Uint32Array(canvas.width * canvas.height);
    const ink = ms => {
      at(ms);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(pixels.buffer));
      return pixels.reduce((count, pixel) => count + Number(pixel !== 0), 0);
    };
    const houses = ink(1022), settled = position();
    const partial = ink(1200), finished = ink(1400);
    const still = position() === settled;
    get('[title="Layers"]').click();
    const closes = get('[data-layer$="closes"]');
    closes.click();
    await wait(() => get(".ccity-graph-caption").textContent.endsWith("Connections: 3"));
    const stable = position() === settled && get(".ccity-graph-overlay").style.opacity === "1";
    closes.click();
    await wait(() => get(".ccity-graph-caption").textContent.endsWith("Connections: 2"));
    get('[title="Next connection"]').click();
    at(1900);
    const selected = () => get("[data-tile][aria-pressed=true]")?.dataset.tile;
    const before = position(), mode = get(".ccity-graph-options select");
    mode.value = "LR";
    mode.dispatchEvent(new Event("change"));
    await wait(() => !get(".ccity-graph-notice").textContent);
    const anchored = position() === before;
    at(2900);
    return { extending, extended, moved: moving !== lot && moving !== settled, still, stable, houses, partial, finished,
      anchored, reflowed: position() !== before, selected: selected(), stop: get(".ccity-graph-caption").textContent };
  });
  const { houses, partial, finished, ...motion } = result;
  assert.ok(houses > 0 && houses < partial && partial < finished, JSON.stringify(result));
  assert.deepEqual(motion, { extending: true, extended: true, moved: true, still: true, stable: true, anchored: true, reflowed: true,
    selected: "0:bug", stop: "Fix → Bug · Episodes · closes" });
});

cityTest("Town graph scopes tiles by island and connects upstream repositories independently of episodes", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town, RepoTown, document, frames2 }) => {
    town.destroy();
    const data = name => ({ name, host: false, issues: [{ id: "same", title: name }] });
    const city = RepoTown.mount(document.querySelector("main"), {
      data: { ...data("octo/home"), dependencies: [{ id: "pkg", upstream: "OCTO/away" }, { id: "lib", upstream: "octo/lib" }] },
      game: RepoTown.defineGame({ maxRepos: 2 }), islands: true, neighbors: [{ data: data("octo/away") }], motion: false,
    });
    try {
      const v = city.viewer, panel = v.el.querySelector(".ccity-layers"), get = selector => v.el.querySelector(selector);
      await v.ui.ready;
      v.el.querySelector('[title="Layers"]').click();
      await frames2();
      const episodes = get('[data-layer$="episodes"]');
      episodes.click();
      get('[data-graph="towngraph"]').click();
      const wait = async predicate => {
        for (let i = 0; i < 240; i++) {
          if (predicate()) return;
          await frames2();
        }
        throw new Error(panel.innerText);
      };
      const repos = () => [...v.el.querySelectorAll(".ccity-graph-repo")].map(el => el.textContent).sort();
      await wait(() => repos().length === 3);
      get('[title="Layers"]').click();
      const out = [repos(), episodes.checkVisibility(), get('[data-layer="upstream"]').parentElement.lastChild.textContent,
        get('[data-tile="0:same"]').title, get('[data-tile="1:same"]').title];
      get('[data-layer="membership"]').click();
      await wait(() => get(".ccity-graph-caption").textContent.endsWith("Connections: 2"));
      get('[title="Next connection"]').click();
      out.push(get('[data-tile][aria-pressed="true"]').dataset.tile);
      get('[title="Next connection"]').click();
      out.push(get('[title="Show in town"]').hidden);
      get('[data-layer="upstream"]').click();
      await wait(() => repos().length === 2);
      out.push(get('[title="Next connection"]').disabled);
      panel.close();
      get('[data-tile="1:same"]').click();
      get('[title="Layers"]').click();
      get('[title="Show in town"]').click();
      await frames2();
      return [...out, city.viewer.model.name, city.viewer.glowing()];
    } finally { city.destroy(); }
  }), [["octo/away", "octo/home", "octo/lib"], false, "2", "octo/home · Issue · octo/home · open",
    "octo/away · Issue · octo/away · open", "1:branch", true, true, "octo/away", "same"]);
});

cityTest("Episodes filters synthetic work components without inventing workflow runs", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer;
    v.update({ name: "synthetic/graph", issues: [{ id: "bug", title: "Bug" }],
      pulls: [{ id: "patch", title: "Patch", closes: "bug" }],
      runs: [{ id: "ci", name: "Checks", for: "patch", status: "success" }],
      agents: ["a", "b"].map(id => ({ id, engine: "copilot" })),
      flows: [{ from: "a", to: "b", label: "gh-aw-episode", active: false }] });
    v.el.querySelector('[title="Layers"]').click(); await frames2();
    const panel = v.el.querySelector(".ccity-layers");
    const input = panel.querySelector('[data-layer="repotown.hud:layers.episodes"]');
    input.click(); await frames2();
    const count = () => input.parentElement.lastChild.textContent;
    const select = panel.querySelector(".ccity-episodes select");
    const out = [count(), [...select.options].map(option => option.textContent)];
    select.selectedIndex = 2; select.dispatchEvent(new Event("change")); await frames2();
    return [...out, count(), v.world.episodes().runs];
  }), ["3", ["All episodes", "Work group 1", "Work group 2"], "2", 0]);
});

cityTest("inactive replicas redraw graph-only changes and preserve the selected work group across edge reordering", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); document.body.append(box);
    box.style.cssText = "position:fixed;inset:0";
    const flows = [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "d", to: "e" }];
    const server = RepoTown.createServer({ issues: [..."abcde"].map(id => ({ id })), flows });
    const { port1, port2 } = new MessageChannel();
    server.serve(port1);
    const client = RepoTown.connect(port2, { id: "viewer" });
    await client.ready;
    const v = RepoTown.view(box, null, { world: client, active: false, motion: false, sound: false });
    try {
      await v.ui.ready;
      box.querySelector('[title="Layers"]').click(); await frames2();
      const input = box.querySelector('[data-layer="repotown.hud:layers.episodes"]');
      input.click(); await frames2();
      const filter = box.querySelector(".ccity-episodes select");
      filter.selectedIndex = 1; filter.dispatchEvent(new Event("change")); await frames2();
      const count = () => input.parentElement.lastChild.textContent;
      const out = [count()];
      async function edit(...ops) {
        for (const op of ops) await client.transact([op]);
        server.flush();
        for (let i = 0; i < 30 && client.pending; i++) await frames2();
        await frames2();
        const revision = client.revision;
        const triangles = v.stats().triangles;
        const previous = client.episodes();
        for (let i = 0; i < 35; i++) server.step();
        server.flush();
        for (let i = 0; i < 30 && client.episodes() === previous; i++) await frames2();
        await frames2();
        out.push(client.revision === revision, count(), filter.selectedIndex);
        return v.stats().triangles < triangles;
      }
      await edit({ op: "delete", key: "flows/a>b" }, { op: "put", key: "flows/a>b", value: {} });
      const fewer = await edit({ op: "delete", key: "flows/b>c" });
      out.push(fewer);
      return out;
    } finally { v.destroy(); client.close(); server.close(); port1.close(); port2.close(); box.remove(); }
  }), ["2", true, "2", 1, true, "1", 2, true]);
});

cityTest("Episodes mines synthetic gameplay locally and resets when the repository changes", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town, frames2, RepoTown }) => {
    const v = town.viewer, agents = [
      { id: "a", name: "Report", engine: "copilot", workflow: { outputs: ["create-issue"] } },
      { id: "b", name: "Triage", engine: "copilot", workflow: { on: "issues", outputs: ["add-labels"] } }
    ];
    v.update({ name: "octo/city", agents });
    v.world.dispatch("a");
    v.el.querySelector('[title="Layers"]').click(); await frames2();
    const panel = v.el.querySelector(".ccity-layers");
    const input = panel.querySelector('[data-layer="repotown.hud:layers.episodes"]');
    input.click(); await frames2();
    const empty = input.parentElement.lastChild.textContent;
    RepoTown.advanceTime(v.debugId, { game: 10 }); await frames2();
    const out = [empty, input.checkVisibility(), input.parentElement.lastChild.textContent, v.world.episodes().runs];
    v.update({ name: "other/city", agents }); await frames2();
    return [...out, input.parentElement.lastChild.textContent, v.world.episodes().runs];
  }), ["0", true, "2", 2, "0", 0]);
});

cityTest("gh-aw episodes filter recorded street wires without mining on open", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); document.body.append(box);
    box.style.cssText = "position:fixed;inset:0";
    const data = { name: "octo/city", agents: ["Triage", "Fix", "Review"].map(name => ({ id: name, name, engine: "copilot" })) };
    let reads = 0;
    /** @type {{ runs: number, traits: object[], episodes: object[][], pending?: boolean, error?: boolean }} */
    let episodes = { runs: 0, traits: [], episodes: [], pending: true };
    const client = RepoTown.live({ token: "t".repeat(32), fetch: async url => {
      if (!url.endsWith("/state")) throw new Error("unexpected request");
      reads++;
      return Response.json({ mode: "read", repo: data.name, version: 1, data, episodes });
    } });
    await client.refresh();
    const v = RepoTown.view(box, null, { live: client, active: false, motion: false, sound: false });
    try {
      await v.ui.ready;
      box.querySelector('[title="Layers"]').click(); await frames2();
      const input = box.querySelector('[data-layer="repotown.hud:layers.episodes"]');
      const panel = box.querySelector(".ccity-layers");
      const count = () => input.parentElement.lastChild.textContent;
      input.click(); await frames2();
      const triangles = () => v.stats().triangles;
      const baseline = triangles(), out = [reads, count(), panel.innerText.includes("Mining recent runs")];
      episodes = { runs: 5, traits: [
        { from: "Triage", to: "Fix", trait: "dispatch_workflow", count: 2 },
        { from: "Fix", to: "Review", trait: "workflow_call", count: 1 }
      ], episodes: [
        [{ from: "Triage", to: "Fix", source: 1, target: 2, trait: "dispatch_workflow" },
         { from: "Fix", to: "Review", source: 2, target: 3, trait: "workflow_call" }],
        [{ from: "Triage", to: "Fix", source: 4, target: 5, trait: "dispatch_workflow" }]
      ] };
      await client.refresh(); await frames2();
      const all = triangles();
      out.push(reads, count(), all > baseline, panel.innerText.includes("Runs sampled: 5"));
      const filter = panel.querySelector("select");
      filter.selectedIndex = 1; filter.dispatchEvent(new Event("change")); await frames2();
      episodes.episodes[0].reverse();
      await client.refresh(); await frames2();
      out.push(filter.selectedIndex, count());
      filter.selectedIndex = 2; filter.dispatchEvent(new Event("change")); await frames2();
      out.push(count(), triangles() > baseline && triangles() < all);
      input.click(); await frames2();
      out.push(triangles() === baseline);
      input.click(); await frames2();
      episodes.episodes.reverse();
      episodes.error = true;
      await client.refresh(); await frames2();
      return [...out, reads, count(), panel.innerText.includes("out of date"), filter.selectedIndex];
    } finally { v.destroy(); box.remove(); }
  }), [1, "0", true, 2, "2", true, true, 1, "2", "1", true, true, 4, "1", true, 1]);
});

cityTest("Related work follows blockers to closing PRs and restores focus across hops and refreshes", async ({ evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 700, deviceScaleFactor: 1, mobile: false });
  assert.deepEqual(await evaluate(window => {
    const v = window.town.viewer, dialog = v.el.querySelector(".ccity-details");
    const update = links => v.update({ name: "octo/town", issues: [
      { id: "bug", number: 1, title: "Fix navigation", related: links ? [{ relation: "blockedBy", ref: "#3" }] : [] },
      { id: "prereq", number: 3, title: "Restore focus" }
    ], pulls: [{ id: "pr", number: 2, title: "Patch", closes: "prereq", reviewers: ["mona"],
      related: [{ relation: "mentions", ref: "other/town#1" }] }] });
    const edge = name => dialog.querySelector('[data-edge="' + name + '"]');
    const back = () => dialog.querySelector('[data-control="inspector.back"]');
    update(true); v.inspect("bug"); edge("blockedBy").click(); edge("closedBy").click();
    Object.assign(window, { update, edge, back });
    return [dialog.querySelector("h2").textContent, dialog.innerText.includes("Mona"),
      dialog.querySelector(".ccity-related a").href, dialog.scrollWidth === dialog.clientWidth];
  }),
    ["Patch #2", true, "https://github.com/other/town/issues/1", true]);
  assert.equal(await evaluate(({ back, update, document, edge }) => { back().click(); update(true); return document.activeElement === edge("closedBy"); }), true);
  assert.equal(await evaluate(({ back, document, edge }) => { back().click(); return document.activeElement === edge("blockedBy"); }), true);
  assert.equal(await evaluate(({ edge, update, back, document }) => {
    edge("blockedBy").click();
    update(false);
    return back().hidden && document.activeElement.matches('.ccity-back[aria-label="Close"]');
  }), true);
});

cityTest("phone dialogs slide in from the right and slide out through a round back button", async ({ evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  assert.deepEqual(await evaluate(async ({ town, getComputedStyle }) => {
    const v = town.viewer, dialog = v.el.querySelector(".ccity-details");
    v.update({ name: "octo/town", issues: [{ id: "bug", number: 1, title: "Fix navigation" }] });
    v.inspect("bug");
    const back = dialog.querySelector(".ccity-back"), r = back.getBoundingClientRect();
    const entry = getComputedStyle(dialog).animationName;
    back.click();
    const leaving = [dialog.open, getComputedStyle(dialog).animationName];
    await new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
    return [entry, r.width === r.height, getComputedStyle(back).borderRadius, back.textContent, back.getAttribute("aria-label"), ...leaving, dialog.classList.contains("ccity-leaving")];
  }), ["ccity-push", true, "50%", "", "Close", true, "ccity-pop", false]);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  assert.equal(await evaluate(({ town }) => {
    const v = town.viewer, dialog = v.el.querySelector(".ccity-details");
    v.inspect("bug");
    dialog.querySelector(".ccity-back").click();
    return dialog.open;
  }), false);
});

cityTest("inspector Closes follows model IDs and restores focus without changing selection", async ({ evaluate, send }) => {
  const enter = async () => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  };
  await evaluate(window => {
    const v = window.town.viewer, dialog = v.el.querySelector(".ccity-details");
    const update = closes => v.update({ name: "sample/test", issues: [
      { id: "first", title: "Same title", number: 7 }, { id: "second", title: "Same title", number: 9 }
    ], pulls: [{ id: "patch", title: "Fix", number: 8, closes }] });
    update("first");
    v.select("branch");
    const field = { type: "field", label: "Issue", value: { field: "itemCloses" } };
    v.ui.install({ version: 1, id: "sample", contributes: [
      { id: "plain", point: "inspector.sections", widget: field },
      { id: "link", point: "dialog.views", view: { target: "pull", rows: [{ ...field, relation: "closes" }] } }
    ] });
    v.el.querySelector(".ccity-sr [data-id=patch]").dispatchEvent(new MouseEvent("click", { altKey: true }));
    const links = () => [...dialog.querySelectorAll("dd button")];
    const builtIn = links()[0];
    builtIn.focus();
    update("second");
    Object.assign(window, { v, dialog, update, links, builtIn });
  });
  assert.deepEqual(await evaluate(({ links, document, builtIn, dialog }) => [links().length, document.activeElement === builtIn,
    [...dialog.querySelectorAll("dd")].filter(d => d.textContent === "Same title" && !d.children.length).length]), [2, true, 1]);
  await enter();
  assert.deepEqual(await evaluate(({ dialog, document, v }) => [dialog.querySelector("h2").textContent, document.activeElement.textContent,
    v.el.querySelector(".ccity-sr [aria-pressed=true]").dataset.id]),
    ["Same title #9", "Back to PR", "branch"]);
  await enter();
  assert.deepEqual(await evaluate(({ dialog, document, builtIn }) => [dialog.querySelector("h2").textContent, document.activeElement === builtIn]), ["Fix #8", true]);
  assert.deepEqual(await evaluate(({ links, update, dialog, document }) => {
    links()[1].click(); update(null);
    return [dialog.open, !!dialog.querySelector(".ccity-details-bar .ccity-relation:not([hidden])"), document.activeElement.title];
  }),
    [true, false, "Close"]);
  assert.deepEqual(await evaluate(({ dialog, v, links }) => {
    dialog.close(); v.el.querySelector(".ccity-sr [data-id=patch]").dispatchEvent(new MouseEvent("click", { altKey: true }));
    return [links().length, dialog.innerText.includes("Closes")];
  }), [0, false]);
  assert.equal(await evaluate(({ update, links, v, dialog }) => {
    update("first"); links()[0].click();
    v.update({ name: "sample/test", pulls: [{ id: "patch", title: "Fix", number: 8 }] }); return dialog.open;
  }), false);
});

cityTest("source contributions mount, reload and dispose without fetching or resetting another browser", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); document.body.append(box);
    const reads = [];
    const client = RepoTown.live({ token: "t".repeat(32), fetch: async url => {
      if (url.includes("contents?")) {
        reads.push(url.split("?")[1]);
        return Response.json(reads.length === 1 ? { entries: [{ name: "hello.js", type: "file" }] } : { content: "hello" });
      }
      return Response.json({ mode: "read", repo: "octo/repo", version: 1, data: { name: "octo/repo", branch: { name: "dev" } } });
    } });
    await client.refresh();
    const v = RepoTown.view(box, null, { live: client, renderer: "none", sound: false });
    box.querySelector('[data-id="branch"]').click();
    const browsers = () => box.querySelectorAll(".ccity-inspector .ccity-source");
    const manifest = kind => ({ version: 1, id: "example.source", contributes: [
      { id: "files", point: "inspector.sections", widget: { type: "sourceBrowser", visible: { field: "itemKind", equals: kind } } }
    ] });
    const ext = v.ui.install(manifest("hall"));
    const out = [browsers().length, reads.length];
    browsers()[0].querySelector("button").click(); await frames2();
    browsers()[0].querySelector("button").click(); await frames2();
    ext.reload(manifest("pull"));
    out.push(browsers().length, browsers()[0].querySelector("pre").textContent);
    ext.reload(manifest("hall"));
    ext.dispose();
    out.push(browsers().length, reads, "branchSource" in v.ui.state);
    v.destroy(); box.remove();
    return out;
  });
  assert.deepEqual(result, [2, 0, 1, "hello", 1, ["path=", "path=hello.js"], false]);
});

cityTest("tooltip fields refresh on focused buildings without changing the inspector", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer;
    v.update({ name: "octo/test", issues: [{ id: "bug", number: 4, title: "<b>Clock</b>" }] });
    const tip = v.el.querySelector(".ccity-tip"), row = v.el.querySelector(".ccity-sr [data-id=bug]");
    const manifest = value => ({ version: 1, id: "tips", contributes: [
      { id: "extra", point: "tooltip.fields", widget: { type: "field", target: "issue", label: "Extra", value } },
      { id: "other", point: "inspector.sections", widget: { type: "field", label: "Details only", value: "Yes" } }
    ] });
    row.focus();
    const original = tip.textContent, ext = v.ui.install(manifest({ field: "itemLabel" }));
    const out = { installed: tip.textContent.includes("Extra<b>Clock</b>") && !tip.querySelector("b") &&
      !tip.textContent.includes("Details only") && row.getAttribute("aria-describedby") === tip.id };
    ext.reload(manifest({ template: "No. {itemNumber}" }));
    try { ext.reload(manifest({ field: "running" })); } catch { out.retained = tip.textContent.includes("ExtraNo. 4"); }
    v.el.querySelector(".ccity-sr [data-id=branch]").focus();
    out.scoped = !tip.textContent.includes("Extra");
    row.dispatchEvent(new MouseEvent("click", { altKey: true }));
    const details = v.el.querySelector(".ccity-details[open]");
    out.separate = details.textContent.includes("Details only") && !details.textContent.includes("Extra");
    details.close();
    row.focus();
    ext.dispose();
    out.restored = !tip.hidden && tip.textContent === original;
    return out;
  });
  assert.deepEqual(result, { installed: true, retained: true, scoped: true, separate: true, restored: true });
});

cityTest("inspector extensions follow the inspected item, refresh and hot-reload without replacing the dialog", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, document }) => {
    const v = town.viewer, ui = v.ui;
    const dep = { id: "pkg", name: "<b>lib</b>", ecosystem: "npm", version: "1", latest: "2", severity: "high", number: 3 };
    const update = item => v.update({ name: "octo/town", host: false, dependencies: [item] });
    update(dep);
    const manifest = value => ({ version: 1, id: "sample", contributes: [
      { id: "priority", point: "inspector.sections", widget: { type: "field", label: "Priority", value: { field: "itemSeverity" } } },
      { id: "hint", point: "inspector.sections", widget: { type: "section", label: "Next step", value, visible: { field: "itemKind", equals: "dependency" } } }
    ] });
    const ext = ui.install(manifest({ template: "{itemLabel} v{itemVersion} / {alerts} alerts" }));
    v.select("branch");
    const inspect = id => v.el.querySelector('.ccity-sr [data-id="' + id + '"]').dispatchEvent(new MouseEvent("click", { altKey: true }));
    inspect("pkg");
    const d = v.el.querySelector(".ccity-details[open]"), start = d.querySelector(".ccity-session");
    const hint = () => d.querySelector("section")?.textContent;
    start.focus();
    const out = { text: hint(), safe: !d.querySelector("b"), field: d.querySelector("dl").textContent.endsWith("Priorityhigh"),
      local: !("itemLabel" in ui.state) && !v.el.querySelector(".ccity-stats").textContent.includes("Next step") };
    update({ ...dep, severity: null, number: null, version: "2" }); await ui.ready;
    out.updated = [hint(), !/Dependabot|Priority|Latest/.test(d.textContent), document.activeElement === start];
    ext.reload(manifest({ template: "Review {itemRef}" }));
    try { ext.reload(manifest({ field: "bad" })); } catch { out.invalid = ui.diagnostics.at(-1).id; }
    out.reloaded = hint();
    d.close(); inspect("branch");
    out.hidden = d.open && !d.textContent.includes("Next step") && !d.textContent.includes("lib");
    d.close(); inspect("pkg");
    ext.dispose(); await ui.ready;
    out.removed = !hint() && start === d.querySelector(".ccity-session");
    return out;
  });
  assert.deepEqual(result, { text: "Next step<b>lib</b> v1 / 1 alerts", safe: true, field: true, local: true,
    updated: ["Next step<b>lib</b> v2 / 0 alerts", true, true], invalid: "sample", reloaded: "Next stepReview pkg", hidden: true, removed: true });
});

cityTest("session prompt contributions prefill editable simulated drafts and follow extension lifecycle", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer, chat = v.el.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
    v.update({ name: "octo/test", issues: [{ id: "i", number: 4, title: "Clock $& <b>" }, { id: "missing", title: "Unnumbered" }],
      pulls: [{ id: "p", number: 9, title: "Pull" }] });
    const manifest = (id, entries) => ({ version: 1, id, contributes: entries.map((view, i) =>
      ({ id: "prompt" + i, point: "session.prompts", view })) });
    const a = v.ui.install(manifest("first", [{ kind: "issue", state: "open", template: "A {label} {repo} #{number} {state}" }]));
    const open = id => {
      v.el.querySelector('.ccity-sr [data-id="' + id + '"]').dispatchEvent(new MouseEvent("click", { altKey: true }));
      v.el.querySelector("dialog[open] .ccity-session").click();
      return prompt.value;
    };
    const out = { first: open("i"), before: v.model.entities.some(e => e.lab), editable: !prompt.disabled };
    prompt.value = "My edited request";
    const b = v.ui.install(manifest("second", [{ kind: "issue", state: "closed", template: "Closed" },
      { kind: "issue", template: "B {label}" }]));
    out.unchanged = prompt.value;
    chat.close(); out.second = open("i"); chat.close();
    b.reload(manifest("second", [{ kind: "issue", state: "open", template: "Specific #{number}" },
      { kind: "issue", template: "General #{number}" }]));
    out.ordered = open("i"); chat.close(); out.missing = open("missing"); chat.close();
    b.reload(manifest("second", [{ kind: "issue", template: "General #{number}" },
      { kind: "issue", state: "open", template: "Specific #{number}" }]));
    out.generalFirst = open("i"); chat.close();
    out.fallback = open("p"); chat.close();
    b.reload(manifest("second", [{ kind: "issue", state: "closed", template: "Closed" }]));
    out.reloaded = open("i"); chat.close();
    try { a.reload(manifest("first", [{ kind: "issue", template: "{secret}" }])); } catch {}
    out.rejected = open("i"); chat.close();
    a.dispose(); out.removed = open("i"); chat.close();
    b.reload(manifest("second", [{ kind: "issue", template: "Suggested {label}" }]));
    out.lastDraft = open("i");
    prompt.value += " Player decides.";
    chat.querySelector("form").requestSubmit();
    out.sent = v.model.entities.find(e => e.lab)?.sessionPrompt;
    b.dispose();
    return out;
  });
  assert.deepEqual(result, { first: "A Clock $& <b> octo/test #4 open", before: false, editable: true,
    unchanged: "My edited request", second: "B Clock $& <b>", ordered: "Specific #4", missing: "Specific #",
    generalFirst: "General #4", fallback: "Work on pull request octo/test#9.",
    reloaded: "A Clock $& <b> octo/test #4 open", rejected: "A Clock $& <b> octo/test #4 open",
    removed: "Work on issue octo/test#4.", lastDraft: "Suggested Clock $& <b>", sent: "Suggested Clock $& <b> Player decides." });
});

cityTest("Enter starts a new simulated session and Shift+Enter adds a line, as in follow-ups", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer, chat = v.el.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
    v.update({ name: "octo/test", issues: [{ id: "i", number: 4, title: "Clock" }] });
    v.el.querySelector('.ccity-sr [data-id="i"]').dispatchEvent(new MouseEvent("click", { altKey: true }));
    v.el.querySelector("dialog[open] .ccity-session").click();
    const hint = chat.querySelector(".ccity-chat-hint");
    const out = { hint: !hint.hidden && hint.textContent };
    const key = shiftKey => {
      const event = new KeyboardEvent("keydown", { key: "Enter", shiftKey, bubbles: true, cancelable: true });
      prompt.dispatchEvent(event);
      return event.defaultPrevented;
    };
    prompt.value = "Fix the clock";
    out.shift = [key(true), v.model.entities.some(e => e.lab)];
    out.enter = [key(false), v.model.entities.some(e => e.lab)];
    return out;
  });
  assert.match(result.hint, /Enter to send/);
  assert.match(result.hint, /Shift\+Enter for a new line/);
  assert.deepEqual(result.shift, [false, false]);
  assert.deepEqual(result.enter, [true, true]);
});

cityTest("scoped simulated prompts outrank newer generic prompts only for their own action", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer, chat = v.el.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
    v.update({ name: "octo/test", issues: [{ id: "i", number: 4, title: "Clock" }] });
    const action = { id: "plan", point: "actions", action: { title: "Plan", command: "session.create", placements: ["inspector"] } };
    const first = v.ui.install({ version: 1, id: "first", contributes: [
      { id: "draft", point: "session.prompts", view: { kind: "issue", forAction: "plan", template: "Plan {label}" } }, action
    ] });
    v.ui.install({ version: 1, id: "second", contributes: [action,
      { id: "generic", point: "session.prompts", view: { kind: "issue", template: "General #{number}" } }
    ] });
    const open = selector => {
      v.el.querySelector('.ccity-sr [data-id="i"]').dispatchEvent(new MouseEvent("click", { altKey: true }));
      v.el.querySelector("dialog[open] " + selector).click();
      return prompt.value;
    };
    const ordinary = open(".ccity-session"); chat.close();
    const other = open('[data-action="second:plan"]'); chat.close();
    const scoped = open('[data-action="first:plan"]');
    prompt.value += " My edit.";
    first.dispose();
    const edited = prompt.value, started = v.model.entities.some(e => e.lab);
    chat.querySelector("form").requestSubmit();
    return { ordinary, other, scoped, edited, started, sent: v.model.entities.find(e => e.lab)?.sessionPrompt };
  });
  assert.deepEqual(result, { ordinary: "General #4", other: "General #4", scoped: "Plan Clock",
    edited: "Plan Clock My edit.", started: false, sent: "Plan Clock My edit." });
});

cityTest("session context stays with the source across selection changes and reloads, outside the simulated prompt", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer, chat = v.el.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
    const context = chat.querySelector(".ccity-task-context");
    const manifest = template => ({ version: 1, id: "hint", contributes: [
      { id: "hint", point: "session.context", widget: { type: "section", value: { template }, visible: { field: "itemKind", equals: "pull" } } }
    ] });
    v.update({ name: "octo/test", issues: [{ id: "i", number: 4, title: "Repair clock", labels: ["bug", " ", "clock"], assignee: "mona" },
      { id: "empty", labels: ["", " "] }], people: [{ id: "helper", avatar: "ducky" }],
      pulls: [{ id: "p", number: 9, title: "<a>source</a>", branch: "fix/clock", closes: "i", checks: "failure", review: "pending" }] });
    const ext = v.ui.install(manifest("Display only: {itemLabel}"));
    const open = id => {
      v.el.querySelector('.ccity-sr [data-id="' + id + '"]').dispatchEvent(new MouseEvent("click", { altKey: true }));
      v.el.querySelector("dialog[open] .ccity-session").click();
    };
    const rows = () => Array.from(context.children, row => row.textContent);
    open("i");
    const issue = [rows(), prompt.value];
    chat.close(); open("empty");
    const empty = context.hidden;
    chat.close(); open("helper");
    const hidden = context.hidden;
    chat.close(); open("p");
    v.select("branch"); await frames2();
    const out = { issue, empty, hidden, rows: rows(), plain: !context.querySelector("a, button"), draft: prompt.value };
    prompt.value += " Investigate.";
    ext.reload(manifest("Only in UI: {itemId}"));
    out.reloaded = rows().at(-1);
    ext.dispose();
    out.remaining = rows();
    chat.querySelector("form").requestSubmit();
    out.sent = v.model.entities.find(e => e.lab)?.sessionPrompt;
    return out;
  });
  const statuses = ["Branch: fix/clock", "Closes: Repair clock", "Checks: failure", "Review: pending"];
  assert.deepEqual(result, { issue: [["Labels: bug, clock", "Assignee: Mona"], "Work on issue octo/test#4."],
    empty: true, hidden: true, rows: [...statuses, "Display only: <a>source</a>"], plain: true,
    draft: "Work on pull request octo/test#9.", reloaded: "Only in UI: p", remaining: statuses,
    sent: "Work on pull request octo/test#9. Investigate." });
});

cityTest("item inspectors offer session drafts outside Town Hall without confusing the current selection", async ({ evaluate }) => {
  const result = await evaluate(({ town, document, RepoTown }) => {
    const v = town.viewer, el = v.el, chat = el.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
    const drafts = {};
    v.select("branch");
    for (const button of el.querySelectorAll(".ccity-sr [data-id]")) {
      const item = v.model.byId.get(button.dataset.id);
      if (drafts[item.kind] || item.kind === "dependency" || item.kind === "hall") continue;
      button.dispatchEvent(new MouseEvent("click", { altKey: true }));
      el.querySelector("dialog[open] .ccity-session").click();
      drafts[item.kind] = chat.open && document.activeElement === prompt && prompt.value;
      chat.close();
    }
    v.inspect("branch");
    const hall = el.querySelector(".ccity-details[open]");
    const hallSession = !!hall.querySelector(".ccity-session");
    hall.close();
    el.querySelector(".ccity-sr [data-id=dep-axios]").click();
    const start = el.querySelector("dialog[open] .ccity-session");
    const custom = { version: 1, id: "session", contributes: [
      { id: "draft", point: "inspector.sections", widget: { type: "button", command: "session.create", label: "Draft a session", icon: "issue-opened" } }
    ] };
    v.ui.install(custom);
    el.querySelector('dialog[open] button[aria-label="Draft a session"]').click();
    const draft = prompt.value, before = v.model.entities.some(e => e.lab), guidance = chat.querySelector(".ccity-task-context").textContent;
    prompt.value += " Include regression coverage.";
    chat.querySelector("form").requestSubmit();
    const box = document.body.appendChild(document.createElement("div"));
    const locked = RepoTown.view(box, { name: "octo/test", issues: [{ id: "task" }] }, { renderer: "none", sessions: false, sound: false });
    try {
      locked.ui.install(custom);
      locked.inspect("task");
      return { drafts, draft, hallSession, before, guidance, label: start.textContent, sent: v.model.entities.find(e => e.lab)?.sessionPrompt,
        disabled: !box.querySelector("dialog[open] .ccity-session") };
    } finally { locked.destroy(); box.remove(); }
  });
  assert.equal(result.label, "Create agent session");
  assert.equal(result.disabled, true);
  assert.equal(result.before, false);
  assert.equal(result.hallSession, false);
  for (const prompt of Object.values(result.drafts)) {
    assert.match(prompt, /octo-org\/hello-city/);
    assert.doesNotMatch(prompt, /undefined|#0\b/);
  }
  assert.match(result.drafts.run, /Actions run/);
  assert.match(result.drafts.issue, /issue octo-org\/hello-city#101/);
  assert.match(result.draft, /Fix the Dependabot security alert for axios in octo-org\/hello-city\.\nDependabot alert: #3/);
  assert.match(result.draft, /npm\nCurrent version: 0\.21\.1\nLatest reported version: 1\.7\.9\nSeverity: high/);
  assert.match(result.guidance, /patched versions.*lockfile.*tests/);
  assert.doesNotMatch(result.draft, /patched versions|lockfile/);
  assert.equal(result.sent, `${result.draft} Include regression coverage.`);
});

cityTest("standalone JSON adds widgets and isolates invalid extensions", async ({ navigate, evaluate }) => {
  const widget = { type: "text", value: { template: "Waiting: {waiting}" } };
  const valid = { version: 1, id: "sample", contributes: [{ id: "waiting", point: "hud.widgets", widget }] };
  const config = { data: { name: "sample/test" }, extensions: [{ version: 9, id: "bad" }, valid] };
  await navigate(`?config=${encodeURIComponent(JSON.stringify(config))}`);
  assert.deepEqual(await evaluate(({ town, document }) => town.viewer.ui.ready.then(() => [
    document.querySelector(".ccity-stats").lastElementChild.textContent, town.viewer.ui.diagnostics.map(d => d.id),
    !!document.querySelector(".ccity-full")
  ])), ["Waiting: 0", ["bad"], true]);
});

cityTest("legend items bind to the town and reload in place without replacing the disclosure", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown }) => {
    const box = document.body.appendChild(document.createElement("div"));
    box.style.cssText = "position:fixed;inset:0;width:760px;height:350px";
    const data = { name: "sample/test", host: false };
    const v = RepoTown.view(box, data, { sound: false, game: { features: { pulls: false } } });
    const manifest = (id, item) => ({ version: 1, id, contributes: [{ id: "key", point: "legend.items", item }] });
    const markers = [{ icon: "issue-opened", tone: "open" }, { tone: "warn" }];
    try {
      const ui = v.ui, legend = v.el.querySelector(".ccity-legend"), summary = legend.querySelector("summary");
      await ui.ready;
      const first = legend.querySelector("li"), rows = () => [...legend.querySelectorAll("li")];
      const base = rows().length, subscriptions = ui.metrics.subscriptions;
      summary.focus(); summary.click();
      const out = { enabled: legend.textContent.includes("Issue plot:") && !/PR:|Barrier tape:|Red cross:|Health:/.test(legend.textContent),
        people: legend.querySelectorAll(".ccity-face").length, scrollable: legend.scrollHeight > legend.clientHeight && legend.getBoundingClientRect().top >= 0 };
      const a = ui.install(manifest("a", { markers, value: { template: "<b>{openIssues}</b>" }, visible: { field: "openIssues" } }));
      const b = ui.install(manifest("b", { markers, value: "Last" }));
      await ui.ready;
      out.hidden = rows().length === base + 1 && rows().at(-1).textContent === "Last";
      v.update({ ...data, issues: [{ id: "one" }] }); await ui.ready;
      const row = rows().at(-2);
      out.bound = [row.textContent, !row.querySelector("b"), !!row.querySelector("svg"), !!row.querySelector(".ccity-dot")];
      try { a.reload(manifest("a", { markers: [{ icon: "missing" }], value: "Invalid" })); }
      catch (e) { out.retained = e instanceof TypeError && row.isConnected && ui.diagnostics.at(-1).id === "a"; }
      a.reload(manifest("a", { markers, value: "Revised" })); await ui.ready;
      out.order = rows().slice(-2).map(li => li.textContent);
      a.dispose(); b.dispose(); await ui.ready;
      out.clean = rows().length === base && ui.metrics.subscriptions === subscriptions && rows()[0] === first;
      out.focus = legend.open && document.activeElement === summary;
      return out;
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result, { enabled: true, people: 2, scrollable: true, hidden: true, bound: ["<b>1</b>", true, true, true],
    retained: true, order: ["Revised", "Last"], clean: true, focus: true });
});

cityTest("user widgets share subscriptions, stay isolated and hot-reload without disturbing the HUD", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, document }) => {
    const v = town.viewer, ui = v.ui, stats = v.el.querySelector(".ccity-stats");
    const base = ui.metrics.subscriptions, original = stats.querySelector('[data-pick="issues"]');
    const manifest = widget => ({ version: 1, id: "user.builds", contributes: [{ id: "issues", point: "hud.widgets", widget }] });
    const counter = { type: "counter", command: "pick.issues", value: { field: "openIssues" }, title: { field: "openIssues" }, label: "<em>issues</em>" };
    const ext = ui.install(manifest(counter));
    counter.label = "mutated";
    await ui.ready;
    const chip = stats.lastElementChild.querySelector("button");
    const out = { dedup: ui.metrics.subscriptions === base + 1, safe: !chip.querySelector("em") && chip.textContent.endsWith("<em>issues</em>"),
      frozen: Object.isFrozen(ui.state), count: ui.state.openIssues === Number(chip.querySelector("b").textContent) };
    chip.click();
    out.pick = v.pickingVital();
    chip.click();
    out.restored = document.activeElement === chip;
    for (const invalid of [
      () => ui.install(manifest(counter)), () => ext.reload(manifest({ type: "text", value: { field: "unknown" } })),
      () => ext.reload(manifest({ type: "legend", label: "Second legend" })),
      () => ui.install({ ...manifest(counter), id: "repotown.hud" })
    ]) { try { invalid(); throw new Error("accepted invalid extension"); } catch (e) { if (!/duplicate|invalid|unknown field/.test(e.message) || e.message.startsWith("accepted")) throw e; } }
    out.diagnostics = ui.diagnostics.map(e => e.id);
    try {
      ext.reload(manifest({ type: "text", value: { aggregate: "count", filter: { kind: "issue", state: "merged" } } }));
      throw new Error("accepted invalid aggregate");
    } catch (e) { if (!e.message.includes(".widget.value.filter.state:")) throw e; }
    await ui.ready;
    out.retained = chip.isConnected && ui.metrics.subscriptions === base + 1;
    ext.reload(manifest({ type: "text", value: { template: "stale {merged}" } }));
    await Promise.resolve();
    ext.reload(manifest({ type: "row", children: [
      { type: "badge", value: { field: "restRemaining" } },
      { type: "text", value: { aggregate: "count", filter: { kind: "issue", state: "open" } } },
      { type: "progress", label: "Busy", value: { field: "activeAgents" }, max: { field: "agents" } },
      { type: "chart", label: "PRs", series: [{ field: "openPulls" }, { field: "merged" }] },
      { type: "icon", icon: "zap", label: "Attention", visible: { field: "failing" } }
    ] }));
    await ui.ready;
    const row = stats.lastElementChild;
    out.layout = [row.children.length, row.firstElementChild.textContent, Number(row.children[1].textContent) === ui.state.openIssues,
      row.querySelector("progress").value === ui.state.activeAgents, row.querySelectorAll(".ccity-ui-chart i").length];
    ext.dispose(); await ui.ready;
    out.clean = !row.isConnected && !stats.textContent.includes("stale") && ui.metrics.subscriptions === base &&
      original === stats.querySelector('[data-pick="issues"]');
    return out;
  });
  assert.deepEqual(result, { dedup: true, safe: true, frozen: true, count: true, pick: "issues", restored: true,
    diagnostics: ["user.builds", "user.builds", "user.builds", "repotown.hud"], retained: true, layout: [4, "\u2014", true, true, 2], clean: true });
});

cityTest("formatted HUD bindings keep raw chart heights and progress ratios", async ({ evaluate }) => {
  const result = await evaluate(async ({ town }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", issues: [{ id: "one" }], pulls: [{ id: "a" }, { id: "b" }] });
    const value = { pickerCount: "issues", format: "percent" };
    const max = { aggregate: "count", filter: { kind: "pull" }, format: "percent" };
    const missing = { field: "restRemaining", format: "number" };
    v.ui.install({ version: 1, id: "sample", contributes: [
      { id: "metrics", point: "hud.widgets", widget: { type: "row", children: [
        { type: "text", value },
        { type: "chart", label: "Counts", series: [value, max, missing, 0] },
        { type: "progress", label: value, value, max },
        { type: "progress", label: "Unavailable", value: missing, max }
      ] } }
    ] });
    await v.ui.ready;
    const row = v.el.querySelector(".ccity-stats").lastElementChild;
    const chart = row.querySelector(".ccity-ui-chart"), [bar, unavailable] = row.querySelectorAll("progress");
    const percent = new Intl.NumberFormat(undefined, { style: "percent" });
    return [[...chart.children].map(i => i.style.height), bar.value, bar.max, unavailable.hasAttribute("value"),
      row.firstElementChild.textContent === percent.format(1), bar.getAttribute("aria-label") === percent.format(1),
      chart.getAttribute("aria-label") === "Counts: " + percent.format(1) + ", " + percent.format(2) + ", —, 0"];
  });
  assert.deepEqual(result, [["50%", "100%", "0%", "0%"], 1, 2, false, true, true, true]);
});

cityTest("minimap highlights follow picker membership across updates, reload and removal", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer, ui = v.ui, canvas = v.el.querySelector(".ccity-minimap canvas");
    const layer = (id, picker) => ({ id, point: "minimap.layers", layer: { name: "PRs", picker, empty: "Clear" } });
    const manifest = checks => ({ version: 1, id: "reviews", contributes: [
      layer("checks", "matching"), layer("draft-prs", "drafts"),
      { id: "matching", point: "picker.views", view: { heading: "Matches", filter: { kind: "pull", state: "open", checks } } }
    ] });
    const update = checks => v.update({ name: "sample/test", pulls: [
      { id: "first", title: "First", state: "open", checks },
      { id: "second", title: "Second", state: "open", checks: "success" },
      { id: "draft", title: "Draft", state: "draft", checks: "failure" }
    ] });
    const read = async () => {
      await ui.ready; await frames2();
      const button = v.el.querySelector(".ccity-minimap [data-pick]");
      button.click();
      const ids = button.disabled ? [] : [...v.el.querySelectorAll(".ccity-pick-items button")].map(b => b.dataset.id);
      v.closeVital();
      const caption = () => v.el.querySelector(".ccity-minimap-caption").textContent;
      const summary = caption(), r = canvas.getBoundingClientRect();
      const labels = ids.map(id => {
        const p = v.minimapLocate(id);
        canvas.dispatchEvent(new PointerEvent("pointermove", { clientX: r.x + p.x, clientY: r.y + p.y }));
        return caption();
      });
      canvas.dispatchEvent(new PointerEvent("pointerleave"));
      return [summary, ids, labels];
    };
    update("failure");
    const ext = ui.install(manifest("failure"));
    const out = {};
    try { ui.install({ version: 1, id: "other", contributes: [layer("other-map", "matching")] }); }
    catch (err) { out.foreign = err.message; }
    v.minimap(true); v.minimapLayer("draft-prs");
    out.builtin = await read();
    v.minimapLayer("checks");
    out.local = await read();
    update("success");
    out.updated = await read();
    ext.reload(manifest("success"));
    try { ext.reload({ ...manifest("success"), contributes: [layer("checks", "matching")] }); }
    catch (err) { out.error = [err.message, ui.diagnostics.at(-1)]; }
    out.reloaded = await read();
    ext.dispose();
    out.disposed = [v.minimapLayer(), v.minimapLayers().some(l => l.id === "checks" || l.id === "draft-prs")];
    return out;
  });
  assert.deepEqual(result, {
    foreign: "extension.contributes[0].layer.picker: unknown picker matching",
    builtin: ["PRs: 1 building", ["draft"], ["Draft · fail"]],
    local: ["PRs: 1 building", ["first"], ["First · fail"]],
    updated: ["PRs: Clear", [], []],
    error: ["extension.contributes[0].layer.picker: unknown picker matching",
      { id: "reviews", message: "extension.contributes[0].layer.picker: unknown picker matching" }],
    reloaded: ["PRs: 2 buildings", ["first", "second"], ["First · ok", "Second · ok"]],
    disposed: ["status", false],
  });
});

cityTest("simulated debt readings agree across the HUD, feature and PR inspectors, and ranked map lists", async ({ evaluate }) => {
  const out = await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer, work = { regions: ["cart"] };
    const base = { id: "base", title: "Ship", feature: "shop", state: "merged", health: 100, work: { ...work, strategy: "rapid" } };
    v.update({ name: "sample/debt", features: [{ id: "shop", title: "Shop" }], pulls: [base,
      { id: "fix", title: "Simplify", feature: "shop", work: { ...work, strategy: "refactor" } }] });
    await v.ui.ready;
    const inspect = id => {
      v.inspect(id);
      const dialog = v.el.querySelector(".ccity-details");
      const text = dialog.textContent;
      dialog.close();
      return text;
    };
    const feature = inspect("shop"), pull = inspect("fix");
    v.minimap(true);
    const layers = [];
    for (const id of ["debt", "interest"]) {
      v.minimapLayer(id);
      await frames2();
      const query = v.minimapLayers().find(l => l.id === id).query;
      const button = v.el.querySelector(".ccity-minimap-footer button");
      button.click();
      layers.push([v.minimapQuery(query), v.el.querySelector(".ccity-pick-items button small")?.textContent]);
      button.click();
    }
    return { feature, pull, layers, debt: v.ui.state.debt, interest: v.ui.state.debtInterest,
      legend: v.el.querySelector(".ccity-minimap-legend").innerText };
  });
  assert.equal(out.debt, 30);
  assert.equal(out.interest, 6);
  assert.match(out.feature, /Simulated debt30 min/);
  assert.match(out.pull, /Simulated debt change-30 min/);
  assert.match(out.legend, /Low.*Medium.*High/);
  assert.deepEqual(out.layers, [
    [[{ id: "shop", title: "Shop", status: "High", value: 30 }], "High · 30"],
    [[{ id: "shop", title: "Shop", status: "Low", value: 6 }], "Low · 6"],
  ]);
});

cityTest("Attention explains map matches and refreshes reasons for the same IDs", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer;
    const update = checks => v.update({ name: "sample/test", features: [{ id: "f", title: "Search" }],
      pulls: [{ id: "base", number: 12, title: "Index", feature: "f", state: "open" },
        { id: "top", number: 13, title: "Results", feature: "f", state: "open", checks },
        { id: "weak", state: "merged", health: 49 }, { id: "fair", state: "merged", health: 50 },
        { id: "good", state: "merged", health: 75 }],
      runs: [{ id: "run", status: "failure" }],
      dependencies: [{ id: "pkg", state: "alert" }, { id: "old", state: "outdated" }] });
    update("success");
    v.minimap(true); v.minimapLayer("attention"); await frames2();
    v.el.querySelector(".ccity-minimap-footer button").click();
    const reasons = () => Object.fromEntries([...v.el.querySelectorAll(".ccity-pick-items button")].map(b =>
      [b.dataset.id, b.querySelector("small").textContent]));
    const before = reasons();
    const tones = Object.fromEntries(v.minimapQuery(v.minimapLayers().find(l => l.id === "attention").query).map(r => [r.id, r.status]));
    update("failure");
    const failed = reasons().top;
    const rules = [{ when: "blocker", tone: "info", reason: "Wait for {blocker}" },
      { when: "failing", tone: "warn", reason: "Inspect logs" }];
    const manifest = rules => ({ version: 1, id: "priority", contributes: [{ id: "order", point: "minimap.attention", view: { rules } }] });
    const ext = v.ui.install(manifest(rules));
    const custom = [reasons().top, v.minimapQuery("SELECT attention AS status FROM entities WHERE id = 'top'")[0].status];
    ext.reload(manifest(rules.reverse()));
    const changed = reasons().top;
    ext.dispose();
    return [before, tones, failed, custom, changed, reasons().top];
  });
  assert.deepEqual(result, [
    { f: "2 blocked", base: "Needs approval", top: "Blocked by #12", weak: "Health 49/100", fair: "Health 50/100",
      run: "Failed", pkg: "Dependency alert", old: "Outdated" },
    { f: "warn", base: "warn", top: "fail", weak: "fail", fair: "warn", run: "fail", pkg: "fail", old: "warn" },
    "Checks failed", ["Wait for #12", "info"], "Inspect logs", "Checks failed",
  ]);
});

cityTest("Attention lists the current SQL matches and leaves other SQL layers alone", async ({ evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 560, height: 420, deviceScaleFactor: 1, mobile: false });
  await evaluate(async window => {
    const v = window.town.viewer;
    v.update({ name: "sample/test", runs: [{ id: "failed", status: "failure" }],
      dependencies: [{ id: "old", state: "outdated" }, { id: "healthy", state: "healthy" }] });
    v.minimap(true); v.minimapLayer("attention"); await window.frames2();
    window.panel = v.el.querySelector(".ccity-minimap");
    window.menu = v.el.querySelector(".ccity-pick");
    window.button = window.panel.querySelector(".ccity-minimap-footer button");
    window.ids = () => [...window.menu.querySelectorAll("[data-id]")].map(b => b.dataset.id);
    window.button.focus();
  });
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
  const expected = await evaluate(({ town }) => town.viewer.minimapQuery(town.viewer.minimapLayers().find(l => l.id === "attention").query).map(r => r.id));
  assert.deepEqual(expected.slice().sort(), ["failed", "old"]);
  assert.deepEqual(await evaluate(({ menu, panel, ids, button, document }) => {
    const m = menu.getBoundingClientRect(), p = panel.getBoundingClientRect();
    return [ids(), button.ariaLabel, button.ariaExpanded, menu.contains(document.activeElement),
      m.left >= 0 && m.right <= innerWidth && (m.right <= p.left || m.left >= p.right)];
  }),
  [expected, "View list: Attention", "true", true, true]);
  const opened = await evaluate(({ RepoTown }) => RepoTown.query("town", "navigation"));
  assert.deepEqual(opened.controls.map(c => c.id), expected);
  assert.equal(opened.focused.id, expected[0]);
  assert.partialDeepStrictEqual(opened, { picker: "map:attention", minimap: { open: true, layer: "attention", listCount: 2 } });
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape" });
  assert.ok(await evaluate(({ menu, document, button, town }) => menu.hidden && document.activeElement === button && town.viewer.minimapLayer() === "attention"));
  const map = await evaluate(({ RepoTown }) => RepoTown.query("town", "navigation"));
  assert.equal(map.focused.id, "minimap.list");
  assert.deepEqual(map.items.map(e => [e.type, e.id]), [
    ["closePicker", "map:attention"], ["picker", "map:attention"], ["mapLayer", "attention"], ["openMap", "status"],
  ]);
  assert.deepEqual(await evaluate(async ({ town, button, ids, document, frames2, menu, panel }) => {
    const v = town.viewer;
    button.click();
    v.update({ name: "sample/test", dependencies: [{ id: "alert", state: "alert" }] });
    const out = [ids(), document.activeElement.dataset.id];
    v.update({ name: "sample/test" }); await frames2();
    out.push(menu.hidden, button.disabled, document.activeElement.dataset.layer, panel.querySelector(".ccity-minimap-caption").textContent);
    v.update({ name: "sample/test", dependencies: [{ id: "new", state: "outdated" }] });
    button.click();
    out.push(ids(), menu.hidden);
    v.minimapLayer("activity");
    out.push(button.hidden, menu.hidden);
    v.minimapLayer("attention");
    v.minimapLayers({ attention: { name: "Custom", query: "SELECT tone AS status FROM entities" } });
    return [...out, button.hidden];
  }), [["alert"], "alert", true, true, "attention", "Attention: All clear", ["new"], false, true, true, true]);
});

cityTest("contributed SQL lists follow ordered unique IDs, model updates and layer reloads", async ({ evaluate, send }) => {
  assert.deepEqual(await evaluate(async window => {
    const v = window.town.viewer;
    const query = "SELECT state AS status FROM issues ORDER BY id DESC UNION SELECT tone AS status FROM people " +
      "UNION SELECT tone AS status FROM issues UNION SELECT title AS id, tone AS status FROM issues";
    window.sqlLayer = (name, query, list) => ({ version: 1, id: "lesson.sql", contributes: [
      { point: "minimap.layers", id: "work", layer: { name, query, list } }
    ] });
    v.update({ name: "sample/test", issues: [{ id: "a", title: "First" }, { id: "b", title: "Second" }],
      people: [{ id: "visitor", avatar: "mona" }] });
    window.ext = v.ui.install(window.sqlLayer("Work", query, false));
    v.minimap(true); v.minimapLayer("work"); await window.frames2();
    window.button = v.el.querySelector(".ccity-minimap-footer button");
    window.menu = v.el.querySelector(".ccity-pick");
    window.ids = () => [...window.menu.querySelectorAll("[data-id]")].map(b => b.dataset.id);
    const hidden = window.button.hidden;
    window.ext.reload(window.sqlLayer("Work", query, true));
    window.button.click();
    return [hidden, v.pickingVital(), window.ids(), window.document.activeElement.dataset.id];
  }), [true, "map:work", ["b", "a", "visitor"], "b"]);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape" });
  assert.deepEqual(await evaluate(async window => {
    const v = window.town.viewer, out = [window.menu.hidden, window.document.activeElement === window.button];
    window.button.click();
    const count = () => window.RepoTown.query("town", "ui").minimap.listCount;
    out.push(count());
    v.update({ name: "sample/test", issues: [{ id: "c", title: "Third", number: 3 }], pulls: [{ id: "pr" }] });
    out.push(window.ids(), window.document.activeElement.dataset.id, count());
    window.ext.reload(window.sqlLayer("Reviews", "SELECT state AS status FROM pulls", true));
    out.push(window.ids(), window.menu.querySelector(".ccity-build-head").textContent, window.document.activeElement.dataset.id);
    window.ext.reload(window.sqlLayer("Missing", "SELECT title AS id, url, state AS status FROM issues", true));
    await window.frames2();
    out.push(v.el.querySelector(".ccity-minimap-caption").textContent);
    out.push(count(), window.menu.hidden, window.button.disabled, window.button.title, window.document.activeElement.dataset.layer);
    window.ext.reload(window.sqlLayer("Reviews", "SELECT state AS status FROM pulls", true));
    window.button.click();
    v.update({ name: "sample/test" });
    out.push(count(), window.menu.hidden, window.button.disabled, window.button.title, window.document.activeElement.dataset.layer);
    v.update({ name: "sample/test", pulls: [{ id: "new" }] });
    window.button.click();
    window.ext.dispose();
    return [...out, window.menu.hidden, window.button.hidden, window.document.activeElement.dataset.layer];
  }), [true, true, 3, ["c"], "c", 1, ["pr"], "Reviews", "pr", "Missing: 1 building", 0, true, true, "No matching IDs", "work",
    0, true, true, "No matches", "work", true, true, "status"]);
});

cityTest("View list follows the map layer and returns keyboard focus without covering the map", async ({ evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 560, height: 420, deviceScaleFactor: 1, mobile: false });
  await evaluate(async window => {
    const v = window.town.viewer;
    window.panel = v.el.querySelector(".ccity-minimap");
    window.menu = v.el.querySelector(".ccity-pick");
    window.layer = picker => ({ version: 1, id: "lesson", contributes: [
      { point: "minimap.layers", id: "plots", layer: { name: "Plots", picker } },
      { point: "picker.views", id: "custom", view: { heading: "Open plots", filter: { kind: "issue", state: "open" } } }
    ] });
    window.ext = v.ui.install(window.layer("custom"));
    v.minimap(true); v.minimapLayer("plots");
    await v.ui.ready; await window.frames2();
    window.openerButton = window.panel.querySelector("[data-pick]");
    window.openerButton.focus();
  });
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
  assert.deepEqual(await evaluate(({ menu, town, openerButton, document, panel }) => {
    const r = menu.getBoundingClientRect();
    return [town.viewer.pickingVital(), openerButton.ariaLabel, openerButton.ariaExpanded,
      menu.contains(document.activeElement), r.left >= 0 && r.right <= panel.getBoundingClientRect().left &&
      r.top >= 0 && r.bottom <= innerHeight && menu.contains(document.elementFromPoint(r.left + 20, r.top + 20))];
  }), ["custom", "View list: Open plots", "true", true, true]);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape" });
  assert.ok(await evaluate(({ document, openerButton, town }) => document.activeElement === openerButton && openerButton.ariaExpanded === "false" &&
    town.viewer.minimap() && town.viewer.minimapLayer() === "plots"));
  assert.deepEqual(await evaluate(({ town, openerButton, ext, layer, menu, document }) => {
    const v = town.viewer;
    openerButton.click();
    ext.reload(layer("issues"));
    const out = [menu.hidden, openerButton.dataset.pick];
    openerButton.click();
    out.push(v.pickingVital());
    v.minimapLayer("status");
    out.push(menu.hidden, openerButton.hidden, document.activeElement.dataset.layer);
    v.minimapLayer("plots");
    openerButton.click();
    v.update({ name: "sample/empty" });
    out.push(menu.hidden, openerButton.disabled);
    v.update({ name: "sample/test", issues: [{ id: "one" }] });
    openerButton.click();
    out.push(document.activeElement.dataset.id);
    ext.dispose();
    return [...out, menu.hidden, openerButton.hidden, v.minimapLayer()];
  }), [true, "issues", "issues", true, true, "status", true, true, "one", true, true, "status"]);
});

cityTest("minimap contributions reload atomically and share the viewer's layer, toggle and bindings", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, frames2, document }) => {
    const v = town.viewer, ui = v.ui, panel = v.el.querySelector(".ccity-minimap"), canvas = panel.querySelector("canvas");
    const ids = () => v.minimapLayers().map(l => l.id);
    const layer = (id, name, query = "SELECT title, state AS status FROM pulls LIMIT 1") =>
      ({ id, point: "minimap.layers", layer: { name, query, empty: "None waiting", tones: { draft: "warn" } } });
    const manifest = item => ({ version: 1, id: "example.reviews", contributes: [
      { id: "toggle", point: "hud.widgets", widget: { type: "button", command: "minimap.toggle", label: "Toggle map" } },
      { id: "active", point: "hud.widgets", widget: { type: "text", visible: { field: "minimapOpen" }, value: { template: "Layer: {minimapLayer}" } } },
      item
    ] });
    const input = manifest(layer("reviews", "Reviews"));
    const ext = ui.install(input);
    input.contributes[2].layer.name = "mutated";
    const other = ui.install({version: 1, id: "other", contributes: [layer("other", "Other")]});
    const toggle = v.el.querySelector(".ccity-bar").lastElementChild;
    toggle.click();
    panel.querySelector('[data-layer="reviews"]').click();
    await ui.ready; await frames2();
    const caption = () => panel.querySelector(".ccity-minimap-caption").textContent;
    const out = { selected: [v.minimap(), v.minimapLayer(), caption(), toggle.getAttribute("aria-pressed"),
      v.el.querySelector(".ccity-stats").lastElementChild.textContent] };
    for (const bad of [layer("status", "Collision"), layer("other", "Conflict"),
      layer("reviews", "Invalid", "SELECT workflow AS status FROM agents"),
      { id: "duplicate", point: "hud.widgets", widget: { type: "minimap", command: "minimap.toggle", label: "Map", title: "Map" } }]) {
      try { ext.reload(manifest(bad)); throw new Error("accepted invalid reload"); }
      catch (error) { if (!(error instanceof TypeError)) throw error; }
    }
    out.retained = [toggle.isConnected, caption(), ui.diagnostics.map(d => d.id)];
    panel.querySelector('[data-layer="reviews"]').focus();
    ext.reload(manifest(layer("reviews", "Revised", "SELECT state AS status FROM pulls LIMIT 0")));
    await ui.ready; await frames2();
    out.reloaded = [ids(), v.minimapLayer(), caption(), canvas === panel.querySelector("canvas"), document.activeElement.dataset.layer];
    ext.dispose(); await ui.ready; await frames2();
    out.disposed = [ids(), ui.state.minimapLayer, panel.querySelector("[aria-pressed=true]").dataset.layer, v.minimap()];
    other.dispose();
    return out;
  });
  const base = ["status", "activity", "developer-flow", "health-map", "attention", "debt", "interest", "delivery", "adoption"];
  assert.deepEqual(result, {
    selected: [true, "reviews", "Reviews: 1 building", "true", "Layer: reviews"],
    retained: [true, "Reviews: 1 building", Array(4).fill("example.reviews")],
    reloaded: [[...base, "reviews", "other"], "reviews", "Revised: None waiting", true, "reviews"],
    disposed: [[...base, "other"], "status", "status", true],
  });
});

cityTest("street and minimap layers share a grayscale base until the last layer is removed", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, document, frames2 }) => {
    const v = town.viewer;
    v.update({ name: "demo/repo", issues: [{ id: "issue" }], pulls: [{ id: "fix", closes: "issue" }] });
    const wire = v.el.querySelector('[data-layer="repotown.hud:layers.closes"]');
    v.minimapLayers({ empty: { name: "Empty", query: "SELECT kind AS status FROM pulls WHERE kind = 'issue'" } });
    v.minimapLayer("empty");
    v.minimap(true);
    const apply = v.el.querySelector(".ccity-town-layer input");
    const original = v.snapshot(), hall = v.locate("branch");
    const sample = async () => {
      const image = new Image(); image.src = v.snapshot(); await image.decode();
      const ctx = document.createElement("canvas").getContext("2d");
      const scale = image.width / v.el.querySelector(".ccity-gl").clientWidth;
      ctx.drawImage(image, 0, 0, 300, 150);
      const sky = ctx.getImageData(0, 0, 1, 1).data;
      const gray = (w, h) => {
        const pixels = ctx.getImageData(0, 0, w, h).data;
        let count = 0, total = 0, sum = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
          if (r === sky[0] && g === sky[1] && b === sky[2]) continue;
          total++;
          if (Math.max(r, g, b) - Math.min(r, g, b) <= 1) { count++; sum += g; }
        }
        return { fraction: count / total, brightness: sum / count };
      };
      const terrain = gray(300, 150);
      ctx.drawImage(image, hall.x * scale - 12, hall.y * scale - 12, 24, 24, 0, 0, 24, 24);
      return { terrain, hall: gray(24, 24) };
    };
    wire.click();
    const wires = await sample();
    apply.click(); wire.click();
    const map = await sample();
    apply.click();
    const restored = original === v.snapshot();
    apply.click();
    v.el.parentElement.style.setProperty("--city-bg", "#f6f8fa");
    await frames2();
    const daylight = await sample();
    return { wires, map, daylight, restored };
  });
  for (const { terrain, hall } of [result.wires, result.map, result.daylight]) {
    assert.ok(terrain.fraction > 0.9 && hall.fraction > 0.9, JSON.stringify(result));
  }
  assert.ok(result.map.terrain.brightness < result.wires.terrain.brightness);
  assert.ok(result.daylight.terrain.brightness > 160, JSON.stringify(result.daylight));
  assert.ok(result.restored);
});

cityTest("minimap town layers tint matching buildings at configured levels and restore the scene", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, document }) => {
    const v = town.viewer, original = v.snapshot();
    const reviews = { name: "Reviews", query: "SELECT kind AS status FROM pulls", tones: { pull: "fail" } };
    const set = level => v.minimapLayers({ reviews: { ...reviews, town: { tint: 1, levels: { pull: level } } } });
    set(1);
    v.minimap(true);
    v.el.querySelector('[data-layer="reviews"]').click();
    const unchanged = v.snapshot() === original;
    v.el.querySelector(".ccity-town-layer input").click();
    const redness = async () => {
      const image = new Image(); image.src = v.snapshot(); await image.decode();
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.drawImage(image, 0, 0, 300, 150);
      const pixels = ctx.getImageData(0, 0, 300, 150).data;
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) sum += Math.max(0, pixels[i] - Math.max(pixels[i+1], pixels[i+2]));
      return sum;
    };
    const full = await redness();
    set(0.5); const half = await redness();
    set(0); const gray = await redness();
    v.minimapLayers({ reviews: { ...reviews, query: "SELECT kind AS status FROM pulls WHERE kind = 'issue'" } });
    const empty = await redness();
    v.minimap(false);
    return { unchanged, full, half, gray, empty, restored: v.snapshot() === original };
  });
  assert.ok(result.unchanged && result.restored);
  assert.ok(result.full > result.half && result.half > result.gray, JSON.stringify(result));
  assert.equal(result.empty, result.gray);
});

cityTest("minimap layers fit the map and respect the shared limit on reload", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town }) => {
    const v = town.viewer, panel = v.el.querySelector(".ccity-minimap");
    v.minimap(true);
    const width = panel.offsetWidth;
    const manifest = n => ({ version: 1, id: "many", contributes: Array.from({ length: n }, (_, i) => ({
      point: "minimap.layers", id: "reviews-" + i, layer: { name: "Waiting for review " + i, query: "SELECT state AS status FROM pulls" }
    })) });
    const available = 32 - v.minimapLayers().length;
    const ext = v.ui.install(manifest(available));
    try {
      ext.reload(manifest(available + 1));
      throw new Error("accepted too many layers");
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      const group = panel.querySelector(".ccity-minimap-layers");
      return [v.minimapLayers().length, panel.offsetWidth === width, group.scrollHeight > group.clientHeight,
        group.scrollWidth === group.clientWidth];
    } finally { ext.dispose(); }
  }), [32, true, true, true]);
});

cityTest("startup layers respect host overrides, initial selection and disabled minimaps", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ document, RepoTown }) => {
    const box = document.body.appendChild(document.createElement("div"));
    const layer = { name: "Issues", query: "SELECT state AS status FROM issues" };
    const extensions = [{ version: 1, id: "more", contributes: [{ id: "issues", point: "minimap.layers", layer }] }];
    const make = minimap => RepoTown.view(box, { name: "sample/test" }, { minimap, extensions, renderer: "none", sound: false });
    const a = make({ open: true, layer: "issues", layers: { activity: false, status: { ...layer, name: "Custom" } } });
    const b = make(false);
    try {
      return [a.minimapLayers().map(l => l.name), a.ui.state.minimapLayer, a.ui.state.minimapOpen,
        !!b.el.querySelector(".ccity-minimap"), b.minimapLayers(), b.ui.state.minimapLayer, b.ui.state.minimapOpen];
    } finally { a.destroy(); b.destroy(); box.remove(); }
  }), [["Custom", "Flow", "Health", "Attention", "Debt", "Interest", "Delivery", "Adoption", "Issues"], "issues", true, false, [], null, false]);
});

cityTest("one worker serves independent viewers and changes only affected bindings", async ({ evaluate }) => {
  const result = await evaluate(async window => {
    const box = window.document.body.appendChild(window.document.createElement("div"));
    const make = n => window.RepoTown.view(box, { name: "sample/test", issues: Array.from({length:n}, (_, i) => ({id: "i"+i})) },
      { renderer: "none", sound: false });
    const Native = window.Worker;
    let workers = 0;
    window.Worker = class extends Native { constructor(...args) { super(...args); workers++; } };
    const a = make(0), b = make(2);
    try {
      const w = { type: "counter", label: "filtered", value: { aggregate: "count", filter: { kind: "issue" } },
        visible: { field: "openIssues", above: 0 }, tone: "ok", highlight: { when: { field: "openIssues", above: 1 }, tone: "warn" } };
      for (const v of [a,b]) v.ui.install({ version: 1, id: "x", contributes: [{ id: "filtered", point: "hud.widgets", widget: w }] });
      await Promise.all([a.ui.ready, b.ui.ready]);
      const get = v => [...v.el.querySelectorAll(".ccity-chip")].find(el => el.textContent.endsWith("filtered"));
      const out = [workers, !!get(a), get(b).textContent];
      a.destroy();
      const el = get(b), color = el.style.borderColor, other = b.el.querySelector('.ccity-stats [aria-label$=" merged"] b').firstChild;
      b.update({ name: "sample/test", issues: [{id:"only"}] }); await b.ui.ready;
      out.push(el === get(b), el.textContent, color !== el.style.borderColor, other.isConnected);
      b.update({ name: "sample/test" }); await b.ui.ready;
      return [...out, !!get(b)];
    } finally { window.Worker = Native; a.destroy(); b.destroy(); box.remove(); }
  });
  assert.deepEqual(result, [0, false, "2filtered", true, "1filtered", true, true, false]);
});

cityTest("live HUD commands respect selection, dispatch eligibility and write confirmation", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.body.appendChild(document.createElement("div")), writes = [];
    const data = { name: "sample/test", pulls: [{ id: "pr", number: 4, state: "open" }], runs: [
      { id: "auto", name: "CI", status: "success", workflow: { on: ["push"] } },
      { id: "manual", name: "Test", status: "success", workflow: { on: ["workflow_dispatch"] } }
    ] };
    const live = { data, repo: data.name, labels: [], mode: "write", version: 1, start() {}, stop() {},
      on: () => () => {}, confirm() { this.confirmed = true; }, act: async action => { writes.push(action); return {}; } };
    const v = RepoTown.view(box, null, { live, renderer: "none", sound: false });
    const action = () => box.querySelector(".ccity-act");
    try {
      /** @type {unknown[]} */
      const out = [!!action()];
      v.select("auto");
      out.push(action().disabled, action().title.includes("workflow_dispatch"));
      v.select("manual");
      action().click();
      out.push(action().disabled, writes.length, !box.querySelector(".ccity-real").hidden);
      box.querySelector(".ccity-real-yes").click(); await frames2();
      v.select("pr");
      out.push(action().textContent);
      action().click(); await frames2();
      v.select(null);
      return [...out, !!action(), writes];
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result, [false, true, true, true, 0, true, "Merge #4", false,
    [{ type: "workflow.dispatch", id: "manual" }, { type: "pull.merge", id: "pr" }]]);
});

cityTest("picker rows open details with Alt+Enter like Buildings", async ({ evaluate }) => {
  const out = await evaluate(({ town }) => {
    const v = town.viewer, dialog = v.el.querySelector(".ccity-details");
    v.update({ name: "sample/picker", issues: [{ id: "bug", title: "Fix the station clock", number: 1 }] });
    v.pickVital("issues");
    const row = v.el.querySelector('.ccity-pick button[data-id="bug"]');
    const hint = row.getAttribute("aria-keyshortcuts");
    row.focus();
    const enter = row.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    const plain = dialog.open;
    const alt = row.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", altKey: true, bubbles: true, cancelable: true }));
    return { hint, enter, plain, prevented: !alt, details: dialog.open, title: dialog.querySelector("h2")?.textContent };
  });
  assert.deepEqual(out, { hint: "Alt+Enter", enter: true, plain: false, prevented: true, details: true, title: "Fix the station clock #1" });
});

cityTest("Episode graph tiles open details with Alt+Enter like Buildings and keep Enter for editing", async ({ evaluate }) => {
  const out = await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer, dialog = v.el.querySelector(".ccity-details"), get = selector => v.el.querySelector(selector);
    v.update({ name: "octo/home", issues: [{ id: "bug", title: "Fix the station clock", number: 1 }],
      pulls: [{ id: "fix", title: "Repair", closes: "bug" }] });
    get('[title="Layers"]').click();
    await frames2();
    get('[data-graph="graph"]').click();
    for (let i = 0; i < 240 && !get('[data-tile="0:bug"]'); i++) await frames2();
    const tile = get('[data-tile="0:bug"]');
    const hint = tile.getAttribute("aria-keyshortcuts");
    tile.focus();
    const plain = tile.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    const before = dialog.open;
    const alt = tile.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", altKey: true, bubbles: true, cancelable: true }));
    return { hint, plain, before, prevented: !alt, details: dialog.open, title: dialog.querySelector("h2")?.textContent };
  });
  assert.deepEqual(out, { hint: "Alt+Enter", plain: true, before: false, prevented: true, details: true, title: "Fix the station clock #1" });
});

cityTest("Before the Observability Center is built its dashboard hides the empty tabs and toolbar", async ({ navigate, evaluate }) => {
  await navigate("?demo&production&cityTime&dashboard=repotown.otel:overview");
  const result = await evaluate(async ({ town }) => {
    const v = town.viewer;
    await v.ui.ready;
    for (let i = 0; i < 100 && !v.el.querySelector(".ccity-otel-view button[data-key]"); i++)
      await new Promise(requestAnimationFrame);
    const view = v.el.querySelector(".ccity-otel-view");
    const shown = selector => [...view.querySelectorAll(selector)].filter(e => getComputedStyle(e).display !== "none");
    return { build: !!view.querySelector('[data-key="Build Observability Center"]'),
      tabs: shown("nav").length, toolbar: shown(".ccity-otel-actions").length, fields: shown(".ccity-otel-fields").length };
  });
  assert.deepEqual(result, { build: true, tabs: 0, toolbar: 0, fields: 0 });
});

cityTest("Trace slice explains its disabled Stop and replay and Start recording buttons", async ({ evaluate }) => {
  const result = await evaluate(async ({ town }) => {
    const v = town.viewer;
    [...v.el.querySelectorAll("button")].find(b => b.textContent === "Trace slice").click();
    const form = v.el.querySelector(".ccity-trace-dialog form");
    const find = name => [...form.querySelectorAll("button")].find(b => b.textContent === name);
    const state = () => ({ stop: [find("Stop and replay").disabled, find("Stop and replay").title],
      start: [find("Start recording").disabled, find("Start recording").title] });
    const idle = state();
    form.requestSubmit();
    const recording = state();
    return { idle, recording };
  });
  assert.deepEqual(result.idle, { stop: [true, "Start recording first, then stop to replay."], start: [false, ""] });
  assert.deepEqual(result.recording, { stop: [false, ""], start: [true, "Recording in progress. Stop and replay first."] });
});

cityTest("Trace slice keeps keyboard focus on the next available button when recording starts and stops", async ({ evaluate }) => {
  const result = await evaluate(async ({ town }) => {
    const v = town.viewer;
    const doc = v.el.ownerDocument;
    [...v.el.querySelectorAll("button")].find(b => b.textContent === "Trace slice").click();
    const form = v.el.querySelector(".ccity-trace-dialog form");
    const find = name => [...form.querySelectorAll("button")].find(b => b.textContent === name);
    const name = () => doc.activeElement?.textContent;
    find("Start recording").focus();
    form.requestSubmit();
    const started = name();
    find("Stop and replay").click();
    await new Promise(resolve => setTimeout(resolve, 300));
    const stopped = name();
    // Focus that was elsewhere is left alone.
    form.querySelector("input[type=text]").focus();
    form.requestSubmit();
    const elsewhere = doc.activeElement?.getAttribute("aria-label");
    return { started, stopped, elsewhere };
  });
  assert.deepEqual(result, { started: "Stop and replay", stopped: "Start recording", elsewhere: "Trace query" });
});
