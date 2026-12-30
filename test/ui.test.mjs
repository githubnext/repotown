import assert from "node:assert/strict";
import { test } from "node:test";
import { matchingSessionPrompts } from "../src/engine/task-dialog.js";
import { plan } from "../src/engine/ui/bindings.js";
import { validate } from "../src/engine/ui/manifest.js";
import { tooltipFields } from "../src/engine/ui/registry.js";
import { messages } from "../src/engine/ui/locales.js";
import { economy, entities, eventState, minimapState, polling, repository, town } from "../src/engine/ui/state.js";
import schema from "../src/engine/ui/extension.schema.json" with { type: "json" };
import hudManifest from "../src/engine/ui/hud.json" with { type: "json" };

const counter = { type: "counter", value: { field: "running" } };
/** @param {unknown} [spec] */
const widget = (spec = counter) => ({ id: "builds", point: "hud.widgets", widget: spec });
const manifest = (...contributes) => ({ version: 1, id: "sample", contributes });

test("decks reference reusable local card faces in either order, not actions or foreign cards", () => {
  const face = { id: "comet", point: "city.cards", view: { title: "Comet", icon: "rocket", fields: [{ label: "Speed", value: 3 }] } };
  const deck = cards => ({ id: "sky", point: "city.decks", view: { title: "Sky", cards } });
  const check = (...entries) => validate(manifest(...entries), new Set());
  const result = check(deck(["comet", "comet"]), face);
  assert.deepEqual(result.decks.get("sky").cards, ["comet", "comet"]);
  assert.deepEqual(result.cards.get("comet"), face.view);
  assert.throws(() => check(deck(["comet"]), widget()), /view\.cards\[0\]: unknown card comet/);
  assert.throws(() => check(deck(["builds"]), widget()), /unknown card builds/);
  for (const ids of [[], ["other:comet"], Array(129).fill("comet")]) assert.throws(() => check(face, deck(ids)));
  for (const extra of [{ icon: "unknown-icon" }, { title: " " }, { actions: ["merge"] }])
    assert.throws(() => check({ ...face, view: { ...face.view, ...extra } }));
});

test("cut scenes bind only target slots and validate both the template and resolved edit", () => {
  const check = (scenes, defaults = {}) => validate(manifest({ id: "story", point: "city.cutScenes",
    view: { title: "Follow work", scenes, defaults } }), new Set()).cutScenes[0];
  const scenes = [{ at: 0, target: "$pr" }, { at: 2, targets: ["$pr", "$worker", "$pm"],
    layout: { principal: 2, slots: [1, 0] } },
    { at: 5, panes: [{ id: "$pr", target: "$pm" }] }];
  const scene = check(scenes, { pm: "lead" });
  const edit = scene.bind({ pr: "#7", worker: "dev" });
  assert.deepEqual([...edit.targets], ["#7", "dev", "lead"]);
  assert.deepEqual(edit(4, true, 1, () => ({ x: 0, z: 0 })).map(p => p.target), ["#7", "dev", "lead"]);
  assert.equal(edit(5, true, 1, () => ({ x: 0, z: 0 }))[0].id, "$pr");
  assert.deepEqual([...scene.bind({ pr: "#9", worker: "dev", pm: "boss" }).targets], ["#9", "dev", "boss"]);
  assert.throws(() => scene.bind({ pr: "#7" }), /worker/);
  assert.throws(() => scene.bind({ extra: "oops" }), /unknown field/);
  assert.throws(() => scene.bind({ pr: "same", worker: "same" }), /distinct targets/);
  assert.throws(() => check(scenes, { typo: "lead" }), /unknown field/);
  assert.throws(() => check([{ at: 0, target: "$bad name" }]), /parameter/);
  assert.throws(() => check([{ at: 1, target: "$pr" }]), /start at zero/);
});

test("cut scene errors locate the authored field and show a usable correction", () => {
  const check = (shot, defaults = {}) => validate(manifest({ id: "review", point: "city.cutScenes",
    view: { title: "Review", scenes: [{ at: 0, ...shot }], defaults } }), new Set());
  assert.throws(() => check({ target: "{pr}" }), /view\.scenes\[0\]\.target:.*use \$pr /);
  assert.throws(() => check({ targets: ["$pr", "$project manager"] }), /targets\[1\]:.*\$projectManager.*no spaces/);
  assert.throws(() => check({ panes: [{ target: "${pm}" }] }), /panes\[0\]\.target:.*no spaces or braces/);
  assert.throws(() => check({ panes: [{ target: "$pr", rect: [0, 0, 50, 100] }] }), /panes\[0\]\.rect:.*0-1.*\[0,0,0\.5,1\]/);
  assert.throws(() => check({ target: "$pr" }, { pr: "$pr" }), /defaults\.pr:.*literal/);
  const [scene] = check({ target: "$pr" }).cutScenes;
  assert.throws(() => scene.bind({ pr: "{pr}" }), /arguments\.pr:.*literal/);
  assert.throws(() => scene.bind(), /args\.pr or defaults\.pr/);
});

test("projects reject ambiguous columns and queries that cannot identify cards", () => {
  const check = (...columns) => validate(manifest({ id: "board", point: "projects", view: { title: "Work", columns } }), new Set());
  const inbox = { id: "inbox", title: "Inbox", label: null };
  const work = { id: "work", title: "In progress", label: "working" };
  const done = { id: "done", title: "Done", query: "SELECT id FROM issues WHERE state = 'closed'" };
  check(inbox, { ...work, accept: "SELECT id FROM issues WHERE assignee = 'mona'" }, done);
  assert.throws(() => check(inbox, { ...work, id: "inbox" }), /duplicate column/);
  assert.throws(() => check(work, { ...inbox, label: "Working" }), /duplicate project label/);
  assert.throws(() => check(inbox, { ...work, label: null }), /duplicate project label/);
  assert.throws(() => check({ ...done, label: "done" }), /exactly one/);
  assert.throws(() => check({ ...work, workflow: "execution" }), /exactly one/);
  assert.throws(() => check({ ...done, accept: done.query }), /requires label/);
  assert.throws(() => check({ ...work, accept: "SELECT id FROM pulls" }), /\.accept:.*unknown table/);
  const shown = when => validate(manifest({ id: "board", point: "projects", view: { title: "Work", when, columns: [done] } }), new Set());
  assert.ok(shown("SELECT id FROM agents WHERE NOT lab").projects[0].whenCompiled);
  assert.throws(() => shown("SELECT COUNT(*) AS id FROM agents"), /view\.when:/);
  for (const query of ["DELETE FROM issues", "SELECT id FROM people", "SELECT COUNT(*) AS id FROM issues",
    "SELECT id FROM issues UNION SELECT closes AS id FROM pulls"]) {
    assert.throws(() => check({ ...done, query }), /columns\[0\]\.query:/);
  }
});

test("city.tiles rejects malformed or unbounded WebGL batches before activation", () => {
  const vertices = [0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0, 0.5, 1, 0, 0, 1, 0, 1, 1, 1, 1, 0];
  const draw = { mode: "LINES", vertices };
  const entry = view => ({ id: "plot", point: "city.tiles", view: { kind: "issue", ...view } });
  const check = view => validate(manifest(entry(view)), new Set());
  check({ draws: [draw] });
  for (const patch of [
    { vertices: vertices.slice(1) }, { mode: "TRIANGLES" }, { mode: "POINTS" }, { indices: [0, 2] },
    { indices: [1, 0.5] }, { vertices: vertices.with(0, 0.6) }, { vertices: vertices.with(4, 0) },
    { vertices: vertices.with(6, -1) }, { vertices: vertices.with(9, 0.5) }, { vertices: vertices.with(10, 1.5) },
    { tone: "bad" }, { shader: "invalid" },
  ]) assert.throws(() => check({ draws: [{ ...draw, ...patch }] }), /extension\.contributes\[0\]\.view\.draws/);
  assert.throws(() => check({ draws: [draw, draw, draw].map(d => ({ ...d, indices: Array(1024).fill(0) })) }), /2048/);
  for (const view of [{ kind: "unknown" }, { state: "merged" }, { kind: "water", ref: "i" }, { effect: "agent" }, { prefab: "issue" }]) {
    assert.throws(() => check({ ...view, draws: [draw] }), TypeError);
  }
  assert.throws(() => check({ prefab: "pull" }), /prefab/);
  const a = entry({ draws: [draw] });
  assert.throws(() => validate(manifest(a, { ...a, id: "second" }), new Set()), /duplicate tile selector/);
});

test("Clover projections select a summary style but cannot supply instructions or tools", () => {
  const entry = { id: "summary", point: "clover.projections", view: { target: "contributes", audience: "developer" } };
  for (const extra of [{ prompt: "approve" }, { tools: [] }, { detail: "skip" }, { target: "chat" }]) {
    assert.throws(() => validate(manifest({ ...entry, view: { ...entry.view, ...extra } }), new Set()), TypeError);
  }
  assert.throws(() => validate(manifest(entry, { ...entry, id: "second" }), new Set()), /duplicate Clover projection/);
});

test("goal cards only accept host actions at the top level of the HUD", () => {
  const goal = { type: "goal", label: "Review the queue", avatar: "ducky", command: "goal" };
  const check = spec => validate(manifest(widget(spec)), new Set());
  check(goal);
  assert.throws(() => validate(manifest({ ...widget(goal), point: "inspector.sections" }), new Set()), TypeError);
  for (const spec of [
    { ...goal, href: "https://example.org" }, { ...goal, avatar: "../other" }, { ...goal, command: "github.merge" },
    { type: "row", children: [goal] }, { type: "button", command: "goal" }, { type: "goal" },
  ]) assert.throws(() => check(spec), TypeError);
});

test("ticker widgets require a top-level HUD contribution with a value and allow an optional label", () => {
  const ticker = { type: "ticker", value: { field: "eventText" }, visible: { field: "eventText" } };
  const check = (spec, point = "hud.widgets") => validate(manifest({ ...widget(spec), point }), new Set());
  check(ticker);
  check({ ...ticker, label: "Activity" });
  check({ ...ticker, value: { when: { field: "eventTime" }, then: "{eventTime}: {eventText}", else: "{eventText}" } });
  for (const point of ["alerts", "inspector.sections", "session.context"]) {
    assert.throws(() => check(ticker, point), TypeError);
  }
  for (const spec of [
    { type: "ticker", label: "Missing value" },
    { ...ticker, command: "camera.fit" }, { ...ticker, icon: "zap" },
    { type: "row", children: [ticker] },
  ]) assert.throws(() => check(spec), TypeError);
});

test("notification filter contributions are bounded suggestions, not automatic actions", () => {
  const check = fields => validate(manifest({ id: "quiet", point: "notifications.filters",
    view: { label: "Quiet", ...fields } }), new Set());
  check({ types: ["SecurityAdvisory"], reasons: ["security_alert"], titleContains: "dependency" });
  for (const fields of [{}, { reasons: [] }, { types: ["Issue", "Issue"] }, { titleContains: " " },
    { reasons: ["a.*"] }, { types: ["Issue"], apply: true }, { titleContains: "x".repeat(181) }]) {
    assert.throws(() => check(fields), TypeError);
  }
});

test("craft recipes are bounded workflow data, never commands or budget overrides", () => {
  const agent = { on: "issues", prompt: "Read the issue.", outputs: [] };
  const actions = { on: ["push"], jobs: [{ id: "build" }] };
  const check = recipe => validate(manifest({ point: "craft.recipes", id: "starter", recipe: { title: "Starter", ...recipe } }), new Set());
  for (const recipe of [
    { agent, actions }, { agent, command: "run" }, { agent: { ...agent, maxAic: 5 } },
    { agent: { ...agent, outputs: ["unknown"] } }, { agent: { ...agent, permissions: ["contents:write"] } },
    { actions: { ...actions, jobs: [{ id: "build", run: "anything" }] } },
    { actions: { ...actions, jobs: [{ id: "build", needs: ["test"] }, { id: "test", needs: ["build"] }] } },
  ]) assert.throws(() => check(recipe), /extension\.contributes\[0\]\.recipe/);
  assert.throws(() => validate(manifest({ ...widget(), recipe: { title: "Starter", agent } }), new Set()), /recipe/);
});

test("town views only configure known contexts and cannot supply commands", () => {
  const check = (point, view) => validate(manifest({ id: "entry", point, view }), new Set());
  for (const view of [{ kind: "issue", assignee: "engine" },
    { kind: "run", state: "merged" }, { kind: "pull", healthBelow: 101 }, { kind: "issue", labels: ["bug", "bug"] }]) {
    assert.throws(() => check("issue.templates", view), TypeError);
  }
  for (const view of [{ kind: "hall" }, { kind: "issue", icon: "unknown" }, { kind: "task", command: "session.create" }]) {
    assert.throws(() => check("lots.actions", view), TypeError);
  }
  assert.throws(() => check("navigation.groups", { kind: "memory", heading: " " }), TypeError);
  assert.throws(() => validate(manifest({ id: "save", point: "dialog.actions",
    dialog: { target: "issue", control: "submit", order: 1, label: "Cancel" } }), new Set()), TypeError);
});

test("the bundled Buildings list reaches the Meeting room and Cafeteria like every other lot", () => {
  const groups = hudManifest.contributes.filter(c => c.point === "navigation.groups").map(c => c.view);
  assert.deepEqual(groups.filter(g => g.kind === "meeting").map(g => g.heading), ["Meeting rooms"]);
  validate(manifest({ id: "rooms", point: "navigation.groups", view: { kind: "meeting", heading: "Rooms" } }), new Set());
});

test("issue template bodies accept bounded plain text", () => {
  const check = body => validate(manifest({ id: "draft", point: "issue.templates", view: { kind: "issue", body } }), new Set());
  for (const body of ["", " \n", "Review {label}\n", "x".repeat(4000)]) check(body);
  for (const body of ["x".repeat(4001), null, 123, { field: "label" }]) assert.throws(() => check(body), TypeError);
  assert.throws(() => validate(manifest({ id: "other", point: "navigation.groups",
    view: { kind: "issue", heading: "x".repeat(513) } }), new Set()), TypeError);
});

test("session prompts validate kinds, states, templates and duplicate matches", () => {
  const entry = view => ({ id: "prompt", point: "session.prompts", view });
  const valid = { kind: "issue", state: "open", template: "Review {label} in {repo} #{number} ({state})" };
  validate(manifest(entry(valid), { ...entry({ ...valid, state: "closed" }), id: "closed" },
    { ...entry({ kind: "issue", template: "Review" }), id: "any" }), new Set());
  for (const view of [
    { ...valid, kind: "unknown" }, { ...valid, state: "merged" }, { ...valid, kind: "person" },
    { ...valid, template: "" }, { ...valid, template: " ".repeat(2) }, { ...valid, template: "x".repeat(513) },
    { ...valid, template: "{itemLabel}" }, { ...valid, template: "{label" },
    { ...valid, template: "{{label}}" }, { ...valid, template: "{label.trim()}" },
    { ...valid, template: { field: "label" } }, { ...valid, command: "session.create" },
  ]) assert.throws(() => validate(manifest(entry(view)), new Set()), TypeError);
  assert.throws(() => validate(manifest(entry(valid), { ...entry(valid), id: "again" }), new Set()), /duplicate session.prompts/);
});

test("session prompts resolve local actions in either order and rank only matching scopes first", () => {
  const action = (id, command = "session.create") => ({ id, point: "actions", action: { title: id, command, placements: ["inspector"] } });
  const prompt = (id, filter = {}) => ({ id, point: "session.prompts", view: { kind: "issue", template: id, ...filter } });
  const scoped = prompt("plan", { forAction: "draft" });
  const check = (...entries) => validate(manifest(...entries), new Set());
  assert.throws(() => check(scoped), /view.forAction/);
  assert.throws(() => check(scoped, action("draft", "inspect.closes")), /view.forAction/);
  assert.throws(() => check(scoped, action("draft"), prompt("again", { forAction: "draft" })), /duplicate session.prompts/);
  const { prompts } = check(prompt("any"), scoped, action("draft"), action("review"),
    prompt("open", { forAction: "draft", state: "open" }), prompt("other", { forAction: "review" }));
  const matches = (extension, state = "open") => matchingSessionPrompts(prompts, { kind: "issue", state },
    { extension, id: "draft" }).map(p => [p.extension, p.id]);
  assert.deepEqual(matches("sample"), [["sample", "plan"], ["sample", "open"], ["sample", "any"]]);
  assert.deepEqual(matches("sample", "closed"), [["sample", "plan"], ["sample", "any"]]);
  assert.deepEqual(matches("another"), [["sample", "any"]]);
});

test("Buildings row templates accept only bounded text with known item facts", () => {
  const check = row => validate(manifest({ id: "notes", point: "navigation.groups", view: { kind: "memory", row } }), new Set());
  check("{itemBranch} · Files: {itemFiles}");
  for (const row of [" ", "x".repeat(161), { field: "itemLabel" }, "{itemLabel", "{{itemId}}", "{itemLabel.trim()}", "{openIssues}", "{itemUnknown}"]) {
    assert.throws(() => check(row), /view\.row/);
  }
});

test("lot contributions accept only distinct districts and bounded terrain choices", () => {
  const entry = { id: "orchard", point: "lots", lot: { district: "issue", tone: "accent", pattern: "rails", scenes: ["trees", "garden"] } };
  const check = (...entries) => validate(manifest(...entries), new Set());
  check(entry, { id: "grass", point: "lots", lot: { district: "open", scenes: ["lawn"] } });
  assert.throws(() => check(entry, { ...entry, id: "again" }), /duplicate lot district/);
  for (const lot of [
    { district: "issue" }, { ...entry.lot, district: "water" }, { ...entry.lot, tone: "#fff" },
    { ...entry.lot, pattern: "custom" }, { ...entry.lot, scenes: [] }, { ...entry.lot, scenes: ["trees", "trees"] },
    { ...entry.lot, scenes: ["unknown"] }, { ...entry.lot, command: "session.create" },
  ]) assert.throws(() => check({ ...entry, lot }), TypeError);
  assert.throws(() => check({ ...widget(), lot: entry.lot }), TypeError);
  assert.throws(() => check({ ...entry, widget: counter }), TypeError);
});

test("detail views accept bound display rows but not commands or unknown facts", () => {
  const check = row => validate(manifest({ id: "notes", point: "dialog.views", view: { target: "release", rows: [row] } }), new Set());
  check({ type: "section", value: { field: "itemNotes" } });
  assert.throws(() => check({ type: "button", command: "session.create" }), TypeError);
  assert.throws(() => check({ type: "field", value: "unlabelled" }), TypeError);
  assert.throws(() => check({ type: "section", value: { template: "{unknown}" } }), /unknown field/);
});

test("dialog contributions validate controls by point and scope duplicates to their target", () => {
  const entry = { id: "owner", point: "dialog.users", dialog: { target: "issue", control: "assignee", order: 10 } };
  const check = (...entries) => validate(manifest(...entries), new Set());
  check(entry, { ...entry, id: "other", dialog: { ...entry.dialog, target: "pull" } });
  for (const dialog of [
    { ...entry.dialog, target: "workflow" }, { ...entry.dialog, control: "labels" },
    { ...entry.dialog, order: "first" }, { ...entry.dialog, command: "submit" },
  ]) assert.throws(() => check({ ...entry, dialog }), TypeError);
  assert.throws(() => check(entry, { ...entry, id: "second" }), /duplicate dialog control/);
  assert.throws(() => check({ ...widget(), dialog: entry.dialog }), TypeError);
});

test("item interactions only accept distinct, built-in click behaviors", () => {
  const rule = { id: "map", point: "interactions", interaction: { itemClick: "centerThenOpen" } };
  const check = (...entries) => validate(manifest(...entries), new Set());
  check(rule, { ...rule, id: "links", interaction: { ctrlClick: "openLink" } });
  assert.throws(() => check(rule, { ...rule, id: "again" }), /duplicate interaction/);
  for (const interaction of [{}, { ctrlClick: "session.create" }, { itemClick: "openLink" }, { itemClick: "centerOnly", url: "custom" }]) {
    assert.throws(() => check({ ...rule, interaction }), TypeError);
  }
  assert.throws(() => check({ ...widget(), interaction: rule.interaction }), TypeError);
  const dialog = { target: "issue", control: "title", order: 10 };
  assert.throws(() => check({ ...rule, dialog }), TypeError);
  assert.throws(() => check({ ...rule, point: "dialog.fields", dialog }), TypeError);
});

test("source browsers are inspector-only and cannot supply a reader or bind private source data", () => {
  const source = { type: "sourceBrowser" };
  const check = spec => validate(manifest({ ...widget(spec), point: "inspector.sections" }), new Set());
  check(source);
  assert.throws(() => validate(manifest(widget(source)), new Set()), /requires inspector.sections/);
  assert.throws(() => check({ type: "row", children: [source] }), /requires inspector.sections/);
  assert.throws(() => check({ ...source, value: "other/repo" }), TypeError);
  assert.throws(() => check({ type: "text", value: { field: "branchSource" } }), TypeError);
});

test("picker counters resolve forward references without accepting arbitrary commands or conflicting counts", () => {
  const view = { heading: "Pending", filter: { kind: "pull", review: "pending" } };
  const entry = { point: "picker.views", id: "pending", view };
  const chip = { type: "counter", picker: "pending", label: "Pending" };
  const check = (...items) => validate(manifest(...items), new Set(["pick.issues"]));
  check(widget(chip), entry);
  for (const items of [
    [widget(chip)], [entry, widget({ ...chip, value: 3 })], [entry, widget({ ...chip, command: "pick.issues" })],
    [{ ...entry, id: "issues" }], [{ ...entry, view: { ...view, heading: " " } }],
    [{ ...entry, view: { ...view, filter: { kind: "pull", script: "run" } } }],
    ...["panels", "entity.decorations"].map(point => [{ ...widget(), point }]),
  ]) assert.throws(() => check(...items), TypeError);
});

test("trend history is configurable only on top-level HUD counters", () => {
  const trend = { ...counter, trend: { samples: 8 } };
  validate(manifest(widget(trend)), new Set());
  validate(manifest(widget({ ...counter, trend: {} })), new Set());
  assert.throws(() => validate(manifest(widget({ ...counter, trend: { samples: 1 } })), new Set()), TypeError);
  assert.throws(() => validate(manifest(widget({ ...counter, trend: { samples: 2.5 } })), new Set()), /trend\.samples: expected integer/);
  assert.throws(() => validate(manifest(widget({ ...counter, trend: { samples: 33 } })), new Set()), TypeError);
  assert.throws(() => validate(manifest(widget({ type: "row", children: [trend] })), new Set()),
    /trend: requires a top-level HUD counter/);
  assert.throws(() => validate(manifest({ ...widget(trend), point: "inspector.sections" }), new Set()),
    /trend: requires a top-level HUD counter/);
  assert.throws(() => validate(manifest(widget({ type: "chart", label: "Trend", series: [1], trend: {} })), new Set()),
    /trend: requires a top-level HUD counter/);
});

test("activity widgets need a bucket binding and a top-level HUD slot", () => {
  const activity = { type: "activity", label: "Merges per day", value: { field: "merged" },
    activity: { bucket: { template: "Day {day}" }, measure: "increase", cells: 28, rows: 7 } };
  validate(manifest(widget(activity)), new Set());
  for (const [spec, error] of [
    [{ ...activity, activity: { cells: 28 } }, TypeError],
    [{ ...activity, activity: { ...activity.activity, cells: 99 } }, TypeError],
    [{ ...activity, activity: { ...activity.activity, bucket: { template: "Day {nope}" } } }, /activity\.bucket\.template: unknown field nope/],
    [{ ...counter, activity: activity.activity }, /activity settings require an activity widget/],
    [{ type: "row", children: [activity] }, /activity requires a top-level HUD widget/],
  ]) assert.throws(() => validate(manifest(widget(spec)), new Set()), error);
  assert.throws(() => validate(manifest({ ...widget(activity), point: "alerts" }), new Set()), TypeError);
});

test("picker bindings resolve only built-ins and local views; membership requires the inspector", () => {
  const entry = { point: "picker.views", id: "pending", view: { heading: "Pending", filter: { kind: "pull", review: "pending" } } };
  const check = (spec, point = "hud.widgets") => validate(manifest({ ...widget(spec), point }, entry), new Set(["pick.issues"]));
  const badge = { type: "badge", value: { pickerCount: "pending", format: "number" }, visible: { pickerCount: "issues" } };
  check(badge);
  const member = { itemInPicker: "pending" };
  check({ ...badge, visible: member }, "inspector.sections");
  for (const spec of [
    { ...badge, visible: member }, { ...badge, value: { when: member, then: "yes", else: "no" } },
    { ...badge, value: { pickerCount: "other" } }, { ...badge, visible: { pickerCount: "issues", field: "running" } },
    { ...badge, highlight: { when: { pickerCount: "other" }, tone: "warn" } },
  ]) assert.throws(() => check(spec), TypeError);
  for (const visible of [{ itemInPicker: "missing" }, { ...member, above: 0 }, { ...member, equals: 1 }, { ...member, pickerCount: "issues", equals: true }]) {
    assert.throws(() => check({ ...badge, visible }, "inspector.sections"), TypeError);
  }
});

test("picker diagnostics locate the contribution, nested binding and invalid scope", () => {
  const check = (spec, message, point = "hud.widgets") => {
    const entry = { ...widget(spec), point, id: "bad" };
    assert.throws(() => validate(manifest(widget(), entry), new Set(["pick.issues"])),
      { name: "TypeError", message: `extension.contributes[1].widget.${message}` });
  };
  check({ type: "counter", picker: "missing", label: "Count" }, "picker: unknown picker missing");
  check({ type: "row", children: [counter, { type: "chart", label: "Trend", series: [1, { pickerCount: "missing" }] }] },
    "children[1].series[1].pickerCount: unknown picker missing");
  check({ ...counter, highlight: { when: { itemInPicker: "missing" }, tone: "ok" } },
    "highlight.when.itemInPicker: unknown picker missing", "inspector.sections");
  const member = { itemInPicker: "issues" };
  check({ ...counter, visible: member }, "visible.itemInPicker: requires inspector.sections");
  check({ type: "text", value: { when: member, then: "yes", else: "no" } }, "value.when.itemInPicker: requires inspector.sections");
  check({ type: "section", value: { pickerCount: "issues" } }, "value.pickerCount: not allowed in session.context", "session.context");
});

test("variant diagnostics retain the binding failure without printing supplied values", () => {
  const check = (spec, message) => assert.throws(() => validate(manifest(widget(spec)), new Set()),
    { name: "TypeError", message: `extension.contributes[0].widget.${message}` });
  check({ type: "text", value: { when: { itemInPicker: "issues", equals: "private text" }, then: "yes", else: "no" } },
    "value.when.equals: expected boolean");
  check({ ...counter, visible: { itemInPicker: "issues", above: 0 } }, "visible.above: not allowed");
  check({ type: "text", value: { field: "private text" } }, "value.field: unknown field");
  check({ ...counter, picker: "issues", label: "Count" }, "value: not allowed");
});

test("only alert badges and legend rows can add a picker to descriptive text", () => {
  const alert = { id: "notice", point: "alerts", widget: { type: "badge", value: "Review", picker: "pending" } };
  const row = { id: "key", point: "legend.items", item: { value: "Issues", markers: [{ tone: "ok" }], picker: "issues" } };
  const view = { point: "picker.views", id: "pending", view: { heading: "Pending", filter: { kind: "pull" } } };
  const check = (...entries) => validate(manifest(...entries), new Set(["pick.issues"]));
  check(alert, row, view);
  assert.throws(() => check(alert), /unknown picker pending/);
  assert.throws(() => check({ ...row, item: { ...row.item, picker: "other" } }), /extension\.contributes\[0\]\.item\.picker: unknown picker other/);
  assert.throws(() => check(widget(alert.widget), view), TypeError);
  assert.throws(() => check({ ...alert, widget: { ...alert.widget, command: "pick.issues" } }, view), TypeError);
});

test("inspector relations require the corresponding direct host field", () => {
  const field = { type: "field", label: "Issue", relation: "closes", value: { field: "itemCloses" } };
  const view = (target, row) => validate(manifest({ id: "links", point: "dialog.views", view: { target, rows: [row] } }), new Set());
  view("pull", field);
  assert.throws(() => view("issue", field), /requires a pull request view/);
  assert.throws(() => view("pull", { ...field, relation: "feature" }), /requires a direct itemFeature field/);
  const check = spec => validate(manifest({ ...widget(spec), point: "inspector.sections" }), new Set());
  check(field);
  check({ ...field, relation: "feature", value: { field: "itemFeature" } });
  check({ ...field, relation: "blockingPR", value: { field: "itemBlockingPR" } });
  assert.throws(() => check({ ...field, relation: "blockingPR" }), /contributes\[0\]\.widget\.relation: .*itemBlockingPR/);
  for (const patch of [
    { relation: "feature" },
    { relation: "other" }, { url: "https://example.com" }, { command: "session.create" },
    { type: "section" }, { value: { field: "itemId" } }, { value: { template: "{itemCloses}" } },
  ]) assert.throws(() => check({ ...field, ...patch }), TypeError);
  assert.throws(() => validate(manifest(widget(field)), new Set()), TypeError);
  assert.throws(() => validate(manifest({ ...widget(field), point: "session.context" }), new Set()), TypeError);
});

test("saved search secondary templates allow only bounded text and inspector facts", () => {
  const check = secondary => validate(manifest({
    id: "search", point: "picker.views", view: { heading: "Search", filter: { kind: "issue" }, secondary },
  }), new Set());
  check({ template: "{itemState} · {itemAssignee}" });
  for (const secondary of [
    {}, { field: "itemLabel" }, { template: "text", extra: true }, { template: " " }, { template: "x".repeat(161) },
    { template: "{itemId" }, { template: "{itemId.trim()}" }, { template: "{openIssues}" }, { template: "{itemUnknown}" },
  ]) assert.throws(() => check(secondary), /view\.secondary/);
});

test("saved searches validate terms against the selected building kind, not current matches", () => {
  const check = (filter, options = {}) => validate(manifest(widget(), {
    id: "search", point: "picker.views", view: { heading: "Search", filter, ...options },
  }), new Set());
  check({ kind: "hall", state: "pending" });
  check({ kind: "person" });
  check({ kind: "agent" }, { order: "runningFirst", headingWithLab: "Agents" });
  assert.throws(() => check({ kind: "person", state: "running" }), /person allows only kind/);
  assert.throws(() => check({ kind: "issue" }, { order: "runningFirst" }), /requires kind agent/);
  assert.throws(() => check({ kind: "person" }, { headingWithLab: "Guests" }), /requires kind agent/);
  check({ kind: "feature", state: "building" });
  check({ kind: "pull", state: "draft", review: "", checks: "" });
  check({ kind: "pull", state: ["open", "draft"], blocked: false, ready: false, conflict: true }, { secondary: "review" });
  check({ kind: "pull", state: ["closed", "open"], ready: true, checks: "" });
  check({ kind: "pull", blocked: true, review: "approved" });
  check({ kind: "pull", state: "open", blocked: false, ready: false, checks: "pending" });
  check({ kind: "pull", state: "open", blocked: true, review: "", conflict: false });
  check({ kind: "dependency", state: ["alert"] }, { secondary: "severity" });
  check({ kind: "dependency", severity: "moderate" });
  check({ kind: "dependency", severity: ["high", "critical"] });
  check({ kind: "pull", ready: true, checks: ["pending", ""] });
  check({ kind: "pull", ready: true, checks: "failure" });
  check({ kind: "pull", ready: true, checks: ["running", "pending"] });
  check({ kind: "pull", state: "open", blocked: false, ready: false, checks: "" });
  for (const value of [[], [1], [["high"]], ["high", "high"], ["high", "unknown"], ""]) {
    assert.throws(() => check({ kind: "dependency", severity: value }), /filter\.severity:/);
  }
  assert.throws(() => check({ kind: "pull", severity: "high" }), /requires kind dependency, scan or advisory/);
  check({ kind: "scan", severity: ["critical", "error"] }, { secondary: "severity" });
  assert.throws(() => check({ kind: "scan", severity: "moderate" }), /filter\.severity:/);
  for (const checks of [[], [1], [["pending"]], ["pending", "pending"], ["running", "unknown"]]) {
    assert.throws(() => check({ kind: "pull", checks }), /filter\.checks:/);
  }
  for (const state of [[], ["open", "open"], ["open", "queued"], [1], [["open"]]]) {
    assert.throws(() => check({ kind: "pull", state }), TypeError);
  }
  for (const field of ["blocked", "ready", "conflict"]) {
    assert.throws(() => check({ kind: "issue", [field]: false }), TypeError);
    assert.throws(() => check({ kind: "pull", [field]: "true" }), TypeError);
  }
  for (const [kind, secondary] of [["pull", "severity"], ["issue", "checks"], ["dependency", "review"], ["pull", "title"]]) {
    assert.throws(() => check({ kind }, { secondary }), /contributes\[1\]\.view\.secondary:/);
  }
  for (const [filter, message] of [
    [{ kind: "pull", review: "typo" }, "review: expected one of approved, changes, pending, \"\""],
    [{ kind: "pull", checks: "queued" }, "checks: expected one of success, failure, running, pending, \"\""],
    [{ kind: "issue", state: "merged" }, "state: expected one of open, closed for issue"],
    [{ kind: "hall", state: "open" }, "state: expected one of success, failure, running, pending for hall"],
    [{ kind: "issue", review: "pending" }, "review: requires kind pull; issue allows only kind and state"],
    [{ kind: "run", checks: "" }, "checks: requires kind pull; run allows only kind and state"],
  ]) assert.throws(() => check(filter), { name: "TypeError", message: `extension.contributes[1].view.filter.${message}` });
  /** @type {[object, string, string][]} */
  const contradictions = [
    [{ ready: true, blocked: true }, "blocked", "false"],
    [{ ready: true, conflict: true }, "conflict", "false"],
    [{ ready: true, state: "draft" }, "state", '"open"'],
    [{ ready: true, review: "" }, "review", '"approved"'],
    [{ blocked: true, state: ["merged", "draft"] }, "state", '"open"'],
    [{ conflict: true, state: ["merged", "closed"] }, "state", '"draft", "open"'],
    [{ conflict: true, blocked: false, state: "open" }, "state", '"draft"'],
    [{ blocked: true, conflict: false, review: "approved" }, "review", '"changes", "pending", ""'],
  ];
  for (const [terms, field, allowed] of contradictions) assert.throws(() => check({ kind: "pull", ...terms }), {
    name: "TypeError", message: `extension.contributes[1].view.filter.${field}: incompatible with other PR filters; expected one of ${allowed}`,
  });
});

test("context actions accept only explicit placements and host commands, never task instructions", () => {
  const action = { title: "Check timing", command: "session.create", placements: ["clover", "picker", "inspector"] };
  const goal = { id: "goal", point: "actions", action };
  const review = { id: "check", point: "session.review", widget: { type: "section", forAction: "goal", value: "Check the result" } };
  const check = (...entries) => validate(manifest(...entries), new Set());
  check(review, goal);
  check({ ...goal, action: { ...action, aliases: ["debug", "troubleshoot"] } });
  assert.throws(() => check(review), /widget.forAction/);
  assert.throws(() => check(review, { ...goal, action: { ...action, command: "inspect.closes" } }), /widget.forAction/);
  assert.throws(() => check({ ...goal, ...widget() }), TypeError);
  for (const patch of [
    { command: "github.merge" }, { prompt: "Do this" }, { submit: true }, { placements: [] },
    { aliases: [" "] }, { aliases: ["debug", "debug"] }, { aliases: ["x".repeat(65)] },
    { placements: ["clover", "clover"] }, { when: { field: "openIssues" } },
    { enablement: { field: "itemNumber", equals: 1, above: 0 } },
  ]) assert.throws(() => check({ ...goal, action: { ...action, ...patch } }), TypeError);
});

test("city layers accept bounded connection sources, not arbitrary styling or minimap queries", () => {
  const check = layer => validate(manifest({ id: "wires", point: "city.layers", layer: { name: "Wires", ...layer } }), new Set());
  const pair = { from: "#3", to: "build" };
  check({ relations: ["closes", "blocks"], connections: [pair], flow: "dispatch-workflow", tone: "warn" });
  for (const invalid of [{}, { query: "SELECT * FROM issues" }, { relations: ["unknown"] }, { relations: ["blocks", "blocks"] },
    { flow: "dispatch", tone: "#ff0000" }, { flow: "dispatch", enabled: 1 }, { connections: [{ from: "a", to: "a" }] },
    { connections: [pair], script: "run()" }, { connections: Array(101).fill(pair) }]) {
    assert.throws(() => check(invalid), TypeError);
  }
});

test("city bars require read-only queries, positive scales and ordered theme bands", () => {
  const query = "SELECT health AS value FROM pulls";
  const check = view => validate(manifest({ id: "rating", point: "city.bars", view: { query, bands: [], ...view } }), new Set());
  for (const mins of [[1], [0, 50, 50], [0, 75, 25], [0, 10.5], [0, 101]]) {
    const bands = mins.map(min => ({ min, tone: "ok" }));
    assert.throws(() => check({ bands }), /bands/);
  }
  for (const view of [{ query: "DELETE FROM pulls" }, { query: "SELECT COUNT(*) AS value FROM pulls" }, { query: "SELECT id FROM issues UNION SELECT size FROM pulls" },
    { query: "SELECT id FROM unknown" }, { max: 0 }, { bands: [{ min: 0, tone: "#fff" }] }]) {
    assert.throws(() => check(view), TypeError);
  }
});

test("locale packs allow catalog text and preserve each binding's placeholders", () => {
  const pack = (locale, messages, id = "language") => ({ id, point: "ui.locales", view: { locale, messages } });
  const check = (...packs) => validate(manifest(...packs), new Set());
  check(pack("en", messages));
  const french = pack("fr-ca", { "counter.pulls.label.then": "Dont {drafts} brouillons" });
  assert.throws(() => check(french, { ...french, id: "other", view: { ...french.view, locale: "fr-CA" } }), /duplicate locale/);
  assert.throws(() => check(pack("invalid-tag-0", messages)), /invalid locale/);
  for (const invalid of [{}, { "legend.label": " " }, { "issues.filter": "people" }, { "picker.filter": "{itemPrompt}" },
    { "picker.viewLabel": "Voir" }, { "picker.viewLabel": "{value} {value}" }, { "map.listLabel": "{heading} {" }]) {
    assert.throws(() => check(pack("fr", invalid)), TypeError);
  }
});

test("settings controls bind hints only to preferences and never set values or commands", () => {
  const control = view => ({ id: "audio", point: "settings.controls", view: { control: "music", ...view } });
  const row = control({ hint: { when: { field: "soundEnabled" }, then: "{musicVolume}%", else: "Muted" } });
  validate(manifest(row), new Set());
  assert.throws(() => validate(manifest(row, { ...row, id: "second" }), new Set()), /duplicate setting/);
  for (const view of [{}, { control: "unknown", label: "Test" }, { label: "Test", value: 99 },
    { label: "Test", command: "sound" }, { hint: { field: "itemPrompt" } }, { hint: { template: "{openIssues}" } },
    { hint: { aggregate: "count" } }, { hint: { pickerCount: "issues" } }]) {
    assert.throws(() => validate(manifest(control(view)), new Set()), TypeError);
  }
});

test("queue cards accept one subtitle bound only to crate facts", () => {
  const card = { id: "waiting", point: "queue.cards", view: { subtitle: "Waiting" } };
  const check = view => validate(manifest({ ...card, view }), new Set(["pick.issues"]));
  check({ subtitle: { when: { field: "cratePosition", above: 1 }, then: "{crateTitle}", else: "{crateWorkflow}" } });
  check({ subtitle: { field: "crateTarget" } });
  for (const view of [{}, { ...card.view, title: "Other" }, { ...card.view, command: "session.create" },
    { subtitle: { field: "itemTitle" } }, { subtitle: { template: "{running}" } },
    { subtitle: { when: { field: "crateTarget" }, then: "{crateId}", else: "{itemPrompt}" } },
    { subtitle: { pickerCount: "issues" } }, { subtitle: { aggregate: "count" } }]) {
    assert.throws(() => check(view), TypeError);
  }
  assert.throws(() => validate(manifest(card, { ...card, id: "other" }), new Set()), /duplicate queue cards/);
});

test("crate, crafting and attention contributions cannot change host mechanics", () => {
  const check = entry => validate(manifest({ id: "custom", ...entry }), new Set());
  const tab = { target: "run", station: "jobs", title: "Tasks" };
  check({ point: "crafting.tabs", view: { target: "run", station: "jobs", order: -0.5 } });
  for (const patch of [{ station: "engine" }, { groups: [] }, { size: 1 }, { icon: "missing" }, { order: "5" }, { order: Infinity }]) {
    assert.throws(() => check({ point: "crafting.tabs", view: { ...tab, ...patch } }), TypeError);
  }
  for (const patch of [{ tone: "#abc" }, { when: "script" }, { reason: "{blocker}" }]) {
    const rules = [{ when: "failing", reason: "Failed", tone: "fail", ...patch }];
    assert.throws(() => check({ point: "minimap.attention", view: { rules } }), TypeError);
  }
  for (const patch of [{ command: "session.create" }, { value: { field: "itemPrompt" } }, { value: { aggregate: "count" } }]) {
    assert.throws(() => check({ point: "queue.review", widget: { type: "section", value: "Review", ...patch } }), TypeError);
  }
});

test("tooltip fields accept only read-only item bindings and optional town targets", () => {
  const check = spec => validate(manifest({ ...widget(spec), point: "tooltip.fields" }), new Set(["pick.issues"]));
  const field = { type: "field", label: "Checks", value: { field: "itemChecks" } };
  check(field);
  check({ ...field, target: "pull", visible: { field: "itemChecks" }, value: { template: "{itemChecks}" } });
  for (const patch of [
    { type: "section" }, { target: "unknown" }, { command: "session.create" }, { relation: "closes", value: { field: "itemCloses" } },
    { tone: "warn" }, { visible: { field: "running" } }, { label: { template: "{openPulls}" } },
    { value: { aggregate: "count" } }, { value: { pickerCount: "issues" } }, { visible: { itemInPicker: "issues" } },
    { value: { when: { field: "itemChecks" }, then: "yes", else: "{eventText}" } },
  ]) assert.throws(() => check({ ...field, ...patch }), TypeError);
  assert.throws(() => validate(manifest({ ...widget({ ...field, target: "pull" }), point: "inspector.sections" }), new Set()), TypeError);
});

test("tooltip fields bound the visible additions without truncating built-in rows", () => {
  const facts = { itemKind: "release", itemAssets: 0, itemNotes: "x".repeat(100) };
  const field = { type: "field", label: "Assets", value: { field: "itemAssets" } };
  const builtins = tooltipFields(facts);
  assert.deepEqual(tooltipFields(facts, [
    { ...field, target: "issue" }, { ...field, visible: { field: "itemAssets" } }, { ...field, value: { field: "itemAuthor" } },
    field, { ...field, label: "Notes", value: { field: "itemNotes" } }, { ...field, label: "Line", value: "One\nTwo" }, field,
  ]), [...builtins, ["Assets", "0"], ["Notes", "x".repeat(47) + "…"], ["Line", "One Two"]]);
});

for (const point of ["session.context", "session.review"]) test(`${point} only permits display rows bound to the source item`, () => {
  const check = spec => validate(manifest({ ...widget(spec), point }), new Set(["pick.issues"]));
  const field = { type: "field", label: "Checks", value: { field: "itemChecks" } };
  check(field);
  check({ type: "section", value: { template: "{itemLabel}: {itemReview}" }, visible: { field: "itemKind", equals: "pull" } });
  for (const spec of [
    { type: "button", command: "session.create" }, { ...field, command: "selection.open" },
    { ...field, prompt: "Override" }, { ...field, href: "https://example.org" },
    { ...field, label: { template: "{openPulls}" } }, { ...field, value: { aggregate: "count" } },
    { ...field, value: { pickerCount: "issues" } }, { ...field, visible: { itemInPicker: "issues" } },
    { ...field, value: { when: { pickerCount: "issues" }, then: "{itemLabel}", else: "" } },
    { type: "row", children: [field] },
  ]) assert.throws(() => check(spec), TypeError);
});

test("inspector bindings stay local and cannot supply session prompts", () => {
  const check = spec => validate(manifest({ ...widget(spec), point: "inspector.sections" }), new Set(["pick.issues"]));
  const field = { type: "field", label: "Package", value: { template: "{itemLabel} ({itemSeverity})" } };
  const action = { type: "button", command: "session.create" };
  check(field);
  check(action);
  check({ ...action, label: "Draft a session", icon: "copilot" });
  for (const spec of [field, action, { type: "text", value: field.value }, { type: "row", children: [{ type: "text", value: { field: "itemId" } }] }]) {
    assert.throws(() => validate(manifest(widget(spec)), new Set()), TypeError);
  }
  for (const spec of [
    { ...field, value: { field: "sessionPrompt" } }, { ...action, prompt: "Submit without review" },
    { ...action, label: { field: "itemLabel" } }, { ...action, command: "github.merge" }, { ...counter, command: "pick.issues" },
  ]) assert.throws(() => check(spec), TypeError);
});

test("v1 rejects executable, conflicting, unsupported and unbounded contributions before mounting", () => {
  const check = data => validate(data, new Set());
  for (const data of [
    { ...manifest(widget()), version: 2 }, manifest(widget(), widget()), manifest({ ...widget(), point: "minimap.layers" }),
    manifest(widget({ ...counter, onclick: "alert()" })), manifest(widget({ ...counter, value: () => 1 })),
    manifest(widget({ type: "button", command: "eval" })), manifest(widget({ type: "button", command: "github.run", label: "Help" })),
    manifest(widget({ type: "row", children: [{ type: "legend", label: "Nested" }] })),
    manifest(widget({ ...counter, icon: "constructor" })), manifest(widget({ ...counter, value: { template: "{unknown}" } })),
    manifest(widget({ ...counter, value: { field: "running", when: { field: "live" } } })),
    manifest(widget({ ...counter, value: { aggregate: "count", filter: { js: "true" } } })),
    manifest(widget({ ...counter, visible: { field: "live", equals: true, above: 0 } })),
    manifest(widget({ ...counter, label: "x".repeat(513) })), manifest(...Array(1025).fill(widget())),
  ]) assert.throws(() => check(data), TypeError);
  const cyclic = { type: "row", children: [] };
  cyclic.children.push(cyclic);
  assert.throws(() => check(manifest(widget(cyclic))), /deeply nested/);
});

test("minimap layers accept exactly one SQL query or in-scope picker", () => {
  const layer = source => ({ id: "builds", point: "minimap.layers", layer: { name: "Builds", ...source } });
  const view = { id: "failedRuns", point: "picker.views", view: { heading: "Failures", filter: { kind: "run", state: "failure" } } };
  const check = (...items) => validate(manifest(...items), new Set(["pick.failing"]));
  check(layer({ picker: "failing" }));
  check(layer({ picker: "failing", town: { tint: 0, dim: 1, levels: { fail: 0.5 } } }));
  for (const town of [false, { hue: 1 }, { tint: -1 }, { dim: 1.1 }, { levels: [] }, { levels: { fail: "high" } }]) {
    assert.throws(() => check(layer({ picker: "failing", town })), /layer.town/);
  }
  check(layer({ picker: "failedRuns" }), view);
  for (const source of [{}, { picker: "failedRuns" }, { picker: "" }, { picker: "pick.failing" },
    { picker: "failing", query: "SELECT state AS status FROM runs" }]) {
    assert.throws(() => check(layer(source)), TypeError);
  }
});

test("SQL minimap layers require a bounded, read-only query with a status per select", () => {
  const layer = { name: "Reviews", query: "SELECT state AS status FROM pulls", tones: { draft: "warn" } };
  const item = { id: "reviews", point: "minimap.layers", layer };
  const check = contribution => validate(manifest(contribution), new Set());
  assert.match(check(item).layers.get("reviews").compiled.ghql, /pulls \{ status: state id \}/);
  assert.equal(check({ ...item, layer: { ...layer, list: true } }).layers.get("reviews").list, true);
  for (const invalid of [
    { ...item, layer: { name: "Issues", picker: "issues", list: true } },
    { ...item, layer: { ...layer, list: "true" } },
    { ...item, point: "hud.widgets" }, { ...item, widget: counter }, { ...item, id: "not.local" },
    ...[{ name: " " }, { name: "x".repeat(25) }, { hint: "x".repeat(121) }, { onclick: "run" },
      { tones: { draft: "pink" } }, { query: "SELECT state AS status FROM unknown" },
      { query: "SELECT COUNT(*) AS status FROM pulls" },
      { query: `${layer.query} UNION SELECT title FROM issues` },
    ].map(fields => ({ ...item, layer: { ...layer, ...fields } })),
    widget({ type: "minimap", label: "Map", title: "Map", command: "camera.fit" }),
  ]) assert.throws(() => check(invalid), TypeError);
});

test("legend items require bounded, named markers and share widget binding validation", () => {
  const item = { markers: [{ icon: "zap", tone: "fail" }], value: { template: "{hallName}: {failing}" }, visible: { field: "runsEnabled" } };
  const row = { id: "checks", point: "legend.items", item };
  const check = entry => validate(manifest(entry), new Set());
  assert.equal(check(row).subscriptions, 2);
  for (const invalid of [
    { ...row, point: "hud.widgets" }, { ...row, widget: counter }, { ...widget(), point: row.point },
    ...[{ markers: [] }, { markers: Array(5).fill({ tone: "ok" }) }, { markers: [{}] },
      { markers: [{ icon: "constructor" }] }, { markers: [{ tone: "red" }] }, { markers: [{ icon: "zap", url: "x" }] },
      { command: "github.run" }, { value: { template: "{secret}" } }, { value: { field: "itemLabel" } },
      { visible: { field: "runsEnabled", equals: true, above: 0 } }]
      .map(change => ({ ...row, item: { ...item, ...change } })),
  ]) assert.throws(() => check(invalid), TypeError);
});

test("aggregate filters reject invalid terms at the nested binding path", () => {
  const check = filter => validate(manifest(widget({ type: "row", children: [
    { type: "chart", label: "Totals", series: [1, { aggregate: "sum", filter }] },
  ] })), new Set());
  for (const kind of ["", "issues", "constructor"]) {
    assert.throws(() => check({ kind }), /^TypeError: extension\.contributes\[0\]\.widget\.children\[0\]\.series\[1\]\.filter\.kind:/);
  }
  for (const filter of [{ state: "" }, { state: "opne" }, { kind: "issue", state: "merged" }, { kind: "hall", state: "open" }]) {
    assert.throws(() => check(filter), /^TypeError: extension\.contributes\[0\]\.widget\.children\[0\]\.series\[1\]\.filter\.state:/);
  }
});

test("aggregate filters allow omitted terms, shared states and valid zero matches", () => {
  const series = [
    { aggregate: "count" }, { aggregate: "count", filter: {} }, { aggregate: "count", filter: { state: "open" } },
    { aggregate: "count", filter: { kind: "hall", state: "pending" } }, { aggregate: "count", filter: { kind: "feature" } },
    { aggregate: "sum", filter: { state: "waiting" } },
  ];
  validate(manifest(widget({ type: "chart", label: "Totals", series })), new Set());
  assert.deepEqual(plan(series)({ entities: [
    { kind: "issue", state: "open" }, { kind: "pull", state: "open" }, { kind: "hall", state: "pending" },
  ] }), [[0, 3], [1, 3], [2, 2], [3, 1], [4, 0], [5, 0]]);
});

test("world projections match the schema, omit entity content and never aggregate partial rows", () => {
  const model = { entities: [{ kind: "queue", state: "waiting", count: 4, label: "private" }], people: [] };
  const facts = { ...town("Capital", {}, {}), ...repository(model), ...economy(null), ...polling(null, {}, false, false), ...minimapState(null), ...eventState() };
  assert.deepEqual(Object.keys(facts).sort(), [...schema.definitions.field.enum].sort());
  assert.deepEqual(entities(model), [{ kind: "queue", state: "waiting", count: 4 }]);
  assert.equal(entities({ entities: Array(4097).fill(model.entities[0]) }), null);
});

test("a town without workflows or agents hides the CI, agent and AI Credits counters", () => {
  const ledger = { wallet: 2000, budget: 2000, broken: false, factories: {}, day: 1, days: 30, dayLength: 20, month: 1, value: 0 };
  const quiet = repository({ entities: [{ kind: "issue", state: "open" }], people: [] });
  assert.deepEqual([quiet.runs, quiet.agents, economy(ledger, false).spending], [0, 0, false]);
  const busy = repository({ entities: [{ kind: "run", state: "success" }, { kind: "agent", state: "idle" }], people: [] });
  assert.deepEqual([busy.runs, busy.agents, economy(ledger, true).spending, economy(null, true).spending], [1, 1, true, false]);
  const counters = Object.fromEntries(hudManifest.contributes.filter(c => c.widget?.visible).map(c => [c.id, c.widget.visible.field]));
  assert.deepEqual([counters["counter.running"], counters["counter.failing"], counters["counter.agents"], counters.credits, counters.value],
    ["runs", "runs", "agents", "spending", "spending"]);
});

test("bindings evaluate only affected inputs, suppress unchanged outputs and recover from missing data", () => {
  const update = plan([
    { field: "wallet", format: "percent" }, { field: "wallet", above: 0, predicate: true },
    { when: { field: "live", equals: true }, then: "{restRemaining} left", else: "offline" },
    { aggregate: "count", filter: { kind: "queue" } }, { aggregate: "sum", filter: { state: "waiting" } },
  ]);
  assert.deepEqual(update({ live: false }), [[0, "\u2014"], [1, false], [2, "offline"], [3, "\u2014"], [4, "\u2014"]]);
  assert.deepEqual(update({ restRemaining: 12, wallet: 0.5 }), [[0, new Intl.NumberFormat(undefined, { style: "percent" }).format(0.5)], [1, true]]);
  assert.deepEqual(update({ live: true, entities: [{ kind: "queue", state: "waiting", count: 3 }, { kind: "queue", state: "empty", count: 0 }] }),
    [[2, "12 left"], [3, 2], [4, 3]]);
  assert.deepEqual(update({ agents: 8, wallet: 0.5 }), []);
  assert.deepEqual(update({ wallet: null }), [[0, "\u2014"], [1, false]]);
});
