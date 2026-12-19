import assert from "node:assert/strict";
import { createScreen } from "../src/engine/townbyte/screen.js";
import { cityTest } from "./city-browser.mjs";

cityTest("PromptByte retries failed workers without losing the last accepted game or undo history", async ({ evaluate }) => {
  const result = await evaluate(async window => {
    const v = window.town.viewer;
    v.update({ name: "sample/retry" });
    v.inspect("branch");
    const Worker = window.Worker;
    const workers = [];
    let attempts = 0;
    window.Worker = class extends Worker {
      constructor(url, options) {
        if (options?.name === "promptbyte" && ++attempts === 1) throw Error("Worker blocked");
        super(url, options);
        if (options?.name === "promptbyte") workers.push(this);
      }
    };
    try {
      v.el.querySelector('[data-control="promptbyte.edit"]').click();
      const dialog = v.el.querySelector(".ccity-pb-game");
      const alert = dialog.querySelector("[role=alert]");
      const button = label => [...dialog.querySelectorAll("button")].find(b => b.offsetWidth && (b.ariaLabel || b.textContent) === label);
      const source = () => dialog.querySelector("details pre").textContent;
      const wait = async check => {
        for (let i = 0; i < 150; i++) {
          if (check()) return;
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        throw Error(dialog.innerText);
      };
      const first = alert.textContent;
      button("Retry").click();
      await wait(() => button("Clear 15") && dialog.innerText.includes("Playing"));
      const blank = source();
      const tools = [...dialog.querySelectorAll(".pb-stage .pb-tools button")].map(b => b.ariaLabel || b.textContent);
        dialog.querySelector('[data-block="arg0:value"]').click();
      button("Color 14").click();
      button("Done").click();
      button("Apply rule").click();
      await wait(() => source().includes("clear(14)"));
      const edited = source();
      workers.at(-1).dispatchEvent(new Event("error"));
      const message = alert.textContent;
      dialog.querySelector('[aria-label="Undo"]').click();
      const blocked = !button("Open .tb") && !button("Apply rule") && alert.textContent === message;
      button("Retry").click();
      await wait(() => button("Undo") && dialog.innerText.includes("Playing"));
      const restored = source() === edited && !alert.textContent;
      button("Undo").click();
      await wait(() => source() === blank);
      return { first, message, blocked, restored, attempts, tools };
    } finally { window.Worker = Worker; }
  });
  assert.match(result.first, /Worker blocked/);
  assert.match(result.message, /Cannot load PromptByte: .*worker.*Retry/);
  assert.doesNotMatch(result.message, /undefined/);
  assert.deepEqual([result.blocked, result.restored, result.attempts], [true, true, 3]);
  assert.deepEqual(result.tools, ["Undo", "Redo", "Open .tb", "Download main.tb", "Open pull request"]);
});

cityTest("PromptByte proposes an edited game without publishing it and traces only stable controls", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, RepoTown, document, frames2 }) => {
    const v = town.viewer;
    v.update({ name: "sample/archanoid" });
    v.inspect("branch");
    const edit = v.el.querySelector('[data-control="promptbyte.edit"]');
    edit.click();
    const dialog = v.el.querySelector(".ccity-pb-game");
    const propose = dialog.querySelector('[data-control="promptbyte.propose"]');
    const button = label => [...dialog.querySelectorAll("button")].find(b => b.ariaLabel === label);
    const nav = () => RepoTown.query("town", { what: "navigation" });
    const wait = async check => {
      for (let i = 0; i < 120; i++) {
        if (check()) return;
        await frames2();
      }
      throw Error(v.el.innerText);
    };
    await wait(() => button("Clear 15"));
    const blank = propose.disabled;
    const value = dialog.querySelector('[data-block="arg0:value"]');
    value.focus();
    value.click();
    const lifting = nav();
    button("Color 14").click();
    button("Done").click();
    button("Apply rule").click();
    await wait(() => !propose.disabled);
    button("Undo").click();
    await wait(() => button("Clear 15"));
    const undone = propose.disabled;
    button("Redo").click();
    await wait(() => !propose.disabled);
    const before = v.world.model.entities.filter(e => e.kind === "pull").length;
    propose.focus();
    propose.click();
    await wait(() => !dialog.isConnected && nav().inspected?.startsWith("townbyte-pr-"));
    const after = nav();
    const pr = v.world.model.byId.get(after.inspected);
    return { blank, undone, before, lifting: lifting.controls.map(c => c.id), focus: lifting.focused,
      steps: [...after.items].reverse().filter(row => row.type.endsWith("PromptByte")).map(row => [row.type, row.id]),
      pr: [pr.state, pr.author, pr.files[0].content], main: v.world.model.branch.files ?? null,
      preview: !!v.el.querySelector(".ccity-details[open] canvas"), focusInPR: v.el.querySelector(".ccity-details").contains(document.activeElement) };
  });
  assert.deepEqual(result, {
    blank: true, undone: true, before: 0, lifting: ["promptbyte.close", "promptbyte.apply", "promptbyte.propose"],
    focus: { role: "button", id: "arg0:value", label: null },
    steps: [["openPromptByte", "branch"], ...Array.from({ length: 3 }, () => ["updatePromptByte", "branch"]), ["closePromptByte", "branch"]],
    pr: ["open", "You", "while 1:\n    clear(14)\n    flip()\n"], main: null, preview: true, focusInPR: true,
  });
});

cityTest("PromptByte offers an undoable On start rule for an unset color variable", async ({ evaluate }) => {
  const result = await evaluate(async ({ town }) => {
    const v = town.viewer;
    v.update({ name: "sample/light" });
    v.inspect("branch");
    v.el.querySelector('[data-control="promptbyte.edit"]').click();
    const dialog = v.el.querySelector(".ccity-pb-game");
    const button = label => [...dialog.querySelectorAll("button")].find(b => b.offsetWidth && (b.ariaLabel || b.textContent) === label);
    const code = () => dialog.querySelector("details pre").textContent;
    async function wait(check) {
      for (let i = 0; i < 150; i++) {
        if (check()) return;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      throw Error(dialog.innerText);
    }
    await wait(() => button("Clear 15"));
    dialog.querySelector('[data-block="arg0:value"]').click();
    for (const key of "15-10*(x%2)") button("Done").dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    button("Done").click();
    button("Apply rule").click();
    await wait(() => dialog.innerText.includes("Set x before reading it."));
    const broken = code();
    const fix = "Add On start: Set x to 0";
    button(fix).click();
    await wait(() => button("Set x, 0") && dialog.innerText.includes("Playing"));
    const repaired = code();
    const gl = dialog.querySelector("canvas").getContext("webgl"), pixel = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const clean = !button(fix) && !dialog.querySelector("[role=alert]").textContent;
    button("Undo").click();
    await wait(() => button(fix));
    return { broken, repaired, clean, pixel: [...pixel], undone: code() };
  });
  assert.ok(result.broken.startsWith("while 1:\n    clear(15-10*(x%2))"));
  assert.equal(result.repaired, `x = 0\n${result.broken}`);
  assert.deepEqual(result.pixel, [0, 0, 0, 255]);
  assert.ok(result.clean);
  assert.equal(result.undone, result.broken);
});

cityTest("Five Taps: pan and zoom to Capital, build a counter, play and restart", async ({ navigate, send, evaluate }) => {
  const config = { data: { name: "sample/five-taps" }, game: { game: "town", seed: "five-taps" } };
  await navigate(`?config=${encodeURIComponent(JSON.stringify(config))}&cityTime`);
  assert.equal(await evaluate(async ({ town, RepoTown }) => {
    await town.viewer.ui.ready;
    return RepoTown.query("town", { what: "state" }).live;
  }), false);
  const mouse = (type, x, y, options = {}) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, ...options });
  const tap = async ({ x, y }, modifiers = 0) => {
    await mouse("mousePressed", x, y, { modifiers });
    await mouse("mouseReleased", x, y, { modifiers });
  };
  const enter = async () => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter",
      windowsVirtualKeyCode: 13, text: type === "keyDown" ? "\r" : "" });
  };
  const click = async (label, shift = false) => tap(await evaluate(async ({ document }, label) => {
    for (let i = 0; i < 100; i++) {
      const control = [...document.querySelectorAll("button")].find(b => b.offsetWidth && !b.disabled &&
        (b.ariaLabel || b.innerText) === label);
      if (control) {
        control.scrollIntoView({ block: "nearest" });
        const rect = control.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw Error(`Missing ${label}: ${document.querySelector("dialog[open]:last-of-type")?.innerText}`);
  }, label), shift ? 8 : 0);
  await mouse("mousePressed", 600, 400);
  await mouse("mouseMoved", 665, 350, { buttons: 1 });
  await mouse("mouseReleased", 665, 350);
  await mouse("mouseWheel", 600, 400, { button: "none", deltaX: 0, deltaY: -120 });
  const capital = () => evaluate(async ({ town }) => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return town.viewer.locate("branch");
  });
  await tap(await capital());
  if (!await evaluate(({ document }) => !!document.querySelector("dialog[open]"))) await tap(await capital());
  await click("Code");
  await click("Create TownByte game");
  await click("Add rule to On start");
  await click("Do · Set", true);
  await click("Value: 76 · Value, slot 4: pick up");
  await click("0");
  const focused = () => evaluate(({ document }) => document.activeElement.ariaLabel);
  assert.equal(await focused(), "Done");
  await enter();
  assert.equal(await focused(), "Apply rule");
  assert.equal(await evaluate(({ document }) => document.querySelector(".pb-stage details pre").textContent.includes("x =")), false);
  await enter();
  await click("Set x, 0");
  await click("Add rule to Game loop");
  await click("When · Press A", true);
  await click("Do · Change", true);
  await click("Apply rule");
  await click("When pressed(A): Change x, 1");
  await click("Add rule to Game loop");
  await click("Do · Draw #", true);
  await click("Value: 0 · Value, slot 3: pick up");
  await click("x");
  await click("Done");
  await click("Apply rule");
  await click("Draw # x, 4, 4, 1");
  // Wait for each displayed digit: two presses in one preview tick are a single edge.
  async function digit(value) {
    const screen = createScreen();
    screen.number(value, 0, 0, 1);
    screen.flip();
    const expected = Array.from({ length: 35 }, (_, i) => {
      const x = i % 5, y = 6 - Math.floor(i / 5);
      return (screen.front[y * 80 + (x >> 1)] >> (x % 2 ? 0 : 4)) & 15;
    }).join(",");
    assert.equal(await evaluate(async ({ document }, expected) => {
      const gl = document.querySelector(".pb-stage canvas").getContext("webgl");
      const pixels = new Uint8Array(5 * 7 * 4);
      let glyph;
      for (let i = 0; i < 100; i++) {
        gl.readPixels(4, 120 - 4 - 7, 5, 7, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        glyph = pixels.filter((_, i) => i % 4 === 0).map(red => red ? 1 : 15).join(",");
        if (glyph === expected) break;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      return glyph;
    }, expected), expected, `preview displays ${value}`);
  }
  await digit(0);
  for (let i = 1; i <= 5; i++) { await click("A"); await digit(i); }
  await click("Restart");
  await digit(0);
  await click("Close PromptByte");
  await click("Resume TownByte draft");
  await click("Draw # x, 4, 4, 1");
  await click("Value: x · Value, slot 3: pick up");
  await evaluate(({ document }) => document.querySelector('[data-value="2"]').focus());
  await enter();
  assert.equal(await focused(), "2");
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: " ", code: "Space",
    windowsVirtualKeyCode: 32, text: type === "keyDown" ? " " : "" });
  await click("Done");
  await click("Value: 22 · Value, slot 3: pick up");
});

cityTest("PromptByte crafts a local loop from inventory blocks without changing the inspected game", async ({ evaluate, send }) => {
  const original = "x = 76\nwhile 1:\n    clear(15)\n    rect(x, 108, 8, 4, 7)\n    flip()\n";
  const result = await evaluate(async (window, content) => {
    const v = window.town.viewer;
    v.update({ name: "town/tiles", branch: { files: [{ path: "main.tb", content }] } });
    v.inspect("branch");
    const open = () => v.el.querySelector('[data-control="promptbyte.edit"]').click();
    open();
    const editor = () => v.el.querySelector(".ccity-pb-game[open]");
    const find = selector => editor().querySelector(selector);
    const click = selector => find(selector).click();
    const code = () => find(".pb-stage details pre").textContent;
    async function wait(check) {
      for (let i = 0; i < 200; i++) {
        if (check()) return;
        await new Promise(resolve => window.setTimeout(resolve, 25));
      }
      throw Error(editor()?.innerText ?? "Editor closed");
    }
    const pixel = () => {
      const gl = find("canvas").getContext("webgl"), rgba = new Uint8Array(4);
      gl.readPixels(76, 11, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return [...rgba.slice(0, 3)].join(",");
    };
    await wait(() => code() === content && pixel() === "120,220,82");
    const craft = () => click(".ccity-wf-result");
    click('.pb-program [aria-label^="Rect"]');
    click('[data-block="arg2:value"]');
    click('[data-value="2"]');
    click('[data-value="+"]');
    craft();
    await wait(() => find("[role=alert]").textContent);
    const unchanged = code() === content;
    click('[data-block="arg2:value"]');
    click('[data-value="1"]');
    click('[data-value="0"]');
    click('[data-value="."]');
    click('[data-value="5"]');
    click('[aria-label="Done"]');
    click('[data-block="arg4:value"]');
    click('[aria-label="Color 3"]');
    craft();
    await wait(() => code().includes("10.5, 4, 3") && pixel() === "255,147,196");
    click('[aria-label="Add rule to Game loop"]');
    click('[data-inv="do:change"]');
    click(".ccity-wf-empty");
    const transfer = new DataTransfer();
    find('[data-inv="when:held-RIGHT"]').dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: transfer }));
    find('[data-slot][data-kind="when"]').dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer: transfer }));
    click('[data-block="arg1:value"]');
    for (const key of "-.5") find(".ccity-wf").dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    const uncrafted = !code().includes("held");
    craft();
    await wait(() => code().includes("if held(RIGHT):"));
    const edited = code();
    click('[aria-label="Undo"]');
    await wait(() => !code().includes("held"));
    click('[aria-label="Redo"]');
    await wait(() => code() === edited);
    click("header button");
    await wait(() => !v.el.querySelector(".ccity-pb-game"));
    open();
    await wait(() => code() === edited);
    return [unchanged, uncrafted, code(), v.model.branch.files[0].content];
  }, original);
  assert.deepEqual(result, [true, true, original.replace("8, 4, 7", "10.5, 4, 3").replace("    flip()", "    if held(RIGHT):\n        x = x - .5\n    flip()"), original]);
  await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 720, deviceScaleFactor: 1, mobile: false });
  assert.equal(await evaluate(({ document }) => {
    const dialog = document.querySelector(".ccity-pb-game");
    const fits = dialog.scrollWidth <= dialog.clientWidth;
    dialog.querySelector('[data-inv="do:rect"]').focus();
    return fits;
  }), true);
  const press = async key => {
    const code = key === "Enter" ? 13 : 27;
    await send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: code, text: code === 13 ? "\r" : "" });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code });
  };
  await press("Enter");
  assert.ok(await evaluate(({ document }) => !!document.querySelector(".ccity-pb-game .ccity-wf-holding")));
  await press("Escape");
  assert.ok(await evaluate(({ document }) => !!document.querySelector(".ccity-pb-game[open] .ccity-wf:not(.ccity-wf-holding)")));
  await press("Escape");
  assert.ok(await evaluate(({ document }) => !document.querySelector(".ccity-pb-game[open]") && !!document.querySelector(".ccity-details[open]")));
});

cityTest("a Pages Actions run shows its latest build and links to the published TownByte snapshot", async ({ evaluate, send }) => {
  const point = await evaluate(({ town, RepoTown }) => {
    const v = town.viewer;
    const files = content => [{path:"main.tb", content}];
    v.update({name:"town/pages", branch:{files:files("clear(7)\nflip()")},
      runs:[{id:"pages",status:"success",workflow:{on:["workflow_dispatch"],jobs:[{id:"deploy"}]}},
            {id:"test",status:"success",workflow:{on:["workflow_dispatch"],jobs:[{id:"test"}]}}],
      deployments:[{id:"site",environment:"github-pages",status:"success"}]});
    const next = RepoTown.toState(v.world.model);
    next.branch.files = files("clear(2)\nflip()");
    v.update(next);
    v.fit();
    const { x, y } = v.locate("pages"), rect = v.el.querySelector("canvas.ccity-gl").getBoundingClientRect();
    return { x: rect.x + x, y: rect.y + y };
  });
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  }
  const result = await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer;
    const dialog = v.el.querySelector(".ccity-details[open]"), run = dialog.querySelector(".ccity-run");
    const build = [!!dialog.querySelector(".ccity-byte"), run.querySelector("header").textContent,
      [...run.querySelectorAll("[data-job]")].map(job => job.dataset.job + ":" + job.dataset.state),
      run.querySelector(".ccity-run-logs pre").textContent];
    run.querySelector('[data-control="run.deployment"]').click();
    v.world.step();
    const panel = v.el.querySelector(".ccity-byte");
    for (let i=0; i<100 && panel?.querySelector("strong").textContent !== "Finished"; i++) await frames2();
    const file = () => {
      const tab = v.el.querySelector('.ccity-details [role=tab][id$="-files"]');
      tab.click();
      return document.getElementById(tab.getAttribute("aria-controls")).querySelector("details[open] pre").textContent;
    };
    const published = [panel?.querySelector("strong").textContent, file(),
      v.el.querySelector('.ccity-details [role=tablist]').getAttribute("aria-label")];
    v.inspect("test");
    return [build, published, !!v.el.querySelector(".ccity-byte"), !!v.el.querySelector(".ccity-run ul:not([hidden]) [data-control='run.deployment']")];
  });
  assert.deepEqual(result, [[false, "Latest run · Success", ["deploy:success"],
    "▸ deploy\n  Set up job on ubuntu-latest\n  ✓ Run actions/deploy-pages@v4\n  Complete job"],
    ["Finished", "clear(7)\nflip()", "Deployment"], false, false]);
});

cityTest("Town Hall highlights incomplete .tb source without interpreting markup or changing text", async ({ evaluate }) => {
  const content = "if held(A) and x >= 2.5e-1:  # <b>flip()</b>\n    clear(";
  const result = await evaluate(({ town }, content) => {
    const v = town.viewer;
    v.update({ name:"town/code", branch:{ files:[{ path:"example.tb", content:content }] } });
    v.inspect("branch");
    v.el.querySelector('.ccity-details[open] [role=tab]:last-child').click();
    const pane = v.el.querySelector(".ccity-source");
    pane.querySelector("[aria-live] button").click();
    const pre = pane.querySelector("pre");
    const tokens = name => [...pre.querySelectorAll(".ccity-tb-" + name)].map(s => s.textContent);
    return [pre.textContent, !!pre.querySelector("b"), ...["keyword","function","constant","comment"].map(tokens)];
  }, content);
  assert.deepEqual(result, [content, false, ["if", "and", ">="], ["held", "clear"], ["A", "2.5e-1"], ["# <b>flip()</b>"]]);
});

cityTest("PR Files shows main.rb as text and follows the inspected head without falling back to main", async ({ evaluate }) => {
  const result = await evaluate(({ town, document }) => {
    const v = town.viewer;
    const data = { name: "town/files", branch: { files: [{ path: "main.rb", content: "base" }] },
      pulls: [{ id: "change", files: [{ path: "README", content: "notes" }, { path: "main.rb", content: 'puts "<b>hello</b>"' }] }] };
    v.update(data);
    v.inspect("change");
    const tab = v.el.querySelector('.ccity-details [role=tab][id$="-files"]');
    tab.click();
    const panel = document.getElementById(tab.getAttribute("aria-controls"));
    const opened = () => panel.querySelector("details[open]");
    const before = [opened().querySelector("summary").textContent, opened().querySelector("pre").textContent, !!panel.querySelector("b")];
    data.pulls[0].files[1].content = "updated";
    v.update(data);
    const updated = opened().querySelector("pre").textContent;
    data.pulls[0].files = [];
    v.update(data);
    return [...before, updated, panel.innerText, tab.getAttribute("aria-selected")];
  });
  assert.deepEqual(result, ["main.rb", 'puts "<b>hello</b>"', false, "updated", "No files in this revision.", "true"]);
});

cityTest("TownByte presents all palette entries and all four corners after WebGL restoration", async ({ evaluate }) => {
  const source = ["clear(0)", ...Array.from({ length: 16 }, (_, i) => `rect(${i},0,1,1,${i})`),
    "rect(159,0,1,1,2)", "rect(0,119,1,1,3)", "rect(159,119,1,1,4)", "flip()"].join("\n");
  const result = await evaluate(async ({ town, frames2 }, source) => {
    const v = town.viewer;
    v.update({name:"town/palette", branch:{files:[{path:"main.tb",content:source}]}});
    v.inspect("branch"); v.world.step();
    const panel = v.el.querySelector(".ccity-byte");
    async function wait(state) {
      for (let i=0; i<60; i++) {
        if (panel.querySelector("strong").textContent === state) return;
        await frames2();
      }
      throw Error(panel.innerText);
    }
    await wait("Finished");
    const gl = panel.querySelector("canvas").getContext("webgl");
    function read() {
      const data = new Uint8Array(160*120*4);
      gl.readPixels(0,0,160,120,gl.RGBA,gl.UNSIGNED_BYTE,data);
      const rgb = i => [...data.slice(i*4,i*4+3)].map(n=>n.toString(16).padStart(2,"0")).join("");
      return [...Array.from({length:16},(_,i)=>rgb(119*160+i)),rgb(19199),rgb(0),rgb(159)];
    }
    const before = read(), ext = gl.getExtension("WEBGL_lose_context");
    ext.loseContext(); await wait("Unavailable");
    ext.restoreContext(); await wait("Finished");
    return [before,read()];
  }, source);
  const expected = ["000000", "ffffff", "ff2121", "ff93c4", "ff8135", "fff609", "249ca3", "78dc52",
    "003fad", "87f2ff", "8e2ec4", "a4839f", "5c406c", "e5cdc4", "91463d", "000000", "ff2121", "ff93c4", "ff8135"];
  assert.deepEqual(result, [expected, expected]);
});

cityTest("TownByte previews worker edits and resolves a conflict without changing the running PR until publication", async ({ evaluate }) => {
  const out = await evaluate(async ({ town, RepoTown, frames2 }) => {
    const v = town.viewer, files = content => [{ path:"main.tb", content }];
    const base = "clear(1)\nflip()\n";
    const rule = { version:1, id:"pink", edits:[{ match:{kind:"call", name:"clear"}, replace:{args:[3]} }] };
    const edit = await RepoTown.editTownByte({ id:"base", source:base }, "base", rule, "preview");
    const pr = (id, content) => ({ id, title:id, files:files(content), review:"approved" });
    v.update({ name:"town/conflict", branch:{files:files(base)},
      pulls:[pr("green","clear(7)\nflip()\n"),pr("pink",edit.revision.source)] });
    v.world.merge("green"); v.sync(); v.inspect("pink"); v.world.step();
    const panel = v.el.querySelector(".ccity-byte");
    const conflicts = panel.querySelector(".ccity-byte-conflicts");
    conflicts.open = true;
    for (let i = 0; i < 60 && panel.querySelector("strong").textContent !== "Finished"; i++) await frames2();
    const before = [panel.querySelector("strong").textContent, conflicts.querySelectorAll("pre .ccity-tb-function").length,
      ...[...conflicts.querySelectorAll("pre")].map(p => p.textContent)];
    conflicts.querySelector("select").value = "main";
    conflicts.querySelector("button").click();
    await frames2();
    const pull = v.world.resolve("pink");
    return [edit.status, before, conflicts.hidden, pull.files[0].content, pull.review, v.world.model.branch.files[0].content];
  });
  assert.deepEqual(out, ["APPLIED", ["Finished", 3, "clear(1)\n", "clear(7)\n", "clear(3)\n"],
    true, "clear(7)\nflip()\n", "pending", "clear(7)\nflip()\n"]);
});

cityTest("TownByte plays the selected revision on world ticks and never paints over a broken PR", async ({ evaluate, send }) => {
  const source = `while 1:
    clear(15)
    rect(0, 0, 1, 1, 7)
    rect(1, 0, 1, 1, 3)
    if held(RIGHT):
        rect(159, 119, 1, 1, 5)
    flip()`;
  const data = { name: "town/byte", branch: { files: [{ path: "main.tb", content: source }] },
    pulls: [{ id: "change", title: "Change speed", files: [{ path: "main.tb", content: "while 1" }] }] };
  await evaluate(async (window, initialData) => {
    window.v = window.town.viewer;
    window.data = initialData;
    window.panel = () => window.v.el.querySelector(".ccity-byte");
    window.statusOf = () => window.panel()?.querySelector("strong").textContent;
    window.wait = async check => {
      for (let i = 0; i < 100; i++) { if (check()) return; await window.frames2(); }
      throw Error("Timed out: " + window.panel()?.innerText);
    };
    window.pixel = (x, y) => {
      const gl = window.panel().querySelector("canvas").getContext("webgl"), rgba = new Uint8Array(4);
      gl.readPixels(x,119-y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
      return [...rgba].slice(0,3).join(",");
    };
    window.v.update(window.data);
    window.v.inspect("branch");
    await window.wait(() => window.statusOf() === "Playing");
    window.v.world.step();
    await window.wait(() => window.pixel(0,0) === "120,220,82");
  }, data);
  assert.deepEqual(await evaluate(({ pixel, document, panel }) => [pixel(1,0),pixel(159,119),document.activeElement === panel().querySelector("canvas")]),
    ["255,147,196", "0,0,0", true]);
  await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 667, deviceScaleFactor: 1, mobile: false });
  const point = await evaluate(window => {
    const { panel, document } = window;
    const buttons = [...panel().querySelectorAll(".ccity-byte-pad button")];
    const right = buttons.find(b => b.ariaLabel === "Right").getBoundingClientRect();
    const device = panel().querySelector(".ccity-byte-shell");
    const shell = device.getBoundingClientRect();
    const led = device.querySelector(".ccity-byte-led").getBoundingClientRect();
    const screen = panel().querySelector("canvas").getBoundingClientRect();
    const controls = [...panel().querySelectorAll(".ccity-byte-controls button")];
    window.hardware = () => [...panel().querySelectorAll(".ccity-byte-shell, .ccity-byte-led, .ccity-byte-display, .ccity-byte-controls button")]
      .map(el => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    window.indicator = () => panel().querySelector(".ccity-byte-led").title;
    return { x: right.x + right.width / 2, y: right.y + right.height / 2,
      hardware: window.hardware(), state: window.indicator(), stepDisabled: panel().querySelector(".ccity-byte-tools button:nth-child(2)").disabled,
      fullHeader: led.top > shell.top && led.bottom < screen.top && [screen.left, screen.right].every(x =>
        device.contains(document.elementFromPoint(x, led.y + led.height / 2))),
      fits: shell.height > shell.width && Math.abs(screen.width * 0.75 - screen.height) < 1 &&
        controls.length === 9 && controls.every(b => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.left >= shell.left && r.right <= shell.right && r.top >= screen.bottom && r.bottom <= shell.bottom;
        }),
      icons: buttons.filter(b => b.querySelector("svg.ccity-oct path") && b.offsetWidth === b.offsetHeight).length };
  });
  assert.ok(point.fits, "the portrait console fits the 4:3 display and all controls on a phone");
  assert.ok(point.fullHeader, "the shell spans the full screen width at the status LED");
  assert.equal(point.state, "Playing");
  assert.equal(point.stepDisabled, true);
  assert.equal(point.icons, 4);
  const mouse = type => send("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, button: "left", clickCount: 1 });
  await mouse("mousePressed");
  await evaluate(async ({ frames2, v, wait, pixel }) => { await frames2(); v.world.step(); await wait(() => pixel(159,119) === "255,246,9"); });
  await mouse("mouseReleased");
  await evaluate(async ({ frames2, v, wait, pixel }) => { await frames2(); v.world.step(); await wait(() => pixel(159,119) === "0,0,0"); });
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight" });
  await evaluate(async ({ frames2, v, wait, pixel, panel, statusOf }) => {
    await frames2();
    v.world.step();
    await wait(() => pixel(159,119) === "255,246,9");
    panel().querySelector(".ccity-byte-tools button").click();
    await wait(() => statusOf() === "Paused");
    panel().querySelector(".ccity-byte-tools button:nth-child(2)").click();
    await wait(() => panel().innerText.includes("Next: main.tb:2"));
  });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight" });
  assert.deepEqual(await evaluate(({ indicator, hardware }) => [indicator(), hardware()]), ["Paused", point.hardware], "pausing and stepping do not move the hardware");
  assert.deepEqual(await evaluate(async ({ panel, wait, statusOf, pixel, v, document, data, indicator, hardware }) => {
    const canvas = panel().querySelector("canvas");
    const ext = canvas.getContext("webgl").getExtension("WEBGL_lose_context");
    ext.loseContext();
    await wait(() => statusOf() === "Unavailable");
    const offline = [indicator(), hardware(), !panel().querySelector(".ccity-byte-controls button:enabled")];
    ext.restoreContext();
    await wait(() => statusOf() === "Paused");
    const restored = pixel(159,119);
    panel().querySelector(".ccity-byte-tools button:last-child").click();
    await wait(() => statusOf() === "Playing" && pixel(0,0) === "0,0,0");
    v.inspect("change");
    await wait(() => statusOf() === "Broken");
    const error = panel().querySelector("pre").textContent;
    panel().querySelector("pre button").click();
    const highlighted = document.activeElement === panel().querySelector("mark") &&
      document.activeElement.querySelector(".ccity-tb-keyword")?.textContent === "while";
    const hidden = panel().querySelector("canvas").hidden;
    data.pulls[0].files[0].content = "clear(2)\nflip()";
    v.update(data);
    v.world.step();
    await wait(() => statusOf() === "Finished");
    const fixed = pixel(0,0);
    data.pulls[0].files = [];
    v.update(data);
    await wait(() => statusOf() === "Missing source");
    v.el.querySelector(".ccity-details [role=tab]:last-child").click();
    return [offline, restored, error.split(" ")[0], highlighted, hidden, fixed, panel().hidden];
  }), [["Unavailable", point.hardware, true], "255,246,9", "main.tb:1:8", true, true, "255,33,33", true]);
});

cityTest("TownByte shares a city worker run with a room viewer, transfers control and releases the final subscription", async ({ evaluate }) => {
  const result = await evaluate(async ({ RepoTown, document, frames2 }) => {
    const files = [{path:"main.tb", content:"x = 1\nwhile 1:\n    x = x + 1\n    clear(7)\n    flip()"}];
    const server = RepoTown.spawn({ data: {branch: {files}, pulls:[{id:"p",files}]} });
    await server.ready;
    /** @type {{ message(from: string, data: string): void, leave(id: string): void }} */
    let handlers;
    let deliver;
    const hosted = RepoTown.hostRoom(server, {room:{pipe(_channel, events) {
      handlers = events;
      return {send(_to, data) { deliver(data); }, close() {}};
    }}});
    const guest = RepoTown.connect({
      post(data) { handlers.message("second", data); },
      listen(fn) { deliver = fn; return () => {}; }
    }, {id:"second"});
    const views = [], boxes = [];
    async function open(id, ref) {
      const client = id === "second" ? guest : server.connect({id});
      await client.ready;
      const box = document.createElement("div");
      boxes.push(box); document.body.append(box);
      const view = RepoTown.view(box, null, {world:client, renderer:"none"});
      views.push(view);
      view.inspect(ref);
      return box;
    }
    const wait = async (box, text) => {
      for (let i=0; i<100; i++) {
        if (box.querySelector(".ccity-byte strong")?.textContent === text) return;
        await frames2();
      }
      throw Error(text + ": " + box.querySelector(".ccity-byte")?.innerText);
    };
    try {
      const a = await open("first","branch");
      await wait(a,"Playing");
      const b = await open("second","p");
      await wait(b,"Spectating");
      const button = box => box.querySelector(".ccity-byte-tools button");
      const locked = button(b).disabled;
      const gl = b.querySelector(".ccity-byte canvas").getContext("webgl");
      const pixel = new Uint8Array(4);
      for (let i = 0; i < 60 && !pixel[1]; i++) {
        await frames2();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      }
      views[0].closeInspector();
      await wait(b,"Playing");
      button(b).click();
      await wait(b,"Paused");
      views[1].closeInspector();
      await frames2();
      views[1].inspect("p");
      await wait(b,"Playing");
      const unlocked = !button(b).disabled;
      views[0].inspect("branch");
      await wait(a,"Spectating");
      handlers.leave("second");
      await wait(a,"Playing");
      const client = views[0].world;
      await client.transact([{op:"merge",key:"branch",value:{files:[{path:"main.tb",content:"while 1"}]}}]);
      await wait(a,"Broken");
      return [locked,unlocked,[...pixel],a.querySelector(".ccity-byte pre button").textContent];
    } finally {
      for (const v of views) v.destroy();
      for (const box of boxes) box.remove();
      guest.close();
      hosted.close();
      server.terminate();
    }
  });
  assert.deepEqual(result, [true, true, [120, 220, 82, 255], "main.tb:1:8"]);
});
