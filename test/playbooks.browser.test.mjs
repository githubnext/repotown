import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { OCTICONS } from "../src/engine/octicons.js";
import { TILES } from "../src/engine/playbooks/language.js";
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
  await evaluate(`(async () => {
    window.v = town.viewer;
    await v.ui.ready;
    window.board = v.world.playbooks;
    window.paint = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    window.pb = v.el.querySelector('[data-table="playbook"]');
    window.find = s => pb.querySelector(s);
    window.control = key => find('[data-control="playbooks.' + key + '"],[data-tab="' + key + '"]') ||
      (key === "dismiss" ? find('[data-act="close"]') : null);
    window.act = key => control(key).click();
    window.assignBook = (resident, id) => {
      v.editPlaybooks(resident);
      const grid = v.el.querySelector('[data-table="person"]');
      grid.querySelector('[data-inv="playbook:' + id + '"]').dispatchEvent(new MouseEvent("click", { bubbles:true, shiftKey:true }));
      grid.querySelector(".ccity-wf-result").click();
      v.closeEditor();
    };
    window.bookNav = () => RepoTown.query("town", "navigation");
    window.input = (field, text) => { field.value = text; field.dispatchEvent(new Event(field.type === "select-one" ? "change" : "input")); };
    window.tables = () => v.model.entities.filter(e => e.kind === "playbook");
    await paint();
  })()`);
}

cityTest("pull details show merge history at opening, not latent defects", async browser => {
  const data = { ...rows, pulls: ["a", "b"].map((id, i) => ({ id, number: i + 1, checks: "success", work: { regions: ["form"] } })) };
  await fixture(browser, data);
  const text = await browser.evaluate(`(() => {
    assignBook("ducky", "town.triage");
    const data = ${JSON.stringify(data)};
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
  })()`);
  assert.doesNotMatch(text[0], /Merges at opening/);
  assert.match(text[1], /Merges at opening: form/i);
  assert.match(text[1], /2 in the last day, 0 in the previous 6 days/);
});

cityTest("NPC slash commands run locally without operator privileges or player impersonation", async browser => {
  await fixture(browser, rows, { setupMinutes: 0, manualMinutes: 0 });
  assert.deepEqual(await browser.evaluate(`(() => {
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
    return [draft.value, calls, [...log.children].map(row => row.textContent)];
  })()`), ["/weather storm", [], ["<NPC: Ducky> /list", "<Clover> Residents (2): Ducky, Mona",
    "<NPC: You> /weather storm", "<Clover> /weather requires an operator.",
    "<NPC: You> /plan build something", "<Clover> That command is unavailable to NPCs."]]);
});

cityTest("the local operator can override production weather and restore automatic weather", async ({ navigate, evaluate }) => {
  const data = { ...rows, deployments: [{ id: "prod", status: "success" }] };
  const game = { production: { baseline: 0 } };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data, game }))}`);
  assert.deepEqual(await evaluate(`(async () => {
    const v = town.viewer;
    const frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (let i = 0; i < 60 && !v.world.production; i++) await frames2();
    const input = v.el.querySelector(".clover-console input");
    const command = value => {
      input.value = "/weather " + value;
      input.form.requestSubmit();
      return v.el.querySelector(".clover-log").lastElementChild.textContent;
    };
    const reply = command("storm");
    for (let i = 0; i < 14; i++) v.world.step();
    for (let i = 0; i < 60 && v.world.production.weather !== "storm"; i++) await frames2();
    return [reply, v.world.production.weather, command("auto")];
  })()`), ["<Clover> Production weather: storm.", "storm", "<Clover> Production weather: auto."]);
});

cityTest("chat posts only after assignment and leaves Clover's draft untouched", async browser => {
  await fixture(browser, rows, { setupMinutes: 0, manualMinutes: 0 });
  assert.deepEqual(await browser.evaluate(`(() => {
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
    const refs = [...log.querySelectorAll("button.clover-ref")];
    refs[1].click();
    return [before, log.childElementCount, log.textContent, draft.value, bookNav().selected];
  })()`), [0, 1, "<NPC: Ducky> Open PRs with failing checks: 2 (#1, #2).", "Still typing", "p1"]);
});

for (const theme of ["night", "day"]) cityTest(`standup schedules are editable, inert until enabled and visible in ${theme} theme`, async browser => {
  await fixture(browser, rows, {}, theme);
  assert.deepEqual(await browser.evaluate(`(async () => {
    v.editPlaybooks("town.standup");
    act("rules");
    const field = name => find('[aria-label="standup meeting ' + name + '"]');
    const defaults = [field("start").value, field("minutes").value, field("attendance").value, field("sharing (%)").value];
    const minimum = field("minutes").min;
    input(field("minutes"), "45");
    input(field("sharing (%)"), "60");
    const inert = board.snapshot() === null;
    act("save");
    const saved = board.entries().find(entry => entry.manifest.id === "town.standup");
    assignBook("ducky", "town.standup");
    RepoTown.advanceTime("town", { game: 0.1 });
    await paint();
    const session = board.room().session;
    const room = v.model.entities.find(e => e.kind === "meeting");
    v.inspect(room.id);
    await paint();
    return { defaults, minimum, inert,
      meeting: saved.manifest.contributes.find(c => c.rule).rule.action.meeting,
      attendees: session.people, mandatory: session.mandatory,
      visible: !!v.locate(room.id),
      details: v.el.textContent.includes("Standup: Weekdays 09:00, 45 min, mandatory, knowledge 60% / team size"),
      errors: v.world.errors };
  })()`), { defaults: ["540", "30", "mandatory", "100"], minimum: "30", inert: true,
    meeting: { start: 540, minutes: 45, mandatory: true, sharingPercent: 60 },
    attendees: ["ducky"], mandatory: true, visible: true, details: true, errors: [] });
});

for (const theme of ["night", "day"]) cityTest(`Waypoint plans and places an epic through playbook tables in ${theme} theme`, async browser => {
  await fixture(browser, { name: "sample/pm", host: false, issues: [], pulls: [],
    people: [{ id: "pm", avatar: "waypoint", label: "Program manager", script: "idle" }] },
  { developers: { pm: { role: "pm" } }, meetings: [] }, theme);
  assert.deepEqual(await browser.evaluate(`(async () => {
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
  })()`), { avatar: [true, 160], hall: "hall", offer: "createEpic", issues: 3, children: 2, staged: true, placed: true, visible: true, errors: [] });
});

cityTest("Town Hall crafts a team from inventory and opens a resident's personal editor", async browser => {
  const { evaluate } = browser;
  await fixture(browser, { ...rows, people: [] });
  assert.deepEqual(await evaluate(`(() => {
    window.openTeam = () => {
      v.inspect("branch");
      const hall = v.el.querySelector(".ccity-details[open]");
      return hall.querySelector('[role=tabpanel]:not([hidden])');
    };
    const team = openTeam();
    const empty = team.querySelectorAll(".ccity-wf-empty").length;
    team.querySelector('[data-inv][aria-label$="Ducky"]').click();
    team.querySelector('[data-slot="5"]').click();
    const staged = board.roster().length;
    team.querySelector(".ccity-wf-result").click();
    const [id] = board.roster();
    team.querySelector('[data-slot="5"][data-block]').click();
    team.querySelector(".ccity-wf-result").click();
    return [empty, staged, v.world.npc(id).person.avatar, v.editing() === id, board.snapshot(), tables().length > 0];
  })()`), [9, 0, "ducky", true, null, true]);
  assert.deepEqual(await evaluate(`(() => {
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
  })()`), [[1, 0, 0, 0], ["0", "ducky.jpg"], ["7", "mona.jpg"]]);
  await fixture(browser, { ...rows, people: [...rows.people, { id: "robot", avatar: "copilot" }] });
  assert.deepEqual(await evaluate(`(() => {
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
  })()`), [["Team", "Code", "true"], [false, false, true], true, false, true, true]);
});

cityTest("resident Octicons persist through hover and idle while PR details appear on hover", async browser => {
  const pull = { id: "p1", number: 42, author: "copilot", checks: "success" };
  await fixture(browser, { ...rows, pulls: [pull] });
  const labels = await browser.evaluate(`(() => {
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
        RepoTown.advanceTime("town", { game });
        return [drawn.slice(), paths.includes(review), paths.includes(clock)];
      };
      const review = ${JSON.stringify(OCTICONS["git-pull-request"][0])}, clock = ${JSON.stringify(OCTICONS.clock[0])};
      board.enable(RepoTown.playbooks[1], ["ducky"]);
      const canvas = v.el.querySelector(".ccity-gl"), rect = canvas.getBoundingClientRect();
      const hover = () => {
        const p = v.locate("ducky");
        canvas.dispatchEvent(new PointerEvent("pointermove", { clientX:rect.left + p.x, clientY:rect.top + p.y }));
        return frame(0.1);
      };
      frame(2.2);
      const walking = v.world.npc("ducky").walking, traveling = hover();
      canvas.dispatchEvent(new PointerEvent("pointerleave"));
      return [walking, traveling, frame(0.5), hover(), frame(120)];
    } finally { proto.fillText = original; window.Path2D = Path; }
  })()`);
  assert.deepEqual(labels, [true, [[], false, true], [[], true, true], [["Reviewing PR #42"], true, true], [[], false, true]]);
});

for (const theme of ["night", "day"]) cityTest(`developer tooltip and badge follow local retries in ${theme}`, async browser => {
  await fixture(browser, { ...rows, people: rows.people.slice(0, 1), pulls: [],
    issues: [{ id: "x", number: 1, work: { regions: ["a"] } }] },
  { setupMinutes: 0, manualMinutes: 2, developers: { ducky: { localChecks: "both" } } }, theme);
  const states = await browser.evaluate(`(() => {
    const book = structuredClone(RepoTown.playbooks.find(p => p.id === "town.code"));
    const model = book.contributes.at(-1).rule.model;
    delete model.workHours;
    model.workMinutes = [[2, 50], [3, 50]];
    board.enable(book, ["ducky"]);
    const tick = () => RepoTown.advanceTime("town", { game: 1/72 });
    for (let i = 0; i < 100 && board.currentWork("ducky")?.phase !== "think"; i++) tick();
    const canvas = v.el.querySelector(".ccity-gl"), rect = canvas.getBoundingClientRect(), p = v.locate("ducky");
    canvas.dispatchEvent(new PointerEvent("pointermove", { clientX:rect.left + p.x, clientY:rect.top + p.y }));
    const tip = v.el.querySelector(".ccity-tip"), Path = window.Path2D, paths = [], result = [];
    const icons = ${JSON.stringify(Object.fromEntries(["comment-discussion", "pencil", "tools", "check-circle", "search", "browser", "clock"].map(k => [OCTICONS[k][0], k])))};
    window.Path2D = class extends Path { constructor(d) { super(d); if (icons[d]) paths.push(icons[d]); } };
    try {
      for (let i = 0; i < 20; i++) {
        paths.length = 0;
        if (i) tick();
        else RepoTown.advanceTime("town", { game: 0 });
        const phase = board.currentWork("ducky")?.phase;
        const field = [...tip.querySelectorAll("dt")].find(dt => dt.textContent === "Developer state");
        if (phase !== result.at(-1)?.[0]) result.push([phase, tip.hidden ? "hidden" : field?.nextElementSibling.textContent, paths.at(-1)]);
        if (!phase) break;
      }
      return result;
    } finally { window.Path2D = Path; }
  })()`);
  const edit = ["edit", "Editing", "pencil"], build = ["build", "Building", "tools"], test = ["test", "Running automated tests", "check-circle"];
  const think = ["think", "Thinking", "comment-discussion"];
  assert.deepEqual(states, [think, edit, build, test, ["debug", "Debugging", "search"], think, edit, build, test,
    ["use", "Testing manually", "browser"], [null, null, "clock"]]);
});

cityTest("simulated agent tooltips follow automated work without manual testing", async browser => {
  await fixture(browser, { ...rows, people: [{ id: "bot", avatar: "copilot", script: "agent", visits: ["x"] }],
    pulls: [], issues: [{ id: "x", number: 1 }] });
  const labels = await browser.evaluate(`(() => {
    const bot = v.world.npc("bot"), tick = () => RepoTown.advanceTime("town", { game: 0.1 });
    for (let i = 0; i < 300 && !bot.memory.phase; i++) tick();
    const canvas = v.el.querySelector(".ccity-gl"), rect = canvas.getBoundingClientRect(), p = v.locate("bot");
    canvas.dispatchEvent(new PointerEvent("pointermove", { clientX:rect.left + p.x, clientY:rect.top + p.y }));
    const tip = v.el.querySelector(".ccity-tip"), result = [];
    for (let i = 0; i < 30; i++) {
      const field = [...tip.querySelectorAll("dt")].find(dt => dt.textContent === "Developer state");
      const label = field?.nextElementSibling.textContent;
      if (label !== result.at(-1)) result.push(label);
      if (result.length === 6) break;
      tick();
    }
    return result;
  })()`);
  assert.deepEqual(labels, ["Thinking", "Editing", "Writing tests", "Building", "Running automated tests", "Thinking"]);
});

cityTest("the review badge stays on the side away from the PR as the camera turns", async browser => {
  const pull = { id: "p1", number: 42, author: "copilot", checks: "success" };
  await fixture(browser, { ...rows, pulls: [pull] });
  const clear = await browser.evaluate(`(() => {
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
  })()`);
  assert.deepEqual(clear, [true, true, true, true]);
});

cityTest("typed slots preserve shared references and independent conditions through keyboard edits, undo and save", async browser => {
  const { evaluate, send } = browser;
  await fixture(browser);
  const choices = await evaluate(`(() => {
    v.editPlaybooks("playbook:+");
    find("[data-template=blank]").click();
    window.field = label => find('.ccity-wf-panel[role=tabpanel]:not([hidden]) [aria-label="' + label + '"]');
    window.options = label => [...field(label).options].map(o => o.value);
    window.set = (label, value) => input(field(label), value);
    const lastRule = () => [...pb.querySelectorAll("[role=tabpanel]:not([hidden]) [data-row]")].at(-1).dataset.row;
    set("Query", "pull");
    field("query filter").click();
    const check = field("Add query Check status"), tip = find(".ccity-program [role=tooltip]");
    const opened = field("query filter").getAttribute("aria-expanded")==="true" &&
      document.activeElement.closest(".ccity-wf-row")?.contains(check);
    check.focus();
    const palette = opened && check.matches(".ccity-wf-row > button.ccity-wf-slot") &&
      !tip.hidden && check.getAttribute("aria-describedby")===tip.id && tip.textContent.includes("Match the PR's check status.");
    const domain = field("Add query Domain");
    domain.querySelector("svg path").dispatchEvent(new PointerEvent("pointermove", {bubbles:true}));
    const hover = !check.hasAttribute("aria-describedby") && domain.getAttribute("aria-describedby")===tip.id &&
      tip.querySelector("strong").textContent==="Domain" && tip.getBoundingClientRect().bottom<=domain.getBoundingClientRect().top;
    check.click();
    set("query Check status", "failure");
    set("Query", "@query");
    act("metrics");
    set("Metric", "query");
    set("metric numerator", "query2");
    act("rules");
    set("Rule", "query2");
    set("rule condition", "metric");
    set("rule threshold (%)", 70);
    set("work condition", "metric");
    set("work threshold (%)", 20);
    act("queries");
    const rename = field("query identifier");
    rename.value = "failures";
    rename.dispatchEvent(new Event("change"));
    const checks = !!field("Add open Check status"), sources = options("failures source");
    act("metrics");
    const denominator = options("metric denominator"), locked = field("Remove metric").disabled;
    act("rules");
    field("Move rule up").click();
    const moved = lastRule();
    act("undo");
    const undone = lastRule();
    control("rules").focus();
    return { palette, hover, moved, undone, actions:options("work offer"), targets:options("rule targets"),
      checks, sources, denominator, locked,
      strategy:!!field("rule strategy"), missingNames:[...pb.querySelectorAll(".ccity-program :is(input,select,button)")]
        .filter(e => !e.getAttribute("aria-label")).length };
  })()`);
  assert.deepEqual(choices, { palette:true, hover:true, moved:"work", undone:"rule", actions:["code", "delegate", "assign", "place"],
    targets:["failures", "query2"], checks:false, sources:["pull"], denominator:["failures", "query2"],
    locked:true, strategy:false, missingNames:0 });
  for (const type of ["keyDown", "keyUp"])
    await send("Input.dispatchKeyEvent", { type, key:"ArrowRight", code:"ArrowRight", windowsVirtualKeyCode:39 });
  assert.ok(await evaluate(`document.activeElement === control("queries") && control("queries").getAttribute("aria-selected")==="true"`));
  assert.deepEqual(await evaluate(`(() => {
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
  })()`), [true, true, true, true, true, -9, ["open", "work", "failures", "query2", "metric", "rule"],
    "failures", ["query2", "failures"], [20, 70], [[230, 50], [6, 35], [18, 15]], null]);
});

cityTest("gallery covers every tile and template, fits mobile in both themes and leaves the board inert", async browser => {
  const { evaluate, send } = browser;
  await send("Emulation.setDeviceMetricsOverride", { width:360, height:720, deviceScaleFactor:1, mobile:false });
  await fixture(browser);
  const result = await evaluate(`(async () => {
    v.editPlaybooks("playbook:+");
    const gallery = find(".ccity-tile-gallery");
    gallery.open = true;
    await paint();
    const select = find('[aria-label="Gallery page"]');
    const tiles = [...gallery.querySelectorAll('[data-gallery=catalog] [data-tile]')];
    const pages = [...select.options].map(o => o.value);
    const overflow = [], contrast = [], iconContrast = [];
    const ctx = document.createElement("canvas").getContext("2d",{willReadFrequently:true});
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
      citySim.skin(skin); await paint();
      for (const page of pages) {
        input(select,page);
        const section = gallery.querySelector("[data-gallery]:not([hidden])");
        if (section.dataset.gallery!==page || section.scrollWidth>section.clientWidth || pb.scrollWidth>pb.clientWidth) overflow.push(page);
        contrast.push(ratio(section.querySelector(".ccity-tile-card")));
        iconContrast.push(ratio(section.querySelector(".ccity-wf-item")));
      }
    }
    for (const page of pages.slice(1)) {
      input(select,page);
      gallery.querySelector("[data-gallery]:not([hidden]) button").click();
      for (const tab of ["queries","metrics","rules"]) {
        act(tab);
        const visible = pb.querySelectorAll("[role=tabpanel]:not([hidden])");
        if (visible.length!==1 || visible[0].id!==control(tab).getAttribute("aria-controls") ||
            pb.scrollWidth>pb.clientWidth) overflow.push(page+":"+tab);
      }
      act("templates");
    }
    act("dismiss");
    v.inspect("playbook:town.review");
    const compact = v.el.querySelector("dialog[open] .ccity-program");
    const offer = compact.querySelector("[data-tile=review]");
    offer.focus();
    const tip = compact.querySelector("[role=tooltip]");
    return { count:pages.length, tiles:tiles.map(t=>t.dataset.tile), icons:tiles.every(t=>t.matches(".ccity-wf-slot[aria-label]") &&
        !t.textContent && !!t.querySelector(":scope > .ccity-wf-item > svg.ccity-oct path")),
      described:!tip.hidden && tip.textContent.includes("Offer: review") && offer.getAttribute("aria-describedby")===tip.id,
      compact:!!compact?.querySelector("[data-tile=pull]") && !compact.querySelector("[data-row=open],input,select,button"),
      overflow, contrast:Math.min(...contrast), iconContrast:Math.min(...iconContrast), entries:board.entries(), active:board.snapshot() };
  })()`);
  assert.ok(result.contrast >= 7, JSON.stringify(result));
  assert.ok(result.iconContrast >= 3, JSON.stringify(result));
  assert.deepEqual(result, { count:23, tiles:TILES.map(t => t.id), icons:true, described:true, compact:true, overflow:[],
    contrast:result.contrast, iconContrast:result.iconContrast, entries:[], active:null });
});

cityTest("tile catalog and expanded playbooks match the visual gallery snapshot", async browser => {
  const { evaluate, send } = browser;
  await fixture(browser);
  await send("Emulation.setDeviceMetricsOverride", { width:1440, height:900, deviceScaleFactor:1, mobile:false });
  const sansFont = readFileSync(new URL("../public/cracktro/fonts/MonaSansVF.woff2", import.meta.url), "base64");
  const monoFont = readFileSync(new URL("../public/cracktro/fonts/MonaspaceNeonVF.woff", import.meta.url), "base64");
  // Arrange the actual gallery panels on one opaque contact sheet, independent of the animated town.
  const clip = await evaluate(`(async () => {
    for (const [family, url] of [
      ["RepoTownTestSans", "url(data:font/woff2;base64,${sansFont})"],
      ["RepoTownTestMono", "url(data:font/woff;base64,${monoFont})"],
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
  })()`);
  const { data } = await send("Page.captureScreenshot", { clip, captureBeyondViewport:true });
  const file = new URL("./fixtures/playbook-gallery.png", import.meta.url);
  if (process.env.UPDATE_TILE_SNAPSHOTS === "1") writeFileSync(file, Buffer.from(data, "base64"));
  const baseline = readFileSync(file, "base64");
  if (data === baseline) return;
  const diff = await evaluate(`(async () => {
    async function pixels(data) {
      const image = new Image();
      image.src = "data:image/png;base64," + data; await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image,0,0);
      return { width: image.width, height: image.height, data: ctx.getImageData(0,0,image.width,image.height).data };
    }
    const a = await pixels("${baseline}"), b = await pixels("${data}");
    if (a.width !== b.width || a.height !== b.height)
      return { mismatch: 1, expected: a.width + "x" + a.height, actual: b.width + "x" + b.height };
    let changed = 0;
    for (let i=0;i<a.data.length;i+=4)
      if (Math.max(Math.abs(a.data[i]-b.data[i]),Math.abs(a.data[i+1]-b.data[i+1]),Math.abs(a.data[i+2]-b.data[i+2]))>32) changed++;
    return { mismatch: changed*4/a.data.length, expected: a.width + "x" + a.height, actual: b.width + "x" + b.height };
  })()`);
  // Allow up to 3% pixel variance for CoreText vs FreeType variable-font rasterization across OSes.
  if (diff.mismatch >= 0.03 && process.env.TILE_SNAPSHOT_ACTUAL)
    writeFileSync(process.env.TILE_SNAPSHOT_ACTUAL, Buffer.from(data, "base64"));
  assert.ok(diff.mismatch < 0.03, diff.expected !== diff.actual
    ? `Gallery dimensions changed (expected ${diff.expected}, got ${diff.actual}); inspect before updating UPDATE_TILE_SNAPSHOTS=1`
    : `Gallery changed (${(diff.mismatch * 100).toFixed(3)}% of pixels); inspect before updating UPDATE_TILE_SNAPSHOTS=1`);
});

async function clickMap({ evaluate, send }, id, { sign = false, modifiers = 0 } = {}) {
  const point = await evaluate(`(async () => {
    v.fit(); await paint();
    const canvas = v.el.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect();
    const p = v.locate(${JSON.stringify(id)}), { zoom, pitch } = v.camera();
    if (${sign}) p.y -= 0.3 * zoom * Math.cos(pitch * Math.PI / 180);
    const at = { x: r.x + p.x * r.width / canvas.clientWidth, y: r.y + p.y * r.height / canvas.clientHeight };
    return { at, hit: v.pick(p.x, p.y), visible: document.elementFromPoint(at.x, at.y) === canvas };
  })()`);
  assert.equal(point.hit, id);
  assert.ok(point.visible, id);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
    await send("Input.dispatchMouseEvent", { type, ...point.at, button: type === "mouseMoved" ? "none" : "left", clickCount: 1, modifiers });
}

cityTest("each playbook and the empty crafting table opens from its own lot, not Town Hall", async browser => {
  const { evaluate, send } = browser;
  await fixture(browser);
  const ids = await evaluate(`tables().map(t => t.id)`);
  assert.equal(ids.length, 13);
  assert.deepEqual(await evaluate(`(async () => {
    v.world.setPlanetarium({ id:"lesson", name:"Lesson", contributes:[
      { id:"books", point:"navigation.groups", view:{ kind:"playbook", row:"Rule: {itemLabel}" } }
    ] });
    v.sync(); await v.ui.ready;
    return [v.model.byId.get("lesson").kind, v.el.querySelector('.ccity-sr [data-id="playbook:+"]').textContent, tables().map(t => t.id)];
  })()`), ["planetarium", "Rule: New playbook", ids]);
  assert.equal(await evaluate(`new Set(tables().map(t => { const l = v.layout.lots.get(t.id); return l.x + "," + l.z; })).size`), ids.length);
  assert.ok(await evaluate(`v.stats().renderer === "webgl" && tables().every(t => !v.world.resolve(t.id) &&
    v.guideActions().some(a => a.id === "entity:" + t.id) && !v.buildMenu(v.layout.lots.get(t.id)))`));
  assert.deepEqual(await evaluate(`v.minimapQuery("SELECT id FROM playbooks").map(r => r.id)`), ids);
  assert.equal(await evaluate(`v.inspect("branch"); !!v.el.querySelector("dialog[open] [data-control=playbooks]")`), false);
  assert.equal(await evaluate(`v.closeInspector(); v.editPlaybooks("branch")`), false);
  for (const id of ids) {
    await clickMap(browser, id);
    assert.deepEqual(await evaluate(`[v.editing(), v.open(), find('[aria-label="Playbook ID"]').checkVisibility() ? find('[aria-label="Playbook ID"]').value : null]`),
      [id, false, id === "playbook:+" ? null : id.slice("playbook:".length)]);
    await evaluate("v.closeEditor()");
  }
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 640, deviceScaleFactor: 1, mobile: false });
  assert.deepEqual(await evaluate(`(async () => {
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
  })()`), []);
  await clickMap(browser, "playbook:+", { sign: true });
  const gallery = await evaluate(`RepoTown.query("town", "navigation")`);
  assert.equal(gallery.editing, "playbook:+");
  assert.equal(gallery.focused.id, "blank");
  assert.deepEqual(gallery.controls.filter(c => c.id === "blank" || c.id?.startsWith("town.")).map(c => c.id),
    ["blank", "town.triage", "town.review", "town.repair", "town.code", "town.delegate", "town.createIssue", "town.createEpic", "town.assign", "town.place", "town.meeting", "town.standup", "town.chat"]);
});

cityTest("playbooks share the workflow craft table, and keyboard saves never assign work", async browser => {
  const { evaluate, send } = browser;
  await fixture(browser, { ...rows, issues: [{ id: "i", number: 6, title: "Investigate checks" }],
    agents: [{ id: "a", title: "Triage workflow", engine: "copilot" }] });
  const key = async (key, code, modifiers = 0) => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code,
      modifiers, ...(key === "Enter" && type === "keyDown" && { text: "\r" }) });
  };
  const opened = await evaluate(`(() => {
    v.editWorkflow("a");
    const workflow = v.el.querySelector("[data-table=agent]"), width = workflow.offsetWidth;
    const start = v.el.querySelector('.ccity-sr [data-id="playbook:+"]');
    v.closeEditor();
    start.focus(); start.click();
    const templates = find("[role=tab][aria-selected=true]").dataset.tab;
    find("[data-template=blank]").click();
    const field = find('[aria-label="Playbook ID"]');
    const out = { focused:document.activeElement === field &&
      field.selectionStart === 0 && field.selectionEnd === field.value.length, width:pb.offsetWidth === width && !!width,
      templates, shared:!!find(".ccity-wf-tabs [data-tab=queries][aria-selected=true]") &&
        !!find(".ccity-wf-panel[role=tabpanel]:not([hidden]) .ccity-program") &&
        !!find(".ccity-wf-foot .ccity-wf-save[type=submit]") && !!find(".ccity-wf-head [data-act=close]"),
      separate:workflow.hidden && !v.filingIssue() && !pb.matches(".ccity-is") && !find(".ccity-is-form,.ccity-is-actions") };
    input(field, "team.code");
    control("save").focus();
    return out;
  })()`);
  assert.deepEqual(opened, { focused:true, width:true, templates:"templates", shared:true, separate:true });
  await key("Tab", 9);
  assert.ok(await evaluate(`document.activeElement === control("dismiss")`));
  await key("Tab", 9, 8);
  assert.ok(await evaluate(`document.activeElement === control("save")`));
  await evaluate(`find('[aria-label="Playbook ID"]').focus()`);
  await key("Enter", 13);
  assert.deepEqual(await evaluate(`[v.editing(), bookNav().selected, document.activeElement.dataset.id, board.snapshot(),
    v.world.model.entities.filter(e => e.kind === "issue").map(e => e.id)]`), [null, "playbook:team.code", "playbook:team.code", null, ["i"]]);
  await key("Enter", 13);
  const draft = await evaluate(`(() => {
    const header = find("h2");
    act("rules");
    input(find('[aria-label="work priority"]'), 23);
    find('[aria-label="Playbook ID"]').focus();
    return [header.getAttribute("aria-label"), header.querySelector(".ccity-item-ref").textContent,
      !find('[aria-label="Assignees"],[data-control="playbooks.enable"]'), document.activeElement === find('[aria-label="Playbook ID"]')];
  })()`);
  assert.deepEqual(draft, ["Edit playbook: Code an open issue team.code", "team.code", true, true]);
  await key("Enter", 13);
  assert.deepEqual(await evaluate(`[v.editing(), board.snapshot(), board.entries()[0].manifest.contributes.at(-1).rule.priority]`), [null, null, 23]);
  await evaluate(`v.editPlaybooks(); act("rules"); input(find('[aria-label="work priority"]'), 17)`);
  assert.ok(await evaluate(`control("save").focus(); RepoTown.advanceTime("town", { game:0.1 });
    document.activeElement === control("save")`));
  await evaluate(`act("dismiss")`);
  assert.deepEqual(await evaluate(`[v.editing(), document.activeElement.dataset.id]`), [null, "playbook:team.code"]);
  assert.deepEqual(await evaluate(`v.editPlaybooks(); act("rules"); [board.entries()[0].developers, find('[aria-label="work priority"]').value]`), [[], "23"]);
  await evaluate(`input(find('[aria-label="Playbook ID"]'), "invalid id")`);
  await key("Escape", 27);
  assert.deepEqual(await evaluate(`v.editPlaybooks(); [find("[role=alert]").textContent, find('[aria-label="Playbook ID"]').value, board.snapshot()]`),
    ["", "team.code", null]);
  assert.deepEqual(await evaluate(`act("dismiss"); v.editIssue("i"); [v.editing(), v.editingIssue(), v.el.querySelector(".ccity-is-name").value]`),
    [null, "i", "Investigate checks"]);
});

cityTest("playbook tabs edit tiles only; a new ID copies without reassigning accepted work", async browser => {
  const { evaluate, send } = browser;
  await fixture(browser);
  const preview = await evaluate(`(async () => {
    v.editPlaybooks("town.triage");
    const tabs = [...pb.querySelectorAll("[role=tab]")].map(t=>t.textContent);
    const id = find('[aria-label="Playbook ID"]');
    const unlabelled = id.checkVisibility() && !pb.innerText.includes("Playbook ID");
    act("rules");
    const threshold = find('[aria-label*="threshold"]');
    const initial = find("[data-preview]").innerText;
    input(threshold, 40);
    const equal = find("[data-preview]").innerText;
    const pct = Number(threshold.value);
    input(threshold, 101);
    const invalid = !!find("[role=alert]").textContent && control("save").disabled;
    input(threshold, 25);
    input(id, "team.triage");
    act("save");
    const before = [v.editing(), bookNav().selected, board.snapshot(), board.entries()[0].developers];
    v.editPlaybooks();
    const badge = () => find(".ccity-work-state").textContent;
    const unassigned = [badge(), board.entries()[0].developers, find("[data-preview]").innerText.includes("resident's crafting grid")];
    assignBook("ducky", "team.triage");
    assignBook("mona", "team.triage");
    v.select("playbook:team.triage");
    v.editPlaybooks("team.triage");
    const applied = [badge(), board.entries()[0].developers, find("[data-preview]").innerText];
    act("rules");
    input(find('[aria-label="investigate priority"]'), 11);
    const unsaved = find(".ccity-wf-meta").textContent.includes("Unsaved");
    input(id, "town.review");
    const duplicate = control("save").disabled && control("disable").hidden;
    input(id, "team.copy");
    act("save");
    const copy = board.entries().find(b => b.manifest.id === "team.copy");
    v.editPlaybooks("team.triage");
    act("rules");
    const restored = badge() === "Enabled" && find('[aria-label="investigate priority"]').value==="10";
    const removedControls = ["import", "export", "cancel", "redo"].every(key => !control(key)) &&
      !find('[type="file"]') && !find("[data-explanation]") && !pb.innerText.includes("More");
    const timeline = !!find(".ccity-is-timeline");
    const tilesOnly = !find("textarea") && !control("json") && !control("tiles") && !pb.innerText.includes("JSON");
    RepoTown.advanceTime("town", { game: 0.1 });
    const jobs = ["ducky", "mona"].map(id => RepoTown.query("town", { what:"npc", ref:id }).playbook.doing);
    const activity = [...pb.querySelectorAll(".ccity-is-timeline li > span")].map(e => e.textContent);
    act("disable");
    const held = board.save().jobs.length;
    const disabled = !v.editing() && v.editPlaybooks() && badge();
    return { tabs, unlabelled, tilesOnly, renderer: v.stats().renderer, editing:v.editing(), initial, equal, pct, invalid, before, unassigned, jobs, held, activity, disabled,
      applied, unsaved, duplicate, copy:[copy.enabled, copy.developers], restored, removedControls, timeline, enabled:board.entries().some(e => e.enabled) };
  })()`);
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
  const closed = await evaluate(`(() => {
    const v = town.viewer, focused = document.activeElement === v.el.querySelector("canvas.ccity-gl");
    v.inspect("ducky");
    const doing = v.el.querySelector("dialog[open] .ccity-pb-activity").innerText;
    RepoTown.advanceTime("town", { game: 120 });
    const last = v.el.querySelector("dialog[open] .ccity-pb-activity").innerText;
    return { focused, id:v.editing(), doing, last, count:v.world.playbooks.snapshot().trace.filter(e => e.type==="claimed").length };
  })()`);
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
  const result = await evaluate(`(() => {
    v.select("p0");
    v.editPlaybooks();
    const empty = v.editing(), start = v.layout.lots.get(empty);
    const choose = template => find('[data-template="' + template + '"]').click();
    const field = label => find('[aria-label="' + label + '"]');
    choose("town.triage");
    act("rules");
    input(find('[aria-label*="threshold"]'), 40);
    const strict = find("[data-preview]").innerText;
    input(find('[aria-label*="threshold"]'), 25);
    act("save");
    const created = [v.editing(), bookNav().selected];
    v.editPlaybooks(empty);
    choose("town.triage");
    const unique = field("Playbook ID").value;
    act("templates");
    choose("blank");
    input(field("Playbook ID"), "my.triage");
    const duplicate = control("save").disabled && find("[role=alert]").innerText.includes("already has a tile");
    input(field("Playbook ID"), "team.investigate");
    input(field("open source"), "pull");
    field("open filter").click();
    field("Add open Check status").click();
    input(field("open Check status"), "failure");
    field("open filter").click();
    field("Add open Domain").click();
    input(field("open Domain"), "ui");
    act("rules");
    input(field("work offer"), "investigate");
    input(field("work priority"), 19);
    input(field("work cooldown (min)"), 60);
    const targets = find("[data-preview]").innerText;
    act("save");
    const [q,r] = board.entries().find(b => b.manifest.id === "team.investigate").manifest.contributes;
    const saved = bookNav().selected;
    v.editPlaybooks(saved);
    field("Remove open Check status").click();
    input(field("open source"), "issue");
    act("rules");
    input(field("work offer"), "delegate");
    input(field("work strategy"), "refactor");
    act("save");
    const edited = board.entries().find(b => b.manifest.id === "team.investigate").manifest.contributes;
    v.editPlaybooks(empty); choose("blank"); v.closeEditor();
    v.editPlaybooks("ducky");
    const person = v.el.querySelector('[data-table="person"]');
    person.querySelector('[data-inv="playbook:my.triage"]').dispatchEvent(new MouseEvent("click", { bubbles:true, shiftKey:true }));
    const during = person.querySelector("[data-preview]").innerText;
    RepoTown.advanceTime("town", { game:7 });
    const after = person.querySelector("[data-preview]").innerText;
    const end = v.layout.lots.get(empty);
    return { created, strict, unique, duplicate, saved, targets, during, after, query:q.query, settings:[r.rule.priority, r.rule.cooldownMinutes],
      changed:[edited[0].query, edited[1].rule.action.id, edited[1].rule.action.strategy, !!edited[1].rule.model.workMinutes],
      active:board.snapshot(), pins:board.entries().map(e => [e.manifest.id, e.enabled, e.developers]),
      count:tables().length, same:start.x === end.x && start.z === end.z && v.model.byId.get(empty).state === "empty" };
  })()`);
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
  assert.deepEqual(result.changed, [{ kind: "issue", state: "open", domain: "ui" }, "delegate", "refactor", true]);
  assert.equal(result.active, null);
  assert.deepEqual(result.pins, [["my.triage", false, []], ["team.investigate", false, []]]);
  assert.equal(result.count, 15);
});

cityTest("saving shared rules preserves existing resident assignments and personal priorities", async browser => {
  const { evaluate } = browser;
  await fixture(browser);
  const result = await evaluate(`(() => {
    board.setAssignments("ducky", [{ manifest:RepoTown.playbooks[0], priority:12 }]);
    assignBook("mona", "town.triage");
    v.editPlaybooks("town.triage");
    const clean = control("save").disabled;
    act("rules");
    input(find('[aria-label*="threshold"]'), 30);
    const staged = [control("save").disabled, board.entries()[0].manifest.contributes.at(-1).rule.when.abovePercent];
    act("save");
    const saved = board.entries()[0], closed = !v.editing();
    v.editPlaybooks("town.triage");
    act("disable");
    v.editPlaybooks("town.triage");
    act("rules");
    input(find('[aria-label*="threshold"]'), 35);
    act("save");
    const revised = board.entries()[0];
    return { clean, staged, closed, enabled:saved.enabled, developers:saved.developers,
      threshold:saved.manifest.contributes.at(-1).rule.when.abovePercent,
      afterDisable:[revised.enabled, revised.developers, revised.manifest.contributes.at(-1).rule.when.abovePercent] };
  })()`);
  const developers = [{ id:"ducky", priority:12 }, { id:"mona" }];
  assert.deepEqual(result, { clean:true, staged:[false, 25], closed:true, enabled:true,
    developers, threshold:30, afterDisable:[false, developers, 35] });
});

cityTest("residents sharing a doorway have independent crafting grids, priorities and previews", async browser => {
  const { evaluate, send } = browser;
  const escape = () => send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", windowsVirtualKeyCode: 27 });
  await fixture(browser);
  await clickMap(browser, "ducky");
  const ducky = await evaluate(`(() => {
    window.person = v.el.querySelector('[data-table=person]');
    window.block = id => person.querySelector('[data-inv="playbook:town.' + id + '"]');
    window.slot = i => person.querySelector('[data-slot="' + i + '"]');
    window.grid = () => [...person.querySelectorAll("[data-slot][data-block]")].map(e => e.dataset.block);
    window.shift = node => node.dispatchEvent(new MouseEvent("click", { bubbles:true, shiftKey:true }));
    window.bindings = () => board.entries().map(({manifest, developers}) => [manifest.id, developers]);
    block("triage").click(); slot(1).click();
    const dataTransfer = new DataTransfer();
    block("review").dispatchEvent(new DragEvent("dragstart", { bubbles:true, dataTransfer }));
    slot(3).dispatchEvent(new DragEvent("drop", { bubbles:true, cancelable:true, dataTransfer }));
    const placed = grid();
    person.querySelector("[data-tab=settings]").click();
    const priority = person.querySelector('[data-key="priority:town.triage"]'), apply = person.querySelector(".ccity-wf-save");
    priority.focus();
    input(priority, 101);
    const invalid = apply.disabled && person.querySelector("[role=alert]").innerText.includes("priority");
    input(priority, 60);
    const preview = person.querySelector("[data-preview]").innerText, focused = document.activeElement === priority;
    const before = board.save();
    apply.focus(); apply.click();
    return { who:v.editing(), placed, invalid, focused, preview, before, after:bindings(), applied:apply.disabled,
      enabled:v.model.byId.get("playbook:town.triage").state };
  })()`);
  assert.equal(ducky.who, "ducky");
  assert.deepEqual(ducky.placed, ["playbook:town.triage", "playbook:town.review"]);
  assert.ok(ducky.invalid && ducky.focused && ducky.applied);
  assert.match(ducky.preview, /investigate #/);
  assert.equal(ducky.before, null);
  assert.equal(ducky.enabled, "enabled");
  assert.deepEqual(ducky.after, [["town.review", [{ id:"ducky" }]], ["town.triage", [{ id:"ducky", priority:60 }]]]);
  await escape();
  assert.equal(await evaluate("v.editing()"), null);
  await clickMap(browser, "mona");
  assert.deepEqual(await evaluate("[v.editing(), grid()]"), ["mona", []]);
  await evaluate(`shift(block("triage")); person.querySelector(".ccity-wf-result").focus()`);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
  await escape();
  assert.deepEqual(await evaluate(`bindings()[1][1]`), [{ id: "ducky", priority: 60 }, { id: "mona" }]);
  await clickMap(browser, "ducky", { modifiers: 1 });
  assert.deepEqual(await evaluate(`[v.editing(), RepoTown.query("town","navigation").inspected]`), [null, "ducky"]);
  await evaluate(`v.closeInspector(); v.pickVital("people"); v.el.querySelector('.ccity-pick button[data-id="ducky"]').click();
    shift(block("triage")); block("repair").click()`);
  await escape();
  assert.deepEqual(await evaluate(`[v.editing(), grid()]`), ["ducky", ["playbook:town.review"]]);
  await escape();
  assert.deepEqual(await evaluate(`v.editPlaybooks("ducky"); grid()`), ducky.placed);
  assert.deepEqual(await evaluate(`shift(block("triage")); person.querySelector(".ccity-wf-save").click(); bindings()[1][1]`), [{ id: "mona" }]);
});

cityTest("delayed checkout tiles join the open inventory by ID without enrolling residents or replacing pinned rules", async ({ evaluate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 640, deviceScaleFactor: 1, mobile: false });
  const result = await evaluate(`(async () => {
    const box = document.body.appendChild(document.createElement("div"));
    box.style.cssText = "position:fixed;inset:0";
    const data = ${JSON.stringify(rows)};
    data.people.push({ id:"other", avatar:"ducky" }, { id:"robot", avatar:"copilot" });
    const view = options => RepoTown.view(box, data, { renderer:"none", active:false, ...options });
    const locked = [{ editor:false }, { playbooks:false }, { playlist:{} }].map(options => {
      const locked = view(options);
      try { return !locked.editPlaybooks() && !locked.model.entities.some(e => e.kind === "playbook"); }
      finally { locked.destroy(); }
    });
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
  })()`);
  assert.deepEqual(result, { fits:true, added:true, count:15, draft:"playbook:town.code", separate:true, robot:false, pinned:true,
    locked:[true, true, true], warning:true, assignmentHint:true, source:true, simulation:null });
});

cityTest("lessons opt into NPC crafting independently of workflows and locked residents keep working in the inspector", async ({ evaluate }) => {
  const result = await evaluate(`(async () => {
    const { createLevels, levels } = await import("./levels.js");
    const sample = levels.find(level => level.id === "pages-action");
    const data = { ...${JSON.stringify(rows)}, runs:sample.adds.runs };
    const config = { ...sample.config, data, game:{ ...sample.config.game, simulation:{ meetings:[] } } };
    const [author, lesson] = createLevels(["npcEditor", "editor"].map(id => ({
      ...sample, id, requires:[], inherits:undefined, config, features:["task", "merge", id]
    })));
    const box = document.body.appendChild(document.createElement("div"));
    let app = RepoTown.mount(box, { ...author.config, renderer:"none" });
    try {
      const unlocked = app.viewer;
      const edits = [unlocked.editActions("pages"), unlocked.editPlaybooks("mona"),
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
  })()`);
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
  const result = await evaluate(`(async () => {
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
  })()`);
  assert.deepEqual(result, { editing:null, removedControls:true, priority:12, developers:[], active:null, fits:true });
});

cityTest("picker saves playbook-only changes in IndexedDB and opens old towns fresh", async ({ evaluate }) => {
  const result = await evaluate(`(async () => {
    const box = document.body.appendChild(document.createElement("div"));
    const database = "test:playbooks", data = ${JSON.stringify(rows)};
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
  })()`);
  assert.deepEqual(result, { fresh: true, dormant:"playbook:my.triage", format: "repotown-city-save/2", book: "my.triage", owner: "ducky", claims: 1 });
});

cityTest("?config= seeds playbook assignments and the initial selection", async ({ navigate, evaluate }) => {
  const config = { data: rows, game: { seed: "triage", step: 1 / 72, simulation: { meetings: [] } },
    playbooks: [{ manifest: "town.review", developers: ["mona"] }], view: { select: "p3" } };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify(config))}`);
  assert.deepEqual(await evaluate(`(async () => {
    const v = town.viewer; await v.ui.ready;
    const save = v.world.playbooks.save();
    return [save.books.map(b => [b.manifest.id, b.enabled, b.developers.map(d => d.id)]), RepoTown.query("town", "navigation").selected];
  })()`), [[["town.review", true, ["mona"]]], "p3"]);
});

cityTest("?configz= loads the same scenario from compressed JSON", async ({ navigate, evaluate }) => {
  const config = { data: rows, game: { seed: "triage", step: 1 / 72, simulation: { meetings: [] } }, view: { select: "p3" } };
  const z = deflateRawSync(JSON.stringify(config)).toString("base64url");
  await navigate(`?cityTime&configz=${z}`);
  assert.equal(await evaluate(`(async () => {
    while (!window.town?.viewer) await new Promise(r => setTimeout(r, 20));
    await town.viewer.ui.ready; return RepoTown.query("town", "navigation").selected; })()`), "p3");
});

cityTest("briefed residents gather in the meeting room, which shows the schedule and who is at the table", async browser => {
  const { evaluate, navigate } = browser;
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data: rows, game: { seed: "triage", step: 1 / 72 } }))}`);
  await evaluate(`(async () => {
    window.v = town.viewer;
    await v.ui.ready;
    window.paint = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    v.world.playbooks.enable(RepoTown.playbooks[0], ["ducky", "mona"]);
    await paint();
  })()`);
  await clickMap(browser, "meeting:room");
  await evaluate(`v.inspect("meeting:room")`);
  const read = `(() => {
    const room = v.model.byId.get("meeting:room"), dialog = v.el.querySelector("dialog[open]");
    return { state: room.state, lots: v.world.npcs.map(n => n.lot), activity: dialog?.querySelector(".ccity-pb-activity").innerText };
  })()`;
  const idle = await evaluate(read);
  assert.equal(idle.state, "idle");
  assert.match(idle.activity, /Schedule\s+Weekdays 10:00, 20 min/);
  assert.match(idle.activity, /Now\s+Free/);
  const meeting = await evaluate(`(async () => { RepoTown.advanceTime("town", { game: 0.97 }); await paint(); return ${read}; })()`);
  assert.equal(meeting.state, "active");
  assert.deepEqual(meeting.lots, ["meeting:room", "meeting:room"]);
  assert.match(meeting.activity, /Now\s+Meeting until Mon 10:20/);
  assert.match(meeting.activity, /At the table\s+\S+, \S+/);
  const after = await evaluate(`(async () => { RepoTown.advanceTime("town", { game: 0.25 }); await paint(); return ${read}; })()`);
  assert.equal(after.state, "idle");
  assert.ok(!after.lots.includes("meeting:room"));
  assert.match(after.activity, /Now\s+Free/);
});
