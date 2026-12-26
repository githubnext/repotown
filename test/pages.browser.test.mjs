import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("Pages workshop checks JavaScript, runs isolated drafts and deploys the committed revision", async ({
  evaluate, send, navigate, waitForNavigation,
}) => {
  await navigate("?theme=daylight");
  const loaded = waitForNavigation();
  const click = selector => evaluate(({ document }, selector) => document.querySelector(selector).click(), selector);
  await evaluate(({ document }) => {
    const link = document.querySelector(".landing-pages");
    link.href += "&cityTime";
  });
  await click(".landing-pages");
  await loaded;
  assert.equal(await evaluate(async window => {
    await window.town?.loading;
    return window.RepoTown.query("town", { what: "state" }).live;
  }), false);
  const waitFor = (selector, value) => evaluate(async ({ document }, selector, value) => {
    for (let i = 0; i < 200; i++) {
      if (document.querySelector(selector)?.textContent.includes(value)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error(`Expected ${selector} to contain ${value}: ${document.body.innerText.slice(-700)}`);
  }, selector, value);
  await waitFor("#checks", "TypeScript and ESLint passed");
  assert.deepEqual(await evaluate(({ document }) => [
    document.documentElement.style.colorScheme, document.querySelector("iframe").getAttribute("sandbox"),
    document.querySelector("#dock").getBoundingClientRect().left >= document.querySelector("#city").getBoundingClientRect().right,
  ]), ["light", "allow-scripts", true]);

  async function replaceLine(contains, text) {
    await evaluate(({ document }, contains) => {
      const editor = document.querySelector("#editor textarea:not([hidden])");
      const index = editor.value.indexOf(contains);
      if (index < 0) throw new Error(`No line containing ${contains}`);
      const end = editor.value.indexOf("\n", index);
      editor.focus();
      editor.setSelectionRange(editor.value.lastIndexOf("\n", index) + 1, end < 0 ? editor.value.length : end);
    }, contains);
    await send("Input.insertText", { text });
    assert.ok(await evaluate(({ document }, text) => document.activeElement.value.includes(text), text));
  }
  await click("#files button:nth-child(1)");
  await replaceLine("Welcome to", "  <h1>Springtown</h1>");
  await click("#files button:nth-child(2)");
  await replaceLine("padding:", "  border-radius: 12px;");
  await click("#files button:nth-child(3)");
  await replaceLine("return visitors", "  return visitors + two;");
  await waitFor("#problems", "ESLint no-undef");
  assert.deepEqual(await evaluate(({ document }) => [
    document.querySelector("#problems").childElementCount,
    document.querySelector("#problems button").textContent.includes("TS2304"),
  ]), [1, true]);
  await click("#problems button");
  await send("Input.insertText", { text: "2" });
  await waitFor("#checks", "TypeScript and ESLint passed");
  await evaluate(({ document }) => document.querySelector("#run").focus());
  const press = async (key, windowsVirtualKeyCode) => {
    const event = { key, code: key, windowsVirtualKeyCode };
    await send("Input.dispatchKeyEvent", { ...event, type: "keyDown", text: key === "Enter" ? "\r" : "" });
    await send("Input.dispatchKeyEvent", { ...event, type: "keyUp" });
  };
  await press("Enter", 13);
  await waitFor("#preview-status", "Preview ready");
  await press("Tab", 9);
  await waitFor("#preview-status", "Sign the visitor book");
  for (const count of [2, 4]) {
    await press("Enter", 13);
    await waitFor("#preview-status", `Visitors: ${count}`);
  }
  await click("#files button:nth-child(3)");
  const navigation = await evaluate(({ RepoTown }) => RepoTown.query("town", { what: "navigation", after: 0 }));
  assert.equal(navigation.workshop.focused, "main.js");
  assert.deepEqual(navigation.items.filter(row => row.type === "pagesChecks").map(row => row.id), ["passed", "problems", "passed"]);
  assert.ok(navigation.items.some(row => row.type === "pagesProblem" && row.id === "main.js:6:21"));
  assert.deepEqual(navigation.items.filter(row => row.type === "pagesPreview").reverse().map(row => row.id),
    ["draft", "button", "activate", "output", "activate", "output"]);
  assert.doesNotMatch(JSON.stringify(navigation), /Springtown|return visitors|Cannot find name/);
  await replaceLine("return visitors", '  const unused = 0;\n  return next("two");');
  await waitFor("#problems", "TS2345");
  await waitFor("#problems", "ESLint no-unused-vars");
  await evaluate(({ document }) => {
    const input = document.querySelector("#message");
    input.value = "Open the visitor book";
    input.dispatchEvent(new Event("input"));
  });
  assert.ok(await evaluate(({ document }) => document.querySelector("#commit").disabled));
  await click("#files button:first-child");
  await click("#problems button");
  assert.deepEqual(await evaluate(({ document }) => {
    const editor = document.activeElement;
    return [editor.getAttribute("aria-label"), editor.value.slice(editor.selectionStart, editor.selectionEnd)];
  }), ["Edit main.js", '"two"']);
  await replaceLine("const unused", "  // Two visitors at a time");
  await replaceLine("return next", "  return visitors + 2;");
  await replaceLine("if (button", `if (button && count) {
  queueMicrotask(() => {
    button.click();
    parent.postMessage([document.querySelector("h1")?.textContent,
      getComputedStyle(button).borderRadius, count.value], "*");
  });`);
  await waitFor("#checks", "TypeScript and ESLint passed");
  const run = selector => evaluate(({ document }, selector) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Preview did not report: ${document.querySelector("#runtime").textContent}`)), 5000);
    window.addEventListener("message", function receive(event) {
      if (event.source !== document.querySelector("iframe")?.contentWindow) return;
      window.removeEventListener("message", receive);
      clearTimeout(timer);
      resolve([event.origin, ...event.data]);
    });
    document.querySelector(selector).click();
  }), selector);
  const original = ["null", "Springtown", "12px", "2"];
  assert.deepEqual(await run("#run"), original);
  await click("#commit");
  await waitFor("#changes", "No changes");
  const head = () => evaluate(({ town }) => town.viewer.model.branch.head);
  const first = await head();
  assert.match(first, /^[a-f0-9]{40}$/);
  const finish = () => evaluate(({ town }) => {
    const world = town.viewer.world;
    for (let i = 0; i < 500 && !world.runStatus("pages").dispatchable; i++) world.step();
    world.step();
    return world.runStatus("pages").state;
  });
  // The fourth run of this seed fails. Keep the first revision deployed for comparison.
  for (let i = 0; i < 2; i++) {
    await click("#deploy");
    assert.equal(await finish(), "success");
    await waitFor("#status", `Published ${first.slice(0, 7)}`);
  }
  await click("#deploy");
  assert.ok(await evaluate(({ document }) => document.querySelector("#deploy").disabled));
  await replaceLine("return visitors", "  return visitors + 3;");
  await waitFor("#checks", "TypeScript and ESLint passed");
  await evaluate(({ document }) => {
    const input = document.querySelector("#message");
    input.value = "Count groups of three";
    input.dispatchEvent(new Event("input"));
    document.querySelector("#commit").click();
  });
  await waitFor("#changes", "No changes");
  const second = await head();
  assert.notEqual(first, second);
  assert.equal(await finish(), "success");
  await waitFor("#status", `Published ${first.slice(0, 7)}`);
  await evaluate(({ town }) => {
    town.viewer.sync();
    town.viewer.inspect(town.viewer.model.entities.find(item => item.kind === "deployment").id);
  });
  assert.deepEqual(await run('[data-control="pages.view"]'), original);
  assert.deepEqual(await run("#run"), ["null", "Springtown", "12px", "3"]);
  await evaluate(({ document }) => {
    document.querySelector("#site").click();
    document.querySelector("#run").click();
  });
  await waitFor("#showing", "Draft");

  // A failed run must retain the prior deployment, even across a page reload.
  await click("#deploy");
  assert.equal(await finish(), "failure");
  await waitFor("#status", "Workflow failed");
  assert.equal(await evaluate(({ document }) => document.querySelector("#showing").textContent), "Draft");
  assert.deepEqual(await run("#site"), original);
  const reloaded = waitForNavigation();
  await send("Page.reload");
  await reloaded;
  await waitFor("#site", first.slice(0, 7));
  assert.equal(await head(), second);
  assert.equal(await evaluate(({ town }) => town.viewer.world.runStatus("pages").state), "failure");
  assert.equal(await evaluate(({ document }) => !!document.querySelector("iframe")), false);
  assert.deepEqual(await run("#site"), original);
  assert.deepEqual(await run("#run"), ["null", "Springtown", "12px", "3"]);
});
