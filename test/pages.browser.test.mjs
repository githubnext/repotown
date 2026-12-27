import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";
import { PAGES_PREVIEW_FEATURES } from "../src/pages-preview.js";

const page = (contents = "", title = "") => `<!doctype html>
<html lang="en">
<head>
  ${title ? `<title>${title}</title>` : ""}
  <link rel="stylesheet" href="./style.css">
  <script type="module" src="./main.js"></script>
</head>
<body>${contents}</body>
</html>`;
const counter = page("<h1>Springtown</h1><button>Sign the visitor book</button><output>0</output>", "Visitors");
const script = `const button = document.querySelector("button");
const count = document.querySelector("output");
/** @param {number} visitors */
function next(visitors) {
  return visitors + 1;
}
if (button && count) {
  button.addEventListener("click", () => {
    count.value = String(next(Number(count.value)));
  });
  parent.postMessage([document.querySelector("h1")?.textContent,
    getComputedStyle(button).borderRadius, count.value], "*");
}`;

cityTest("Pages starts blank, checks each construction stage and restores unfinished drafts without executing them", async ({
  evaluate, navigate, waitForNavigation, send,
}) => {
  await navigate();
  const loaded = waitForNavigation();
  await evaluate(({ location }) => { location.href = "pages.html"; });
  await loaded;
  const ready = () => evaluate(async ({ town, document }) => {
    await town.loading;
    for (let i = 0; i < 200 && !document.querySelector("#checks").textContent.includes("passed"); i++)
      await new Promise(resolve => setTimeout(resolve, 50));
    const input = document.querySelector("#message");
    input.value = "Try to publish";
    input.dispatchEvent(new Event("input"));
    document.querySelector("#commit").click();
    return {
      files: [...document.querySelectorAll("textarea[aria-label^=Edit]")].map(editor => editor.value),
      blank: !document.querySelector("#preview").childElementCount,
      step: document.querySelector("#step").textContent,
      checked: document.querySelector("#checks").textContent,
      blocked: ["commit", "deploy", "site"].every(id => document.getElementById(id).disabled),
    };
  });
  const empty = { files: ["", "", ""], blank: true, step: "1/8 ·", checked: "TypeScript and ESLint passed", blocked: true };
  assert.deepEqual(await ready(), empty);
  const run = files => evaluate(async ({ document }, files) => {
    for (const [i, value] of Object.entries(files)) {
      document.querySelectorAll("#files button")[i].click();
      const editor = document.querySelector("#editor textarea:not([hidden])");
      editor.value = value;
      editor.dispatchEvent(new Event("input"));
    }
    document.querySelector("#run").click();
    for (let i = 0; i < 200 && !document.querySelector("#preview-status").textContent; i++)
      await new Promise(resolve => setTimeout(resolve, 50));
    if (!document.querySelector("#commit").disabled || !document.querySelector("#deploy").disabled) throw new Error("Premature unlock");
    return [document.querySelector("#step").textContent, document.querySelector("#runtime").textContent,
      document.querySelector("#preview-status").textContent];
  }, files);
  const stage = n => [`${n}/8 ·`, "", "Preview ready"];
  assert.deepEqual(await run({}), stage(1));
  assert.deepEqual(await run({ 0: `<!doctype html><!-- ${counter} --><h1>Not a document</h1>` }), stage(1));
  assert.deepEqual(await run({ 0: page() }), stage(2));
  assert.deepEqual(await run({ 0: page("<h1 hidden>Title</h1>", "Visitors") }), stage(2));
  assert.deepEqual(await run({ 0: page("<h1>Springtown</h1>", "Visitors") }), stage(3));
  assert.deepEqual(await run({ 0: counter.replace(">0<", ">5<") }), stage(3));
  assert.deepEqual(await run({ 0: counter, 1: ".missing { color: red }" }), stage(4));
  const css = "h1 { color: purple }";
  assert.deepEqual(await run({ 1: css }), stage(5));
  assert.deepEqual(await run({ 0: counter.replace("style.css", "other.css") }), stage(4));
  assert.deepEqual(await run({ 0: counter, 2: script }), stage(5));
  const reloaded = waitForNavigation();
  await send("Page.reload");
  await reloaded;
  assert.deepEqual(await ready(), { ...empty, files: [counter, css, script], step: "5/8 ·" });
});

cityTest("Pages verifies real visits and a clean retest before committing and deploying the checked revision", async ({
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
    document.documentElement.style.colorScheme, !document.querySelector("iframe"),
    document.querySelector("#dock").getBoundingClientRect().left >= document.querySelector("#city").getBoundingClientRect().right,
  ]), ["light", true, true]);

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
  await replaceLine("", counter);
  await click("#files button:nth-child(2)");
  await replaceLine("", "button { border-radius: 12px; }");
  await click("#files button:nth-child(3)");
  await replaceLine("", script.replace("+ 1", "+ two"));
  await waitFor("#problems", "ESLint no-undef");
  assert.deepEqual(await evaluate(({ document }) => [
    document.querySelector("#problems").childElementCount,
    document.querySelector("#problems button").textContent.includes("TS2304"),
  ]), [1, true]);
  await click("#problems button");
  await send("Input.insertText", { text: "2" });
  await waitFor("#checks", "TypeScript and ESLint passed");
  const press = async (key, windowsVirtualKeyCode) => {
    const event = { key, code: key, windowsVirtualKeyCode };
    await send("Input.dispatchKeyEvent", { ...event, type: "keyDown", text: key === "Enter" ? "\r" : "" });
    await send("Input.dispatchKeyEvent", { ...event, type: "keyUp" });
  };
  const visits = async (counts = [1, 2]) => {
    const published = await evaluate(({ document }) => {
      document.querySelector("#run").focus();
      return !document.querySelector("#site").disabled;
    });
    await press("Enter", 13);
    await waitFor("#preview-status", "Preview ready");
    if (published) await press("Tab", 9);
    await press("Tab", 9);
    await waitFor("#preview-status", "Sign the visitor book");
    for (const count of counts) {
      await press("Enter", 13);
      await waitFor("#preview-status", `Visitors: ${count}`);
    }
  };
  await visits([2, 4]);
  await waitFor("#result", "Expected 1 after the visit. Saw 2");
  await waitFor("#step", "5/8");
  await click("#files button:nth-child(3)");
  const navigation = await evaluate(({ RepoTown }) => RepoTown.query("town", { what: "navigation", after: 0 }));
  assert.equal(navigation.workshop.focused, "main.js");
  assert.deepEqual(navigation.items.filter(row => row.type === "pagesChecks").map(row => row.id), ["passed", "problems", "passed"]);
  assert.ok(navigation.items.some(row => row.type === "pagesProblem" && row.id === "main.js:5:21"));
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
  await replaceLine("return next", "  return visitors + 1;");
  await waitFor("#problems", "ESLint no-unused-vars");
  await visits();
  await waitFor("#step", "6/8");
  await visits();
  await waitFor("#result", "Both visits passed");
  assert.ok(await evaluate(({ document }) => document.querySelector("#commit").disabled));
  await replaceLine("const unused", '  queueMicrotask(() => { throw new Error("Oops"); });');
  await waitFor("#checks", "TypeScript and ESLint passed");
  await visits();
  await waitFor("#result", "Runtime error");
  assert.ok(await evaluate(({ document }) => document.querySelector("#commit").disabled));
  await click("#files button:nth-child(3)");
  await replaceLine("queueMicrotask", "");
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
  const original = ["null", "Springtown", "12px", "0"];
  assert.deepEqual(await run("#run"), original);
  await visits();
  await waitFor("#step", "6/8");
  assert.ok(await evaluate(({ document }) => document.querySelector("#commit").disabled));
  await visits();
  await waitFor("#step", "7/8");
  await click("#commit");
  await waitFor("#changes", "No changes");
  await waitFor("#step", "8/8");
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
    await waitFor("#challenge", "Workshop complete");
  }
  await click("#deploy");
  assert.ok(await evaluate(({ document }) => document.querySelector("#deploy").disabled));
  await click("#files button:nth-child(2)");
  await replaceLine("border-radius", "button { border-radius: 18px; }");
  await evaluate(({ document }) => {
    const input = document.querySelector("#message");
    input.value = "Round the corners";
    input.dispatchEvent(new Event("input"));
  });
  assert.ok(await evaluate(({ document }) => document.querySelector("#commit").disabled));
  await visits();
  await waitFor("#step", "6/8");
  await visits();
  await waitFor("#step", "7/8");
  await click("#commit");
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
  const changed = ["null", "Springtown", "18px", "0"];
  assert.deepEqual(await run("#run"), changed);
  await evaluate(({ document }) => {
    document.querySelector("#site").click();
    document.querySelector("#run").click();
  });
  await waitFor("#showing", "Draft");
  await waitFor("#preview-status", "Preview ready");
  await waitFor("#challenge", "Publish with GitHub Pages");

  // A failed run must retain the prior deployment, even across a page reload.
  await click("#deploy");
  assert.equal(await finish(), "failure");
  await waitFor("#status", "Workflow failed");
  await waitFor("#challenge", "Publish with GitHub Pages");
  assert.equal(await evaluate(({ document }) => document.querySelector("#showing").textContent), "Draft");
  assert.deepEqual(await run("#site"), original);
  const reloaded = waitForNavigation();
  await send("Page.reload");
  await reloaded;
  await waitFor("#site", first.slice(0, 7));
  assert.equal(await head(), second);
  assert.equal(await evaluate(({ town }) => town.viewer.world.runStatus("pages").state), "failure");
  assert.equal(await evaluate(({ document }) => !!document.querySelector("iframe")), false);
  await waitFor("#challenge", "Publish with GitHub Pages");
  assert.deepEqual(await run("#site"), original);
  assert.deepEqual(await run("#run"), changed);
  assert.equal(await evaluate(({ document, localStorage }) => {
    localStorage.setItem("repotown:pages:other", "unrelated work");
    window.confirm = () => false;
    document.querySelector("#restart").click();
    return document.querySelector("#editor textarea").value;
  }), counter);
  const restarted = waitForNavigation();
  await evaluate(({ document }) => {
    window.confirm = () => true;
    document.querySelector("#restart").click();
  });
  await restarted;
  await waitFor("#checks", "passed");
  assert.deepEqual(await evaluate(({ document, localStorage }) => [
    ...[...document.querySelectorAll("#editor textarea")].map(editor => editor.value),
    document.querySelector("#revision").textContent, document.querySelector("#step").textContent,
    document.querySelector("#site").disabled, document.querySelector("#deploy").disabled,
    localStorage.getItem("repotown:pages:other"),
  ]), ["", "", "", "main · No commits", "1/8 ·", true, true, "unrelated work"]);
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
    const automatic = find(".clover-log").textContent;
    const hints = [ask("/pages"), ask("Give me a hint"), ask("/pages"), ask("/pages")];
    await wait("#checks", "passed");
    find("#message").value = "My project";
    find("#message").dispatchEvent(new Event("input"));
    const ready = !find("#commit").disabled;
    const publish = ask("/pages publish");
    find("#files button:nth-child(3)").click();
    const editor = find("#editor textarea:not([hidden])");
    const draft = 'const privateDraft = "local only";';
    editor.value = draft;
    editor.dispatchEvent(new Event("input"));
    await wait("#problems button");
    const checks = ask("/pages checks");
    const commit = ask("Why can't I commit?");
    ask("Run draft");
    return { automatic, hints, checks, commit, ready, publish,
      unchanged: frame === find("iframe") && editor.value === draft && find("#message").value === "My project" && !find("#status").textContent,
      leaked: find(".clover-log").textContent.includes("privateDraft"),
      connected: performance.getEntriesByType("resource").some(entry => entry.name.includes("/.repotown/clover")) };
  });
  assert.doesNotMatch(result.automatic, /Hint 1|doctype|<html/i);
  assert.match(result.hints[0], /Hint 1\/3/);
  assert.match(result.hints[1], /Hint 2\/3/);
  assert.match(result.hints[2], /Hint 3\/3.*doctype/);
  assert.equal(result.hints[2], result.hints[3]);
  assert.doesNotMatch(result.hints.join(" "), /<html|<button|addEventListener/);
  assert.match(result.publish, /Nothing is pushed to GitHub/);
  assert.match(result.checks, /ESLint no-unused-vars.*line 1/);
  assert.match(result.commit, /before committing.*ESLint no-unused-vars/);
  assert.partialDeepStrictEqual(result, { ready: false, unchanged: true, leaked: false, connected: false });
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
