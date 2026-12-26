import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";
import { PAGES_PREVIEW_FEATURES } from "../src/pages-preview.js";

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

cityTest("Clover links to Pages and gives local hints without running or saving the learner's draft", async ({
  evaluate, send, waitForNavigation,
}) => {
  const link = await evaluate(({ document }) => {
    document.querySelector(".clover-toggle").click();
    const input = document.querySelector(".clover-line input");
    input.value = "/pag";
    input.dispatchEvent(new Event("input"));
    const option = document.querySelector(".clover-commands [role=option]");
    const description = option.textContent;
    option.click();
    input.form.requestSubmit();
    const a = document.querySelector(".clover-log a");
    return { description, href: a.href, target: a.target, origin: location.origin };
  });
  assert.match(link.description, /\/pages.*HTML, CSS and JavaScript/);
  assert.equal(link.target, "_blank");
  assert.equal(link.href, `${link.origin}/pages.html?theme=night`);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: link.href });
  await loaded;
  const result = await evaluate(async ({ document, performance }) => {
    const find = selector => document.querySelector(selector);
    const wait = async (selector, text = "") => {
      for (let i = 0; i < 200 && !find(selector)?.textContent.includes(text); i++) await new Promise(resolve => setTimeout(resolve, 50));
      return find(selector);
    };
    (await wait(".clover-toggle")).click();
    const input = find(".clover-line input");
    const ask = text => {
      input.value = text;
      input.form.requestSubmit();
      return find(".clover-log").lastElementChild.textContent;
    };
    const frame = find("iframe");
    const html = ask("/pages");
    await wait("#checks", "passed");
    find("#message").value = "My project";
    find("#message").dispatchEvent(new Event("input"));
    const ready = !find("#commit").disabled;
    const publish = ask("/pages publish");
    find("#files button:nth-child(2)").click();
    const css = ask("Give me a hint");
    find("#files button:nth-child(3)").click();
    const js = ask("/pages");
    const editor = find("#editor textarea:not([hidden])");
    const draft = 'const privateDraft = "local only";';
    editor.value = draft;
    editor.dispatchEvent(new Event("input"));
    await wait("#problems button");
    const checks = ask("/pages checks");
    const commit = ask("Why can't I commit?");
    ask("Run draft");
    return { html, css, js, checks, commit, ready, publish,
      unchanged: frame === find("iframe") && editor.value === draft && find("#message").value === "My project" && !find("#status").textContent,
      leaked: find(".clover-log").textContent.includes("privateDraft"),
      connected: performance.getEntriesByType("resource").some(entry => entry.name.includes("/.repotown/clover")) };
  });
  assert.match(result.html, /index\.html.*<h1>/);
  assert.match(result.publish, /Nothing is pushed to GitHub/);
  assert.match(result.css, /style\.css.*border-radius/);
  assert.match(result.js, /main\.js.*next\(\)/);
  assert.match(result.checks, /ESLint no-unused-vars.*line 1/);
  assert.match(result.commit, /before committing.*ESLint no-unused-vars/);
  assert.partialDeepStrictEqual(result, { ready: true, unchanged: true, leaked: false, connected: false });
});

cityTest("Pages previews run in an opaque, permissionless sandbox and close when learner code navigates", async ({
  evaluate, navigate, waitForNavigation,
}) => {
  await navigate();
  const loaded = waitForNavigation();
  await evaluate(({ location }) => { location.href = "pages.html?theme=night"; });
  await loaded;
  const draft = (files, wait) => evaluate(async ({ document }, files, wait) => {
    await window.town?.loading;
    for (const [index, value] of Object.entries(files)) {
      document.querySelector(`#files button:nth-child(${Number(index) + 1})`).click();
      const editor = document.querySelector("#editor textarea:not([hidden])");
      editor.value = value;
      editor.dispatchEvent(new Event("input"));
    }
    const message = new Promise(resolve => window.addEventListener("message", function receive(event) {
      if (event.source !== document.querySelector("iframe")?.contentWindow) return;
      window.removeEventListener("message", receive);
      resolve(event.data);
    }));
    document.querySelector("#run").click();
    const frame = document.querySelector("iframe");
    const attributes = [frame.getAttribute("sandbox"), frame.allow, frame.referrerPolicy];
    if (!wait) return { attributes, data: await message };
    for (let i = 0; i < 200 && !document.querySelector("#runtime").textContent.includes(wait); i++) await new Promise(r => setTimeout(r, 50));
    return { attributes, runtime: document.querySelector("#runtime").textContent, frames: document.querySelectorAll("iframe").length };
  }, files, wait);
  const html = body => `<!doctype html><html lang="en"><head><script type="module" src="./main.js"></script></head><body>${body}</body></html>`;
  const probe = await draft({ 0: html('<h1 onclick="">Probe</h1><iframe></iframe>'), 2: `const attempt = async run => { try { return await run(); } catch { return "blocked"; } };
parent.postMessage({
  origin: self.origin,
  heading: document.querySelector("h1")?.textContent,
  activeMarkup: !!document.querySelector("[onclick], iframe, script[src]"),
  features: document.featurePolicy?.allowedFeatures() ?? null,
  fetch: await attempt(() => fetch("/preview.json").then(() => "loaded")),
  image: await new Promise(resolve => Object.assign(new Image(), { onload: () => resolve("loaded"), onerror: () => resolve("blocked"), src: "/engine/assets/avatars/clover.jpg" })),
  parent: await attempt(() => parent.document.title),
  storage: await attempt(() => typeof localStorage.length),
  popup: window.open("about:blank") ? "opened" : "blocked",
}, "*");` });
  assert.deepEqual(probe.attributes.slice(0, 1).concat(probe.attributes[2]), ["allow-scripts", "no-referrer"]);
  for (const feature of PAGES_PREVIEW_FEATURES) assert.ok(probe.attributes[1].includes(`${feature} 'none'`), feature);
  assert.ok(Array.isArray(probe.data.features), "Chrome reports the frame's permissions policy");
  assert.deepEqual(probe.data.features.filter(feature => PAGES_PREVIEW_FEATURES.includes(feature)), []);
  assert.deepEqual({ ...probe.data, features: undefined }, {
    heading: "Probe", activeMarkup: false,
    origin: "null", features: undefined, fetch: "blocked", image: "blocked", parent: "blocked", storage: "blocked", popup: "blocked",
  });

  const link = await draft({ 0: html('<a href="./index.html">Home</a>'), 2: 'document.querySelector("a")?.click();' }, "Links don't open");
  assert.deepEqual([link.runtime, link.frames], ["Links don't open in the preview. Only index.html, style.css and main.js run here.", 1]);
  const left = await draft({ 2: 'location.href = "./pages-preview.html?elsewhere";' }, "closed");
  assert.equal(left.frames, 0);
  assert.match(left.runtime, /tried to open another page and was closed/);
  const navigation = await evaluate(({ RepoTown }) => RepoTown.query("town", { what: "navigation", after: 0 }));
  assert.ok(navigation.items.some(row => row.type === "pagesPreview" && row.id === "navigated"));
  assert.doesNotMatch(JSON.stringify(navigation), /elsewhere|Probe/);
});
