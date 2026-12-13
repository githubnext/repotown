import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("diagnose previews JSON without replacing another extension or losing the last good UI", async ({ navigate, evaluate, send }) => {
  assert.equal(await evaluate(`!!town.viewer.el.querySelector(".ccity-preview")`), false);
  await navigate("?demo&cityTime&diagnose");
  const result = await evaluate(`(async () => {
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
  })()`);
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
  assert.equal(await evaluate(`document.activeElement.textContent`), "Extension preview");
});
