import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { findChrome, launch, serve } from "../scripts/browser.mjs";
import { toCityData } from "../src/server/real.mjs";

const chrome = findChrome();
test("repo city renders GitHub-branded WebGL, picks, rotates, themes, updates and falls back", {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 60000,
}, async () => {
  const server = await serve(fileURLToPath(new URL("../public/", import.meta.url)));
  const browser = launch(chrome, []);
  try {
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => browser.send(method, params, sessionId);
    const evaluate = async expression => {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      assert.equal(exceptionDetails, undefined, exceptionDetails?.exception?.description || exceptionDetails?.text);
      return result.value;
    };
    await send("Page.enable");
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.errors=[];addEventListener("error",e=>errors.push(e.message));addEventListener("unhandledrejection",e=>errors.push(String(e.reason)));` });
    await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 2, mobile: false });
    const loaded = new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
    await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
    await loaded;
    await evaluate(`town.viewer.pause(true); window.frames2 = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      Promise.all([...town.viewer.el.querySelectorAll("img.ccity-face")].map(i => i.decode().catch(() => {}))).then(frames2)`);

    const budget = await evaluate(`(() => {
      const box = document.createElement("div"); document.body.append(box);
      let notify;
      const live = { mode: "read", repo: "octo/live", data: { name: "octo/live" }, version: 1, labels: [],
        act: async () => ({}), on(fn) { notify = fn; return () => {}; }, start() {}, stop() {} };
      const v = RepoTown.view(box, null, { live, renderer: "none", sound: false });
      live.rateLimits = { rest: { remaining: 80, limit: 100, reset: 100 }, graphql: { remaining: 5, limit: 500, reset: 100, low: true } };
      notify();
      const out = { stats: v.el.querySelector(".ccity-stats").textContent, alert: v.el.querySelector(".ccity-budget").textContent,
        points: v.world.rateLimits.graphql.remaining };
      live.rateLimits.graphql = { remaining: 500, limit: 500, reset: 200, low: false };
      notify();
      out.recovered = v.el.querySelector(".ccity-budget").textContent;
      v.destroy(); box.remove();
      return out;
    })()`);
    assert.match(budget.stats, /80\/100REST.*5\/500GraphQL/);
    assert.equal(budget.points, 5);
    assert.match(budget.alert, /GraphQL low: polling slowed/);
    assert.equal(budget.recovered, "");

    const initial = await evaluate(`({ stats: town.viewer.stats(), errors: window.errors,
      octicons: town.viewer.el.querySelectorAll(".ccity-stats svg.ccity-oct path").length,
      faces: [...town.viewer.el.querySelectorAll(".ccity-stats img.ccity-face")].filter(i => i.naturalWidth > 0).length })`);
    assert.deepEqual(initial.errors, []);
    assert.equal(initial.stats.renderer, "webgl");
    assert.ok(initial.stats.entities > 10 && initial.stats.triangles > 1000);
    assert.ok(initial.octicons >= 6, "HUD vital signs carry Octicons");
    assert.equal(initial.faces, 2, "HUD shows the Mona and Ducky avatars");

    // Count GitHub state colours in the rendered frame: purple (merged/done), green (open/ok) and the background.
    const colours = expression => evaluate(`new Promise(resolve => {
      const img = new Image(); img.onload = () => {
        const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
        const ctx = c.getContext("2d"); ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data, near = (i, [r, g, b]) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 40;
        let done = 0, open = 0;
        for (let i = 0; i < d.length; i += 4) { if (near(i, [171, 125, 248]) || near(i, [130, 80, 223])) done++; if (near(i, [63, 185, 80]) || near(i, [26, 127, 55])) open++; }
        resolve({ done, open, corner: [d[0], d[1], d[2]] });
      };
      img.src = ${expression};
    })`);
    const night = await colours("town.viewer.snapshot()");
    assert.ok(night.done > 500, `merged towers and signs are Primer purple (${night.done})`);
    assert.ok(night.open > 200, `open signs are Primer green (${night.open})`);

    // Buildings that report a health carry a HUD progress bar coloured by it; floors of a feature do not.
    const bars = await evaluate(`(async () => {
      const box = document.createElement("div"); box.style.cssText = "position:fixed;left:0;top:0;width:800px;height:600px"; document.body.append(box);
      const v = RepoTown.view(box, { name: "octo/health", features: [{ id: "f", title: "Feature" }], pulls: [
        { id: "a", title: "Sound", state: "merged", feature: "f", health: 90 }, { id: "b", title: "Worn", state: "merged", feature: "f", health: 70 },
        { id: "t", title: "Shoddy tower", state: "open", health: 30 }, { id: "u", title: "Unrated tower", state: "open" }] }, { motion: false, links: false });
      v.fit(); await frames2(); v.snapshot();
      const labels = v.el.querySelector("canvas.ccity-labels"), ratio = labels.width / labels.clientWidth, ctx = labels.getContext("2d");
      const out = v.healthBars().map(b => {
        const d = ctx.getImageData(Math.round((b.x - b.width / 2 + 2) * ratio), Math.round(b.y * ratio), 1, 1).data;
        return { id: b.id, health: b.health, pixel: [d[0], d[1], d[2]] };
      });
      v.destroy(); box.remove(); return out;
    })()`);
    assert.deepEqual(bars.map(b => [b.id, b.health]).sort(), [["f", 80], ["t", 30]], "the feature and the rated tower show their health; floors and unrated towers do not");
    const tone = { f: [63, 185, 80], t: [248, 81, 73] };
    for (const b of bars) assert.ok(b.pixel.every((v, i) => Math.abs(v - tone[b.id][i]) < 40), `${b.id} bar is filled with its health colour (${b.pixel})`);

    // Real pointer input selects the building under the cursor (the first one not covered by a HUD panel); locate() is in
    // unscaled canvas pixels.
    const { at, hit } = await evaluate(`(() => {
      const canvas = town.viewer.el.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect();
      for (const e of town.viewer.model.entities) {
        if (e.kind === "hall") continue;
        const p = town.viewer.locate(e.id), scale = r.width / canvas.clientWidth, at = { x: r.x + p.x * scale, y: r.y + p.y * scale };
        if (document.elementFromPoint(at.x, at.y) === canvas) return { at, hit: town.viewer.pick(p.x, p.y) };
      }
    })()`);
    assert.ok(hit, "a building is under its own location (or one occluding it)");
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", clickCount: 1 });
    assert.equal(await evaluate(`town.viewer.el.querySelector('[data-id=${JSON.stringify(hit)}]').getAttribute("aria-pressed")`), "true");
    // The click zooms in on it; frame the whole city again for the colour checks below.
    await new Promise(r => setTimeout(r, 500));
    assert.ok(await evaluate(`town.viewer.camera().zoom >= 60 && town.viewer.glowing() === ${JSON.stringify(hit)}`), "the click centres on the building and makes it glow");
    await evaluate(`town.viewer.fit()`);
    await new Promise(r => setTimeout(r, 500));

    const before = await evaluate(`town.viewer.camera().yaw`);
    await evaluate(`town.viewer.rotate(1)`);
    assert.equal(await evaluate(`town.viewer.camera().yaw`), before + 90);

    // Updates keep surviving lots in place.
    const kept = await evaluate(`(() => {
      const issue = town.viewer.model.entities.find(e => e.kind === "issue").id, was = { ...town.viewer.layout.lots.get(issue) };
      town.viewer.update({ ...citySim.snapshot(), events: [] });
      const now = town.viewer.layout.lots.get(issue);
      return { same: !now || (now.x === was.x && now.z === was.z), errors: window.errors };
    })()`);
    assert.deepEqual(kept, { same: true, errors: [] });

    // Switching the palette re-themes the city: light background and the light Primer purple.
    await evaluate(`citySim.skin("daylight"); frames2()`);
    const day = await colours("town.viewer.snapshot()");
    assert.ok(day.corner.every(v => v > 200), `daylight background is light (${day.corner})`);
    assert.ok(day.done > 300, "merged towers stay purple in the light theme");

    const full = () => evaluate(`(b => ({ text: b.textContent, label: b.getAttribute("aria-label"), pressed: b.getAttribute("aria-pressed") }))(town.viewer.el.querySelector("button.ccity-full"))`);
    assert.equal(await evaluate(`(() => {
      const rect = document.querySelector("main .ccity-gl").getBoundingClientRect();
      return rect.width === innerWidth && rect.height === innerHeight && !globalThis.CracktroDeck;
    })()`), true);
    assert.deepEqual(await full(), { text: "\u26F6", label: "Full screen (F)", pressed: "false" });

    const shared = await evaluate(`(() => {
      const box = document.createElement("div");
      document.body.append(box);
      let handlers, reply, notify, off = 0, closed = 0, status = "live";
      const channels = [];
      const room = {
        state: () => ({ participants: [{ id: "p1", login: "mona", anonymous: true }] }),
        status: () => status,
        on(fn) { notify = fn; fn(this.state(), status); return () => off++; },
        pipe(ch, h) {
          channels.push(ch);
          handlers = h;
          return { send(to, body) { reply = JSON.parse(body); }, close() { closed++; } };
        },
        close() { throw Error("closed the host room"); },
      };
      const game = RepoTown.mount(box, { data: { name: "sample/shared" }, room, renderer: "none" });
      handlers.message("p1", JSON.stringify({ op: "join" }));
      const actor = reply.actor, world = game.viewer.world, joined = !!world.npc(actor);
      handlers.reset();
      const released = !world.npc(actor);
      for (status of ["offline", "connecting", "live"]) notify(room.state(), status);
      handlers.message("p1", JSON.stringify({ op: "join" }));
      const rejoined = !!world.npc(reply.actor);
      game.viewer.cancel();
      const gone = !world.npc(reply.actor);
      game.viewer.resume();
      game.destroy();
      window.CracktroRoom = room;
      try {
        const other = RepoTown.mount(box, { data: { name: "sample/implicit" }, renderer: "none" });
        other.destroy();
      } finally { delete window.CracktroRoom; box.remove(); }
      return { joined, released, rejoined, gone, channels, off, closed };
    })()`);
    assert.deepEqual(shared, { joined: true, released: true, rejoined: true, gone: true, channels: ["city-play", "city-play", "city-play"], off: 2, closed: 3 });

    // A mounted history playlist starts at the configured position and steps through frames while active,
    // and a playlist URL that fails to load leaves a status message instead of a city.
    const replayed = await evaluate(`(async () => {
      const box = document.createElement("div"); box.style.cssText = "width:400px;height:300px"; document.body.append(box);
      const start = { name: "octo/city", issues: [{ id: "i1", number: 1, title: "Bug" }] };
      const frames = [
        { time: "Mon", text: "Pull request opened", ops: [{ op: "put", key: "pulls/p1", value: { id: "p1", number: 2, title: "Fix", closes: "i1" } }] },
        { time: "Tue", text: "Merged", ops: [{ op: "merge", key: "pulls/p1", value: { state: "merged" } }, { op: "merge", key: "issues/i1", value: { state: "closed" } }] },
      ];
      const seen = [];
      const s = RepoTown.mount(box, { id: "hist", playlist: { format: RepoTown.playlist.format, version: 1, start, frames }, renderer: "none",
        replay: { interval: 0.05, onFrame: f => seen.push(f.position) } });

      const first = s.viewer.model.entities.filter(e => e.kind === "pull").length;
      s.viewer.pause(true);
      const held = !s.player.playing;
      s.viewer.pause(false);
      await new Promise(r => setTimeout(r, 400));
      const end = { position: s.player.position, playing: s.player.playing, merged: s.viewer.model.entities.find(e => e.id === "p1")?.state };
      s.destroy();
      const bad = RepoTown.mount(box, { id: "bad", playlist: "missing/history.json", renderer: "none" });
      await bad.loading;
      const error = { viewer: bad.viewer, message: bad.el.querySelector(".ccity-error")?.textContent };
      bad.destroy(); box.remove();
      return { first, held, end, seen, error, errors: window.errors };
    })()`);
    assert.deepEqual(replayed, {
      first: 0, held: true, end: { position: 2, playing: false, merged: "merged" }, seen: [0, 1, 2, 2],
      error: { viewer: null, message: "City history unavailable: missing/history.json: HTTP 404" }, errors: [],
    });

    const fallback = await evaluate(`(() => {
      const div = document.createElement("div"); div.style.cssText = "width:400px;height:300px"; document.body.append(div);
      const v = RepoTown.view(div, citySim.snapshot(), { renderer: "none" });
      const out = { renderer: v.stats().renderer, buttons: v.el.querySelectorAll(".ccity-sr button").length };
      v.destroy(); out.removed = !div.contains(v.el); div.remove(); return out;
    })()`);
    assert.equal(fallback.renderer, "none");
    assert.ok(fallback.buttons > 10, "building list stays navigable without WebGL");
    assert.equal(fallback.removed, true);

    const architecture = await evaluate(`(async () => {
      const div = document.createElement("div"); div.style.cssText = "width:800px;height:600px"; document.body.append(div);
      const data = { features: [{ id: "f" }], pulls: [
        { id: "base", feature: "f", state: "draft" },
        { id: "upper", feature: "f", state: "open", review: "approved", checks: "success" },
        ...Array.from({ length: 100 }, (_, i) => ({ id: "gallery-" + i, state: "merged", size: 80 }))
      ] };
      const v = RepoTown.view(div, data);
      await frames2();
      const conflict = v.el.querySelector('[data-id="upper"]');
      conflict.focus();
      const out = { hallButton: !!v.el.querySelector('[data-id="branch"]'), conflict: conflict.textContent,
        tooltip: v.el.querySelector(".ccity-tip").textContent,
        descriptions: [...v.el.querySelectorAll(".ccity-sr button")].map(b => b.textContent).join(" "),
        rendered: v.stats() };
      v.destroy();
      const empty = RepoTown.view(div, { branch: { name: "main" } });
      const at = empty.locate("branch");
      out.plazaPick = empty.pick(at.x, at.y);
      empty.el.querySelector("canvas.ccity-gl").dispatchEvent(new KeyboardEvent("keydown", { key: "]", bubbles: true }));
      out.emptyButtons = empty.el.querySelectorAll(".ccity-sr button").length;
      empty.destroy(); div.remove();
      return out;
    })()`);
    assert.equal(architecture.hallButton, false, "the default branch is not a building in the navigation list");
    assert.equal(architecture.plazaPick, null, "the invisible routing anchor cannot be picked as a building");
    assert.equal(architecture.emptyButtons, 0);
    assert.equal(architecture.rendered.renderer, "webgl");
    assert.ok(architecture.rendered.triangles > 10000, "the full architectural gallery renders geometry");
    assert.match(architecture.conflict, /merge conflict/);
    assert.match(architecture.tooltip, /merge the constructions below first/);
    for (const label of ["House", "Apartment", "High rise", "Empire State Building"]) {
      assert.ok(architecture.descriptions.includes(label), `${label} is accessible in the building list`);
    }

    const linked = await evaluate(`(() => {
      const div = document.createElement("div"); div.style.cssText = "width:400px;height:300px"; document.body.append(div);
      const v = RepoTown.view(div, { name: "octo-org/linked", issues: [{ id: "i", number: 12 }], pulls: [{ id: "p", number: 13, closes: "#12" }],
        features: [{ id: "f", title: "Dark mode" }], agents: [{ id: "a", name: "Triage", engine: "copilot" }], people: [{ id: "m", avatar: "mona" }] }, { renderer: "none" });
      const a = v.el.querySelector("a.ccity-gh"), opened = [], open = window.open;
      const link = () => ({ hidden: a.hidden, href: a.href, text: a.textContent, rel: a.rel, target: a.target });
      const repo = link();
      v.select("#13");
      const pull = link();
      window.open = (...args) => { opened.push(args); return null; };
      v.el.querySelector(".ccity-gl").dispatchEvent(new KeyboardEvent("keydown", { key: "o", bubbles: true }));
      // Items without a page of their own still lead back to GitHub: a search, the Actions tab or the repository.
      const fallback = ["f", "a", "m"].map(id => { v.select(id); return { href: a.href, text: a.textContent }; });
      const focusTip = id => { const b = v.el.querySelector(\`.ccity-sr button[data-id="\${id}"]\`); b.focus(); const t = v.el.querySelector(".ccity-tip-gh")?.textContent; b.blur(); return t; };
      const tips = { pull: focusTip("p"), feature: focusTip("f") };
      v.editWorkflow("a");
      const wf = v.el.querySelector('[data-table="agent"] h2 a'), editor = { href: wf.href, text: wf.textContent, target: wf.target };
      window.open = open;
      v.destroy(); div.remove();
      return { repo, pull, opened, fallback, tips, editor };
    })()`);
    assert.deepEqual(linked.repo, { hidden: false, href: "https://github.com/octo-org/linked", text: "octo-org/linked \u2197", rel: "noopener noreferrer", target: "_blank" });
    assert.equal(linked.pull.href, "https://github.com/octo-org/linked/pull/13");
    assert.equal(linked.pull.text, "#13 \u2197");
    assert.deepEqual(linked.opened, [["https://github.com/octo-org/linked/pull/13", "_blank", "noopener,noreferrer"]]);
    assert.deepEqual(linked.fallback, [
      { href: `https://github.com/search?type=issues&q=${encodeURIComponent('repo:octo-org/linked "Dark mode"')}`, text: "Search \u2197" },
      { href: "https://github.com/octo-org/linked/actions", text: "Actions \u2197" },
      { href: "https://github.com/octo-org/linked", text: "octo-org/linked \u2197" }]);
    const mod = await evaluate(`/mac|iphone|ipad|ipod/i.test(navigator.userAgentData?.platform || navigator.platform || "") ? "\u2318" : "Ctrl"`);
    assert.equal(linked.tips.pull, `${mod}-click for details \u00B7 Select then O \u2197 github.com/octo-org/linked/pull/13`);
    assert.equal(linked.tips.feature, `${mod}-click for details \u00B7 Select then O \u2197 github.com/search`);
    assert.deepEqual(linked.editor, { href: "https://github.com/octo-org/linked/actions", text: "a", target: "_blank" }, "a workflow without a run links its ID to Actions");

    const titles = await evaluate(`(async () => {
      const box = document.createElement("div"); box.style.cssText = "width:400px;height:600px"; document.body.append(box);
      const v = RepoTown.view(box, { name: "octo-org/linked", issues: [{ id: "i", number: 12, title: "Fix it" }],
        memories: [{ id: "memory/notes", files: [{ path: "notes.md", content: "Hello" }] }] }, { renderer: "none" });
      let copied;
      navigator.clipboard.writeText = async value => { copied = value; };
      try {
        v.el.querySelector('.ccity-sr button[data-id="i"]').click();
        const permit = v.el.querySelector(".ccity-is"), heading = permit.querySelector("h2");
        const a = heading.querySelector("a"), copy = heading.querySelector('button[aria-label="Copy GitHub link"]');
        copy.click();
        await Promise.resolve();
        const out = { heading: heading.textContent, ref: a.textContent, href: a.href, target: a.target, rel: a.rel,
          icon: !!copy.querySelector("svg") && copy.offsetWidth > 0, copied, status: permit.querySelector(".ccity-wf-head [role=status]").textContent,
          editing: v.editingIssue(), links: permit.querySelectorAll("a[href]").length };
        v.closeIssue(); v.newIssue();
        out.filing = heading.textContent === "File an issue" && !heading.querySelector("a,button") && !permit.querySelector(".ccity-is-gh").hidden;
        v.closeIssue();
        v.select("memory/notes");
        v.el.querySelector("canvas.ccity-gl").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        const memory = v.el.querySelector("dialog:modal");
        memory.querySelector('h2 button[aria-label="Copy GitHub link"]').click();
        out.memory = { heading: memory.querySelector("h2").textContent, href: memory.querySelector("h2 a").href, copied,
          file: memory.querySelector(".ccity-memory-files pre").textContent };
        memory.close();
        return out;
      } finally { delete navigator.clipboard.writeText; v.destroy(); box.remove(); }
    })()`);
    const issueUrl = "https://github.com/octo-org/linked/issues/12";
    const branchUrl = "https://github.com/octo-org/linked/tree/memory/notes";
    assert.deepEqual(titles, { heading: "Edit issue #12", ref: "#12", href: issueUrl, target: "_blank", rel: "noopener noreferrer",
      icon: true, copied: issueUrl, status: "Copied!", editing: "i", links: 1, filing: true,
      memory: { heading: "memory/notes", href: branchUrl, copied: branchUrl, file: "Hello" } });

    // Plain clicks select, Ctrl/Cmd-click inspects, Shift- and middle-click follow the link.
    // Real input goes through CDP; a document listener records whether
    // the viewer let the browser follow the link, then cancels it so no tab opens during the test.
    const target = await evaluate(`(() => {
      const div = document.createElement("div"); div.id = "cover-city"; div.style.cssText = "position:fixed;left:0;top:0;width:400px;height:300px;z-index:2147483647"; document.body.append(div);
      const v = window.coverCity = RepoTown.view(div, { name: "octo-org/linked", pulls: [{ id: "p", title: "Update <code>", number: 13, size: 42 }] });
      window.followed = [];
      for (const type of ["click", "auxclick"]) document.addEventListener(type, e => { if (e.target.closest?.("#cover-city a.ccity-cover")) { followed.push({ type, button: e.button, follows: !e.defaultPrevented }); e.preventDefault(); } });
      const canvas = div.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect(), p = v.locate("p"), scale = r.width / canvas.clientWidth;
      const at = { x: r.x + p.x * scale, y: r.y + p.y * scale };
      const top = document.elementFromPoint(at.x, at.y);
      return { at, under: top === canvas, top: top?.className, hit: v.pick(p.x, p.y) };
    })()`);
    assert.ok(target.under && target.hit === "p", `the pull request is under its own location: ${JSON.stringify(target)}`);
    const click = async (button, modifiers = 0) => {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...target.at, modifiers });
      await send("Input.dispatchMouseEvent", { type: "mousePressed", ...target.at, button, clickCount: 1, modifiers });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...target.at, button, clickCount: 1, modifiers });
      return evaluate(`(() => { const out = { followed: followed.splice(0), selected: coverCity.el.querySelector("a.ccity-gh").textContent }; coverCity.select(null); return out; })()`);
    };
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...target.at });
    const hovered = await evaluate(`document.querySelector("#cover-city a.ccity-cover").href`);
    const inspect = await click("left", mod === "Ctrl" ? 2 : 4);
    assert.deepEqual(inspect, { followed: [{ type: "click", button: 0, follows: false }], selected: "octo-org/linked \u2197" });
    assert.deepEqual(await evaluate("window.errors"), []);
    const detail = await evaluate(`(async () => {
      const dialog = coverCity.el.querySelector("dialog:modal"), a = dialog.querySelector("h2 a");
      let copied;
      const clipboard = navigator.clipboard;
      clipboard.writeText = async value => { copied = value; };
      try {
        dialog.querySelector('button[aria-label="Copy GitHub link"]').click();
        await Promise.resolve();
        return { title: dialog.querySelector("h2").textContent, href: a.href, copied, status: dialog.querySelector('[role=status]').textContent,
          size: [...dialog.querySelectorAll("dd")].some(d => d.textContent === "42 lines") };
      } finally { delete clipboard.writeText; }
    })()`);
    assert.deepEqual(detail, { title: "Update <code> #13", href: hovered, copied: hovered, status: "Copied!", size: true });
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    assert.equal(await evaluate(`!coverCity.el.querySelector("dialog[open]") && document.activeElement === coverCity.el.querySelector("canvas.ccity-gl")`), true);
    const clicks = { shift: await click("left", 8), middle: await click("middle"), plain: await click("left") };
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
    const left = await evaluate(`(() => { const a = document.querySelector("#cover-city a.ccity-cover"), out = a.hasAttribute("href"); coverCity.destroy(); document.getElementById("cover-city").remove(); return out; })()`);
    assert.equal(hovered, "https://github.com/octo-org/linked/pull/13", "the map links to the item under the mouse");
    assert.deepEqual(clicks.plain, { followed: [{ type: "click", button: 0, follows: false }], selected: "#13 \u2197" }, "a plain click selects and does not follow the link");
    assert.deepEqual(clicks.shift, { followed: [{ type: "click", button: 0, follows: true }], selected: "octo-org/linked \u2197" });
    assert.deepEqual(clicks.middle, { followed: [{ type: "auxclick", button: 1, follows: true }], selected: "octo-org/linked \u2197" }, "a middle click is left to the browser");
    assert.equal(left, false, "the map is not a link when the mouse is off the items");
    await send("Emulation.setUserAgentOverride", {
      userAgent: await evaluate("navigator.userAgent"), platform: "Win32",
      userAgentMetadata: { platform: "Windows", platformVersion: "10.0.0", architecture: "x86", model: "", mobile: false },
    });
    const local = await evaluate(`(async () => {
      const box = document.createElement("div"); document.body.append(box);
      const v = RepoTown.view(box, { name: "octo/local", issues: [{ id: "road", title: "Pave road" }, { id: "i", number: 12 }] }, { links: false });
      let copied;
      navigator.clipboard.writeText = async value => { copied = value; };
      try {
        const item = v.el.querySelector('.ccity-sr button[data-id="road"]');
        item.focus();
        const hint = v.el.querySelector(".ccity-tip-gh").textContent;
        item.dispatchEvent(new MouseEvent("click", { ctrlKey: true }));
        const dialog = v.el.querySelector("dialog:modal");
        dialog.querySelector('button[aria-label="Copy item ID"]').click();
        dialog.querySelector('button[aria-label="Close"]').click();
        const out = { hint, copied, linked: !!dialog.querySelector("a"), open: dialog.open };
        v.editIssue("i");
        const heading = v.el.querySelector(".ccity-is h2");
        heading.querySelector('button[aria-label="Copy item ID"]').click();
        return { ...out, ref: copied, linkedIssue: !!heading.querySelector("a") };
      } finally { delete navigator.clipboard.writeText; v.destroy(); box.remove(); }
    })()`);
    await send("Emulation.setUserAgentOverride", { userAgent: "" });
    assert.deepEqual(local, { hint: "Ctrl-click for details", copied: "road", linked: false, open: false, ref: "#12", linkedIssue: false });

    const sound = await evaluate(`(() => {
      localStorage.removeItem("repotown-city-sound");
      const div = document.createElement("div"); div.style.cssText = "width:400px;height:300px"; document.body.append(div);
      const v = RepoTown.view(div, { name: "octo-org/sound", issues: [{ id: "i1" }] }, { renderer: "none" });
      const canvas = v.el.querySelector(".ccity-gl"), out = { muted: v.sound.muted, button: [...v.el.querySelectorAll(".ccity-bar button")].some(b => b.textContent.includes("\u266A")) };
      canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true }));
      Object.assign(out, { playing: v.sound.playing, cue: v.sound.ui("select", { id: "i1" }), stored: localStorage.getItem("repotown-city-sound") });
      canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true }));
      out.after = v.sound.playing;
      const quiet = RepoTown.view(div, { name: "octo-org/quiet" }, { renderer: "none", sound: false });
      out.off = quiet.sound === null;
      quiet.destroy(); v.destroy();
      div.remove(); localStorage.removeItem("repotown-city-sound");
      return out;
    })()`);
    assert.deepEqual(sound, { muted: true, button: true, playing: true, cue: true, stored: "on", after: false, off: true });

    // A server in a Web Worker: one client's replica drives a viewer, another client's transaction reaches it.
    const networked = await evaluate(`(async () => {
      const until = async ok => { for (let i = 0; i < 400 && !ok(); i++) await new Promise(r => setTimeout(r, 10)); return ok(); };
      const server = RepoTown.spawn({ data: { name: "octo-org/net", issues: [{ id: "i1" }], people: [{ id: "m", avatar: "mona", visits: ["i1", "branch"] }] },
        game: { game: "stroll", cast: { m: "patrol" } } });
      const a = server.connect({ id: "a" }), b = server.connect({ id: "b" });
      await Promise.all([server.ready, a.ready, b.ready]);
      const div = document.createElement("div"); div.style.cssText = "width:400px;height:300px"; document.body.append(div);
      const v = RepoTown.view(div, null, { world: a, renderer: "none" });
      const before = v.stats().entities;
      await b.transact([{ op: "put", key: "pulls/p1", value: { state: "open", size: 40 } }]);
      const seen = await until(() => v.model.byId.has("p1") && a.pending === 0);
      const at = a.npc("m"), from = [at.x, at.z], moved = await until(() => (a.advance(), a.npc("m").x !== from[0] || a.npc("m").z !== from[1]));
      const out = { before, after: v.stats().entities, seen, moved, game: a.game, script: a.npc("m").script, listed: !!v.el.querySelector('.ccity-sr [data-id="p1"]') };
      v.destroy(); div.remove(); server.terminate();
      const early = RepoTown.spawn({ data: { name: "octo-org/early" } });
      early.terminate();
      out.early = await early.ready.then(() => "ready", e => e.status);
      // Game code is never accepted: not functions, not script URLs, not compiled games.
      out.refused = [() => ({}), "game.js", RepoTown.defineGame("town")].map(game => { try { RepoTown.spawn({ data: {}, game }).terminate(); return "spawned"; } catch (e) { return e.status; } });
      // A game file loaded with <script src> registers a new game; the worker loads the same file to run it.
      try { RepoTown.registerGame("inline", { defaultScript: "idle" }); out.inline = "registered"; } catch (e) { out.inline = /game file/.test(e.message) ? "refused" : e.message; }
      await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "examples/game.js"; s.onload = ok; s.onerror = no; document.head.append(s); });
      const g = RepoTown.spawn({ data: { name: "octo-org/standup", pulls: [{ id: "p1", state: "open" }], people: [{ id: "m", avatar: "mona" }] }, game: "standup" });
      const c = g.connect({ id: "c" });
      await Promise.all([g.ready, c.ready]);
      for (let i = 0; i < 1500 && !c.npc("m")?.speech; i++) { c.advance(); await new Promise(r => setTimeout(r, 10)); }
      Object.assign(out, { fileGame: c.game, script: [out.script, c.npc("m").script], said: c.npc("m").speech?.text });
      g.terminate();
      return out;
    })()`);
    assert.deepEqual(networked, { before: 2, after: 3, seen: true, moved: true, game: "stroll", script: ["patrol", "attendee"], listed: true, early: "CANCELLED", refused: ["INVALID_ARGUMENT", "INVALID_ARGUMENT", "INVALID_ARGUMENT"],
      inline: "refused", fileGame: "standup", said: "1 open pull request" });

    const shipment = await evaluate(`(async () => {
      const box = document.createElement("div");
      box.style.cssText = "position:fixed;inset:0;width:640px;height:480px";
      document.body.append(box);
      const v = RepoTown.view(box, { agents: [{ id: "a", engine: "pi", workflow: { tools: ["comment-memory"], outputs: ["enqueue"] } }],
        pulls: [{ id: "pr" }], queues: [{ id: "q", agent: "a" }] }, { game: { economy: false } });
      v.fit(); await frames2();
      v.world.dispatch("a", "pr");
      for (let i = 0; i < 114; i++) v.world.step();
      await frames2();
      const first = v.snapshot(), waiting = v.world.model.byId.get("q").count;
      for (let i = 0; i < 18; i++) v.world.step();
      const moved = first !== v.snapshot();
      for (let i = 0; i < 30; i++) v.world.step();
      const delivered = v.world.model.byId.get("q").count, note = v.world.model.byId.get("pr").commentMemory;
      v.destroy(); box.remove();
      return { waiting, moved, delivered, note: !!note, errors: window.errors };
    })()`);
    assert.deepEqual(shipment, { waiting: 0, moved: true, delivered: 1, note: true, errors: [] });

    const queue = await evaluate(`(() => {
      const v = town.viewer, el = v.el, pool = () => v.model.byId.get("triage-pool");
      el.querySelector('.ccity-sr [data-id="triage-pool"]').click();
      const table = el.querySelector('[data-table="queue"]'), cards = () => table.querySelectorAll("[data-item]");
      const [dispatch, cancel] = table.querySelectorAll(".ccity-wf-foot button");
      const before = pool().count, second = cards()[1].dataset.item;
      cards()[1].click();
      const out = { open: v.editing(), selected: cards()[1].getAttribute("aria-pressed"), agent: table.querySelector("select").value,
        copy: !!table.querySelector('h2 button[aria-label="Copy item ID"] svg') };
      cancel.click();
      out.cancelled = !pool().items.some(i => i.id === second) && dispatch.disabled;
      cards()[0].click();
      const queued = v.world.workflowStatus("aw-triage").queued;
      dispatch.click();
      out.sent = v.world.workflowStatus("aw-triage").queued === queued + 1;
      v.update(citySim.snapshot());
      out.removed = before - cards().length;
      v.closeEditor();
      v.fit();
      return out;
    })()`);
    assert.deepEqual(queue, { open: "triage-pool", selected: "true", agent: "aw-triage", copy: true, cancelled: true, sent: true, removed: 2 });

    // The crafting table: a workflow always has its prompt block, and a trigger dropped on a tool puts the tool on the cursor.
    const crafted = await evaluate(`(() => {
      town.viewer.editWorkflow("aw-docs");
      const ed = town.viewer.el.querySelector(".ccity-wf"), panel = () => ed.querySelector(".ccity-wf-panel:not([hidden])");
      const click = (t, shiftKey = false) => t.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey, detail: 1 }));
      const grid = () => [...panel().querySelectorAll(".ccity-wf-grid button")].map(b => b.dataset.block || null);
      const out = { prompt: grid().includes("in:prompt"), book: !panel().querySelector(".ccity-wf-book").hidden };
      const tip = ed.querySelector(".ccity-wf-tip");
      out.openedOnTab = document.activeElement === ed.querySelector('[role="tab"][aria-selected="true"]') && tip.hidden;
      panel().querySelector(".ccity-wf-grid [data-block]").focus();
      out.blockTip = !tip.hidden && document.activeElement.getAttribute("aria-describedby") === tip.id;
      click(panel().querySelector('.ccity-wf-grid [data-block="in:prompt"]'), true);
      out.kept = grid().includes("in:prompt");
      click(panel().querySelector('[data-inv="on:issues"]'));
      click(panel().querySelector('.ccity-wf-grid [data-block="do:edit"]'));
      const wf = town.viewer.model.byId.get("aw-docs").workflow;
      Object.assign(out, { on: wf.on, tools: wf.tools, holding: ed.classList.contains("ccity-wf-holding"), cursor: !!ed.querySelector('.ccity-wf-cursor .ccity-wf-item') });
      ed.querySelector('[data-act="close"]').click();
      return out;
    })()`);
    assert.deepEqual(crafted, { prompt: true, book: true, openedOnTab: true, blockTip: true, kept: true, on: "issues", tools: ["cache-memory", "repo-memory"], holding: true, cursor: true });

    // The Actions crafting table: clicking an Actions run crafts its jobs, each job's steps and needs, and its result slot dispatches it.
    const actions = await evaluate(`(() => {
      const run = town.viewer.model.entities.find(e => e.kind === "run" && !["queued", "running"].includes(e.state));
      const out = { opened: town.viewer.editActions(run.id), notAgent: town.viewer.editWorkflow(run.id) };
      const ed = town.viewer.el.querySelector('.ccity-wf[data-table="run"]'), panel = () => ed.querySelector(".ccity-wf-panel:not([hidden])");
      const click = t => t.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
      const grid = () => [...panel().querySelectorAll(".ccity-wf-grid button")].map(b => b.dataset.block).filter(Boolean);
      const wf = () => town.viewer.model.byId.get(run.id).workflow;
      Object.assign(out, { visible: !ed.hidden, editing: town.viewer.editing() === run.id, jobs: grid() });
      click(ed.querySelector('[data-tab="steps"]'));
      out.picker = [...panel().querySelectorAll(".ccity-wf-chip")].map(b => b.dataset.job);
      click(panel().querySelector('.ccity-wf-chip[data-job="test"]'));
      click(panel().querySelector('[data-inv="step:lint"]'));
      click(panel().querySelector(".ccity-wf-grid .ccity-wf-empty"));
      out.steps = wf().jobs.find(j => j.id === "test").steps;
      click(ed.querySelector('[data-tab="needs"]'));
      out.needInv = [...panel().querySelectorAll("[data-inv]")].map(b => b.dataset.inv);
      click(ed.querySelector('[data-tab="yaml"]'));
      out.yaml = /- name: Lint\\n\\s+run: npm run lint/.test(panel().querySelector(".ccity-wf-md").textContent);
      click(ed.querySelector('[data-tab="jobs"]'));
      click(panel().querySelector('[data-act="run"]'));
      out.dispatched = town.viewer.world.runStatus(run.id).queued;
      out.status = ed.querySelector(".ccity-wf-status").textContent;
      ed.querySelector('[data-act="close"]').click();
      out.closed = ed.hidden && town.viewer.editing() === null;
      return out;
    })()`);
    assert.deepEqual(actions, { opened: true, notAgent: false, visible: true, editing: true, jobs: ["job:build", "job:test"], picker: ["build", "test"],
      steps: ["checkout", "setup-node", "install", "test", "lint"], needInv: ["need:build"], yaml: true, dispatched: true, status: actions.status, closed: true });
    assert.match(actions.status, /Dispatched|Queued/);

    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    const session = await evaluate(`(async () => {
      const box = document.createElement("div"); box.style.cssText = "width:800px;height:600px"; document.body.append(box);
      const data = { name: "octo/live", issues: [{ id: "i", number: 7, title: "Fix it" }],
        pulls: [{ id: "p", number: 9, title: "Review it" }] };
      let refresh;
      const starts = [];
      const live = { mode: "read", repo: data.name, data, version: 1, tasks: [], act() {}, start() {}, stop() {},
        on(fn) { refresh = fn; return () => {}; },
        async task(action) {
          if (action.type === "conversation") return { messages: [] };
          starts.push(action);
          live.lots = { lab: action.lot };
          live.tasks.push({ id: "lab", label: "Queued" });
          live.data = { ...data, agents: [{ id: "lab", name: "R&D", engine: "copilot", lab: true }] };
          live.version++; refresh();
          return { id: "lab" };
        } };
      const v = RepoTown.view(box, null, { live, sound: false });
      const chat = box.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
      const open = id => {
        box.querySelector('.ccity-sr [data-id="' + id + '"]').click();
        box.querySelector("dialog[open] .ccity-session").click();
        return prompt.value;
      };
      const issue = open("i");
      chat.close();
      const pull = open("p"), before = starts.length;
      prompt.value += " Check CI.";
      chat.querySelector("button[type=submit]").click();
      await frames2();
      const courier = v.world.npcs.find(n => n.carrying?.output === "session");
      const during = { from: courier?.carrying.agent, to: courier?.target, visible: v.model.byId.has("lab"),
        reserved: v.layout.lots.has("lab"), chat: chat.open };
      live.version++; refresh();
      during.afterPoll = v.model.byId.has("lab");
      for (let i = 0; i < 60; i++) v.world.step();
      await frames2();
      const lab = v.model.byId.get("lab")?.lab;
      v.destroy(); box.remove();
      return { issue, pull, before, starts, during, lab };
    })()`);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    assert.equal(session.issue, "Work on issue octo/live#7.");
    assert.equal(session.pull, "Work on pull request octo/live#9.");
    assert.equal(session.before, 0);
    assert.equal(session.starts.length, 1);
    assert.equal(session.starts[0].type, "start");
    assert.equal(session.starts[0].prompt, `${session.pull} Check CI.`);
    assert.ok(Number.isInteger(session.starts[0].lot.slot));
    assert.deepEqual(session.during, { from: "p", to: "lab", visible: false, reserved: true, chat: false, afterPoll: false });
    assert.equal(session.lab, true);

    // For real: a live city opens both crafting tables read only, as the city's view of each workflow with a link to the real one.
    const readOnly = await evaluate(`(() => {
      const box = document.createElement("div"); box.style.cssText = "position:fixed;left:0;top:0;width:800px;height:600px"; document.body.append(box);
      const gh = "https://github.com/octo/live/actions/runs/";
      const data = { name: "octo/live", host: "https://github.com", branch: { name: "main", status: "success" },
        agents: [{ id: "agent-1", name: "Docs", engine: "copilot", status: "success", url: gh + 1 }],
        runs: [{ id: "run-2", number: 2, name: "CI", status: "success", workflow: { on: ["push", "workflow_dispatch"] }, url: gh + 2 }] };
      const live = { mode: "read", repo: "octo/live", data, version: 1, labels: [], act: async () => ({}), on: () => () => {}, start() {}, stop() {} };
      const v = RepoTown.view(box, null, { live, renderer: "none", sound: false });
      const click = (t, shiftKey = false) => t.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey, detail: 1 }));
      const look = (id, table) => {
        const ed = v.el.querySelector('.ccity-wf[data-table="' + table + '"]'), panel = () => ed.querySelector(".ccity-wf-panel:not([hidden])");
        const before = JSON.stringify(v.model.byId.get(id).workflow);
        const out = { readonly: ed.dataset.readonly, link: ed.querySelector("h2 a")?.href, links: ed.querySelectorAll("a[href]").length,
          runTitle: ed.querySelector("h2 a")?.textContent, tabs: [...ed.querySelectorAll("[role=tab]")].map(t => t.dataset.tab),
          inventory: !!ed.querySelector("[data-inv]"), blocks: panel().querySelectorAll(".ccity-wf-grid [data-block]").length };
        navigator.clipboard.writeText = async value => { out.copied = value; };
        try { ed.querySelector('h2 button[aria-label="Copy GitHub link"]').click(); }
        finally { delete navigator.clipboard.writeText; }
        const block = panel().querySelector(".ccity-wf-grid [data-block]");
        click(block); out.holding = ed.classList.contains("ccity-wf-holding"); click(block, true);
        click(panel().querySelector('[data-act="run"]'));
        click(ed.querySelector('[data-tab="settings"]'));
        out.locked = [...panel().querySelectorAll("input,select,textarea")].every(i => i.readOnly || i.disabled);
        out.status = ed.querySelector(".ccity-wf-status").textContent;
        ed.querySelector('[data-act="close"]').click();
        out.unchanged = JSON.stringify(v.model.byId.get(id).workflow) === before;
        return out;
      };
      const out = { agent: v.editWorkflow("agent-1") && look("agent-1", "agent"), run: v.editActions("run-2") && look("run-2", "run"),
        legend: v.el.querySelector(".ccity-legend")?.textContent.includes("click to view its workflow"), errors: [...window.errors] };
      v.destroy(); box.remove();
      return out;
    })()`);
    for (const [table, gh, tabs] of [["agent", 1, ["craft", "engine", "network", "permissions", "settings", "md"]], ["run", 2, readOnly.run.tabs]]) {
      const t = readOnly[table];
      assert.equal(t.readonly, "true", `${table} table is read only`);
      assert.equal(t.link, `https://github.com/octo/live/actions/runs/${gh}`, `${table} table links to GitHub`);
      assert.equal(t.links, 1, `${table} table links GitHub once`);
      assert.equal(t.runTitle, `run ${gh}`);
      assert.equal(t.copied, t.link);
      assert.deepEqual(t.tabs, tabs);
      assert.ok(!t.tabs.includes("recipes") && !t.tabs.includes("search"), `${table} table hides recipes and search`);
      assert.equal(t.inventory, false, `${table} table has no inventory`);
      assert.ok(t.blocks > 0, `${table} table shows its blocks`);
      assert.equal(t.holding, false, `${table} blocks cannot be picked up`);
      assert.equal(t.locked, true, `${table} settings are locked`);
      assert.equal(t.unchanged, true, `${table} workflow is unchanged`);
    }
    assert.doesNotMatch(readOnly.run.status, /dispatch/i);
    assert.equal(readOnly.legend, true, "the legend says clicking views the workflow");
    assert.deepEqual(readOnly.errors, []);

    // For real with --city-write: the crafting table edits the real workflow file, keeps what blocks cannot encode,
    // and Propose sends the changed file to GitHub after the "It's for real!" confirmation.
    const liveData = JSON.stringify(toCityData({ repo: { nameWithOwner: "octo/city", url: "https://github.com/octo/city", defaultBranchRef: { name: "main" } }, login: "octocat", issues: [],
      pulls: [{ number: 4, title: "Edit", state: "OPEN", isDraft: false, author: { login: "octocat" }, url: "https://github.com/octo/city/pull/4", headRefName: "city/triage", statusCheckRollup: [] }],
      runs: [], workflows: [{ id: 11, name: "Triage", path: ".github/workflows/triage.lock.yml", state: "active" }], labels: [] }).data);
    const proposed = await evaluate(`(async () => {
      const tick = () => new Promise(r => setTimeout(r, 0)), acts = [];
      const client = { mode: "write", repo: "octo/city", url: "https://github.com/octo/city", data: ${liveData}, labels: [], version: 1, updated: "", error: "", room: false, confirmed: false,
        on: () => () => {}, start() {}, stop() {}, refresh: async () => client, confirm() { client.confirmed = true; },
        source: async id => ({ id, kind: "agent", path: ".github/workflows/triage.md", sha: "b".repeat(40), head: "c".repeat(40), branch: "main",
          content: "---\\non: issues\\ntools:\\n  serena: [go]\\nsafe-outputs:\\n  add-labels:\\n---\\n\\n# Triage\\n" }),
        act: async a => { acts.push(a); return { id: "pull-4", url: "https://github.com/octo/city/pull/4", changed: true, compiled: ".github/workflows/triage.lock.yml" }; } };
      const box = document.createElement("div"); box.style.cssText = "position:fixed;left:0;top:0;width:900px;height:700px"; document.body.append(box);
      const v = RepoTown.view(box, null, { live: client, sound: false, motion: false });
      const out = { opened: v.editWorkflow("agent-11") };
      await tick(); await tick();
      const ed = box.querySelector('.ccity-wf[data-table="agent"]'), panel = () => ed.querySelector(".ccity-wf-panel:not([hidden])");
      const click = (t, shiftKey = false) => t.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey, detail: 1 }));
      const save = ed.querySelector('[data-act="save"]');
      Object.assign(out, { visible: !ed.hidden, tabs: [...ed.querySelectorAll("[data-tab]")].map(t => t.dataset.tab), clean: save.disabled });
      click(panel().querySelector('[data-inv="do:github"]'), true);
      out.dirty = !save.disabled;
      click(ed.querySelector('[data-tab="md"]'));
      out.kept = panel().querySelector(".ccity-wf-kept").textContent;
      out.file = panel().querySelector(".ccity-wf-md").textContent;
      click(save);
      await tick();
      const real = box.querySelector(".ccity-real");
      out.asked = !real.hidden && real.textContent.includes("open a pull request that changes .github/workflows/triage.md");
      real.querySelector(".ccity-real-yes").click();
      await tick(); await tick();
      out.act = acts.map(a => [a.type, a.id, a.sha === "b".repeat(40), a.head === "c".repeat(40), a.content]);
      out.status = ed.querySelector(".ccity-wf-status").textContent;
      out.after = save.disabled;
      v.destroy(); box.remove();
      return out;
    })()`);
    const editedFile = "---\non: issues\ntools:\n  serena: [go]\n  github:\nsafe-outputs:\n  add-labels:\n---\n\n# Triage\n";
    assert.deepEqual(proposed, { opened: true, visible: true, tabs: ["craft", "engine", "network", "permissions", "settings", "search", "md"], clean: true, dirty: true,
      kept: "Kept as written, not as blocks: tools: serena", file: editedFile, asked: true, act: [["workflow.edit", "agent-11", true, true, editedFile]],
      status: "Opened #4 with your changes to .github/workflows/triage.md and its compiled triage.lock.yml.", after: true });

    // Building on empty lots (the demo has no host, so no GitHub link): with a run selected, hovering a free issues lot
    // highlights it, clicking it opens the build menu, Issue opens the permit about the run, and filing stakes the plot on that lot.
    await evaluate(`town.viewer.select(town.viewer.model.entities.find(e => e.kind === "run").id)`);
    const spot = kind => evaluate(`(() => {
      const canvas = town.viewer.el.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect(), scale = r.width / canvas.clientWidth;
      for (let y = 20; y < canvas.clientHeight - 20; y += 7) for (let x = 20; x < canvas.clientWidth - 20; x += 7) {
        const lot = town.viewer.lotAt(x, y), at = { x: r.x + x * scale, y: r.y + y * scale };
        if (lot && lot.district === ${JSON.stringify(kind)} && !town.viewer.pick(x, y) && document.elementFromPoint(at.x, at.y) === canvas) return { at, lot };
      }
      return null;
    })()`);
    const free = await spot("issue");
    assert.ok(free, "a free lot in the issues district is on screen");
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...free.at });
    assert.equal(await evaluate(`town.viewer.el.querySelector("canvas.ccity-gl").classList.contains("ccity-lot")`), true, "an empty lot highlights on hover");
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...free.at, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...free.at, button: "left", clickCount: 1 });
    const issued = await evaluate(`(() => {
      const el = town.viewer.el, menu = el.querySelector(".ccity-build"), run = town.viewer.model.entities.find(e => e.kind === "run");
      const items = [...menu.querySelectorAll("[role=menuitem]")];
      const out = { bar: [...el.querySelectorAll(".ccity-bar button")].some(b => /^\\+ (Issue|Workflow)$/.test(b.textContent)), menu: !menu.hidden,
        items: items.map(b => b.dataset.kind), focused: document.activeElement === items[0], about: items[0].textContent.includes(run.label) };
      items[0].click();
      const permit = el.querySelector(".ccity-is"), title = permit.querySelector(".ccity-is-name");
      Object.assign(out, { menuClosed: menu.hidden, open: !permit.hidden && town.viewer.filingIssue(), prefilled: title.value.includes(run.label),
        github: permit.querySelector(".ccity-is-gh").hidden });
      title.value = "Make the build green"; title.dispatchEvent(new Event("input"));
      [...permit.querySelectorAll(".ccity-is-chip")].find(b => b.textContent === "Ducky").click();
      permit.querySelector(".ccity-is-file").click();
      const issue = town.viewer.model.entities.find(e => e.kind === "issue" && e.label === "Make the build green"), lot = town.viewer.layout.lots.get(issue?.id);
      Object.assign(out, { closed: permit.hidden, assignee: issue?.assignee, flow: town.viewer.model.flows.some(f => f.from === issue?.id && f.to === run.id),
        placed: lot && [lot.bx, lot.bz, lot.slot].join() === ${JSON.stringify([free.lot.bx, free.lot.bz, free.lot.slot].join())},
        listed: !!el.querySelector('.ccity-sr button[data-id="' + issue?.id + '"][aria-pressed="true"]') });
      town.viewer.newIssue(); permit.querySelector(".ccity-is-file").click();
      out.required = !permit.hidden && /title is required/i.test(permit.querySelector(".ccity-is-status").textContent);
      town.viewer.closeIssue(); out.cancelled = permit.hidden;
      return out;
    })()`);
    assert.deepEqual(issued, { bar: false, menu: true, items: ["issue", "agent"], focused: true, about: true, menuClosed: true, open: true, prefilled: true, github: true,
      closed: true, assignee: "ducky", flow: true, placed: true, listed: true, required: true, cancelled: true });
    // The keyboard: B opens the menu on the free lot nearest the view's centre, Escape closes it; an agentic workflows lot builds a factory there.
    const workflowLot = await spot("agent");
    const built = await evaluate(`(() => {
      const el = town.viewer.el, menu = el.querySelector(".ccity-build"), canvas = el.querySelector("canvas.ccity-gl");
      canvas.focus();
      const key = k => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
      key("b"); const out = { keyed: !menu.hidden && menu.contains(document.activeElement) };
      key("Escape"); out.escaped = menu.hidden && document.activeElement === canvas;
      out.opened = town.viewer.buildMenu(${JSON.stringify(workflowLot?.lot ?? null)});
      menu.querySelector('[data-kind="agent"]').click();
      const id = town.viewer.editing(), lot = town.viewer.layout.lots.get(id);
      out.factory = town.viewer.model.byId.get(id)?.kind === "agent";
      out.placed = lot && [lot.bx, lot.bz, lot.slot].join() === ${JSON.stringify(workflowLot ? [workflowLot.lot.bx, workflowLot.lot.bz, workflowLot.lot.slot].join() : "")};
      town.viewer.closeEditor();
      return out;
    })()`);
    assert.ok(workflowLot, "a free lot in the agentic workflows district is on screen");
    assert.deepEqual(built, { keyed: true, escaped: true, opened: true, factory: true, placed: true });
    // Clicking a vital sign lists its buildings; choosing one selects it and centres the view on its lot.
    const chipAt = await evaluate(`(() => { town.viewer.fit(); const r = town.viewer.el.querySelector('.ccity-stats [data-pick="issues"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...chipAt });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...chipAt, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...chipAt, button: "left", clickCount: 1 });
    const picker = await evaluate(`(() => {
      const el = town.viewer.el, menu = el.querySelector(".ccity-pick"), chip = el.querySelector('.ccity-stats [data-pick="issues"]');
      const open = town.viewer.model.entities.filter(e => e.kind === "issue" && e.state === "open").map(e => e.id);
      const items = [...menu.querySelectorAll("button[data-id]")], target = items[items.length - 1];
      const out = { open: !menu.hidden && town.viewer.pickingVital() === "issues", expanded: chip.getAttribute("aria-expanded"), heading: menu.querySelector(".ccity-build-head").textContent,
        items: items.map(b => b.dataset.id).join() === open.join(), focused: menu.contains(document.activeElement) };
      const key = k => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
      key("Escape"); out.escaped = menu.hidden && document.activeElement === el.querySelector('.ccity-stats [data-pick="issues"]');
      town.viewer.pickVital("issues"); menu.querySelector('button[data-id="' + target.dataset.id + '"]').click();
      const lot = town.viewer.layout.lots.get(target.dataset.id), cam = town.viewer.camera();
      Object.assign(out, { chosen: menu.hidden, selected: el.querySelector('.ccity-sr button[data-id="' + target.dataset.id + '"]').getAttribute("aria-pressed"),
        centred: Math.hypot(cam.x - lot.x, cam.z - lot.z) < 1e-6, nothing: town.viewer.model.entities.some(e => e.kind === "run" && e.state === "failure") || !town.viewer.pickVital("failing") });
      return out;
    })()`);
    assert.deepEqual(picker, { open: true, expanded: "true", heading: "Open issues", items: true, focused: true, escaped: true, chosen: true, selected: "true", centred: true, nothing: true });
    // Clicking an issue's plot reopens the permit to edit it: prefilled, with a state, and saved in place.
    const plot = await evaluate(`(() => {
      const canvas = town.viewer.el.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect(), scale = r.width / canvas.clientWidth;
      for (const e of town.viewer.model.entities.filter(e => e.kind === "issue" && e.state === "open")) {
        const p = town.viewer.locate(e.id), at = { x: r.x + p.x * scale, y: r.y + p.y * scale };
        if (town.viewer.pick(p.x, p.y) === e.id && document.elementFromPoint(at.x, at.y) === canvas) return { at, id: e.id, ref: e.ref || e.id };
      }
      return null;
    })()`);
    assert.ok(plot, "an open issue's plot is on screen");
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...plot.at });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...plot.at, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...plot.at, button: "left", clickCount: 1 });
    // The click also zooms in on the plot, landing it beside the permit it opened (not under it), and a glow marks it.
    await new Promise(r => setTimeout(r, 600));
    assert.deepEqual(await evaluate(`(() => {
      const id = ${JSON.stringify(plot.id)}, canvas = town.viewer.el.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect(), scale = r.width / canvas.clientWidth;
      const p = town.viewer.locate(id), at = { x: r.x + p.x * scale, y: r.y + p.y * scale }, form = town.viewer.el.querySelector(".ccity-is").getBoundingClientRect();
      const covered = at.x >= form.left && at.x <= form.right && at.y >= form.top && at.y <= form.bottom;
      return { onScreen: at.x > r.left && at.x < r.right && at.y > r.top && at.y < r.bottom, covered, zoomed: town.viewer.camera().zoom >= 60, glowing: town.viewer.glowing() };
    })()`), { onScreen: true, covered: false, zoomed: true, glowing: plot.id });
    const edited = await evaluate(`(() => {
      const permit = town.viewer.el.querySelector(".ccity-is"), title = permit.querySelector(".ccity-is-name"), id = ${JSON.stringify(plot.id)};
      const issue = town.viewer.model.byId.get(id), chip = text => [...permit.querySelectorAll(".ccity-is-chip")].find(b => b.textContent === text);
      const out = { editing: town.viewer.editingIssue() === id, heading: permit.querySelector("h2").textContent, prefilled: title.value === issue.label,
        open: chip("Open")?.getAttribute("aria-pressed"), save: permit.querySelector(".ccity-is-file").textContent };
      title.value = "Renamed plot"; title.dispatchEvent(new Event("input"));
      chip("Closed").click();
      permit.querySelector(".ccity-is-file").click();
      const now = town.viewer.model.byId.get(id);
      Object.assign(out, { closed: permit.hidden, label: now.label, state: now.state });
      out.api = town.viewer.editIssue(id) && town.viewer.editingIssue() === id && chip("Closed").getAttribute("aria-pressed") === "true";
      town.viewer.closeIssue();
      out.notRun = town.viewer.editIssue(town.viewer.model.entities.find(e => e.kind === "run").id);
      return out;
    })()`);
    assert.deepEqual(edited, { editing: true, heading: `Edit issue ${plot.ref}`, prefilled: true, open: "true", save: "Save issue", closed: true, label: "Renamed plot", state: "closed", api: true, notRun: false });
    // A host that touches body classes on every focus change, even for absent classes, must not
    // retrigger the theme refresh, which re-renders the open picker and refocuses it: that loop froze the page.
    const churn = await evaluate(`new Promise(done => {
      let n = 0;
      const touch = () => { if (n++ < 50) document.body.classList.remove("ccity-absent"); };
      document.addEventListener("focusin", touch);
      town.viewer.pickVital("pulls");
      town.viewer.el.querySelector(".ccity-pick button[data-id]").focus();
      setTimeout(() => { document.removeEventListener("focusin", touch); const open = town.viewer.pickingVital(); town.viewer.closeVital(); done({ open, settled: n < 5 }); }, 300);
    })`);
    assert.deepEqual(churn, { open: "pulls", settled: true });

    // The repo picker: start empty (saved in IndexedDB as the player files an issue), switch, resume the saved city,
    // open a public repository anonymously (a stubbed api.github.com) read only, and report one that is missing.
    const picked = await evaluate(`(async () => {
      const EMPTY = "synthetic/picker-test", DB = "repotown-city:picker-test", gone = name => new Promise(r => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = r; });
      await gone(DB);
      const until = async f => { for (let i = 0; i < 300; i++) { const v = f(); if (v) return v; await new Promise(r => setTimeout(r, 20)); } throw new Error("timed out"); };
      const requests = [];
      const fetch = async (url, init) => {
        requests.push({ url, credentials: init.credentials, token: "Authorization" in init.headers });
        const path = url.replace("https://api.github.com/repos/", "").split("?")[0];
        const body = { "octo/pub": { full_name: "octo/pub", html_url: "https://github.com/octo/pub", default_branch: "main" },
          "octo/pub/issues": [{ number: 1, title: "Public bug", state: "open", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", labels: [], assignees: [] }],
          "octo/pub/pulls": [], "octo/pub/actions/workflows": { workflows: [] }, "octo/pub/actions/runs": { workflow_runs: [] } }[path];
        return body ? { ok: true, status: 200, headers: { get: () => null }, json: async () => body } : { ok: false, status: 404, headers: { get: () => null }, json: async () => ({ message: "Not Found" }) };
      };
      const box = document.createElement("div"); box.style.cssText = "position:fixed;left:0;top:0;width:900px;height:600px;z-index:99"; document.body.append(box);
      const s = RepoTown.mount(box, { id: "picker", picker: { empty: EMPTY, repos: ["octo/pub"], database: DB, fetch } });

      const out = { shown: !!s.el.querySelector(".ccity-picker"), focused: document.activeElement?.dataset.pick, viewer: !!s.viewer };
      s.el.querySelector('[data-pick="empty"]').click();
      await until(() => s.viewer);
      out.empty = { name: s.viewer.model.name, buildings: s.viewer.model.entities.filter(e => e.kind !== "hall").length, repo: s.repo?.kind };
      s.viewer.newIssue();
      const permit = s.viewer.el.querySelector(".ccity-is"), title = permit.querySelector(".ccity-is-name");
      title.value = "Saved plot"; title.dispatchEvent(new Event("input")); permit.querySelector(".ccity-is-file").click();
      await s.save();
      s.el.querySelector(".ccity-switch").click();
      out.back = !!s.el.querySelector(".ccity-picker") && !s.viewer && !s.repo;
      (await until(() => s.el.querySelector('[data-saved="' + EMPTY + '"]'))).click();
      await until(() => s.viewer);
      out.resumed = s.viewer.model.entities.filter(e => e.kind === "issue").map(e => e.label);
      s.el.querySelector(".ccity-switch").click();
      s.el.querySelector('[data-repo="octo/pub"]').click();
      await until(() => s.viewer);
      out.public = { name: s.viewer.model.name, issues: s.viewer.model.entities.filter(e => e.kind === "issue").map(e => e.label), mode: s.live.mode,
        chip: s.viewer.el.querySelector(".ccity-live").textContent.replace(/ \u00B7 [^\u00B7]*$/, ""), anonymous: requests.every(r => r.credentials === "omit" && !r.token) };
      out.readOnly = await s.live.act({ type: "merge" }).then(() => "wrote", e => /read only/.test(e.message));
      s.el.querySelector(".ccity-switch").click();
      const input = s.el.querySelector(".ccity-pick-gh input"); input.value = "octo/missing";
      s.el.querySelector(".ccity-pick-gh form").requestSubmit();
      out.missing = (await until(() => { const e = s.el.querySelector(".ccity-pick-error"); return e && !e.hidden && e.textContent; })).replace(/:.*/, "");
      input.value = "not a repo"; s.el.querySelector(".ccity-pick-gh form").requestSubmit();
      out.invalid = s.el.querySelector(".ccity-pick-error").textContent.includes("owner/name");
      s.destroy(); box.remove();
      out.db = { saved: await RepoTown.listSaved({ database: DB }), names: (await indexedDB.databases()).map(d => d.name).filter(n => n.includes("pub") || n.includes("picker-test")),
        deployment: RepoTown.dbName() };
      await gone(DB);
      return out;
    })()`);
    assert.deepEqual(picked, { shown: true, focused: "empty", viewer: false, empty: { name: "synthetic/picker-test", buildings: 0, repo: "synthetic" },
      back: true, resumed: ["Saved plot"], public: { name: "octo/pub", issues: ["Public bug"], mode: "read", chip: "\u25CF Live \u00B7 public \u00B7 read only", anonymous: true },
      readOnly: true, missing: "Could not open octo/missing", invalid: true,
      db: { saved: ["octo/pub", "synthetic/picker-test"], names: ["repotown-city:picker-test"], deployment: "repotown-city:/" } });
    assert.deepEqual(await evaluate(`window.errors`), []);
  } finally {
    browser.close();
    server.close();
  }
});
