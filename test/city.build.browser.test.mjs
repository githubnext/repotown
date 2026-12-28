import assert from "node:assert/strict";
import { heightOf, PITCH } from "../src/engine/layout.js";
import { OCTICONS } from "../src/engine/octicons.js";
import { cityTest } from "./city-browser.mjs";

cityTest("a sinking boat centers before opening details, even after moving away from a selection", async ({ send, evaluate }) => {
  const at = await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer;
    v.update({ name: "octo/harbor", releases: [{ id: "ship", tag: "v1" }],
      dependencies: [{ id: "pkg", version: "1", latest: "2", upstream: "vendor/pkg", number: 12, severity: "high" }] });
    v.fit();
    await frames2();
    const r = v.el.querySelector(".ccity-gl").getBoundingClientRect(), p = v.locate("pkg");
    return { x: r.x + p.x, y: r.y + p.y };
  });
  const click = async point => {
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  };
  const centered = ({ town }) => {
    const v = town.viewer, lot = v.layout.lots.get("pkg"), cam = v.camera();
    return Math.hypot(cam.x - lot.x, cam.z - lot.z) < 1e-6 && !v.el.querySelector("dialog[open]");
  };
  await click(at);
  assert.equal(await evaluate(centered), true);
  await evaluate(({ town, frames2 }) => { town.viewer.fit(); return frames2(); });
  await click(at);
  assert.equal(await evaluate(centered), true);
  const target = await evaluate(window => {
    const v = window.town.viewer, r = v.el.querySelector(".ccity-gl").getBoundingClientRect(), p = v.locate("pkg");
    window.rule = v.ui.install({ version: 1, id: "navigation", contributes: [
      { id: "click", point: "interactions", interaction: { itemClick: "centerOnly" } }
    ] });
    return { x: r.x + p.x, y: r.y + p.y };
  });
  await click(target);
  assert.equal(await evaluate(centered), true);
  await evaluate(({ rule, town, frames2 }) => { rule.dispose(); town.viewer.select(null); return frames2(); });
  await click(target);
  const details = await evaluate(({ town }) => {
    const dialog = town.viewer.el.querySelector(".ccity-details[open]");
    return [dialog.textContent, dialog.querySelector("a").href];
  });
  assert.match(details[0], /Upstreamvendor\/pkg.*Dependabot.*high severity/);
  assert.equal(details[1], "https://github.com/octo/harbor/security/dependabot/12");
});

cityTest("dependency updates sail out and back once, with the owner avatar and picking tracking the boat", async ({ send, evaluate }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const result = await evaluate(async ({ history, document, RepoTown }) => {
    history.replaceState(null, "", "?cityTime");
    const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src"), photos = [];
    Object.defineProperty(HTMLImageElement.prototype, "src", { ...src, set(url) {
      if (url.startsWith("https://avatars.githubusercontent.com/")) {
        photos.push({ url, cors: this.crossOrigin, policy: this.referrerPolicy, img: this });
        url = "/engine/assets/avatars/mona.jpg";
      }
      src.set.call(this, url);
    } });
    const box = document.createElement("div");
    box.style.cssText = "width:900px;height:600px"; document.body.append(box);
    const data = { name: "octo/town", dependencies: [{ id: "pkg", upstream: "vendor/pkg", version: "1", latest: "2", number: 12 }] };
    const v = RepoTown.view(box, data, { id: "boats" });
    try {
      await Promise.all(photos.map(o => o.img.decode()));
      const ctx = box.querySelector(".ccity-labels").getContext("2d"), draw = ctx.drawImage.bind(ctx);
      /** @type {{ x: number, y: number }} */
      let marker;
      ctx.drawImage = (img, ...args) => {
        if (img === photos[0]?.img) marker = { x: args[0] + args[2] / 2, y: args[1] + args[3] / 2 };
        draw(img, ...args);
      };
      function sample(game) {
        marker = null;
        RepoTown.advanceTime("boats", { game });
        const { x, y } = v.locate("pkg");
        return { x, y, picked: v.pick(x, y), marker: marker.x, ownerPick: v.pick(marker.x, marker.y) };
      }
      const dock = sample(2);
      const png = v.snapshot().startsWith("data:image/png;base64,");
      v.world.upgrade("pkg");
      const away = sample(1.8), returning = sample(1.5), back = sample(2);
      v.update({ dependencies: [{ id: "pkg", upstream: "vendor/pkg", version: "3" }] });
      const refreshed = sample(1.8);
      v.update({ dependencies: [{ id: "pkg", upstream: "vendor/pkg", version: "3" }] });
      return { png, photos: photos.map(({ url, cors, policy }) => [url, cors, policy]),
        positions: { dock, away, returning, back, refreshed, settled: sample(4) } };
    } finally { Object.defineProperty(HTMLImageElement.prototype, "src", src); v.destroy(); box.remove(); }
  });
  assert.ok(result.png);
  assert.deepEqual(result.photos, [["https://avatars.githubusercontent.com/vendor?s=96", "anonymous", "no-referrer"]]);
  const { dock, away, returning, back, refreshed, settled } = result.positions;
  for (const p of Object.values(result.positions)) {
    assert.equal(p.picked, "pkg");
    assert.equal(p.ownerPick, "pkg");
    assert.equal(p.marker, p.x);
  }
  assert.ok(away.x > returning.x && returning.x > dock.x);
  assert.deepEqual(back, dock);
  assert.deepEqual(refreshed, away);
  assert.deepEqual(settled, dock);
});

cityTest("the Releases picker focuses a Shipyard dock and clicking it opens safe release notes", async ({ send, evaluate }) => {
  const at = await evaluate(async ({ town, frames2 }) => {
    const v = town.viewer;
    v.update({ name: "octo/city", releases: [{ id: "ship", tag: "v2", name: "Preview", state: "prerelease", assets: 3, notes: "<b>New</b>" }] });
    v.fit();
    v.el.querySelector('[data-pick="releases"]').click();
    v.el.querySelector('.ccity-pick [data-id="ship"]').click();
    await frames2();
    const r = v.el.querySelector(".ccity-gl").getBoundingClientRect(), p = v.locate("ship");
    return { x: r.x + p.x, y: r.y + p.y, hit: v.pick(p.x, p.y), href: v.el.querySelector(".ccity-gh").href };
  });
  assert.equal(at.hit, "ship");
  assert.equal(at.href, "https://github.com/octo/city/releases/tag/v2");
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
  const details = await evaluate(({ town }) => {
    const dialog = town.viewer.el.querySelector(".ccity-details[open]");
    return [dialog.textContent, dialog.querySelector("a").href];
  });
  assert.match(details[0], /Preview.*v2.*prerelease.*Assets3.*Release notes<b>New<\/b>/);
  assert.equal(details[1], at.href);
});

cityTest("the release label appears only while hovering over its boat", async ({ send, evaluate }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const { boat, dock, left } = await evaluate(async (window, releaseHeight) => {
    window.history.replaceState(null, "", "?cityTime");
    const box = window.document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;width:900px;height:600px;z-index:10";
    window.document.body.append(box);
    const v = window.RepoTown.view(box, { name: "octo/harbor", releases: [{ id: "ship", tag: "v1.0.0" }] },
      // The minimap HUD covers the river in a 900 × 600 viewer; this test hovers the boat in the scene.
      { id: "release-hover", sound: false, minimap: false });
    await window.frames2();
    const canvas = v.el.querySelector(".ccity-gl"), r = canvas.getBoundingClientRect();
    const ctx = v.el.querySelector(".ccity-labels").getContext("2d"), texts = [], fillText = ctx.fillText.bind(ctx);
    const clearRect = ctx.clearRect.bind(ctx);
    ctx.clearRect = (...args) => { texts.length = 0; clearRect(...args); };
    ctx.fillText = (text, ...args) => { if (text === "v1.0.0") texts.push(args[0]); fillText(text, ...args); };
    window.releaseLabels = () => texts;
    window.selectRelease = () => v.select("ship");
    const { launch, z1 } = v.layout.river, lot = v.layout.lots.get("ship"), p = v.locate("ship");
    const { yaw, pitch, zoom } = v.camera();
    const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180;
    const dx = launch - lot.x, dz = z1 - 0.52 - lot.z, dy = 0.4 - releaseHeight / 2;
    return { left: r.left, dock: { x: r.left + p.x, y: r.top + p.y },
      boat: { x: r.left + p.x + zoom * (dx * Math.cos(a) - dz * Math.sin(a)),
        y: r.top + p.y + zoom * (Math.sin(b) * (dx * Math.sin(a) + dz * Math.cos(a)) - dy * Math.cos(b)) } };
  }, heightOf({ kind: "release" }));
  const move = at => send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
  const labels = () => evaluate(({ frames2, releaseLabels }) => frames2().then(releaseLabels));
  assert.deepEqual(await labels(), []);
  await evaluate(({ selectRelease }) => selectRelease());
  assert.deepEqual(await labels(), [], "selecting a release does not pin the floating label");
  await move(dock);
  assert.deepEqual(await labels(), [], "hovering over the shed is not hovering over the boat");
  await move(boat);
  const shown = await labels();
  assert.equal(shown.length, 1);
  assert.ok(Math.abs(shown[0] + left - boat.x) < 12, "the label is anchored to the boat");
  await move(dock);
  assert.deepEqual(await labels(), [], "moving off the boat hides the label even while selected");
  await move(boat);
  assert.equal((await labels()).length, 1);
  await evaluate(({ RepoTown }) => RepoTown.advanceTime("release-hover", { game: 6 }));
  assert.deepEqual(await labels(), [], "the boat sailing out from under the cursor hides its label");
});

cityTest("hovering a deployment airport previews its site without changing the published site link", async ({ send, evaluate }) => {
  const at = await evaluate(async window => {
    const v = window.town.viewer;
    const data = { name: "octo/city", deployments: [
      { id: "pages", environment: "github-pages", status: "success", url: new URL("/engine/fictional.html", window.location.href.replace("http:", "https:")).href },
      { id: "staging", environment: "staging" },
    ] };
    v.update(data);
    v.fit();
    v.el.querySelector('[data-pick="deployments"]').click();
    v.el.querySelector('.ccity-pick [data-id="pages"]').click();
    await window.frames2();
    const canvas = v.el.querySelector(".ccity-gl"), r = canvas.getBoundingClientRect();
    window.pointFor = id => { const p = v.locate(id); return { x: r.x + p.x, y: r.y + p.y }; };
    window.preview = () => v.el.querySelector(".ccity-tip iframe");
    window.updateSite = url => v.update({ ...data, deployments: [{ ...data.deployments[0], url }, data.deployments[1]] });
    const p = v.locate("pages");
    const { zoom, yaw, pitch } = v.camera(), a = yaw * Math.PI / 180, tilt = pitch * Math.PI / 180;
    const tiles = [];
    for (const z of [-0.5, 0.5]) for (let x = -2.5; x <= 2.5; x++) {
      tiles.push(v.pick(p.x + zoom * (x * Math.cos(a) - z * Math.sin(a)),
        p.y + zoom * (x * Math.sin(a) + z * Math.cos(a)) * Math.sin(tilt)));
    }
    return { ...window.pointFor("pages"), hit: v.pick(p.x, p.y), tiles, href: v.el.querySelector(".ccity-gh").href, url: data.deployments[0].url };
  });
  assert.equal(at.hit, "pages");
  assert.deepEqual(at.tiles, Array(12).fill("pages"));
  assert.equal(at.href, at.url);
  const move = ({ x, y }) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await move(at);
  const shown = await evaluate(window => {
    const frame = window.firstPreview = window.preview(), tip = frame.closest(".ccity-tip"), map = tip.closest(".ccity-map");
    const r = tip.getBoundingClientRect(), bounds = map.getBoundingClientRect();
    return { src: frame.src, title: frame.title, sandbox: frame.getAttribute("sandbox"), referrer: frame.referrerPolicy,
      credentialless: frame.credentialless, inert: frame.inert, cameraDenied: frame.allow.includes("camera 'none'"),
      tab: frame.tabIndex, pointer: getComputedStyle(frame).pointerEvents, fits: !tip.hidden &&
        r.left >= bounds.left && r.right <= bounds.right && r.top >= bounds.top && r.bottom <= bounds.bottom };
  });
  assert.deepEqual(shown, { src: at.href, title: "GitHub Pages site preview", sandbox: "", referrer: "no-referrer",
    credentialless: true, inert: true, cameraDenied: true, tab: -1, pointer: "none", fits: true });
  await move({ x: at.x + 1, y: at.y });
  assert.equal(await evaluate(({ preview, firstPreview }) => preview() === firstPreview), true, "pointer movement does not reload the frame");
  await move(await evaluate(({ pointFor }) => pointFor("staging")));
  assert.deepEqual(await evaluate(({ preview, town }) => [!!preview(), town.viewer.el.querySelector(".ccity-tip:not([hidden]) strong").textContent]), [false, "staging"]);
  await move(at);
  assert.equal(await evaluate(({ updateSite, preview }, url) => { updateSite(url); return preview().src; }, `${at.url}?updated`), `${at.url}?updated`);
  const insecureUrl = at.url.replace("https:", "http:");
  assert.deepEqual(await evaluate(({ updateSite, preview, town }, insecureUrl) => { updateSite(insecureUrl); return [!!preview(), town.viewer.el.querySelector(".ccity-gh").href]; }, insecureUrl),
    [false, insecureUrl], "HTTP deployments keep their link but are never loaded on hover");
  assert.equal(await evaluate(({ updateSite, preview }, url) => { updateSite(url); return preview().src; }, at.url), at.url);

  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
  const details = await evaluate(({ town, preview }) => {
    const dialog = town.viewer.el.querySelector(".ccity-details[open]"), a = dialog.querySelector("a");
    const screen = dialog.querySelector(".ccity-promptbyte");
    return [dialog.textContent, a.href, a.target, a.rel, !!preview(), screen?.dataset.state,
      screen?.querySelectorAll("button").length, screen?.getAttribute("aria-label")];
  });
  assert.match(details[0], /GitHub Pages.*View site.*success.*PROMPTBYTE.*DEPLOYMENT.*environment github-pages.*status success/);
  assert.deepEqual(details.slice(1), [at.href, "_blank", "noopener noreferrer", false, "success", 0,
    "PromptByte deployment screen: github-pages environment, success"]);
});

cityTest("production details distinguish service health from deployment status and identify the on-call developer", async ({ evaluate }) => {
  const rows = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div");
    document.body.append(box);
    const v = RepoTown.view(box, { name: "sample/air", host: false, deployments: [{ id: "prod", status: "failure" }, { id: "test" }],
      people: [{ id: "ada", avatar: "mona" }] }, { game: { production: { baseline: 0 } } });
    for (let i = 0; i < 60 && !v.world.production; i++) await frames2();
    v.world.setWeather("storm");
    for (let i = 0; i < 14; i++) v.world.step();
    for (let i = 0; i < 60 && v.world.production.at < .5; i++) await frames2();
    const read = id => {
      v.inspect(id);
      const text = v.el.querySelector(".ccity-details[open]").textContent;
      v.closeInspector();
      return text;
    };
    const sample = args => RepoTown.query(v.debugId, { what: "tile", ...args }).triangles;
    const result = [read("prod"), read("test"), read("ada"), v.world.production.weather, v.world.production.at,
      sample({ ref: "prod" }), sample({ ref: "test" }), sample({ kind: "deployment" })];
    v.destroy(); box.remove();
    return result;
  });
  assert.match(rows[0], /Statusfailure.*Productionhealthy.*WeatherStorm · 100% service stress.*On call.*ada/);
  assert.doesNotMatch(rows[1], /On call/);
  assert.match(rows[2], /On call.*ada.*Fatigue.*Night pages.*Efficiency/);
  assert.equal(rows[3], "storm");
  assert.ok(rows[4] >= .5);
  assert.ok(rows[5] > rows[6], "Only the production airport preview includes the storm");
  assert.equal(rows[6], rows[7]);
});

cityTest("deployment previews fail closed without credentialless support", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;width:900px;height:600px;z-index:10";
    document.body.append(box);
    const url = "https://127.0.0.1:1/";
    const proto = HTMLIFrameElement.prototype, descriptor = Object.getOwnPropertyDescriptor(proto, "credentialless");
    let v;
    Reflect.deleteProperty(proto, "credentialless");
    try {
      v = RepoTown.view(box, { name: "octo/city", deployments: [{ id: "site", url }] }, { sound: false });
    } finally {
      if (descriptor) Object.defineProperty(proto, "credentialless", descriptor);
    }
    try {
      await frames2();
      v.select("site");
      const canvas = box.querySelector(".ccity-gl"), r = canvas.getBoundingClientRect(), p = v.locate("site");
      canvas.dispatchEvent(new PointerEvent("pointermove", { pointerType: "mouse", clientX: r.left + p.x, clientY: r.top + p.y }));
      return { preview: !!box.querySelector(".ccity-tip iframe"), site: box.querySelector(".ccity-tip:not([hidden]) strong").textContent,
        href: box.querySelector(".ccity-gh").href };
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result, { preview: false, site: "site", href: "https://127.0.0.1:1/" });
});

cityTest("the issue editor shows activity below the body and closes or reopens with edits", async ({ evaluate }) => {
  const result = await evaluate(({ document, RepoTown }) => {
    const box = document.createElement("div");
    box.style.cssText = "width:304px;height:340px"; document.body.append(box);
    const v = RepoTown.view(box, {
      issues: [{ id: "i", title: "Repair the clock", body: "Original description" }, { id: "other", title: "Unrelated" }]
    }, { renderer: "none" });
    try {
      v.editIssue("i");
      const dialog = box.querySelector(".ccity-is"), body = dialog.querySelector("textarea");
      const timeline = dialog.querySelector(".ccity-is-timeline"), save = dialog.querySelector(".ccity-is-file");
      const toggle = dialog.querySelector("[aria-haspopup=menu]"), menu = dialog.querySelector("[role=menu]");
      const action = dialog.querySelector(".ccity-is-state");
      const key = value => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true }));
      const activity = () => [...timeline.querySelectorAll("li .ccity-timeline-heading")]
        .filter(el => el.checkVisibility()).map(el => el.innerText.split(" \u00b7 ")[0]);
      const prefilled = body.value;
      const inline = !dialog.querySelector("[role=tab]") && timeline.offsetHeight > 0 &&
        timeline.getBoundingClientRect().top >= body.getBoundingClientRect().bottom;
      const empty = timeline.textContent;
      body.value = "## Steps\n\n- Check the gears";
      toggle.focus(); key("ArrowDown");
      const bounds = dialog.getBoundingClientRect(), list = menu.getBoundingClientRect();
      const fits = !menu.hidden && list.left >= bounds.left && list.right <= bounds.right && dialog.clientWidth === dialog.scrollWidth;
      key("Escape");
      const dismissed = !dialog.hidden && menu.hidden && document.activeElement === toggle;
      toggle.click(); key("ArrowDown"); document.activeElement.click();
      const selected = menu.hidden && action.textContent === "Close as not planned" && v.model.byId.get("i").state === "open";
      action.click();
      const description = box.querySelector('.ccity-sr [data-id="i"]').textContent;
      v.editIssue("i");
      const saved = body.value;
      const closed = v.model.byId.get("i").state === "closed" && toggle.hidden && action.textContent === "Reopen issue";
      action.click();
      const reopened = v.model.byId.get("i").state === "open";
      v.editIssue("i");
      const history = activity();
      v.editIssue("other");
      const unrelated = timeline.textContent;
      v.newIssue();
      const filing = timeline.hidden && body.getClientRects().length > 0 && !body.value && action.parentElement.hidden && !save.hidden;
      return { prefilled, inline, empty, fits, dismissed, selected, closed, reopened, saved, history, description, unrelated, filing };
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result, { prefilled: "Original description", inline: true, empty: "No activity recorded yet.",
    fits: true, dismissed: true, selected: true, closed: true, reopened: true, saved: "## Steps\n\n- Check the gears",
    description: "Issue Repair the clock: closed as not planned",
    history: ["You closed this issue as not planned (description)", "You reopened this issue"],
    unrelated: "No activity recorded yet.", filing: true });
});

cityTest("filing on a zoned lot announces that lot's district", async ({ evaluate }) => {
  const announcements = await evaluate(({ document, RepoTown }, pitch) => {
    const box = document.createElement("div");
    box.style.cssText = "width:900px;height:600px";
    document.body.append(box);
    const v = RepoTown.view(box, { name: "sample/districts", host: false, issues: [{ id: "anchor-issue" }],
      agents: [{ id: "anchor-agent", engine: "copilot" }] }, {
      map: { grid: "iaH" }, renderer: "none", motion: false, sound: false, minimap: false,
    });
    try {
      const result = {};
      for (const kind of ["agent", "issue"]) {
        const block = [...v.world.plan.blocks.values()].find(block => block.kind === kind && block.slots.some(slot => slot == null));
        if (!block) throw new Error(`No free ${kind} block in ${JSON.stringify([...v.world.plan.blocks.values()].map(({ kind, bx, bz }) => [kind, bx, bz]))}`);
        const slot = block.slots.findIndex(id => id == null);
        const x = pitch * block.bx + (slot % 2) - 0.5, z = pitch * block.bz + (slot >> 1) - 0.5;
        if (!v.buildMenu({ x, z })) throw new Error(`Could not open a build menu in the ${kind} district`);
        v.el.querySelector('.ccity-build-item[data-kind="issue"]').click();
        const form = v.el.querySelector(".ccity-is");
        form.querySelector(".ccity-is-name").value = `Issue in ${kind}`;
        form.querySelector('[data-control="issue.submit"]').click();
        result[kind] = v.el.querySelector(".ccity-info").textContent;
      }
      return result;
    } finally { v.destroy(); box.remove(); }
  }, PITCH);
  assert.equal(announcements.agent, "Filed Issue in agent: a new zoned plot in the Agents district.");
  assert.equal(announcements.issue, "Filed Issue in issue: a new zoned plot in the Issues district.");
});

cityTest("the Assignee picker stages Copilot until Save issue and Cancel keeps the original assignee", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town }) => {
    const v = town.viewer;
    v.update({ name: "sample/test", issues: [{ id: "task", title: "Repaint the station", assignee: "ducky" }] });
    const owner = () => v.world.resolve("task").assignee;
    v.inspect("task");
    const inspector = v.el.querySelector("dialog[open]").innerText;
    v.closeInspector();
    const form = v.el.querySelector(".ccity-is");
    const selected = () => form.querySelector('[aria-label="Assignee"] [aria-pressed="true"]').textContent;
    const chooseCopilot = () => [...form.querySelectorAll('[aria-label="Assignee"] button')].find(b => b.textContent === "Copilot").click();
    v.editIssue("task");
    const shortcut = [inspector, form.innerText].some(text => text.includes("Assign to Agent"));
    chooseCopilot();
    const staged = [selected(), owner()];
    form.querySelector('[data-control="issue.cancel"]').click();
    v.editIssue("task");
    const cancelled = [selected(), owner()];
    chooseCopilot();
    form.querySelector('[data-control="issue.submit"]').click();
    return [shortcut, staged, cancelled, owner()];
  }), [false, ["Copilot", "ducky"], ["Ducky", "ducky"], "copilot"]);
});

cityTest("Markdown images open above the inspector and Escape restores the preview", async ({ evaluate, send }) => {
  const preview = await evaluate(async ({ town }) => {
    const v = town.viewer, image = "![Session spend](/engine/assets/avatars/clover.jpg)";
    v.update({ name: "octo/demo", issues: [{ id: "shot", title: "Screenshot", number: 3,
      body: "- " + image + "\n\n`" + image + "`\n![external](https://example.org/pixel.png)\n![local](/api)" }] });
    v.inspect("shot");
    const card = v.el.querySelector(".ccity-work-card"), button = card.querySelector("button.ccity-image");
    const img = button.querySelector("img");
    await img.decode();
    button.focus();
    return [card.querySelectorAll("img").length, card.querySelector("code").textContent === image,
      button.offsetWidth <= 232, img.alt, button.textContent];
  });
  assert.deepEqual(preview, [1, true, true, "Session spend", "Session spend"]);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  assert.ok(await evaluate(({ document }) => document.querySelector(".ccity-image-view:modal img")?.src === document.querySelector(".ccity-image img").src));
  const actions = await evaluate(async ({ document, frames2, navigator }) => {
    const dialog = document.querySelector(".ccity-image-view"), image = dialog.querySelector("img");
    await image.decode();
    await frames2();
    const click = label => dialog.querySelector('[aria-label="' + label + '"]').click();
    click("Zoom in");
    const enlarged = image.width > image.naturalWidth;
    click("Zoom out");
    const restored = image.width === image.naturalWidth;
    for (let i = 0; i < 12; i++) click("Zoom in");
    const stage = image.parentElement;
    const scrollable = stage.scrollHeight > stage.clientHeight && stage.scrollTop > 0;
    click("Fit image");
    const data = { enlarged, restored, scrollable, fit: image.width === image.naturalWidth };
    navigator.clipboard.write = async ([item]) => {
      const bitmap = await createImageBitmap(await item.getType("image/png"));
      data.copied = bitmap.width === image.naturalWidth;
      bitmap.close();
    };
    Object.defineProperty(navigator, "share", { configurable: true, value: async ({url, files}) => {
      if (files) data.file = files[0].type === "image/png" && files[0].size > 0;
      else data.shared = url === image.src;
    } });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
    try {
      click("Copy image");
      for (let i = 0; i < 30 && !data.copied; i++) await frames2();
      click("Share image");
      for (let i = 0; i < 30 && !data.file; i++) await frames2();
      Object.defineProperty(navigator, "canShare", { value: undefined });
      click("Share image");
      return data;
    } finally {
      delete navigator.clipboard.write;
      delete navigator.share;
      delete navigator.canShare;
    }
  });
  assert.deepEqual(actions, { enlarged: true, restored: true, scrollable: true, fit: true, copied: true, file: true, shared: true });
  const top = await evaluate(({ document }) => {
    const stage = document.querySelector(".ccity-image-stage");
    for (let i = 0; i < 8; i++) stage.dispatchEvent(new WheelEvent("wheel", {
      ctrlKey: true, deltaY: -120, clientX: 600, clientY: 400, cancelable: true
    }));
    return stage.scrollTop;
  });
  assert.ok(top > 60);
  for (const [type, y] of [["mousePressed", 400], ["mouseMoved", 460], ["mouseReleased", 460]]) {
    await send("Input.dispatchMouseEvent", { type, x: 600, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1 });
  }
  assert.equal(await evaluate(({ document }) => document.querySelector(".ccity-image-stage").scrollTop), top - 60);
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await evaluate(({ frames2 }) => frames2());
  assert.ok(await evaluate(({ document }) => document.activeElement.matches(".ccity-work:modal .ccity-image") && !document.querySelector(".ccity-image-view")));
});

cityTest("new issue descriptions keep source text and render bold markup without interpreting HTML", async ({ evaluate }) => {
  const result = await evaluate(({ town }) => {
    const v = town.viewer;
    v.update({ name: "example/town", issues: [{ id: "i", title: "Clock", number: 1 }] });
    v.newIssue("i");
    const form = v.el.querySelector(".ccity-is"), body = form.querySelector(".ccity-is-body");
    body.value = "**Steps**\n<b>Check & repair</b>";
    body.dispatchEvent(new Event("input"));
    const link = new URL(form.querySelector(".ccity-is-gh").href).searchParams.get("body");
    form.querySelector(".ccity-is-file").click();
    const issue = v.model.entities.find(e => e.kind === "issue" && e.id !== "i");
    v.el.querySelector('.ccity-sr [data-id="' + issue.id + '"]').dispatchEvent(new MouseEvent("click", { altKey: true }));
    const section = v.el.querySelector(".ccity-details[open] article");
    const description = section.querySelector("p");
    return { link, saved: issue.body, description: description.textContent,
      bold: description.querySelector("strong")?.textContent, safe: !description.querySelector("b") };
  });
  const body = "**Steps**\n<b>Check & repair</b>";
  assert.deepEqual(result, { link: `${body}\n\nRelated to #1`, saved: body,
    description: "Steps\n<b>Check & repair</b>", bold: "Steps", safe: true });
});

cityTest("live issue creation sends the description only after confirmation", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); document.body.append(box);
    const sent = [];
    const live = { mode: "write", repo: "example/town", labels: [{ name: "clock", color: "abcdef" }], data: { issues: [{ id: "issue-1", number: 1 }] },
      on() { return () => {}; }, start() {}, stop() {}, confirm() { this.confirmed = true; },
      async act(action) { sent.push(action); return { id: "issue-2" }; } };
    const v = RepoTown.view(box, null, { live, renderer: "none" });
    try {
      const rules = body => ({ version: 1, id: "permit", contributes: [
        { id: "follow", point: "issue.templates", view: { kind: "issue", ...(body === undefined ? {} : { body }), labels: ["clock", "bug"], assignee: "ducky" } }
      ] });
      const ext = v.ui.install(rules());
      v.newIssue("issue-1");
      const defaultReference = box.querySelector(".ccity-is-body").value;
      v.closeIssue(); ext.reload(rules("x".repeat(4000))); v.newIssue("issue-1");
      const bounded = box.querySelector(".ccity-is-body").value;
      v.closeIssue(); ext.reload(rules("Investigate {label}"));
      v.newIssue("issue-1");
      const reference = box.querySelector(".ccity-is-body").value;
      box.querySelector(".ccity-is-name").value = "Clock";
      box.querySelector(".ccity-is-body").value = "## Steps\nCheck the gears";
      box.querySelector(".ccity-is-file").click(); await frames2();
      const before = sent.length;
      box.querySelector(".ccity-real-yes").click(); await frames2();
      return { before, defaultReference, bounded: [bounded.length, bounded.endsWith("\n\nAbout #1")], reference, sent };
    } finally { v.destroy(); box.remove(); }
  }), { before: 0, defaultReference: "About #1", bounded: [4000, true], reference: "Investigate issue-1\n\nAbout #1", sent: [{ type: "issue.create", title: "Clock", body: "## Steps\nCheck the gears", labels: ["clock"], assignee: "" }] });
});

cityTest("a live city in write mode crafts new workflows on empty lots and proposes them", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); document.body.append(box);
    const sent = [];
    const live = { mode: "write", repo: "example/town", labels: [], data: { issues: [{ id: "issue-1", number: 1 }] },
      on() { return () => {}; }, start() {}, stop() {}, confirm() { this.confirmed = true; }, async source() { throw new Error("not needed"); },
      async act(action) { sent.push(action); return { id: "pull-9" }; } };
    const v = RepoTown.view(box, null, { live, renderer: "none" });
    const readBox = document.body.appendChild(document.createElement("div"));
    const reader = RepoTown.view(readBox, null, { live: { ...live, mode: "read" }, renderer: "none" });
    try {
      const menu = box.querySelector(".ccity-build"), items = () => [...menu.querySelectorAll("[role=menuitem]")];
      const pick = kind => { v.buildMenu(); items().find(b => b.dataset.kind === kind).click(); };
      const table = kind => box.querySelector(`.ccity-wf[data-table=${kind}]`);
      const status = kind => table(kind).querySelector(".ccity-wf-status").textContent;
      const opened = v.buildMenu(), kinds = items().map(b => b.dataset.kind);
      pick("run");
      const actions = { open: !table("run").hidden, status: status("run").includes("New .github/workflows/ci.yml") };
      table("run").querySelector(".ccity-wf-save").click(); await frames2();
      const asked = { confirm: !box.querySelector(".ccity-real").hidden, sent: sent.length };
      box.querySelector(".ccity-real-yes").click(); await frames2(); await frames2();
      const closed = table("run").hidden;
      pick("agent");
      const prompt = table("agent").querySelector(".ccity-wf-prompt");
      const agentic = status("agent").includes(".github/workflows/issue-triage.md");
      prompt.value = "# Nightly report\n\nSummarize yesterday's activity.";
      prompt.dispatchEvent(new Event("change")); await frames2();
      const renamed = status("agent").includes(".github/workflows/nightly-report.md");
      table("agent").querySelector("[data-act=close]").click(); await frames2();
      pick("agent");
      const kept = table("agent").querySelector(".ccity-wf-prompt").value.startsWith("# Nightly report");
      const run = table("agent").querySelector(".ccity-wf-save").disabled;
      return { opened, kinds, actions, asked, closed, sent: sent.map(a => [a.type, a.path, a.content.includes("workflow_dispatch")]),
        agentic, renamed, kept, run, reader: reader.buildMenu() };
    } finally { v.destroy(); reader.destroy(); box.remove(); readBox.remove(); }
  }), {
    opened: true, kinds: ["issue", "agent", "run"], actions: { open: true, status: true },
    asked: { confirm: true, sent: 0 }, closed: true, sent: [["workflow.create", ".github/workflows/ci.yml", true]],
    agentic: true, renamed: true, kept: true, run: false, reader: false,
  });
});

cityTest("Close as not planned confirms the reason and sends one live edit", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); document.body.append(box);
    const sent = [];
    const live = {
      mode: "write", repo: "example/town", data: { issues: [{ id: "issue-1", number: 1 }] },
      on() { return () => {}; }, start() {}, stop() {}, confirm() { this.confirmed = true; },
      async act(action) { sent.push(action); return { changed: true }; }
    };
    const v = RepoTown.view(box, null, { live, renderer: "none" });
    try {
      v.editIssue("issue-1");
      const dialog = box.querySelector(".ccity-is"), confirm = box.querySelector(".ccity-real");
      const close = async () => {
        dialog.querySelector(".ccity-is-toggle").click();
        [...dialog.querySelectorAll("[role=menuitemradio]")].find(b => b.textContent === "Close as not planned").click();
        dialog.querySelector(".ccity-is-state").click();
        await frames2();
      };
      dialog.querySelector(".ccity-is-body").value = "New description";
      await close();
      const prompted = !confirm.hidden && confirm.textContent.includes("close #1 as not planned") && !sent.length;
      confirm.querySelector(".ccity-real-actions button:first-child").click(); await frames2();
      const cancelled = !dialog.hidden && !sent.length;
      await close();
      confirm.querySelector(".ccity-real-yes").click(); await frames2();
      return { prompted, cancelled, sent, closed: dialog.hidden };
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result, { prompted: true, cancelled: true, closed: true,
    sent: [{ type: "issue.edit", id: "issue-1", body: "New description", state: "closed", closeReason: "not planned" }] });
});

cityTest("posting an issue comment preserves unsaved edits and isolates drafts between issues", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); document.body.append(box);
    const v = RepoTown.view(box, { issues: [{ id: "i", title: "Clock", body: "Original" }, { id: "j" }] }, { renderer: "none" });
    try {
      v.editIssue("i");
      const dialog = box.querySelector(".ccity-is"), comment = dialog.querySelector(".ccity-is-comment");
      const post = dialog.querySelector(".ccity-is-post"), body = dialog.querySelector(".ccity-is-body");
      const type = value => { comment.value = value; comment.dispatchEvent(new Event("input")); };
      body.value = "Pending edit";
      type("  \n"); const blank = post.disabled;
      type("First line\n<img src=x>");
      dialog.querySelector(".ccity-is-file").click();
      const guarded = !dialog.hidden && document.activeElement === comment && !post.disabled;
      comment.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }));
      await frames2();
      const timeline = dialog.querySelector(".ccity-is-timeline");
      const posted = !dialog.hidden && !comment.value && post.disabled && !timeline.querySelector("img");
      const message = timeline.querySelector("li .ccity-timeline-body");
      const rendered = message?.checkVisibility() ? message.innerText : null;
      const draft = body.value, original = v.model.byId.get("i").body;
      dialog.querySelector(".ccity-is-file").click();
      v.editIssue("i");
      const saved = body.value === draft;
      const history = [...timeline.querySelectorAll("li .ccity-timeline-heading")].map(el => el.innerText.split(" \u00b7 ")[0]);
      type("Another draft"); v.editIssue("j");
      const clean = !comment.value && post.disabled && !timeline.querySelector("li");
      v.newIssue();
      return { blank, guarded, posted, rendered, draft, original, saved, history, clean, hidden: !comment.getClientRects().length };
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result, { blank: true, guarded: true, posted: true, rendered: "First line\n<img src=x>",
    draft: "Pending edit", original: "Original", saved: true, history: ["You commented", "You edited this issue (description)"],
    clean: true, hidden: true });
});

cityTest("live comments require confirmation, keep failed drafts and ignore late replies", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); document.body.append(box);
    const sent = [];
    /** @type {() => void} */
    let finish;
    const live = {
      mode: "write", repo: "example/town", data: { issues: [{ id: "issue-1", number: 1 }, { id: "issue-2", number: 2 }] },
      on() { return () => {}; }, start() {}, stop() {}, confirm() { this.confirmed = true; },
      async issue() { return { body: "Original", timeline: [{ text: "Issue opened" }] }; },
      async act(action) {
        sent.push(action);
        if (sent.length === 1) throw new Error("Posting failed");
        return new Promise(resolve => { finish = () => resolve({ changed: true }); });
      }
    };
    const v = RepoTown.view(box, null, { live, renderer: "none" });
    try {
      v.editIssue("issue-1");
      const dialog = box.querySelector(".ccity-is"), comment = dialog.querySelector(".ccity-is-comment");
      const post = dialog.querySelector(".ccity-is-post"), body = dialog.querySelector(".ccity-is-body");
      const type = value => { comment.value = value; comment.dispatchEvent(new Event("input")); };
      const loading = comment.readOnly; await frames2();
      body.value = "Unsaved"; type("**Hello**"); post.click();
      box.querySelector(".ccity-real-actions button:first-child").click(); await frames2();
      const cancelled = !sent.length && comment.value === "**Hello**";
      post.click(); box.querySelector(".ccity-real-yes").click(); await frames2();
      const failed = dialog.textContent.includes("Posting failed") && !post.disabled && comment.value === "**Hello**";
      post.click(); post.click(); await frames2();
      const pending = comment.readOnly && post.disabled && dialog.querySelector(".ccity-is-file").disabled;
      finish(); await frames2();
      const posted = !comment.value && body.value === "Unsaved" && dialog.querySelectorAll(".ccity-is-timeline li").length === 2;
      type("Late"); post.click(); await frames2();
      v.editIssue("issue-2"); await frames2(); type("Next draft"); finish(); await frames2();
      const isolated = comment.value === "Next draft" && !dialog.textContent.includes("Late");
      return { loading, cancelled, failed, pending, posted, isolated, sent };
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result, { loading: true, cancelled: true, failed: true, pending: true, posted: true, isolated: true,
    sent: ["**Hello**", "**Hello**", "Late"].map(body => ({ type: "issue.comment", id: "issue-1", body })) });
});

cityTest("a live description edit only submits the changed field", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, RepoTown, frames2 }) => {
    const box = document.createElement("div"); document.body.append(box);
    const sent = [], edits = [];
    /** @type {(issue: object) => void} */
    let resolveIssue;
    const live = {
      mode: "write", confirmed: true, data: { name: "example/town", issues: [{ id: "issue-1", number: 1, title: "Shortened snapshot title" }] },
      on() { return () => {}; }, start() {}, stop() {},
      issue() { return new Promise(resolve => { resolveIssue = resolve; }); },
      async act(action) { sent.push(action); return { id: action.id, changed: true }; }
    };
    const v = RepoTown.view(box, null, { live, renderer: "none", onIssueEdit: (_, keys) => edits.push(keys) });
    try {
      v.editIssue("issue-1");
      const dialog = box.querySelector(".ccity-is"), body = dialog.querySelector("textarea"), save = dialog.querySelector(".ccity-is-file");
      const loading = body.readOnly && save.disabled;
      await Promise.resolve();
      resolveIssue({ body: "Original", timeline: [{ text: "Issue opened" }] });
      await frames2();
      const loaded = body.value;
      body.value = "Changed"; save.click();
      await frames2();
      return { loading, loaded, sent, edits, closed: dialog.hidden };
    } finally { v.destroy(); box.remove(); }
  });
  assert.deepEqual(result, { loading: true, loaded: "Original", sent: [{ type: "issue.edit", id: "issue-1", body: "Changed" }],
    edits: [["body"]], closed: true });
});

cityTest("Escape dismisses the picker before the held block and crafting table regardless of focus", async ({ send, evaluate }) => {
  await evaluate(({ town, document }) => {
    const v = town.viewer;
    v.editWorkflow("aw-docs");
    v.el.querySelector('[data-inv="on:issues"]').click();
    const slot = document.activeElement;
    v.pickVital("issues");
    slot.focus();
  });
  const state = () => evaluate(({ town }) => [town.viewer.pickingVital(), !!town.viewer.el.querySelector(".ccity-wf-holding"), town.viewer.editing()]);
  assert.deepEqual(await state(), ["issues", true, "aw-docs"]);
  for (const expected of [[null, true, "aw-docs"], [null, false, "aw-docs"], [null, false, null]]) {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    assert.deepEqual(await state(), expected);
  }
});

cityTest("build on empty lots, edit issues and switch between saved repositories", async ({ send, evaluate }) => {
  // Building on empty lots (the demo has no host, so no GitHub link): with a run selected, hovering a free issues lot
  // highlights it, clicking it opens the build menu, Issue opens the permit about the run, and filing stakes the plot on that lot.
  await evaluate(({ town }) => town.viewer.select(town.viewer.model.entities.find(e => e.kind === "run").id));
  const spot = kind => evaluate(({ town, document }, kind) => {
    const canvas = town.viewer.el.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect(), scale = r.width / canvas.clientWidth;
    for (let y = 20; y < canvas.clientHeight - 20; y += 7) for (let x = 20; x < canvas.clientWidth - 20; x += 7) {
      const lot = town.viewer.lotAt(x, y), at = { x: r.x + x * scale, y: r.y + y * scale };
      if (lot && lot.district === kind && !town.viewer.pick(x, y) && document.elementFromPoint(at.x, at.y) === canvas) return { at, lot };
    }
    return null;
  }, kind);
  const free = await spot("issue");
  assert.ok(free, "a free lot in the issues district is on screen");
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...free.at });
  assert.equal(await evaluate(({ town }) => town.viewer.el.querySelector("canvas.ccity-gl").classList.contains("ccity-lot")), true, "an empty lot highlights on hover");
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...free.at, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...free.at, button: "left", clickCount: 1 });
  const issued = await evaluate(({ town, document }, expectedLot) => {
    const el = town.viewer.el, menu = el.querySelector(".ccity-build"), run = town.viewer.model.entities.find(e => e.kind === "run");
    const items = [...menu.querySelectorAll("[role=menuitem]")];
    const out = { bar: [...el.querySelectorAll(".ccity-bar button")].some(b => /^\+ (Issue|Workflow)$/.test(b.textContent)), menu: !menu.hidden,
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
      placed: lot && [lot.bx, lot.bz, lot.slot].join() === expectedLot,
      listed: !!el.querySelector('.ccity-sr button[data-id="' + issue?.id + '"][aria-pressed="true"]') });
    town.viewer.newIssue(); permit.querySelector(".ccity-is-file").click();
    out.required = !permit.hidden && /title is required/i.test(permit.querySelector(".ccity-is-status").textContent);
    town.viewer.closeIssue(); out.cancelled = permit.hidden;
    return out;
  }, [free.lot.bx, free.lot.bz, free.lot.slot].join());
  assert.deepEqual(issued, { bar: false, menu: true, items: ["issue", "agent", "run", "task"], focused: true, about: true, menuClosed: true, open: true, prefilled: true, github: true,
    closed: true, assignee: "ducky", flow: true, placed: true, listed: true, required: true, cancelled: true });
  // The keyboard: B opens the menu on the free lot nearest the view's centre, Escape closes it; an agentic workflows lot builds a factory there.
  const workflowLot = await spot("agent");
  const built = await evaluate(({ town, document }, targetLot, expectedLot) => {
    const el = town.viewer.el, menu = el.querySelector(".ccity-build"), canvas = el.querySelector("canvas.ccity-gl");
    canvas.focus();
    const key = k => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    key("b"); const out = { keyed: !menu.hidden && menu.contains(document.activeElement) };
    key("Escape"); out.escaped = menu.hidden && document.activeElement === canvas;
    out.opened = town.viewer.buildMenu(targetLot);
    const button = menu.querySelector('[data-kind="agent"]');
    out.menuIcon = button.querySelector("svg path").getAttribute("d");
    button.click();
    const id = town.viewer.editing(), lot = town.viewer.layout.lots.get(id);
    out.factory = town.viewer.model.byId.get(id)?.kind === "agent";
    out.placed = lot && [lot.bx, lot.bz, lot.slot].join() === expectedLot;
    out.craftIcon = el.querySelector('.ccity-wf[data-table="agent"] [data-tab="craft"] svg path').getAttribute("d");
    town.viewer.closeEditor();
    return out;
  }, workflowLot?.lot ?? null, workflowLot ? [workflowLot.lot.bx, workflowLot.lot.bz, workflowLot.lot.slot].join() : "");
  assert.ok(workflowLot, "a free lot in the agentic workflows district is on screen");
  const [workflowIcon] = OCTICONS["workflow-ai"];
  assert.deepEqual(built, { keyed: true, escaped: true, opened: true, menuIcon: workflowIcon, factory: true, placed: true, craftIcon: workflowIcon });
  // Clicking a vital sign lists its buildings; choosing one selects it and centres the view on its lot.
  const chipAt = await evaluate(({ town }) => { town.viewer.fit(); const r = town.viewer.el.querySelector('.ccity-stats [data-pick="issues"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...chipAt });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...chipAt, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...chipAt, button: "left", clickCount: 1 });
  const picker = await evaluate(({ town, document }) => {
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
  });
  assert.deepEqual(picker, { open: true, expanded: "true", heading: "Open issues", items: true, focused: true, escaped: true, chosen: true, selected: "true", centred: true, nothing: true });
  // Start away from the plot, then open the permit once the plot is centred.
  await evaluate(({ town, frames2 }) => { town.viewer.fit(); return frames2(); });
  const plot = await evaluate(({ town, document }) => {
    const canvas = town.viewer.el.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect(), scale = r.width / canvas.clientWidth;
    for (const e of town.viewer.model.entities.filter(e => e.kind === "issue" && e.state === "open")) {
      const p = town.viewer.locate(e.id), at = { x: r.x + p.x * scale, y: r.y + p.y * scale };
      if (town.viewer.pick(p.x, p.y) === e.id && document.elementFromPoint(at.x, at.y) === canvas) return { at, id: e.id, label: e.label, ref: e.ref || e.id };
    }
    return null;
  });
  assert.ok(plot, "an open issue's plot is on screen");
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...plot.at });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...plot.at, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...plot.at, button: "left", clickCount: 1 });
  assert.equal(await evaluate(({ town }) => town.viewer.el.querySelector(".ccity-is").hidden), true);
  const centeredPlot = await evaluate(async ({ frames2, town }, issueId) => {
    await frames2();
    const v = town.viewer, r = v.el.querySelector(".ccity-gl").getBoundingClientRect(), p = v.locate(issueId);
    return { x: r.x + p.x, y: r.y + p.y };
  }, plot.id);
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...centeredPlot, button: "left", clickCount: 1 });
  // The click also zooms in on the plot, landing it beside the permit it opened (not under it), and a glow marks it.
  await new Promise(r => setTimeout(r, 600));
  assert.deepEqual(await evaluate(({ town }, issueId) => {
    const id = issueId, canvas = town.viewer.el.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect(), scale = r.width / canvas.clientWidth;
    const p = town.viewer.locate(id), at = { x: r.x + p.x * scale, y: r.y + p.y * scale }, form = town.viewer.el.querySelector(".ccity-is").getBoundingClientRect();
    const covered = at.x >= form.left && at.x <= form.right && at.y >= form.top && at.y <= form.bottom;
    return { onScreen: at.x > r.left && at.x < r.right && at.y > r.top && at.y < r.bottom, covered, zoomed: town.viewer.camera().zoom >= 60, glowing: town.viewer.glowing() };
  }, plot.id), { onScreen: true, covered: false, zoomed: true, glowing: plot.id });
  const edited = await evaluate(({ town }, issueId) => {
    const permit = town.viewer.el.querySelector(".ccity-is"), title = permit.querySelector(".ccity-is-name"), id = issueId;
    const issue = town.viewer.model.byId.get(id), action = permit.querySelector(".ccity-is-state");
    const out = { editing: town.viewer.editingIssue() === id, heading: permit.querySelector("h2").textContent, prefilled: title.value === issue.label,
      open: action.textContent, save: permit.querySelector(".ccity-is-file").textContent };
    title.value = "Renamed plot"; title.dispatchEvent(new Event("input"));
    action.click();
    const now = town.viewer.model.byId.get(id);
    Object.assign(out, { closed: permit.hidden, label: now.label, state: now.state });
    out.api = town.viewer.editIssue(id) && town.viewer.editingIssue() === id && action.textContent === "Reopen issue";
    town.viewer.closeIssue();
    out.notRun = town.viewer.editIssue(town.viewer.model.entities.find(e => e.kind === "run").id);
    return out;
  }, plot.id);
  assert.deepEqual(edited, { editing: true, heading: `${plot.label} ${plot.ref}`, prefilled: true, open: "Close issue", save: "Save issue", closed: true, label: "Renamed plot", state: "closed", api: true, notRun: false });
  // A host that touches body classes on every focus change, even for absent classes, must not
  // retrigger the theme refresh, which re-renders the open picker and refocuses it: that loop froze the page.
  const churn = await evaluate(({ document, town }) => new Promise(done => {
    let n = 0;
    const touch = () => { if (n++ < 50) document.body.classList.remove("ccity-absent"); };
    document.addEventListener("focusin", touch);
    town.viewer.pickVital("pulls");
    town.viewer.el.querySelector(".ccity-pick button[data-id]").focus();
    setTimeout(() => { document.removeEventListener("focusin", touch); const open = town.viewer.pickingVital(); town.viewer.closeVital(); done({ open, settled: n < 5 }); }, 300);
  }));
  assert.deepEqual(churn, { open: "pulls", settled: true });

  await evaluate(({ town, frames2 }) => { town.viewer.fit(); return frames2(); });
  const park = await spot(null);
  assert.ok(park, "a free lot outside a district is on screen");
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...park.at, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...park.at, button: "left", clickCount: 1 });
  const session = await evaluate(({ town, document }, parkLot) => {
    const v = town.viewer, el = v.el, at = parkLot;
    const button = () => el.querySelector(".ccity-build:not([hidden]) [data-kind=task]");
    const chat = el.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
    const out = { label: button().textContent };
    button().click();
    out.focused = chat.open && document.activeElement === prompt;
    out.simulated = /simulated.*nothing is sent to GitHub/.test(chat.querySelector("small").textContent);
    chat.querySelector("[aria-label='Close session']").click();
    out.cancelled = !chat.open && !v.model.entities.some(e => e.sessionPrompt) && v.buildMenu(at);
    button().click();
    prompt.value = "   ";
    chat.querySelector("form").requestSubmit();
    out.required = chat.open && /Enter a prompt/.test(chat.querySelector("[role=alert]").textContent);
    prompt.value = "Update the station documentation";
    chat.querySelector("form").requestSubmit();
    const item = v.model.entities.find(e => e.sessionPrompt === prompt.value), placed = v.layout.lots.get(item?.id);
    out.started = !chat.open && item?.state;
    out.placed = placed && placed.bx === at.bx && placed.bz === at.bz && placed.slot === at.slot;
    out.occupied = !v.buildMenu(at);
    return out;
  }, park.lot);
  assert.deepEqual(session, { label: "Agent session", focused: true, simulated: true, cancelled: true, required: true, started: "pending", placed: true, occupied: true });
  const lab = await evaluate(async ({ frames2, town }) => {
    await frames2();
    const v = town.viewer, canvas = v.el.querySelector("canvas.ccity-gl"), r = canvas.getBoundingClientRect(), scale = r.width / canvas.clientWidth;
    const p = v.locate(v.model.entities.find(e => e.sessionPrompt).id);
    return { x: r.x + p.x * scale, y: r.y + p.y * scale };
  });
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...lab, button: "left", clickCount: 1 });
  assert.equal(await evaluate(({ document }) => document.activeElement.matches(".ccity-chat[open] textarea")), true);
  const enter = async modifiers => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r", modifiers });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, modifiers });
  };
  await send("Input.insertText", { text: "Include examples" });
  await enter(8); // Shift+Enter
  await send("Input.insertText", { text: "Use <b>literal</b> text" });
  await enter(0);
  const conversation = await evaluate(async ({ town, document, frames2 }) => {
    const v = town.viewer, chat = v.el.querySelector(".ccity-chat"), prompt = chat.querySelector("textarea");
    const out = { ready: chat.open && !prompt.value && document.activeElement === prompt };
    const sections = [...chat.querySelectorAll("[role=log] details")];
    out.collapsed = sections.length === 4 && sections.every(s => !s.open);
    sections[2].querySelector("summary").click();
    sections[3].querySelector("summary").click();
    prompt.value = "Check the links";
    chat.querySelector("button[type=submit]").click();
    out.expanded = sections[2].open && sections[2].innerText.includes("same lot") &&
      sections[3].open && sections[3].innerText.includes("world.replySession") && sections[3].innerText.includes("<b>literal</b>");
    await frames2();
    const log = chat.querySelector("[role=log]"), top = chat.querySelector(".ccity-chat-title button");
    prompt.value = "Unsent follow-up";
    out.canJump = log.scrollTop > 0 && top.offsetWidth > 0;
    top.click();
    await frames2();
    out.atTop = log.scrollTop === 0 && !top.offsetWidth && document.activeElement === log &&
      prompt.value === "Unsent follow-up" && sections[2].open && sections[3].open;
    chat.close();
    const labs = v.model.entities.filter(e => e.sessionPrompt);
    v.el.querySelector('.ccity-sr [data-id="' + labs[0].id + '"]').click();
    out.labs = labs.length;
    out.messages = [...chat.querySelectorAll("[role=log] .ccity-chat-you > div")].map(e => e.textContent);
    out.responded = chat.open && chat.querySelectorAll(".ccity-chat-copilot").length === 3;
    chat.close();
    return out;
  });
  assert.deepEqual(conversation, { ready: true, labs: 1, responded: true, collapsed: true, expanded: true, canJump: true, atTop: true,
    messages: ["Update the station documentation", "Include examples\nUse <b>literal</b> text", "Check the links"] });

  // The repo picker: start empty (saved in IndexedDB as the player files an issue), switch, resume the saved city,
  // open a public repository anonymously (a stubbed api.github.com) read only, and report one that is missing.
  const picked = await evaluate(async ({ document, RepoTown }) => {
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
    out.empty = { name: s.viewer.model.name, buildings: s.viewer.world.model.entities.filter(e => e.kind !== "hall").length, repo: s.repo?.kind };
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
    await s.viewer.ui.ready;
    out.public = { name: s.viewer.model.name, issues: s.viewer.model.entities.filter(e => e.kind === "issue").map(e => e.label), mode: s.live.mode,
      chip: s.viewer.el.querySelector(".ccity-live").textContent.replace(/ · [^·]*$/, ""), anonymous: requests.every(r => r.credentials === "omit" && !r.token) };
    out.noBuild = !s.viewer.buildMenu();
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
  });
  assert.deepEqual(picked, { shown: true, focused: "empty", viewer: false, empty: { name: "synthetic/picker-test", buildings: 0, repo: "synthetic" },
    back: true, resumed: ["Saved plot"], public: { name: "octo/pub", issues: ["Public bug"], mode: "read", chip: "\u25CF Live \u00B7 public \u00B7 read only", anonymous: true },
    noBuild: true, readOnly: true, missing: "Could not open octo/missing", invalid: true,
    db: { saved: ["octo/pub", "synthetic/picker-test"], names: ["repotown-city:picker-test"], deployment: "repotown-city:/" } });
});
