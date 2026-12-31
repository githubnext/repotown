import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { OCTICONS } from "../src/engine/octicons.js";
import { TILES } from "../src/engine/playbooks/language.js";
import { STARTERS } from "../src/engine/playbooks/manifest.js";
import { EXAMPLES } from "../src/engine/playbooks/examples.js";
import { SPEC_ACTIONS } from "../src/engine/playbooks/specification.js";
import creative from "../src/engine/ui/creative-dashboard.json" with { type: "json" };
import { cityTest } from "./city-browser.mjs";
import { deflateRawSync } from "node:zlib";

const rows = {
  name: "sample/playbooks", host: false,
  people: [{ id: "ducky", avatar: "ducky" }, { id: "mona", avatar: "mona" }],
  pulls: Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, number: i + 1, checks: i < 2 ? "failure" : "success" })),
};

async function fixture({ navigate, evaluate }, data = rows, simulation = {}, theme = "night") {
  const game = { seed: "triage", step: 1 / 72, simulation: { meetings: [], ...simulation } };
  await navigate(`?cityTime&theme=${theme}&config=${encodeURIComponent(JSON.stringify({ data, game }))}`);
  await evaluate(async window => {
    window.v = window.town.viewer;
    await window.v.ui.ready;
    window.board = window.v.world.playbooks;
    window.paint = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    window.pb = window.v.el.querySelector('[data-table="playbook"]');
    window.find = s => window.pb.querySelector(s);
    window.control = key => window.find('[data-control="playbooks.' + key + '"],[data-tab="' + key + '"]') ||
      (key === "dismiss" ? window.find('[data-act="close"]') : null);
    window.act = key => window.control(key).click();
    window.assignBook = (resident, id) => {
      window.v.editPlaybooks(resident);
      const grid = window.v.el.querySelector('[data-table="person"]');
      grid.querySelector('[data-inv="playbook:' + id + '"]').dispatchEvent(new MouseEvent("click", { bubbles:true, shiftKey:true }));
      grid.querySelector(".ccity-wf-result").click();
      window.v.closeEditor();
    };
    window.bookNav = () => window.RepoTown.query("town", "navigation");
    window.input = (field, text) => { field.value = text; field.dispatchEvent(new Event(field.type === "select-one" ? "change" : "input")); };
    window.tables = () => window.v.model.entities.filter(e => e.kind === "playbook");
    await window.paint();
  });
}

cityTest("development-order and repair-artifact controls persist without enabling a playbook", async browser => {
  await fixture(browser);
  const result = await browser.evaluate(({ v, board, find, act, input, bookNav }) => {
    v.editPlaybooks();
    find('[data-template="blank"]').click();
    act("rules");
    input(find('[aria-label="work development order"]'), "test-first");
    act("save");
    const id = board.entries().find(e => e.manifest.id === "my.playbook").manifest.id;
    const development = board.entries().find(e => e.manifest.id === id).manifest.contributes.at(-1).rule.action.development;
    v.editPlaybooks(bookNav().selected);
    act("queries");
    input(find('[aria-label="open source"]'), "pull");
    act("rules");
    input(find('[aria-label="work offer"]'), "repair");
    input(find('[aria-label="work repair artifact"]'), "tests");
    act("save");
    const entry = board.entries().find(e => e.manifest.id === id);
    v.inspect(bookNav().selected);
    return { development, action: entry.manifest.contributes.at(-1).rule.action, enabled: entry.enabled,
      details: v.el.querySelector("dialog[open]").innerText };
  });
  assert.equal(result.development, "test-first");
  assert.equal(result.action.id, "repair");
  assert.equal(result.action.artifact, "tests");
  assert.equal(result.action.development, undefined);
  assert.equal(result.enabled, false);
  assert.match(result.details, /Repair artifact\s+tests/);
  assert.doesNotMatch(result.details, /nullnull/);
});

for (const theme of ["night", "daylight"]) cityTest(`specification inspector distinguishes local edits and push/ready Actions evidence (${theme})`, async browser => {
  const data = { ...rows, issues: [{ id: "feature", number: 12, title: "Handle a boundary" }],
    pulls: [{ id: "p", number: 13, state: "draft", closes: "feature", checks: "success", branch: "work/boundary" }],
    runs: [{ id: "ci", workflow: { on: ["push", "ready_for_review"], jobs: ["test"] } }] };
  await fixture(browser, data, { setupMinutes: 0, manualMinutes: 0, flakePercent: 0,
    developers: { mona: { skills: { ui: 100 } } },
    specifications: [{ issue: "feature", behaviors: [{ id: "edge", title: "Boundary behavior",
      expected: "private-study-intent", assumed: "inside", specified: "inside", implementation: "inside" }] }] }, theme);
  const result = await browser.evaluate(async ({ v, board, RepoTown, paint }) => {
    const fast = { version: 1, preferenceOffset: [[0, 99], [1, 1]], startDelayMinutes: [[0, 99], [1, 1]],
      workMinutes: [[1, 99], [2, 1]] };
    const run = (action, state) => {
      board.enable({ version: 1, id: "test." + action, contributes: [
        { id: "target", point: "simulation.queries", query: { kind: "pull", state } },
        { id: "work", point: "simulation.rules", rule: { action: { id: action, targets: "target" },
          priority: 99, cooldownMinutes: 0, model: fast } },
      ] }, ["mona"]);
    };
    const until = predicate => {
      for (let i = 0; i < 2000 && !predicate(); i++) v.world.step();
      if (!predicate()) throw new Error("Specification browser scenario did not finish");
      v.sync();
    };
    const details = () => {
      v.inspect("p");
      const dialog = v.el.querySelector(".ccity-details[open]");
      const text = dialog.innerText;
      dialog.close();
      return text;
    };
    run("writeTests", "draft");
    until(() => board.inspect("p").workingSpecification?.dirty);
    const local = details(), remoteCount = board.inspect("p").specification.behaviors[0].tests.length;
    const localQuery = RepoTown.query("town", { what: "specifications", ref: "p" });
    const before = RepoTown.query("town", { what: "git" }).total;
    run("commitPush", "draft");
    until(() => board.inspect("p").specification.evidence.some(e => e.actions?.event === "push"));
    const pushed = details();
    run("ready", "draft");
    until(() => board.inspect("p").specification.evidence.some(e => e.actions?.activity === "ready_for_review"));
    v.inspect("p");
    await paint();
    const ready = v.el.querySelector(".ccity-details[open]").innerText;
    const git = RepoTown.query("town", { what: "git", ref: "work/boundary" });
    const history = await RepoTown.query("town", { what: "gitLog", ref: "work/boundary", limit: 1 });
    const repo = await v.world.gitRepository("simulation");
    const artifacts = await repo.read("specifications/feature.json", history.items[0].oid);
    const observable = JSON.stringify([localQuery, git, board.inspect("p"), local, pushed, ready, history, artifacts]);
    return { local, remoteCount, localQuery, before, pushed, ready, git, history, leaked: observable.includes("private-study-intent") };
  });
  assert.match(result.local, /Local edits.*commit & push/);
  assert.equal(result.remoteCount, 0);
  assert.ok(result.localQuery.items[0].workingSpecification.dirty);
  assert.equal(result.before, 0);
  assert.match(result.pushed, /Actions test execution[\s\S]*push[\s\S]*ci\/test\/test/);
  assert.match(result.ready, /pull_request \(ready_for_review\)/);
  assert.equal(result.git.items[0].checks, "success");
  assert.equal(result.git.items[0].dirty, false);
  assert.equal(result.history.items[0].id, result.git.items[0].head);
  assert.equal(result.history.more, 1);
  assert.equal(result.leaked, false);
});

for (const theme of ["night", "daylight"]) cityTest(`test-quality inspector distinguishes stable mocks, coverage and flaky failures (${theme})`, async browser => {
  const data = { ...rows, issues: [{ id: "mocked" }, { id: "unstable" }], pulls: [
    { id: "mock", number: 1, closes: "mocked", checks: "success" },
    { id: "flake", number: 2, closes: "unstable", checks: "success" },
  ] };
  await fixture(browser, data, { setupMinutes: 0, manualMinutes: 0, specifications: [
    { issue: "mocked", behaviors: [{ id: "edge", expected: "private-study-intent", specified: "inside", implementation: "outside",
      tests: [{ id: "mock", expected: "inside", reaches: false, stability: 100 }] }] },
    { issue: "unstable", behaviors: [{ id: "edge", expected: "inside", specified: "inside", implementation: "inside",
      tests: [{ id: "flake", expected: "inside", reaches: true, stability: 0 }] }] },
  ] }, theme);
  const result = await browser.evaluate(async ({ v, board, paint }) => {
    board.enable({ version: 1, id: "test.quality", contributes: [
      { id: "pulls", point: "simulation.queries", query: { kind: "pull", state: "open" } },
      { id: "work", point: "simulation.rules", rule: { action: { id: "checkBehavior", targets: "pulls" }, priority: 99,
        cooldownMinutes: 0, model: { version: 1, preferenceOffset: [[0, 99], [1, 1]],
          startDelayMinutes: [[0, 99], [1, 1]], workMinutes: [[1, 99], [2, 1]] } } },
    ] }, ["mona"]);
    for (let i = 0; i < 2000 && ["mock", "flake"].some(id => !board.inspect(id).specification.evidence.length); i++) v.world.step();
    v.sync();
    const results = [];
    for (const id of ["mock", "flake"]) {
      v.inspect(id);
      await paint();
      const dialog = v.el.querySelector(".ccity-details[open]");
      results.push({ text: dialog.innerText, specification: board.inspect(id).specification });
      dialog.close();
    }
    return results;
  });
  assert.match(result[0].text, /Behavior coverage\s+0% \(0\/1 product behaviors\)/);
  assert.match(result[0].text, /Test stability\s+100%/);
  assert.match(result[0].text, /Test stability debt\s+0% risk/);
  assert.match(result[0].text, /does not exercise behavior/);
  assert.match(result[0].text, /1\/1 passing/);
  assert.doesNotMatch(result[0].text, /private-study-intent/);
  assert.match(result[1].text, /Behavior coverage\s+100%/);
  assert.match(result[1].text, /Test stability\s+0%/);
  assert.match(result[1].text, /Test stability debt\s+100% risk/);
  assert.match(result[1].text, /0\/1 passing.*1 flaky failure/);
  assert.equal(result[1].specification.findings.length, 0);
});

cityTest("pull details show merge history at opening, not latent defects", async browser => {
  const data = { ...rows, pulls: ["a", "b"].map((id, i) => ({ id, number: i + 1, checks: "success", work: { regions: ["form"] } })) };
  await fixture(browser, data);
  const text = await browser.evaluate(({ assignBook, v }, data) => {
    assignBook("ducky", "town.triage");
    const details = id => {
      v.inspect(id);
      const dialog = v.el.querySelector(".ccity-details[open]");
      const text = dialog.innerText;
      dialog.close();
      return text;
    };
    const before = details("a");
    for (let i = 0; i < 7 * 20 * 72 - 1; i++) v.world.step();
    for (const p of data.pulls) p.state = "merged";
    v.update(data);
    v.world.step();
    data.pulls.push({ id: "next", checks: "success", work: { regions: ["form"] } });
    v.update(data);
    return [before, details("next")];
  }, data);
  assert.doesNotMatch(text[0], /Merges at opening/);
  assert.match(text[1], /Merges at opening: form/i);
  assert.match(text[1], /2 in the last day, 0 in the previous 6 days/);
});

cityTest("NPC slash commands run locally without operator privileges or player impersonation", async browser => {
  await fixture(browser, rows, { setupMinutes: 0, manualMinutes: 0 });
  assert.deepEqual(await browser.evaluate(({ v, act, input, find, assignBook }) => {
    v.editPlaybooks("town.chat");
    act("rules");
    input(find('select[aria-label="chat template"]'), "list");
    act("save");
    assignBook("ducky", "town.chat");
    const log = v.el.querySelector(".clover-log");
    const draft = v.el.querySelector(".clover-console input");
    draft.value = "/weather storm";
    for (let i = 0; i < 120; i++) v.world.step();
    const calls = [];
    v.world.setWeather = value => calls.push(value);
    for (const result of ["/weather storm", "/plan build something"]) {
      v.world.emit("playbook:completed", { action: "chat", owner: "You", level: 4, role: "ops", result });
      v.world.step();
    }
    return [draft.value, calls, [...log.children].map(row => `${row.querySelector(".clover-who").getAttribute("aria-label")}: ${row.textContent}`)];
  }), ["/weather storm", [], ["NPC: Ducky: /list", "Clover: Residents (2): Ducky, Mona",
    "NPC: You: /weather storm", "Clover: /weather requires an operator.",
    "NPC: You: /plan build something", "Clover: That command is unavailable to NPCs."]]);
});

cityTest("chat maintenance commands clear the local conversation", async ({ navigate, evaluate }) => {
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data: rows }))}`);
  assert.deepEqual(await evaluate(async ({ town, requestAnimationFrame }) => {
    const v = town.viewer;
    let toggle;
    for (let i = 0; i < 120 && !toggle; i++) {
      toggle = v.el.querySelector(".clover-toggle");
      if (!toggle) await new Promise(resolve => requestAnimationFrame(resolve));
    }
    if (!toggle) throw new Error("Clover did not finish loading");
    toggle.click();
    const input = v.el.querySelector(".clover-console input");
    const log = v.el.querySelector(".clover-log");
    input.value = "hello";
    input.form.requestSubmit();
    const posted = [...log.children].some(row => row.querySelector(".clover-who").getAttribute("aria-label") === "You" && row.textContent === "hello");
    input.value = "/clear";
    input.form.requestSubmit();
    const cleared = log.childElementCount;
    input.value = "/clear extra";
    input.form.requestSubmit();
    const usage = log.lastElementChild?.textContent;
    input.value = "/clear";
    input.form.requestSubmit();
    return [posted, cleared, usage, log.childElementCount];
  }), [true, 0, "Usage: /clear", 0]);
});

cityTest("the local operator can override production weather and restore automatic weather", async ({ navigate, evaluate }) => {
  const data = { ...rows, deployments: [{ id: "prod", status: "success" }] };
  const game = { production: { baseline: 0 } };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data, game }))}`);
  assert.deepEqual(await evaluate(async ({ town }) => {
    const v = town.viewer;
    const frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (let i = 0; i < 60 && !v.world.production; i++) await frames2();
    const input = v.el.querySelector(".clover-console input");
    const log = v.el.querySelector(".clover-log");
    const command = async value => {
      const previous = log.childElementCount;
      input.value = "/weather " + value;
      input.form.requestSubmit();
      for (let i = 0; i < 60 && log.childElementCount === previous; i++) await frames2();
      if (log.childElementCount === previous) throw Error(`Clover did not reply to /weather ${value}`);
      return log.lastElementChild.textContent;
    };
    const reply = await command("storm");
    for (let i = 0; i < 14; i++) v.world.step();
    for (let i = 0; i < 60 && v.world.production.weather !== "storm"; i++) await frames2();
    return [reply, v.world.production.weather, await command("auto")];
  }), ["Weather: storm.", "storm", "Weather: auto. The simulation controls the sky again."]);
});

cityTest("the local operator can make it rain in a town without production", async ({ navigate, evaluate }) => {
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data: rows }))}`);
  assert.deepEqual(await evaluate(async ({ town }) => {
    const v = town.viewer;
    const frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    let input;
    for (let i = 0; i < 120 && !(input = v.el.querySelector(".clover-console input")); i++) await frames2();
    const log = v.el.querySelector(".clover-log");
    input.value = "/weather rain";
    input.form.requestSubmit();
    for (let i = 0; i < 60 && log.lastElementChild?.textContent !== "Weather: rain."; i++) await frames2();
    await frames2();
    const chip = v.el.querySelector(".ccity-daylight");
    return [log.lastElementChild.textContent, v.world.weather, chip.dataset.weather, /Rain/.test(chip.title), v.world.production];
  }), ["Weather: rain.", "rain", "rain", true, null]);
});

cityTest("claims appear in speech bubbles without adding messages to Clover or disturbing a draft", async browser => {
  await fixture(browser, { ...rows, pulls: [{ id: "red", number: 7, checks: "failure" }], issues: [{ id: "docs", number: 12 }] },
    { developers: { ducky: { communicationPercent: 0 }, mona: { communicationPercent: 0 } } });
  const result = await browser.evaluate(({ v, board, RepoTown }) => {
    const [triage,,, code] = RepoTown.playbooks;
    v.el.querySelector(".clover-toggle").click();
    const before = RepoTown.query(v.debugId, "chat").items;
    const draft = v.el.querySelector(".clover-console input");
    draft.value = "Still typing";
    board.preview(triage, ["ducky"]);
    v.world.step();
    const preview = v.world.npc("ducky").speech;
    board.enable(triage, ["ducky"]);
    board.enable(code, ["mona"]);
    RepoTown.advanceTime(v.debugId, { game: 0.1 });
    const bubbles = ["mona", "ducky"].map(id => v.world.npc(id).speech?.text);
    return { before, after: RepoTown.query(v.debugId, "chat").items, kept: draft.value, preview, bubbles };
  });
  assert.equal(result.preview, null);
  assert.deepEqual(result.bubbles, ["I'll work on issue #12.", "I'll investigate PR #7."]);
  assert.deepEqual(result.after, result.before);
  assert.equal(result.kept, "Still typing");
});

cityTest("the map shows only the current island's bubbles and keeps Clover logs and drafts separate", async ({ navigate, evaluate }) => {
  const world = { seed: 42, size: 4, repos: 2, affinity: 50, experience: 50, workload: 2 };
  await navigate(`?practice&cityTime&theme=daylight&config=${encodeURIComponent(JSON.stringify({ world }))}`);
  const result = await evaluate(async window => {
    while (!window.town) await new Promise(window.requestAnimationFrame);
    const { town } = window, home = town.viewer;
    const toggle = v => v.el.querySelector(".clover-toggle");
    const input = v => v.el.querySelector(".clover-console input");
    const read = v => [...v.el.querySelectorAll(".clover-log>div")].map(row => row.textContent);
    await home.ui.ready;
    const ctx = home.el.querySelector(".ccity-labels").getContext("2d"), draw = ctx.fillText;
    const bubbles = [];
    ctx.fillText = function(text, x, y) {
      if (text.startsWith("I'll ")) bubbles.push({ text, y });
      draw.call(this, text, x, y);
    };
    try { window.RepoTown.advanceTime(home.debugId, { game: 0.8 }); }
    finally { ctx.fillText = draw; }
    const overview = home.el.classList.contains("ccity-overview");
    const speakers = home.world.npcs.map(n => n.speech?.text).filter(Boolean);
    const homeLog = read(home);
    toggle(home).click();
    input(home).value = "Home draft";
    const original = read(home);
    home.guide("island:1");
    const away = town.viewer;
    const separate = home.el.hidden && !away.el.hidden && toggle(away).checkVisibility({ visibilityProperty: true });
    const other = read(away);
    toggle(away).click();
    input(away).value = "/clear";
    input(away).form.requestSubmit();
    away.guide("island:0");
    return { overview, speakers, bubbles, original, homeLog, other, separate,
      cleared: read(away), returned: read(town.viewer), draft: input(town.viewer).value };
  });
  assert.ok(result.overview);
  assert.equal(result.speakers.length, 2);
  assert.deepEqual(result.bubbles.map(b => b.text).sort(), result.speakers.sort());
  assert.ok(Math.abs(result.bubbles[0].y - result.bubbles[1].y) > 22);
  assert.ok(result.separate);
  assert.deepEqual(result.homeLog, []);
  assert.deepEqual(result.other, []);
  assert.ok(result.original.length);
  assert.deepEqual(result.cleared, []);
  assert.deepEqual(result.returned, result.original);
  assert.equal(result.draft, "Home draft");
});

cityTest("chat posts only after assignment and leaves Clover's draft untouched", async browser => {
  await fixture(browser, rows, { setupMinutes: 0, manualMinutes: 0 });
  assert.deepEqual(await browser.evaluate(({ v, act, input, find, assignBook, bookNav }) => {
    v.editPlaybooks("town.chat");
    act("rules");
    input(find('select[aria-label="chat template"]'), "failing");
    act("save");
    const log = v.el.querySelector(".clover-log");
    const tick = () => { for (let i = 0; i < 120; i++) v.world.step(); };
    tick();
    const before = log.childElementCount;
    assignBook("ducky", "town.chat");
    const draft = v.el.querySelector(".clover-console input");
    draft.value = "Still typing";
    tick();
    const kept = draft.value;
    v.el.querySelector(".clover-toggle").click();
    draft.value = "Unsent";
    const refs = [...log.querySelectorAll("button.clover-ref")];
    const line = parseFloat(getComputedStyle(log).lineHeight);
    const inline = refs.every(ref => ref.getBoundingClientRect().height <= line + 1);
    refs[1].focus();
    const tip = v.el.querySelector(".ccity-tip");
    const shown = [!tip.hidden, refs[1].getAttribute("aria-describedby") === tip.id, tip.classList.contains("ccity-tip-float"),
      tip.querySelector(".ccity-tip-gh").textContent, tip.getBoundingClientRect().bottom <= refs[1].getBoundingClientRect().top, inline];
    refs[1].blur();
    shown.push(tip.hidden);
    refs[1].click();
    const collapsed = [v.el.querySelector(".clover-console form").hidden, draft.value];
    const who = log.querySelector(".clover-who");
    return [before, log.childElementCount, `${who.getAttribute("aria-label")}: ${log.textContent}`, who.querySelector("img")?.getAttribute("src"), kept, bookNav().selected, shown, collapsed];
  }), [0, 1, "NPC: Ducky: Open PRs with failing checks: 2 (#1, #2).", "engine/assets/avatars/ducky.jpg", "Still typing", "p1", [true, true, true, "Click to show in town", true, true, true], [true, "Unsent"]]);
});

for (const theme of ["night", "day"]) cityTest(`standup schedules are editable, inert until enabled and visible in ${theme} theme`, async browser => {
  await fixture(browser, rows, {}, theme);
  assert.deepEqual(await browser.evaluate(async window => {
    window.v.editPlaybooks("town.standup");
    window.act("rules");
    const field = name => window.find('[aria-label="standup meeting ' + name + '"]');
    const defaults = [field("start").value, field("minutes").value, field("attendance").value, field("sharing (%)").value];
    const minimum = field("minutes").min;
    window.input(field("minutes"), "45");
    window.input(field("sharing (%)"), "60");
    const inert = window.board.snapshot() === null;
    window.act("save");
    const saved = window.board.entries().find(entry => entry.manifest.id === "town.standup");
    window.assignBook("ducky", "town.standup");
    window.RepoTown.advanceTime("town", { game: 0.1 });
    await window.paint();
    const session = window.board.room().session;
    const room = window.v.model.entities.find(e => e.kind === "meeting");
    window.v.inspect(room.id);
    await window.paint();
    return { defaults, minimum, inert,
      meeting: saved.manifest.contributes.find(c => c.rule).rule.action.meeting,
      attendees: session.people, mandatory: session.mandatory,
      visible: !!window.v.locate(room.id),
      details: window.v.el.textContent.includes("Standup: Weekdays 09:00, 45 min, mandatory, knowledge 60% / team size"),
      errors: window.v.world.errors };
  }), { defaults: ["540", "30", "mandatory", "100"], minimum: "30", inert: true,
    meeting: { start: 540, minutes: 45, mandatory: true, sharingPercent: 60 },
    attendees: ["ducky"], mandatory: true, visible: true, details: true, errors: [] });
});

for (const theme of ["night", "day"]) cityTest(`Waypoint plans and places an epic through playbook tables in ${theme} theme`, async browser => {
  await fixture(browser, { name: "sample/pm", host: false, issues: [], pulls: [],
    people: [{ id: "pm", avatar: "waypoint", label: "Program manager", script: "idle" }] },
  { developers: { pm: { role: "pm" } }, meetings: [] }, theme);
  assert.deepEqual(await browser.evaluate(async ({ v, act, find, assignBook, RepoTown, paint }) => {
    v.editPlaybooks("pm");
    const image = v.el.querySelector('[data-table="person"] .ccity-wf-result img');
    await image.decode();
    const avatar = [image.src.endsWith("/waypoint.jpg"), image.naturalWidth];
    v.closeEditor();
    v.editPlaybooks("town.createEpic");
    act("queries");
    const source = find('[aria-label="open source"]');
    const hall = source.value;
    act("rules");
    const offer = find('[aria-label="createEpic offer"]').value;
    assignBook("pm", "town.createEpic");
    RepoTown.advanceTime("town", { game: 5 });
    await paint();
    const issues = v.world.model.entities.filter(e => e.kind === "issue");
    const epic = issues.find(e => e.labels.includes("epic"));
    const staged = issues.every(e => e.work.unplaced && !v.locate(e.id));
    v.editPlaybooks("town.place");
    assignBook("pm", "town.place");
    RepoTown.advanceTime("town", { game: 5 });
    await paint();
    const placed = issues.every(e => v.locate(e.id));
    v.inspect(epic.id);
    return { avatar, hall, offer, issues:issues.length,
      children:epic.related.filter(link => link.relation === "subIssue").length,
      staged, placed, visible:!!v.locate("pm"), errors:v.world.errors };
  }), { avatar: [true, 160], hall: "hall", offer: "createEpic", issues: 3, children: 2, staged: true, placed: true, visible: true, errors: [] });
});

cityTest("crew demo offers the resident portraits and assigns work through playbooks", async ({ navigate, evaluate }) => {
  await navigate("?demo&crew&cityTime");
  const { faces, claims } = await evaluate(async window => {
    // The crew scenario's dynamic import can outlast the page load.
    const startupError = window.document.getElementById("startup-error");
    for (;;) {
      if (!startupError.hidden) throw new Error(startupError.querySelector("pre").textContent);
      if (window.errors.length) throw new Error(window.errors.join("\n"));
      if (window.town?.viewer) break;
      await new Promise(resolve => window.requestAnimationFrame(resolve));
    }
    const { viewer } = window.town;
    await viewer.ui.ready;
    viewer.editIssue("crumb");
    const { world } = viewer;
    const choices = [...viewer.el.querySelectorAll('.ccity-is [aria-label="Assignee"] button')];
    const faces = await Promise.all(world.playbooks.roster().map(async id => {
      const button = choices.find(b => b.textContent.toLowerCase() === id);
      const image = button.querySelector("img");
      await image.decode();
      return [button.textContent, image.src.split("/").pop(), image.naturalWidth];
    }));
    viewer.el.querySelector('.ccity-is [data-control="issue.cancel"]').click();
    for (let i = 0; i < 120; i++) world.step();
    const claims = world.playbooks.snapshot().trace.filter(e => e.type === "claimed").map(e => `${e.owner}:${e.action}`);
    return { faces, claims };
  });
  assert.deepEqual(faces, [["Beacon", "beacon.jpg", 160], ["Howl", "howl.jpg", 160],
    ["Patch", "patch.jpg", 160], ["Pip", "pip.jpg", 160]]);
  for (const job of ["beacon:investigate", "howl:review", "patch:code", "patch:delegate", "pip:code"]) {
    assert.ok(claims.includes(job), `Missing ${job} in ${claims}`);
  }
});

cityTest("Town Hall crafts a team from inventory and opens a resident's personal editor", async browser => {
  const { evaluate } = browser;
  await fixture(browser, { ...rows, people: [] });
  assert.deepEqual(await evaluate(window => {
    window.openTeam = () => {
      window.v.inspect("branch");
      const hall = window.v.el.querySelector(".ccity-details[open]");
      return hall.querySelector('[role=tabpanel]:not([hidden])');
    };
    const team = window.openTeam();
    const empty = team.querySelectorAll(".ccity-wf-empty").length;
    team.querySelector('[data-inv][aria-label$="Ducky"]').click();
    team.querySelector('[data-slot="5"]').click();
    const staged = window.board.roster().length;
    team.querySelector(".ccity-wf-result").click();
    const [id] = window.board.roster();
    team.querySelector('[data-slot="5"][data-block]').click();
    team.querySelector(".ccity-wf-result").click();
    return [empty, staged, window.v.world.npc(id).person.avatar, window.v.editing() === id, window.board.snapshot(), window.tables().length > 0];
  }), [9, 0, "ducky", true, null, true]);
  assert.deepEqual(await evaluate(({ v, openTeam, board, tables }) => {
    v.closeEditor();
    const team = openTeam();
    const transfer = new DataTransfer();
    const drag = (selector,type) => team.querySelector(selector).dispatchEvent(new DragEvent(type,{bubbles:true,dataTransfer:transfer}));
    drag('[data-slot][data-block]', "dragstart");
    drag('[data-zone="inv"]', "drop");
    const before = board.roster().length;
    team.querySelector(".ccity-wf-save").click();
    const empty = [before, v.model.people.length, v.world.npcs.length, tables().length];
    drag('[data-inv][aria-label$="Mona"]', "dragstart");
    drag('[data-slot="7"]', "drop");
    team.querySelector('[data-inv][aria-label$="Ducky"]').dispatchEvent(new MouseEvent("click",{bubbles:true,shiftKey:true}));
    team.querySelector(".ccity-wf-result").click();
    return [empty, ...[...team.querySelectorAll("[data-slot][data-block]")].map(tile => [tile.dataset.slot, tile.querySelector("img").src.split("/").pop()])];
  }), [[1, 0, 0, 0], ["0", "ducky.jpg"], ["7", "mona.jpg"]]);
  await fixture(browser, { ...rows, people: [...rows.people, { id: "robot", avatar: "copilot" }] });
  assert.deepEqual(await evaluate(({ v, document }) => {
    v.inspect("branch");
    const hall = v.el.querySelector(".ccity-details[open]");
    const [team, code] = hall.querySelectorAll("[role=tab]");
    const initial = [team.textContent, code.textContent, team.getAttribute("aria-selected")];
    const panel = hall.querySelector("[data-table=team]");
    const counts = [...panel.querySelectorAll("[data-slot][data-block]")].map(tile => tile.disabled);
    const icons = [...panel.querySelectorAll("[data-inv]")].every(tile => tile.querySelector("img") && !tile.textContent);
    const names = /Mona|Ducky/.test(panel.innerText);
    team.dispatchEvent(new KeyboardEvent("keydown", { key:"ArrowRight" }));
    return [initial, counts, icons, names, panel.hidden, document.activeElement === code];
  }), [["Team", "Code", "true"], [false, false, true], true, false, true, true]);
});

cityTest("resident Octicons persist through hover and idle while PR details appear on hover", async browser => {
  const pull = { id: "p1", number: 42, author: "copilot", checks: "success" };
  await fixture(browser, { ...rows, pulls: [pull] });
  const labels = await browser.evaluate((window, review, clock) => {
    const proto = CanvasRenderingContext2D.prototype, original = proto.fillText;
    const drawn = [], paths = [];
    const Path = window.Path2D;
    window.Path2D = class extends Path {
      constructor(d) { super(d); paths.push(d); }
    };
    proto.fillText = function(text, ...args) {
      if (text.includes("PR #42")) drawn.push(text);
      return original.call(this, text, ...args);
    };
    try {
      const frame = game => {
        drawn.length = paths.length = 0;
        window.RepoTown.advanceTime("town", { game });
        return [drawn.slice(), paths.includes(review), paths.includes(clock)];
      };
      window.board.enable(window.RepoTown.playbooks[1], ["ducky"]);
      const canvas = window.v.el.querySelector(".ccity-gl"), rect = canvas.getBoundingClientRect();
      const hover = () => {
        const p = window.v.locate("ducky");
        canvas.dispatchEvent(new PointerEvent("pointermove", { clientX:rect.left + p.x, clientY:rect.top + p.y }));
        return frame(0.1);
      };
      frame(2.2);
      const walking = window.v.world.npc("ducky").walking, traveling = hover();
      canvas.dispatchEvent(new PointerEvent("pointerleave"));
      return [walking, traveling, frame(0.5), hover(), frame(120)];
    } finally { proto.fillText = original; window.Path2D = Path; }
  }, OCTICONS["git-pull-request"][0], OCTICONS.clock[0]);
  assert.deepEqual(labels, [true, [["I'll review PR #42."], false, true], [[], false, true], [["In flow: Reviewing PR #42"], true, true], [[], false, true]]);
});

cityTest("Creative flow dashboard and NPC diagnostics distinguish concentration from progress", async browser => {
  await fixture(browser, { ...rows, pulls: [], issues: [{ id: "clock" }] }, { setupMinutes: 0, focusMinutes: 20 });
  const result = await browser.evaluate(async ({ v, board, RepoTown }, manifest) => {
    await v.ui.install(manifest).ready;
    const book = structuredClone(RepoTown.playbooks.find(book => book.id === "town.code"));
    const model = book.contributes.at(-1).rule.model;
    delete model.startDelayHours;
    model.startDelayMinutes = [[0, 50], [1, 50]];
    board.enable(book, ["ducky"]);
    const snapshot = () => RepoTown.query("town", { what: "dashboardSnapshot", ref: "creative:flow" });
    const advance = state => {
      for (let i = 0; i < 240 && board.flow("ducky")?.cognitiveState !== state; i++) v.world.step();
    };
    advance("concentrating");
    const { results } = await snapshot();
    const person = results.find(r => r.panel === "people").rows[0];
    const diagnostic = RepoTown.query("town", { what: "npc", ref: "ducky" }).playbook.cognition;
    advance("inFlow");
    const active = (await snapshot()).results.find(r => r.panel === "focus").rows[0].value;
    return { person, diagnostic, active, delivery: results.find(r => r.panel === "delivery").rows[0] };
  }, creative);
  assert.partialDeepStrictEqual(result.person, { state: "concentrating", task: "clock" });
  assert.ok(result.person.level < result.person.threshold);
  assert.equal(result.diagnostic.cognitiveState, result.person.state);
  assert.equal(result.diagnostic.flowSeconds, 0);
  assert.equal(result.active, 1);
  assert.equal(result.delivery.teamValue, 0);
});

for (const theme of ["night", "day"]) cityTest(`developer tooltip and badge follow local retries in ${theme}`, async browser => {
  await fixture(browser, { ...rows, people: rows.people.slice(0, 1), pulls: [],
    issues: [{ id: "x", number: 1, work: { regions: ["a"] } }] },
  { setupMinutes: 0, manualMinutes: 2, developers: { ducky: { localChecks: "both" } } }, theme);
  const states = await browser.evaluate((window, icons) => {
    const book = structuredClone(window.RepoTown.playbooks.find(p => p.id === "town.code"));
    const model = book.contributes.at(-1).rule.model;
    delete model.workHours;
    model.workMinutes = [[2, 50], [3, 50]];
    window.board.enable(book, ["ducky"]);
    const tick = () => window.RepoTown.advanceTime("town", { game: 1/72 });
    for (let i = 0; i < 100 && window.board.currentWork("ducky")?.phase !== "think"; i++) tick();
    const canvas = window.v.el.querySelector(".ccity-gl"), rect = canvas.getBoundingClientRect(), p = window.v.locate("ducky");
    canvas.dispatchEvent(new PointerEvent("pointermove", { clientX:rect.left + p.x, clientY:rect.top + p.y }));
    const tip = window.v.el.querySelector(".ccity-tip"), Path = window.Path2D, paths = [], result = [];
    window.Path2D = class extends Path { constructor(d) { super(d); if (icons[d]) paths.push(icons[d]); } };
    try {
      for (let i = 0; i < 20; i++) {
        paths.length = 0;
        if (i) tick();
        else window.RepoTown.advanceTime("town", { game: 0 });
        const phase = window.board.currentWork("ducky")?.phase;
        const field = [...tip.querySelectorAll("dt")].find(dt => dt.textContent === "Developer state");
        if (phase !== result.at(-1)?.[0]) result.push([phase, tip.hidden ? "hidden" : field?.nextElementSibling.textContent, paths.at(-1)]);
        if (!phase) break;
      }
      return result;
    } finally { window.Path2D = Path; }
  }, Object.fromEntries(["comment-discussion", "pencil", "tools", "check-circle", "search", "browser", "repo-push", "clock"].map(k => [OCTICONS[k][0], k])));
  const edit = ["edit", "Editing", "pencil"], build = ["build", "Building", "tools"], test = ["test", "Running automated tests", "check-circle"];
  const think = ["think", "Thinking", "comment-discussion"];
  assert.deepEqual(states, [think, edit, build, test, ["debug", "Debugging", "search"], think, edit, build, test,
    ["use", "Testing manually", "browser"], ["commitPush", "Commit & push", "repo-push"], [null, null, "clock"]]);
});

cityTest("simulated agent tooltips follow automated work without manual testing", async browser => {
  await fixture(browser, { ...rows, people: [{ id: "bot", avatar: "copilot", script: "agent", visits: ["x"] }],
    pulls: [], issues: [{ id: "x", number: 1 }] });
  const labels = await browser.evaluate(({ v, RepoTown }) => {
    const bot = v.world.npc("bot"), tick = () => RepoTown.advanceTime("town", { game: 0.1 });
    for (let i = 0; i < 300 && !bot.memory.phase; i++) tick();
    const canvas = v.el.querySelector(".ccity-gl"), rect = canvas.getBoundingClientRect(), p = v.locate("bot");
    canvas.dispatchEvent(new PointerEvent("pointermove", { clientX:rect.left + p.x, clientY:rect.top + p.y }));
    const tip = v.el.querySelector(".ccity-tip"), result = [];
    for (let i = 0; i < 40; i++) {
      const field = [...tip.querySelectorAll("dt")].find(dt => dt.textContent === "Developer state");
      const label = field?.nextElementSibling.textContent;
      if (label !== result.at(-1)) result.push(label);
      if (result.length === 7) break;
      tick();
    }
    return result;
  });
  assert.deepEqual(labels, ["Thinking", "Editing", "Writing tests", "Building", "Running automated tests", "Commit & push", "Thinking"]);
});

cityTest("the review badge stays on the side away from the PR as the camera turns", async browser => {
  const pull = { id: "p1", number: 42, author: "copilot", checks: "success" };
  await fixture(browser, { ...rows, pulls: [pull] });
  const clear = await browser.evaluate(({ board, RepoTown, v }) => {
    board.enable(RepoTown.playbooks[1], ["ducky"]);
    RepoTown.advanceTime("town", { game: 2.8 });
    const ctx = v.el.querySelector(".ccity-labels").getContext("2d"), arc = ctx.arc;
    const badges = [];
    ctx.arc = function(x, y, ...args) { badges.push({x, y}); return arc.call(this, x, y, ...args); };
    try {
      return Array.from({length: 4}, () => {
        badges.length = 0;
        v.snapshot();
        const p = v.locate("ducky"), pr = v.locate("p1");
        const away = badges.some(b => Math.hypot(b.x - p.x, b.y - p.y) < 24 && (b.x - p.x) * (pr.x - p.x) < 0);
        v.rotate();
        return away;
      });
    } finally { ctx.arc = arc; }
  });
  assert.deepEqual(clear, [true, true, true, true]);
});

cityTest("typed slots preserve shared references and independent conditions through keyboard edits, undo and save", async browser => {
  const { evaluate, send } = browser;
  await fixture(browser);
  const choices = await evaluate(window => {
    window.v.editPlaybooks("playbook:+");
    window.find("[data-template=blank]").click();
    window.field = label => window.find('.ccity-wf-panel[role=tabpanel]:not([hidden]) [aria-label="' + label + '"]');
    window.options = label => [...window.field(label).options].map(o => o.value);
    window.set = (label, value) => window.input(window.field(label), value);
    const lastRule = () => [...window.pb.querySelectorAll("[role=tabpanel]:not([hidden]) [data-row]")].at(-1).dataset.row;
    window.set("Query", "pull");
    window.field("query filter").click();
    const check = window.field("Add query Check status"), tip = window.find(".ccity-program [role=tooltip]");
    const opened = window.field("query filter").getAttribute("aria-expanded")==="true" &&
      window.document.activeElement.closest(".ccity-wf-row")?.contains(check);
    check.focus();
    const palette = opened && check.matches(".ccity-wf-row > button.ccity-wf-slot") &&
      !tip.hidden && check.getAttribute("aria-describedby")===tip.id && tip.textContent.includes("Match the PR's check status.");
    const domain = window.field("Add query Domain");
    domain.querySelector("svg path").dispatchEvent(new PointerEvent("pointermove", {bubbles:true}));
    const hover = !check.hasAttribute("aria-describedby") && domain.getAttribute("aria-describedby")===tip.id &&
      tip.querySelector("strong").textContent==="Domain" && tip.getBoundingClientRect().bottom<=domain.getBoundingClientRect().top;
    check.click();
    window.set("query Check status", "failure");
    window.set("Query", "@query");
    window.act("metrics");
    window.set("Metric", "query");
    window.set("metric numerator", "query2");
    window.act("rules");
    window.set("Rule", "query2");
    window.set("rule condition", "metric");
    window.set("rule threshold (%)", 70);
    window.set("work condition", "metric");
    window.set("work threshold (%)", 20);
    window.act("queries");
    const rename = window.field("query identifier");
    rename.value = "failures";
    rename.dispatchEvent(new Event("change"));
    const checks = !!window.field("Add open Check status"), sources = window.options("failures source");
    window.act("metrics");
    const denominator = window.options("metric denominator"), locked = window.field("Remove metric").disabled;
    window.act("rules");
    window.field("Move rule up").click();
    const moved = lastRule();
    window.act("undo");
    const undone = lastRule();
    window.control("rules").focus();
    return { palette, hover, moved, undone, actions:window.options("work offer"), targets:window.options("rule targets"),
      checks, sources, denominator, locked,
      strategy:!!window.field("rule strategy"), missingNames:[...window.pb.querySelectorAll(".ccity-program :is(input,select,button)")]
        .filter(e => !e.getAttribute("aria-label")).length };
  });
  assert.deepEqual(choices, { palette:true, hover:true, moved:"work", undone:"rule", actions:["code", "delegate", "assign", "place", "closeEpic", ...SPEC_ACTIONS],
    targets:["failures", "query2"], checks:false, sources:["pull"], denominator:["failures", "query2"],
    locked:true, strategy:false, missingNames:0 });
  for (const type of ["keyDown", "keyUp"])
    await send("Input.dispatchKeyEvent", { type, key:"ArrowRight", code:"ArrowRight", windowsVirtualKeyCode:39 });
  assert.ok(await evaluate(({ document, control }) => document.activeElement === control("queries") && control("queries").getAttribute("aria-selected")==="true"));
  assert.deepEqual(await evaluate(({ act, find, field, document, set, control, board }) => {
    act("rules");
    const model = find('[data-model="work"]');
    model.open = true;
    field("Add work Preference choice").click();
    const opened = find('[data-model="work"]').open && document.activeElement === field("work Preference 4 value");
    set("work Preference 1 weight", 10);
    const invalid = control("save").disabled && find("[role=alert]").textContent.includes("total 100");
    set("work Preference 4 weight", 40);
    set("work Work duration units", "Minutes");
    set("work Work duration 1 value", 230);
    const hoursDisabled = field("work Work duration units").options[0].disabled;
    set("work priority", 101);
    const range = field("work priority").getAttribute("aria-invalid") === "true" && control("save").disabled;
    set("work priority", -9);
    const noRedo = !control("redo");
    act("save");
    const saved = board.entries()[0].manifest;
    const savedWork = saved.contributes.find(c => c.id==="work").rule;
    return [opened, invalid, hoursDisabled, range, noRedo, savedWork.priority, saved.contributes.map(c => c.id),
      saved.contributes.find(c => c.id==="query2").query.from, saved.contributes.find(c => c.metric).metric.ratioOfCounts,
      saved.contributes.filter(c => c.rule).map(c => c.rule.when.abovePercent),
      savedWork.model.workMinutes, board.snapshot()];
  }), [true, true, true, true, true, -9, ["open", "work", "failures", "query2", "metric", "rule"],
    "failures", ["query2", "failures"], [20, 70], [[230, 50], [6, 35], [18, 15]], null]);
});

cityTest("gallery covers every tile and template, fits mobile in both themes and leaves the board inert", async browser => {
  const { evaluate, send } = browser;
  await send("Emulation.setDeviceMetricsOverride", { width:360, height:720, deviceScaleFactor:1, mobile:false });
  await fixture(browser);
  const result = await evaluate(async window => {
    window.v.editPlaybooks("playbook:+");
    const gallery = window.find(".ccity-tile-gallery");
    gallery.open = true;
    await window.paint();
    const select = window.find('[aria-label="Gallery page"]');
    const tiles = [...gallery.querySelectorAll('[data-gallery=catalog] [data-tile]')];
    const pages = [...select.options].map(o => o.value);
    const overflow = [], contrast = [], iconContrast = [];
    const ctx = window.document.createElement("canvas").getContext("2d",{willReadFrequently:true});
    const light = value => {
      ctx.fillStyle = value;
      ctx.fillRect(0,0,1,1);
      return ctx.getImageData(0,0,1,1).data.slice(0,3).reduce((sum, n, i) => {
        const x = n/255;
        return sum + [0.2126,0.7152,0.0722][i]*(x<=.04045 ? x/12.92 : ((x+.055)/1.055)**2.4);
      },0);
    };
    const ratio = el => {
      const style = getComputedStyle(el), a = light(style.color), b = light(style.backgroundColor);
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    };
    for (const skin of ["daylight","night"]) {
      window.citySim.skin(skin); await window.paint();
      for (const page of pages) {
        window.input(select,page);
        const section = gallery.querySelector("[data-gallery]:not([hidden])");
        if (section.dataset.gallery!==page || section.scrollWidth>section.clientWidth || window.pb.scrollWidth>window.pb.clientWidth) overflow.push(page);
        contrast.push(ratio(section.querySelector(".ccity-tile-card")));
        iconContrast.push(ratio(section.querySelector(".ccity-wf-item")));
      }
    }
    for (const page of pages.slice(1)) {
      window.input(select,page);
      gallery.querySelector("[data-gallery]:not([hidden]) button").click();
      for (const tab of ["queries","metrics","rules"]) {
        window.act(tab);
        const visible = window.pb.querySelectorAll("[role=tabpanel]:not([hidden])");
        if (visible.length!==1 || visible[0].id!==window.control(tab).getAttribute("aria-controls") ||
            window.pb.scrollWidth>window.pb.clientWidth) overflow.push(page+":"+tab);
      }
      window.act("templates");
    }
    window.act("dismiss");
    window.v.inspect("playbook:town.review");
    const compact = window.v.el.querySelector("dialog[open] .ccity-program");
    const offer = compact.querySelector("[data-tile=review]");
    offer.focus();
    const tip = compact.querySelector("[role=tooltip]");
    return { count:pages.length, tiles:tiles.map(t=>t.dataset.tile), icons:tiles.every(t=>t.matches(".ccity-wf-slot[aria-label]") &&
        !t.textContent && !!t.querySelector(":scope > .ccity-wf-item > svg.ccity-oct path")),
      described:!tip.hidden && tip.textContent.includes("Offer: review") && offer.getAttribute("aria-describedby")===tip.id,
      compact:!!compact?.querySelector("[data-tile=pull]") && !compact.querySelector("[data-row=open],input,select,button"),
      overflow, contrast:Math.min(...contrast), iconContrast:Math.min(...iconContrast), entries:window.board.entries(), active:window.board.snapshot() };
  });
  assert.ok(result.contrast >= 7, JSON.stringify(result));
  assert.ok(result.iconContrast >= 3, JSON.stringify(result));
  assert.deepEqual(result, { count:STARTERS.length + EXAMPLES.length + 1, tiles:TILES.map(t => t.id), icons:true, described:true, compact:true, overflow:[],
    contrast:result.contrast, iconContrast:result.iconContrast, entries:[], active:null });
});

cityTest("tile catalog and expanded playbooks match the visual gallery snapshot", async browser => {
  const { evaluate, send } = browser;
  await fixture(browser);
  await send("Emulation.setDeviceMetricsOverride", { width:1440, height:900, deviceScaleFactor:1, mobile:false });
  const sansFont = readFileSync(new URL("../public/cracktro/fonts/MonaSansVF.woff2", import.meta.url), "base64");
  const monoFont = readFileSync(new URL("../public/cracktro/fonts/MonaspaceNeonVF.woff", import.meta.url), "base64");
  // Arrange the actual gallery panels on one opaque contact sheet, independent of the animated town.
  const clip = await evaluate(async ({ document, v, find, paint, pb }, sansFont, monoFont) => {
    for (const [family, url] of [
      ["RepoTownTestSans", `url(data:font/woff2;base64,${sansFont})`],
      ["RepoTownTestMono", `url(data:font/woff;base64,${monoFont})`],
    ]) {
      const face = new FontFace(family, url, { weight: "200 900" });
      document.fonts.add(await face.load());
    }
    v.editPlaybooks("playbook:+");
    find(".ccity-tile-gallery").open = true;
    await document.fonts.ready; await paint();
    const sheet = document.body.appendChild(document.createElement("div"));
    sheet.className = "ccity";
    sheet.style.cssText = "position:absolute;inset:0 auto auto 0;z-index:10000;width:1440px;height:auto;display:grid;grid-template-columns:repeat(3,1fr);align-items:start;gap:16px;padding:16px";
    sheet.style.setProperty("--sans", '"RepoTownTestSans",sans-serif');
    sheet.style.setProperty("--mono", '"RepoTownTestMono",monospace');
    for (const page of pb.querySelectorAll("[data-gallery]")) {
      const copy = page.cloneNode(true);
      copy.hidden = false;
      if (copy.dataset.gallery==="catalog") {
        copy.style.cssText = "grid-column:1/-1;grid-template-columns:repeat(3,1fr)";
        copy.firstChild.style.gridColumn = "1/-1";
      }
      sheet.append(copy);
    }
    await paint();
    return { x:0, y:0, width:sheet.offsetWidth, height:sheet.offsetHeight, scale:1 };
  }, sansFont, monoFont);
  const { data } = await send("Page.captureScreenshot", { clip, captureBeyondViewport:true });
  const file = new URL("./fixtures/playbook-gallery.png", import.meta.url);
  if (process.env.UPDATE_TILE_SNAPSHOTS === "1") writeFileSync(file, Buffer.from(data, "base64"));
  const baseline = readFileSync(file, "base64");
  if (data === baseline) return;
  const diff = await evaluate(async ({ document }, baseline, data) => {
    async function pixels(data) {
      const image = new Image();
      image.src = "data:image/png;base64," + data; await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image,0,0);
      return { width: image.width, height: image.height, data: ctx.getImageData(0,0,image.width,image.height).data };
    }
    const a = await pixels(baseline), b = await pixels(data);
    if (a.width !== b.width || a.height !== b.height)
      return { mismatch: 1, expected: a.width + "x" + a.height, actual: b.width + "x" + b.height };
    let changed = 0;
    for (let i=0;i<a.data.length;i+=4)
      if (Math.max(Math.abs(a.data[i]-b.data[i]),Math.abs(a.data[i+1]-b.data[i+1]),Math.abs(a.data[i+2]-b.data[i+2]))>32) changed++;
    return { mismatch: changed*4/a.data.length, expected: a.width + "x" + a.height, actual: b.width + "x" + b.height };
  }, baseline, data);
  // Allow up to 3% pixel variance for CoreText vs FreeType variable-font rasterization across OSes.
  if (diff.mismatch >= 0.03 && process.env.TILE_SNAPSHOT_ACTUAL)
    writeFileSync(process.env.TILE_SNAPSHOT_ACTUAL, Buffer.from(data, "base64"));
  assert.ok(diff.mismatch < 0.03, diff.expected !== diff.actual
    ? `Gallery dimensions changed (expected ${diff.expected}, got ${diff.actual}); inspect before updating UPDATE_TILE_SNAPSHOTS=1`
    : `Gallery changed (${(diff.mismatch * 100).toFixed(3)}% of pixels); inspect before updating UPDATE_TILE_SNAPSHOTS=1`);
});

async function clickMap({ evaluate, send }, id, { sign = false, modifiers = 0 } = {}) {
  const point = await evaluate(async ({ v, paint, document }, id, sign) => {
    v.fit(); await paint();
    const canvas = v.el.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect();
    const p = v.locate(id), { zoom, pitch } = v.camera();
    if (sign) p.y -= 0.3 * zoom * Math.cos(pitch * Math.PI / 180);
    const at = { x: r.x + p.x * r.width / canvas.clientWidth, y: r.y + p.y * r.height / canvas.clientHeight };
    return { at, hit: v.pick(p.x, p.y), visible: document.elementFromPoint(at.x, at.y) === canvas };
  }, id, sign);
  assert.equal(point.hit, id);
  assert.ok(point.visible, id);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
    await send("Input.dispatchMouseEvent", { type, ...point.at, button: type === "mouseMoved" ? "none" : "left", clickCount: 1, modifiers });
}

cityTest("each playbook and the empty crafting table opens from its own lot, not Town Hall", async browser => {
  const { evaluate, send } = browser;
  await fixture(browser);
  const ids = await evaluate(({ tables }) => tables().map(t => t.id));
  assert.equal(ids.length, STARTERS.length + 1);
  assert.deepEqual(await evaluate(async ({ v, tables }) => {
    v.world.setPlanetarium({ id:"lesson", name:"Lesson", contributes:[
      { id:"books", point:"navigation.groups", view:{ kind:"playbook", row:"Rule: {itemLabel}" } }
    ] });
    v.sync(); await v.ui.ready;
    return [v.model.byId.get("lesson").kind, v.el.querySelector('.ccity-sr [data-id="playbook:+"]').textContent, tables().map(t => t.id)];
  }), ["planetarium", "Rule: New playbook", ids]);
  assert.equal(await evaluate(({ tables, v }) => new Set(tables().map(t => { const l = v.layout.lots.get(t.id); return l.x + "," + l.z; })).size), ids.length);
  assert.ok(await evaluate(({ v, tables }) => v.stats().renderer === "webgl" && tables().every(t => !v.world.resolve(t.id) &&
    v.guideActions().some(a => a.id === "entity:" + t.id) && !v.buildMenu(v.layout.lots.get(t.id)))));
  assert.deepEqual(await evaluate(({ v }) => v.minimapQuery("SELECT id FROM playbooks").map(r => r.id)), ids);
  assert.equal(await evaluate(({ v }) => { v.inspect("branch"); return !!v.el.querySelector("dialog[open] [data-control=playbooks]"); }), false);
  assert.equal(await evaluate(({ v }) => { v.closeInspector(); return v.editPlaybooks("branch"); }), false);
  for (const id of ids) {
    await clickMap(browser, id);
    assert.deepEqual(await evaluate(({ v, find }) => [v.editing(), v.open(), find('[aria-label="Playbook ID"]').checkVisibility() ? find('[aria-label="Playbook ID"]').value : null]),
      [id, false, id === "playbook:+" ? null : id.slice("playbook:".length)]);
    await evaluate(({ v }) => v.closeEditor());
  }
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 640, deviceScaleFactor: 1, mobile: false });
  assert.deepEqual(await evaluate(async ({ paint, v, tables }) => {
    await paint();
    const missed = [];
    for (let i = 0; i < 4; ++i) {
      v.rotate(); v.fit(); await paint();
      for (const {id} of tables()) {
        const p = v.locate(id);
        if (v.pick(p.x, p.y) !== id) missed.push([id, v.camera().yaw]);
      }
    }
    return missed;
  }), []);
  await clickMap(browser, "playbook:+", { sign: true });
  const gallery = await evaluate(({ RepoTown }) => RepoTown.query("town", "navigation"));
  assert.equal(gallery.editing, "playbook:+");
  assert.equal(gallery.focused.id, "blank");
  assert.deepEqual(gallery.controls.filter(c => c.id === "blank" || c.id?.startsWith("town.")).map(c => c.id),
    ["blank", "town.triage", "town.review", "town.repair", "town.code", "town.delegate", "town.createIssue", "town.createEpic", "town.assign", "town.place", "town.closeEpic", "town.meeting", "town.standup", "town.chat",
      "town.ready", "town.specify", "town.clarify", "town.reviewSpec", "town.writeTests", "town.checkBehavior", "town.explore", "town.commitPush", "town.stabilizeTests", "town.codeDraft", "town.delegateDraft"]);
});

cityTest("playbooks share the workflow craft table, and keyboard saves never assign work", async browser => {
  const { evaluate, send } = browser;
  await fixture(browser, { ...rows, issues: [{ id: "i", number: 6, title: "Investigate checks" }],
    agents: [{ id: "a", title: "Triage workflow", engine: "copilot" }] });
  const key = async (key, code, modifiers = 0) => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code,
      modifiers, ...(key === "Enter" && type === "keyDown" && { text: "\r" }) });
  };
  const opened = await evaluate(({ v, find, document, pb, input, control }) => {
    v.editWorkflow("a");
    const workflow = v.el.querySelector("[data-table=agent]");
    const start = v.el.querySelector('.ccity-sr [data-id="playbook:+"]');
    v.closeEditor();
    start.focus(); start.click();
    const templates = find("[role=tab][aria-selected=true]").dataset.tab;
    find("[data-template=blank]").click();
    const field = find('[aria-label="Playbook ID"]');
    const out = { focused:document.activeElement === field &&
      field.selectionStart === 0 && field.selectionEnd === field.value.length,
      templates, shared:!!find(".ccity-wf-tabs [data-tab=queries][aria-selected=true]") &&
        !!find(".ccity-wf-panel[role=tabpanel]:not([hidden]) .ccity-program") &&
        !!find(".ccity-wf-foot .ccity-wf-save[type=submit]") && !!find(".ccity-wf-head [data-act=close]"),
      separate:workflow.hidden && !v.filingIssue() && !pb.matches(".ccity-is") && !find(".ccity-is-form,.ccity-is-actions") };
    input(field, "team.code");
    control("save").focus();
    return out;
  });
  assert.deepEqual(opened, { focused:true, templates:"templates", shared:true, separate:true });
  await key("Tab", 9);
  assert.ok(await evaluate(({ document, control }) => document.activeElement === control("dismiss")));
  await key("Tab", 9, 8);
  assert.ok(await evaluate(({ document, control }) => document.activeElement === control("save")));
  await evaluate(({ find }) => find('[aria-label="Playbook ID"]').focus());
  await key("Enter", 13);
  assert.deepEqual(await evaluate(({ v, bookNav, document, board }) => [v.editing(), bookNav().selected, document.activeElement.dataset.id, board.snapshot(),
    v.world.model.entities.filter(e => e.kind === "issue").map(e => e.id)]), [null, "playbook:team.code", "playbook:team.code", null, ["i"]]);
  await key("Enter", 13);
  const draft = await evaluate(({ find, act, input, document }) => {
    const header = find("h2");
    act("rules");
    input(find('[aria-label="work priority"]'), 23);
    find('[aria-label="Playbook ID"]').focus();
    return [header.getAttribute("aria-label"), header.querySelector(".ccity-item-ref").textContent,
      !find('[aria-label="Assignees"],[data-control="playbooks.enable"]'), document.activeElement === find('[aria-label="Playbook ID"]')];
  });
  assert.deepEqual(draft, ["Edit playbook: Code an open issue team.code", "team.code", true, true]);
  await key("Enter", 13);
  assert.deepEqual(await evaluate(({ v, board }) => [v.editing(), board.snapshot(), board.entries()[0].manifest.contributes.at(-1).rule.priority]), [null, null, 23]);
  await evaluate(({ v, act, input, find }) => { v.editPlaybooks(); act("rules"); return input(find('[aria-label="work priority"]'), 17); });
  assert.ok(await evaluate(({ control, RepoTown, document }) => {
    control("save").focus(); RepoTown.advanceTime("town", { game:0.1 });
    return document.activeElement === control("save");
  }));
  await evaluate(({ act }) => act("dismiss"));
  assert.deepEqual(await evaluate(({ v, document }) => [v.editing(), document.activeElement.dataset.id]), [null, "playbook:team.code"]);
  assert.deepEqual(await evaluate(({ v, act, board, find }) => {
    v.editPlaybooks(); act("rules"); return [board.entries()[0].developers, find('[aria-label="work priority"]').value];
  }), [[], "23"]);
  await evaluate(({ input, find }) => input(find('[aria-label="Playbook ID"]'), "invalid id"));
  await key("Escape", 27);
  assert.deepEqual(await evaluate(({ v, find, board }) => {
    v.editPlaybooks(); return [find("[role=alert]").textContent, find('[aria-label="Playbook ID"]').value, board.snapshot()];
  }),
    ["", "team.code", null]);
  assert.deepEqual(await evaluate(({ act, v }) => {
    act("dismiss"); v.editIssue("i"); return [v.editing(), v.editingIssue(), v.el.querySelector(".ccity-is-name").value];
  }),
    [null, "i", "Investigate checks"]);
});

cityTest("TownByte triggers preview, validate and save together with rule tiles", async browser => {
  for (const theme of ["night", "day"]) {
    await fixture(browser, rows, {}, theme);
    const result = await browser.evaluate(({ v, act, find, input, control, board }) => {
      v.editPlaybooks("town.triage");
      act("rules");
      const field = find('[aria-label="investigate TownByte"]');
      field.closest("details").open = true;
      const initial = field.value;
      input(field, initial + "\nflip()");
      const blocked = control("save").disabled && find("[role=alert]").textContent.includes("flip");
      const source = "offer = event_failed_count > 2\npriority = event_priority";
      input(field, source);
      const preview = find("[data-preview]").innerText;
      act("save");
      const book = board.entries()[0].manifest;
      v.editPlaybooks(book.id);
      act("rules");
      return { blocked, preview, source, restored: find('[aria-label="investigate TownByte"]').value };
    });
    assert.ok(result.blocked);
    assert.match(result.preview, /0 matching targets/);
    assert.equal(result.restored, result.source);
  }
});

cityTest("playbook tabs edit rules; a new ID copies without reassigning accepted work", async browser => {
  const { evaluate, send } = browser;
  await fixture(browser);
  const preview = await evaluate(async window => {
    window.v.editPlaybooks("town.triage");
    const tabs = [...window.pb.querySelectorAll("[role=tab]")].map(t=>t.textContent);
    const id = window.find('[aria-label="Playbook ID"]');
    const unlabelled = id.checkVisibility() && !window.pb.innerText.includes("Playbook ID");
    window.act("rules");
    const threshold = window.find('[aria-label*="threshold"]');
    const initial = window.find("[data-preview]").innerText;
    window.input(threshold, 40);
    const equal = window.find("[data-preview]").innerText;
    const pct = Number(threshold.value);
    window.input(threshold, 101);
    const invalid = !!window.find("[role=alert]").textContent && window.control("save").disabled;
    window.input(threshold, 25);
    window.input(id, "team.triage");
    window.act("save");
    const before = [window.v.editing(), window.bookNav().selected, window.board.snapshot(), window.board.entries()[0].developers];
    window.v.editPlaybooks();
    const badge = () => window.find(".ccity-work-state").textContent;
    const unassigned = [badge(), window.board.entries()[0].developers, window.find("[data-preview]").innerText.includes("resident's crafting grid")];
    window.assignBook("ducky", "team.triage");
    window.assignBook("mona", "team.triage");
    window.v.select("playbook:team.triage");
    window.v.editPlaybooks("team.triage");
    const applied = [badge(), window.board.entries()[0].developers, window.find("[data-preview]").innerText];
    window.act("rules");
    window.input(window.find('[aria-label="investigate priority"]'), 11);
    const unsaved = window.find(".ccity-wf-meta").textContent.includes("Unsaved");
    window.input(id, "town.review");
    const duplicate = window.control("save").disabled && window.control("disable").hidden;
    window.input(id, "team.copy");
    window.act("save");
    const copy = window.board.entries().find(b => b.manifest.id === "team.copy");
    window.v.editPlaybooks("team.triage");
    window.act("rules");
    const restored = badge() === "Enabled" && window.find('[aria-label="investigate priority"]').value==="10";
    const removedControls = ["import", "export", "cancel", "redo"].every(key => !window.control(key)) &&
      !window.find('[type="file"]') && !window.find("[data-explanation]") && !window.pb.innerText.includes("More");
    const timeline = !!window.find(".ccity-is-timeline");
    const tilesOnly = !window.control("json") && !window.control("tiles") && !window.pb.innerText.includes("JSON");
    window.RepoTown.advanceTime("town", { game: 0.1 });
    const jobs = ["ducky", "mona"].map(id => window.RepoTown.query("town", { what:"npc", ref:id }).playbook.doing);
    const activity = [...window.pb.querySelectorAll(".ccity-is-timeline li .ccity-timeline-heading")]
      .map(el => el.innerText.split(" \u00b7 ")[0]);
    window.act("disable");
    const held = window.board.save().jobs.length;
    const disabled = !window.v.editing() && window.v.editPlaybooks() && badge();
    return { tabs, unlabelled, tilesOnly, renderer: window.v.stats().renderer, editing:window.v.editing(), initial, equal, pct, invalid, before, unassigned, jobs, held, activity, disabled,
      applied, unsaved, duplicate, copy:[copy.enabled, copy.developers], restored, removedControls, timeline, enabled:window.board.entries().some(e => e.enabled) };
  });
  assert.deepEqual(preview.tabs, ["Queries", "Metrics", "Rules"]);
  assert.ok(preview.unlabelled && preview.tilesOnly);
  assert.equal(preview.renderer, "webgl");
  assert.equal(preview.editing, "playbook:team.triage");
  assert.match(preview.initial, /2\/5 \(40%\)/);
  assert.doesNotMatch(preview.initial, /Ducky:|Mona:/);
  assert.match(preview.equal, /40% is not above 40%/);
  assert.equal(preview.pct, 40);
  assert.ok(preview.invalid && preview.duplicate);
  assert.deepEqual(preview.before, [null, "playbook:team.triage", null, []]);
  assert.deepEqual(preview.unassigned, ["Unassigned", [], true]);
  assert.deepEqual(preview.applied.slice(0, 2), ["Enabled", [{ id:"ducky" }, { id:"mona" }]]);
  assert.match(preview.applied[2], /Ducky: investigate #/);
  assert.match(preview.applied[2], /Mona: investigate #/);
  assert.deepEqual(preview.copy, [false, []]);
  assert.ok(preview.unsaved && preview.restored && preview.removedControls && preview.timeline);
  assert.deepEqual(preview.activity, ["Enabled for Ducky, Mona", "Ducky claimed #1: investigate", "Mona claimed #2: investigate"]);
  assert.equal(preview.disabled, "Disabled");
  assert.deepEqual(new Set(preview.jobs.map(j => j.target)), new Set(["p0", "p1"]));
  assert.equal(preview.held, 2);
  assert.equal(preview.enabled, false);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  const closed = await evaluate(({ town, document, RepoTown }) => {
    const v = town.viewer, focused = document.activeElement === v.el.querySelector("canvas.ccity-gl");
    v.inspect("ducky");
    const doing = v.el.querySelector("dialog[open] .ccity-pb-activity").innerText;
    RepoTown.advanceTime("town", { game: 120 });
    const last = v.el.querySelector("dialog[open] .ccity-pb-activity").innerText;
    return { focused, id:v.editing(), doing, last, count:v.world.playbooks.snapshot().trace.filter(e => e.type==="claimed").length };
  });
  assert.equal(closed.id, null);
  assert.ok(closed.focused);
  assert.match(closed.doing, /Doing\s+investigate #/);
  assert.match(closed.doing, /To do/);
  assert.match(closed.last, /Last outcome\s+(investigated|blocked|inconclusive)/);
  assert.equal(closed.count, 2);
});

cityTest("the empty table makes independent template copies and blank designs without taking work", async browser => {
  const { evaluate } = browser;
  await fixture(browser);
  const result = await evaluate(window => {
    window.v.select("p0");
    window.v.editPlaybooks();
    const empty = window.v.editing(), start = window.v.layout.lots.get(empty);
    const choose = template => window.find('[data-template="' + template + '"]').click();
    const field = label => window.find('[aria-label="' + label + '"]');
    choose("town.triage");
    window.act("rules");
    window.input(window.find('[aria-label*="threshold"]'), 40);
    const strict = window.find("[data-preview]").innerText;
    window.input(window.find('[aria-label*="threshold"]'), 25);
    window.act("save");
    const created = [window.v.editing(), window.bookNav().selected];
    window.v.editPlaybooks(empty);
    choose("town.triage");
    const unique = field("Playbook ID").value;
    window.act("templates");
    choose("blank");
    window.input(field("Playbook ID"), "my.triage");
    const duplicate = window.control("save").disabled && window.find("[role=alert]").innerText.includes("already has a tile");
    window.input(field("Playbook ID"), "team.investigate");
    window.input(field("open source"), "pull");
    field("open filter").click();
    field("Add open Check status").click();
    window.input(field("open Check status"), "failure");
    field("open filter").click();
    field("Add open Domain").click();
    window.input(field("open Domain"), "ui");
    window.act("rules");
    window.input(field("work offer"), "investigate");
    window.input(field("work priority"), 19);
    window.input(field("work cooldown (min)"), 60);
    const targets = window.find("[data-preview]").innerText;
    window.act("save");
    const [q,r] = window.board.entries().find(b => b.manifest.id === "team.investigate").manifest.contributes;
    const saved = window.bookNav().selected;
    window.v.editPlaybooks(saved);
    field("Remove open Check status").click();
    window.input(field("open source"), "issue");
    window.act("rules");
    window.input(field("work offer"), "delegate");
    window.input(field("work strategy"), "refactor");
    window.input(field("work PR state"), "draft");
    window.act("save");
    const edited = window.board.entries().find(b => b.manifest.id === "team.investigate").manifest.contributes;
    window.v.editPlaybooks(empty); choose("blank"); window.v.closeEditor();
    window.v.editPlaybooks("ducky");
    const person = window.v.el.querySelector('[data-table="person"]');
    person.querySelector('[data-inv="playbook:my.triage"]').dispatchEvent(new MouseEvent("click", { bubbles:true, shiftKey:true }));
    const during = person.querySelector("[data-preview]").innerText;
    window.RepoTown.advanceTime("town", { game:7 });
    const after = person.querySelector("[data-preview]").innerText;
    const end = window.v.layout.lots.get(empty);
    return { created, strict, unique, duplicate, saved, targets, during, after, query:q.query, settings:[r.rule.priority, r.rule.cooldownMinutes],
      changed:[edited[0].query, edited[1].rule.action.id, edited[1].rule.action.strategy, edited[1].rule.action.draft, !!edited[1].rule.model.workMinutes],
      active:window.board.snapshot(), pins:window.board.entries().map(e => [e.manifest.id, e.enabled, e.developers]),
      count:window.tables().length, same:start.x === end.x && start.z === end.z && window.v.model.byId.get(empty).state === "empty" };
  });
  assert.match(result.strict, /40% is not above 40%/);
  assert.deepEqual(result.created, [null, "playbook:my.triage"]);
  assert.equal(result.unique, "my.triage-2");
  assert.ok(result.duplicate && result.same);
  assert.equal(result.saved, "playbook:team.investigate");
  assert.match(result.targets, /2 matching targets/);
  assert.match(result.during, /investigate #/);
  assert.match(result.after, /Off shift/);
  assert.deepEqual(result.query, { kind: "pull", state: "open", checks: "failure", domain: "ui" });
  assert.deepEqual(result.settings, [19, 60]);
  assert.deepEqual(result.changed, [{ kind: "issue", state: "open", domain: "ui" }, "delegate", "refactor", true, true]);
  assert.equal(result.active, null);
  assert.deepEqual(result.pins, [["my.triage", false, []], ["team.investigate", false, []]]);
  assert.equal(result.count, STARTERS.length + 3);
});

cityTest("saving shared rules preserves existing resident assignments and personal priorities", async browser => {
  const { evaluate } = browser;
  await fixture(browser);
  const result = await evaluate(window => {
    window.board.setAssignments("ducky", [{ manifest:window.RepoTown.playbooks[0], priority:12 }]);
    window.assignBook("mona", "town.triage");
    window.v.editPlaybooks("town.triage");
    const clean = window.control("save").disabled;
    window.act("rules");
    window.input(window.find('[aria-label*="threshold"]'), 30);
    const staged = [window.control("save").disabled, window.board.entries()[0].manifest.contributes.at(-1).rule.when.abovePercent];
    window.act("save");
    const saved = window.board.entries()[0], closed = !window.v.editing();
    window.v.editPlaybooks("town.triage");
    window.act("disable");
    window.v.editPlaybooks("town.triage");
    window.act("rules");
    window.input(window.find('[aria-label*="threshold"]'), 35);
    window.act("save");
    const revised = window.board.entries()[0];
    return { clean, staged, closed, enabled:saved.enabled, developers:saved.developers,
      threshold:saved.manifest.contributes.at(-1).rule.when.abovePercent,
      afterDisable:[revised.enabled, revised.developers, revised.manifest.contributes.at(-1).rule.when.abovePercent] };
  });
  const developers = [{ id:"ducky", priority:12 }, { id:"mona" }];
  assert.deepEqual(result, { clean:true, staged:[false, 25], closed:true, enabled:true,
    developers, threshold:30, afterDisable:[false, developers, 35] });
});

cityTest("residents sharing a doorway have independent crafting grids, priorities and previews", async browser => {
  const { evaluate, send } = browser;
  const escape = () => send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", windowsVirtualKeyCode: 27 });
  await fixture(browser);
  await clickMap(browser, "ducky");
  const ducky = await evaluate(window => {
    window.person = window.v.el.querySelector('[data-table=person]');
    window.block = id => window.person.querySelector('[data-inv="playbook:town.' + id + '"]');
    window.slot = i => window.person.querySelector('[data-slot="' + i + '"]');
    window.grid = () => [...window.person.querySelectorAll("[data-slot][data-block]")].map(e => e.dataset.block);
    window.shift = node => node.dispatchEvent(new MouseEvent("click", { bubbles:true, shiftKey:true }));
    window.bindings = () => window.board.entries().map(({manifest, developers}) => [manifest.id, developers]);
    window.block("triage").click(); window.slot(1).click();
    const dataTransfer = new DataTransfer();
    window.block("review").dispatchEvent(new DragEvent("dragstart", { bubbles:true, dataTransfer }));
    window.slot(3).dispatchEvent(new DragEvent("drop", { bubbles:true, cancelable:true, dataTransfer }));
    const placed = window.grid();
    window.person.querySelector("[data-tab=settings]").click();
    const priority = window.person.querySelector('[data-key="priority:town.triage"]'), apply = window.person.querySelector(".ccity-wf-save");
    priority.focus();
    window.input(priority, 101);
    const invalid = apply.disabled && window.person.querySelector("[role=alert]").innerText.includes("priority");
    window.input(priority, 60);
    const preview = window.person.querySelector("[data-preview]").innerText, focused = window.document.activeElement === priority;
    const before = window.board.save();
    apply.focus(); apply.click();
    return { who:window.v.editing(), placed, invalid, focused, preview, before, after:window.bindings(), applied:apply.disabled,
      enabled:window.v.model.byId.get("playbook:town.triage").state };
  });
  assert.equal(ducky.who, "ducky");
  assert.deepEqual(ducky.placed, ["playbook:town.triage", "playbook:town.review"]);
  assert.ok(ducky.invalid && ducky.focused && ducky.applied);
  assert.match(ducky.preview, /investigate #/);
  assert.equal(ducky.before, null);
  assert.equal(ducky.enabled, "enabled");
  assert.deepEqual(ducky.after, [["town.review", [{ id:"ducky" }]], ["town.triage", [{ id:"ducky", priority:60 }]]]);
  await escape();
  assert.equal(await evaluate(({ v }) => v.editing()), null);
  await clickMap(browser, "mona");
  assert.deepEqual(await evaluate(({ v, grid }) => [v.editing(), grid()]), ["mona", []]);
  await evaluate(({ shift, block, person }) => { shift(block("triage")); person.querySelector(".ccity-wf-result").focus(); });
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
  await escape();
  assert.deepEqual(await evaluate(({ bindings }) => bindings()[1][1]), [{ id: "ducky", priority: 60 }, { id: "mona" }]);
  await clickMap(browser, "ducky", { modifiers: 1 });
  assert.deepEqual(await evaluate(({ v, RepoTown }) => [v.editing(), RepoTown.query("town","navigation").inspected]), [null, "ducky"]);
  await evaluate(({ v, shift, block }) => {
    v.closeInspector(); v.pickVital("people"); v.el.querySelector('.ccity-pick button[data-id="ducky"]').click();
    shift(block("triage")); block("repair").click();
  });
  await escape();
  assert.deepEqual(await evaluate(({ v, grid }) => [v.editing(), grid()]), ["ducky", ["playbook:town.review"]]);
  await escape();
  assert.deepEqual(await evaluate(({ v, grid }) => { v.editPlaybooks("ducky"); return grid(); }), ducky.placed);
  assert.deepEqual(await evaluate(({ shift, block, person, bindings }) => { shift(block("triage")); person.querySelector(".ccity-wf-save").click(); return bindings()[1][1]; }), [{ id: "mona" }]);
});

cityTest("resident crafting-table headings use the resident display name", async browser => {
  await fixture(browser, { ...rows, people: [{ id: "d", avatar: "ducky" }, { id: "m", avatar: "mona" }] });
  const titles = await browser.evaluate(({ v }) => ["d", "m"].map(id => {
    v.editPlaybooks(id);
    const dialog = v.el.querySelector('[data-table="person"]');
    const heading = document.getElementById(dialog.getAttribute("aria-labelledby"));
    return { text: heading.textContent, ariaLabel: heading.getAttribute("aria-label") };
  }));
  assert.deepEqual(titles, [
    { text: "Ducky (d)", ariaLabel: "Ducky (d)" },
    { text: "Mona (m)", ariaLabel: "Mona (m)" },
  ]);
});

cityTest("delayed checkout tiles join the open inventory by ID without enrolling residents or replacing pinned rules", async ({ evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 640, deviceScaleFactor: 1, mobile: false });
  const result = await evaluate(async ({ document, RepoTown, frames2 }, rows) => {
    const box = document.body.appendChild(document.createElement("div"));
    box.style.cssText = "position:fixed;inset:0";
    const data = rows;
    data.people.push({ id:"other", avatar:"ducky" }, { id:"robot", avatar:"copilot" });
    const view = options => RepoTown.view(box, data, { renderer:"none", active:false, ...options });
    const locked = [{ editor:false }, { playbooks:false }, { playlist:{} }].map(options => {
      const locked = view(options);
      try { return !locked.editPlaybooks() && !locked.model.entities.some(e => e.kind === "playbook"); }
      finally { locked.destroy(); }
    });
    /** @type {(library: object) => void} */
    let deliver;
    const v = view({ playbookLibrary:new Promise(r => { deliver = r; }) });
    try {
      const [triage, review] = RepoTown.playbooks, id = "a".repeat(64);
      const board = v.world.playbooks;
      board.pin({ ...triage, id:"team.pinned" });
      v.editPlaybooks("ducky");
      const table = box.querySelector("[data-table=person]");
      table.querySelector('[data-inv="playbook:town.code"]').dispatchEvent(new MouseEvent("click",{bubbles:true, shiftKey:true}));
      deliver({ manifests:[{ ...review, id:"team.pinned" }, { ...review, id }], diagnostics:["Bad file"] });
      await frames2();
      const fits = table.scrollWidth <= table.clientWidth;
      const draft = table.querySelector("[data-slot][data-block]").dataset.block;
      const added = !!table.querySelector('[data-inv="playbook:' + id + '"]');
      const count = v.model.entities.filter(e => e.kind === "playbook").length;
      v.closeEditor();
      box.querySelector('.ccity-sr button[data-id="other"]').click();
      const separate = v.editing() === "other" && !table.querySelector("[data-slot][data-block]");
      v.closeEditor();
      const robot = v.editPlaybooks("robot");
      v.editPlaybooks("team.pinned");
      box.querySelector('[data-table=playbook] [data-tab=rules]').click();
      const pinned = !!box.querySelector('[data-table=playbook] [data-tile=investigate]');
      v.editPlaybooks(id);
      const book = box.querySelector('[data-table=playbook]');
      return { fits:fits && book.scrollWidth <= book.clientWidth, added, count, draft, separate, robot, pinned, locked,
        warning:book.innerText.includes("1 playbook warning"), assignmentHint:book.innerText.includes("resident's crafting grid"),
        source:book.innerText.includes("Checkout"), simulation:board.snapshot() };
    } finally { v.destroy(); box.remove(); }
  }, rows);
  assert.deepEqual(result, { fits:true, added:true,   count:STARTERS.length + 3, draft:"playbook:town.code", separate:true, robot:false, pinned:true,
    locked:[true, true, true], warning:true, assignmentHint:true, source:true, simulation:null });
});

cityTest("lessons opt into NPC crafting independently of workflows and locked residents keep working in the inspector", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown }, rows) => {
    const { createLevels, levels } = await import(new URL("./levels.js", location.href).href);
    const sample = levels.find(level => level.id === "pages-action");
    const data = { ...rows, runs:sample.adds.runs };
    const config = { ...sample.config, data, game:{ ...sample.config.game, simulation:{ meetings:[] } } };
    const [author, lesson] = createLevels(["npcEditor", "editor"].map(id => ({
      ...sample, id, requires:[], inherits:undefined, config, features:["task", "merge", id]
    })));
    const box = document.body.appendChild(document.createElement("div"));
    let app = RepoTown.mount(box, { ...author.config, renderer:"none" });
    try {
      const unlocked = app.viewer;
      const edits = [unlocked.editActions("pages"), unlocked.editPlaybooks("tusk"),
        unlocked.editPlaybooks("ducky"), unlocked.editPlaybooks("town.triage")];
      unlocked.world.playbooks.enable(RepoTown.playbooks[0], ["ducky"]);
      unlocked.world.step();
      const playbookState = unlocked.world.playbooks.save();
      app.destroy();
      app = RepoTown.mount(box, { ...lesson.config, id:"lesson", playbookState, renderer:"none" });
      const v = app.viewer;
      await v.ui.ready;
      const actions = v.editActions("pages");
      v.closeEditor();
      v.pickVital("people");
      box.querySelector('.ccity-pick button[data-id="ducky"]').click();
      const picker = v.editing();
      box.querySelector('.ccity-sr button[data-id="ducky"]').click();
      const locked = [v.editPlaybooks(), v.editPlaybooks("ducky"), v.editPlaybooks("town.triage"),
        !!box.querySelector("[data-control=playbooks], [data-table=person], [data-table=playbook]"),
        v.model.entities.some(e => e.kind === "playbook")];
      const activity = () => box.querySelector(".ccity-details[open] .ccity-pb-activity").innerText;
      const doing = activity(), target = v.world.playbooks.status("ducky").doing.target;
      RepoTown.advanceTime("lesson", { game:140 });
      const done = activity();
      v.inspect(target);
      const pull = activity();
      v.inspect("branch");
      const hall = box.querySelector(".ccity-details[open]");
      const team = hall.querySelector('[data-table=team]');
      const readOnly = team.querySelectorAll("[data-block]").length > 0 && !team.querySelector("[data-block]:enabled, [data-inv]");
      return { edits, actions, picker, locked, doing, done, pull, readOnly, errors:v.world.errors };
    } finally { app.destroy(); box.remove(); }
  }, rows);
  assert.deepEqual(result.edits, [false, false, true, true]);
  assert.ok(result.readOnly);
  assert.equal(result.actions, true);
  assert.equal(result.picker, null);
  assert.deepEqual(result.locked, [false, false, false, false, false]);
  assert.match(result.doing, /Doing\s+investigate #/);
  assert.match(result.done, /Last outcome\s+(investigated|blocked|inconclusive)/);
  assert.match(result.pull, /checks still failing/);
  assert.deepEqual(result.errors, []);
});

cityTest("playbook editor keeps rules unassigned without file transfer controls", async browser => {
  const { evaluate } = browser;
  await fixture(browser);
  const result = await evaluate(async ({ town, control, input, find, act }) => {
    const v = town.viewer, board = v.world.playbooks;
    v.editPlaybooks("playbook:+");
    const table = v.el.querySelector('[data-table="playbook"]');
    const removedControls = ["import", "export", "cancel", "redo"].every(key => !control(key)) &&
      !table.querySelector('[type="file"]') && !table.querySelector("[data-explanation]") && !table.innerText.includes("More");
    table.querySelector('[data-template="town.review"]').click();
    input(find('[aria-label="Playbook ID"]'), "library.review");
    act("rules");
    input(find('[aria-label="review priority"]'), 12);
    act("save");
    const saved = board.entries().find(entry => entry.manifest.id === "library.review");
    return { editing:v.editing(), removedControls, priority:saved?.manifest.contributes.find(c => c.rule)?.rule.priority,
      developers:saved?.developers, active:board.snapshot(), fits:table.scrollWidth <= table.clientWidth };
  });
  assert.deepEqual(result, { editing:null, removedControls:true, priority:12, developers:[], active:null, fits:true });
});

cityTest("picker saves playbook-only changes in IndexedDB and opens old towns fresh", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown }, rows) => {
    const box = document.body.appendChild(document.createElement("div"));
    const database = "test:playbooks", data = rows;
    const choice = { kind:"synthetic", repo:data.name, sample:true };
    const db = await RepoTown.openSaved(data.name, { database });
    await db.put("state", { format:"repotown-city-save/1", data: { ...data, pulls:[] }, lots:{p0:{bx:5,bz:5,slot:1}} });
    const app = RepoTown.mount(box, { picker:{ database }, data, renderer:"none", game:{ seed:"triage" } });
    try {
      await app.pick(choice);
      const w = app.viewer.world;
      const fresh = !!w.resolve("p0") && w.plan.lots.get("p0").bx !== 5;
      const design = { ...RepoTown.playbooks[0], id:"my.triage" };
      w.playbooks.pin(design);
      await app.save();
      await app.pick(choice);
      const restored = app.viewer;
      const dormant = !restored.world.playbooks.snapshot() && restored.editPlaybooks(design.id) && restored.editing();
      restored.world.playbooks.setAssignments("ducky", [{manifest:design}]);
      restored.world.step();
      await app.save();
      const saved = await db.get("state");
      await app.pick(choice);
      const board = app.viewer.world.playbooks;
      return { fresh, dormant, format:saved.format, book:board.entries()[0].manifest.id, owner:board.save().jobs[0][1].owner,
        claims:board.snapshot().trace.filter(t => t.type==="claimed").length };
    } finally { app.destroy(); box.remove(); db.close(); }
  }, rows);
  assert.deepEqual(result, { fresh: true, dormant:"playbook:my.triage", format: "repotown-city-save/3", book: "my.triage", owner: "ducky", claims: 1 });
});

cityTest("?config= seeds playbook assignments and the initial selection", async ({ navigate, evaluate }) => {
  const config = { data: rows, game: { seed: "triage", step: 1 / 72, simulation: { meetings: [] } },
    playbooks: [{ manifest: "town.review", developers: ["mona"] }], view: { select: "p3" } };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify(config))}`);
  assert.deepEqual(await evaluate(async ({ town, RepoTown }) => {
    const v = town.viewer; await v.ui.ready;
    const save = v.world.playbooks.save();
    return [save.books.map(b => [b.manifest.id, b.enabled, b.developers.map(d => d.id)]), RepoTown.query("town", "navigation").selected];
  }), [[["town.review", true, ["mona"]]], "p3"]);
});

cityTest("?configz= loads the same scenario from compressed JSON", async ({ navigate, evaluate }) => {
  const config = { data: rows, game: { seed: "triage", step: 1 / 72, simulation: { meetings: [] } }, view: { select: "p3" } };
  const z = deflateRawSync(JSON.stringify(config)).toString("base64url");
  await navigate(`?cityTime&configz=${z}`);
  assert.equal(await evaluate(async window => {
    while (!window.town?.viewer) await new Promise(r => setTimeout(r, 20));
    await window.town.viewer.ui.ready; return window.RepoTown.query("town", "navigation").selected; }), "p3");
});

cityTest("briefed residents gather in the meeting room, which shows the schedule and who is at the table", async browser => {
  const { evaluate, navigate } = browser;
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data: rows, game: { seed: "triage", step: 1 / 72 } }))}`);
  await evaluate(async window => {
    window.v = window.town.viewer;
    await window.v.ui.ready;
    window.paint = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    window.v.world.playbooks.enable(window.RepoTown.playbooks[0], ["ducky", "mona"]);
    await window.paint();
  });
  await clickMap(browser, "meeting:room");
  await evaluate(({ v }) => v.inspect("meeting:room"));
  const read = async ({ RepoTown, paint, v }, game) => {
    if (game) {
      RepoTown.advanceTime("town", { game });
      await paint();
    }
    const room = v.model.byId.get("meeting:room"), dialog = v.el.querySelector("dialog[open]");
    return { state: room.state, lots: v.world.npcs.map(n => n.lot), activity: dialog?.querySelector(".ccity-pb-activity").innerText };
  };
  const idle = await evaluate(read);
  assert.equal(idle.state, "idle");
  assert.match(idle.activity, /Schedule\s+Weekdays 10:00, 20 min/);
  assert.match(idle.activity, /Now\s+Free/);
  const meeting = await evaluate(read, 0.97);
  assert.equal(meeting.state, "active");
  assert.deepEqual(meeting.lots, ["meeting:room", "meeting:room"]);
  assert.match(meeting.activity, /Now\s+Meeting until Mon 10:20/);
  assert.match(meeting.activity, /At the table\s+\S+, \S+/);
  const after = await evaluate(read, 0.25);
  assert.equal(after.state, "idle");
  assert.ok(!after.lots.includes("meeting:room"));
  assert.match(after.activity, /Now\s+Free/);
});
