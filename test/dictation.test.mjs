import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { correction, messages } from "../src/engine/dictation/correct.js";
import { cityTest } from "./city-browser.mjs";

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
  const result = await evaluate(`(async () => {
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
  })()`);
  const check = { action: "check", model: "speech" };
  assert.deepEqual(result, { initial: 0, commands: [check, check], microphones: 0, focused: true, value: "Fix clock" });
});

cityTest("model files survive a new cache connection and preserve chunk boundaries", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(`(async () => {
    const { modelCache } = await import("./engine/modules/dictation/cache.js");
    const bytes = new Uint8Array(17 * 1024 * 1024);
    bytes[0] = 11; bytes[bytes.length - 1] = 42;
    const cache = await modelCache();
    await cache.put("model", new Response(bytes));
    const reopened = await modelCache();
    const response = await reopened.match("model");
    const result = new Uint8Array(await response.arrayBuffer());
    return [[...await reopened.keys()], await reopened.match("other") === undefined, result.length, result[0], result.at(-1)];
  })()`), [["model"], true, 17 * 1024 * 1024, 11, 42]);
});

cityTest("a confirmed download enables hold-to-talk, selection replacement and cancellation", async ({ evaluate, send }) => {
  const { exceptionDetails } = await send("Runtime.evaluate", { userGesture: true, expression: `
    window.context = new AudioContext();
    window.oscillator = context.createOscillator();
    oscillator.start();
    window.streams = [];
    navigator.mediaDevices.getUserMedia = async () => {
      const dest = context.createMediaStreamDestination();
      oscillator.connect(dest);
      streams.push(dest.stream);
      return dest.stream;
    };
    window.commands = [];
    window.Worker = class {
      constructor() { window.worker = this; }
      postMessage(data) {
        commands.push(data.audio?.length ?? data.model + ":" + data.action);
        if (data.action === "check") this.reply({ cached: false });
        if (data.action === "download") this.reply({ ready: true });
      }
      reply(data) { this.onmessage({ data }); }
      terminate() { this.terminated = true; }
    };
    window.push = (type = "keydown", repeat = false) => document.activeElement.dispatchEvent(new KeyboardEvent(type,
      { code: "Space", key: " ", ctrlKey: true, shiftKey: true, repeat, bubbles: true, cancelable: true }));
    town.viewer.newIssue();
    window.field = document.activeElement;
    field.value = "Fix old now";
    field.setSelectionRange(4, 7);
    window.events = [];
    for (const type of ["input", "change", "submit"]) field.form.addEventListener(type, () => events.push(type));
    push();
    document.querySelector(".ccity-download button:last-child").click();
  ` });
  assert.equal(exceptionDetails, undefined, exceptionDetails?.exception?.description);
  assert.deepEqual(await evaluate(`frames2().then(() => [commands, streams.length, document.activeElement === field])`), [["speech:check", "speech:download"], 0, true]);
  const point = await evaluate(`(() => {
    const rect = document.querySelector(".ccity-mic [aria-keyshortcuts='Control+Shift+Space']").getBoundingClientRect();
    return { x: rect.x + 14, y: rect.y + 14 };
  })()`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
  await evaluate(`new Promise(r => setTimeout(r, 650))`);
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 20, y: 20, button: "left", clickCount: 1 });
  assert.deepEqual(await evaluate(`(async () => {
    for (let i = 0; i < 100 && commands.length < 3; i++) await new Promise(r => setTimeout(r, 20));
    if (commands.length !== 3 || !(commands[2] > 0)) throw Error("No recorded samples: " + document.querySelector(".ccity-mic").textContent);
    worker.reply({ text: "git hub" });
    return [field.value, field.selectionStart, field.selectionEnd, events, streams[0].active, commands.length];
  })()`), ["Fix git hub now", 11, 11, ["input", "change"], false, 3]);
  assert.deepEqual(await evaluate(`(async () => {
    const area = document.createElement("textarea");
    town.viewer.el.append(area);
    area.focus();
    push(); push("keydown", true);
    await frames2();
    area.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    push("keyup");
    const cancelled = [streams.length, streams.at(-1).active, area.value, commands.length];
    // Granting permission after the key is released must never start a take.
    let grant;
    navigator.mediaDevices.getUserMedia = () => new Promise(resolve => { grant = resolve; });
    push(); push("keyup");
    const late = context.createMediaStreamDestination().stream;
    grant(late);
    await frames2();
    const readonly = document.createElement("input");
    readonly.readOnly = true;
    town.viewer.el.append(readonly);
    readonly.focus();
    await context.close();
    return [cancelled, late.active, !!document.querySelector(".ccity-mic")];
  })()`), [[2, false, "", 3], false, false]);
});

cityTest("the cleanup wand stays visible across empty and populated issue fields, even without recording support", async ({ evaluate }) => {
  await evaluate(`(() => {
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
    check(town.viewer, true);
    town.viewer.closeIssue();
    window.MediaRecorder = undefined;
    const box = document.createElement("div");
    document.body.append(box);
    check(RepoTown.view(box, { issues: [{ id: "i", title: "Clock" }] }, { renderer: "none" }), false);
  })()`);
});

cityTest("issue wands stay visible and clean the selected text or whole field without recording", async ({ evaluate, send }) => {
  const point = await evaluate(`(() => {
    window.commands = [];
    window.microphones = 0;
    navigator.mediaDevices.getUserMedia = async () => { microphones++; throw Error("Unexpected microphone"); };
    window.Worker = class {
      constructor() { window.worker = this; }
      postMessage(data) {
        commands.push(data);
        if (data.action === "check") this.reply({ cached: false });
        if (data.action === "download") this.reply({ ready: true });
      }
      reply(data) { this.onmessage({ data }); }
      terminate() {}
    };
    const v = town.viewer;
    v.editIssue(v.model.entities.find(e => e.kind === "issue").id);
    const dialog = v.el.querySelector(".ccity-is");
    window.field = dialog.querySelector(".ccity-is-name");
    window.body = dialog.querySelector(".ccity-is-body");
    window.titleWand = dialog.querySelector(".ccity-is-name + .ccity-cleanup");
    window.bodyWand = dialog.querySelector(".ccity-is-body + .ccity-cleanup");
    field.value = "Fix git hub in repo town";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.setSelectionRange(4, 11);
    field.dispatchEvent(new KeyboardEvent("keydown", { code: "Period", ctrlKey: true, shiftKey: true, bubbles: true }));
    if (document.activeElement !== titleWand || commands.length || document.querySelector(".ccity-download[open]")) {
      throw Error("Focusing the wand must not start cleanup setup");
    }
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    if (document.activeElement !== field) throw Error("Escape must return to the field");
    body.value = "";
    bodyWand.click();
    if (document.activeElement !== body || commands.length) throw Error("Empty cleanup should only focus the description");
    const rect = titleWand.getBoundingClientRect();
    const mic = document.querySelector(".ccity-mic button").getBoundingClientRect();
    if (!rect.width || !bodyWand.offsetWidth || !dialog.querySelector(".ccity-is-comment + .ccity-cleanup").offsetWidth ||
        mic.right > bodyWand.getBoundingClientRect().left) throw Error("Expected three wands and a separate microphone");
    return { x: rect.x + 14, y: rect.y + 14 };
  })()`);
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  assert.deepEqual(await evaluate(`(async () => {
    const dialog = document.querySelector(".ccity-download[open]");
    if (!dialog?.textContent.includes("Qwen") || dialog.textContent.includes("Whisper")) throw Error("Expected cleanup-only setup");
    if (commands.length !== 1) throw Error("Download before confirmation");
    dialog.querySelector("button:last-child").click();
    await frames2();
    worker.reply({ text: "GitHub" });
    const selected = field.value;
    titleWand.click();
    worker.reply({ text: "Fix GitHub in RepoTown" });
    const whole = field.value;
    titleWand.click();
    field.setSelectionRange(0, 3);
    worker.reply({ text: "Stale result" });
    body.value = "First line\\nrepo town";
    bodyWand.click();
    worker.reply({ text: "First line\\nRepoTown" });
    return { selected, whole, current: field.value, description: body.value, microphones, commands };
  })()`), {
    selected: "Fix GitHub in repo town", whole: "Fix GitHub in RepoTown", current: "Fix GitHub in RepoTown", description: "First line\nRepoTown", microphones: 0,
    commands: [
      { action: "check", model: "cleanup" }, { action: "download", model: "cleanup" },
      ...["git hub", "Fix GitHub in repo town", "Fix GitHub in RepoTown", "First line\nrepo town"].map(text => ({ action: "run", model: "cleanup", text })),
    ],
  });
});

cityTest("cleanup stays available without recording support, but not on locked fields", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(`(() => {
    window.MediaRecorder = undefined;
    const box = document.createElement("div");
    document.body.append(box);
    const v = RepoTown.view(box, { issues: [{ id: "i", title: "Cache misses on CI" }] }, { renderer: "none" });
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
  })()`), [3, false, 1]);
});

cityTest("/clover works without a model and treats no match and change requests as no-ops", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(`(async () => {
    window.commands = [];
    window.Worker = class {
      constructor() { window.worker = this; }
      postMessage(data) {
        commands.push(data.action + ":" + data.model);
        if (data.action === "check") this.reply({ cached: false });
        if (data.action === "download") this.reply({ ready: true });
        if (data.action === "run") window.prompt = data.messages.at(-1).content;
      }
      reply(data) { this.onmessage({ data }); }
      terminate() {}
    };
    for (let i = 0; i < 60 && !document.querySelector(".clover-toggle"); i++) await frames2();
    const input = document.querySelector(".clover-console input"), log = document.querySelector(".clover-log");
    const say = async text => {
      document.querySelector(".clover-toggle").click();
      input.value = text;
      input.form.requestSubmit();
      await frames2();
    };
    document.querySelector(".clover-toggle").click();
    input.focus();
    input.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", ctrlKey: true, shiftKey: true, bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keyup", { code: "Space", key: " ", bubbles: true }));
    await frames2();
    const speech = document.querySelector(".ccity-download[open]");
    if (!speech?.textContent.includes("Whisper")) throw Error("Expected dictation setup");
    speech.querySelector("button").click();
    await frames2();
    input.value = "/clover show me the PR with failing checks";
    input.form.requestSubmit();
    await frames2();
    const picked = [document.querySelector(".ccity-pick:not([hidden]) .ccity-build-head")?.textContent, log.lastElementChild.textContent];
    document.querySelector(".clover-toggle").click();
    [...document.querySelectorAll(".clover-suggestions button")].find(b => b.textContent === "find").click();
    if (input.value !== "find ") throw Error("Follow-up should not repeat the skill prefix");
    input.value += "cheese moon";
    input.form.requestSubmit();
    await frames2();
    const none = log.lastElementChild.textContent;
    await say("ok merge the PR with failing checks");
    const change = log.lastElementChild.textContent;
    await say("/clover");
    const help = log.lastElementChild.textContent;
    const manifest = phrase => ({ version: 1, id: "custom.searches", contributes: [
      { id: "checks", point: "picker.views", view: {
        heading: "Triage inbox", filter: { kind: "pull", checks: "failure" }, phrases: [phrase, "merge PRs"],
      } },
      { id: "empty", point: "picker.views", view: {
        heading: "Unavailable", filter: { kind: "pull", state: "draft", checks: "success" }, phrases: ["unavailable-picker"],
      } },
    ] });
    const extension = town.viewer.ui.install(manifest("zebra signal"));
    const aliases = [];
    for (const phrase of ["TRIAGE inbox", "zebra signal", "unavailable-picker", "merge PRs"]) {
      await say(phrase);
      aliases.push(log.lastElementChild.textContent);
    }
    extension.reload(manifest("walrus signal"));
    for (const phrase of ["zebra signal", "walrus signal"]) {
      await say(phrase);
      aliases.push(log.lastElementChild.textContent);
    }
    extension.dispose();
    await say("walrus signal");
    aliases.push(log.lastElementChild.textContent);
    return { commands, picked, none, change, help, aliases, dialogs: document.querySelectorAll(".ccity-download[open]").length };
  })()`), {
    commands: ["check:speech"],
    picked: ["Pull requests with failing checks", "<Clover> Search pull requests with failing checks"],
    none: "<Clover> I couldn’t match that to anything in town. Try a number, a name or a state such as failing.",
    change: "<Clover> I can only find things in town, not change them. Try a search such as failing checks.",
    help: "<Clover> Search GitHub activity in this town: failing checks, open PRs, workflows, and more. Try “/clover show me the PR with failing checks”. No model download is needed.",
    aliases: [
      "<Clover> Search triage inbox",
      "<Clover> Search triage inbox",
      "<Clover> I couldn’t match that to anything in town. Try a number, a name or a state such as failing.",
      "<Clover> I can only find things in town, not change them. Try a search such as failing checks.",
      "<Clover> I couldn’t match that to anything in town. Try a number, a name or a state such as failing.",
      "<Clover> Search triage inbox",
      "<Clover> I couldn’t match that to anything in town. Try a number, a name or a state such as failing.",
    ],
    dialogs: 0,
  });
});
