import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("session spend updates in the open chat and follows the lab into its tooltip", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town, RepoTown, frames2 }) => {
    const v = town.viewer, chat = v.el.querySelector(".ccity-chat");
    v.createSession("Check links");
    const id = v.model.entities.find(e => e.sessionPrompt).id;
    const row = () => v.el.querySelector('.ccity-sr [data-id="' + id + '"]');
    row().click();
    const spent = () => chat.querySelector(".ccity-metric").textContent;
    const result = [spent()];
    const prompt = chat.querySelector("textarea");
    prompt.value = "Unsent draft";
    RepoTown.advanceTime("town", { game: 8 });
    await frames2();
    result.push(spent(), prompt.value);
    chat.close();
    row().focus();
    result.push(v.el.querySelector(".ccity-tip .ccity-metric").textContent);
    return result;
  }), ["0 AIC spent", "4 AIC spent", "Unsent draft", "4 AIC spent"]);
});

cityTest("a waiting lab shows its advancing queue position in the picker and conversation", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ town, frames2, RepoTown }) => {
    const v = town.viewer;
    for (const title of ["First", "Second", "Third"]) v.createSession(title);
    await frames2();
    const id = v.model.entities.find(e => e.sessionPrompt === "Third").id;
    v.pickVital("agents");
    const row = v.el.querySelector('.ccity-pick-items [data-id="' + id + '"] small').textContent;
    v.el.querySelector('.ccity-sr [data-id="' + id + '"]').click();
    const status = () => v.el.querySelector(".ccity-chat[open] [role=status]").textContent;
    const result = [row, status()];
    for (const game of [2, 6]) {
      RepoTown.advanceTime("town", { game });
      await frames2();
      result.push(status());
    }
    return result;
  }), ["Pending · #3 in queue", "Pending · #3 in queue", "Pending · #1 in queue", "In progress"]);
});

cityTest("failure and dependency guidance stays outside the player's session and follow-up", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown, frames2 }) => {
    const v = town.viewer, chat = v.el.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
    const click = id => v.el.querySelector('.ccity-sr [data-id="' + id + '"]').click();
    v.update({ name: "octo/test", dependencies: [{ id: "pkg", state: "outdated" }], runs: [{ id: "build", status: "failure" }] });
    const start = id => {
      v.el.querySelector('.ccity-sr [data-id="' + id + '"]').dispatchEvent(new MouseEvent("click", { altKey: true }));
      v.el.querySelector("dialog[open] .ccity-session").click();
      return chat.querySelector(".ccity-task-context").textContent;
    };
    const dependency = start("pkg"); chat.close();
    const failure = start("build"), draft = prompt.value;
    prompt.value = "Explain only"; chat.querySelector("form").requestSubmit();
    const lab = v.model.entities.find(e => e.sessionPrompt);
    click(lab.id);
    RepoTown.advanceTime("town", { game: 6 });
    await frames2();
    return [dependency, failure, draft, lab.sessionPrompt, chat.querySelector(".ccity-task-review").textContent, prompt.value];
  });
  assert.match(result[0], /compatibility tests/);
  assert.match(result[1], /diagnosis or a fix/);
  assert.doesNotMatch(result[2], /diagnosis|tests/);
  assert.equal(result[3], "Explain only");
  assert.match(result[4], /root cause.*failure logs/);
  assert.equal(result[5], "");
});

cityTest("completed labs review their source, not the selection, without changing prompts", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown, frames2 }) => {
    const v = town.viewer, chat = v.el.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
    const click = (id, altKey = false) => v.el.querySelector('.ccity-sr [data-id="' + id + '"]')
      .dispatchEvent(new MouseEvent("click", { altKey }));
    const review = () => chat.querySelector(".ccity-task-review:not([hidden])")?.textContent || "";
    const submit = () => chat.querySelector("form").requestSubmit();
    const finish = async () => { RepoTown.advanceTime("town", { game: 6 }); await frames2(); };
    v.update({ name: "octo/test", issues: [{ id: "i", number: 4, title: "Repair <b>clock</b>" }],
      pulls: [{ id: "p", number: 9, title: "Fix hands", closes: "i", checks: "failure" }] });
    const manifest = label => ({ version: 1, id: "coach", contributes: [
      { id: "goal", point: "actions", action: { title: "Check timing", command: "session.create", placements: ["inspector"] } },
      { id: "verify", point: "session.review", widget: { type: "section", forAction: "goal", label, value: { field: "itemLabel" } } },
      { id: "related", point: "session.review", widget: { type: "field", forAction: "goal", label: "Related", value: { field: "itemRelatedPRs" } } }
    ] });
    const ext = v.ui.install(manifest("Verify"));
    await v.ui.ready;
    click("i", true);
    v.el.querySelector('dialog[open] [data-action="coach:goal"]').click();
    const out = { draft: prompt.value, goal: chat.querySelector(".ccity-task-goal")?.textContent, before: review() };
    prompt.value = "Fix the clock";
    v.select("p");
    submit();
    const lab = v.model.entities.find(e => e.sessionPrompt);
    out.sent = lab.sessionPrompt;
    click(lab.id);
    out.running = review();
    v.select("branch");
    await finish();
    out.complete = review();
    out.plain = !chat.querySelector(".ccity-task-review b, .ccity-task-review button, .ccity-task-review input");
    prompt.value = "Check again";
    ext.reload(manifest("Double check"));
    out.reloaded = review();
    submit();
    out.reply = [v.model.byId.get(lab.id).sessionPrompt, review()];
    chat.close();
    await finish();
    click(lab.id);
    out.reopened = review();
    ext.dispose();
    out.removed = review();
    chat.close();
    v.createSession("Blank");
    await finish();
    click(v.model.entities.find(e => e.sessionPrompt === "Blank").id);
    out.blank = review();
    return out;
  });
  assert.equal(result.draft, "Work on issue octo/test#4.");
  assert.match(result.goal, /Check timing.*coach/);
  assert.deepEqual([result.before, result.running, result.blank], ["", "", ""]);
  assert.equal(result.sent, "Fix the clock");
  assert.match(result.complete, /Check timing.*coach/);
  assert.match(result.complete, /Verify\nRepair <b>clock<\/b>/);
  assert.match(result.complete, /Related: #9/);
  assert.equal(result.plain, true);
  assert.match(result.reloaded, /Double check\nRepair <b>clock<\/b>/);
  assert.deepEqual(result.reply, ["Check again", ""]);
  assert.equal(result.reopened, result.reloaded);
  assert.doesNotMatch(result.removed, /Double check/);
});

cityTest("cloud review appears only on the ready source task and stays out of follow-ups", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.body.appendChild(document.createElement("div")), sent = [];
    const data = { name: "octo/live", pulls: [{ id: "p", number: 9, title: "Fix hands", checks: "failure" }] };
    /** @type {() => void} */
    let refresh;
    const live = { mode: "read", repo: data.name, data, version: 1, tasks: [], act() {}, start() {}, stop() {},
      on(fn) { refresh = fn; return () => {}; },
      async task(action) {
        if (action.type === "conversation") return { messages: [] };
        sent.push(action.prompt);
        live.tasks = [{ id: "lab", label: "Running", ready: false }];
        live.data = { ...data, agents: [{ id: "lab", name: "R&D", engine: "copilot", lab: true }] };
        live.version++; refresh();
        return { id: "lab" };
      } };
    const v = RepoTown.view(box, null, { live, renderer: "none", sound: false });
    try {
      const chat = box.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
      const review = () => chat.querySelector(".ccity-task-review:not([hidden])")?.textContent || "";
      v.ui.install({ version: 1, id: "coach", contributes: [
        { id: "checks", point: "session.review", widget: { type: "field", label: "Verify", value: { field: "itemChecks" } } }
      ] });
      box.querySelector(".ccity-sr [data-id=p]").click();
      box.querySelector("dialog[open] .ccity-session").click();
      chat.querySelector("form").requestSubmit();
      await frames2();
      box.querySelector(".ccity-sr [data-id=lab]").click();
      v.select("branch");
      await frames2();
      const running = review();
      live.tasks[0].ready = true;
      live.data.pulls[0].checks = "success";
      live.version++; refresh();
      await frames2();
      const ready = review();
      prompt.value = "Follow up";
      chat.querySelector("form").requestSubmit();
      await frames2();
      return { running, ready, sent, after: review() };
    } finally { v.destroy(); box.remove(); }
  });
  assert.equal(result.running, "");
  assert.match(result.ready, /Verify: success/);
  assert.deepEqual(result.sent, ["Work on pull request octo/live#9.", "Follow up"]);
  assert.equal(result.after, "");
});
