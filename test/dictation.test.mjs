import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { correction, messages } from "../src/engine/dictation/correct.js";
import { cityTest, pageEvaluator } from "./city-browser.mjs";

test("dictation bundles project vocabulary, keeps speech out of instructions and rejects replies", () => {
  const vocabulary = readFileSync(new URL("../DICTATION.md", import.meta.url), "utf8").trim();
  const worker = readFileSync(new URL("../public/engine/modules/dictation/worker.js", import.meta.url), "utf8");
  assert.ok(worker.includes(JSON.stringify(vocabulary)));
  const raw = "Open a git hub issue in repo town";
  const [system, user] = messages(raw, vocabulary);
  assert.match(system.content, /GitHub Copilot/);
  assert.ok(system.content.endsWith(vocabulary) && !system.content.includes(raw));
  assert.ok(user.content.includes(raw));
  assert.equal(correction(raw, "Corrected transcript: Open a GitHub issue in RepoTown."), "Open a GitHub issue in RepoTown.");
  for (const output of ["", "Yes, I can help!", "Sure, I'll open a GitHub issue in RepoTown.", "```js\nfoo()\n```", raw.repeat(3)]) {
    assert.equal(correction(raw, output), raw);
  }
});

cityTest("first push checks local storage only; cancelling preserves the draft and asks again", async ({ evaluate }) => {
  const result = await evaluate(async ({ navigator, Worker, town, document, frames2 }) => {
    const commands = [];
    let microphones = 0;
    navigator.mediaDevices.getUserMedia = async () => { microphones++; throw new Error("Unexpected microphone"); };
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (command) { commands.push(command); if (command.action === "check") post.call(this, command); };
    town.viewer.newIssue();
    const field = document.activeElement;
    field.value = "Fix clock";
    field.setSelectionRange(4, 9);
    const initial = commands.length;
    for (let i = 0; i < 2; i++) {
      field.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", ctrlKey: true, shiftKey: true, bubbles: true }));
      field.dispatchEvent(new KeyboardEvent("keyup", { code: "Space", key: " ", bubbles: true }));
      for (let n = 0; n < 200 && !document.querySelector(".ccity-download[open]"); n++) await new Promise(r => setTimeout(r, 20));
      const dialog = document.querySelector(".ccity-download[open]");
      if (!dialog?.textContent.includes("Whisper") || dialog.textContent.includes("Qwen")) throw Error("Expected speech-only setup");
      dialog.querySelector("button").click();
      await frames2();
    }
    return { initial, commands, microphones, focused: document.activeElement === field, value: field.value };
  });
  const check = { action: "check", model: "speech" };
  assert.deepEqual(result, { initial: 0, commands: [check, check], microphones: 0, focused: true, value: "Fix clock" });
});

cityTest("model files survive a new cache connection and preserve chunk boundaries", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async () => {
    const { modelCache } = await import(new URL("./engine/modules/dictation/cache.js", location.href).href);
    const bytes = new Uint8Array(17 * 1024 * 1024);
    bytes[0] = 11; bytes[bytes.length - 1] = 42;
    const cache = await modelCache();
    await cache.put("model", new Response(bytes));
    const reopened = await modelCache();
    const response = await reopened.match("model");
    const result = new Uint8Array(await response.arrayBuffer());
    return [[...await reopened.keys()], await reopened.match("other") === undefined, result.length, result[0], result.at(-1)];
  }), [["model"], true, 17 * 1024 * 1024, 11, 42]);
});

cityTest("a confirmed download enables hold-to-talk, selection replacement and cancellation", async ({ evaluate, send }) => {
  const gesture = pageEvaluator(send, { userGesture: true });
  await gesture(window => {
    window.context = new AudioContext();
    window.oscillator = window.context.createOscillator();
    window.oscillator.start();
    window.streams = [];
    window.navigator.mediaDevices.getUserMedia = async () => {
      const dest = window.context.createMediaStreamDestination();
      window.oscillator.connect(dest);
      window.streams.push(dest.stream);
      return dest.stream;
    };
    window.commands = [];
    window.Worker = class {
      onmessage;
      constructor() { window.worker = this; }
      postMessage(data) {
        window.commands.push(data.audio?.length ?? data.model + ":" + data.action);
        if (data.action === "check") this.reply({ cached: false });
        if (data.action === "download") this.reply({ ready: true });
      }
      reply(data) { this.onmessage({ data }); }
      terminate() { this.terminated = true; }
    };
    window.push = (type = "keydown", repeat = false) => window.document.activeElement.dispatchEvent(new KeyboardEvent(type,
      { code: "Space", key: " ", ctrlKey: true, shiftKey: true, repeat, bubbles: true, cancelable: true }));
    window.town.viewer.newIssue();
    window.field = window.document.activeElement;
    window.field.value = "Fix old now";
    window.field.setSelectionRange(4, 7);
    window.events = [];
    for (const type of ["input", "change", "submit"]) window.field.form.addEventListener(type, () => window.events.push(type));
    window.push();
    window.document.querySelector(".ccity-download button:last-child").click();
  });
  assert.deepEqual(await evaluate(({ frames2, commands, streams, document, field }) => frames2().then(() => [commands, streams.length, document.activeElement === field])), [["speech:check", "speech:download"], 0, true]);
  const point = await evaluate(({ document }) => {
    const rect = document.querySelector(".ccity-mic [aria-keyshortcuts='Control+Shift+Space']").getBoundingClientRect();
    return { x: rect.x + 14, y: rect.y + 14 };
  });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
  await evaluate(() => new Promise(r => setTimeout(r, 650)));
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 20, y: 20, button: "left", clickCount: 1 });
  assert.deepEqual(await evaluate(async window => {
    for (let i = 0; i < 100 && window.commands.length < 3; i++) await new Promise(r => setTimeout(r, 20));
    if (window.commands.length !== 3 || !(window.commands[2] > 0)) throw Error("No recorded samples: " + window.document.querySelector(".ccity-mic").textContent);
    window.worker.reply({ text: "git hub" });
    return [window.field.value, window.field.selectionStart, window.field.selectionEnd, window.events, window.streams[0].active, window.commands.length];
  }), ["Fix git hub now", 11, 11, ["input", "change"], false, 3]);
  assert.deepEqual(await evaluate(async window => {
    const area = window.document.createElement("textarea");
    window.town.viewer.el.append(area);
    area.focus();
    window.push(); window.push("keydown", true);
    await window.frames2();
    area.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    window.push("keyup");
    const cancelled = [window.streams.length, window.streams.at(-1).active, area.value, window.commands.length];
    // Granting permission after the key is released must never start a take.
    /** @type {(stream: MediaStream) => void} */
    let grant;
    window.navigator.mediaDevices.getUserMedia = () => new Promise(resolve => { grant = resolve; });
    window.push(); window.push("keyup");
    const late = window.context.createMediaStreamDestination().stream;
    grant(late);
    await window.frames2();
    const readonly = window.document.createElement("input");
    readonly.readOnly = true;
    window.town.viewer.el.append(readonly);
    readonly.focus();
    await window.context.close();
    return [cancelled, late.active, !!window.document.querySelector(".ccity-mic")];
  }), [[2, false, "", 3], false, false]);
});

cityTest("the cleanup wand stays visible across empty and populated issue fields, even without recording support", async ({ evaluate }) => {
  await evaluate(window => {
    function check(viewer, recording) {
      viewer.editIssue(viewer.model.entities.find(e => e.kind === "issue").id);
      for (const field of viewer.el.querySelectorAll(".ccity-is-name, .ccity-is-body, .ccity-is-comment")) {
        field.focus();
        for (const value of ["", "git hub", "  "]) {
          field.value = value;
          field.dispatchEvent(new Event("input", { bubbles: true }));
          const wand = field.parentElement.querySelector(".ccity-cleanup");
          if (!wand?.getBoundingClientRect().width || wand.disabled !== !value.trim()) throw Error(field.className);
          if (!!viewer.el.querySelector('[aria-keyshortcuts="Control+Shift+Space"]') !== recording) throw Error("Unexpected microphone state");
        }
      }
    }
    check(window.town.viewer, true);
    window.town.viewer.closeIssue();
    window.MediaRecorder = undefined;
    const box = window.document.createElement("div");
    window.document.body.append(box);
    check(window.RepoTown.view(box, { issues: [{ id: "i", title: "Clock" }] }, { renderer: "none" }), false);
  });
});

cityTest("issue wands stay visible and clean the selected text or whole field without recording", async ({ evaluate, send }) => {
  const point = await evaluate(window => {
    window.commands = [];
    window.microphones = 0;
    window.navigator.mediaDevices.getUserMedia = async () => { window.microphones++; throw Error("Unexpected microphone"); };
    window.Worker = class {
      onmessage;
      constructor() { window.worker = this; }
      postMessage(data) {
        window.commands.push(data);
        if (data.action === "check") this.reply({ cached: false });
        if (data.action === "download") this.reply({ ready: true });
      }
      reply(data) { this.onmessage({ data }); }
      terminate() {}
    };
    const v = window.town.viewer;
    v.editIssue(v.model.entities.find(e => e.kind === "issue").id);
    const dialog = v.el.querySelector(".ccity-is");
    window.field = dialog.querySelector(".ccity-is-name");
    window.body = dialog.querySelector(".ccity-is-body");
    window.titleWand = dialog.querySelector(".ccity-is-name + .ccity-cleanup");
    window.bodyWand = dialog.querySelector(".ccity-is-body + .ccity-cleanup");
    window.field.value = "Fix git hub in repo town";
    window.field.dispatchEvent(new Event("input", { bubbles: true }));
    window.field.setSelectionRange(4, 11);
    window.field.dispatchEvent(new KeyboardEvent("keydown", { code: "Period", ctrlKey: true, shiftKey: true, bubbles: true }));
    if (window.document.activeElement !== window.titleWand || window.commands.length || window.document.querySelector(".ccity-download[open]")) {
      throw Error("Focusing the wand must not start cleanup setup");
    }
    window.document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    if (window.document.activeElement !== window.field) throw Error("Escape must return to the field");
    window.body.value = "";
    window.bodyWand.click();
    if (window.document.activeElement !== window.body || window.commands.length) throw Error("Empty cleanup should only focus the description");
    const rect = window.titleWand.getBoundingClientRect();
    const mic = window.document.querySelector(".ccity-mic button").getBoundingClientRect();
    if (!rect.width || !window.bodyWand.offsetWidth || !dialog.querySelector(".ccity-is-comment + .ccity-cleanup").offsetWidth ||
        mic.right > window.bodyWand.getBoundingClientRect().left) throw Error("Expected three wands and a separate microphone");
    return { x: rect.x + 14, y: rect.y + 14 };
  });
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  assert.deepEqual(await evaluate(async window => {
    const dialog = window.document.querySelector(".ccity-download[open]");
    if (!dialog?.textContent.includes("Qwen") || dialog.textContent.includes("Whisper")) throw Error("Expected cleanup-only setup");
    if (window.commands.length !== 1) throw Error("Download before confirmation");
    dialog.querySelector("button:last-child").click();
    await window.frames2();
    window.worker.reply({ text: "GitHub" });
    const selected = window.field.value;
    window.titleWand.click();
    window.worker.reply({ text: "Fix GitHub in RepoTown" });
    const whole = window.field.value;
    window.titleWand.click();
    window.field.setSelectionRange(0, 3);
    window.worker.reply({ text: "Stale result" });
    window.body.value = "First line\nrepo town";
    window.bodyWand.click();
    window.worker.reply({ text: "First line\nRepoTown" });
    return { selected, whole, current: window.field.value, description: window.body.value, microphones: window.microphones, commands: window.commands };
  }), {
    selected: "Fix GitHub in repo town", whole: "Fix GitHub in RepoTown", current: "Fix GitHub in RepoTown", description: "First line\nRepoTown", microphones: 0,
    commands: [
      { action: "check", model: "cleanup" }, { action: "download", model: "cleanup" },
      ...["git hub", "Fix GitHub in repo town", "Fix GitHub in RepoTown", "First line\nrepo town"].map(text => ({ action: "run", model: "cleanup", text })),
    ],
  });
});

cityTest("cleanup stays available without recording support, but not on locked fields", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(window => {
    window.MediaRecorder = undefined;
    const box = window.document.createElement("div");
    window.document.body.append(box);
    const v = window.RepoTown.view(box, { issues: [{ id: "i", title: "Cache misses on CI" }] }, { renderer: "none" });
    try {
      v.editIssue("i");
      const title = box.querySelector(".ccity-is-name"), body = box.querySelector(".ccity-is-body");
      const visible = () => [...box.querySelectorAll(".ccity-is .ccity-cleanup")].filter(w => w.offsetWidth).length;
      const before = visible();
      const mic = !!box.querySelector("[aria-keyshortcuts='Control+Shift+Space']");
      body.readOnly = true;
      title.disabled = true;
      return [before, mic, visible()];
    } finally { v.destroy(); box.remove(); }
  }), [3, false, 1]);
});

cityTest("/clover works without the Copilot SDK, asks once with the shared download dialog and treats no match and change requests as no-ops", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async window => {
    window.commands = [];
    window.Worker = class {
      onmessage;
      constructor() { window.worker = this; }
      postMessage(data) {
        window.commands.push(data.action + ":" + data.model);
        if (data.action === "check") this.reply({ cached: false });
        if (data.action === "download") this.reply({ ready: true });
        if (data.action === "run") window.prompt = data.messages.at(-1).content;
      }
      reply(data) { this.onmessage({ data }); }
      terminate() {}
    };
    for (let i = 0; i < 60 && !window.document.querySelector(".clover-toggle"); i++) await window.frames2();
    const input = window.document.querySelector(".clover-console input"), log = window.document.querySelector(".clover-log");
    window.document.querySelector(".clover-toggle").click();
    input.value = "o";
    input.dispatchEvent(new Event("input"));
    [...window.document.querySelectorAll(".clover-suggestions button")].find(b => b.textContent === "Open issues").click();
    input.form.requestSubmit();
    await window.frames2();
    if (window.commands.length || window.town.viewer.pickingVital() !== "issues") throw Error("Saved searches should bypass model setup");
    window.town.viewer.closeVital();
    const say = async text => {
      window.document.querySelector(".clover-toggle").click();
      input.value = text;
      input.form.requestSubmit();
      await window.frames2();
    };
    window.document.querySelector(".clover-toggle").click();
    input.focus();
    input.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", ctrlKey: true, shiftKey: true, bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keyup", { code: "Space", key: " ", bubbles: true }));
    await window.frames2();
    const speech = window.document.querySelector(".ccity-download[open]");
    if (!speech?.textContent.includes("Whisper")) throw Error("Expected dictation setup");
    speech.querySelector("button").click();
    await window.frames2();
    input.value = "/clover show me the PR with failing checks";
    input.form.requestSubmit();
    await window.frames2();
    const dialog = window.document.querySelector(".ccity-download[open]");
    if (dialog !== speech || !dialog.textContent.includes("Qwen") || !dialog.textContent.includes("Clover")) throw Error("Expected the shared Qwen download dialog");
    dialog.querySelector("button:last-child").click();
    await window.frames2();
    const id = /^(A\d+): Search pull requests with failing checks$/m.exec(window.prompt)[1];
    window.worker.reply({ choice: id });
    await window.frames2();
    const picked = [window.document.querySelector(".ccity-pick:not([hidden]) .ccity-build-head")?.textContent, log.lastElementChild.textContent];
    window.document.querySelector(".clover-toggle").click();
    input.value = "f";
    input.dispatchEvent(new Event("input"));
    [...window.document.querySelectorAll(".clover-suggestions button")].find(b => b.textContent === "find").click();
    if (input.value !== "find ") throw Error("Follow-up should not repeat the skill prefix");
    input.value += "the PR about baking bread";
    input.form.requestSubmit();
    await window.frames2();
    window.worker.reply({ choice: "none" });
    await window.frames2();
    const none = log.lastElementChild.textContent;
    await say("ok merge the PR with failing checks");
    const change = log.lastElementChild.textContent;
    return { commands: window.commands, picked, none, change, dialogs: window.document.querySelectorAll(".ccity-download[open]").length };
  }), {
    commands: ["check:speech", "check:commands", "download:commands", "run:commands", "run:commands"],
    picked: ["Pull requests with failing checks", "<Clover> Search pull requests with failing checks"],
    none: "<Clover> I couldn’t match that to anything in town. Try a number, a name or a state such as failing.",
    change: "<Clover> I can only find things in town, not change them. Try a search such as failing checks.",
    dialogs: 0,
  });
});
