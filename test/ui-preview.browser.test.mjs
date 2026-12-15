import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("theme and palette previews use the rendered map rim without changing the viewer", async ({ navigate, evaluate }) => {
  await navigate("?demo&cityTime&diagnose");
  assert.deepEqual(await evaluate(({ town }) => {
    const host = town.viewer.el;
    const bg = getComputedStyle(host).backgroundColor;
    [...host.querySelectorAll("button")].find(b => b.textContent === "Extension preview").click();
    const panel = host.querySelector(".ccity-preview details");
    panel.querySelector("summary").click();
    const [theme, palette] = panel.querySelectorAll("select");
    const samples = panel.querySelector(".ccity-samples");
    theme.value = "daylight"; theme.dispatchEvent(new Event("change"));
    const semantic = [samples.children.length, samples.innerText.includes("accent"), getComputedStyle(samples).backgroundColor];
    palette.value = "cividis"; palette.dispatchEvent(new Event("change"));
    return [...semantic, samples.children.length, getComputedStyle(samples).backgroundColor, bg === getComputedStyle(host).backgroundColor];
  }), [10, true, "rgb(246, 248, 250)", 7, "rgb(1, 4, 9)", true]);
});

cityTest("preview explains session prompt precedence without opening a draft", async ({ navigate, evaluate }) => {
  await navigate("?demo&cityTime&diagnose");
  const result = await evaluate(async ({ town, RepoTown }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", issues: [{ id: "i", title: "Clock", number: 4 }] });
    const action = { title: "Plan", command: "session.create", placements: ["inspector"] };
    const rule = { kind: "issue", template: "Private suggestion" };
    const first = v.ui.install({ version: 1, id: "first", contributes: [
      { id: "plan", point: "actions", action },
      { id: "hidden", point: "actions", action: { ...action, when: { field: "itemKind", equals: "pull" } } },
      { id: "disabled", point: "actions", action: { ...action, enablement: { field: "itemState", equals: "closed" } } },
      { id: "scoped", point: "session.prompts", view: { ...rule, forAction: "plan" } },
      { id: "general", point: "session.prompts", view: rule }
    ] });
    const second = v.ui.install({ version: 1, id: "second", contributes: [
      { id: "open", point: "session.prompts", view: { ...rule, state: "open" } }
    ] });
    v.select(null);
    [...v.el.querySelectorAll("button")].find(b => b.textContent === "Extension preview").click();
    await v.ui.ready;
    const panel = v.el.querySelector('.ccity-preview section'), select = panel.querySelector("select");
    const refresh = async () => {
      [...v.el.querySelectorAll(".ccity-preview button")].find(b => b.textContent === "Refresh").click();
      await v.ui.ready;
      return panel.innerText;
    };
    const empty = panel.innerText;
    v.select("i");
    const generic = await refresh();
    const options = [...select.options].map(o => o.value);
    select.value = "first:plan";
    select.dispatchEvent(new Event("change"));
    const scoped = panel.innerText;
    first.dispose(); second.dispose();
    const fallback = await refresh();
    return { empty, generic, options, scoped, fallback, selected: RepoTown.query("town","state").selected,
      opened: v.el.querySelector(".ccity-chat").open, started: v.model.entities.some(e => e.lab) };
  });
  assert.match(result.empty, /Select an item/);
  assert.deepEqual(result.options, ["", "first:plan"]);
  assert.match(result.generic, /Winner\s+second \/ open\s+Overridden\s+first \/ general/);
  assert.match(result.scoped, /Winner\s+first \/ scoped\s+Overridden\s+second \/ open\s+Overridden\s+first \/ general/);
  assert.doesNotMatch(result.scoped, /Private suggestion/);
  assert.match(result.fallback, /built-in prompt/);
  assert.equal(result.selected, "i");
  assert.equal(result.opened || result.started, false);
});

cityTest("diagnose previews JSON without replacing another extension or losing the last good UI", async ({ navigate, evaluate, send }) => {
  assert.equal(await evaluate(({ town }) => !!town.viewer.el.querySelector(".ccity-preview")), false);
  await navigate("?demo&cityTime&diagnose");
  const result = await evaluate(async ({ town, document }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", pulls: [] });
    const manifest = { version: 1, id: "sample", contributes: [
      { id: "matches", point: "picker.views", view: { heading: "Open PRs", filter: { kind: "pull", state: "open" } } },
      { id: "counter", point: "hud.widgets", widget: { type: "counter", label: "Matches", picker: "matches" } },
      { id: "notice", point: "hud.widgets", widget: { type: "text", value: "Ready", visible: { pickerCount: "matches", above: 0 } } }
    ] };
    v.ui.install({ version: 1, id: "other", contributes: [
      { id: "title", point: "hud.widgets", widget: { type: "text", value: "Other widget" } }
    ] });
    const launch = [...v.el.querySelectorAll("button")].find(el => el.textContent === "Extension preview");
    launch.focus();
    launch.click();
    const dialog = v.el.querySelector(".ccity-preview");
    const editor = dialog.querySelector("textarea");
    const focused = document.activeElement === editor;
    const click = async label => {
      [...dialog.querySelectorAll("button")].find(el => el.textContent === label).click();
      await v.ui.ready;
      return dialog.innerText;
    };
    const edit = async (text, label = "Reload preview") => {
      editor.value = text;
      return click(label);
    };
    const duplicate = await edit(JSON.stringify({ ...manifest, id: "other" }), "Install preview");
    const initial = await edit(JSON.stringify(manifest), "Install preview");
    const malformed = await edit("{");
    manifest.contributes[0].view.filter.state = "wrong";
    const invalid = await edit(JSON.stringify(manifest));
    v.update({ name: "sample/test", pulls: [{ id: "one", title: "Sample PR", state: "open" }] });
    const active = await click("Refresh");
    manifest.contributes[0].view.filter.state = "draft";
    const reloaded = await edit(JSON.stringify(manifest));
    const removed = await click("Remove preview");
    return { focused, duplicate, initial, malformed, invalid, active, reloaded, removed };
  });
  assert.ok(result.focused);
  assert.match(result.duplicate, /duplicate extension other/);
  assert.match(result.initial, /matches · picker.views\s+empty \(0\)/);
  assert.match(result.initial, /counter · hud.widgets\s+mounted · visible · disabled/);
  assert.match(result.initial, /notice · hud.widgets\s+not mounted · hidden/);
  assert.match(result.malformed, /Invalid JSON.*Last good preview/);
  assert.match(result.invalid, /extension\.contributes\[0\]\.view\.filter\.state/);
  assert.match(result.active, /counter · hud.widgets\s+mounted · visible · enabled/);
  assert.match(result.reloaded, /matches · picker.views\s+empty \(0\)/);
  assert.doesNotMatch(result.removed, /sample \/ counter/);
  assert.match(result.removed, /other \/ title · hud.widgets/);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate(({ document }) => document.activeElement.textContent), "Extension preview");
});
