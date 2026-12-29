import assert from "node:assert/strict";
import { DECLARATIVE_ENGINES, ENGINES, NETWORK } from "../src/engine/catalog.js";
import { OCTICONS } from "../src/engine/octicons.js";
import { icons as nativeIcons } from "../src/engine/render/brands.js";
import brandPack from "../src/engine/ui/brands.json" with { type: "json" };
import { toCityData } from "../src/server/real.mjs";
import { cityTest } from "./city-browser.mjs";

/** @type {Record<string, string[]>} */
const icons = { ...nativeIcons, ...Object.fromEntries(brandPack.contributes.map(({ id, brand }) => [id, brand.paths])) };

cityTest("the pull inspector explains provider blockers and refreshes when only optional checks fail", async ({ evaluate }) => {
  const [queued, done] = await evaluate(async ({ town, RepoTown, frames2 }) => {
    const v = town.viewer, state = RepoTown.toState(v.world.model);
    const pull = state.pulls.find(p => p.state === "open");
    Object.assign(pull, { work: { head: "revision" }, review: "approved" });
    state.requiredChecks = [{ provider: "github-actions", context: "build" }, { provider: "azure-pipelines", context: "integration" }];
    state.runs.forEach((run, i) => { run.workflow = { on: [i ? "workflow_dispatch" : "pull_request"], jobs: ["build"] }; });
    v.world.checks.register({ provider: "azure-pipelines", context: "integration", queue: 7200, duration: 3600 });
    v.world.checks.register({ provider: "external", context: "quality", reliability: 0 });
    v.update(state);
    v.inspect(pull.id);
    const panel = v.el.querySelector('[aria-label="Check results"]');
    const before = panel.innerText;
    panel.querySelector("summary").click();
    RepoTown.advanceTime(v.debugId, { game: 4 });
    await frames2();
    if (panel.open) throw new Error("An update expanded collapsed checks");
    panel.querySelector("summary").click();
    if (panel.querySelector("p").getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom)
      throw new Error("The check verdict escaped the panel");
    return [before, panel.innerText];
  });
  assert.match(queued, /Merging is blocked/);
  assert.match(queued, /azure-pipelines \/ integration: pending/);
  assert.match(done, /1 failing, 2 successful checks/);
  assert.match(done, /GitHub Actions[\s\S]*build Successful in .* · Attempt 1\s+Required/);
  assert.match(done, /Azure Pipelines\s+integration Successful in 1h · Attempt 1/);
  assert.match(done, /External checks\s+quality Failed in 1s · Attempt 1\s+Optional/);
  assert.match(done, /Checks allow merging/);
});

cityTest("Craft replaces a schedule with Ready for review and exports the PR activity", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer, id = "aw-docs";
    v.editWorkflow(id);
    const table = v.el.querySelector('.ccity-wf[data-table="agent"]');
    const inventory = key => table.querySelector(`[data-inv="on:${key}"]`);
    const choose = key => inventory(key).dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true, detail: 1 }));
    choose("schedule-1h");
    const label = inventory("ready_for_review").getAttribute("aria-label");
    choose("ready_for_review");
    const { on, schedule } = v.model.byId.get(id).workflow;
    const blocks = [...table.querySelectorAll('.ccity-wf-grid [data-kind="on"]')].map(node => node.dataset.block);
    table.querySelector('[data-tab="md"]').click();
    return { label, on, schedule, blocks, markdown: table.querySelector("pre").textContent };
  });
  assert.match(result.label, /Ready for review/);
  assert.equal(result.on, "ready_for_review");
  assert.equal(result.schedule, null);
  assert.deepEqual(result.blocks, ["on:ready_for_review"]);
  assert.match(result.markdown, /^on:\n {2}pull_request:\n {4}types: \[ready_for_review\]$/m);
  assert.doesNotMatch(result.markdown, /^ {2}schedule:/m);
});

cityTest("the Craft inventory replaces the trigger with one schedule interval at a time", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer, id = "aw-docs";
    v.editWorkflow(id);
    const table = v.el.querySelector('.ccity-wf[data-table="agent"]');
    const click = (node, shiftKey = false) => node.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey, detail: 1 }));
    return ["schedule-1h", "schedule-12h", "schedule", "schedule-1w", "issues"].map(key => {
      click(table.querySelector(`[data-inv="on:${key}"]`), true);
      const { on, schedule } = v.model.byId.get(id).workflow;
      const triggerBlocks = [...table.querySelectorAll('.ccity-wf-grid [data-kind="on"]')].map(node => node.dataset.block);
      return [on, schedule, triggerBlocks];
    });
  });
  assert.deepEqual(result, [
    ["schedule", "1h", ["on:schedule-1h"]],
    ["schedule", "12h", ["on:schedule-12h"]],
    ["schedule", "1d", ["on:schedule"]],
    ["schedule", "1w", ["on:schedule-1w"]],
    ["issues", null, ["on:issues"]],
  ]);
});

cityTest("workflow dashboard buttons follow the selection and open to that workflow's history", async ({ evaluate }) => {
  await evaluate(async ({ town, RepoTown, frames2 }) => {
    const v = town.viewer, el = v.el, agent = "[data-dashboard][data-context=agent]";
    const nodes = async selector => {
      for (let i = 0; i < 40; i++) {
        const node = el.querySelector(selector);
        if (node) return node;
        await frames2();
      }
      throw new Error(`Missing ${selector}`);
    };
    if (el.querySelector(agent)) throw new Error("Dashboard mounted without a selection");
    const state = RepoTown.toState(v.world.model);
    state.runs.push({ id: "history-ci", name: "History CI", status: "success" });
    v.world.update(state);
    v.sync();
    v.world.dispatch("aw-docs");
    v.world.dispatchRun("history-ci");
    RepoTown.advanceTime("town", { game: 12 });
    v.select("aw-docs");
    (await nodes(agent)).click();
    await nodes("[data-panel=aic] svg[role=img] .ccity-dashboard-point");
    const dialog = await nodes("dialog.ccity-dashboard[open]");
    if (!dialog.querySelector("h2").textContent.includes("Daily docs")) throw new Error("Wrong workflow title");
    const range = () => dialog.querySelector("input[type=range]")?.getAttribute("aria-valuetext");
    if (range() !== "Last month") throw new Error("Agentic workflow history should default to Last month");
    v.world.dispatch("aw-docs");
    RepoTown.advanceTime("town", { game: 12 });
    const count = () => dialog.querySelector("[data-panel=aic-summary] tbody td")?.textContent;
    for (let i = 0; i < 40 && count() !== "2"; i++) await frames2();
    if (count() !== "2") throw new Error("Open dashboard did not refresh after a new run");
    v.select("aw-triage");
    await nodes("[data-panel=aic] p");
    if (!dialog.querySelector("h2").textContent.includes("Issue triage")) throw new Error("Dashboard did not follow the selection");
    v.select("history-ci");
    if (dialog.hasAttribute("open") || el.querySelector(agent)) throw new Error("Agentic dashboard remained mounted for Actions");
    (await nodes("[data-dashboard][data-context=run]")).click();
    await nodes("dialog.ccity-dashboard[open] [data-panel=minutes] svg[role=img]");
    if (range() !== "Last month") throw new Error("Actions history should default to Last month");
    v.select(null);
    if (dialog.hasAttribute("open") || el.querySelector("[data-dashboard][data-context]")) throw new Error("Context survived deselection");
  });
});

cityTest("optional economy coins travel from the factory to their matching counters", async ({ evaluate, send, navigate }) => {
  const run = async ({ town, RepoTown }) => {
    const v = town.viewer;
    await v.ui.ready;
    v.world.dispatch("aw-docs");
    v.world.dispatch("aw-docs");
    RepoTown.advanceTime("town", { game: 22 });
    const coins = v.el.querySelectorAll(".ccity-economy-coin");
    for (const coin of coins) coin.getAnimations()[0].pause();
    return coins.length;
  };
  const toggle = ({ document }) => {
    document.querySelector("button.settings").click();
    document.querySelector('[data-setting="economyCoins"] button').click();
    document.querySelector("#settings").close();
  };
  await evaluate(toggle);
  assert.equal(await evaluate(run), 0, "reduced motion suppresses coins");
  await send("Emulation.setEmulatedMedia", { features: [] });
  await navigate("?demo&cityTime");
  assert.equal(await evaluate(run), 2, "the preference persists and repeated charges coalesce");
  assert.deepEqual(await evaluate(({ town }) => {
    const v = town.viewer, source = v.locate("aw-docs");
    const coins = [...v.el.querySelectorAll(".ccity-economy-coin")];
    return ["aic", "operational-value"].map(icon => {
      const target = v.el.querySelector(`[data-counter-icon="${icon}"] svg`);
      const coin = coins.find(node => node.innerHTML === target.innerHTML);
      const box = target.getBoundingClientRect();
      const frames = coin.getAnimations()[0].effect.getKeyframes();
      const start = new DOMMatrix(frames[0].transform), end = new DOMMatrix(frames.at(-1).transform);
      return Math.hypot(start.e - source.x, start.f - source.y) < 1 &&
        Math.hypot(end.e - box.x - box.width / 2, end.f - box.y - box.height / 2) < 1;
    });
  }), [true, true]);
  assert.deepEqual(await evaluate(async ({ town }) => {
    const v = town.viewer;
    await v.ui.ready;
    const counters = ["aic", "operational-value"].map(icon => v.el.querySelector(`[data-counter-icon="${icon}"]`));
    const reels = counters.map(counter => counter.querySelector(".ccity-reel"));
    const cycles = reels.map(reel => reel.getAnimations({ subtree: true })[0]);
    const before = reels.map(reel => getComputedStyle(reel, "::before").content);
    const states = () => cycles.map(cycle => cycle.playState);
    const held = states();
    const coins = [...v.el.querySelectorAll(".ccity-economy-coin")];
    const arrivals = [];
    for (const [i, counter] of counters.entries()) {
      const coin = coins.find(node => node.innerHTML === counter.querySelector("svg").innerHTML);
      const flight = coin.getAnimations()[0];
      const arrived = new Promise(resolve => flight.addEventListener("finish", resolve, { once: true }));
      flight.finish();
      await arrived;
      arrivals.push(states());
      await cycles[i].finished;
    }
    return { before, held, arrivals };
  }), { before: ['"2000"', '"0"'], held: ["paused", "paused"], arrivals: [["running", "paused"], ["finished", "running"]] });
  await evaluate(toggle);
  await navigate("?demo&cityTime");
  assert.equal(await evaluate(run), 0, "disabled coins stay off");
});

cityTest("workflow costs and adopted Value stay current across the table, tooltip and details", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown, frames2 }) => {
    const v = town.viewer, id = "aw-docs", charges = [];
    const metrics = selector => [...v.el.querySelectorAll(selector + " .ccity-metric")].map(node => node.textContent);
    const table = '[data-table="agent"]';
    v.world.on("economy:charged", event => { if (event.id === id) charges.push(event.aic); });
    v.editWorkflow(id);
    const before = metrics(table);
    v.world.dispatch(id);
    v.world.dispatch(id);
    RepoTown.advanceTime("town", { game: 22 });
    await frames2();
    const open = metrics(table);
    const summary = v.el.querySelector(table + " .ccity-economy small")?.textContent;
    v.closeEditor();
    v.pickVital("agents");
    const picker = metrics('.ccity-pick-items [data-id="aw-docs"]');
    v.closeVital();
    v.el.querySelector('.ccity-sr [data-id="aw-docs"]').focus();
    const tip = metrics(".ccity-tip");
    v.inspect(id);
    const details = metrics("dialog[open]");
    const labels = [...v.el.querySelectorAll("dialog[open] .ccity-metric:has(svg path)")].map(n => n.ariaLabel);
    v.inspect(v.model.byId.get(id).for);
    const target = metrics("dialog[open]");
    v.el.querySelector("dialog[open]").close();
    v.minimap(true);
    const layers = [];
    for (const key of ["delivery", "adoption"]) {
      v.minimapLayer(key);
      await frames2();
      const query = v.minimapLayers().find(l => l.id === key).query;
      layers.push(v.minimapQuery(query).find(row => row.id === id));
    }
    return { before, charges, open, picker, tip, details, labels, target, summary, layers };
  });
  assert.deepEqual(result.before, []);
  assert.equal(result.charges.length, 2);
  const [first, last] = result.charges;
  const expected = [`Last run: ${last} AIC`, `${Number((first + last).toFixed(2))} AIC this month`, "2 Value"];
  for (const row of [result.open, result.tip, result.details]) assert.deepEqual(row, expected);
  assert.deepEqual(result.picker, [String(last), "2"]);
  assert.match(result.labels[0], /AI Credits/);
  assert.match(result.labels[2], /Operational Value/);
  assert.deepEqual(result.target, ["2 Value"]);
  assert.match(result.summary, /2 delivered · 2 adopted \(0 by people, 2 by rule\)/);
  assert.partialDeepStrictEqual(result.layers[0], { value: 2, status: "Decided", pending: 0, unknown: 0 });
  assert.partialDeepStrictEqual(result.layers[1], { value: 100, adopted: 2, rejected: 0, acceptedHuman: 0, acceptedFallback: 2 });
});

cityTest("recipe books review without running, invalidate stale previews and apply only to the chosen table", async ({ evaluate }) => {
  const result = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div");
    document.body.append(box);
    const v = RepoTown.view(box, {
      agents: [{ id: "a", engine: "copilot", workflow: { prompt: "Original", maxAic: 2, maxDailyAic: 8 } }],
      runs: [{ id: "r", name: "CI", status: "success" }]
    }, { renderer: "none" });
    try {
      const pack = prompt => ({ version: 1, id: "team", contributes: [
        { id: "check", point: "craft.recipes", recipe: { title: "Check", agent: {
          on: "workflow_dispatch", prompt, permissions: ["issues"], outputs: ["add-comment"] } } },
        { id: "test", point: "craft.recipes", recipe: { title: "Test", actions: {
          on: ["workflow_dispatch"], permissions: ["contents:read"], jobs: [{ id: "test" }] } } }
      ] });
      const handle = v.ui.install(pack("Review <b>this</b>"));
      const wf = id => v.model.byId.get(id).workflow;
      const state = () => ["a", "r"].map(id => v.model.byId.get(id).state);
      const out = { before: state() };
      v.editWorkflow("a");
      let table = box.querySelector('[data-table="agent"]');
      const find = selector => table.querySelector(selector);
      const titles = () => [...table.querySelectorAll("[data-recipe] strong")].map(t => t.textContent);
      const review = () => table.querySelectorAll("[data-recipe]")[titles().length - 1].click();
      const apply = () => find('[data-act="apply-recipe"]').click();
      find('[data-tab="recipes"]').click();
      out.agents = titles();
      review();
      out.preview = find(".ccity-wf-review").innerText;
      out.selected = find('[data-recipe][aria-pressed=true] strong').textContent;
      out.book = titles();
      find('[data-recipe="0"]').click();
      out.switched = find(".ccity-wf-review h3").textContent;
      find('[data-act="back-recipes"]').click();
      review();
      handle.reload(pack("Revised"));
      out.reset = !find('[data-act="apply-recipe"]') && wf("a").prompt === "Original";
      review();
      apply();
      out.agent = [wf("a").prompt, wf("a").maxAic, wf("a").maxDailyAic, document.activeElement.dataset.tab];
      v.editActions("r");
      table = box.querySelector('[data-table="run"]');
      find('[data-tab="recipes"]').click();
      out.runs = titles();
      review();
      out.actions = find(".ccity-wf-review").innerText;
      apply();
      out.jobs = wf("r").jobs.map(j => j.id);
      find('[data-tab="recipes"]').click();
      review();
      handle.dispose();
      out.removed = !find('[data-act="apply-recipe"]') && !titles().includes("Test");
      out.after = state();
      return out;
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result.agents, ["Issue triage", "Daily status", "CI doctor", "PR reviewer", "/plan command", "Docs updater", "Weekly research", "Check"]);
  assert.match(result.preview, /From team.*Permissions: issues: read.*Safe outputs: add-comment.*Prompt: Review <b>this<\/b>/s);
  assert.equal(result.selected, "Check");
  assert.deepEqual(result.book, result.agents);
  assert.equal(result.switched, "Issue triage");
  assert.ok(result.reset);
  assert.deepEqual(result.agent, ["Revised", 2, 8, "craft"]);
  assert.deepEqual(result.runs, ["Node CI", "Release", "Pages deploy", "CodeQL", "Nightly e2e", "Container", "Test"]);
  assert.match(result.actions, /Permissions: contents:read.*test: checkout/s);
  assert.deepEqual(result.jobs, ["test"]);
  assert.ok(result.removed);
  assert.deepEqual(result.after, result.before);
});

cityTest("network ecosystem marks follow blocks from the inventory to the grid and search", async ({ evaluate }) => {
  const result = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div");
    document.body.append(box);
    const v = RepoTown.view(box, { agents: [{ id: "a", engine: "copilot", workflow: { network: ["defaults"] } }] }, { renderer: "none" });
    try {
      v.editWorkflow("a");
      const dialog = box.querySelector('[data-table="agent"]');
      const tab = id => dialog.querySelector('[data-tab="' + id + '"]').click();
      const path = el => el.querySelector("svg path").getAttribute("d");
      tab("network");
      const inventory = Object.fromEntries([...dialog.querySelectorAll('[data-key^="inv:net:"]')]
        .map(el => [el.dataset.inv.slice(4), path(el)]));
      const node = dialog.querySelector('[data-key="inv:net:node"]');
      const svg = node.querySelector("svg");
      const decorative = svg.getAttribute("aria-hidden") === "true" && svg.getAttribute("fill") === "currentColor";
      const label = node.getAttribute("aria-label");
      node.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
      const placed = path(dialog.querySelector('[data-station="network"] [data-block="net:node"]'));
      tab("search");
      const search = dialog.querySelector('[type="search"]');
      search.value = "network: allowed";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      const found = Object.fromEntries([...dialog.querySelectorAll('[data-key^="find:net:"]')]
        .map(el => [el.dataset.inv.slice(4), path(el)]));
      return { inventory, placed, found, label, decorative };
    } finally { v.destroy(); box.remove(); }
  });

  assert.deepEqual(Object.keys(result.inventory).sort(), Object.keys(NETWORK).sort());
  assert.equal(result.inventory.defaults, OCTICONS.globe[0]);
  const paths = Object.values(result.inventory);
  assert.equal(new Set(paths).size, paths.length);
  assert.ok(paths.every(path => path !== OCTICONS.package[0]));
  assert.equal(result.placed, result.inventory.node);
  assert.deepEqual(result.found, result.inventory);
  assert.equal(result.label, "network: allowed: node \u00B7 Node.js");
  assert.equal(result.decorative, true);
});

cityTest("the Engine table crafts engine and model blocks in separate slots in both themes", async ({ evaluate }) => {
  const result = await evaluate(async window => {
    const box = window.document.createElement("div");
    box.style.cssText = "width:304px;height:540px";
    window.document.body.append(box);
    const originalFetch = window.fetch;
    let calls = 0;
    /** @type {() => void} */
    let releaseModels;
    const loading = new Promise(resolve => { releaseModels = () => resolve(undefined); });
    window.fetch = async (url, options) => {
      if (url !== "/.repotown/models" || options.headers.Authorization !== "Bearer fixture") throw new Error("Missing model key");
      calls++;
      await loading;
      return new Response(JSON.stringify({ models: ["agent", "copilot/gpt-5"] }));
    };
    const v = window.RepoTown.view(box, { agents: [{ id: "a", engine: "copilot" }] }, { renderer: "none", modelsKey: "fixture" });
    const out = [];
    try {
      for (const skin of ["night", "daylight"]) {
        window.citySim.skin(skin);
        v.editWorkflow("a");
        const dialog = box.querySelector('[data-table="agent"]');
        const beforeEngine = calls;
        dialog.querySelector('[data-tab="engine"]').click();
        const panel = dialog.querySelector('.ccity-wf-panel:not([hidden])');
        const slot = i => panel.querySelector('[data-slot="' + i + '"]');
        const click = node => node.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
        const original = panel.firstElementChild.querySelectorAll('.ccity-wf-grid [data-slot]').length === 2 &&
          !!panel.firstElementChild.querySelector(".ccity-wf-arrow") && !!panel.firstElementChild.querySelector('[data-act="run"]') &&
          !panel.children[1].querySelector("h3") && !panel.querySelector("select,input") &&
          panel.children[1].querySelector("h4").textContent === "Engine" &&
          ![...panel.querySelectorAll("button")].some(b => b.textContent === "Detect models");
        const wf = () => v.model.byId.get("a").workflow;
        const drag = (key, to) => {
          const block = panel.querySelector('[data-inv="' + key + '"]'), dataTransfer = new DataTransfer();
          block.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer }));
          slot(to).dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer }));
          slot(to).dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
        };
        click(panel.querySelector('[data-inv="engine:codex"]'));
        const engineAffordance = slot(0).getAttribute("aria-label").includes("place engine: codex") &&
          !slot(1).getAttribute("aria-label").includes("place");
        click(slot(1));
        const wrongSlot = wf().engine == null && wf().model === "" && dialog.classList.contains("ccity-wf-holding") &&
          dialog.querySelector(".ccity-wf-status").textContent.includes("engine slot");
        click(slot(0));
        const enginePlaced = wf().engine === "codex" && slot(0).dataset.block === "engine:codex";
        click(panel.querySelector('[data-inv="model:router"]'));
        const modelAffordance = slot(1).getAttribute("aria-label").includes("place model: router");
        click(slot(1));
        const routerPlaced = wf().model === "router" && slot(1).dataset.block === "model:router";
        drag("model:router", 0);
        const routers = ["router", "router/economy", "router/balanced", "router/robust"].map(value => {
          drag("model:" + value, 1);
          return wf().model === value && wf().engine === "codex" && slot(1).dataset.block === "model:" + value;
        });
        slot(1).dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
        const modelCleared = wf().model === "" && wf().engine === "codex" && !slot(1).dataset.block;
        panel.querySelector('[data-inv="model:router/economy"]').focus();
        panel.querySelector('[data-inv="model:router/economy"]').click();
        const keyboardTarget = window.document.activeElement === slot(1);
        slot(1).click();
        const clickPlaced = wf().model === "router/economy";
        const inventoryLoading = beforeEngine === 0 && calls === 1 && panel.querySelector("[role=status]").textContent.includes("Loading");
        releaseModels();
        for (let i = 0; i < 20 && !panel.querySelector('[data-inv="model:copilot/gpt-5"]'); i++) await new Promise(r => setTimeout(r, 10));
        const router = panel.querySelector('[data-inv="model:router"]');
        const routerNames = [...router.parentElement.querySelectorAll("button")].map(b => b.textContent);
        const pinHeading = panel.querySelector('[data-inv="model:copilot/gpt-5"]').parentElement.previousElementSibling;
        const highlighted = router.parentElement.previousElementSibling.textContent.includes("Recommended") &&
          pinHeading.textContent === "Pinned models" && !!(router.compareDocumentPosition(pinHeading) & Node.DOCUMENT_POSITION_FOLLOWING);
        drag("model:copilot/gpt-5", 1);
        const detected = wf().model;
        dialog.querySelector('[data-act="close"]').click();
        v.editWorkflow("a");
        dialog.querySelector('[data-tab="engine"]').click();
        const reopened = slot(0).dataset.block === "engine:codex" && slot(1).dataset.block === "model:copilot/gpt-5";
        dialog.querySelector('[data-tab="md"]').click();
        const exported = dialog.querySelector("pre").textContent.includes('model: "copilot/gpt-5"');
        dialog.querySelector('[data-tab="engine"]').click();
        slot(0).dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
        const engineCleared = wf().engine === null && wf().model === "copilot/gpt-5" && !slot(0).dataset.block;
        slot(1).click();
        panel.querySelector('[data-zone="inv"]').click();
        out.push({ original, engineAffordance, wrongSlot, enginePlaced, modelAffordance, routerPlaced, routers, routerNames, highlighted, inventoryLoading, modelCleared, keyboardTarget, clickPlaced,
          detected, reopened, exported, engineCleared, cleared: wf().model, fits: dialog.scrollWidth === dialog.clientWidth });
      }
      return { out, calls };
    } finally { v.destroy(); box.remove(); window.fetch = originalFetch; window.citySim.skin("night"); }
  });
  const expected = { original: true, engineAffordance: true, wrongSlot: true, enginePlaced: true, modelAffordance: true, routerPlaced: true,
    routers: [true, true, true, true],
    routerNames: ["Automatic", "Economy", "Balanced", "Robust"], highlighted: true,
    modelCleared: true, keyboardTarget: true, clickPlaced: true, detected: "copilot/gpt-5", reopened: true,
    exported: true, engineCleared: true, cleared: "", fits: true };
  assert.deepEqual(result, { out: [{ ...expected, inventoryLoading: true }, { ...expected, inventoryLoading: false }], calls: 1 });
});

cityTest("engine and model blocks show their marks without offering the auto alias", async ({ evaluate }) => {
  const models = ["auto", "copilot/auto", "copilot/gpt-5.3-codex?effort=high", "anthropic/claude-sonnet-5", "haiku", "haku", "google/gemini-3-pro", "gptish"];
  const result = await evaluate(async (window, models) => {
    const box = window.document.createElement("div");
    window.document.body.append(box);
    const originalFetch = window.fetch;
    let calls = 0;
    window.fetch = async () => {
      if (++calls === 1) throw new Error("Model service unavailable");
      return new Response(JSON.stringify({ models: models }));
    };
    const v = window.RepoTown.view(box, { agents: [{ id: "a", engine: "copilot", workflow: { model: "auto" } }] }, { renderer: "none", modelsKey: "fixture" });
    try {
      v.editWorkflow("a");
      const dialog = box.querySelector('[data-table="agent"]');
      const tab = id => dialog.querySelector('[data-tab="' + id + '"]').click();
      const path = el => el.querySelector("svg path").getAttribute("d");
      const inventory = key => dialog.querySelector('[data-inv="' + key + '"]');
      tab("engine");
      const slot = i => dialog.querySelector('[data-station="engine"] [data-slot="' + i + '"]');
      const legacy = slot(1).dataset.block;
      const status = dialog.querySelector(".ccity-wf-panel:not([hidden]) [role=status]");
      for (let i = 0; i < 20 && status.textContent !== "Model service unavailable"; i++) await new Promise(r => setTimeout(r, 10));
      const failure = status.textContent;
      tab("craft");
      tab("engine");
      for (let i = 0; i < 20 && !inventory("model:haiku"); i++) await new Promise(r => setTimeout(r, 10));
      const engineMarks = Object.fromEntries(["codex", "claude", "copilot", "pi", "agy"].map(id => [id, path(inventory("engine:" + id))]));
      const modelMarks = models.slice(2, -1).map(id => path(inventory("model:" + id)));
      const generic = path(inventory("model:gptish")) === path(dialog.querySelector('[data-tab="engine"]'));
      const withheld = !inventory("model:auto") && !inventory("model:copilot/auto");
      const router = !!inventory("model:router");
      inventory("engine:codex").dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
      inventory("model:haiku").dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
      const placed = [path(slot(0)), path(slot(1))];
      tab("search");
      const search = dialog.querySelector('[type="search"]');
      search.value = "Anthropic";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      const found = [...dialog.querySelectorAll('[data-key^="find:model:"]')].map(el => el.dataset.inv);
      search.value = "model: auto";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      return { legacy, failure, calls, engineMarks, modelMarks, generic, withheld, router, placed, found, autoFound: !!inventory("model:auto") };
    } finally { v.destroy(); box.remove(); window.fetch = originalFetch; }
  }, models);
  assert.deepEqual(result, {
    legacy: "model:auto",
    failure: "Model service unavailable", calls: 2,
    engineMarks: Object.fromEntries(["codex", "claude", "copilot", "pi", "agy"].map(id => [id, icons[id][0]])),
    modelMarks: [icons.codex[0], icons.claude[0], icons.claude[0], icons.claude[0], icons.agy[0]],
    generic: true, withheld: true, router: true, placed: [icons.codex[0], icons.claude[0]],
    found: ["model:anthropic/claude-sonnet-5", "model:haiku", "model:haku"], autoFound: false,
  });
});

cityTest("Actions inventories fit beside wide grids and stack below narrow grids", async ({ evaluate, send }) => {
  await evaluate(({ town }) => {
    const v = town.viewer;
    v.editActions(v.model.entities.find(e => e.kind === "run").id);
  });
  for (const width of [1200, 390]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await evaluate(({ town }, wide) => {
      const dialog = town.viewer.el.querySelector('[data-table="run"]');
      for (const tab of ["jobs", "steps", "needs", "triggers", "runner", "permissions"]) {
        dialog.querySelector(`[data-tab="${tab}"]`).click();
        const panel = dialog.querySelector('[role="tabpanel"]:not([hidden])');
        const grid = panel.querySelector(".ccity-wf-grid").getBoundingClientRect();
        const inv = panel.querySelector(".ccity-wf-inv").getBoundingClientRect();
        const picker = panel.querySelector(".ccity-wf-jobs");
        if (picker && picker.getBoundingClientRect().bottom > grid.top) throw Error(`${tab}: misplaced job picker`);
        if (wide ? inv.left < grid.right : inv.top < grid.bottom) throw Error(`${tab}: misplaced inventory`);
        if (dialog.scrollWidth > dialog.clientWidth || (wide && dialog.scrollHeight > dialog.clientHeight))
          throw Error(`${tab}: dialog overflow`);
      }
    }, width === 1200);
  }
});

cityTest("crafting tables and the issue permit are flat and themed in a narrow embed", async ({ evaluate }) => {
  const styles = await evaluate(async ({ document, RepoTown, citySim, frames2 }) => {
    const box = document.createElement("div");
    box.style.cssText = "width:304px;height:340px";
    document.body.append(box);
    const v = RepoTown.view(box, { name: "octo/style", agents: [{ id: "a", engine: "copilot" }], issues: [{ id: "i", title: "Fix it" }] }, { renderer: "none" });
    try {
      v.editWorkflow("a");
      const dialog = box.querySelector('[data-table="agent"]'), css = selector => getComputedStyle(dialog.querySelector(selector));
      const active = () => css('[aria-selected=true]');
      const selects = () => active().borderBottomColor !== css('[aria-selected=false]').borderBottomColor;
      const flat = style => style.borderTopWidth === "1px" && !style.boxShadow.includes("inset");
      const out = { flat: flat(getComputedStyle(dialog)) && flat(css('.ccity-wf-slot')) && flat(css('textarea')),
        tab: selects(), dark: getComputedStyle(dialog).colorScheme };
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
      const rail = dialog.querySelector('[role="tablist"]'), lastTab = dialog.querySelector('[data-tab="md"]');
      out.keyboard = document.activeElement === lastTab && lastTab.getAttribute("aria-selected") === "true" && rail.scrollLeft > 0;
      dialog.querySelector('[data-tab="network"]').click();
      out.fits = dialog.scrollWidth === dialog.clientWidth;
      const last = [...dialog.querySelectorAll('[role="tabpanel"]:not([hidden]) [data-inv]')].at(-1);
      last.scrollIntoView({ block: "end", inline: "nearest" });
      last.focus({ preventScroll: true });
      const tip = dialog.querySelector('[role="tooltip"]'), view = dialog.getBoundingClientRect(), bounds = tip.getBoundingClientRect();
      out.tooltip = !tip.hidden && bounds.left >= view.left && bounds.right <= view.right && bounds.top >= view.top && bounds.bottom <= view.bottom;
      citySim.skin("daylight");
      await frames2();
      out.light = getComputedStyle(dialog).colorScheme;
      v.editIssue("i");
      const permit = box.querySelector(".ccity-is"), title = permit.querySelector("input"), save = permit.querySelector("button[type=submit]");
      const field = getComputedStyle(title), primary = getComputedStyle(save);
      out.issue = flat(getComputedStyle(permit)) && flat(field) && document.activeElement === title && field.outlineStyle === "solid";
      out.primary = primary.backgroundColor !== getComputedStyle(permit.querySelector('.ccity-is-chip')).backgroundColor;
      return out;
    } finally {
      v.destroy();
      box.remove();
      citySim.skin("night");
    }
  });
  assert.deepEqual(styles, { flat: true, tab: true, dark: "dark", keyboard: true, fits: true, tooltip: true, light: "light", issue: true, primary: true });
});

cityTest("Edit with an Agent opens an editable workflow prompt and builds a nearby session lab", async ({ evaluate }) => {
  const result = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div");
    document.body.append(box);
    const v = RepoTown.view(box, { name: "octo/town", agents: [{ id: "docs", name: "Daily docs", engine: "copilot" }] }, { renderer: "none" });
    try {
      v.editWorkflow("docs");
      const button = box.querySelector('[data-table="agent"] [data-act="edit-agent"]');
      button.click();
      const chat = box.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
      const out = { label: button.textContent, draft: prompt.value, focused: chat.open && document.activeElement === prompt,
        editing: v.editing(), actions: !!box.querySelector('[data-table="run"] [data-act="edit-agent"]') };
      chat.close();
      out.cancelled = !v.model.entities.some(e => e.lab);
      v.editWorkflow("docs");
      button.click();
      prompt.value += " Run on Mondays.";
      chat.querySelector("form").requestSubmit();
      const lab = v.model.entities.find(e => e.lab);
      const from = v.layout.lots.get("docs"), to = v.layout.lots.get(lab.id);
      out.prompt = lab.sessionPrompt;
      // A workflow occupies a 2x1 lot, so measure from its nearer tile.
      const tiles = from.wide ? [from.x - 0.5, from.x + 0.5] : [from.x];
      out.distance = Math.min(...tiles.map(x => Math.hypot(x - to.x, from.z - to.z)));
      return out;
    } finally { v.destroy(); box.remove(); }
  });
  const draft = '/agentic-workflows edit the "Daily docs" agentic workflow in octo/town.';
  assert.deepEqual(result, { label: "Edit with an Agent", draft, focused: true, editing: null, actions: false,
    cancelled: true, prompt: `${draft} Run on Mondays.`, distance: 1 });
});

cityTest("engine blocks show their factory marks from inventory to placement and search", async ({ evaluate }) => {
  const marks = await evaluate(({ town }) => {
    town.viewer.editWorkflow("aw-docs");
    const ed = town.viewer.el.querySelector('[data-table="agent"]');
    const paths = el => [...el.querySelectorAll("svg path")].map(p => p.getAttribute("d"));
    ed.querySelector('[data-tab="engine"]').click();
    const row = ed.querySelector('[data-inv^="engine:"]').closest(".ccity-wf-row");
    const inventory = Object.fromEntries([...row.querySelectorAll("[data-inv]")].map(b => [b.dataset.inv, paths(b)]));
    ed.querySelector('[data-inv="engine:copilot"]').click();
    const held = paths(ed.querySelector(".ccity-wf-cursor"));
    ed.querySelector('[data-station="engine"] [data-slot]').click();
    const placed = paths(ed.querySelector('[data-station="engine"] [data-block="engine:copilot"]'));
    ed.querySelector('[data-inv="model:router/balanced"]').dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    ed.querySelector('[data-tab="search"]').click();
    const found = paths(ed.querySelector('[data-key="find:engine:copilot"]'));
    const search = ed.querySelector('[data-key="search"]');
    search.value = "declarative";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    const matches = [...ed.querySelectorAll('[data-key^="find:"]')].map(b => b.dataset.inv);
    ed.querySelector('[data-key="find:engine:opencode"]').click();
    ed.querySelector('[data-tab="engine"]').click();
    const selected = [...ed.querySelectorAll('[data-station="engine"] [data-block]')].map(b => b.dataset.block);
    ed.querySelector('[data-tab="md"]').click();
    return { inventory, held, placed, found, matches, selected, markdown: ed.querySelector(".ccity-wf-md").textContent };
  });
  assert.deepEqual(marks.inventory, Object.fromEntries(ENGINES.map(id => [`engine:${id}`, icons[id]])));
  for (const mark of [marks.held, marks.placed, marks.found]) assert.deepEqual(mark, icons.copilot);
  assert.deepEqual(marks.matches, Object.keys(DECLARATIVE_ENGINES).map(id => `engine:${id}`));
  assert.deepEqual(marks.selected, ["engine:opencode", "model:router/balanced"]);
  assert.match(marks.markdown, /engine: opencode\n/);
  assert.match(marks.markdown, /model: "router\/balanced"\n/);
  assert.match(marks.markdown, /imports:\n {2}- github\/gh-aw\/\.github\/workflows\/shared\/opencode\.md@[a-f0-9]{40}\n/);
});

cityTest("crafting presentation updates both profiles without replacing the active grid", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town }) => {
    const v = town.viewer;
    const manifest = title => ({ version: 1, id: "stations", contributes: [
      { id: "network", point: "crafting.tabs", view: { target: "agent", station: "network", title, icon: "book", hint: "Review access" } },
      { id: "search", point: "crafting.tabs", view: { target: "run", station: "search", tab: "Find", empty: "Try another block" } }
    ] });
    v.editWorkflow("aw-docs");
    const agent = v.el.querySelector('[data-table="agent"]'), network = () => agent.querySelector('[data-tab="network"]');
    network().click();
    const grid = agent.querySelector('[data-station="network"]');
    const ext = v.ui.install(manifest("Access"));
    const out = [network().textContent, grid.getAttribute("aria-label"), agent.querySelector('[role=tabpanel]:not([hidden])').textContent.includes("Review access")];
    ext.reload(manifest("Allowed"));
    out.push(network().title, grid.isConnected);
    v.closeEditor(); v.editActions(v.model.entities.find(e => e.kind === "run").id);
    const run = v.el.querySelector('[data-table="run"]'), search = run.querySelector('[data-tab="search"]');
    search.click();
    const input = run.querySelector('[type="search"]');
    input.value = "missing-block"; input.dispatchEvent(new Event("input", { bubbles: true }));
    out.push(search.textContent, run.textContent.includes("Try another block"));
    ext.dispose();
    out.push(input.value, run.textContent.includes("No block matches"));
    v.closeEditor(); v.editWorkflow("aw-docs");
    out.push(network().title);
    return out;
  }), ["Access", "Access grid: pick a block up, then choose a slot", true, "Allowed", true, "Find", true, "missing-block", true, "Network"]);
});

cityTest("crafting tab order follows overrides without losing keyboard focus", async ({ evaluate }) => {
  const result = await evaluate(({ town, document }) => {
    const v = town.viewer;
    const manifest = order => ({ version: 1, id: "order", contributes: [
      { id: "network", point: "crafting.tabs", view: { target: "agent", station: "network", order } }
    ] });
    v.editWorkflow("aw-docs");
    const agent = v.el.querySelector('[data-table="agent"]');
    const state = () => ({
      first: [...agent.querySelectorAll("[role=tab]")].slice(0, 3).map(t => t.dataset.tab),
      selected: agent.querySelector('[role=tab][aria-selected=true]').dataset.tab,
      focus: document.activeElement.dataset.tab
    });
    const ext = v.ui.install(manifest(5));
    const installed = state();
    const keys = ["Home", "ArrowLeft", "ArrowRight", "End", "Home"].map(key => {
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      return state().focus;
    });
    ext.reload(manifest(10));
    const tied = state();
    ext.dispose();
    const restored = state();
    v.closeEditor();
    return { installed, keys, tied, restored };
  });
  assert.deepEqual(result, {
    installed: { first: ["network", "craft", "engine"], selected: "craft", focus: "craft" },
    keys: ["network", "md", "network", "md", "network"],
    tied: { first: ["craft", "network", "engine"], selected: "network", focus: "network" },
    restored: { first: ["craft", "engine", "network"], selected: "network", focus: "network" },
  });
});

cityTest("waiting work subtitles reload in place and follow queue positions", async ({ evaluate }) => {
  const result = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div");
    document.body.append(box);
    const v = RepoTown.view(box, { queues: [{ id: "q", items: [
      { id: "one", title: "First" }, { id: "two", title: "Second" }
    ] }] }, { renderer: "none" });
    try {
      v.editQueue("q");
      const table = box.querySelector('[data-table="queue"]');
      const captions = () => [...table.querySelectorAll("[data-item] small")].map(el => el.textContent);
      const first = table.querySelector("[data-item]");
      const pack = subtitle => ({ version: 1, id: "coach", contributes: [
        { id: "waiting", point: "queue.cards", view: { subtitle } }
      ] });
      /** @type {unknown[]} */
      const out = [captions()];
      const ext = v.ui.install(pack({ template: "<b>{crateTitle}</b>" }));
      out.push(captions(), !table.querySelector("b"));
      ext.reload(pack({ when: { field: "cratePosition", above: 1 }, then: "Later", else: "Next" }));
      out.push(captions(), first === document.activeElement, first.querySelector("strong").textContent);
      table.querySelectorAll(".ccity-wf-foot button")[1].click();
      out.push(captions());
      ext.dispose();
      out.push(captions());
      return out;
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result, [["1 · one", "2 · two"], ["<b>First</b>", "<b>Second</b>"], true,
    ["Next", "Later"], true, "First", ["Next"], ["1 · two"]]);
});

cityTest("a queue without a configured workflow can cancel work but not dispatch it", async ({ evaluate }) => {
  const result = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div");
    document.body.append(box);
    const v = RepoTown.view(box, { agents: [{ id: "unrelated", engine: "copilot" }],
      queues: [{ id: "q", items: [{ id: "work" }] }] }, { renderer: "none" });
    try {
      box.querySelector('.ccity-sr [data-id="q"]').click();
      const table = box.querySelector('[data-table="queue"]');
      const [dispatch, cancel] = table.querySelectorAll(".ccity-wf-foot button");
      const ext = v.ui.install({ version: 1, id: "coach", contributes: [
        { id: "review", point: "queue.review", widget: { type: "section", value: { template: "Check <b>{crateId}</b>" } } }
      ] });
      const review = table.textContent.includes("Check <b>work</b>") && !table.querySelector("b");
      const warning = table.textContent.includes("no workflow configured");
      const disabled = dispatch.disabled;
      ext.dispose();
      cancel.click();
      return { review, warning, disabled, remaining: v.model.byId.get("q").count };
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result, { review: true, warning: true, disabled: true, remaining: 0 });
});

cityTest("city workers replicate changes, deliver shipments and support Actions and agent workflow editing", async ({ send, evaluate }) => {
  // A server in a Web Worker: one client's replica drives a viewer, another client's transaction reaches it.
  const networked = await evaluate(async ({ RepoTown, document }) => {
    const until = async ok => { for (let i = 0; i < 400 && !ok(); i++) await new Promise(r => setTimeout(r, 10)); return ok(); };
    const server = RepoTown.spawn({ data: { name: "octo-org/net", issues: [{ id: "i1" }], people: [{ id: "m", avatar: "mona", visits: ["i1", "branch"] }] },
      game: { game: "stroll", cast: { m: "patrol" } } });
    const a = server.connect({ id: "a" }), b = server.connect({ id: "b" });
    await Promise.all([server.ready, a.ready, b.ready]);
    const div = document.createElement("div"); div.style.cssText = "width:400px;height:300px"; document.body.append(div);
    const v = RepoTown.view(div, null, { world: a, renderer: "none" });
    const before = v.stats().entities;
    await b.transact([{ op: "put", key: "pulls/p1", value: { state: "open", size: 40 } }]);
    const seen = await until(() => v.model.byId.has("p1") && a.pending === 0);
    const at = a.npc("m"), from = [at.x, at.z], moved = await until(() => (a.advance(), a.npc("m").x !== from[0] || a.npc("m").z !== from[1]));
    const out = { before, after: v.stats().entities, seen, moved, game: a.game, script: a.npc("m").script, listed: !!v.el.querySelector('.ccity-sr [data-id="p1"]') };
    v.destroy(); div.remove(); server.terminate();
    const early = RepoTown.spawn({ data: { name: "octo-org/early" } });
    early.terminate();
    out.early = await early.ready.then(() => "ready", e => e.status);
    // Game code is never accepted: not functions, not script URLs, not compiled games.
    out.refused = [() => ({}), "game.js", RepoTown.defineGame("town")].map(game => { try { RepoTown.spawn({ data: {}, game }).terminate(); return "spawned"; } catch (e) { return e.status; } });
    out.module = (await import(new URL("./engine/city.js", location.href).href)).default === RepoTown;
    return out;
  });
  assert.deepEqual(networked, { before: 2, after: 3, seen: true, moved: true, game: "stroll", script: "patrol", listed: true, early: "CANCELLED",
    refused: ["INVALID_ARGUMENT", "INVALID_ARGUMENT", "INVALID_ARGUMENT"], module: true });

  const shipment = await evaluate(async window => {
    const box = window.document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;width:640px;height:480px";
    window.document.body.append(box);
    const v = window.RepoTown.view(box, { agents: [{ id: "a", engine: "pi", workflow: { tools: ["comment-memory"], outputs: ["enqueue"] } }],
      pulls: [{ id: "pr" }], queues: [{ id: "q", agent: "a" }] }, { game: { economy: false } });
    v.fit(); await window.frames2();
    v.world.dispatch("a", "pr");
    for (let i = 0; i < 114; i++) v.world.step();
    await window.frames2();
    const first = v.snapshot(), waiting = v.world.model.byId.get("q").count;
    for (let i = 0; i < 18; i++) v.world.step();
    const moved = first !== v.snapshot();
    for (let i = 0; i < 30; i++) v.world.step();
    const delivered = v.world.model.byId.get("q").count, note = v.world.model.byId.get("pr").commentMemory;
    v.destroy(); box.remove();
    return { waiting, moved, delivered, note: !!note, errors: window.errors };
  });
  assert.deepEqual(shipment, { waiting: 0, moved: true, delivered: 1, note: true, errors: [] });

  const queue = await evaluate(({ town, citySim }) => {
    const v = town.viewer, el = v.el, pool = () => v.model.byId.get("triage-pool");
    el.querySelector('.ccity-sr [data-id="triage-pool"]').click();
    const table = el.querySelector('[data-table="queue"]'), cards = () => table.querySelectorAll("[data-item]");
    const [dispatch, cancel] = table.querySelectorAll(".ccity-wf-foot button");
    const before = pool().count, second = cards()[1].dataset.item;
    cards()[1].click();
    const out = { open: v.editing(), selected: cards()[1].getAttribute("aria-pressed"), picker: !!table.querySelector("select"),
      workflow: table.querySelector(".ccity-wf-table").textContent.includes("Workflow: " + v.model.byId.get(pool().agent).label),
      copy: !!table.querySelector('h2 button[aria-label="Copy link"] svg') };
    cancel.click();
    out.cancelled = !pool().items.some(i => i.id === second) && dispatch.disabled;
    cards()[0].click();
    const queued = v.world.workflowStatus("aw-triage").queued;
    dispatch.click();
    out.sent = v.world.workflowStatus("aw-triage").queued === queued + 1;
    v.update(citySim.snapshot());
    out.removed = before - cards().length;
    v.closeEditor();
    v.fit();
    return out;
  });
  assert.deepEqual(queue, { open: "triage-pool", selected: "true", picker: false, workflow: true, copy: true, cancelled: true, sent: true, removed: 2 });

  // The crafting table: a workflow always has its prompt block, and a trigger dropped on a tool puts the tool on the cursor.
  const crafted = await evaluate(({ town, document }) => {
    town.viewer.editWorkflow("aw-docs");
    const ed = town.viewer.el.querySelector(".ccity-wf"), panel = () => ed.querySelector(".ccity-wf-panel:not([hidden])");
    const click = (t, shiftKey = false) => t.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey, detail: 1 }));
    const grid = () => [...panel().querySelectorAll(".ccity-wf-grid button")].map(b => b.dataset.block || null);
    const out = { prompt: grid().includes("in:prompt"), book: !panel().querySelector(".ccity-wf-book").hidden };
    const tip = ed.querySelector(".ccity-wf-tip");
    out.openedOnTab = document.activeElement === ed.querySelector('[role="tab"][aria-selected="true"]') && tip.hidden;
    panel().querySelector(".ccity-wf-grid [data-block]").focus();
    out.blockTip = !tip.hidden && document.activeElement.getAttribute("aria-describedby") === tip.id;
    click(panel().querySelector('.ccity-wf-grid [data-block="in:prompt"]'), true);
    out.kept = grid().includes("in:prompt");
    click(panel().querySelector('[data-inv="on:issues"]'));
    click(panel().querySelector('.ccity-wf-grid [data-block="do:edit"]'));
    const wf = town.viewer.model.byId.get("aw-docs").workflow;
    Object.assign(out, { on: wf.on, tools: wf.tools, holding: ed.classList.contains("ccity-wf-holding"), cursor: !!ed.querySelector('.ccity-wf-cursor .ccity-wf-item') });
    ed.querySelector('[data-act="close"]').click();
    return out;
  });
  assert.deepEqual(crafted, { prompt: true, book: true, openedOnTab: true, blockTip: true, kept: true, on: "issues", tools: ["cache-memory", "repo-memory"], holding: true, cursor: true });

  // The Actions crafting table: clicking an Actions run crafts its jobs, each job's steps and needs, and its result slot dispatches it.
  const actions = await evaluate(({ town }) => {
    const run = town.viewer.model.entities.find(e => e.kind === "run" && !["queued", "running"].includes(e.state));
    const out = { opened: town.viewer.editActions(run.id), notAgent: town.viewer.editWorkflow(run.id) };
    const ed = town.viewer.el.querySelector('.ccity-wf[data-table="run"]'), panel = () => ed.querySelector(".ccity-wf-panel:not([hidden])");
    const click = t => t.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    const grid = () => [...panel().querySelectorAll(".ccity-wf-grid button")].map(b => b.dataset.block).filter(Boolean);
    const wf = () => town.viewer.model.byId.get(run.id).workflow;
    Object.assign(out, { visible: !ed.hidden, editing: town.viewer.editing() === run.id, jobs: grid() });
    click(ed.querySelector('[data-tab="steps"]'));
    out.picker = [...panel().querySelectorAll(".ccity-wf-chip")].map(b => b.dataset.job);
    click(panel().querySelector('.ccity-wf-chip[data-job="test"]'));
    click(panel().querySelector('[data-inv="step:lint"]'));
    click(panel().querySelector(".ccity-wf-grid .ccity-wf-empty"));
    out.steps = wf().jobs.find(j => j.id === "test").steps;
    click(ed.querySelector('[data-tab="needs"]'));
    out.needInv = [...panel().querySelectorAll("[data-inv]")].map(b => b.dataset.inv);
    click(ed.querySelector('[data-tab="yaml"]'));
    out.yaml = /- name: Lint\n\s+run: npm run lint/.test(panel().querySelector(".ccity-wf-md").textContent);
    click(ed.querySelector('[data-tab="jobs"]'));
    click(panel().querySelector('[data-act="run"]'));
    out.dispatched = town.viewer.world.runStatus(run.id).queued;
    out.status = ed.querySelector(".ccity-wf-status").textContent;
    ed.querySelector('[data-act="close"]').click();
    out.closed = ed.hidden && town.viewer.editing() === null;
    return out;
  });
  assert.deepEqual(actions, { opened: true, notAgent: false, visible: true, editing: true, jobs: ["job:build", "job:test"], picker: ["build", "test"],
    steps: ["checkout", "setup-node", "install", "test", "lint"], needInv: ["need:build"], yaml: true, dispatched: true, status: actions.status, closed: true });
  assert.match(actions.status, /Dispatched|Queued/);

  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const workflows = toCityData({ workflows: [{ id: 11, name: "Triage", path: ".github/workflows/issue-triage.lock.yml", state: "active" }] }).data.agents;
  const session = await evaluate(async ({ document, RepoTown, frames2 }, workflows) => {
    const box = document.createElement("div"); box.style.cssText = "width:800px;height:600px"; document.body.append(box);
    const data = { name: "octo/live", agents: workflows, issues: [{ id: "i", number: 7, title: "Fix it" }],
      pulls: [{ id: "p", number: 9, title: "Review it", checks: "failure", review: "pending" }],
      dependencies: [{ id: "lodash", name: "lodash", number: 12, ecosystem: "npm", version: "4.17.20", latest: "4.17.21", severity: "high" }] };
    /** @type {() => void} */
    let refresh;
    const starts = [];
    const live = { mode: "read", repo: data.name, data, version: 1, tasks: [], act() {}, start() {}, stop() {},
      on(fn) { refresh = fn; return () => {}; },
      async task(action) {
        if (action.type === "conversation") return { messages: [] };
        starts.push(action);
        const id = ["dep-task", "lab", "workflow-task"][starts.length - 1];
        live.lots = { ...live.lots, [id]: action.lot };
        live.tasks.push({ id, label: "Queued" });
        live.data = { ...data, agents: [...data.agents, ...live.tasks.map(task => ({ id: task.id, name: "R&D", engine: "copilot", lab: true }))] };
        live.version++; refresh();
        return { id };
      } };
    const v = RepoTown.view(box, null, { live, sound: false });
    const chat = box.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
    v.ui.install({ version: 1, id: "sample", contributes: [
      { id: "hint", point: "session.context", widget: { type: "section", value: { template: "Display only: {itemLabel}" } } }
    ] });
    v.createSession("Investigate the failing checks");
    const proposed = { open: chat.open, draft: prompt.value, started: starts.length, hidden: chat.querySelector(".ccity-task-context").hidden };
    chat.close();
    box.querySelector('.ccity-sr [data-id="lodash"]').click();
    const dependency = { open: chat.open, prompt: prompt.value, context: chat.querySelector(".ccity-task-context").textContent,
      alertLink: chat.querySelector(".ccity-task-context a")?.href };
    chat.querySelector("button[type=submit]").click();
    await frames2();
    const dependencyStart = starts[0];
    const dependencyCourier = v.world.npcs.some(n => n.carrying?.output === "session");
    chat.close();
    const open = (id, selector = ".ccity-session") => {
      box.querySelector('.ccity-sr [data-id="' + id + '"]').click();
      box.querySelector("dialog[open] " + selector).click();
      return prompt.value;
    };
    const prompts = v.ui.install({ version: 1, id: "prompts", contributes: [
      { id: "issue", point: "session.prompts", view: { kind: "issue", template: "Plan {label} in {repo} #{number} ({state})" } },
      { id: "scope", point: "session.prompts", view: { kind: "issue", forAction: "review", template: "Review {label}" } },
      { id: "review", point: "actions", action: { title: "Review", command: "session.create", placements: ["inspector"] } }
    ] });
    const custom = open("i");
    chat.close();
    const scoped = open("i", '[data-action="prompts:review"]');
    const customBefore = starts.length;
    prompt.value += " Player edit.";
    prompts.dispose();
    const customEdited = prompt.value;
    chat.close();
    const issue = open("i");
    chat.close();
    const pull = open("p"), before = starts.length;
    const pullRows = Array.from(chat.querySelector(".ccity-task-context").children, row => row.textContent);
    prompt.value += " Check CI.";
    chat.querySelector("button[type=submit]").click();
    await frames2();
    const courier = v.world.npcs.find(n => n.carrying?.output === "session");
    const during = { from: courier?.carrying.agent, to: courier?.target, visible: v.model.byId.has("lab"),
      reserved: v.layout.lots.has("lab"), chat: chat.open };
    live.version++; refresh();
    during.afterPoll = v.model.byId.has("lab");
    for (let i = 0; i < 60; i++) v.world.step();
    await frames2();
    const lab = v.model.byId.get("lab")?.lab;
    v.editWorkflow("agent-11");
    box.querySelector('[data-act="edit-agent"]').click();
    const workflow = { draft: prompt.value, before: starts.length };
    prompt.value += " Update labels.";
    chat.querySelector("button[type=submit]").click();
    await frames2();
    workflow.placed = v.model.byId.get("workflow-task")?.lab && v.layout.lots.has("workflow-task") && !chat.open;
    v.destroy(); box.remove();
    return { proposed, dependency, dependencyStart, dependencyCourier, custom, scoped, customBefore, customEdited, issue, pull, pullRows, before, starts, during, lab, workflow };
  }, workflows);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  assert.deepEqual(session.proposed, { open: true, draft: "Investigate the failing checks", started: 0, hidden: true });
  assert.equal(session.dependency.open, true);
  assert.match(session.dependency.prompt, /Fix the Dependabot security alert for lodash in octo\/live\./);
  assert.match(session.dependency.prompt, /Dependabot details: https:\/\/github\.com\/octo\/live\/security\/dependabot\/12/);
  assert.match(session.dependency.prompt, /Package ecosystem: npm\nCurrent version: 4\.17\.20\nLatest reported version: 4\.17\.21\nSeverity: high/);
  assert.match(session.dependency.context, /Dependabot alert: lodash/);
  assert.match(session.dependency.context, /Current version: 4\.17\.20/);
  assert.match(session.dependency.context, /Alert #12.*Ecosystem: npm.*Latest reported version: 4\.17\.21.*Severity: high.*Display only: lodash/);
  assert.doesNotMatch(session.dependencyStart.prompt, /Display only/);
  assert.equal(session.dependency.alertLink, "https://github.com/octo/live/security/dependabot/12");
  assert.equal(session.dependencyStart.type, "start");
  assert.match(session.dependencyStart.prompt, /Dependabot details: https:\/\/github\.com\/octo\/live\/security\/dependabot\/12/);
  assert.ok(Number.isInteger(session.dependencyStart.lot.slot));
  assert.equal(session.dependencyCourier, false, "dependency tasks do not try to deliver a session courier from a dependency");
  assert.equal(session.custom, "Plan Fix it in octo/live #7 (open)");
  assert.equal(session.customBefore, 1);
  assert.equal(session.scoped, "Review Fix it");
  assert.equal(session.customEdited, `${session.scoped} Player edit.`);
  assert.equal(session.issue, "Work on issue octo/live#7.");
  assert.equal(session.pull, "Work on pull request octo/live#9.");
  assert.deepEqual(session.pullRows, ["Checks: failure", "Review: pending", "Display only: Review it"]);
  assert.equal(session.before, 1);
  assert.equal(session.starts.length, 3);
  assert.equal(session.starts[1].type, "start");
  assert.equal(session.starts[1].prompt, `${session.pull} Check CI.`);
  assert.ok(Number.isInteger(session.starts[1].lot.slot));
  assert.deepEqual(session.during, { from: "p", to: "lab", visible: false, reserved: true, chat: false, afterPoll: false });
  assert.equal(session.lab, true);
  assert.deepEqual(session.workflow, { draft: '/agentic-workflows edit the "Triage" agentic workflow in octo/live at .github/workflows/issue-triage.md.', before: 2, placed: true });
  assert.equal(session.starts[2].type, "start");
  assert.equal(session.starts[2].prompt, `${session.workflow.draft} Update labels.`);
  assert.ok(Number.isInteger(session.starts[2].lot.slot));

  // For real: a live city opens both crafting tables read only, as the city's view of each workflow with a link to the real one.
  const readOnly = await evaluate(async window => {
    const box = window.document.createElement("div"); box.style.cssText = "position:fixed;left:0;top:0;width:800px;height:600px"; window.document.body.append(box);
    const gh = "https://github.com/octo/live/actions/runs/";
    const data = { name: "octo/live", host: "https://github.com", branch: { name: "main", status: "success" },
      agents: [{ id: "agent-1", name: "Docs", engine: "copilot", status: "success", url: gh + 1 }],
      runs: [{ id: "run-2", number: 2, name: "CI", status: "success", workflow: { on: ["push", "workflow_dispatch"] }, url: gh + 2 }] };
    const live = { mode: "read", repo: "octo/live", data, version: 1, labels: [], act: async () => ({}), on: () => () => {}, start() {}, stop() {} };
    const v = window.RepoTown.view(box, null, { live, renderer: "none", sound: false });
    const click = (t, shiftKey = false) => t.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey, detail: 1 }));
    const look = (id, table) => {
      const ed = v.el.querySelector('.ccity-wf[data-table="' + table + '"]'), panel = () => ed.querySelector(".ccity-wf-panel:not([hidden])");
      const before = JSON.stringify(v.model.byId.get(id).workflow);
      const out = { readonly: ed.dataset.readonly, link: ed.querySelector("h2 a")?.href, links: ed.querySelectorAll("a[href]").length,
        runTitle: ed.querySelector("h2 a")?.textContent, tabs: [...ed.querySelectorAll("[role=tab]")].map(t => t.dataset.tab),
        inventory: !!ed.querySelector("[data-inv]"), session: !!ed.querySelector('[data-act="edit-agent"]'), blocks: panel().querySelectorAll(".ccity-wf-grid [data-block]").length };
      window.navigator.clipboard.writeText = async value => { out.copied = value; };
      try { ed.querySelector('h2 button[aria-label="Copy GitHub link"]').click(); }
      finally { delete window.navigator.clipboard.writeText; }
      const block = panel().querySelector(".ccity-wf-grid [data-block]");
      click(block); out.holding = ed.classList.contains("ccity-wf-holding"); click(block, true);
      click(panel().querySelector('[data-act="run"]'));
      click(ed.querySelector('[data-tab="settings"]'));
      out.locked = [...panel().querySelectorAll("input,select,textarea")].every(i => i.readOnly || i.disabled);
      if (table === "agent") {
        click(ed.querySelector('[data-tab="engine"]'));
        out.locked &&= !panel().querySelector("[data-inv], input, select, [draggable=true]");
      }
      out.status = ed.querySelector(".ccity-wf-status").textContent;
      ed.querySelector('[data-act="close"]').click();
      out.unchanged = JSON.stringify(v.model.byId.get(id).workflow) === before;
      return out;
    };
    await v.ui.ready;
    v.ui.install({ version: 1, id: "live.tabs", contributes: [
      { id: "yaml", point: "crafting.tabs", view: { target: "run", station: "yaml", order: 5 } },
      { id: "search", point: "crafting.tabs", view: { target: "run", station: "search", order: 1 } },
      { id: "recipes", point: "crafting.tabs", view: { target: "agent", station: "recipes", order: 1 } }
    ] });
    const out = { agent: v.editWorkflow("agent-1") && look("agent-1", "agent"), run: v.editActions("run-2") && look("run-2", "run"),
      legend: v.el.querySelector(".ccity-legend")?.textContent.includes("click to view its workflow"), errors: [...window.errors] };
    v.destroy(); box.remove();
    return out;
  });
  for (const [table, gh, tabs] of /** @type {const} */ ([
    ["agent", 1, ["craft", "engine", "network", "permissions", "settings", "md"]],
    ["run", 2, ["yaml", "jobs", "steps", "needs", "triggers", "runner", "permissions", "settings"]],
  ])) {
    const t = readOnly[table];
    assert.equal(t.readonly, "true", `${table} table is read only`);
    assert.equal(t.link, `https://github.com/octo/live/actions/runs/${gh}`, `${table} table links to GitHub`);
    assert.equal(t.links, 1, `${table} table links GitHub once`);
    assert.equal(t.runTitle, `run ${gh}`);
    assert.equal(t.copied, t.link);
    assert.deepEqual(t.tabs, tabs);
    assert.ok(!t.tabs.includes("recipes") && !t.tabs.includes("search"), `${table} table hides recipes and search`);
    assert.equal(t.inventory, false, `${table} table has no inventory`);
    assert.equal(t.session, false, "no agent sessions without presenter tasks in live mode");
    assert.ok(t.blocks > 0, `${table} table shows its blocks`);
    assert.equal(t.holding, false, `${table} blocks cannot be picked up`);
    assert.equal(t.locked, true, `${table} settings are locked`);
    assert.equal(t.unchanged, true, `${table} workflow is unchanged`);
  }
  assert.doesNotMatch(readOnly.run.status, /dispatch/i);
  assert.equal(readOnly.legend, true, "the legend says clicking views the workflow");
  assert.deepEqual(readOnly.errors, []);

  // For real with --city-write: the crafting table edits the real workflow file, keeps what blocks cannot encode,
  // and Propose sends the changed file to GitHub after the "It's for real!" confirmation.
  const liveData = toCityData({ repo: { nameWithOwner: "octo/city", url: "https://github.com/octo/city", defaultBranchRef: { name: "main" } }, login: "octocat", issues: [],
    pulls: [{ number: 4, title: "Edit", state: "OPEN", isDraft: false, author: { login: "octocat" }, url: "https://github.com/octo/city/pull/4", headRefName: "city/triage", statusCheckRollup: [] }],
    runs: [], workflows: [{ id: 11, name: "Triage", path: ".github/workflows/triage.lock.yml", state: "active" }], labels: [] }).data;
  const proposed = await evaluate(async ({ document, RepoTown }, liveData) => {
    const tick = () => new Promise(r => setTimeout(r, 0)), acts = [];
    const client = { mode: "write", repo: "octo/city", url: "https://github.com/octo/city", data: liveData, labels: [], version: 1, updated: "", error: "", room: false, confirmed: false,
      on: () => () => {}, start() {}, stop() {}, refresh: async () => client, confirm() { client.confirmed = true; },
      source: async id => ({ id, kind: "agent", path: ".github/workflows/triage.md", sha: "b".repeat(40), head: "c".repeat(40), branch: "main",
        content: "---\non: issues\ntools:\n  serena: [go]\nsafe-outputs:\n  add-labels:\n---\n\n# Triage\n" }),
      act: async a => { acts.push(a); return { id: "pull-4", url: "https://github.com/octo/city/pull/4", changed: true, compiled: ".github/workflows/triage.lock.yml" }; } };
    const box = document.createElement("div"); box.style.cssText = "position:fixed;left:0;top:0;width:900px;height:700px"; document.body.append(box);
    const v = RepoTown.view(box, null, { live: client, sound: false, motion: false });
    const out = { opened: v.editWorkflow("agent-11") };
    await tick(); await tick();
    const ed = box.querySelector('.ccity-wf[data-table="agent"]'), panel = () => ed.querySelector(".ccity-wf-panel:not([hidden])");
    const click = (t, shiftKey = false) => t.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey, detail: 1 }));
    const save = ed.querySelector('[data-act="save"]');
    Object.assign(out, { visible: !ed.hidden, tabs: [...ed.querySelectorAll("[data-tab]")].map(t => t.dataset.tab), clean: save.disabled });
    click(panel().querySelector('[data-inv="do:github"]'), true);
    out.dirty = !save.disabled;
    click(ed.querySelector('[data-tab="md"]'));
    out.kept = panel().querySelector(".ccity-wf-kept").textContent;
    out.file = panel().querySelector(".ccity-wf-md").textContent;
    click(save);
    await tick();
    const real = box.querySelector(".ccity-real");
    out.asked = !real.hidden && real.textContent.includes("open a pull request that changes .github/workflows/triage.md");
    real.querySelector(".ccity-real-yes").click();
    await tick(); await tick();
    out.act = acts.map(a => [a.type, a.id, a.sha === "b".repeat(40), a.head === "c".repeat(40), a.content]);
    out.status = ed.querySelector(".ccity-wf-status").textContent;
    out.after = save.disabled;
    v.destroy(); box.remove();
    return out;
  }, liveData);
  const editedFile = "---\non: issues\ntools:\n  serena: [go]\n  github:\nsafe-outputs:\n  add-labels:\n---\n\n# Triage\n";
  assert.deepEqual(proposed, { opened: true, visible: true, tabs: ["craft", "engine", "network", "permissions", "settings", "search", "md"], clean: true, dirty: true,
    kept: "Kept as written, not as blocks: tools: serena", file: editedFile, asked: true, act: [["workflow.edit", "agent-11", true, true, editedFile]],
    status: "Opened #4 with your changes to .github/workflows/triage.md and its compiled triage.lock.yml.", after: true });
});
