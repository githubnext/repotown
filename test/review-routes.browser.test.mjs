import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("the merge button follows assignment, queue admission, missing checks and removal", async ({ navigate, evaluate }) => {
  const data = { name: "sample/queue", host: false, people: [{ id: "ducky", avatar: "ducky" }],
    pulls: [{ id: "pr", review: "approved", checks: "success" }] };
  const game = { step: 1 / 72, simulation: { mergeQueue: {} } };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data, game }))}`);
  const states = await evaluate(async ({ town, RepoTown }) => {
    const v = town.viewer;
    await v.ui.ready;
    v.inspect("pr");
    const button = v.el.querySelector('.ccity-details [data-control="pull.merge"]');
    const read = () => [button.textContent, button.disabled, button.closest(".ccity-merge").dataset.state, v.world.resolve("pr").state];
    const result = [read()];
    v.world.playbooks.enable(RepoTown.playbooks[0], ["ducky"]);
    RepoTown.advanceTime(v.debugId, { game: 1 / 72 });
    result.push(read());
    button.click();
    result.push(read());
    RepoTown.advanceTime(v.debugId, { game: 1 / 72 });
    result.push(read());
    button.click();
    return [...result, read()];
  });
  assert.deepEqual(states, [
    ["Add to merge queue", true, "assignment", "open"],
    ["Add to merge queue", false, "eligible", "open"],
    ["Remove from queue", false, "queued", "open"],
    ["Remove from queue", false, "missing", "open"],
    ["Add to merge queue", false, "eligible", "open"],
  ]);
});

cityTest("review route and author tiles preview the actual rule without starting the board", async ({ navigate, evaluate }) => {
  const data = { name: "sample/routes", host: false, people: [{ id: "ducky", avatar: "ducky" }], issues: [{ id: "task" }],
    pulls: [{ id: "bot", author: "copilot" }, { id: "person", author: "mona" }] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data }))}`);
  const editor = await evaluate(async ({ town }) => {
    const v = town.viewer;
    await v.ui.ready;
    v.editPlaybooks("playbook:+");
    const table = v.el.querySelector('[data-table="playbook"]');
    const find = selector => table.querySelector(selector);
    const field = name => find(`[aria-label="${name}"]`);
    const tab = key => find(`[data-control="playbooks.${key}"],[data-tab="${key}"]`).click();
    const set = (name, value) => {
      const el = field(name);
      el.value = value;
      el.dispatchEvent(new Event("change"));
    };
    find("[data-template=blank]").click();
    tab("rules");
    set("work review route", "mixed");
    set("work offer", "delegate");
    const route = field("work review route").value, offer = find("[data-preview]").innerText;
    set("work offer", "assign");
    const hidden = !field("work review route");
    set("work offer", "code");
    const reset = field("work review route").value;
    tab("queries");
    set("open source", "pull");
    field("open filter").click();
    field("Add open Author kind").click();
    set("open Author kind", "agent");
    const preview = find("[data-preview]").innerText;
    const roots = [...field("open source").options].map(o => o.value);
    tab("save");
    const [query, rule] = v.world.playbooks.entries()[0].manifest.contributes;
    return { route, offer, hidden, reset, preview, roots, author: query.query.authorKind, action: rule.rule.action,
      board: v.world.playbooks.snapshot() };
  });
  assert.match(editor.offer, /my\.playbook\/work: .*review route: mixed/);
  assert.equal(editor.route, "mixed");
  assert.ok(editor.hidden);
  assert.equal(editor.reset, "");
  assert.deepEqual(editor.roots, ["pull"]);
  assert.match(editor.preview, /1 matching target · author: agent/);
  assert.equal(editor.author, "agent");
  assert.deepEqual(editor.action, { id: "review", targets: "open" });
  assert.equal(editor.board, null);
});
