import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("standalone JSON adds widgets and isolates invalid extensions", async ({ navigate, evaluate }) => {
  const widget = { type: "text", value: { template: "Waiting: {waiting}" } };
  const valid = { version: 1, id: "sample", contributes: [{ id: "waiting", point: "hud.widgets", widget }] };
  const config = { data: { name: "sample/test" }, extensions: [{ version: 9, id: "bad" }, valid] };
  await navigate(`?config=${encodeURIComponent(JSON.stringify(config))}`);
  assert.deepEqual(await evaluate(`town.viewer.ui.ready.then(() => [
    document.querySelector(".ccity-stats").lastElementChild.textContent, town.viewer.ui.diagnostics.map(d => d.id),
    !!document.querySelector(".ccity-full")
  ])`), ["Waiting: 0", ["bad"], true]);
});

cityTest("legend items bind to the town and reload in place without replacing the disclosure", async ({ evaluate }) => {
  const result = await evaluate(`(async () => {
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
  })()`);
  assert.deepEqual(result, { enabled: true, people: 2, scrollable: true, hidden: true, bound: ["<b>1</b>", true, true, true],
    retained: true, order: ["Revised", "Last"], clean: true, focus: true });
});

cityTest("user widgets share subscriptions, stay isolated and hot-reload without disturbing the HUD", async ({ evaluate }) => {
  const result = await evaluate(`(async () => {
    const v = town.viewer, ui = v.ui, stats = v.el.querySelector(".ccity-stats");
    const base = ui.metrics.subscriptions, original = stats.querySelector('[data-pick="issues"]');
    const manifest = widget => ({ version: 1, id: "user.builds", contributes: [{ id: "issues", point: "hud.widgets", widget }] });
    const counter = { type: "counter", command: "pick.issues", value: { field: "openIssues" }, label: "<em>issues</em>" };
    const ext = ui.install(manifest(counter));
    counter.label = "mutated";
    await ui.ready;
    const chip = stats.lastElementChild.querySelector("button");
    const out = { dedup: ui.metrics.subscriptions === base, safe: !chip.querySelector("em") && chip.textContent.endsWith("<em>issues</em>"),
      frozen: Object.isFrozen(ui.state), count: ui.state.openIssues === Number(chip.querySelector("b").textContent) };
    chip.click();
    out.pick = v.pickingVital();
    chip.click();
    out.restored = document.activeElement === chip;
    for (const invalid of [
      () => ui.install(manifest(counter)), () => ext.reload(manifest({ type: "text", value: { field: "unknown" } })),
      () => ext.reload(manifest({ type: "legend", label: "Second legend" })),
      () => ui.install({ ...manifest(counter), id: "repotown.hud" })
    ]) { try { invalid(); throw new Error("accepted invalid extension"); } catch (e) { if (!/duplicate|invalid/.test(e.message) || e.message.startsWith("accepted")) throw e; } }
    out.diagnostics = ui.diagnostics.map(e => e.id);
    out.retained = chip.isConnected;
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
  })()`);
  assert.deepEqual(result, { dedup: true, safe: true, frozen: true, count: true, pick: "issues", restored: true,
    diagnostics: ["user.builds", "user.builds", "user.builds", "repotown.hud"], retained: true, layout: [4, "\u2014", true, true, 2], clean: true });
});

cityTest("one worker serves independent viewers and changes only affected bindings", async ({ evaluate }) => {
  const result = await evaluate(`(async () => {
    const box = document.body.appendChild(document.createElement("div"));
    const make = n => RepoTown.view(box, { name: "sample/test", issues: Array.from({length:n}, (_, i) => ({id: "i"+i})) },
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
      const el = get(b), color = el.style.borderColor, other = b.el.querySelector(".ccity-stats [title^=merged] b").firstChild;
      b.update({ name: "sample/test", issues: [{id:"only"}] }); await b.ui.ready;
      out.push(el === get(b), el.textContent, color !== el.style.borderColor, other.isConnected);
      b.update({ name: "sample/test" }); await b.ui.ready;
      return [...out, !!get(b)];
    } finally { window.Worker = Native; a.destroy(); b.destroy(); box.remove(); }
  })()`);
  assert.deepEqual(result, [0, false, "2filtered", true, "1filtered", true, true, false]);
});

cityTest("live HUD commands respect selection, dispatch eligibility and write confirmation", async ({ evaluate }) => {
  const result = await evaluate(`(async () => {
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
  })()`);
  assert.deepEqual(result, [false, true, true, true, 0, true, "Merge #4", false,
    [{ type: "workflow.dispatch", id: "manual" }, { type: "pull.merge", id: "pr" }]]);
});
