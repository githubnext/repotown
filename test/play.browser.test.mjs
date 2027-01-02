import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { crc32, inflateRawSync } from "node:zlib";
import { findChrome, launch } from "../src/runtime/browser.mjs";
import { startPreview } from "../src/runtime/serve.mjs";
import { OCTICONS } from "../src/engine/octicons.js";
import { LABELS } from "../src/engine/issues.js";
import { safeSlug } from "../src/engine/safe-names.js";
import { cityTest, onNewDocument, pageEvaluator } from "./city-browser.mjs";
import campaignCatalog from "../src/engine/levels.contributes.json" with { type: "json" };

const chrome = findChrome();

cityTest("Greenfield distinguishes visitor progress from the player's own star", async ({ evaluate, navigate, send }) => {
  await navigate("?level=greenfield&cityTime");
  const starred = await evaluate(({ town, document }) => {
    const v = town.viewer;
    v.inspect("branch");
    const buttons = [...document.querySelectorAll("button")];
    buttons.find(el => el.checkVisibility() && el.textContent.trim() === "Code").click();
    const star = buttons.find(el => el.getAttribute("aria-label")?.startsWith("Star octo/greenfield"));
    star.click();
    v.closeInspector();
    return star.getAttribute("aria-label");
  });
  assert.match(starred, /Unstar .*: 1 star$/);
  const { nodes } = await send("Accessibility.getFullAXTree");
  assert.ok(nodes.some(node => !node.ignored && node.name?.value?.includes("Visitor stars: 0 / 3")));
});

cityTest("Greenfield exposes a unique Apply team changes button after placing a resident", async ({ evaluate, navigate, send }) => {
  await navigate("?level=greenfield&cityTime");
  await evaluate(({ town, document }) => {
    town.viewer.inspect("branch");
    const button = name => [...document.querySelectorAll("button")].find(el =>
      el.checkVisibility() && (el.getAttribute("aria-label") || el.textContent.trim()) === name);
    button("New NPC · Mona").click();
    button("Empty team slot 5: place New NPC · Mona").click();
  });
  const { nodes } = await send("Accessibility.getFullAXTree");
  assert.equal(nodes.filter(node => !node.ignored && node.role?.value === "button" &&
    node.name?.value === "Apply team changes").length, 1);
  await evaluate(({ document }) => document.querySelector('button.ccity-wf-save[aria-label="Apply team changes"]').click());
  assert.ok(await evaluate(({ town }) => town.viewer.world.model.people.some(person => person.id === "mona-1")));
});

cityTest("Demo refreshes keep closed issues for one game day without bringing them back", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town, citySim }) => {
    const v = town.viewer, w = v.world;
    const issues = w.model.entities.filter(e => e.kind === "issue");
    const closed = issues.find(e => e.state === "closed").id;
    const edited = issues.find(e => e.state === "open").id;
    w.editIssue(edited, { state: "closed" });
    function refresh() {
      citySim.tick();
      v.update(citySim.snapshot());
      return [closed, edited].map(id => v.model.byId.get(id)?.state ?? "gone");
    }
    const day = Math.round(w.economy().dayLength / w.game.step);
    for (let i = 1; i < day; i++) w.step();
    const before = refresh();
    w.step();
    return [before, refresh(), refresh()];
  }), [["closed", "closed"], ["gone", "gone"], ["gone", "gone"]]);
});

cityTest("Minimal practice HUD is scoped to embeds and preserves selected counters", async ({ evaluate, navigate }) => {
  const search = "?practice&minimal&counters=issues&config=%7B%7D";
  await navigate(search);
  const [standalone, embedded] = await evaluate(async ({ town, document, location }) => {
    const visible = doc => [".ccity-stats", ".ccity-bar", ".ccity-foot", "main footer", "#trace"]
      .map(selector => doc.querySelector(selector).getClientRects().length > 0);
    await town.viewer.ui.ready;
    const standalone = visible(document);
    const frame = document.createElement("iframe");
    const loaded = new Promise(resolve => frame.onload = resolve);
    frame.src = location.href;
    document.body.append(frame);
    await loaded;
    await frame.contentWindow.town.viewer.ui.ready;
    return [standalone, visible(frame.contentDocument)];
  });
  assert.deepEqual(standalone, [true, true, true, true, true]);
  assert.deepEqual(embedded, [true, false, false, false, false]);
});

cityTest("Zen mode hides the HUD and films stories with a caption", async ({ evaluate, navigate }) => {
  await navigate("?zen=3");
  const zen = await evaluate(async ({ town, document }) => {
    const v = town.viewer, shown = selector => !!document.querySelector(selector)?.getClientRects().length;
    for (let i = 0; i < 600 && !v.director.state().shot; i++) {
      v.world.step();
      await new Promise(requestAnimationFrame);
    }
    const caption = document.querySelector(".ccity-zen-caption");
    return { hud: shown(".ccity-hud"), shot: !!v.director.state().shot, caption: caption?.textContent ?? "" };
  });
  assert.equal(zen.hud, false);
  assert.ok(zen.shot, "the director picks a story");
  assert.ok(zen.caption.length > 0, "the caption names the story");
  await navigate("?zen&config=%7B%7D");
  assert.equal(await evaluate(({ town, document }) => !!town.viewer.director && !document.querySelector(".ccity-hud")?.getClientRects().length), true);
});

cityTest("?readonly keeps inspection but turns off every control that changes the town", async ({ evaluate, navigate }) => {
  const probe = async ({ town, document }) => {
    const v = town.viewer;
    await v.ui.ready;
    const agent = v.world.model.entities.find(e => e.kind === "agent" && !e.lab);
    const person = v.world.playbooks.roster()[0];
    const result = {
      hud: !!document.querySelector(".ccity-hud")?.getClientRects().length,
      newIssue: !!v.newIssue(), build: !!v.buildMenu(),
    };
    v.closeIssue?.(); v.closeEditor?.();
    result.workflow = !!v.editWorkflow(agent.id);
    result.workflowLocked = document.querySelector(".ccity-wf:not([hidden])")?.dataset.readonly === "true";
    v.closeEditor();
    result.resident = !!v.editPlaybooks(person);
    result.residentLocked = document.querySelector(".ccity-wf:not([hidden])")?.dataset.readonly === "true";
    v.closeEditor();
    return result;
  };
  await navigate("?practice&creative&readonly");
  assert.deepEqual(await evaluate(probe), { hud: true, newIssue: false, build: false,
    workflow: true, workflowLocked: true, resident: true, residentLocked: true });
  await navigate("?practice&creative");
  assert.deepEqual(await evaluate(probe), { hud: true, newIssue: true, build: true,
    workflow: true, workflowLocked: false, resident: true, residentLocked: false });
});

cityTest("The title screen toggles sound and keeps the town's player in step", async ({ navigate, evaluate }) => {
  await evaluate(({ localStorage }) => localStorage.removeItem("repotown-city-sound"));
  await navigate();
  assert.deepEqual(await evaluate(async ({ town, document, localStorage }) => {
    const button = document.querySelector("#landing .landing-sound");
    while (!document.querySelector("#landing.landing-live")) await new Promise(resolve => setTimeout(resolve, 50));
    const state = () => {
      const box = button.getBoundingClientRect();
      const icons = [...button.querySelectorAll("svg")].filter(icon => icon.checkVisibility());
      const icon = icons[0].getBoundingClientRect();
      if (icons.length !== 1 || box.width !== box.height ||
        Math.abs(icon.x + icon.width / 2 - box.x - box.width / 2) > 1 ||
        Math.abs(icon.y + icon.height / 2 - box.y - box.height / 2) > 1)
        throw new Error("Expected one centered speaker icon in a square button");
      return [button.getAttribute("aria-pressed"), town.viewer.sound.muted, localStorage.getItem("repotown-city-sound")];
    };
    const states = [state()];
    button.click();
    states.push(state());
    button.click();
    states.push(state());
    return states;
  }), [["false", true, null], ["true", false, "on"], ["false", true, "off"]]);
});

cityTest("The title screen links to printable stickers and board game downloads", async ({ navigate, evaluate, send, waitForNavigation }) => {
  await navigate();
  await evaluate(({ document }) => document.querySelector("a.landing-studies").focus());
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowDown" });
  assert.equal(await evaluate(({ document }) => document.activeElement.getAttribute("aria-label")), "Printables");
  const loaded = waitForNavigation();
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await loaded;
  const sheets = await evaluate(({ document }) => [...document.querySelectorAll(".sheet")].map(sheet => {
    const img = sheet.querySelector("img");
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const alpha = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
    return [sheet.querySelector("a[download]").href === img.src, canvas.width, canvas.height, alpha(0, 0), alpha(600, 180)];
  }));
  assert.deepEqual(sheets, Array(2).fill([true, 1200, 2100, 0, 255]));
  const downloads = await evaluate(async ({ document, HTMLAnchorElement }) => {
    const files = [];
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) files.push(fetch(this.href).then(r => r.blob()).then(blob => [this.download, blob.type, blob.size > 1000]));
    };
    const piece = () => document.querySelector("#pieces [data-piece]");
    await new Promise(resolve => { const wait = () => piece() ? resolve() : setTimeout(wait, 50); wait(); });
    document.querySelector('[data-filter="3d"]').click();
    if (document.querySelectorAll("#shop .card:not([hidden])").length !== 2 ||
        !document.querySelector('[data-filter="3d"][aria-pressed=true]')) throw new Error("Expected the 3D mark and bundle");
    const search = document.querySelector("#pieces input");
    const filter = value => {
      search.value = value;
      search.dispatchEvent(new Event("input"));
      return document.querySelector("#pieces-status").textContent;
    };
    document.querySelector("#pieces [data-group=building]").click();
    if (filter("#3") !== "1 model") throw new Error("Expected grouped issue to be searchable by board number");
    const issue = document.querySelector("#pieces .card:not([hidden])");
    if (!issue.querySelector("details li") || !issue.querySelector("details").textContent.includes("#3 Handle empty settings") ||
        filter("#4") !== "1 model" || document.querySelector("#pieces .card:not([hidden])") !== issue)
      throw new Error("Expected identical issue plots to share a model and list both board pieces");
    filter("Check the build cache");
    if (issue.hidden) throw new Error("Expected grouped issue to be searchable by title");
    filter("");
    document.querySelector("#pieces [data-group=npc]").click();
    const npcs = [...document.querySelectorAll("#pieces .card")].filter(card => !card.hidden);
    if (!npcs.length || npcs.some(card => card.dataset.group !== "npc")) throw new Error("Expected only NPC pieces");
    const preview = npcs[0].querySelector("canvas");
    preview.scrollIntoView();
    await new Promise((resolve, reject) => {
      const deadline = Date.now() + 5000;
      const wait = () => preview.dataset.renderer === "webgl" ? resolve()
        : Date.now() > deadline ? reject(new Error("Expected WebGL renderer on piece preview")) : setTimeout(wait, 50);
      wait();
    });
    const beforeOrbit = preview.toDataURL();
    preview.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const afterOrbit = preview.toDataURL();
    if (beforeOrbit === afterOrbit) throw new Error("Expected 3D WebGL piece viewer to rotate on orbit input");
    if (filter("no matching piece") !== "0 models" || filter(" MoNa ") !== "1 model" ||
        filter("") !== `${npcs.length} models` || document.querySelector("#pieces .card:not([hidden]) canvas") !== preview)
      throw new Error("Searching must retain the group, count and preview canvas");
    for (const button of document.querySelectorAll("[data-download]")) {
      button.click();
      await new Promise(resolve => { const wait = () => button.disabled ? setTimeout(wait, 50) : resolve(); setTimeout(wait, 50); });
    }
    const button = npcs[0].querySelector("[data-piece]");
    button.click();
    await new Promise(resolve => { const wait = () => button.disabled ? setTimeout(wait, 50) : resolve(); setTimeout(wait, 50); });
    return Promise.all(files);
  });
  const piece = downloads.pop();
  assert.deepEqual(downloads.map(([name, , big]) => [name, big]),
    [["repotown-board.pdf", true], ["repotown-cards.pdf", true], ["repotown-models.zip", true]]);
  assert.match(piece[0], /^repotown-\d+-npc\.3mf$/);
  assert.deepEqual(piece.slice(1), ["model/3mf", true]);
  const plan = await evaluate(async ({ document, HTMLAnchorElement }) => {
    const files = {};
    HTMLAnchorElement.prototype.click = function () {
      files[this.download] = fetch(this.href).then(r => r.json());
    };
    const part = document.querySelector("#print-part");
    const command = () => document.querySelector("#print-command").textContent;
    const cart = () => document.querySelector("#filament-cart a").href;
    const markCart = cart();
    const mark = command();
    const worldCart = () => document.querySelector("#world-filament-cart a")?.href;
    const worldLabels = () => [...document.querySelectorAll("#world-reels li")].map(el => el.textContent);
    part.value = "terrain-lawn.3mf";
    part.dispatchEvent(new Event("change"));
    document.querySelector("#print-preset").click();
    document.querySelector("#print-reels").click();
    document.querySelector("#game-reels").click();
    return { mark, markCart, command: command(),
      worldCart: worldCart(), worldLabels: worldLabels(),
      cart: cart(), product: document.querySelector("#reels a").href,
      labels: [...document.querySelectorAll("#reels li")].map(el => el.textContent),
      preset: await files["repotown-terrain-lawn-preset.json"], reels: await files["repotown-terrain-lawn-reels.json"],
      inventory: await files["repotown-game-reels.json"], parts: part.options.length - 1 };
  });
  assert.match(plan.mark, /repotown-mark\.3mf --printer desk --print$/);
  assert.match(plan.command, /repotown-terrain-lawn\.3mf --printer desk --print$/);
  assert.match(plan.markCart, /\/cart\.html#10101,10502,10301$/);
  assert.match(plan.cart, /\/cart\.html#10101$/);
  assert.equal(plan.product, "https://us.store.bambulab.com/products/pla-basic-filament?id=41078274654344");
  assert.match(plan.worldCart, /\/cart\.html#/);
  assert.ok(plan.worldLabels.length > 0);
  assert.deepEqual(plan.reels.map(reel => reel.target), plan.preset.filament_colour);
  assert.equal(plan.labels.length, 1);
  assert.ok(plan.labels[0].includes(plan.reels[0].name) && plan.labels[0].includes(plan.reels[0].code));
  assert.equal(new Set(plan.inventory.flatMap(reel => reel.parts.map(part => part.file))).size, plan.parts);
});

cityTest("The landing page links directly to the studies catalog", async ({ navigate, evaluate, send, waitForNavigation }) => {
  const saved = { id: "my-review", template: "review-gates", seeds: [7, 19] };
  await evaluate(async (window, spec) => {
    const { registerStudy } = await import(new URL("./studies.js", window.location.href).href);
    await registerStudy(spec);
  }, saved);
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 640, deviceScaleFactor: 1, mobile: true });
  await navigate("?theme=daylight");
  await evaluate(async ({ document, town }) => {
    await town.loading;
    document.querySelector("a.landing-studies").focus();
  });
  const loaded = waitForNavigation();
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await loaded;
  const { path, hash, heading, links } = await evaluate(({ document, location }) => ({
    path: location.pathname,
    hash: location.hash,
    heading: document.querySelector("main h1")?.textContent,
    links: [...document.querySelectorAll(".catalog h2 a")].map(link => link.hash),
  }));
  assert.equal(path, "/studies.html");
  assert.equal(hash, "");
  assert.equal(heading, "RepoTown studies");
  assert.ok(links.includes("#review-gates"), "The catalog includes built-in studies");
  assert.ok(links.includes(`#${encodeURIComponent(JSON.stringify(saved))}`), "The catalog includes locally saved studies");
});

cityTest("Play games lists catalog challenges, shows the seeded best and launches the selected level", async ({
  navigate, evaluate, send, waitForNavigation,
}) => {
  const challenges = campaignCatalog.contributes.filter(({ level }) => level.kind === "challenge");
  const factory = challenges.find(({ id }) => id === "factory-tycoon");
  await evaluate(({ localStorage }, seed) => {
    localStorage.setItem(`repotown-challenge:${JSON.stringify(["factory-tycoon", "old-seed"])}`, JSON.stringify({ best: 100 }));
    localStorage.setItem(`repotown-challenge:${JSON.stringify(["factory-tycoon", seed])}`, JSON.stringify({ best: 0 }));
    localStorage.setItem("repotown-level:poem-generator", "1");
  }, factory.level.config.game.seed);
  await navigate("?theme=daylight");
  const cards = await evaluate(async ({ document }) => {
    const opener = document.querySelector('[data-choice="games"]');
    const dialog = document.querySelector("#game-chooser");
    opener.focus();
    opener.click();
    for (let i = 0; i < 100 && !dialog.open; i++) await new Promise(resolve => setTimeout(resolve, 50));
    if (!dialog.matches(":modal") || document.activeElement !== dialog.querySelector("a")) {
      throw new Error("Game chooser did not open and focus the first game");
    }
    return [...dialog.querySelectorAll(".game-chooser-card")].map(card => ({
      title: card.querySelector("strong").textContent,
      pitch: card.querySelector("small").textContent,
      icon: [...card.querySelectorAll("svg path")].map(path => path.getAttribute("d")),
      status: card.querySelector(".game-chooser-status")?.textContent ?? null,
      target: card instanceof HTMLAnchorElement ? new URL(card.href).searchParams.get("level") : null,
    }));
  });
  const lessonCount = campaignCatalog.contributes.length - challenges.length;
  assert.deepEqual(cards[0], { title: "Tutorial", pitch: "Learn to work with Copilot, one level at a time.",
    icon: OCTICONS.book, status: `Continue with Level 2 of ${lessonCount}: Add an Action for Pages`, target: "pages-action" });
  assert.deepEqual(cards.slice(1).map(({ title, pitch, icon }) => ({ title, pitch, icon })),
    challenges.map(({ level }) => ({ title: level.goal, pitch: level.brief, icon: OCTICONS[level.icon] })));
  assert.equal(cards.find(card => card.target === factory.id).status, "Personal best · Value: 0");
  assert.ok(cards.filter(card => card.target !== factory.id).every(card => !card.status?.includes("Personal best")));
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  assert.ok(await evaluate(({ document }) => !document.querySelector("#game-chooser").open &&
    document.activeElement === document.querySelector('[data-choice="games"]')));
  const loaded = waitForNavigation();
  await evaluate(({ document }) => {
    document.querySelector('[data-choice="games"]').click();
    document.querySelector('#game-chooser a[href*="level=factory-tycoon"]').click();
  });
  await loaded;
  assert.deepEqual(await evaluate(async ({ document, location }) => {
    for (let i = 0; i < 100 && !document.querySelector("main.campaign"); i++) await new Promise(resolve => setTimeout(resolve, 50));
    return [location.hash, new URLSearchParams(location.search).get("theme"),
      !!document.querySelector("main.campaign"), !!document.querySelector("#game-chooser:modal")];
  }), ["#level=factory-tycoon", "daylight", true, false]);
});

cityTest("The title tour runs without a pause control and stops when the player enters the menu", async ({ navigate, evaluate, send }) => {
  await onNewDocument(send, window => {
    window.tourTime = 0;
    window.performance.now = () => window.tourTime;
  });
  await navigate();
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 667, deviceScaleFactor: 1, mobile: true });
  const result = await evaluate(async window => {
    const { town, document } = window;
    while (!document.querySelector("#landing.landing-live")) await new Promise(resolve => setTimeout(resolve, 50));
    const viewer = town.viewer;
    const advance = async seconds => {
      window.tourTime += seconds * 1000;
      await new Promise(resolve => setTimeout(resolve, 250));
      return viewer.mosaic.state()[0].target;
    };
    const initial = viewer.mosaic.state()[0].target;
    const messages = document.querySelectorAll("#landing aside, #landing [data-tour-title]").length +
      viewer.mosaic.analysis().flatMap(shot => shot.graphics).length;
    const pauseControl = [...document.querySelectorAll("#landing button")]
      .some(button => /^(Pause|Resume) tour$/.test(button.textContent.trim()));
    const issue = await advance(9);
    const pull = await advance(8);
    const loop = await advance(47);
    document.querySelector('[data-choice="levels"]').click();
    const stopped = viewer.mosaic === null;
    return { initial, issue, pull, loop, stopped, pauseControl, messages };
  });
  assert.equal(result.initial, "branch");
  assert.match(result.issue, /^issue-/);
  assert.match(result.pull, /^pull-/);
  assert.equal(result.loop, result.initial);
  assert.equal(result.stopped, true);
  assert.equal(result.pauseControl, false);
  assert.equal(result.messages, 0);
});

cityTest("Random town offers bundled recipes without a file upload", async ({ navigate, evaluate, waitForNavigation }) => {
  await navigate();
  const expected = JSON.parse(await readFile(new URL("../recipes/Review rush.json", import.meta.url), "utf8"));
  await evaluate(({ document }) => document.querySelector("#generate").click());
  const loaded = waitForNavigation();
  await evaluate(({ document }) => {
    const form = document.querySelector("#preset-world"), select = form.querySelector("select");
    select.selectedIndex = [...select.options].findIndex(option => option.text.startsWith("Review rush"));
    if (form.hidden || select.selectedIndex < 0) throw Error("Missing built-in recipe");
    form.requestSubmit();
  });
  await loaded;
  assert.deepEqual(await evaluate(({ location }) => JSON.parse(new URLSearchParams(location.search).get("config"))), expected);
});

cityTest("Random town validates a local recipe and opens synthetic PRs with review assignments", async ({ navigate, evaluate, waitForNavigation }) => {
  await navigate();
  await evaluate(({ document }) => document.querySelector("#generate").click());
  const load = world => evaluate(({ document }, fileContents) => {
    const form = document.querySelector("#load-world"), files = new DataTransfer();
    files.items.add(new File([fileContents], "town.json"));
    form.querySelector("input").files = files.files;
    form.requestSubmit();
  }, JSON.stringify({ world }));
  const recipe = { size: 4, seed: 23, repos: 1, affinity: 50, experience: 50, profile: { issues: 2, pulls: 3, reviewers: 2 } };
  await load({ ...recipe, host: "invalid" });
  assert.match(await evaluate(async ({ document }) => {
    const alert = document.querySelector("#load-world [role=alert]");
    while (!alert.textContent) await new Promise(requestAnimationFrame);
    return alert.textContent;
  }), /host/);
  const loaded = waitForNavigation();
  await load(recipe);
  await loaded;
  assert.deepEqual(await evaluate(async window => {
    while (!window.town) await new Promise(requestAnimationFrame);
    const w = window.town.viewer.world;
    return [w.model.entities.filter(e => e.kind === "pull").length,
      w.playbooks.save().books.find(b => b.manifest.id === "town.review").developers.length];
  }), [3, 2]);
});

cityTest("Random town shares a recipe and resumes local work from Previous towns", async ({ navigate, evaluate, waitForNavigation }) => {
  // Generate in practice so the real-time preview cannot autosave before the manual clock starts.
  await navigate("?practice");
  const loaded = waitForNavigation();
  await evaluate(({ document }) => {
    document.querySelector("#generate").click();
    const form = document.querySelector("#world-form");
    form.elements.namedItem("size").value = "8";
    form.elements.namedItem("repos").value = "2";
    form.elements.namedItem("affinity").value = "100";
    form.requestSubmit();
  });
  await loaded;
  const ready = async window => {
    for (let n = 0; n < 200 && !window.town; n++) await new Promise(resolve => setTimeout(resolve, 50));
    if (!window.town) throw Error(JSON.stringify([window.location.search, window.errors, window.document.body.innerText.slice(0, 300)]));
  };
  await evaluate(ready);
  const search = await evaluate(({ location }) => {
    const query = new URLSearchParams(location.search);
    query.delete("practice");
    return `?${query}`;
  });
  const { world } = JSON.parse(new URLSearchParams(search).get("config"));
  assert.equal(world.size, 8);
  assert.equal(world.repos, 2);
  await navigate(`${search}&cityTime`);
  await evaluate(ready);
  const [count, delegates, calls, now] = await evaluate(({ town, RepoTown }) => {
    const w = town.viewer.world;
    RepoTown.advanceTime("town", { game: 5 });
    const board = w.playbooks.save();
    return [w.model.people.length, board.books.find(b => b.manifest.id === "town.delegate").developers.length,
      board.stats.calls, board.now];
  });
  assert.equal(count, 5);
  assert.equal(delegates, 4);
  assert.ok(calls > 0);
  assert.deepEqual(await evaluate(({ document, town }, now) => {
    const island = document.querySelector('[data-island="1"]');
    island.click();
    const w = town.viewer.world;
    return [document.querySelectorAll(".ccity-empty-island, .ccity-island-form").length,
      w.model.name, w.model.people.length, w.playbooks.save().now === now];
  }, now), [0, `synthetic-${world.seed}/${safeSlug(world.seed, 2)}`, 5, true]);
  await navigate();
  const previous = await evaluate(async ({ document }) => {
    document.querySelector("#generate").click();
    for (let n = 0; n < 120 && !document.querySelector("#previous a"); n++) await new Promise(requestAnimationFrame);
    return document.querySelector("#previous a").search;
  });
  assert.equal(previous, search);
  await navigate(`${previous}&cityTime`);
  await evaluate(ready);
  assert.equal(await evaluate(({ town }) => town.viewer.world.playbooks.save().now), now);
  await navigate(`${previous}&repo=2&practice&cityTime`);
  await evaluate(ready);
  const delegateEnabled = ({ town }) => town.viewer.world.playbooks.entries().find(b => b.manifest.id === "town.delegate").enabled;
  assert.equal(await evaluate(delegateEnabled), true);
  // Change the practice copy, not the autosaved town, before leaving through the visit form.
  await evaluate(({ town }) => town.viewer.world.playbooks.disable("town.delegate"));
  assert.equal(await evaluate(delegateEnabled), false);
  const visit = waitForNavigation();
  await evaluate(({ document }) => {
    document.querySelector("#generate").click();
    const form = document.querySelector("#visit-repo");
    form.querySelector("input").value = "1";
    form.requestSubmit();
  });
  await visit;
  assert.equal(await evaluate(({ location }) => new URLSearchParams(location.search).has("practice")), true);
  await navigate(`${previous}&repo=2&cityTime`);
  await evaluate(ready);
  assert.equal(await evaluate(delegateEnabled), true);
});

cityTest("Mona finishes a route in four wall seconds at 80% of courier pace", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town, RepoTown }) => {
    const mona = town.viewer.world.npc("mona");
    const target = mona.target;
    RepoTown.advanceTime("town", { wall: 3.2 });
    const underway = mona.walking && mona.target === target;
    RepoTown.advanceTime("town", { game: 0.4 });
    return [underway, !mona.walking && mona.lot === target];
  }), [true, true]);
});

cityTest("Mona and Ducky skip trip announcements and stay put for a second click", async ({ evaluate }) => {
  const results = await evaluate(async ({ town, RepoTown, frames2 }) => {
    const v = town.viewer, canvas = v.el.querySelector(".ccity-gl"), box = canvas.getBoundingClientRect();
    const ctx = v.el.querySelector(".ccity-labels").getContext("2d"), draw = ctx.fillText.bind(ctx), lines = [];
    ctx.fillText = (line, ...args) => { lines.push(line); draw(line, ...args); };
    const advance = wall => { lines.length = 0; RepoTown.advanceTime("town", { wall }); };
    const click = p => canvas.dispatchEvent(new MouseEvent("click", {
      bubbles: true, cancelable: true, clientX: box.x + p.x, clientY: box.y + p.y,
    }));
    const results = [];
    for (const id of ["mona", "ducky-1"]) {
      advance(0.5);
      const n = v.world.npc(id), { x, z } = n;
      if (id === "mona") results.push(n.walking && !lines.some(line => /^(Off to review|Heading to|Back to )/.test(line)));
      click(v.locate(id));
      await frames2();
      const centered = v.locate(id);
      advance(4);
      results.push(!n.walking && n.x === x && n.z === z, lines.find(line => line.includes("What's up?")));
      click(centered);
      const details = v.el.querySelector(".ccity-details");
      results.push(details.open);
      details.close();
      v.select(null);
      advance(0.5);
      results.push(n.x !== x || n.z !== z);
    }
    return results;
  });
  assert.deepEqual(results, [true, true, "Hi! What's up?", true, true, true, "Quack! What's up?", true, true]);
});

cityTest("the town keeps running after P and while the menu is open", async ({ evaluate, navigate, send }) => {
  for (const value of ["no-preference", "reduce"]) {
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value }] });
    await navigate("?config=%7B%7D");
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "p", code: "KeyP", windowsVirtualKeyCode: 80 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "p", code: "KeyP", windowsVirtualKeyCode: 80 });
    assert.deepEqual(await evaluate(async ({ document, town }) => {
      document.querySelector(".version").click();
      const menu = document.querySelector("#menu"), world = town.viewer.world, start = world.frame;
      const controls = [...document.querySelectorAll(".ccity-bar button, #menu button")]
        .filter(b => /^(play|pause|resume)\b/i.test(b.textContent) || /simulation \(P\)/.test(b.title));
      for (let i = 0; i < 30 && world.frame === start; i++) await new Promise(requestAnimationFrame);
      const running = menu.open && world.frame > start;
      menu.querySelector("header button").click();
      return [controls.length, running, menu.open];
    }), [0, true, false], value);
  }
});

cityTest("HUD titles drag without toggling and snap to the town and each other", async ({ evaluate, navigate, send }) => {
  await navigate("?creative&cityTime&project=creative%3Aproject");
  await evaluate(async ({ town }) => {
    await town.viewer.ui.ready;
    for (let i = 0; i < 120 && !document.querySelector(".ccity-project[open] [data-card]"); i++) await new Promise(requestAnimationFrame);
  });
  const rect = selector => evaluate(({ document }, s) => document.querySelector(s).getBoundingClientRect().toJSON(), selector);
  async function move(selector, handle, left, top) {
    const box = await rect(selector), title = await rect(`${selector} ${handle}`);
    const x = title.x + 14, y = title.y + title.height / 2;
    const mouse = (type, x, y, buttons) => send("Input.dispatchMouseEvent", { type, x, y, buttons, button: "left", clickCount: 1 });
    await mouse("mousePressed", x, y, 1);
    const endX = x + left - box.x, endY = y + top - box.y;
    await mouse("mouseMoved", endX, endY, 1);
    await mouse("mouseReleased", endX, endY, 0);
    await evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
  const board = ".ccity-project", map = ".ccity-minimap";
  await move(board, ".ccity-dashboard-toggle", 17, 150);
  const project = await rect(board);
  assert.equal(project.left, 10);
  assert.equal(project.top, 150);
  await move(map, "summary", project.right + 13, 220);
  assert.equal((await rect(map)).left, project.right + 8);
  assert.equal(await evaluate(({ document }) => document.querySelector(".ccity-minimap").open), false);
  const moved = await rect(map);
  await move(map, "summary", moved.left, moved.top);
  assert.equal(await evaluate(({ document }) => document.querySelector(".ccity-minimap").open), true);
  await move(map, "summary", 15, 16);
  assert.equal((await rect(map)).left, 10);
  assert.equal((await rect(map)).top, 10);
  assert.ok(await evaluate(({ town }) => {
    town.viewer.focus("branch");
    const edge = document.querySelector(".ccity-minimap").getBoundingClientRect().right;
    return Math.abs(town.viewer.locate("branch").x - (edge + innerWidth) / 2) < 1;
  }));
});

cityTest("Creative contributors publish drafts before handing them off for review", async ({ evaluate, navigate }) => {
  await navigate("?creative&cityTime");
  const result = await evaluate(({ town }) => {
    const { world } = town.viewer;
    const submissions = [], ready = [];
    world.on("pull:built", ({ id, by }) => submissions.push([by, world.resolve(id).state, id]));
    world.on("pull:ready", ({ id }) => ready.push(id));
    for (let i = 0; i < 1800 && ready.length < 2; i++) world.step();
    return { submissions, ready, errors: world.errors };
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.submissions.map(([by, state]) => [by, state]).sort(), [["ducky-1", "draft"], ["ducky-2", "draft"]]);
  assert.deepEqual(result.ready.sort(), result.submissions.map(([, , id]) => id).sort());
  const game = { features: { sessions: false } };
  await navigate(`?creative&cityTime&config=${encodeURIComponent(JSON.stringify({ game }))}`);
  assert.deepEqual(await evaluate(({ town }) => town.viewer.world.playbooks.entries()
    .find(b => b.manifest.id === "town.codeDraft").developers.map(d => d.id)), ["ducky-1", "ducky-2"]);
  await navigate(`?creative&cityTime&config=${encodeURIComponent(JSON.stringify({ playbooks: [] }))}`);
  assert.deepEqual(await evaluate(({ town }) => town.viewer.world.playbooks.entries()), []);
});

cityTest("Creative's Project docks compact single-line issues and moves them with the default labels", async ({ evaluate, navigate }) => {
  await navigate("?creative&cityTime&project=creative%3Aproject");
  const result = await evaluate(async ({ town, document }) => {
    const { viewer: v } = town;
    const find = selector => v.el.querySelector(selector);
    for (let i = 0; i < 120 && !find(".ccity-project[open] [data-card]"); i++) await new Promise(requestAnimationFrame);
    const board = find(".ccity-project");
    const title = "Long issue title ".repeat(8).trim();
    const id = v.world.fileIssue({ title, labels: ["area"] });
    v.sync();
    const row = () => find(`[data-card="${id}"]`);
    const text = row().querySelector("button span");
    const compact = row().offsetHeight <= 32 && text.scrollWidth > text.clientWidth &&
      text.offsetHeight <= 20 && row().querySelector("button").title.includes(title);
    const targets = [...row().querySelectorAll("option")].slice(1).map(option => option.textContent.toLowerCase());
    const dataTransfer = new DataTransfer();
    row().dispatchEvent(new DragEvent("dragstart", { dataTransfer }));
    find('[data-column="bug"]').dispatchEvent(new DragEvent("drop", { dataTransfer }));
    const moved = [row().closest("section").dataset.column, v.model.byId.get(id).labels, document.activeElement === row().querySelector("button")];
    row().querySelector("button").click();
    const editing = v.editingIssue();
    v.closeIssue();
    const toggle = find('[data-control="projects.toggle"]');
    toggle.click();
    v.world.editIssue(id, { state: "closed" });
    v.sync();
    const collapsed = !board.open && !new URL(location.href).searchParams.has("project");
    find("[data-project]").click();
    const closed = row().closest("section").dataset.column;
    for (let i = 0; i < 120 && !find("[data-dashboard]"); i++) await new Promise(requestAnimationFrame);
    find("[data-dashboard]").click();
    const switched = board.open && !find(".ccity-project") && !new URL(location.href).searchParams.has("project");
    find("[data-project]").click();
    board.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return { compact, targets, moved, edited: editing === id, collapsed, closed, switched, dismissed: !board.open };
  });
  assert.deepEqual(result, { compact: true, targets: Object.keys(LABELS), moved: ["bug", ["area", "bug"], true],
    edited: true, collapsed: true, closed: "closed", switched: true, dismissed: true });
});

cityTest("Creative has one Agentic workflows board for execution, delivery and adoption", async ({ evaluate, navigate }) => {
  await navigate("?creative&cityTime");
  const result = await evaluate(async ({ town }) => {
    const { el } = town.viewer;
    for (let i = 0; i < 120 && !el.querySelector('[data-project="repotown.workflows:agentic"]'); i++) {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
    const boards = [...el.querySelectorAll("[data-project]")]
      .filter(button => ["creative:aws", "repotown.workflows:agentic"].includes(button.dataset.project));
    const button = el.querySelector('[data-project="repotown.workflows:agentic"]');
    button.click();
    const board = el.querySelector(".ccity-project[open]");
    return {
      boards: boards.map(item => item.dataset.project),
      title: button.textContent.trim(),
      columns: [...board.querySelectorAll("section")].map(lane => lane.dataset.column),
      editable: !!board.querySelector("select,[draggable=true]"),
    };
  });
  assert.deepEqual(result, {
    boards: ["repotown.workflows:agentic"],
    title: "Agentic workflows",
    columns: ["running", "failed", "delivered", "adopted", "declined"],
    editable: false,
  });
});

cityTest("Creative's Pulse sits beside Project and shows live work and recent pull requests", async ({ evaluate, navigate }) => {
  await navigate("?creative&cityTime");
  const result = await evaluate(async ({ town, RepoTown }) => {
    const { el, world } = town.viewer;
    const button = () => el.querySelector('[data-dashboard="creative:pulse"]');
    const dialog = el.querySelector(".ccity-dashboard");
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    for (let i = 0; i < 120 && !button(); i++) await frame();
    const project = button().nextElementSibling;
    const adjacent = project?.dataset.project === "creative:project" && project.offsetTop === button().offsetTop;
    button().click();
    const advanceAndObserve = async () => {
      RepoTown.advanceTime("town", { game: 3 });
      // A busy worker can coalesce this frame. Drain its queue without forcing
      // an inspection transfer, then render again at the same simulation time.
      await RepoTown.query("town", { what: "dashboardHistory", ref: "creative:issues", limit: 1 });
      RepoTown.advanceTime("town", { game: 0 });
    };
    await advanceAndObserve();
    const issues = world.model.entities.filter(e => e.kind === "issue" && e.state === "open");
    world.editIssue(issues[0].id, { state: "closed" });
    await advanceAndObserve();
    const { results } = await RepoTown.query("town", { what: "dashboardSnapshot", ref: "creative:pulse" });
    const count = () => dialog.querySelector('[data-panel="issues"] strong')?.textContent;
    for (let i = 0; i < 120 && count() !== String(issues.length - 1); i++) await frame();
    const trend = results.find(r => r.panel === "trend").rows;
    const pulls = world.model.entities.filter(e => e.kind === "pull" && ["open", "draft"].includes(e.state));
    return {
      adjacent, opened: dialog.open && dialog.querySelector("h2").textContent,
      updated: count() === String(issues.length - 1),
      history: trend.filter(row => row.series === "Issues").map(row => row.value),
      initial: issues.length,
      series: dialog.querySelectorAll(".ccity-dashboard-plot .ccity-dashboard-line").length,
      latest: [...dialog.querySelectorAll("tbody tr")].map(row => [...row.cells].map(cell => cell.textContent)),
      expected: pulls.sort((a, b) => b.number - a.number).slice(0, 5).map(p => [p.ref, p.checks, p.review]),
    };
  });
  assert.ok(result.adjacent);
  assert.equal(result.opened, "Pulse");
  assert.ok(result.updated);
  assert.deepEqual(result.history.slice(-2), [result.initial, result.initial - 1]);
  assert.equal(result.series, 2);
  assert.deepEqual(result.latest, result.expected);
  await navigate(`?creative&config=${encodeURIComponent(JSON.stringify({ extensions: [] }))}`);
  assert.deepEqual(await evaluate(({ town, RepoTown }) => town.viewer.ui.ready.then(() => RepoTown.query("town", { what: "dashboards" }))
    .then(r => r.dashboards.filter(item => item.extension === "creative"))), []);
});

cityTest("Creative offers every world feature in Settings while levels keep their configured legend", async ({ evaluate, navigate, waitForNavigation }) => {
  await navigate("?creative");
  assert.deepEqual(await evaluate(({ document, RepoTown }) => {
    document.querySelector("button.settings").click();
    const toggles = [...document.querySelectorAll("#settings [data-feature]")];
    const seen = [];
    for (const id of ["town", "work", "agents", "delivery"]) {
      document.querySelector('#settings [data-tab="' + id + '"]').click();
      if (!document.querySelector("#feature-settings").checkVisibility()) throw new Error("Missing Apply for " + id);
      seen.push(...toggles.filter(toggle => toggle.checkVisibility()).map(toggle => toggle.dataset.feature));
    }
    return {
      visible: seen.length === toggles.length && seen.length === new Set(seen).size,
      complete: Object.keys(RepoTown.features).every(key => seen.includes(key)) && seen.length === Object.keys(RepoTown.features).length,
      allOn: toggles.every(toggle => toggle.getAttribute("aria-pressed") === "true"),
    };
  }), { visible: true, complete: true, allOn: true });
  assert.equal(await evaluate(({ document }) => {
    const toggle = document.querySelector('[data-feature="dependencies"]');
    toggle.click();
    return toggle.getAttribute("aria-pressed");
  }), "false");
  const applied = waitForNavigation();
  await evaluate(({ document }) => {
    document.querySelector('[data-feature="releases"]').click();
    document.querySelector('#settings [data-tab="work"]').click();
    const npcEditor = document.querySelector('[data-feature="npcEditor"]');
    if (!npcEditor.checkVisibility()) throw new Error("Missing Edit NPC behavior in Work");
    npcEditor.click();
    document.querySelector('#settings [data-tab="town"]').click();
    document.querySelector("#town-hall").value = "city";
    document.querySelector("#feature-settings form").requestSubmit();
  });
  await applied;
  assert.deepEqual(await evaluate(({ location, town, document }) => [
    new URLSearchParams(location.search).has("creative"),
    town.viewer.layout.river,
    town.viewer.world.game.features.dependencies,
    town.viewer.world.game.features.releases,
    town.viewer.world.game.features.npcEditor,
    town.viewer.editPlaybooks("ducky-1"),
    town.viewer.world.game.cast.get("mona"),
    document.querySelector("#town-hall").value,
    town.viewer.layout.lots.get("branch").hall.name
  ]), [true, null, false, false, false, false, "reviewer", "city", "City Hall"]);
  const automatic = waitForNavigation();
  await evaluate(({ document }) => {
    document.querySelector("#town-hall").value = "";
    document.querySelector("#feature-settings form").requestSubmit();
  });
  await automatic;
  assert.equal(await evaluate(({ town }) => town.viewer.layout.lots.get("branch").hall.name), "Capital");
  await navigate("?level=poem-generator");
  assert.deepEqual(await evaluate(async ({ town, document }) => {
    await town.viewer.ui.ready;
    const legend = document.querySelector(".ccity-legend").textContent;
    document.querySelector("button.settings").click();
    const b = town.viewer.layout.bounds;
    return [
      document.querySelector("#feature-settings").hidden,
      town.viewer.world.game.features.npcEditor,
      town.viewer.world.playbooks.roster(),
      legend.includes("Village Hall:"),
      town.viewer.layout.river,
      b.minBx <= -1 && b.maxBx >= 1 && b.minBz <= -1 && b.maxBz >= 1,
      legend.includes("Issue plot:"), legend.includes("PR:"),
      ["Docked boat:", "Shipyard:", "Agent factory:", "Factory:", "Feature:", "Data center:"].some(text => legend.includes(text))
    ];
  }), [true, false, [], true, null, true, true, true, false]);
  const config = encodeURIComponent(JSON.stringify({ game: { features: { dependencies: false, releases: false, people: false, editor: false } } }));
  await navigate(`?creative&config=${config}`);
  assert.deepEqual(await evaluate(async ({ town, document }) => {
    await town.viewer.ui.ready;
    town.viewer.minimap(true);
    document.querySelector("button.settings").click();
    return [
      town.viewer.layout.river,
      document.querySelector('[data-feature="dependencies"]').getAttribute("aria-pressed"),
      document.querySelector('[data-feature="releases"]').getAttribute("aria-pressed"),
      town.viewer.model.entities.some(e => ["release", "dependency"].includes(e.kind)),
      document.querySelector(".ccity-legend").textContent.includes("Mona and Ducky:")
    ];
  }), [null, "false", "false", false, false]);
  await evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
});

cityTest("repository islands accept drops, follow cargo and cycle occupied towns without losing edits", async ({ evaluate, navigate }) => {
  await navigate("?islands");
  assert.deepEqual(await evaluate(async window => {
    const home = window.town.viewer;
    const key = key => window.document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    const slot = i => window.document.querySelector('[data-island="' + i + '"]');
    const dialog = window.document.querySelector(".ccity-island-form");
    const drop = async (i, text) => {
      await new Promise(requestAnimationFrame);
      const r = slot(i).getBoundingClientRect();
      const clientX = r.left + r.width / 2, clientY = r.top + r.height / 2;
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/uri-list", text);
      window.document.elementFromPoint(clientX, clientY).dispatchEvent(new DragEvent("drop", { clientX, clientY, dataTransfer, bubbles: true, cancelable: true }));
    };
    const result = { empty: window.document.querySelectorAll(".ccity-empty-island").length };
    await drop(3, "https://example.org/not/a-repo");
    key("e");
    result.invalid = dialog.open && dialog.querySelector("[role=status]").textContent.includes("owner/name");
    dialog.close();
    window.fetch = async url => Response.json(url.endsWith("/org/lib") ? { full_name: "org/lib" } :
      url.includes("/releases?") ? [{ id: 9, tag_name: "v2" }] : []);
    await drop(3, "https://github.com/org/lib");
    for (let i = 0; i < 30 && dialog.open && dialog.querySelector("[role=status]").textContent.startsWith("Loading"); i++)
      await new Promise(requestAnimationFrame);
    if (dialog.open) throw new Error(dialog.querySelector("[role=status]").textContent);
    result.loaded = [window.town.viewer.model.name, window.town.viewer.live?.mode, slot(3).textContent];
    await drop(4, "ORG/LIB");
    result.duplicate = dialog.querySelector("[role=status]").textContent.includes("already");
    dialog.querySelector(":scope > button").click();
    result.added = [window.town.viewer.model.name, window.document.querySelectorAll(".ccity-empty-island").length];
    key("e");
    result.wrapped = window.town.viewer === home;
    key("i");
    const title = home.el.querySelector(".ccity-is-name");
    title.focus(); key("q");
    result.typing = window.town.viewer === home && home.filingIssue();
    title.value = "Keep my island"; title.dispatchEvent(new Event("input"));
    home.el.querySelector(".ccity-is-file").click();
    home.el.querySelector(".ccity-gl").focus();
    key("e"); result.forward = [window.town.viewer.model.name];
    key("e"); result.forward.push(window.town.viewer.model.name);
    key("g");
    window.document.querySelector('.ccity-cargo[title*="synthetic/island-4"]').click();
    result.delivery = [window.town.viewer === home, window.town.viewer.glowing(), home.model.entities.some(e => e.label === "Keep my island")];
    key("q"); result.backward = window.town.viewer.model.name;
    window.town.destroy();
    result.remaining = [window.RepoTown.diagnostics().cities.length, window.document.querySelectorAll(".ccity-gl").length];
    return result;
  }), {
    empty: 4, invalid: true, loaded: ["org/lib", "read", "org/lib"], duplicate: true,
    added: ["synthetic/island-4", 7], wrapped: true, typing: true, forward: ["org/lib", "synthetic/island-4"],
    delivery: [true, "release-stable", true], backward: "synthetic/island-4", remaining: [0, 0],
  });
});

cityTest("empty islands highlight across the tile and open on a direct click", async ({ evaluate, navigate, send }) => {
  await navigate("?islands");
  const point = await evaluate(async window => {
    await new Promise(requestAnimationFrame);
    const r = window.document.querySelector('.ccity-empty-island').getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const labels = window.town.viewer.el.querySelector('.ccity-labels'), box = labels.getBoundingClientRect();
    window.tileAlpha = () => labels.getContext('2d').getImageData(
      (x - box.left) * labels.width / box.width, (y - box.top) * labels.height / box.height, 1, 1).data[3];
    return { x: x + 45, y };
  });
  assert.equal(await evaluate(({ tileAlpha }) => tileAlpha()), 0);
  await send("Input.dispatchMouseEvent", { ...point, type: "mouseMoved" });
  assert.ok(await evaluate(({ tileAlpha }) => new Promise(resolve => requestAnimationFrame(() => resolve(tileAlpha() > 0)))));
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { ...point, type, button: "left", clickCount: 1 });
  }
  assert.equal(await evaluate(({ document }) => document.querySelector('.ccity-island-form').open), true);
  const headerOffset = await evaluate(({ document }) => {
    const header = document.querySelector(".ccity-island-form[open] .ccity-details-bar");
    const middle = selector => {
      const { top, bottom } = header.querySelector(selector).getBoundingClientRect();
      return (top + bottom) / 2;
    };
    return Math.abs(middle("h2") - middle("button"));
  });
  assert.ok(headerOffset < 0.1, `Add repository heading and Cancel are ${headerOffset}px out of alignment`);
  await evaluate(({ document, town }) => {
    document.querySelector('.ccity-island-form').close(); town.viewer.rotate();
    document.querySelector('.ccity-empty-island').focus();
  });
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  assert.equal(await evaluate(({ document }) => document.querySelector('.ccity-island-form').open), true);
});

cityTest("repository portals move one developer between simulated towns and restore local visits", async ({ evaluate, navigate }) => {
  await navigate("?islands&theme=daylight");
  assert.deepEqual(await evaluate(async ({ town, document }) => {
    const home = town.viewer, original = home.world.npc("mona");
    const portal = v => v.model.entities.find(e => e.kind === "portal");
    const single = !portal(home);
    document.querySelector('.ccity-empty-island[data-island="1"]').click();
    document.querySelector('.ccity-island-form > button').click();
    const other = town.viewer;
    document.querySelector('[data-island="1"]').click();
    async function send(v, name) {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const canvas = v.el.querySelector(".ccity-gl"), box = canvas.getBoundingClientRect();
      const point = v.locate(portal(v).id);
      canvas.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true,
        clientX: box.x + point.x, clientY: box.y + point.y }));
      const dialog = v.el.querySelector(".ccity-details[open]");
      if (dialog.querySelector("h2").textContent !== "Repository portal" || dialog.innerText.match(/portal/gi)?.length !== 1)
        throw new Error("Expected a single repository portal title");
      const select = dialog.querySelector("select");
      select.selectedIndex = [...select.options].findIndex(o => o.text.includes("(mona)"));
      select.dispatchEvent(new Event("change"));
      dialog.querySelector('[aria-label="Teleport to ' + name + '"]').click();
    }
    await send(other, other.model.name);
    const visitor = other.world.npc("mona");
    const away = !home.world.npc("mona") && !home.model.byId.has("mona") && other.world.playbooks.roster().includes("mona");
    const arrived = visitor.script === original.script && !visitor.person.visits.length && visitor.walking;
    other.world.fileIssue({ title: "Local work" });
    await send(other, home.model.name);
    return [single, away, arrived, town.viewer === home, !other.world.npc("mona"),
      JSON.stringify(home.world.npc("mona").person.visits) === JSON.stringify(original.person.visits),
      other.model.entities.some(e => e.label === "Local work"), home.world.errors, other.world.errors];
  }), [true, true, true, true, true, true, true, [], []]);
});

cityTest("portal arrivals animate the pickable developer without slowing the walk", async ({ evaluate, navigate, send }) => {
  const walks = [];
  for (const value of ["no-preference", "reduce"]) {
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value }] });
    await navigate("?islands&cityTime");
    const { emerging, picked, walk } = await evaluate(({ document, town, RepoTown }) => {
      document.querySelector('.ccity-empty-island[data-island="1"]').click();
      document.querySelector('.ccity-island-form > button').click();
      document.querySelector('[data-island="1"]').click();
      const v = town.viewer, portal = v.world.portal.id;
      const advance = wall => RepoTown.advanceTime(v.debugId, { wall });
      advance(2);
      v.inspect(portal);
      v.el.querySelector('.ccity-details[open] [aria-label^="Teleport to"]').click();
      advance(0.8);
      const [npc] = v.world.npcs, gate = v.locate(portal), dev = v.locate(npc.id);
      const emerging = Math.hypot(dev.x - gate.x, dev.y - gate.y) < v.camera().zoom * 0.15;
      const picked = v.pick(dev.x, dev.y) === npc.id;
      const walk = [[npc.x, npc.z]];
      advance(1.2);
      walk.push([npc.x, npc.z]);
      return { emerging, picked, walk };
    });
    assert.equal(emerging, value === "no-preference");
    assert.ok(picked);
    assert.notDeepEqual(walk[0], walk[1]);
    walks.push(walk);
  }
  assert.deepEqual(walks[0], walks[1]);
});

cityTest("simulated towns open shared neighboring slots and grow beyond the starting islands", async ({ evaluate, navigate }) => {
  await navigate("?islands");
  assert.deepEqual(await evaluate(({ document, town }) => {
    const counts = [];
    for (const i of [1, 2, 3, 4, 5]) {
      document.querySelector('.ccity-empty-island[data-island="' + i + '"]').click();
      document.querySelector('.ccity-island-form > button').click();
      counts.push(document.querySelectorAll('.ccity-empty-island').length);
    }
    const last = town.viewer;
    const key = key => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    key("e");
    const home = town.viewer.model.name;
    key("q");
    return [counts, last.model.name, home, town.viewer === last];
  }), [[6, 7, 8, 8, 10], "synthetic/island-5", "octo-org/hello-city", true]);
});

cityTest("render budgets keep every island reachable and promote the visited town", async ({ evaluate, navigate }) => {
  const world = { size: 24, repos: 6, seed: 42, affinity: 50, experience: 50, workload: 2 };
  const play = (view, repos = 6) => navigate("?practice&cityTime&config=" + encodeURIComponent(JSON.stringify({ world: { ...world, repos }, view })));
  await play(undefined, 16);
  assert.deepEqual(await evaluate(({ RepoTown, town }) => {
    RepoTown.advanceTime("town", { game: 1 });
    return [town.viewer.islandRendering.slots.length, RepoTown.diagnostics().cities.filter(c => c.frame === 30).length,
      town.viewer.stats().triangles > 0];
  }), [9, 9, true]);
  assert.deepEqual(await evaluate(({ town, document, RepoTown }) => {
    const canvas = town.viewer.el.querySelector(".ccity-gl"), gl = canvas.getContext("webgl");
    const overview = town.viewer.stats().triangles;
    for (let i = 1; i <= 9; i++) {
      document.querySelector('[data-island="' + i % 9 + '"]').click();
      if (!town.viewer.el.contains(canvas) || gl.isContextLost()) throw Error("Lost renderer at island " + i);
      town.viewer.zoom(100);
      RepoTown.advanceTime(town.viewer.debugId, { game: 0.1 });
      if (town.viewer.islandRendering.slots.length !== 1) throw Error("Unculled towns at island " + i);
    }
    const focused = town.viewer.stats().triangles;
    const frames = () => RepoTown.diagnostics().cities.map(c => c.frame);
    const before = frames();
    RepoTown.advanceTime("town", { game: 1 });
    const after = frames();
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "g", bubbles: true }));
    RepoTown.advanceTime("town", { game: 1 });
    return [document.querySelectorAll(".ccity-gl").length, gl.getError(), focused > 0 && focused < overview,
      after.map((n, i) => n - before[i]), frames().map((n, i) => n - after[i])];
  }), [1, 0, true, [30, ...Array(8).fill(0)], Array(9).fill(30)]);
  await play({ renderBudget: { maxRepos: 4 } });
  assert.deepEqual(await evaluate(({ town }) => town.viewer.islandRendering), { fps: null, slots: [0, 1, 2, 3] });
  assert.deepEqual(await evaluate(({ document, RepoTown }) => {
    const labels = [...document.querySelectorAll("[data-island]")];
    RepoTown.advanceTime("town", { game: 5 });
    const frames = RepoTown.diagnostics().cities.map(c => c.frame);
    const stable = labels.every(b => b.isConnected && b.style.transform && !b.hidden);
    labels[1].click();
    const current = document.querySelector('[data-island][aria-current]');
    return [frames, stable, current.dataset.island, current.hidden];
  }), [[150, 150, 150, 150, 0, 0], true, "1", true]);
  await play({ renderBudget: { minRepos: 2, maxRepos: 2 } });
  assert.deepEqual(await evaluate(({ town, document, RepoTown }) => {
    const before = town.viewer.islandRendering.slots;
    document.querySelector('[data-island="5"]').click();
    RepoTown.advanceTime(town.viewer.debugId, { wall: 2 });
    return [before, town.viewer.islandRendering, document.querySelectorAll("[data-island]").length];
  }), [[0, 1], { fps: null, slots: [5, 1] }, 6]);

  const view = { renderBudget: { minFps: 1000, minRepos: 2, maxRepos: 3 } };
  await navigate("?practice&config=" + encodeURIComponent(JSON.stringify({ world, view })));
  const { fps, slots } = await evaluate(async ({ town }) => {
    const start = performance.now();
    while (town.viewer.islandRendering.fps === null && performance.now() - start < 5000) await new Promise(requestAnimationFrame);
    return town.viewer.islandRendering;
  });
  assert.ok(fps > 0 && fps < view.renderBudget.minFps);
  assert.equal(slots.length, 2);
  assert.equal(slots[0], 0);
});

cityTest("a lost map context recovers without resetting the selected town or camera", async ({ evaluate, navigate }) => {
  await navigate("?islands&cityTime");
  assert.deepEqual(await evaluate(async ({ document, town, RepoTown }) => {
    document.querySelector('.ccity-empty-island[data-island="1"]').click();
    document.querySelector('.ccity-island-form > button').click();
    const v = town.viewer, canvas = v.el.querySelector(".ccity-gl");
    v.zoom(100);
    RepoTown.advanceTime(v.debugId, { game: 1 });
    const camera = v.camera(), frame = v.world.frame;
    canvas.getContext("webgl").getExtension("WEBGL_lose_context").loseContext();
    const start = performance.now();
    while (canvas.isConnected && performance.now() - start < 5000) await new Promise(requestAnimationFrame);
    const replacement = v.el.querySelector(".ccity-gl");
    RepoTown.advanceTime(v.debugId, { game: 1 });
    const gl = replacement.getContext("webgl");
    const restored = [town.viewer === v, JSON.stringify(camera) === JSON.stringify(v.camera()),
      v.world.frame - frame, !gl.isContextLost(), gl.getError(), !v.el.querySelector(".ccity-nogl-msg")];
    document.querySelector('[data-island="0"]').click();
    return [...restored, town.viewer.el.contains(replacement)];
  }), [true, true, 30, true, 0, true, true]);
});

cityTest("world repository limits disable islands or cap occupied towns without restricting placement", async ({ evaluate, navigate }) => {
  const play = maxRepos => navigate(`?islands&config=${encodeURIComponent(JSON.stringify({ game: { maxRepos } }))}`);
  await play(1);
  assert.equal(await evaluate(({ document }) => document.querySelector(".ccity-island-nav, .ccity-island-form, [data-island]")), null);
  await play(3);
  assert.deepEqual(await evaluate(async window => {
    const home = window.town.viewer, dialog = window.document.querySelector(".ccity-island-form");
    const slot = i => window.document.querySelector('[data-island="' + i + '"]');
    const unused = slot(1);
    slot(4).click();
    window.fetch = async url => Response.json(url.endsWith("/org/lib") ? { full_name: "org/lib" } : []);
    dialog.querySelector("input").value = "org/lib";
    dialog.querySelector("form").requestSubmit();
    for (let i = 0; i < 30 && dialog.open; i++) await new Promise(requestAnimationFrame);
    slot(7).click();
    dialog.querySelector(":scope > button").click();
    await new Promise(requestAnimationFrame);
    unused.click();
    const result = { open: dialog.open, slots: [...window.document.querySelectorAll("[data-island]")].map(b => b.dataset.island) };
    const key = key => window.document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    key("q");
    result.previous = window.town.viewer.model.name;
    key("e");
    result.next = window.town.viewer.model.name;
    slot(0).click();
    result.home = window.town.viewer === home;
    return result;
  }), { open: false, slots: ["0", "4", "7"], previous: "org/lib", next: "synthetic/island-7", home: true });
});

cityTest("an embedded game can opt into repository islands unless the host disables them", async ({ evaluate }) => {
  assert.deepEqual(await evaluate(({ town, RepoTown, document }) => {
    town.destroy();
    const game = RepoTown.defineGame({ maxRepos: 2 });
    return [{ game }, { game, islands: false }, {}].map(options => {
      const mount = RepoTown.mount(document.querySelector("main"), { data: RepoTown.emptyCity(), ...options });
      const enabled = !!mount.el.querySelector(".ccity-island-nav");
      mount.destroy();
      return enabled;
    });
  }), [true, false, false]);
});

cityTest("guided levels show Mac key names and accept Option+K even when it produces a dead key", async ({ evaluate, navigate, send }) => {
  await send("Emulation.setUserAgentOverride", {
    userAgent: await evaluate(({ navigator }) => navigator.userAgent), platform: "MacIntel",
    userAgentMetadata: { platform: "macOS", platformVersion: "14.0.0", architecture: "arm", model: "", mobile: false },
  });
  await navigate("?practice&level=poem-generator&cityTime");
  const result = await evaluate(async ({ town, document }) => {
    await town.viewer.ui.ready;
    const building = document.querySelector('.ccity-sr [aria-keyshortcuts="Alt+Enter"]');
    const toggle = document.querySelector(".clover-toggle");
    toggle.click();
    const input = document.querySelector(".clover-line input");
    input.value = "/controls";
    input.form.requestSubmit();
    const controls = document.querySelector(".clover-log").lastElementChild.textContent;
    const title = document.querySelector('.clover-line [aria-keyshortcuts="Alt+K"]').title;
    const key = new KeyboardEvent("keydown", { key: "Dead", code: "KeyK", altKey: true, bubbles: true, cancelable: true });
    input.dispatchEvent(key);
    return { details: building.getAttribute("aria-description"), controls, title,
      browsing: key.defaultPrevented && document.activeElement.matches(".ccity-catalog input") };
  });
  assert.match(result.details, /Option\+Return for details/);
  assert.match(result.controls, /Return: send.*Fn\+↑\/Fn\+↓: scroll.*Option\+K: actions/);
  assert.equal(result.title, "Actions and saved searches (Option+K)");
  assert.equal(result.browsing, true);
  await navigate("?practice&level=poem-generator&cityTime");
  await evaluate(toggleKeyboardHints);
  await evaluate(installLessonControls);
  assert.match(await evaluate(async ({ town, RepoTown, lessonControls: { fileTask, click, said } }) => {
    await town.viewer.ui.ready;
    RepoTown.advanceTime("town", { wall: 3 });
    fileTask();
    RepoTown.advanceTime("town", { game: 30 });
    click(".level");
    return said();
  }), /press Return/);
});

cityTest("tutorial issue permits offer only Copilot, without labels or a debt strategy", async ({ evaluate, navigate }) => {
  await navigate("?practice&level=poem-generator&cityTime");
  assert.deepEqual(await evaluate(({ RepoTown, town, document }) => {
    RepoTown.advanceTime("town", { wall: 3 });
    town.viewer.buildMenu();
    const permit = document.querySelector(".ccity-is:not([hidden])");
    const shown = label => [...permit.querySelectorAll("h3")].some(h => h.textContent === label && h.checkVisibility());
    return { labels: shown("Labels"), strategy: shown("Debt strategy"),
      assignees: [...permit.querySelectorAll('[aria-label="Assignee"] button')].map(b => b.textContent.trim()) };
  }), { labels: false, strategy: false, assignees: ["Copilot"] });
});

cityTest("guided levels can search with Clover without the SDK", async ({ evaluate, navigate }) => {
  await navigate("?level=poem-generator");
  assert.equal(await evaluate(async ({ town, document }) => {
    await town.viewer.planetariums.ready;
    document.querySelector(".clover-toggle").click();
    return document.querySelector(".clover-log").firstElementChild.textContent;
  }), "Hi!");
  assert.equal(await evaluate(async ({ town, document }) => {
    await town.viewer.ui.ready;
    town.viewer.world.fileIssue({ title: "Build a poem generator" }, "You");
    town.viewer.sync();
    const input = document.querySelector(".clover-line input");
    input.value = "/clover Open issues";
    input.dispatchEvent(new Event("input"));
    document.querySelector(".clover-suggestions button").click();
    input.form.requestSubmit();
    return town.viewer.pickingVital();
  }), "issues");
});

function installLessonControls(window) {
  const { document } = window;
  const permit = document.querySelector(".ccity-is");
  function key(key) {
    const canvas = document.querySelector(".ccity-gl");
    canvas.focus();
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  }
  function click(selector, root = document) {
    const button = root.querySelector(selector);
    if (!button || (!button.checkVisibility() && !button.matches(".mona-more, .mona-tile")) || button.disabled)
      throw Error("Unavailable: " + selector);
    button.click();
  }
  function chooseCopilot() {
    const chip = [...permit.querySelectorAll('[aria-label="Assignee"] button[aria-pressed]')].find(b => b.textContent === "Copilot");
    if (!chip?.checkVisibility() || chip.disabled) throw Error("Copilot is not available under Assignee");
    chip.click();
  }
  function fileTask() {
    key("b");
    chooseCopilot();
    click('[data-control="issue.submit"]', permit);
  }
  async function openPR() {
    const picker = '.ccity-stats [data-pick="pulls"]';
    for (let i = 0; i < 100 && !document.querySelector(picker); i++) await new Promise(requestAnimationFrame);
    click(picker);
    click('.ccity-pick-items [data-id]');
    key("Enter");
  }
  function approve() {
    click('[data-control="pull.reviewChanges"]');
    click('[data-control="pull.approve"]');
    click('[data-control="pull.submit"]');
    click('[data-control="inspector.close"]');
  }
  const mona = document.getElementById("mona");
  // Mona types on the town clock, so let her finish before reading the conversation.
  function said() {
    for (let i = 0; i < 300 && mona.hasAttribute("data-speaking"); i++) window.RepoTown.advanceTime("town", { wall: 0.1 });
    return [...mona.querySelectorAll(".mona-sr")].map(line => line.textContent).join("\n");
  }
  const more = () => mona.querySelector(".mona-more:not([hidden])");
  function openBuilding(id) {
    const row = document.querySelector('[aria-label="Buildings"] [data-id="' + id + '"]');
    row.focus();
    row.click();
  }
  window.lessonControls = { permit, key, click, chooseCopilot, fileTask, openPR, approve, openBuilding, mona, said, more };
}

cityTest("Clover inspects campaign designs and current attempts offline without changing progress", async ({ evaluate, navigate }) => {
  await navigate("?practice&level=agent-context&cityTime");
  await evaluate(installLessonControls);
  const result = await evaluate(async ({ town, RepoTown, document, lessonControls }) => {
    await town.viewer.ui.ready;
    const read = (what, extra) => RepoTown.query("town", { what, ...extra });
    const chat = text => {
      const input = document.querySelector(".clover-line input");
      if (input.form.hidden) document.querySelector(".clover-toggle").click();
      input.value = text;
      input.form.requestSubmit();
      return document.querySelector(".clover-log").lastElementChild.textContent;
    };
    const before = read("level");
    const list = read("levels", {match:"agent-", offset:1, limit:1});
    before.level.reviewCriteria.length = 0;
    const answers = [chat("/levels agent-context"), chat("/level"), chat("/level unknown")];
    const current = read("level");
    RepoTown.advanceTime("town", {wall:4.2});
    lessonControls.fileTask();
    RepoTown.advanceTime("town", {game:30});
    const review = read("level");
    return {answers, total:list.total, id:list.items[0].id, before:current.attempt.step,
      criteria:current.level.reviewCriteria.length, step:review.attempt.step, count:review.progress.count,
      source:town.viewer.world.resolve(review.attempt.pull).files[0].content === review.sources.head,
      other:read("level",{ref:"agent-review"}).attempt};
  });
  assert.match(result.answers[0], /Give Copilot context and verify/);
  assert.match(result.answers[1], /paddle.*on screen/s);
  assert.match(result.answers[2], /unknown level/);
  assert.partialDeepStrictEqual(result, { total: 5, id: "agent-context", before: "briefing",
    criteria: 2, step: "review", count: 0, source: true, other: null });
});

cityTest("a lesson brief offers its practice as a new-tab link instead of a bare query string", async ({ evaluate, navigate }) => {
  await navigate("?practice&level=agent-context&cityTime");
  const result = await evaluate(async ({ town, document }) => {
    await town.viewer.ui.ready;
    const chat = text => {
      const input = document.querySelector(".clover-line input");
      if (input.form.hidden) document.querySelector(".clover-toggle").click();
      input.value = text;
      input.form.requestSubmit();
      return document.querySelector(".clover-log").lastElementChild;
    };
    const link = row => {
      const a = row.querySelector("a");
      return a && { href: a.getAttribute("href"), target: a.target, rel: a.rel, text: a.textContent };
    };
    const lesson = chat("/level agent-review");
    const list = chat("/levels agent-");
    return { link: link(lesson), text: lesson.textContent, list: link(list) };
  });
  assert.deepEqual(result.link, { href: "?practice&level=agent-review", target: "_blank", rel: "noopener noreferrer", text: "Practice this lesson" });
  assert.doesNotMatch(result.text, /\?practice&level/);
  assert.equal(result.list, null);
});

cityTest("Clover can request a filtered level list and inspect the matching design from the tab", async ({ evaluate }) => {
  assert.match(await evaluate(async ({ document, frames2 }) => {
    document.querySelector(".clover-toggle").click();
    const input = document.querySelector(".clover-line input");
    input.value = "Review the movement lesson";
    input.form.requestSubmit();
    const log = document.querySelector(".clover-log");
    for (let i = 0; i < 100 && !log.textContent.includes("movement:"); i++) await frames2();
    return log.textContent;
  }), /movement: agent-context/);
}, async () => ({ env: { REPO: "octo/demo" }, copilotSdk: async () => ({
  async send(_prompt, _town, inspect) {
    const list = await inspect({ what: "levels", match: "agent-", offset: 1, limit: 1 });
    const detail = await inspect({ what: "level", ref: list.items[0].id });
    return { answer: `${detail.level.townbyte.head}: ${detail.id}` };
  },
  async close() {},
}) }));

cityTest("Clover checks SOC 2 locally, adds a viewer-only tile and opens findings without changing town data", async ({ evaluate, navigate }) => {
  const data = { name: "demo/controls", host: false, issues: [{ id: "soc2:center", title: "Existing item" }],
    pulls: [{ id: "fix", number: 12, title: "Fix autocomplete", state: "merged", checks: "failure", review: "approved" }],
    runs: [{ id: "ci", name: "<b>Test code</b>", workflow: { on: ["pull_request"], permissions: ["contents:write"] } }] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data }))}`);
  const result = await evaluate(async ({ town, document, RepoTown }) => {
    const v = town.viewer, before = v.world.model, plan = v.world.plan;
    await v.planetariums.ready;
    const input = document.querySelector(".clover-line input");
    const send = text => {
      if (input.form.hidden) document.querySelector(".clover-toggle").click();
      input.value = text;
      input.form.requestSubmit();
      return document.querySelector(".clover-log").lastElementChild;
    };
    const tile = () => v.model.entities.find(e => e.kind === "soc2");
    const one = send("/soc2"), once = !!tile(), text = one.textContent;
    const sources = root => [...root.querySelectorAll("a.soc2-source")].map(a =>
      [a.textContent, a.href, a.target, a.rel, a.closest("button") === null]);
    const cited = sources(one);
    one.querySelector('[data-id="fix"]').click();
    const selection = () => RepoTown.query("town", "navigation").selected;
    const pull = selection();
    v.closeInspector();
    const on = send("/soc2 on"), { id, state } = tile();
    const placed = v.layout.lots.has(id) && !plan.lots.has(id) && v.model.byId.get("soc2:center").kind === "issue";
    on.querySelector(`[data-id="${id}"]`).click();
    const panel = () => document.querySelector('.ccity-details[open] [aria-label="SOC 2 checks"]');
    const tileSources = sources(panel()), live = panel().textContent, literal = !panel().querySelector("b") && !one.querySelector("b");
    const secondCitation = () => panel().querySelectorAll('a[href$="#page=45"]')[1];
    secondCitation().focus();
    RepoTown.advanceTime("town", { game: 5 });
    const retainedFocus = document.activeElement === secondCitation();
    panel().querySelector('[data-id="ci"]').click();
    const workflow = selection();
    document.querySelector('[data-control="inspector.back"]').click();
    const back = !!panel() && selection() === id;
    v.closeInspector();
    send("/soc2 off");
    return { text, once, cited, tileSources, retainedFocus, pull, state, placed, live, literal, workflow, back, removed: !tile() && !v.layout.lots.has(id),
      unchanged: v.world.plan === plan && v.world.model === before };
  });
  assert.match(result.text, /1 policy exception · 3 evidence gaps/);
  assert.match(result.text, /RepoTown rule evaluations: configuration, snapshot only/);
  assert.match(result.live, /Checks at merge unknown · snapshot: failure/);
  assert.match(result.live, /contents:write/);
  assert.match(result.live, /<b>Test code<\/b>/);
  const link = (label, href) => [`${label} \u2197`, href, "_blank", "noopener noreferrer", true];
  const tsc = "https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf";
  const sources = [
    link("SOC suite", "https://www.aicpa-cima.com/resources/landing/system-and-organization-controls-soc-suite-of-services"),
    link("2017 TSC (2022)", tsc),
    link("DC 200", "https://assets.ctfassets.net/rb9cdnjh59cm/1vCduR1U2OnhIvFFaDBjMv/836050054707e9afb65adeb30d2e95d8/92317096_dc_section_200_clean_version.pdf"),
    link("GitHub Trust Center", "https://ghec.github.trust.page/resources#6ae4a7739f14f66574edb902"),
  ];
  const findings = [link("CC6.3", `${tsc}#page=36`), link("CC8.1", `${tsc}#page=45`),
    link("CC8.1", `${tsc}#page=45`), link("CC5.1", `${tsc}#page=31`)];
  assert.deepStrictEqual(result.cited, [...sources, ...findings]);
  assert.deepStrictEqual(result.tileSources, [...findings, ...sources]);
  assert.equal(result.retainedFocus, true);
  assert.partialDeepStrictEqual(result, { once: false, pull: "fix", state: "review", placed: true, literal: true,
    workflow: "ci", back: true, removed: true, unchanged: true });
});

cityTest("SOC 2 separates an observed failed job from a reviewed provider report and an uncovered month", async ({ evaluate, navigate }) => {
  const data = { name: "demo/controls", host: false, pulls: [], runs: [{ id: "ci", name: "PR validation",
    workflow: { on: ["pull_request"], permissions: ["contents:read"], jobs: [
      { id: "review", steps: [{ step: "test", outcome: "failure" }], continueOnError: true },
    ] } }] };
  const view = { goal: "soc2", soc2Policy: { requiredChecks: [{ workflow: "ci", job: "review" }],
    ghec: { from: "2025-10", through: "2026-04", asOf: "2026-12-28" } },
    soc2Reviews: [{ report: "ghec-soc2-2026-03", by: "risk-team", reviewedOn: "2026-06-10", authorized: true,
      scopeAccepted: true, opinionAccepted: true, exceptionsAddressed: true, customerControlsMapped: true, subservicesAssessed: true }] };
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data, view, game: { game: "town", seed: 7 } }))}`);
  const result = await evaluate(async ({ town, document, RepoTown }, data) => {
    const v = town.viewer;
    await v.ui.ready;
    data.pulls.push({ id: "p", author: "mona", number: 13, title: "Improve search", health: 100, work: { head: "rev1" } });
    v.update(data);
    RepoTown.advanceTime("town", { game: 3 });
    const checks = v.world.resolve("p").checks, merged = v.world.approve("p", "You") && v.world.merge("p", "You");
    RepoTown.advanceTime("town", { game: 5 });
    v.inspect("soc2:center");
    const panel = document.querySelector('[aria-label="SOC 2 checks"]');
    const text = panel.innerText, targets = [...panel.querySelectorAll("[data-id]")].map(b => b.dataset.id);
    const events = [...panel.querySelectorAll('[aria-label="Town evidence timeline"] li')].map(li => li.textContent);
    const decision = panel.querySelector('[aria-label="Provider review timeline"]').textContent;
    v.closeInspector();
    const input = document.querySelector(".clover-line input");
    if (input.form.hidden) document.querySelector(".clover-toggle").click();
    input.value = "/soc2";
    input.form.requestSubmit();
    return { checks, merged, text, targets, events, decision, chat: document.querySelector(".clover-log").lastElementChild.textContent };
  }, data);
  assert.partialDeepStrictEqual(result, { checks: "success", merged: true, targets: ["p", "ci"] });
  assert.equal(result.events.length, 2);
  assert.match(result.events[0], /You approved #13 at rev1.*Day 1/);
  assert.match(result.events[1], /You merged #13 at rev1.*Aggregate checks: success.*Day 1/);
  assert.match(result.decision, /risk-team.*Reliance accepted.*2026-06-10/);
  for (const text of [result.text, result.chat]) {
    assert.match(text, /1 of 1 listed reports with accepted local reviews/);
    assert.match(text, /No listed SOC 2 report for 2026-04/);
    assert.match(text, /ci \/ review · failed at promotion/);
    assert.match(text, /1 distinct change · 1 observed at promotion/);
    assert.doesNotMatch(text, /snapshot:/);
  }
});

cityTest("the SOC 2 goal checks on the town clock with the inspector closed and refreshes open findings", async ({ evaluate, navigate }) => {
  const data = { name: "demo/checks", host: false, runs: [{ id: "ci", name: "Test code",
    workflow: { on: ["pull_request"], permissions: ["contents:read"] } }] };
  await navigate(`?cityTime&goal=soc2&config=${encodeURIComponent(JSON.stringify({ data }))}`);
  const states = await evaluate(({ town, RepoTown, document }, data) => {
    const v = town.viewer;
    const tile = () => v.model.entities.find(e => e.kind === "soc2");
    const id = tile().id, initial = tile().state;
    const advance = game => RepoTown.advanceTime("town", { game });
    const change = permissions => {
      data.runs[0].workflow.permissions = permissions;
      v.update(data);
    };
    change(["contents:write"]);
    advance(4);
    const beforeDue = tile().state;
    advance(1);
    const flagged = tile().state;
    document.querySelector(`.ccity-sr button[data-id="${id}"]`).click();
    const panel = document.querySelector('.ccity-details[open] [aria-label="SOC 2 checks"]');
    const findings = panel.textContent;
    change([]);
    advance(5);
    const gap = panel.textContent, missing = tile().state;
    change(["contents:read"]);
    panel.querySelector(".ccity-session").click();
    return { initial, beforeDue, flagged, findings, missing, gap, refreshed: tile().state };
  }, data);
  assert.partialDeepStrictEqual(states, { initial: "clear", beforeDue: "clear", flagged: "review", missing: "unknown", refreshed: "clear" });
  assert.match(states.findings, /contents:write/);
  assert.match(states.findings, /configuration only/);
  assert.match(states.gap, /permissions unknown/);
  assert.doesNotMatch(states.gap, /contents:write/);
});

cityTest("Clover offers saved searches and never starts a model for /clover", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, Worker, town, frames2 }) => {
    const console = document.querySelector(".clover-console");
    const input = console.querySelector("input");
    const words = () => [...console.querySelectorAll(".clover-suggestions button")].map(b => b.textContent);
    const type = text => { input.value = text; input.dispatchEvent(new Event("input", { bubbles: true })); };
    const toggle = () => document.querySelector(".clover-toggle").click();
    const tab = () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    const submit = async () => {
      input.form.requestSubmit();
      await frames2();
      return { picker: town.viewer.pickingVital(), reply: console.querySelector(".clover-log").lastElementChild.textContent };
    };
    let posts = 0;
    Worker.prototype.postMessage = () => { posts++; };
    toggle();
    type("/clo");
    tab();
    const completion = input.value, help = await submit();
    type("/clover show me the PR with failing checks");
    const starters = words(), freeform = await submit();
    type("open iss");
    const searches = words();
    tab();
    const selected = await submit();
    return { completion, help, starters, freeform, searches, selected, posts, dialog: !!document.querySelector(".ccity-download[open]") };
  });
  assert.equal(result.completion, "/clover ");
  assert.deepEqual(result.starters, []);
  for (const { picker, reply } of [result.help, result.freeform]) {
    assert.equal(picker, null);
    assert.match(reply, /Choose a saved search/);
  }
  assert.deepEqual(result.searches, ["Open issues"]);
  assert.equal(result.selected.picker, "issues");
  assert.equal(result.posts, 0);
  assert.equal(result.dialog, false);
});

cityTest("Clover keeps composer actions and suggestions visible on narrow screens", async ({ send, evaluate }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 640, deviceScaleFactor: 1, mobile: false });
  assert.ok(await evaluate(({ document }) => {
    document.querySelector(".clover-toggle").click();
    const input = document.querySelector(".clover-line input");
    input.value = "p";
    input.dispatchEvent(new Event("input"));
    const line = input.closest(".clover-line");
    const controls = [line.querySelector('[aria-keyshortcuts="Alt+K"]'), input,
      line.querySelector('[aria-label="Close chat"]'), line.querySelector('button[type=submit]')];
    const boxes = controls.map(control => control.getBoundingClientRect());
    const list = document.querySelector(".clover-suggestions");
    return controls.every(control => control.getAttribute("aria-label")) &&
      boxes.every((box, i) => box.width > 0 && box.right <= innerWidth && box.left >= (i ? boxes[i - 1].right : 0)) &&
      list.childElementCount > 1 && list.getBoundingClientRect().right <= innerWidth &&
      list.scrollWidth <= list.clientWidth && [...list.children].every(b => b.scrollWidth <= b.clientWidth);
  }));
});

cityTest("Clover keeps a rounded keyboard composer without Browse, Send or Esc buttons", async ({ send, evaluate }) => {
  const key = async (key, code, windowsVirtualKeyCode) => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode });
  };
  await key("t", "KeyT", 84);
  assert.ok(await evaluate(({ document }) => document.activeElement.matches(".clover-line input:focus-visible")));
  assert.deepEqual(await evaluate(({ document }) => [...document.querySelectorAll(".clover-line button")]
    .map(button => button.textContent.trim()).filter(Boolean)), []);
  const outline = () => evaluate(({ document, getComputedStyle }) => {
    const line = document.querySelector(".clover-line");
    const { borderTopLeftRadius, outlineStyle, outlineWidth, outlineColor, borderTopColor } = getComputedStyle(line);
    return { rounded: parseFloat(borderTopLeftRadius) > 0, visible: outlineStyle === "solid" && parseFloat(outlineWidth) >= 2,
      accent: outlineColor === borderTopColor };
  });
  assert.deepEqual(await outline(), { rounded: true, visible: true, accent: true });
  await key("Escape", "Escape", 27);
  assert.ok(await evaluate(({ document }) => document.activeElement.matches(".ccity-gl")));
  assert.equal((await outline()).visible, false);
});

cityTest("Clover keeps focus after Enter and recalls chat without triggering game shortcuts", async ({ send, evaluate }) => {
  assert.ok(await evaluate(async ({ document }) => {
    const button = document.querySelector('button[aria-label="Chat with Clover"]');
    const avatar = button.querySelector("img");
    await avatar.decode();
    const box = button.getBoundingClientRect(), footer = button.closest("footer").getBoundingClientRect();
    return avatar.src.endsWith("/avatars/clover.jpg") && button.textContent === "/" &&
      box.top > footer.top + 1 && box.bottom < footer.bottom;
  }));
  const key = async (key, code, windowsVirtualKeyCode, text = "") => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode, text });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode });
  };
  const composer = () => evaluate(({ document }) => {
    const input = document.querySelector(".clover-line input");
    return { focused: document.activeElement === input, value: input.value };
  });
  const command = async text => {
    const { focused } = await composer();
    if (!focused) await key("/", "Slash", 191, "/");
    await send("Input.insertText", { text: focused ? `/${text}` : text });
    await key("Enter", "Enter", 13, "\r");
    return evaluate(({ document }) => document.querySelector(".clover-log").lastElementChild.textContent);
  };
  await evaluate(window => {
    const request = window.fetch;
    window.cloverRequests = [];
    window.fetch = async (url, options) => {
      if (url === "/.repotown/clover") {
        const { prompt, town } = JSON.parse(options.body);
        window.cloverRequests.push(prompt);
        window.sentSoc2 = town.items.some(e => e.kind === "soc2");
        await new Promise(resolve => { window.releaseClover = resolve; });
      }
      return request(url, options);
    };
  });
  const mac = await evaluate(({ navigator }) => /mac|iphone|ipad|ipod/i.test(navigator.userAgentData?.platform || navigator.platform || ""));
  assert.match(await command("help   "), new RegExp(`^.*octo/demo.*\\n.*Tab.*${mac ? "Return" : "Enter"}`));
  assert.deepEqual(await composer(), { focused: true, value: "" });
  const skills = (await command("skills")).split("\n");
  assert.ok(skills.includes("Built-in Copilot SDK commands: /review /plan"));
  const localSkills = skills.find(line => line.startsWith("Additional local skills: "))?.split(" ") ?? [];
  assert.ok(localSkills.includes("/research") && localSkills.includes("/triage"));
  assert.ok(skills.includes("/pages for the local Pages workshop: learn HTML, CSS and JavaScript."));
  assert.match(await command("otel SELECT service FROM otelMetrics"), /require a town with simulated production/);
  assert.match(await command("soc2 on"), /Open SOC 2 tile/);
  assert.match(await command("soc2 invalid"), /\/soc2 on/);
  assert.deepEqual(await evaluate(window => window.cloverRequests), []);
  await key("Escape", "Escape", 27);
  await key("/", "Slash", 191, "/");
  assert.equal(await evaluate(({ document }) => document.activeElement.value), "/");
  const menu = () => evaluate(({ document }) => {
    const input = document.querySelector(".clover-line input");
    const rows = [...document.querySelectorAll(".clover-commands [role=option]")];
    return { expanded: input.getAttribute("aria-expanded"), active: document.getElementById(input.getAttribute("aria-activedescendant"))?.querySelector("strong").textContent,
      rows: rows.map(row => [...row.children].map(part => part.textContent)) };
  });
  const all = await menu();
  assert.equal(all.expanded, "true");
  assert.equal(all.active, all.rows[0][0]);
  assert.deepEqual(all.rows.map(([word]) => word), all.rows.map(([word]) => word).sort((a, b) => a.localeCompare(b)));
  assert.deepEqual(all.rows.find(([word]) => word === "/review"), ["/review", "Review a pull request or commit for regressions and missing tests.", "Command"]);
  assert.deepEqual(all.rows.find(([word]) => word === "/research")?.[2], "Skill");
  assert.deepEqual(all.rows.find(([word]) => word === "/pages"), ["/pages", "Learn HTML, CSS and JavaScript in the local Pages workshop.", "Command"]);
  assert.deepEqual(all.rows.find(([word]) => word === "/clear"), ["/clear", "Clear the conversation.", "Command"]);
  assert.match(all.rows.find(([word]) => word === "/otel")[1], /OpenTelemetry/);
  await send("Input.insertText", { text: "r" });
  const words = (await menu()).rows.map(([word]) => word);
  assert.deepEqual(words.slice(0, 2), ["/research", "/review"]);
  assert.ok(words.includes("/clear") && words.every(word => word.slice(1).includes("r")));
  await key("ArrowDown", "ArrowDown", 40);
  assert.equal((await menu()).active, "/review");
  await key("ArrowUp", "ArrowUp", 38);
  await key("ArrowUp", "ArrowUp", 38);
  assert.equal((await menu()).active, words.at(-1));
  await key("Escape", "Escape", 27);
  assert.deepEqual(await menu(), { expanded: "false", rows: [] });
  assert.equal(await evaluate(({ document }) => document.activeElement.value), "/r");
  await key("Backspace", "Backspace", 8);
  assert.equal((await menu()).rows.length, all.rows.length);
  await send("Input.insertText", { text: "rev" });
  await key("Enter", "Enter", 13, "\r");
  assert.equal(await evaluate(({ document }) => document.activeElement.value), "/review ");
  assert.equal((await menu()).rows.length, 0);
  await evaluate(({ document }) => { const input = document.querySelector(".clover-line input"); input.value = ""; input.dispatchEvent(new Event("input")); });
  await send("Input.insertText", { text: "/tr" });
  await key("Tab", "Tab", 9);
  assert.equal(await evaluate(({ document }) => document.activeElement.value), "/triage ");
  await key("p", "KeyP", 80, "p");
  await key("Enter", "Enter", 13, "\r");
  assert.deepEqual(await composer(), { focused: true, value: "" });
  const controls = await command("controls");
  assert.ok(controls.includes(mac ? "Fn+↑/Fn+↓: scroll" : "Page Up/Down: scroll"));
  assert.ok(controls.includes(`${mac ? "Option+Return" : "Alt+Enter"}: show details without editing`));
  const canvas = await evaluate(({ document }) => document.querySelector(".ccity-gl").getAttribute("aria-label"));
  for (const [shortcut, description] of [["[ and ]", "step through buildings"], ["O", "open the selected link"], ["N", "show or hide the minimap"]]) {
    assert.ok(controls.includes(`${shortcut}: ${description}`));
    assert.ok(canvas.includes(`${shortcut} to ${description}`));
  }
  assert.equal(await evaluate(({ document }) => document.querySelector('.ccity-minimap summary').title), "Minimap (N)");
  assert.deepEqual(await evaluate(window => window.cloverRequests), ["/triage p"]);
  assert.equal(await evaluate(window => window.sentSoc2), false);
  const conversation = () => evaluate(({ RepoTown }) => RepoTown.query("town", { what: "chat", match: "/triage p" }));
  assert.partialDeepStrictEqual(await conversation(), { busy: true, total: 1, items: [{ who: "You", text: "/triage p" }] });
  await send("Input.insertText", { text: "draft" });
  await evaluate(window => window.releaseClover());
  const answer = await evaluate(async ({ document, frames2 }) => {
    const log = document.querySelector(".clover-log");
    for (let i=0; i<60 && !log.textContent.includes("Reply:"); i++) await frames2();
    const reply = log.lastElementChild;
    return [reply.textContent, reply.querySelector("b") === null, reply.querySelector("a")?.href];
  });
  assert.match(answer[0], /Reply: <b>\/triage p<\/b> deployment/);
  const replied = await conversation();
  assert.equal(replied.busy, false);
  assert.deepEqual(replied.items.map(row => row.who), ["Clover", "You"]);
  assert.deepEqual(answer.slice(1), [true, "https://github.com/octo/demo/issues/1"]);
  assert.deepEqual(await composer(), { focused: true, value: "draft" });
  assert.equal(await evaluate(({ document }) => document.querySelectorAll(".clover-suggestions button").length), 0);
  await key("ArrowUp", "ArrowUp", 38);
  assert.equal(await evaluate(({ document }) => document.activeElement.value), "/controls");
  await key("ArrowDown", "ArrowDown", 40);
  assert.equal(await evaluate(({ document }) => document.activeElement.value), "draft");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: ">", code: "Period", modifiers: 10, windowsVirtualKeyCode: 190 });
  assert.ok(await evaluate(({ document }) => document.activeElement.matches('.ccity-mic [aria-keyshortcuts="Control+Shift+."]')));
  await key("Escape", "Escape", 27);
  assert.equal(await evaluate(({ document }) => document.activeElement.value), "draft");
  await key("ArrowUp", "ArrowUp", 38);
  assert.equal(await evaluate(({ document }) => document.activeElement.value), "/controls");
  await key("ArrowUp", "ArrowUp", 38);
  assert.equal(await evaluate(({ document }) => document.activeElement.value), "/triage p");
  await key("ArrowDown", "ArrowDown", 40);
  await key("ArrowDown", "ArrowDown", 40);
  assert.equal(await evaluate(({ document }) => document.activeElement.value), "draft");
  await key("Escape", "Escape", 27);
  assert.ok(await evaluate(({ document }) => document.activeElement.matches(".ccity-gl") && document.querySelector(".clover-console form").hidden));
  assert.match(await command("pages"), /Open Pages workshop/);
  await command("help with failing checks");
  assert.deepEqual(await evaluate(window => window.cloverRequests), ["/triage p", "/help with failing checks"]);
  await evaluate(window => window.releaseClover());
}, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "repotown-console-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const skill = join(cwd, ".repotown", "skills", "triage");
  await mkdir(skill, { recursive: true });
  await writeFile(join(skill, "SKILL.md"), "---\nname: triage\ndescription: Find bugs\n---\nFind open bugs.");
  const research = join(cwd, ".repotown", "skills", "research");
  await mkdir(research);
  await writeFile(join(research, "SKILL.md"), "---\nname: research\ndescription: Trace a change\n---\nTrace the requested change.");
  return { cwd, env: { REPO: "octo/demo" }, copilotSdk: async () => ({
    async send(prompt, town) { return { answer: `Reply: <b>${prompt}</b> ${town.items.find(e => e.kind === "deployment").kind} https://github.com/octo/demo/issues/1` }; },
    async close() {},
  }) };
});

const repo = "https://github.com/octo/demo";
function cloverReply(answer) {
  return async () => ({ env: { REPO: "octo/demo" }, copilotSdk: async () => ({ async send() { return { answer }; }, async close() {} }) });
}
const issueTitle = "Show deployment status on the airport and open details on click";
const citations = `[A game to play GitHub](${repo}) ([PR #41](${repo}/pull/41), [#36](${repo}/pull/36)).\n` +
  `[${issueTitle}](${repo}/issues/112#issuecomment-1) and [<b>play</b>](https://octo.github.io/demo/). ` +
  `[ignore](https://github.com.example.org/x) [also ignore](javascript:alert) ${repo}/issues/1`;
cityTest("Clover shortens GitHub citations without hiding item IDs or interpreting HTML", async ({ send, evaluate }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 220, height: 800, deviceScaleFactor: 1, mobile: false });
  const reply = await evaluate(async ({ document, frames2 }) => {
    document.querySelector(".clover-toggle").click();
    document.querySelector(".clover-line input").value = "Recent work?";
    document.querySelector(".clover-console form").requestSubmit();
    const log = document.querySelector(".clover-log");
    for (let i=0; i<60 && !log.querySelector("a"); i++) await frames2();
    const row = log.lastElementChild;
    const links = [...row.querySelectorAll("a")];
    const title = links[3].querySelector("span"), id = links[3].querySelector("strong");
    const alpha = element => {
      const rgba = getComputedStyle(element).backgroundColor.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/);
      return rgba ? Number(rgba[1]) : 1;
    };
    return {
      text: row.textContent, urls: links.map(a => a.href), fullTitle: links[3].title,
      clipped: title.scrollWidth > title.clientWidth && getComputedStyle(title).textOverflow === "ellipsis",
      visible: id.textContent.trim() === "#112" && id.getBoundingClientRect().right <= log.getBoundingClientRect().right,
      linkFits: links[3].getBoundingClientRect().width <= log.clientWidth,
      opaque: [document.querySelector(".clover-console"), log, row].every(element => alpha(element) === 1),
      avatar: row.querySelector(".clover-who img")?.getAttribute("src"),
      sansFont: !/monospace/i.test(getComputedStyle(document.querySelector(".clover-console")).fontFamily),
      safe: !row.querySelector("b") && links.every(a => a.target === "_blank" && a.rel === "noopener noreferrer"),
    };
  });
  assert.deepEqual(reply, {
    text: `A game to play GitHub (PR #41, #36).\n${issueTitle} #112 and <b>play</b>. ` +
      `[ignore](https://github.com.example.org/x) [also ignore](javascript:alert) ${repo}/issues/1`,
    urls: [repo, `${repo}/pull/41`, `${repo}/pull/36`, `${repo}/issues/112#issuecomment-1`, "https://octo.github.io/demo/", `${repo}/issues/1`],
    fullTitle: issueTitle, clipped: true, visible: true, linkFits: true, opaque: true, avatar: "engine/assets/avatars/clover.jpg",
    sansFont: true, safe: true,
  });
}, cloverReply(citations));

cityTest("Clover renders flat lists and named Octicons only in replies", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, frames2 }) => {
    document.querySelector(".clover-toggle").click();
    document.querySelector(".clover-line input").value = "- :smile: Any updates?";
    document.querySelector(".clover-console form").requestSubmit();
    const log = document.querySelector(".clover-log");
    for (let i=0; i<60 && !log.querySelector("ol"); i++) await frames2();
    const reply = log.lastElementChild, prompt = reply.previousElementSibling;
    return {
      prompt: prompt.textContent, promptWho: prompt.querySelector(".clover-who").getAttribute("aria-label"),
      bullets: [...reply.querySelectorAll("ul > li")].map(li => li.textContent.trim()),
      steps: [...reply.querySelectorAll("ol > li")].map(li => li.textContent.trim()),
      start: reply.querySelector("ol").start,
      icons: [...reply.querySelectorAll("svg[role=img]:has(path)")].map(icon => icon.getAttribute("aria-label")),
      urls: [...reply.querySelectorAll("li a")].map(a => a.href),
      bold: [...reply.querySelectorAll("li strong.clover-bold")].map(b => [b.textContent, getComputedStyle(b).fontWeight,
        getComputedStyle(b).color === getComputedStyle(reply).color]),
      trailing: reply.lastChild.textContent,
    };
  });
  assert.deepEqual(result, {
    prompt: "- :smile: Any updates?", promptWho: "You",
    bullets: ["Review #41", ":unknown: :constructor: literal"],
    steps: ["Check the build", `Read ${repo}/issues/2.`], start: 3,
    icons: ["smile", "git pull request", "check circle"],
    urls: [`${repo}/pull/41`, `${repo}/issues/2`], bold: [["literal", "700", true]], trailing: "Done.",
  });
}, cloverReply(`Updates :smile:\r\n- :git-pull-request: [Review](${repo}/pull/41)\n* :unknown: :constructor: **literal**\n` +
  `3. :check-circle: Check the build\n4. Read ${repo}/issues/2.\nDone.`));

cityTest("Clover shows SDK reasoning as collapsed muted rows before the answer", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, frames2, getComputedStyle, RepoTown }) => {
    document.querySelector(".clover-toggle").click();
    document.querySelector(".clover-line input").value = "Check the town";
    document.querySelector(".clover-console form").requestSubmit();
    const log = document.querySelector(".clover-log");
    for (let i = 0; i < 90 && log.lastElementChild?.textContent !== "Done."; i++) await frames2();
    const rows = [...log.querySelectorAll(".clover-reasoning")];
    const [first, second] = rows.map(row => row.querySelector("details"));
    const collapsed = !first.open && !second.open && !first.querySelector("details > div").checkVisibility();
    first.querySelector("summary").click();
    const style = getComputedStyle(rows[0]), body = first.querySelector("details > div");
    const open = { visible: body.checkVisibility(), text: body.textContent, bold: body.querySelector("strong")?.textContent,
      muted: style.color !== getComputedStyle(log.lastElementChild).color, border: getComputedStyle(body).borderLeftStyle };
    const order = [...log.children].slice(-4).map(row => row.className || row.textContent);
    const items = RepoTown.query("town", { what: "chat" }).items.filter(item => item.kind);
    document.querySelector(".clover-toggle").click();
    return { summaries: [first, second].map(d => d.querySelector("summary").textContent), collapsed, open, order, items,
      hidden: rows.every(row => !row.checkVisibility()) };
  });
  assert.deepEqual(result, {
    summaries: ["ReasoningChecking town", "Reasoning"], collapsed: true,
    open: { visible: true, text: "Looking at open PRs.", bold: "open", muted: true, border: "solid" },
    order: ["Check the town", "clover-reasoning", "clover-reasoning", "Done."],
    items: [
      { who: "Clover", kind: "reasoning", text: "Ready to answer." },
      { who: "Clover", kind: "reasoning", text: "**Checking town**\nLooking at **open** PRs." },
    ],
    hidden: true,
  });
}, async () => ({ env: { REPO: "octo/demo" }, copilotSdk: async () => ({
  async send(_prompt, _town, queryUi) {
    await queryUi({ what: "dashboards" }, ["**Checking town**\nLooking at **open** PRs."]);
    return { answer: "Done.", reasoning: ["Ready to answer."] };
  }, async close() {},
}) }));

cityTest("Clover previews alternate tiles at their target dimensions without applying them", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, frames2, RepoTown }) => {
    const sample = () => RepoTown.query("town", { what: "tile", kind: "trees" }).dataUrl;
    const before = sample();
    document.querySelector(".clover-toggle").click();
    document.querySelector(".clover-line input").value = "Suggest alternate trees and airport tiles";
    document.querySelector(".clover-console form").requestSubmit();
    const card = document.querySelector(".clover-plan");
    for (let i = 0; i < 90 && card.hidden; i++) await frames2();
    const preview = card.querySelector(".clover-tiles");
    const images = [...preview.querySelectorAll("img")];
    await Promise.all(images.map(img => img.decode()));
    const select = preview.querySelector("select");
    select.selectedIndex = 1;
    select.dispatchEvent(new Event("change"));
    const dimensions = preview.textContent;
    card.querySelector(".clover-actions button:last-child").click();
    return { images: images.map(img => [img.alt, img.naturalWidth]), changed: images[0].src !== images[1].src,
      dimensions, dismissed: card.hidden, unchanged: sample() === before };
  });
  assert.deepEqual(result.images, [["Current trees tile", 512], ["Proposed trees tile", 512]]);
  assert.match(result.dimensions, /6 × 2 footprint · 1\.18 high/);
  assert.ok(result.changed && result.dismissed && result.unchanged);
}, async () => ({ env: { REPO: "octo/demo" }, copilotSdk: async () => ({
  async send() {
    const draws = [{ mode: "LINES", tone: "ok", vertices: [0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 0] }];
    return { summary: "Replace trees and airports.", contributes: ["trees", "deployment"].map(kind =>
      ({ id: kind, point: "city.tiles", view: { kind, draws } })) };
  }, async close() {},
}) }));

cityTest("Clover previews proposed card faces with deck copies before install", async ({ evaluate }) => {
  const result = await evaluate(async ({ document, frames2, RepoTown }) => {
    document.querySelector(".clover-toggle").click();
    document.querySelector(".clover-line input").value = "/cards Night sky deck";
    document.querySelector(".clover-console form").requestSubmit();
    const card = document.querySelector(".clover-plan");
    for (let i = 0; i < 90 && card.hidden; i++) await frames2();
    const slots = [...card.querySelectorAll(".clover-cards .card-slot")];
    return {
      titles: slots.map(slot => slot.querySelector("strong").textContent),
      tone: slots[0].dataset.tone, gem: slots[0].querySelector(".card-cost")?.textContent,
      art: !!slots[1].querySelector("img.card-art"), height: slots[0].getBoundingClientRect().height,
      captions: [...card.querySelectorAll(".clover-cards figcaption")].map(c => c.textContent),
      installed: RepoTown.query("town", { what: "ui", customOnly: true }).contributions.total,
    };
  });
  assert.deepEqual(result.titles, ["Comet", "Dock"]);
  assert.equal(result.tone, "info");
  assert.equal(result.gem, "Cost: 2");
  assert.equal(result.art, true);
  assert.ok(result.height > 200);
  assert.deepEqual(result.captions, ["comet · 2 in Night sky", "dock · 1 in Night sky"]);
  assert.equal(result.installed, 0);
}, async () => ({ env: { REPO: "octo/demo" }, copilotSdk: async () => ({
  async send() {
    return { summary: "A Night sky deck.", contributes: [
      { id: "comet", point: "city.cards", view: { title: "Comet", icon: "rocket", tone: "info", pattern: "dots",
        fields: [{ label: "Cost", value: 2 }, { label: "Speed", value: 3 }] } },
      { id: "dock", point: "city.cards", view: { title: "Dock", tile: "pull" } },
      { id: "sky", point: "city.decks", view: { title: "Night sky", cards: ["comet", "comet", "dock"] } },
    ] };
  }, async close() {},
}) }));

let extensionRoot;
cityTest("Clover reads live UI and installs or reloads contributions only after approval", async ({ evaluate, navigate }) => {
  const propose = text => evaluate(async ({ document, frames2 }, text) => {
    const chat = document.querySelector(".clover-console"), card = chat.querySelector(".clover-plan");
    if (chat.querySelector("form").hidden) document.querySelector(".clover-toggle").click();
    chat.querySelector("input").value = text;
    chat.querySelector("form").requestSubmit();
    for (let i=0; i<60 && card.hidden; i++) await frames2();
    card.querySelector("summary")?.click();
    return [card.querySelector("button")?.textContent, card.querySelector("details[open] code")?.textContent,
      card.querySelector(".clover-summary")?.textContent, !!card.querySelector(".clover-summary b")];
  }, text);
  const installed = () => evaluate(({ town }) => town.viewer.ui.searches.filter(s => s.id === "cloverIssues").map(s => s.heading));
  const decide = accept => evaluate(async ({ document, frames2 }, accept) => {
    const button = document.querySelector(`.clover-actions button:${accept ? "first" : "last"}-child`);
    button.click();
    for (let i=0; i<60 && button.disabled; i++) await frames2();
    await frames2();
  }, accept);
  let visit = 0;
  const reopen = async () => {
    await navigate(`?demo&cityTime&visit=${++visit}`);
    await evaluate(async window => {
      window.frames2 = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      await window.town.viewer.planetariums.ready;
      for (let i=0; i<60 && !window.document.querySelector(".clover-toggle"); i++) await window.frames2();
    });
  };
  const tiles = () => evaluate(({ RepoTown }) => RepoTown.query("town", { what: "entities", kind: "planetarium" }).items);
  const [action, json, summary, markup] = await propose("Triage");
  assert.equal(action, "Install extension");
  assert.equal(summary, "Adds a <b>picker</b>.");
  assert.equal(markup, false);
  assert.equal(JSON.parse(json).contributes[0].view.heading, "Triage");
  assert.deepEqual(await installed(), []);
  await decide(false);
  assert.deepEqual(await installed(), []);
  assert.deepEqual(await tiles(), []);
  assert.equal(existsSync(extensionRoot), false);
  await propose("Triage");
  await decide(true);
  assert.deepEqual(await installed(), ["Triage"]);
  const [folder] = await readdir(extensionRoot);
  const file = join(extensionRoot, folder, "clover.planetarium.json");
  const saved = async () => JSON.parse(await readFile(file, "utf8"));
  assert.equal((await saved()).contributes[0].view.heading, "Triage");
  const first = await tiles();
  assert.equal(first.length, 1);
  assert.ok(first[0].lot);
  await reopen();
  assert.deepEqual(await tiles(), first);
  assert.deepEqual(await installed(), ["Triage"]);
  assert.deepEqual(await evaluate(({ town, document }) => {
    const v = town.viewer, id = "clover.planetarium";
    v.inspect(id);
    const dialog = document.querySelector(".ccity-details[open]");
    const heading = JSON.parse(dialog.querySelector("pre").textContent).contributes[0].view.heading;
    const edit = dialog.querySelector(".ccity-extension > button");
    const icon = edit.querySelector('svg[aria-hidden="true"] path').getAttribute("d");
    edit.click();
    return [heading, icon, document.activeElement.value];
  }), ["Triage", OCTICONS.clover[0], "Update the Planetarium extension clover.planetarium: "]);
  assert.equal((await propose("Issues to fix"))[0], "Reload extension");
  assert.deepEqual(await installed(), ["Triage"]);
  await decide(true);
  assert.deepEqual(await installed(), ["Issues to fix"]);
  assert.equal((await saved()).contributes[0].view.heading, "Issues to fix");
  await propose("Invalid");
  await decide(true);
  assert.ok(await evaluate(({ document }) => document.querySelector(".clover-plan [role=alert]").textContent));
  assert.deepEqual(await installed(), ["Issues to fix"]);
  await reopen();
  assert.deepEqual(await installed(), ["Issues to fix"]);
  assert.deepEqual(await tiles(), first);
  await navigate(`?config=${encodeURIComponent(JSON.stringify({ data: { name: "other/town" } }))}`);
  await evaluate(({ town }) => town.viewer.planetariums.ready);
  assert.deepEqual(await tiles(), []);
  assert.deepEqual(await installed(), []);
}, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "repotown-extensions-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/octo/demo.git"], { cwd });
  extensionRoot = join(cwd, ".repotown", "extensions");
  return { cwd, env: { REPO: "octo/demo" }, copilotSdk: async () => ({
  async send(prompt, _town, queryUi) {
    const ui = await queryUi({ customOnly: true, match: "clover.planetarium" });
    const expected = prompt === "Triage" ? undefined : prompt === "Invalid" ? "Issues to fix" : "Triage";
    if (ui.city !== "town" || ui.approved?.contributes[0].view.heading !== expected ||
      ui.projection.detail !== (expected === "Triage" ? "detailed" : "brief") ||
      ui.contributions.total !== (ui.approved?.contributes.length ?? 0)) throw new Error("Unexpected UI snapshot");
    const picker = { id: "cloverIssues", point: "picker.views",
      view: { heading: prompt, filter: { kind: prompt === "Invalid" ? "unknown" : "issue" } } };
    const projection = { id: "review", point: "clover.projections", view: { target: "contributes", detail: "detailed" } };
    return { summary: "Adds a <b>picker</b>.", contributes: prompt === "Triage" ? [picker, projection] : [picker] };
  }, async close() {},
  }) };
});

cityTest("Clover saves approved extensions in the browser without a checkout", async ({ evaluate, navigate }) => {
  const approve = () => evaluate(async ({ document, frames2, town }) => {
    await town.viewer.planetariums.ready;
    for (let i = 0; i < 60 && !document.querySelector(".clover-toggle"); i++) await frames2();
    const chat = document.querySelector(".clover-console"), card = chat.querySelector(".clover-plan");
    document.querySelector(".clover-toggle").click();
    chat.querySelector("input").value = "Triage";
    chat.querySelector("form").requestSubmit();
    for (let i = 0; i < 60 && card.hidden; i++) await frames2();
    const hint = card.querySelector("small").textContent, button = card.querySelector("button");
    button.click();
    for (let i = 0; i < 60 && !card.hidden; i++) await frames2();
    return [hint, card.hidden];
  });
  const installed = () => evaluate(({ town }) => town.viewer.ui.searches.filter(s => s.id === "cloverIssues").map(s => s.heading));
  assert.deepEqual(await approve(), ["Saves in this browser for this town. No files are written.", true]);
  assert.deepEqual(await installed(), ["Triage"]);
  await navigate("?demo&cityTime&visit=browser");
  await evaluate(({ town }) => town.viewer.planetariums.ready);
  assert.deepEqual(await installed(), ["Triage"]);
}, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "repotown-no-checkout-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  return { cwd, env: { REPO: "octo/demo" }, copilotSdk: async () => ({
    async send() {
      return { summary: "Adds Triage.", contributes: [{ id: "cloverIssues", point: "picker.views",
        view: { heading: "Triage", filter: { kind: "issue" } } }] };
    }, async close() {},
  }) };
});

cityTest("Clover authors, reloads and repairs a dashboard through player approval", async ({ evaluate, navigate }) => {
  const config = { data: { name: "octo/demo", host: false,
    pulls: Array.from({ length: 8 }, (_, i) => ({ id: `pull-${i}`, title: `Pull ${i}`, state: i < 4 ? "open" : "merged" })),
    people: Array.from({ length: 24 }, (_, i) => ({ id: `npc-${i}`, label: `Contributor ${i}`, avatar: "mona" })),
  }, game: "build" };
  await navigate(`?config=${encodeURIComponent(JSON.stringify(config))}&cityTime`);
  await evaluate(async window => {
    window.frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await window.town.viewer.planetariums.ready;
    for (let i = 0; i < 240 && !window.document.querySelector(".clover-toggle"); i++) await window.frames2();
  });
  const propose = prompt => evaluate(async ({ document, frames2 }, prompt) => {
    const chat = document.querySelector(".clover-console"), card = chat.querySelector(".clover-plan");
    if (chat.querySelector("form").hidden) document.querySelector(".clover-toggle").click();
    chat.querySelector("input").value = prompt;
    chat.querySelector("form").requestSubmit();
    for (let i = 0; i < 240 && card.hidden; i++) await frames2();
    return card.querySelector("button")?.textContent;
  }, prompt);
  const accept = () => evaluate(async ({ document, frames2 }) => {
    const button = document.querySelector(".clover-actions button:first-child");
    button.click();
    for (let i = 0; i < 240 && button.disabled; i++) await frames2();
    await frames2();
    return document.querySelector(".clover-plan [role=alert]")?.textContent ?? "";
  });
  const snapshot = () => evaluate(({ RepoTown }) => RepoTown.query("town", { what: "dashboardSnapshot", ref: "clover.planetarium:community" }));

  assert.equal(await propose("Create dashboard"), "Install extension");
  assert.equal(await accept(), "");
  const before = await snapshot();
  assert.equal(before.results[0].rows[0].value, 4);
  const opened = await evaluate(async ({ document, frames2 }) => {
    const button = () => document.querySelector('[data-dashboard="clover.planetarium:community"]');
    for (let i = 0; i < 240 && !button(); i++) await frames2();
    button().click();
    const dialog = document.querySelector(".ccity-dashboard");
    for (let i = 0; i < 240 && !dialog.querySelector(".ccity-dashboard-stats strong"); i++) await frames2();
    return dialog.querySelector(".ccity-dashboard-stats strong").textContent;
  });
  assert.equal(opened, "4");
  await evaluate(({ document }) => document.querySelector('[data-dashboard="clover.planetarium:community"]').click());
  const time = before.time;
  const bytes = await evaluate(async ({ town, RepoTown }) => {
    const v = town.viewer, state = RepoTown.toState(v.world.model);
    for (const pull of state.pulls) pull.commentMemory = "界".repeat(4000);
    v.update(state);
    const snapshot = await RepoTown.query("town", { what: "dashboardSnapshot", ref: "clover.planetarium:community" });
    return new TextEncoder().encode(JSON.stringify(snapshot)).length;
  });
  assert.ok(bytes > 2 * 1024 * 1024);
  await evaluate(({ RepoTown }) => RepoTown.advanceTime("town", { wall: 1 }));
  assert.equal(await propose("Edit dashboard"), "Reload extension");
  assert.equal(await accept(), "");
  const edited = await snapshot();
  assert.equal(edited.results[0].rows[0].value, 8);
  assert.ok(edited.definitionRevision > before.definitionRevision);
  assert.ok(edited.time > time);
  assert.equal(await evaluate(async ({ document, frames2 }) => {
    document.querySelector('[data-dashboard="clover.planetarium:community"]').click();
    const dialog = document.querySelector(".ccity-dashboard");
    for (let i = 0; i < 240 && !dialog.querySelector(".ccity-dashboard-stats strong"); i++) await frames2();
    const text = dialog.querySelector(".ccity-dashboard-stats strong").textContent;
    document.querySelector('[data-dashboard="clover.planetarium:community"]').click();
    return text;
  }), "8");
  assert.equal(await propose("Invalid dashboard"), "Reload extension");
  assert.match(await accept(), /extension\.contributes\[0\]\.view\.panels\[0\]\.targets\[0\]\.rawSql: query syntax error/i);
  const retained = await snapshot();
  assert.equal(retained.results[0].rows[0].value, 8);
  assert.equal(retained.definitionRevision, edited.definitionRevision);
  await evaluate(({ document }) => document.querySelector(".clover-actions button:last-child").click());
  assert.equal(await propose("Repair dashboard"), "Reload extension");
  assert.equal(await accept(), "");
  const repaired = await snapshot();
  assert.equal(repaired.results[0].rows[0].value, 4);
  assert.ok(repaired.definitionRevision > edited.definitionRevision);
}, async t => {
  const cwd = await mkdtemp(join(tmpdir(), "repotown-clover-dashboard-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/octo/demo.git"], { cwd });
  return { cwd, env: { REPO: "octo/demo" }, copilotSdk: async () => ({
    async send(prompt, _town, queryUi) {
      const discovered = await queryUi({ what: "dashboards" });
      await queryUi({ what: "dashboardMetrics" });
      if (prompt === "Create dashboard") assert.ok(!discovered.dashboards.some(item => item.extension === "clover.planetarium"));
      else {
        assert.ok(discovered.dashboards.some(item => item.id === "clover.planetarium:community"));
        const data = await queryUi({ what: "dashboardSnapshot", ref: "clover.planetarium:community" });
        assert.equal(data.results[0].rows[0].value, prompt === "Edit dashboard" ? 4 : 8);
        if (prompt === "Edit dashboard") {
          assert.ok(data.nextOffset > 1 && data.nextOffset < data.total);
          const rest = await queryUi({ what: "dashboardSnapshot", ref: "clover.planetarium:community", offset: data.nextOffset });
          assert.equal(rest.nextOffset, null);
          assert.equal(data.results[1].rows.length + rest.results[1].rows.length, 8);
          assert.equal(rest.results[1].rows[0].text0, "界".repeat(4000));
        }
      }
      const query = prompt === "Invalid dashboard" ? "DELETE FROM pulls" :
        prompt === "Edit dashboard" ? "SELECT COUNT(*) AS value FROM pulls" :
          "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'";
      const definition = { apiVersion: "repotown.dev/v1alpha2", title: "Community", panels: [{
        id: "pulls", title: "Pull requests", type: "stat", targets: [{ refId: "count", rawSql: query }],
      }] };
      if (prompt === "Create dashboard") {
        const fields = Array.from({ length: 12 }, (_, i) => `commentMemory AS text${i}`);
        definition.panels.push({ id: "notes", title: "Notes", type: "table",
          targets: [{ refId: "notes", rawSql: `SELECT ${fields.join(", ")} FROM pulls` }] });
      }
      return { summary: "Shows pull requests.", contributes: [{ id: "community", point: "dashboards", view: definition }] };
    },
    async close() {},
  }) };
});

const plan = "Repair the station clock\n1. Reproduce <b>drift</b>.\n2. Fix it and check the result.";
cityTest("Clover grows to the available height and scrolls only the transcript", async ({ send, evaluate }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 640, deviceScaleFactor: 1, mobile: false });
  const sizes = await evaluate(async ({ document, frames2 }) => {
    const chat = document.querySelector(".clover-console"), log = chat.querySelector("[role=log]");
    const toggle = document.querySelector(".clover-toggle"), form = chat.querySelector("form");
    toggle.click();
    const compact = chat.clientHeight < innerHeight / 2;
    form.querySelector("input").value = "Suggest a task";
    form.requestSubmit();
    const card = chat.querySelector(".clover-plan");
    for (let i=0; i<60 && card.hidden; i++) await frames2();
    toggle.click();
    const transient = log.clientHeight <= innerHeight * 0.3;
    toggle.click();
    const fits = () => chat.getBoundingClientRect().top === 8 && chat.getBoundingClientRect().bottom === innerHeight - 8 &&
      chat.getBoundingClientRect().bottom - form.getBoundingClientRect().bottom <= 8 &&
      log.scrollHeight > log.clientHeight && chat.scrollHeight <= chat.clientHeight + 1;
    const withPlan = fits() && !card.hidden;
    const before = log.clientHeight;
    card.querySelector("button:last-child").click();
    return { compact, transient, withPlan, withoutPlan: fits() && log.clientHeight > before };
  });
  assert.deepEqual(sizes, { compact: true, transient: true, withPlan: true, withoutPlan: true });
}, async () => ({ env: { REPO: "octo/demo" }, copilotSdk: async () => ({
  async send() { return { answer: "Station update.\n".repeat(60), plan }; }, async close() {},
}) }));

cityTest("Clover proposes a plan without placing a lab until the player accepts", async ({ send, evaluate }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: false });
  const suggest = () => evaluate(async ({ document, frames2, town }) => {
    const input = document.querySelector(".clover-line input");
    if (input.form.hidden) document.querySelector(".clover-toggle").click();
    input.value = "Suggest a task";
    input.form.requestSubmit();
    const card = document.querySelector(".clover-plan");
    for (let i=0; i<60 && card.hidden; i++) await frames2();
    return [card.querySelector(".clover-steps").textContent, !card.querySelector("b"),
      card.scrollWidth <= card.clientWidth, !town.viewer.model.entities.some(e => e.lab)];
  });
  assert.deepEqual(await suggest(), [plan, true, true, true]);
  await evaluate(({ document }) => document.querySelector(".clover-actions button:last-child").click());
  assert.deepEqual(await suggest(), [plan, true, true, true]);
  const button = await evaluate(({ document }) => {
    const b = document.querySelector(".clover-actions button"), r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...button, button: "left", clickCount: 1 });
  assert.deepEqual(await evaluate(({ town, document }) => {
    const v = town.viewer, labs = v.model.entities.filter(e => e.lab), lab = labs[0];
    return [labs.length, lab?.sessionPrompt, lab?.state, v.layout.lots.has(lab?.id), v.glowing() === lab?.id,
      document.querySelector(".clover-plan").hidden];
  }), [1, plan, "pending", true, true, true]);
}, async () => ({ env: { REPO: "octo/demo" }, copilotSdk: async () => ({ async send() { return { plan }; }, async close() {} }) }));

cityTest("Cracktro spotlights the selected lot without advancing the paused town", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ location }) => location.origin + '/cracktro/index.html#play-loop');
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const colors = await evaluate(async window => {
    for (let i = 0; i < 100; i++) {
      const w = window.document.querySelector(".s-play-loop iframe")?.contentWindow;
      if (w?.town?.viewer && w.RepoTown.query("town", "navigation").selected === "i1") {
        const v = w.town.viewer, canvas = v.el.querySelector(".ccity-gl");
        const ctx = window.document.createElement("canvas").getContext("2d");
        window.sample = () => {
          v.snapshot();
          return ["i1", "branch"].map(id => {
            const {x, y} = v.locate(id), scale = canvas.width / canvas.clientWidth;
            ctx.drawImage(canvas, (x - 40) * scale, (y - 40) * scale, 80 * scale, 80 * scale, 0, 0, 80, 80);
            const data = ctx.getImageData(0, 0, 80, 80).data;
            let peak = 0;
            for (let j = 0; j < data.length; j += 4) peak = Math.max(peak, data[j+1] - data[j]);
            return peak;
          });
        };
        window.viewer = v;
        const issue = window.sample();
        v.select("branch");
        const hall = window.sample();
        v.select(null);
        return [issue, hall, window.sample()];
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error("Issue stage did not load");
  });
  const [[issue, grayHall], [grayIssue, hall], full] = colors;
  assert.ok(issue > 30 && hall > 30, JSON.stringify(colors));
  assert.deepEqual([grayHall, grayIssue], [0, 0]);
  assert.ok(full[0] > 30 && full[1] > 30);
  assert.deepEqual([issue, hall], full, "Spotlight must preserve the lots' normal colors");
  const normallySelected = await evaluate(({ viewer, sample }) => {
    viewer.setSpotlight(false, false);
    viewer.select("i1");
    const color = sample()[0];
    viewer.select(null);
    return color;
  });
  assert.ok(normallySelected > issue, "Normal selection must still highlight the lot");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const [start, middle, end, elapsed] = await evaluate(({ viewer, sample }) => {
    const clock = viewer.el.ownerDocument.defaultView.performance, frame = viewer.world.frame;
    let now = clock.now();
    clock.now = () => now;
    viewer.setSpotlight(true, true);
    viewer.select("i1");
    const start = sample()[1];
    now += 180;
    const middle = sample()[1];
    now += 180;
    const end = sample()[1];
    delete clock.now;
    return [start, middle, end, viewer.world.frame - frame];
  });
  assert.ok(start > middle && middle > end && end === 0, JSON.stringify({ start, middle, end }));
  assert.equal(elapsed, 0);
});

cityTest("Cracktro card steps keep keyboard focus in the deck after the town was played", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#dev-cast" });
  await loaded;
  await evaluate(async ({ document }) => {
    for (let i = 0; i < 200; i++) {
      const v = document.querySelector(".s-dev-cast iframe")?.contentWindow?.town?.viewer;
      if (v && !document.querySelector(".s-dev-cast .rt-frame").inert) return v.ui.ready;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error("Cast town did not load");
  });
  const settle = () => evaluate(() => new Promise(resolve => setTimeout(resolve, 700)));
  const state = () => evaluate(({ document }) => {
    const frame = document.querySelector(".s-dev-cast iframe");
    return [document.activeElement === document.body, document.querySelector(".s-dev-cast button.rt-card[aria-pressed=true] b")?.textContent,
      !!frame.contentDocument.querySelector("dialog[open]")];
  });
  const press = async (key, code, keyCode) => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: keyCode });
    await settle();
  };
  await settle();
  await evaluate(({ document }) => document.querySelector(".s-dev-cast .rt-primary").click());
  await settle();
  assert.equal(await evaluate(({ document }) => document.activeElement === document.querySelector(".s-dev-cast iframe")), true);
  const card = await evaluate(({ document }) => {
    const r = document.querySelectorAll(".s-dev-cast button.rt-card")[3].getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...card, button: "left", clickCount: 1 });
  await settle();
  assert.deepEqual(await state(), [true, "Dee · triager", true]);
  await press("ArrowRight", "ArrowRight", 39);
  assert.deepEqual(await state(), [true, "Eli · fixer", true]);
  await press(" ", "Space", 32);
  assert.deepEqual(await state(), [true, "Fay · security", true]);
}, null, 90000);

cityTest("slide URLs focus the live HUD without disabling keyboard navigation", async ({ evaluate, send, waitForNavigation }) => {
  const camera = `.ccity-bar [aria-keyshortcuts="R"]`;
  assert.ok(await evaluate(({ document }, camera) => document.querySelector(camera) && document.querySelectorAll(".ccity-stats .ccity-chip").length > 3, camera));
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#world-industry" });
  await loaded;
  for (const [id, expected] of Object.entries({ "world-industry": ["builds running", "! failing", "agents active"], "eco-aic": ["AIC"] })) {
    assert.deepEqual(await evaluate(async ({ location, document }, id, camera) => {
      location.hash = id;
      for (let i = 0; i < 100; i++) {
        const frame = document.querySelector(`.s-${id} .rt-frame iframe`), w = frame?.contentWindow;
        if (w?.town?.viewer) {
          const v = w.town.viewer;
          await v.ui.ready;
          const canvas = w.document.querySelector(".ccity-gl"), yaw = v.camera().yaw;
          const panel = frame.closest(".rt-town");
          panel.querySelector(".rt-tools > button").click();
          panel.querySelector(".rt-primary").click();
          canvas.dispatchEvent(new w.KeyboardEvent("keydown", { key: "r", bubbles: true }));
          if (location.hash === "#world-industry") {
            v.el.querySelector('[data-pick="running"]').click();
            if (v.el.querySelector(".ccity-pick").hidden) throw Error("Running builds picker stayed closed");
          }
          return [[...v.el.querySelectorAll(".ccity-stats .ccity-chip-label")].map(el => el.textContent),
            !!v.el.querySelector(camera), v.camera().yaw !== yaw,
            frame.src === frame.closest(".rt-town").querySelector("a.rt-btn").href, w.errors];
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw Error("Town did not mount");
    }, id, camera), [expected, false, true, true, []], id);
  }
});

cityTest("Cracktro orders registered slides by generated metadata and reports mismatches", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin + "/cracktro/index.html");
  await onNewDocument(send, window => {
    if (window.location.pathname !== "/cracktro/index.html") return;
    let captions;
    Object.defineProperty(window, "CracktroCaptions", {
      get: () => captions,
      set(data) {
        if (window.location.search === "?missing") {
          delete data.reading["play-github"];
        } else {
          const { "play-github": github, "play-residents": residents, ...rest } = data.reading;
          const entries = Object.entries(rest);
          const afterBand = entries.findIndex(([id]) => id === "band-play") + 1;
          entries.splice(afterBand, 0, ["play-residents", residents], ["play-github", github]);
          data.reading = Object.fromEntries(entries);
        }
        if (window.location.search === "?organized") {
          const meta = window.document.createElement("meta");
          meta.name = "cracktro-slide-placement";
          meta.content = "%7B%7D";
          window.document.head.append(meta);
        }
        captions = data;
      },
    });
    window.addEventListener("cracktro:error", event => { window.deckError = event.detail.error.message; });
  });
  async function open(path) {
    const loaded = waitForNavigation();
    await send("Page.navigate", { url: base + path });
    await loaded;
  }
  const order = () => evaluate(({ CracktroDeck }) => CracktroDeck.deck().slides.slice(0, 4).map(s => s.id));
  await open("#title");
  assert.deepEqual(await order(), ["title", "band-play", "play-residents", "play-github"]);
  await open("?organized#title");
  assert.deepEqual(await order(), ["title", "band-play", "play-github", "play-residents"]);

  await open("?missing");
  assert.deepEqual(await evaluate(({ CracktroDeck, deckError, document }) => [
    !CracktroDeck.deck(), deckError, document.querySelector("#cracktro-loader").dataset.state,
  ]), [true, "Missing generated metadata for slides: play-github.", "error"]);
});

cityTest("the deck's landing Play link opens the standalone game without the preview scenario", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#title" });
  await loaded;
  assert.equal(await evaluate(async ({ document }) => {
    for (let i = 0; i < 150; i++) {
      const viewer = document.querySelector(".s-title iframe")?.contentWindow.town?.viewer;
      if (viewer?.world.frame > 0) return viewer.timeTravel;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error("Title town did not start");
  }), false);
  const play = await evaluate(({ document }) => {
    const link = document.querySelector(".s-title-play");
    const rect = link.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  const opened = waitForNavigation();
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, ...play, button: "left", clickCount: 1 });
  }
  await opened;
  assert.deepEqual(await evaluate(({ location, document }) => [location.href, document.querySelector("#menu").open]), [base + "/index.html", true]);
});

cityTest("Waypoint places an issue before a developer claims it without assignment", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#dev-planning" });
  await loaded;
  await evaluate(window => {
    window.planningReady = async () => {
    for (let i = 0; i < 150; i++) {
      const side = window.document.querySelector(".slide.active .rt-side");
      if (side?.innerText.includes("Backlog only")) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error("Planning town did not reset");
  }; return window.planningReady();
  });
  assert.deepEqual(await evaluate(async ({ document, planningReady }) => {
    const side = document.querySelector(".slide.active .rt-side");
    const { world } = document.querySelector(".rt-frame iframe").contentWindow.town.viewer;
    const state = () => [world.plan.lots.has("search"), world.resolve("search").work.assigneeId ?? null,
      world.playbooks.currentWork("dev")?.target ?? null];
    const states = [state()];
    for (let i = 0; i < 2; i++) {
      side.querySelector(".rt-primary").click();
      await new Promise(requestAnimationFrame);
      states.push(state());
    }
    side.querySelector("button:last-of-type").click();
    await planningReady();
    return states;
  }), [[false, null, null], [true, null, null], [true, null, "search"]]);
});

cityTest("Cracktro lets players test Waypoint’s issue on TownByte main and the PR", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#dev-townbyte" });
  await loaded;
  const key = (type, key, windowsVirtualKeyCode, modifiers = 0) =>
    send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode, modifiers });
  const press = async (...args) => {
    for (const type of ["keyDown", "keyUp"]) await key(type, ...args);
  };
  assert.deepEqual(await evaluate(async window => {
    window.wait = async check => {
      for (let i = 0; i < 200; i++) {
        if (check()) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw Error("Timed out: " + check);
    };
    window.lesson = window.document.querySelector(".slide.active");
    await window.wait(() => window.lesson.querySelector("iframe")?.contentWindow.town?.viewer?.world.plan.lots.has("drop"));
    window.frame = window.lesson.querySelector("iframe");
    const w = window.frame.contentWindow;
    window.panel = () => w.document.querySelector("dialog[open] .ccity-byte");
    window.pixel = (x, y) => {
      const gl = window.panel().querySelector("canvas").getContext("webgl"), rgba = new Uint8Array(4);
      gl.readPixels(x, 119-y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return [...rgba.slice(0, 3)].join(",");
    };
    await window.wait(() => window.lesson.querySelector(".rt-side [role=status]").textContent.includes("Waypoint placed"));
    return w.RepoTown.query("town", { what: "events", type: "issue:placed" }).items.map(e => [e.id, e.by]);
  }), [["drop", "pm"]]);
  await press("ArrowRight", 39);
  await evaluate(({ wait, frame }) => wait(() => frame.contentDocument.querySelector("dialog[open]")?.innerText.includes("Hold Right")));
  for (const [branch, x] of [["main", 105], ["faster", 144]]) {
    await press("ArrowRight", 39);
    await evaluate(({ wait, panel, pixel }, branch) => wait(() => panel()?.querySelector("strong").textContent === "Playing" &&
      panel().innerText.includes(`${branch} ·`) && pixel(0, 108) === "120,220,82"), branch);
    assert.equal(await evaluate(({ document, frame }) => document.activeElement === frame), false);
    await evaluate(({ lesson }) => lesson.querySelector(".rt-primary").click());
    assert.equal(await evaluate(({ document, frame, panel }) => document.activeElement === frame && frame.contentDocument.activeElement === panel().querySelector("canvas")), true);
    await key("keyDown", "ArrowRight", 39);
    await evaluate(({ wait, pixel }) => wait(() => pixel(152, 108) === "255,255,255"));
    await key("keyUp", "ArrowRight", 39);
    assert.equal(await evaluate(({ pixel }, x) => pixel(x, 108), x), "120,220,82");
    // The second row of the score glyph is 10001 for a miss (0), 01100 for a catch (1).
    assert.equal(await evaluate(({ pixel }) => Array.from({length: 5}, (_, i) => Number(pixel(78 + i, 49) === "255,255,255")).join("")),
      branch === "main" ? "10001" : "01100");
    await press("Escape", 27, 8);
    assert.equal(await evaluate(({ document, frame }) => document.activeElement === frame), false);
  }
  await press("ArrowLeft", 37);
  await evaluate(({ wait, panel }) => wait(() => panel()?.querySelector("strong").textContent === "Playing" && panel().innerText.includes("main ·")));
  assert.deepEqual(await evaluate(({ document, frame }) => [document.activeElement === frame, frame.contentWindow.errors, frame.contentWindow.town.viewer.world.errors]),
    [false, [], []]);
});

cityTest("Cracktro owns one audible score and mounts silent towns regardless of game preferences", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => {
    localStorage.setItem("repotown-city-sound", "on");
    localStorage.setItem("repotown-city-volume", '{"music":0.7,"effects":1}');
    return location.origin;
  });
  await onNewDocument(send, window => {
    window.contexts = [];
    window.AudioContext = class extends AudioContext {
      constructor(...args) {
        super(...args);
        window.contexts.push(this);
        this.meter = this.createAnalyser();
      }
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function(target, ...args) {
      if (target === this.context.destination && "meter" in this.context) connect.call(this, this.context.meter);
      return connect.call(this, target, ...args);
    };
    window.audible = () => window.contexts.some(ctx => {
      const samples = new Float32Array(ctx.meter.fftSize);
      ctx.meter.getFloatTimeDomainData(samples);
      return samples.some(v => Math.abs(v) > 0.0001);
    });
  });
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html?slide=com-recipes&sound=1" });
  await loaded;
  await evaluate(window => {
    window.deck = window.CracktroDeck.deck();
    window.waitUntil = async check => {
      for (let i = 0; i < 150; i++) {
        if (check()) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw Error("Timed out: " + check);
    };
    window.towns = () => [...window.document.querySelectorAll(".rt-frame iframe")].map(f => f.contentWindow);
    return window.waitUntil(() => window.towns()[0]?.town?.viewer);
  });
  assert.deepEqual(await evaluate(({ deck, contexts, towns }) => [deck.soundState().on, contexts.length, towns()[0].town.viewer.sound, towns()[0].contexts.length]), [true, 0, null, 0]);
  assert.equal(await evaluate(({ deck }) => deck.soundState().score), undefined, "Cracktro must not layer its default tune over RepoTown's score");
  const key = async key => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code: "Key" + key.toUpperCase() });
  };
  await key("a");
  await evaluate(({ waitUntil, audible }) => waitUntil(audible));
  for (const [id, count] of [["com-ab", 2], ["learn-first", 1]]) {
    await evaluate(({ deck, waitUntil, towns }, id, count) => { deck.go(id); return waitUntil(() => towns().length === count && towns().every(w => w.town?.viewer)); }, id, count);
    assert.ok(await evaluate(({ towns }) => towns().every(w => w.town.viewer.sound === null && !w.contexts.length)));
    await evaluate(({ waitUntil, audible }) => waitUntil(audible));
    assert.equal(await evaluate(({ contexts }) => contexts.length), 1);
  }
  await key("m");
  await evaluate(({ waitUntil, deck, audible }) => waitUntil(() => !deck.soundState().on && !audible()));
  const button = await evaluate(({ document }) => {
    const r = document.querySelector('[aria-label="Toggle sound (M)"]').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...button, button: "left", clickCount: 1 });
  await evaluate(({ waitUntil, audible }) => waitUntil(audible));
  assert.deepEqual(await evaluate(({ contexts }) => [contexts.length, localStorage.getItem("repotown-city-sound"),
    localStorage.getItem("repotown-city-volume")]), [1, "on", '{"music":0.7,"effects":1}']);
  const opened = waitForNavigation();
  await send("Page.navigate", { url: await evaluate(({ towns }) => towns()[0].location.href) });
  await opened;
  assert.deepEqual(await evaluate(({ town }) => [town.viewer.sound.muted, town.viewer.sound.volume.music]), [false, 0.7]);
});

cityTest("Play GitHub card steps follow clicks and focus the matching town item", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#play-github" });
  await loaded;
  const arrow = async key => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code: key });
  };
  await evaluate(window => {
    window.cards = [...window.document.querySelectorAll(".s-play-github button.rt-card")];
    window.selection = () => window.document.querySelector(".rt-frame iframe")?.contentWindow.RepoTown?.query("town", "navigation")?.selected;
  });
  await arrow("ArrowRight");
  assert.ok(await evaluate(async ({ selection }) => {
    for (let i = 0; i < 150; i++) {
      if (selection() === "branch") return true;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return false;
  }));
  const state = () => evaluate(({ cards, selection }) => [cards.map(b => b.ariaPressed).indexOf("true"), selection()]);
  assert.deepEqual(await state(), [0, "branch"]);
  await arrow("ArrowLeft");
  assert.deepEqual(await state(), [-1, null]);
  await evaluate(({ cards }) => cards[2].click());
  assert.deepEqual(await state(), [2, "p1"]);
  await arrow("ArrowLeft");
  assert.deepEqual(await state(), [1, "i1"]);
  await arrow("ArrowRight");
  await arrow("ArrowRight");
  assert.deepEqual(await state(), [3, "dev01"]);
  await arrow("ArrowRight");
  assert.equal(await evaluate(({ location }) => location.hash), "#play-residents");
  await arrow("ArrowLeft");
  assert.equal(await evaluate(({ cards }) => cards[3].ariaPressed), "true");
});

cityTest("field guide tabs isolate districts while keeping their examples selectable", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#world-guide" });
  await loaded;
  await evaluate(window => {
    window.district = async (tab, target) => {
    window.document.getElementById(tab).click();
    for (let i = 0; i < 120; i++) {
      const w = window.document.querySelector(".slide.active iframe")?.contentWindow, v = w?.town?.viewer;
      if (v?.model.byId.has(target)) {
        await v.ui.ready;
        return [...new Set(v.model.entities.map(e => e.kind))].sort();
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error("Missing example " + target);
  };
  });
  assert.deepEqual(await evaluate(({ district }) => district("s-wg-tab-0", "cs-open")), ["hall", "issue", "scan"]);
  assert.deepEqual(await evaluate(({ district }) => district("s-wg-tab-2", "q-inbox")), ["agent", "hall", "memory", "queue", "run"]);
  assert.deepEqual(await evaluate(({ district }) => district("s-wg-tab-3", "dep-alert")), ["dependency", "deployment", "hall", "release"]);
  assert.deepEqual(await evaluate(({ district }) => district("s-wg-tab-4", "playbook:town.review")), ["hall", "meeting", "playbook"]);
  await evaluate(({ CracktroDeck }) => CracktroDeck.deck().go("world-work"));
  assert.deepEqual(await evaluate(({ district }) => district("s-ww-tab-0", "i-open")), ["hall", "issue"]);
  assert.deepEqual(await evaluate(({ district }) => district("s-ww-tab-2", "f-plan")), ["feature", "hall", "pull"]);
  assert.deepEqual(await evaluate(({ district }) => district("s-ww-tab-3", "cs-high")), ["hall", "scan"]);
});

cityTest("card steps reveal the matching tab, town variant and trailing cast sections", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#world-guide" });
  await loaded;
  await evaluate(window => {
    window.deck = window.CracktroDeck.deck();
    window.activeCards = () => [...window.document.querySelectorAll(".slide.active button.rt-card")];
    window.selectedCard = async id => {
      for (let i = 0; i < 150; i++) {
        const w = window.document.querySelector(".slide.active .rt-frame iframe")?.contentWindow;
        if (w?.town?.viewer && w.RepoTown.query("town", "navigation").selected === id)
          return window.activeCards().filter(b => b.ariaPressed === "true" && b.getClientRects().length).map(b => b.querySelector("b").textContent);
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw Error("Expected selected town item " + id);
    };
  });
  assert.deepEqual(await evaluate(({ activeCards, deck, selectedCard }) => { activeCards()[5].click(); deck.step(1); return selectedCard("p-draft"); }), ["Wireframe"]);
  assert.deepEqual(await evaluate(({ deck, selectedCard }) => { deck.step(-1); return selectedCard("cs-dismissed"); }), ["Dismissed hazard"]);
  assert.deepEqual(await evaluate(({ deck, activeCards, selectedCard }) => { deck.go("world-links"); activeCards()[3].click(); deck.step(1); return selectedCard("dev01"); }), ["Walker on a route"]);
  assert.deepEqual(await evaluate(({ deck, selectedCard }) => { deck.step(-1); return selectedCard("p-c3"); }), ["Stacked floor"]);
  assert.deepEqual(await evaluate(({ deck, activeCards, location, document }) => {
    deck.go("dev-cast"); activeCards().at(-1).click(); deck.step(1); deck.step(1);
    return [location.hash, document.querySelector("#s-dc-attrs").hidden];
  }), ["#dev-cast", false]);
  assert.deepEqual(await evaluate(({ deck, selectedCard }) => { deck.step(-1); deck.step(-1); return selectedCard("dev07"); }), ["Gus · scripted"]);
});

cityTest("presentation dialogs leave text focus and navigation with the deck until the player enters the town", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#play-oversight" });
  await loaded;
  await evaluate(async window => {
    window.deck = window.CracktroDeck.deck();
    window.frame = null;
    for (let i = 0; i < 150; i++) {
      window.frame = window.document.querySelector(".s-play-oversight iframe");
      if (window.frame?.contentWindow.town?.viewer && !window.frame.parentElement.inert) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    if (!window.frame?.contentWindow.town?.viewer) throw Error("Town did not mount");
    window.child = window.frame.contentWindow;
    window.textFocus = [];
    window.child.document.addEventListener("focusin", event => {
      if (event.target.matches("input, textarea, [contenteditable]")) window.textFocus.push(event.target.localName);
    });
    window.card = window.document.querySelector(".s-play-oversight .rt-card");
    window.document.activeElement.blur(); window.card.click();
    await new Promise(resolve => setTimeout(resolve, 100));
  });
  assert.deepEqual(await evaluate(({ document, child, textFocus }) => [
    document.activeElement === document.body,
    child.document.querySelector(".ccity-chat").open,
    child.document.activeElement.matches("input, textarea, [contenteditable]"),
    textFocus
  ]), [true, true, false, []]);
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight" });
  assert.equal(await evaluate(({ document }) => document.querySelectorAll('.s-play-oversight .rt-card')[1].getAttribute("aria-pressed")), "true");
  assert.deepEqual(await evaluate(async ({ card, document, textFocus }) => {
    card.focus(); card.click(); await new Promise(resolve => setTimeout(resolve, 100));
    return [document.activeElement === card, textFocus];
  }), [true, []]);
  await evaluate(({ frame, child }) => {
    frame.closest(".rt-town").querySelector(".rt-primary").click();
    child.document.querySelector(".ccity-chat textarea").focus();
  });
  assert.deepEqual(await evaluate(({ document, frame, child }) => [
    document.activeElement === frame,
    child.document.activeElement.matches(".ccity-chat textarea")
  ]), [true, true]);
  await send("Input.insertText", { text: " Keep edits intentional." });
  assert.ok(await evaluate(({ child }) => child.document.querySelector(".ccity-chat textarea").value.endsWith(" Keep edits intentional.")));
});

cityTest("Cracktro steps follow town variants, nested inspectors and live offer rows", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ location }) => location.origin + '/cracktro/index.html#world-portal');
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  await evaluate(window => {
    window.deck = window.CracktroDeck.deck();
    window.active = selector => window.document.querySelector(".slide.active " + selector);
    window.until = async check => {
      for (let i = 0; i < 160; i++) {
        const frame = window.active("iframe");
        if (frame && !frame.parentElement.inert && frame.contentWindow.town?.viewer && check(frame.contentWindow))
          return window.deck.state().steps;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw Error("Missing state: " + check);
    };
  });
  assert.deepEqual(await evaluate(async ({ active, deck, until }) => {
    await until(() => !!active(".rt-bar .rt-seg button:last-child"));
    active(".rt-bar .rt-seg button:last-child").click();
    deck.step(1); return until(() => active(".wp-check").textContent.includes("dev-1 · synthetic-42/"));
  }), [4, 5]);
  assert.deepEqual(await evaluate(({ deck, until, active }) => { deck.step(1); return until(() => active(".wp-check").textContent.includes("dev-7 · synthetic-42/")); }), [5, 5]);
  assert.deepEqual(await evaluate(({ deck, until, active }) => { deck.step(-1); return until(() => active(".wp-check").textContent.includes("dev-1 · synthetic-42/")); }), [4, 5]);
  await evaluate(({ deck, until, active }) => { deck.go("dev-priorities"); return until(() => active(".s-dp-rank button")); });
  assert.deepEqual(await evaluate(({ active, document, deck }) => {
    active(".s-dp-rank li:nth-child(2) button").click();
    const total = document.querySelectorAll(".slide.active .s-dp-rank button").length;
    const picked = deck.state().steps[0];
    deck.step(-1);
    return [picked, deck.state().steps[0], deck.state().steps[1] === total, active(".s-dp-rank button").ariaPressed];
  }), [2, 1, true, "true"]);
  assert.deepEqual(await evaluate(({ deck, until, active }) => { deck.go("auto-mixed"); return until(() => active(".rt-side .rt-primary:not(:disabled)")); }), [0, 1]);
  assert.deepEqual(await evaluate(({ deck, until }) => { deck.step(1); return until(w => w.RepoTown.query("town", "navigation").inspected === "patch"); }), [1, 1]);
  assert.equal(await evaluate(({ active }) => active(".rt-side .rt-primary").textContent), "File issue");
  assert.deepEqual(await evaluate(({ deck, until, active }) => {
    deck.go("ext-hud");
    active(".s-eh-steps button").click();
    return until(w => w.document.querySelector('[data-pick="failing-prs"]') && active(".s-eh-out").textContent.includes("Live badge"));
  }), [1, 3]);
  assert.deepEqual(await evaluate(({ deck, until }) => {
    deck.step(1);
    return until(w => w.document.querySelector('.ccity-pick:not([hidden]) [data-id="p12"]'));
  }), [2, 3]);
  assert.deepEqual(await evaluate(({ deck, until, active }) => {
    deck.step(1);
    return until(w => active(".s-eh-out").textContent.includes("Town confirms: 0 matches") &&
      !w.document.querySelector('[data-pick="failing-prs"]'));
  }), [3, 3]);
});

cityTest("Cracktro playbook examples select real editor states without saving a playbook", async ({ evaluate, send, waitForNavigation }) => {
  const url = await evaluate(({ location }) => location.origin + '/cracktro/index.html#dev-editing');
  const loaded = waitForNavigation();
  await send("Page.navigate", { url });
  await loaded;
  const expected = [/Choose a template/, /^my\.triage · Queries/, /Metrics/, /40% is not above 40%/,
    /^my\.triage · Rules(?![\s\S]*is not above)/, /weights must total 100/, /^town\.triage · Rules/, /team\.triage/];
  const states = await evaluate(async ({ CracktroDeck, document }, sources) => {
    const deck = CracktroDeck.deck();
    const feedback = () => document.querySelector(".s-de-live p").textContent;
    for (let i = 0; i < 150 && !feedback().includes("my.triage"); i++)
      await new Promise(resolve => setTimeout(resolve, 50));
    const viewer = document.querySelector(".slide.active iframe").contentWindow.town.viewer;
    const states = [];
    for (const [i, button] of document.querySelectorAll(".s-de-steps button").entries()) {
      if (!deck.step(1)) throw Error("Skipped " + button.textContent);
      // The slide applies each example asynchronously, so one frame is not always enough.
      for (let tries = 0; tries < 60 && !new RegExp(sources[i]).test(feedback()); tries++)
        await new Promise(resolve => setTimeout(resolve, 50));
      states.push(feedback());
    }
    return [states, viewer.world.playbooks.entries().length];
  }, expected.map(pattern => pattern.source));
  assert.equal(states[1], 0);
  assert.equal(states[0].length, expected.length);
  for (const [i, pattern] of expected.entries()) assert.match(states[0][i], pattern);
});

/**
 * @param {Parameters<Parameters<typeof cityTest>[1]>[0]} browser
 * @param {string} slide
 */
async function openInteractiveTownDeck({ evaluate, send, waitForNavigation }, slide) {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: `${base}/cracktro/index.html#${slide}` });
  await loaded;
  await evaluate(window => {
    window.deck = window.CracktroDeck.deck();
    window.framesOnSlide = () => [...window.document.querySelectorAll(".rt-frame iframe")];
    window.readyTowns = async count => {
      for (let i = 0; i < 150; i++) {
        const frames = window.framesOnSlide();
        if (frames.length === count && frames.every(f => !f.parentElement.inert && f.contentWindow.town?.viewer)) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      const frames = window.framesOnSlide().map(f => ({
        readyState: f.contentDocument?.readyState,
        viewer: !!f.contentWindow?.town?.viewer,
        parentInert: f.parentElement.inert,
      }));
      throw Error(`Expected ${count} ready towns on ${window.location.hash}; focus: ${window.document.activeElement?.className}; frames: ${JSON.stringify(frames)}`);
    };
  });
}

cityTest("interactive towns replay the same Monday checkpoint for each bot schedule", async browser => {
  const { evaluate, send } = browser;
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await openInteractiveTownDeck(browser, "com-monday-morning");
  const read = () => evaluate(async ({ document, deck }) => {
    const slide = document.querySelector(".slide.active");
    const frame = slide.querySelector("iframe");
    if (slide.querySelector(".schedule:disabled")) {
      await new Promise(resolve => frame.addEventListener("load", resolve, { once: true }));
    }
    await deck.whenSettled({ timeout: 10000 });
    const page = frame.contentDocument;
    return {
      time: page.querySelector("#time").textContent,
      mode: page.querySelector("#schedule").value,
      backlog: page.querySelector("#backlog").textContent,
      results: [...slide.querySelectorAll(".schedule output")].map(o => o.textContent),
    };
  });
  const key = async key => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code: key });
  };
  const start = await read();
  assert.match(start.time, /^Fri .* 16:00 UTC$/);
  await key("ArrowRight");
  const saturday = await read();
  assert.match(saturday.time, /^Sat .* 02:00 UTC$/);
  assert.notEqual(saturday.backlog, start.backlog);
  await key("ArrowRight");
  const modes = ["continuous", "window", "outside", "review-capacity"];
  const results = [];
  for (const [i, mode] of modes.entries()) {
    await evaluate(({ document }, n) => document.querySelectorAll(".slide.active .schedule")[n].click(), i);
    const monday = await read();
    assert.equal(monday.mode, mode);
    assert.match(monday.time, /^Mon .* 09:00 UTC$/);
    results.push(monday.backlog.split(" · ")[0]);
    assert.deepEqual(monday.results.slice(0, i + 1), results);
  }
  assert.ok(parseInt(results[0]) > parseInt(results[1]));
  await key("ArrowLeft");
  assert.equal((await read()).time, saturday.time);
  await evaluate(({ deck }) => deck.go("com-coordination-tax"));
  await evaluate(({ deck }) => deck.go("com-monday-morning"));
  assert.deepEqual(await read(), start);
  const capture = await evaluate(async ({ deck }) => {
    const { final, text, image } = await deck.capture("com-monday-morning", { width: 1280, height: 720 });
    return { final, text, hasImage: image?.startsWith("data:image/png") };
  });
  assert.equal(capture.final, "still");
  assert.ok(capture.hasImage);
  assert.doesNotMatch(capture.text, /Loading the weekend/);
  assert.match(capture.text, /Monday morning · 09:00 UTC/);
  assert.deepEqual(capture.text.match(/\d+ in review/g), results);
  assert.deepEqual(await read(), start);
}, null, 120000);

cityTest("interactive towns pause in reading view, hand back focus and dispose independently", async browser => {
  const { evaluate, send } = browser;
  await openInteractiveTownDeck(browser, "play-big");
  await evaluate(({ readyTowns }) => readyTowns(1));
  // Two size choices, then Cracktro nudges once before crossing the band.
  for (const hash of ["#play-big", "#play-big", "#play-big", "#band-world", "#world-guide"]) {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight" });
    assert.equal(await evaluate(({ location }) => location.hash), hash);
  }
  await evaluate(({ readyTowns }) => readyTowns(1));
  assert.ok(await evaluate(({ document, framesOnSlide }) => document.activeElement !== framesOnSlide()[0]));
  await evaluate(({ deck, readyTowns }) => { deck.go("world-people"); return readyTowns(1); });
  assert.deepEqual(await evaluate(window => {
    window.first = window.framesOnSlide()[0];
    window.viewer = window.first.contentWindow.town.viewer;
    window.more = window.first.closest(".rt-town").querySelector(".rt-tools > button");
    window.play = window.first.closest(".rt-town").querySelector(".rt-primary");
    return [window.first === window.document.activeElement, new URL(window.first.src).searchParams.has("practice"), window.first.contentWindow.errors];
  }), [false, true, []]);
  await evaluate(({ more, play }) => { more.click(); play.click(); });
  assert.ok(await evaluate(({ document, first }) => document.activeElement === first && first.contentDocument.activeElement.matches(".ccity-gl")));
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", modifiers: 8 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape" });
  assert.ok(await evaluate(({ document, more, first }) => document.activeElement === more && first.inert));
  const paused = await evaluate(({ deck, viewer }) => { deck.setView("reading"); return viewer.world.frame; });
  await evaluate(() => new Promise(resolve => setTimeout(resolve, 300)));
  assert.equal(await evaluate(({ viewer }) => viewer.world.frame), paused);
  assert.ok(await evaluate(async ({ deck, viewer, first }, paused) => {
    deck.setView("stage");
    for (let i = 0; i < 60 && viewer.world.frame === paused; i++) await new Promise(requestAnimationFrame);
    return first.contentWindow.town.viewer === viewer && viewer.world.frame > paused && first.inert;
  }, paused));
  await evaluate(({ deck, readyTowns }) => { deck.go("com-ab"); return readyTowns(2); });
  assert.deepEqual(await evaluate(window => {
    window.pair = window.framesOnSlide();
    window.originals = window.pair.map(f => f.contentWindow.town);
    return [window.first.isConnected, window.viewer.el.isConnected, ...window.pair.map(f => f.contentWindow.errors)];
  }), [false, false, [], []]);
  assert.deepEqual(await evaluate(({ pair }) => pair.map(f => {
    const panel = f.closest(".rt-town"), name = panel.querySelector(".rt-name");
    return [name.offsetHeight > 0 && name.textContent, panel.querySelector(".rt-bar").offsetHeight];
  })), [["A · 1 required review", 0], ["B · 2 required reviews", 0]]);
  await evaluate(({ pair, readyTowns }) => {
    pair[0].closest(".rt-town").querySelector(".rt-tools > button").click();
    pair[0].closest(".rt-town").querySelector('[aria-label^="Reset"]').click(); return readyTowns(2);
  });
  assert.ok(await evaluate(({ pair, originals, framesOnSlide }) => !pair[0].isConnected && !originals[0].el.isConnected &&
    pair[1].contentWindow.town === originals[1] && framesOnSlide()[0].src === pair[0].src));
});

// These additional iframe mounts can exhaust the lifecycle test's timeout on CI.
cityTest("interactive towns mount on stage and support keyboard controls, variants and slide options", async browser => {
  const { evaluate, send } = browser;
  await openInteractiveTownDeck(browser, "band-world");
  await evaluate(({ deck }) => { deck.go("play-loop"); deck.setView("reading"); return new Promise(resolve => setTimeout(resolve, 500)); });
  assert.equal(await evaluate(({ framesOnSlide }) => framesOnSlide().length), 0);
  await evaluate(({ deck, readyTowns }) => { deck.setView("stage"); return readyTowns(1); });
  assert.ok(await evaluate(window => {
    window.oldFrame = window.framesOnSlide()[0];
    window.panel = window.oldFrame.closest(".rt-town");
    window.toggle = window.panel.querySelector(".rt-tools > button");
    window.toggle.focus();
    return !window.panel.querySelector(".rt-bar").offsetHeight && window.oldFrame.offsetHeight === window.panel.clientHeight;
  }));
  const expand = async () => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    assert.ok(await evaluate(({ panel }) => panel.querySelector(".rt-bar").offsetHeight > 0));
  };
  await expand();
  await evaluate(({ panel }) => panel.querySelector(".rt-primary").click());
  assert.ok(await evaluate(({ document, oldFrame }) => document.activeElement === oldFrame && !oldFrame.inert));
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", modifiers: 8 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape" });
  assert.ok(await evaluate(({ document, toggle, oldFrame }) => document.activeElement === toggle && oldFrame.inert));
  await expand();
  await evaluate(({ panel, readyTowns }) => { panel.querySelector('.rt-seg [aria-pressed="false"]').click(); return readyTowns(1); });
  assert.ok(await evaluate(({ oldFrame, framesOnSlide }) => !oldFrame.isConnected && framesOnSlide()[0].src !== oldFrame.src &&
    framesOnSlide()[0].src === framesOnSlide()[0].closest(".rt-town").querySelector("a.rt-btn").href));
  await evaluate(async ({ deck, readyTowns, document }) => {
    deck.go("ext-hud");
    await readyTowns(1);
    const more = document.querySelector(".slide.active .rt-side details");
    const opened = new Promise(resolve => more.addEventListener("toggle", resolve, { once: true }));
    more.querySelector("summary").click();
    await opened;
    more.querySelector('[aria-label*="hud.widgets"]').click();
    await readyTowns(1);
  });
  assert.ok(await evaluate(({ framesOnSlide }) => framesOnSlide()[0].contentDocument.querySelector('.ccity-bar [title="Show or hide the Map"]')?.offsetHeight > 0));
  await evaluate(({ deck, readyTowns }) => { deck.go("auto-factory"); return readyTowns(1); });
  assert.ok(await evaluate(({ framesOnSlide }) => {
    const v = framesOnSlide()[0].contentWindow.town.viewer;
    const before = v.camera();
    const { camera } = v.fitEntities(["checks", "review", "search"]);
    return ["x", "z", "zoom"].every(key => Math.abs(camera[key] - before[key]) < 1e-6);
  }), "The two factories and their shared pull request should already be framed");
});

cityTest("interactive towns on the review-quality slide merge matched work after two real workflow comments", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#review-quality" });
  await loaded;
  const result = await evaluate(async window => {
    const until = async (check, ms = 45000) => {
      for (const end = Date.now() + ms; !check();) {
        if (Date.now() > end) throw Error("Timed out: " + check);
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    };
    const worlds = () => [...window.document.querySelectorAll(".rt-frame iframe")].map(f => f.contentWindow.town?.viewer?.world);
    await until(() => worlds().length === 2 && worlds().every(Boolean));
    const [a, b] = worlds(), log = [];
    b.on("workflow:delivered", e => log.push({ type: "delivered", target: e.target, agent: e.agent, output: e.output }));
    b.on("pull:merged", e => log.push({ type: "merged", id: e.id }));
    a.on("workflow:delivered", () => log.push({ type: "a-delivered" }));
    const merged = world => world.model.entities.filter(e => e.kind === "pull" && e.state === "merged").length;
    await until(() => merged(a) >= 3 && log.filter(e => e.type === "merged").length >= 3);
    const issues = world => world.model.entities.filter(e => e.kind === "issue").map(e => e.label).slice(0, 6);
    return {
      matched: JSON.stringify(issues(a)) === JSON.stringify(issues(b)) && issues(a).length === 6,
      reviewers: log.filter(e => e.type === "merged").map(m => {
        const before = log.slice(0, log.indexOf(m)).filter(e => e.type === "delivered" && e.target === m.id);
        return [...new Set(before.map(e => e.agent))].sort().join(",") + "/" + [...new Set(before.map(e => e.output))].join(",");
      }),
      a: log.filter(e => e.type === "a-delivered").length,
    };
  });
  assert.ok(result.matched);
  assert.equal(result.a, 0);
  for (const r of result.reviewers) assert.equal(r, "code-review,tests-review/create-pull-request-review-comment");
});

cityTest("interactive towns show the full-size Craft inventory without scrolling on the workflow slide", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#auto-craft" });
  await loaded;
  const result = await evaluate(async ({ document }) => {
    const slide = document.querySelector(".s-auto-craft");
    const town = () => slide.querySelector("iframe")?.contentWindow;
    const build = () => town()?.document.querySelector('.ccity-build:not([hidden]) [data-kind="agent"]');
    for (let i = 0; i < 150 && !build(); i++) await new Promise(resolve => setTimeout(resolve, 50));
    slide.querySelector(".rt-primary").click();
    build().click();
    const table = town().document.querySelector('[data-table="agent"]');
    const panel = table.querySelector('[role="tabpanel"]:not([hidden])');
    const fits = () => table.scrollHeight === table.clientHeight && table.scrollWidth === table.clientWidth;
    const blocks = [...panel.querySelectorAll("[data-inv]")];
    const bounds = table.getBoundingClientRect();
    const visible = blocks.filter(block => {
      const { top, bottom, left, right, width, height } = block.getBoundingClientRect();
      const fullSize = block.closest(".ccity-wf-named") ? width >= 236 && height >= 36 : width >= 43 && height >= 43;
      return fullSize && top >= bounds.top && bottom <= bounds.bottom && left >= bounds.left && right <= bounds.right;
    }).length;
    panel.querySelector('[data-inv="do:github"]').dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    return { visible, placed: !!panel.querySelector('.ccity-wf-grid [data-block="do:github"]'), fits: fits() };
  });
  assert.deepEqual(result, { visible: 45, placed: true, fits: true });
});

cityTest("interactive towns on the recipes slide use slide controls outside the frame", async ({ evaluate, send, waitForNavigation }) => {
  const base = await evaluate(({ location }) => location.origin);
  const loaded = waitForNavigation();
  await send("Page.navigate", { url: base + "/cracktro/index.html#com-recipes" });
  await loaded;
  await evaluate(window => {
    window.slide = window.document.querySelector(".s-com-recipes");
    window.controls = window.slide.querySelector(".rt-town-stage > .rt-slide-controls");
    window.frame = () => window.slide.querySelector(".rt-frame iframe");
    window.ready = async () => {
      for (let i = 0; i < 150; i++) {
        const f = window.frame();
        if (f?.contentWindow.town?.viewer && !f.parentElement.inert) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw Error("Recipes town did not mount");
    };
    return window.ready();
  });
  assert.ok(await evaluate(({ frame, controls, slide }) => !frame().closest(".rt-town").querySelector(".rt-bar, .rt-tools, .rt-hint") &&
    frame().offsetHeight === frame().closest(".rt-town").clientHeight &&
    controls.getBoundingClientRect().bottom < frame().getBoundingClientRect().top &&
    slide.querySelector(".rt-side").scrollHeight <= slide.querySelector(".rt-side").clientHeight));
  assert.deepEqual(await evaluate(({ controls }) => [...controls.querySelectorAll("button, a")].map(b => b.textContent.trim())),
    ["Repos 1–8", "Repos 9–16", "Repos 17–20", "Review rush"]);
  assert.ok(await evaluate(window => {
    window.original = window.frame();
    window.rush = [...window.controls.querySelectorAll("button")].find(b => b.textContent === "Review rush");
    window.rush.click();
    return window.ready().then(() => !window.original.isConnected && window.frame().src !== window.original.src && window.rush.ariaPressed === "true");
  }));
  const tabIntoTown = async () => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab" });
    assert.ok(await evaluate(({ document, frame }) => document.activeElement === frame()));
  };
  await evaluate(({ rush }) => rush.focus());
  await tabIntoTown();
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", modifiers: 8 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape" });
  assert.ok(await evaluate(({ document, rush }) => document.activeElement === rush));
  await tabIntoTown();
});

cityTest("practice links start a fresh lesson independently of saved campaign progress", async ({ evaluate, navigate }) => {
  await navigate("?practice&level=poem-workflow");
  assert.deepEqual(await evaluate(({ document }) => {
    const levels = document.querySelector("#levels");
    return [location.hash, new URLSearchParams(location.search).has("practice"), new URLSearchParams(location.search).has("level"),
      document.querySelector("main").inert, levels.querySelectorAll(".complete").length,
      levels.querySelector("[aria-current]").textContent, levels.querySelector("a").hash,
      document.querySelector("#creative").search, localStorage.getItem("repotown-level:pages-action")];
  }), ["#level=poem-workflow", true, false, false, 2, "3. Add an Agentic Workflow0/1", "#level=poem-generator&theme=night", "?creative&practice", null]);
  await evaluate(() => localStorage.setItem("repotown-level:poem-generator", "1"));
  await navigate("?practice&level=poem-generator");
  assert.equal(await evaluate(({ document }) => document.querySelectorAll("#levels [aria-disabled]").length), 7);
});

cityTest("campaign navigation changes towns without reloading and supports browser history", async ({ evaluate, navigate, send, waitForNavigation }) => {
  await navigate("?practice&level=poem-generator&cityTime&theme=daylight");
  await evaluate(installLessonControls);
  assert.deepEqual(await evaluate(async window => {
    const { RepoTown, document, lessonControls: { fileTask, openPR, approve, openBuilding } } = window;
    window.pageMarker = {};
    window.firstTown = window.town;
    RepoTown.advanceTime("town", { wall: 4.2 });
    fileTask();
    RepoTown.advanceTime("town", { game: 30 });
    await openPR();
    approve();
    RepoTown.advanceTime("town", { game: 20 });
    openBuilding("branch");
    for (let i = 0; i < 100 && !document.querySelector("#mona .mona-next:not([hidden])"); i++) {
      RepoTown.advanceTime("town", { game: 0.1 });
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    window.town.viewer.closeInspector();
    const changed = new Promise(resolve => addEventListener("hashchange", resolve, { once: true }));
    window.document.querySelector("#mona .mona-next").click();
    await changed;
    return [!!window.pageMarker, window.firstTown !== window.town, window.firstTown.el.isConnected,
      window.location.hash, window.town.viewer.world.model.name, window.document.querySelector("#levels [aria-current]").textContent,
      window.document.documentElement.dataset.scheme, localStorage.getItem("repotown-level:poem-generator")];
  }), [true, true, false, "#level=pages-action&theme=daylight", "octo/three-in-a-row", "2. Add an Action for Pages0/1", "light", null]);
  assert.deepEqual(await evaluate(async window => {
    const changed = new Promise(resolve => addEventListener("hashchange", resolve, { once: true }));
    window.history.back();
    await changed;
    return [!!window.pageMarker, window.location.hash, window.document.querySelector("#levels [aria-current]").textContent];
  }), [true, "#level=poem-generator", "1. Draw a paddleComplete · 1/1"]);
  assert.deepEqual(await evaluate(async window => {
    const changed = new Promise(resolve => addEventListener("hashchange", resolve, { once: true }));
    window.history.forward();
    await changed;
    return [!!window.pageMarker, window.location.hash, window.document.querySelector("#levels [aria-current]").textContent];
  }), [true, "#level=pages-action&theme=daylight", "2. Add an Action for Pages0/1"]);
  const loaded = waitForNavigation();
  await send("Page.reload");
  await loaded;
  assert.deepEqual(await evaluate(({ document }) => [
    document.querySelector("#levels [aria-current]").textContent,
    document.documentElement.dataset.scheme, localStorage.getItem("repotown-level:poem-generator")
  ]), ["2. Add an Action for Pages0/1", "light", null]);
});

cityTest("a local tutorial reload updates an open task and diagnostics without restarting the attempt", async ({ evaluate, navigate, send, waitForNavigation }) => {
  const origin = await evaluate(({ location }) => location.origin);
  const reload = mode => fetch(`${origin}/.repotown/tutorial`, { method: "POST", headers: { "X-RepoTown-Reload": mode } });
  assert.equal((await reload("copy")).status, 409, "the demo is not a tutorial");
  await navigate("?cityTime");
  await evaluate(({ location }) => new Promise(resolve => {
    addEventListener("hashchange", resolve, { once: true });
    location.hash = "level=poem-generator&theme=night";
  }));
  await evaluate(async window => {
    const { town, RepoTown } = window;
    await town.viewer.ui.ready;
    RepoTown.advanceTime("town", { wall: 3 });
    window.originalTown = town;
    // Simulate a new build without writing to the shared public tree.
    const get = window.fetch;
    window.fetch = async (...args) => {
      const response = await get(...args);
      if (!response.url.endsWith("/levels.contributes.json")) return response;
      window.fetch = get;
      const catalog = await response.json();
      Object.assign(catalog.contributes[0].level, { goal: "Preview the paddle", brief: "Check the bottom edge." });
      return Response.json(catalog);
    };
  });
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "b", code: "KeyB", windowsVirtualKeyCode: 66 });
  const [before, originalBrief] = await evaluate(({ document, RepoTown }) => {
    const body = document.querySelector(".ccity-is-body");
    body.value = "Keep my unsaved instructions";
    body.dispatchEvent(new Event("input", { bubbles: true }));
    return [RepoTown.query("town", "level").attempt, document.querySelector("#menu p").textContent];
  });
  assert.equal(before.step, "task");
  const response = await reload("copy");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { notified: 1 });
  assert.deepEqual(await evaluate(async ({ RepoTown, document, town, originalTown }) => {
    for (let i = 0; i < 120 && RepoTown.query("town", "level").goal !== "Preview the paddle"; i++)
      await new Promise(requestAnimationFrame);
    const detail = RepoTown.query("town", "level");
    return [town === originalTown, detail.attempt, detail.level.brief, document.querySelector("#mona .mona-heading").textContent,
      document.querySelector("#menu p").textContent, document.querySelector(".ccity-is:not([hidden]) .ccity-is-body").value];
  }), [true, before, "Check the bottom edge.", "Preview the paddle", "Check the bottom edge.", "Keep my unsaved instructions"]);
  await evaluate(installLessonControls);
  assert.equal(await evaluate(({ document, lessonControls: { permit, click } }) => {
    click('[data-control="issue.cancel"]', permit);
    click("#mona .mona-more");
    return document.querySelector('#mona[data-state="expanded"] .mona-heading').textContent;
  }), "Preview the paddle");
  assert.equal((await reload("copy")).status, 200);
  assert.deepEqual(await evaluate(async ({ town, originalTown, lessonControls: { mona, said } }, originalBrief) => {
    const heading = mona.querySelector(".mona-heading");
    for (let i = 0; i < 120 && heading.textContent !== "Draw a paddle"; i++)
      await new Promise(requestAnimationFrame);
    // Mona re-reads the reloaded instructions in the open bubble.
    return [mona.dataset.state, heading.textContent, said().includes(originalBrief), town === originalTown];
  }, originalBrief), ["expanded", "Draw a paddle", true, true]);
  const loaded = waitForNavigation();
  assert.equal((await reload("page")).status, 200);
  await loaded;
  assert.deepEqual(await evaluate(({ location, originalTown, RepoTown }) => [location.hash, typeof originalTown, RepoTown.query("town", "level").goal]),
    ["#level=poem-generator&theme=night", "undefined", "Draw a paddle"]);
}, () => ({}));

cityTest("the level picker enters a lesson and returns to the picker without reloading", async ({ evaluate, navigate }) => {
  await navigate();
  assert.deepEqual(await evaluate(async window => {
    window.pageMarker = {};
    const changed = new Promise(resolve => addEventListener("hashchange", resolve, { once: true }));
    window.document.querySelector("#levels a").click();
    await changed;
    return [!!window.pageMarker, window.location.hash, window.document.querySelector("#menu").open,
      window.document.querySelector("main").inert, window.document.querySelector("#levels [aria-current]").textContent];
  }), [true, "#level=poem-generator&theme=night", false, false, "1. Draw a paddle0/1"]);
  assert.deepEqual(await evaluate(async window => {
    const changed = new Promise(resolve => addEventListener("hashchange", resolve, { once: true }));
    window.history.back();
    await changed;
    return [!!window.pageMarker, window.location.hash, window.document.querySelector("#menu").open, window.document.querySelector("main").inert];
  }), [true, "", true, true]);
});

cityTest("Storm Season shows both goals and updates uptime during the round", async ({ evaluate, navigate }) => {
  await navigate("?cityTime&level=storm-season");
  const progress = await evaluate(async ({ town, RepoTown, document }) => {
    const read = () => document.querySelector(".mona-progress").textContent;
    const initial = read();
    await town.viewer.ui.ready;
    for (let i = 0; i < 12 && read() === initial; i++) {
      RepoTown.advanceTime("town", { game: 12 });
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return { initial, current: read() };
  });
  assert.match(progress.initial, /Features shipped: 0 \/ 32 · Uptime %: 100 \/ 97\.5/);
  assert.match(progress.current, /Day 1 of 30 · Features shipped: 0 \/ 32 · Uptime %: (?!100(?:\.0)? \/ 97\.5)\d+(?:\.\d+)? \/ 97\.5/);
  const guide = await evaluate(async ({ document, RepoTown }) => {
    const mona = document.querySelector("#mona");
    mona.querySelector(".mona-more").click();
    const heading = () => mona.querySelector(".mona-heading").textContent;
    const start = heading();
    for (let i = 0; i < 12 && heading() === start; i++) {
      RepoTown.advanceTime("town", { game: 12 });
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    mona.querySelector(".mona-log").click();
    return { start, current: heading(), lines: [...mona.querySelectorAll(".mona-sr")].map(line => line.textContent) };
  });
  assert.notEqual(guide.current, guide.start);
  assert.equal(guide.lines.filter(line => line.includes("Open the airport")).length, 1);
  assert.ok(!guide.lines.some(line => line.includes(guide.start)));
});

cityTest("Challenge results highlight victory and records, and keep defeat goals and actions accessible", async ({
  evaluate, navigate, send, waitForNavigation,
}) => {
  const finish = win => evaluate(async ({ town, RepoTown, document }, win) => {
    await town.viewer.ui.ready;
    if (win) town.viewer.world.emit("economy:value", { id: "fixture", value: 128 });
    RepoTown.advanceTime("town", { game: 601 });
    const dialog = document.querySelector("#challenge-results");
    const read = selector => dialog.querySelector(selector).textContent;
    return {
      outcome: dialog.dataset.outcome, open: dialog.matches(":modal"),
      name: dialog.getAttribute("aria-labelledby").split(" ").map(id => document.getElementById(id).textContent).join(" "),
      score: read(".result-score"), target: read("[data-target]"), best: read("[data-best]"),
      record: dialog.querySelector(".result-record").checkVisibility() ? read(".result-record") : null,
      statsVisible: dialog.querySelector("[data-stats]").checkVisibility(),
      notesVisible: dialog.querySelector("[data-notes] summary").checkVisibility(),
      goalsVisible: dialog.querySelector("[data-goals]").checkVisibility(),
      missed: [...dialog.querySelectorAll("[data-goals] .result-note")].map(note => note.textContent),
      stats: [...dialog.querySelectorAll("[data-stats] dt")].map(term => term.textContent),
      focus: document.activeElement.textContent, animation: getComputedStyle(dialog.querySelector(".result-emblem")).animationName,
      fits: dialog.clientWidth === dialog.scrollWidth && dialog.getBoundingClientRect().width < innerWidth,
      replayVisible: dialog.querySelector("[data-replay]").getBoundingClientRect().bottom < innerHeight,
    };
  }, win);

  await navigate("?cityTime&level=factory-tycoon");
  const victory = await finish(true);
  assert.deepEqual(victory, {
    outcome: "win", open: true, name: "Factory Tycoon results Victory",
    score: "128", target: "Target: 100", best: "128", record: "New personal best",
    goalsVisible: false, statsVisible: false, notesVisible: false, missed: [],
    stats: ["AI Credits spent", "Value per credit", "Failed runs", "Stalled days", "Budget exhausted"],
    focus: "Close", animation: "none", fits: true, replayVisible: true,
  });
  const previous = () => send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, modifiers: 8 });
  await previous();
  assert.equal(await evaluate(({ document }) => document.activeElement.textContent), "Scorecard");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  assert.ok(await evaluate(({ document }) => document.querySelector("#challenge-results [data-stats]").checkVisibility()));
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate(({ document }) => document.querySelector("#challenge-results").open), false);
  assert.ok(await evaluate(({ document }) => {
    document.querySelector(".level").click();
    const dialog = document.querySelector("#challenge-results");
    return dialog.open && !dialog.querySelector("details").open && dialog.querySelector(".result-content").scrollTop === 0;
  }));

  await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 568, deviceScaleFactor: 1, mobile: false });
  await navigate("?cityTime&level=greenfield&theme=daylight");
  const defeat = await finish(false);
  assert.deepEqual(defeat, {
    outcome: "loss", open: true, name: "Build and ship a TownByte game results Defeat",
    score: "0", target: "Target: 3", best: "None yet", record: null,
    goalsVisible: true, statsVisible: true, notesVisible: false,
    missed: Array(5).fill("Constraint not met"),
    stats: ["Days to release", "Credits per merged PR", "Skyline", "Uptime", "Visitor stars"],
    focus: "Close", animation: "none", fits: true, replayVisible: true,
  });
  const { nodes } = await send("Accessibility.getFullAXTree");
  const modal = nodes.find(node => !node.ignored && node.role?.value === "dialog" &&
    /Build and ship a TownByte game results Defeat/i.test(node.name?.value));
  assert.equal(modal?.description?.value, "Challenge ended without reaching every goal.");
  await previous();
  await previous();
  assert.equal(await evaluate(({ document }) => document.activeElement.className), "result-content");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "End", code: "End", windowsVirtualKeyCode: 35 });
  assert.ok(await evaluate(async ({ document }) => {
    const content = document.querySelector(".result-content");
    for (let i = 0; i < 30 && content.scrollTop === 0; i++) await new Promise(requestAnimationFrame);
    return content.scrollTop > 0;
  }), "the scorecard scrolls by keyboard");
  const reloaded = waitForNavigation();
  await evaluate(({ document }) => document.querySelector("#challenge-results [data-replay]").click());
  await reloaded;
  assert.equal(await evaluate(({ document }) => document.querySelector("#challenge-results").open), false);
});

cityTest("Factory Tycoon builds and scores a workflow through its month-end results", async ({ evaluate, navigate }) => {
  await navigate("?cityTime&level=factory-tycoon&theme=daylight");
  const attempt = await evaluate(async ({ town, RepoTown, document }) => {
    const v = town.viewer, w = v.world;
    await v.ui.ready;
    if (!v.buildMenu({ x: -2.5, z: -0.5 })) throw new Error("No build menu on the factory lot");
    v.el.querySelector('.ccity-build [data-kind="agent"]').click();
    const factory = w.model.entities.find(e => e.kind === "agent");
    const table = v.el.querySelector('[data-table="agent"]');
    const choose = block => table.querySelector(`[data-inv="${block}"]`)
      .dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true, detail: 1 }));
    choose("on:issues");
    table.querySelector('[data-tab="engine"]').click();
    choose("engine:copilot");
    table.querySelector('[data-tab="settings"]').click();
    for (const [name, credit] of [["max-ai-credits", 20], ["max-daily-ai-credits", 12]]) {
      const field = table.querySelector(`input[aria-label^="${name}:"]`);
      field.value = String(credit);
      field.dispatchEvent(new Event("change"));
    }
    const { engine, workflow } = w.model.byId.get(factory.id);
    v.closeEditor();
    await v.ui.ready;
    const credits = v.el.querySelector('.ccity-stats [data-counter-icon="aic"]');
    const afterBuild = credits?.checkVisibility() ? credits.getAttribute("aria-label") : null;
    v.newIssue();
    const title = v.el.querySelector(".ccity-is-name");
    title.value = "Share workshop feedback";
    title.dispatchEvent(new Event("input"));
    v.el.querySelector(".ccity-is-file").click();
    RepoTown.advanceTime("town", { game: 601 });
    await v.ui.ready;
    const dialog = document.querySelector("#challenge-results");
    const first = { engine, trigger: workflow.on, maxAic: workflow.maxAic, maxDailyAic: workflow.maxDailyAic,
      month: w.economy().month, score: w.economy().value, open: dialog.open, text: dialog.innerText,
      afterBuild, afterRun: credits?.getAttribute("aria-label"), wallet: w.economy().wallet };
    dialog.querySelector('form button').click();
    document.querySelector(".level").click();
    return { ...first, reopened: dialog.open };
  });
  assert.deepEqual([attempt.engine, attempt.trigger, attempt.maxAic, attempt.maxDailyAic], ["copilot", "issues", 20, 12]);
  assert.equal(attempt.month, 1);
  assert.ok(attempt.score > 0);
  assert.match(attempt.afterBuild, /1990\/2000/);
  assert.ok(attempt.wallet < 1990);
  assert.match(attempt.afterRun, new RegExp(`${Math.floor(attempt.wallet)}/2000`));
  assert.equal(attempt.open, true);
  assert.equal(attempt.reopened, true);
  assert.match(attempt.text, /Factory Tycoon results[\s\S]*Personal best[\s\S]*Value per credit[\s\S]*Failed runs[\s\S]*Stalled days/i);
});

cityTest("campaign mastery persists locally while practice, replay and synthetic clocks stay isolated", async ({ evaluate, navigate }) => {
  const url = "?level=orchestrator";
  await navigate(url);
  const saved = await evaluate(async ({ town, localStorage }) => {
    await town.viewer.ui.ready;
    town.viewer.world.editIssue("welcome", { labels: ["documentation"] }, "You");
    for (let n = 0; n < 100 && !localStorage.getItem("repotown:mastery"); n++)
      await new Promise(resolve => requestAnimationFrame(resolve));
    return localStorage.getItem("repotown:mastery");
  });
  assert.equal(JSON.parse(saved).evidence[0].target, "welcome");
  for (const flag of ["practice", "cityTime", "replay"]) {
    await navigate(`${url}&${flag}`);
    const result = await evaluate(async ({ town, document, localStorage }) => {
      const { viewer } = town;
      await viewer.ui.ready;
      viewer.world.editIssue("welcome", { labels: ["bug"] }, "You");
      viewer.world.step();
      return [document.querySelector("#mastery").hidden, localStorage.getItem("repotown:mastery")];
    });
    assert.deepEqual(result, [true, saved]);
  }
  await navigate(url);
  const view = await evaluate(async ({ town, document }) => {
    await town.viewer.ui.ready;
    document.querySelector(".clover-toggle").click();
    const input = document.querySelector(".clover-line input");
    input.value = "/mastery profile community-management";
    input.form.requestSubmit();
    const panel = document.querySelector("#mastery");
    panel.open = true;
    await new Promise(resolve => panel.addEventListener("toggle", resolve, { once: true }));
    return { hidden: panel.hidden, profile: panel.querySelector("pre").textContent, chat: document.querySelector(".clover-log").innerText };
  });
  assert.equal(view.hidden, false);
  for (const text of [view.profile, view.chat]) assert.match(text, /execution: Independent/);
});

cityTest("From Contributor to Orchestrator runs from issue triage to autonomous delivery through player controls", async ({ evaluate, navigate }) => {
  await navigate("?cityTime&level=orchestrator&theme=daylight");
  const result = await evaluate(async ({ town, document, RepoTown }) => {
    const v = town.viewer;
    await v.ui.ready;
    const click = selector => {
      const button = document.querySelector(selector);
      if (!button?.checkVisibility() || button.disabled) throw new Error(`Unavailable: ${selector}`);
      button.click();
    };
    const choose = (kind, key) => v.el.querySelector(`[data-table="${kind}"] [data-inv="${key}"]`)
      .dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true, detail: 1 }));
    const advance = game => RepoTown.advanceTime("town", { game });
    v.editIssue("welcome");
    [...document.querySelectorAll(".ccity-is button")].find(b => b.textContent === "documentation").click();
    click('[data-control="issue.submit"]');
    v.inspect("guide-fix");
    for (const id of ["reviewChanges", "approve", "submit", "merge"]) click(`[data-control="pull.${id}"]`);
    v.closeInspector();
    advance(1);
    for (const [person, rule] of [["pip", "review"], ["patch", "review"], ["beacon", "repair"], ["howl", "repair"]]) {
      v.editPlaybooks(person);
      choose("person", `playbook:town.${rule}`);
      click('[data-control="playbooks.apply"]');
      v.closeEditor();
    }
    for (const kind of ["agent", "run"]) {
      v.buildMenu();
      click(`.ccity-build [data-kind="${kind}"]`);
      if (kind === "agent") {
        choose(kind, "on:issues");
        choose(kind, "out:add-labels");
        choose(kind, "out:add-comment");
      }
      v.closeEditor();
    }
    advance(100);
    click(".clover-toggle");
    const input = document.querySelector(".clover-line input");
    input.value = "/mastery";
    input.form.requestSubmit();
    const mentor = document.querySelector(".clover-log").innerText;
    click(".clover-toggle");
    v.editWorkflow(v.world.model.entities.find(e => e.kind === "agent").id);
    choose("agent", "out:add-comment");
    v.closeEditor();
    advance(180);
    const dialog = document.querySelector("#challenge-results");
    dialog.querySelector("[data-scorecard] summary").click();
    return { mentor, open: dialog.open, text: dialog.innerText, errors: v.world.errors };
  });
  assert.deepEqual(result.errors, []);
  assert.match(result.mentor, /Earned · Reviewer/);
  assert.match(result.mentor, /New request: reply to contributors/);
  assert.ok(result.open);
  assert.match(result.text, /Victory[\s\S]*Hands-off deliveries[\s\S]*AI Credits spent/i);
});

async function campaignDashboardText({ document, performance }, panelId) {
  const deadline = performance.now() + 4000;
  const dock = document.querySelector(".ccity-dashboard");
  const status = dock.querySelector(':scope > [role="status"]');
  for (;;) {
    if (dock.open) {
      const panel = dock.querySelector(`[data-panel="${panelId}"]`);
      const error = panel?.querySelector('[role="alert"]');
      if (error) throw new Error(`Study Results ${panelId} failed: ${error.textContent}`);
      if (panel?.querySelector("tbody")) return panel.innerText;
      if (status.textContent && status.textContent !== "Loading dashboard…") {
        throw new Error(`Study Results ${panelId} did not render: ${panel?.innerText || status.textContent}`);
      }
    }
    if (performance.now() >= deadline) {
      throw new Error(`Timed out waiting for Study Results ${panelId}: ${dock.open ? status.textContent : "dashboard did not open"}`);
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

cityTest("The Growing Organization explains consent, publishes next day and charts pressure in Clover", async ({ evaluate, navigate }) => {
  await navigate("?cityTime&level=growing-organization&theme=daylight");
  const result = await evaluate(async ({ town, document, RepoTown }) => {
    const v = town.viewer;
    await v.ui.ready;
    document.querySelector(".clover-toggle").click();
    const input = document.querySelector(".clover-line input");
    const send = text => {
      input.value = text;
      input.form.requestSubmit();
    };
    send("/difficulty custom 40 delegation");
    RepoTown.advanceTime("town", { game: 20 });
    send("/director");
    send("/contracts");
    send("/contracts accept");
    const before = v.world.model.byId.has("offer-3-0");
    RepoTown.advanceTime("town", { game: 20 });
    send("/contracts");
    send("/director explain");
    const click = HTMLAnchorElement.prototype.click;
    const download = { name: "", href: "" };
    HTMLAnchorElement.prototype.click = function () {
      download.name = this.download;
      download.href = this.href;
    };
    try { send("/director export"); }
    finally { HTMLAnchorElement.prototype.click = click; }
    const trace = await (await fetch(download.href)).json();
    const chat = document.querySelector(".clover-log").innerText;
    send("/director dashboard");
    return { before, after: v.world.model.byId.has("offer-3-0"), chat, errors: v.world.errors,
      name: download.name, receipt: trace.decisions[1].receipt.status, issues: trace.contracts[0].issues };
  });
  const dashboard = await evaluate(campaignDashboardText, "means");
  assert.deepEqual(result.errors, []);
  assert.equal(result.before, false);
  assert.equal(result.after, true);
  assert.equal(result.name, "repotown-director.json");
  assert.equal(result.receipt, "published");
  assert.deepEqual(result.issues, ["offer-3-0"]);
  assert.match(result.chat, /Readiness/);
  assert.match(result.chat, /custom · 40% delegation[\s\S]*pressure[\s\S]*overwhelmed maintainer[\s\S]*offer-3-0/);
  assert.match(dashboard, /pressure/i);
});

cityTest("The Automation Dividend exposes the missed delivery and its history before a player recovery", async ({ evaluate, navigate }) => {
  await navigate("?cityTime&level=automation-dividend&theme=daylight");
  const mentor = await evaluate(async ({ town, document, RepoTown }) => {
    const v = town.viewer;
    await v.ui.ready;
    const click = selector => document.querySelector(selector).click();
    const choose = (kind, key) => v.el.querySelector(`[data-table="${kind}"] [data-inv="${key}"]`)
      .dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true, detail: 1 }));
    for (const [person, rule] of [["patch", "review"], ["beacon", "repair"], ["howl", "repair"]]) {
      v.editPlaybooks(person);
      choose("person", `playbook:town.${rule}`);
      click('[data-control="playbooks.apply"]');
      v.closeEditor();
    }
    v.buildMenu();
    click('.ccity-build [data-kind="run"]');
    v.closeEditor();
    v.editWorkflow("intake");
    choose("agent", "out:add-comment");
    v.closeEditor();
    RepoTown.advanceTime("town", { game: 88 });
    click(".clover-toggle");
    const input = document.querySelector(".clover-line input");
    for (const command of ["organization", "dashboard"]) {
      input.value = `/mastery ${command}`;
      input.form.requestSubmit();
    }
    return document.querySelector(".clover-log").innerText;
  });
  const history = await evaluate(campaignDashboardText, "trials");
  const result = await evaluate(({ town, document, RepoTown }) => {
    const v = town.viewer;
    const click = selector => document.querySelector(selector).click();
    document.querySelector(".ccity-dashboard").close();
    click(".clover-toggle");
    v.editIssue("request-4");
    [...document.querySelectorAll(".ccity-is button")].find(b => b.textContent === "enhancement").click();
    click('[data-control="issue.submit"]');
    v.closeInspector();
    RepoTown.advanceTime("town", { game: 193 });
    const dialog = document.querySelector("#challenge-results");
    const summary = dialog.innerText;
    click("#challenge-results [data-scorecard] summary");
    const scorecard = dialog.innerText;
    click("#challenge-results [data-notes] summary");
    return { summary, scorecard, result: dialog.innerText, errors: v.world.errors };
  });
  assert.deepEqual(result.errors, []);
  assert.match(mentor, /request-4: needs a label/);
  assert.match(history, /End of day 4[\s\S]*Now/);
  assert.match(result.summary, /Victory[\s\S]*All 3 goals met[\s\S]*New personal best[\s\S]*Scorecard[\s\S]*Run notes/);
  assert.doesNotMatch(result.summary, /AI Credits in reserve|Maintenance edits|Bottleneck:/);
  assert.match(result.scorecard, /14 \/ 14[\s\S]*AI Credits in reserve[\s\S]*Maintenance edits/);
  assert.doesNotMatch(result.scorecard, /Bottleneck:/);
  assert.match(result.result, /Bottleneck:/);
});

cityTest("Crew Chief allows crafting but not direct repository actions, and replays the seeded challenge", async ({ evaluate, navigate }) => {
  const url = "?cityTime&level=crew-chief";
  await navigate(url);
  const win = await evaluate(async ({ town, RepoTown, document }) => {
    const v = town.viewer;
    await v.ui.ready;
    if (v.newIssue() || v.createSession || v.editActions("ci") || v.world.canManageTeam) {
      throw new Error("Direct actions are available in Crew Chief");
    }
    for (const [person, rule] of [["pip", "code"], ["patch", "code"], ["beacon", "repair"], ["howl", "review"]]) {
      if (!v.editPlaybooks(person)) throw new Error(`Cannot open ${person}'s crafting table`);
      const table = v.el.querySelector('[data-table="person"]');
      table.querySelector(`[data-inv="playbook:town.${rule}"]`).dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
      table.querySelector('[data-control="playbooks.apply"]').click();
      v.closeEditor();
    }
    RepoTown.advanceTime("town", { game: 201 });
    const pull = v.world.model.entities.find(item => item.kind === "pull" && item.state === "open");
    const dialog = document.querySelector("#challenge-results");
    return { text: dialog.innerText, open: dialog.open,
      review: !!v.el.querySelector('[data-control="pull.reviewChanges"]'), hasOpenPull: !!pull };
  });
  assert.equal(win.open, true);
  assert.equal(win.hasOpenPull, true);
  assert.equal(win.review, false);
  assert.match(win.text, /Crew Chief results[\s\S]*All 2 goals met[\s\S]*New personal best/i);
  await navigate(url);
  const loss = await evaluate(async ({ town, RepoTown, document }) => {
    await town.viewer.ui.ready;
    RepoTown.advanceTime("town", { game: 201 });
    return document.querySelector("#challenge-results").innerText;
  });
  assert.match(loss, /Crew Chief results[\s\S]*without reaching every goal[\s\S]*Personal best/i);
  assert.doesNotMatch(loss, /new record|new personal best/i);
});

cityTest("the campaign teaches review and Professor Tusk merges before unlocking creative mode", async ({ evaluate, navigate, send }) => {
  await navigate("?level=pages-action&theme=daylight");
  assert.deepEqual(await evaluate(({ document }) => {
    const menu = document.querySelector("#menu");
    return [menu.open, document.querySelector("main").inert, menu.querySelectorAll("#levels svg").length,
      menu.querySelectorAll("#levels [aria-disabled]").length,
      [...menu.querySelectorAll("details")].map(panel => [panel.id, panel.hidden, panel.checkVisibility()]),
      menu.querySelector(".menu-foot").checkVisibility(), menu.querySelector("#creative").checkVisibility()];
  }), [true, true, campaignCatalog.contributes.length, 7, [["mastery", true, false]], false, true]);
  for (let n = 1; n <= 3; n++) {
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: n === 2 ? "reduce" : "no-preference" }] });
    await navigate(`?level=${["poem-generator", "pages-action", "poem-workflow"][n - 1]}&theme=${n === 1 ? "night" : "daylight"}&cityTime`);
    assert.deepEqual(await evaluate(({ town, document }) => {
      const v = town.viewer, { minBx, maxBx, minBz, maxBz } = v.layout.bounds;
      return [document.documentElement.dataset.scheme, (maxBx-minBx+1)*(maxBz-minBz+1),
        v.world.model.entities.map(e => e.kind), v.newIssue(), v.createSession, v.minimap(true), !!v.el.querySelector(".ccity-island-nav")];
    }), [n === 1 ? "dark" : "light", n === 1 ? 9 : 12, n === 3 ? ["hall", "run", "deployment"] : ["hall"], false, null, false, false]);
    if (n === 1) assert.equal(await evaluate(({ town, RepoTown }) =>
      town.viewer.world.plan.lots.has(RepoTown.CAFETERIA)), false);
    assert.deepEqual(await evaluate(({ town, RepoTown, document }, levelNumber) => {
      const v = town.viewer, mona = document.getElementById("mona");
      const said = () => {
        for (let i = 0; i < 300 && mona.hasAttribute("data-speaking"); i++) RepoTown.advanceTime("town", { wall: 0.1 });
        return [...mona.querySelectorAll(".mona-sr")].map(line => line.textContent).join("\n");
      };
      const before = [mona.checkVisibility(), [...mona.querySelectorAll(".mona-sr")].map(line => line.textContent).join(), !!mona.querySelector(".mona-more:not([hidden])"), v.buildMenu()];
      RepoTown.advanceTime("town", { wall: 2.1 });
      document.querySelector(".level").click();
      if (mona.dataset.state !== "expanded" || !said().includes("outlined tile") || !said().includes("Under Assignee, choose Copilot")) throw Error("Missing directions");
      if (levelNumber === 1) {
        const tusk = v.el.querySelector('button[data-id="tusk"]');
        if (!tusk) throw new Error("Professor Tusk is missing from the town list");
        tusk.click();
        if (document.querySelector(".ccity-details[open]") || mona.dataset.state !== "expanded" || !said().includes("outlined tile"))
          throw new Error("Selecting Professor Tusk did not open the tutorial instructions");
        v.select(null);
        if (mona.dataset.state !== "collapsed") throw new Error("Unselecting Professor Tusk did not dismiss the instructions");
        tusk.click();
        v.select(null);
        mona.querySelector(".mona-more").click();
        if (mona.dataset.state !== "expanded") throw new Error("Could not restore the tutorial instructions");
      }
      const tilePreview = mona.querySelector(".mona-tile-preview");
      if (!tilePreview?.checkVisibility() || tilePreview.getAttribute("role") !== "img" ||
          !tilePreview.getAttribute("aria-label")?.toLowerCase().includes("nearest eligible issue work site") ||
          tilePreview.querySelectorAll(".mona-tile-cell").length !== 4 ||
          tilePreview.querySelectorAll(".mona-tile-site").length !== 1) throw Error("Missing accessible work-site illustration");
      const buttons = [...mona.querySelectorAll(".mona-actions button")]
        .filter(button => button.checkVisibility()).map(button => button.textContent);
      mona.querySelector(".mona-more").click();
      const action = mona.querySelector(".mona-more"), tileAction = mona.querySelector(".mona-tile");
      return [...before, mona.querySelector(".mona-heading").textContent, mona.querySelector(".mona-progress").innerText,
        action.checkVisibility(), tileAction.checkVisibility(), action.innerText, buttons, mona.dataset.state];
    }, n), [true, "Hi, I'm Professor Tusk! I'm on my way to Town Hall…", false, false, ["Draw a paddle", "Add an Action for Pages", "Add an Agentic Workflow"][n - 1],
      `Level ${n} · Step 1 of ${n < 3 ? 4 : 3} · Choose a work site`, false, false, "Show instructions",
      n === 1 ? [] : ["View town"], "open"]);
    await evaluate(installLessonControls);
    const result = await evaluate(async (window, n) => {
      const { town, document, RepoTown, lessonControls } = window;
      const { permit, key, click, chooseCopilot, openPR, approve, openBuilding, mona, said, more } = lessonControls;
      const v = town.viewer, goal = document.querySelector(".level"), expanded = () => mona.dataset.state === "expanded";
      async function play(ref) {
        const panel = v.el.querySelector(".ccity-byte");
        for (let i = 0; i < 100 && (panel?.querySelector("strong").textContent !== "Playing" ||
            ref !== "work/" && !mona.classList.contains("complete")); i++) {
          RepoTown.advanceTime("town", { game: 0.1 });
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
        if (!panel?.innerText.includes("Playing") || !panel.innerText.includes(ref)) throw Error("Missing preview: " + panel?.innerText);
        if (panel.querySelector("details:not(.ccity-byte-conflicts)")) throw Error("Source disclosure still in Simulator");
        const tabs = [...panel.closest("dialog").querySelectorAll("[role=tablist] > [role=tab]")];
        if (ref === "main") {
          tabs.find(tab => tab.textContent === "Code").click();
          const source = panel.closest("dialog").querySelector(".ccity-source pre");
          if (!source?.checkVisibility() || !source.textContent.includes("rect(x")) throw Error("Missing default main.tb preview");
        } else {
          if (tabs.map(tab => tab.textContent).join() !== "Simulator,Files,Details") throw Error("Missing source tabs");
          tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
          const files = document.getElementById(tabs[1].getAttribute("aria-controls"));
          if (!files.checkVisibility() || !panel.hidden || files.querySelector("summary").textContent !== "main.tb" ||
              !files.querySelector("details[open] pre .ccity-tb-function") || !files.innerText.includes("rect(x")) throw Error("Missing proposed paddle source");
        }
        const inspector = panel.closest("dialog");
        if (!inspector.open || document.querySelector(".confetti")) throw Error("Celebrated before the inspector closed");
        const closed = new Promise(resolve => inspector.addEventListener("close", resolve, { once: true }));
        click('[data-control="inspector.close"]', inspector);
        await closed;
      }
      if (n < 3) click(".mona-tile", mona);
      if (n < 3) {
        await new Promise(requestAnimationFrame);
        const bubble = mona.getBoundingClientRect(), form = permit.querySelector(".ccity-is-form").getBoundingClientRect();
        if (mona.parentElement !== permit || bubble.bottom > form.top || bubble.right > permit.getBoundingClientRect().right)
          throw new Error(`Tutorial instructions overlap the issue form: parent=${mona.parentElement.className}, bubble=${JSON.stringify({ top: bubble.top, right: bubble.right, bottom: bubble.bottom })}, form=${JSON.stringify({ top: form.top, right: form.right })}`);
      }
      if (n === 3) key("b");
      if (mona.querySelector(".mona-tile")?.checkVisibility()) throw Error("Offered a second draft inside the first");
      if (!permit.checkVisibility() || expanded()) throw Error("Missing issue draft");
      const progress = mona.querySelector(".mona-progress");
      if (!progress.innerText.includes(`Step 2 of ${n < 3 ? 4 : 3} · Assign work to Copilot`)) throw new Error("Tile selection did not advance the challenge");
      if (!said().includes("Under Assignee, choose Copilot, then choose File issue")) throw Error("Mona did not guide the draft");
      click('[data-control="issue.cancel"]', permit);
      if (!progress.innerText.includes("Step 1") || !said().trimEnd().endsWith("Choose an outlined tile to open the issue draft."))
        throw Error("Cancelling left the player with assignment instructions outside the draft");
      more().click();
      if (!expanded() || !said().includes("File issue") || v.world.model.entities.some(e => e.kind === "issue")) throw Error("Instructions filed an issue");
      more().click();
      click(".mona-tile", mona);
      if (!permit.checkVisibility()) throw Error("Could not reopen the draft from the guide");
      if (n === 1) {
        click('[data-control="issue.submit"]', permit);
        RepoTown.advanceTime("town", { game: 1 });
        if (!progress.innerText.includes("Step 2") || !said().includes("issue plot")) throw Error("An unassigned issue started work");
        more().click();
        if (!said().includes("Under Assignee, choose Copilot") || !said().includes("Save issue")) throw Error("Missing edit directions");
        more().click();
        key("Enter");
      }
      const frame = v.world.frame, body = permit.querySelector(".ccity-is-body");
      body.value += " Keep the rest unchanged.";
      chooseCopilot();
      if (permit.querySelector('[aria-label="Assignee"] [aria-pressed="true"]').textContent !== "Copilot" ||
          !progress.innerText.includes("Step 2") || v.world.model.entities.some(e => e.kind === "issue" && e.assignee)) throw Error("Assignment was not staged");
      click('[data-control="issue.submit"]', permit);
      const issue = v.world.model.entities.find(e => e.kind === "issue");
      if (issue.assignee !== "copilot" || !issue.body.endsWith("Keep the rest unchanged.")) throw Error("Lost the player edit");
      if (v.world.frame !== frame) throw new Error("Reduced motion skipped the agent's work");
      RepoTown.advanceTime("town", { game: 0.2 });
      if (!goal.disabled) throw Error("Assignment did not start");
      if (!progress.innerText.includes(`Step 3 of ${n < 3 ? 4 : 3} ·`) || more() || !said().includes("Copilot is working")) throw new Error("Missing agent progress");
      RepoTown.advanceTime("town", { game: 30 });
      if (n === 1) {
        if (!more()?.innerText.includes("Show review criteria")) throw new Error("Player review was not offered");
        if (!mona.hasAttribute("data-anchored")) throw new Error("Guide is not attached to Professor Tusk");
        goal.click();
        said();
        const criteria = mona.querySelector(".mona-criteria");
        if (!criteria || criteria.querySelectorAll("li").length !== 2) throw new Error("Review criteria are missing");
        if (mona.querySelectorAll(".mona-actions button:not([hidden])").length !== 1 || !said().includes("Review changes") || !said().includes("Submit review")) throw Error("Missing PR directions");
        await openPR();
        await new Promise(requestAnimationFrame);
        const inspector = document.querySelector("dialog:modal");
        if (mona.parentElement !== inspector || !mona.matches(":popover-open") || !expanded())
          throw Error("Mona's criteria hid behind the inspector");
        more().click();
        await play("work/");
        await openPR();
        approve();
        RepoTown.advanceTime("town", { game: 20 });
      }
      if (n < 3) {
        if (mona.classList.contains("complete")) throw Error("Unlocked before checking the game");
        more().click();
        if (!expanded() || !said().includes("Simulator") || mona.classList.contains("complete")) throw Error("Missing play directions");
        more().click();
        openBuilding(n === 1 ? "branch" : "pages");
        if (n === 2) {
          const inspector = document.querySelector(".ccity-details[open]");
          if (inspector.querySelector(".ccity-byte") || !inspector.querySelector(".ccity-run-logs pre")?.textContent.includes("deploy-pages")) throw Error("Actions run is missing its build log");
          click('[data-control="run.deployment"]', inspector);
        }
        await play(n === 1 ? "main" : "GitHub Pages");
      }
      const items = v.model.entities;
      const celebration = !!document.querySelector(".confetti")?.getAnimations().length;
      if (!progress.innerText.includes("Complete") || more()) throw new Error("Goal did not finish");
      const message = said().split("\n").at(-1);
      const ref = new URLSearchParams(mona.querySelector(".mona-next").hash.slice(1)).get("level");
      const nextLesson = RepoTown.query("town", { what: "level", ref });
      if (!message.includes(nextLesson.level.brief) || message.includes(RepoTown.query("town", "level").level.changes))
        throw Error(`Expected the next lesson instead of completed review instructions: ${message}`);
      goal.click();
      return [goal.textContent, mona.classList.contains("complete"), celebration, mona.querySelector(".mona-next").hash,
        items.filter(e => e.kind === "pull" && e.state === "merged").length,
        items.some(e => e.kind === "run" && e.workflow.jobs.some(j => j.steps.includes("deploy-pages"))),
        items.some(e => e.kind === "agent" && e.workflow.outputs.includes("create-pull-request")),
        v.editWorkflow("poet"), v.editActions("pages"), v.buildMenu(), v.world.errors, window.errors];
    }, n);
    const next = ["#level=pages-action", "#level=poem-workflow", "#level=agent-scope"][n - 1];
    assert.deepEqual(result, [`Level ${n} complete · 1/1`, true, n !== 2,
      `${next}&theme=${n === 1 ? "night" : "daylight"}`, 1, n >= 2, n === 3, false, false, false, [], []]);
  }
  await navigate();
  assert.equal(await evaluate(({ document }) => document.querySelectorAll("#levels .complete").length), 3);
  await navigate(await evaluate(({ document }) => document.querySelector("#creative").search));
  assert.deepEqual(await evaluate(async ({ town, document }) => {
    const v = town.viewer;
    const layoutModule = "/engine/modules/layout.js";
    /** @type {typeof import("../src/engine/layout.js")} */
    const { lotAt, PITCH } = await import(layoutModule);
    const { minBx, maxBx, minBz, maxBz } = v.layout.bounds;
    let factoryLot;
    // A factory needs a free row; the nearest empty lot depends on the camera.
    findLot: for (let bz = minBz; bz <= maxBz; bz++) {
      for (let bx = minBx; bx <= maxBx; bx++) {
        for (const dz of [-0.5, 0.5]) {
          const lot = lotAt(v.layout, bx * PITCH - 0.5, bz * PITCH + dz);
          if (lot?.kinds.includes("agent")) {
            factoryLot = lot;
            break findLot;
          }
        }
      }
    }
    if (!factoryLot || !v.buildMenu(factoryLot)) throw new Error("Creative has no build menu on a free factory row");
    return [!!document.querySelector(".level, #mona:popover-open"), !!v.createSession, !!v.el.querySelector(".ccity-island-nav"),
      [...v.el.querySelectorAll(".ccity-build-item")].map(b => b.dataset.kind)];
  }), [false, true, true, ["issue", "agent", "run", "task"]]);
}, null, 120000);

cityTest("agent lessons present their briefs and require player review", async ({ evaluate, navigate }) => {
  for (const [index, id] of ["agent-scope", "agent-context", "agent-review", "agent-manual-triage", "agent-scheduled-audit"].entries()) {
    await navigate(`?practice&level=${id}&cityTime&theme=${index % 2 ? "daylight" : "night"}`);
    await evaluate(installLessonControls);
    const result = await evaluate(async ({ town, document, RepoTown, lessonControls }, id) => {
      const { click, fileTask, openPR, approve, mona, said } = lessonControls;
      RepoTown.advanceTime("town", { wall: 4.2 });
      click("#mona .mona-more");
      said();
      const { brief } = RepoTown.query("town", "level").level, told = said().includes(brief);
      click("#mona .mona-more");
      fileTask();
      RepoTown.advanceTime("town", { game: 30 });
      click(".level");
      said();
      const criteria = [...mona.querySelectorAll(".mona-criteria li")].map(item => item.textContent);
      const before = town.viewer.world.model.entities.find(item => item.kind === "pull").state;
      click("#mona .mona-more");
      await openPR();
      const panel = town.viewer.el.querySelector(".ccity-byte");
      for (let i = 0; i < 100 && panel.querySelector("strong").textContent !== "Playing"; i++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      if (panel.querySelector("strong").textContent !== "Playing") throw Error("Pull request did not start: " + panel.innerText);
      const files = panel.closest("dialog").querySelector('[role=tab][id$="-files"]');
      files.click();
      const source = document.getElementById(files.getAttribute("aria-controls")).querySelector("details[open] pre");
      if (source.textContent !== RepoTown.query("town", { what: "level" }).sources.head) throw Error("Missing PR source");
      approve();
      RepoTown.advanceTime("town", { game: 20 });
      const errors = town.viewer.world.errors;
      const complete = mona.classList.contains("complete");
      let next = null;
      if (id === "agent-manual-triage") {
        for (let i = 0; i < 100 && !document.querySelector("#mona .mona-next:not([hidden])"); i++) {
          RepoTown.advanceTime("town", { game: 0.1 });
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
        const changed = new Promise(resolve => addEventListener("hashchange", resolve, { once: true }));
        document.querySelector("#mona .mona-next").click();
        await changed;
        next = new URLSearchParams(location.hash.slice(1)).get("level");
      }
      return [brief, told, criteria.length, before, complete, errors, next];
    }, id);
    assert.ok(result[0].length > 0);
    assert.equal(result[1], true);
    assert.equal(result[2], 2);
    assert.deepEqual(result.slice(3), ["open", true, [],
      id === "agent-manual-triage" ? "agent-scheduled-audit" : null]);
  }
});

cityTest("Professor Tusk speaks in the town and his portrait follows modal dialogs", async ({ evaluate, navigate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await navigate("?practice&level=poem-generator&cityTime");
  const face = await evaluate(async ({ document, RepoTown, town }) => {
    const mona = document.getElementById("mona");
    const image = mona.querySelector(".mona-face img");
    if (image.alt !== "Professor Tusk" || !image.src.endsWith("/tusk.jpg") ||
      mona.querySelector(".mona-log").getAttribute("aria-label") !== "Professor Tusk's messages" ||
      mona.querySelector(".mona-hide").getAttribute("aria-label") !== "Collapse to Professor Tusk") throw Error("Incorrect guide identity");
    await new Promise(requestAnimationFrame);
    if (!mona.hasAttribute("data-anchored") || image.checkVisibility() || town.viewer.camera().zoom < 60)
      throw Error("The opening conversation is not anchored to the zoomed-in guide");
    RepoTown.advanceTime("town", { wall: 4 });
    const more = mona.querySelector(".mona-more");
    const tile = mona.querySelector(".mona-tile"), hide = mona.querySelector(".mona-hide");
    if (more.checkVisibility() || tile.checkVisibility()) throw Error("Removed tutorial actions are visible");
    town.viewer.el.querySelector('button[data-id="tusk"]').click();
    if (mona.dataset.state !== "expanded" || document.querySelector(".ccity-details[open]"))
      throw Error("Selecting Professor Tusk did not open his tutorial instructions");
    hide.focus();
    if (document.activeElement !== hide) throw Error("Collapse control lost focus");
    hide.blur();
    RepoTown.advanceTime("town", { wall: 0.6 });
    const line = mona.querySelector(".mona-msg:last-child"), typed = line.querySelector("[aria-hidden]").textContent;
    if (!typed || typed.length >= line.querySelector(".mona-sr").textContent.length || !mona.querySelector(".mona-cursor")) throw Error("Mona did not type: " + typed);
    RepoTown.advanceTime("town", { wall: 90 });
    if (mona.dataset.state !== "collapsed") throw Error("Mona did not collapse");
    if (mona.querySelector(".mona-face").title !== "Show Professor Tusk's message") throw Error("Incorrect collapsed guide label");
    const dialog = document.createElement("dialog");
    document.body.append(dialog);
    dialog.showModal();
    await new Promise(requestAnimationFrame);
    if (mona.parentElement !== dialog || mona.hasAttribute("data-anchored") || !image.checkVisibility())
      throw Error("Guide portrait is missing from the dialog");
    const box = mona.querySelector(".mona-face").getBoundingClientRect();
    return { corner: mona.dataset.corner, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  assert.equal(face.corner, "top-left");
  const mouse = (type, x, y) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  await mouse("mousePressed", face.x, face.y);
  for (let i = 1; i <= 8; i++) await mouse("mouseMoved", face.x + i * 100, face.y + i * 60);
  await mouse("mouseReleased", face.x + 800, face.y + 480);
  assert.deepEqual(await evaluate(({ document }) => {
    const mona = document.getElementById("mona");
    const dropped = [mona.dataset.corner, mona.dataset.state];
    mona.querySelector(".mona-face").click();
    return [...dropped, mona.dataset.state, mona.querySelector(".mona-bubble").checkVisibility()];
  }), ["bottom-right", "collapsed", "open", true]);
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await navigate("?practice&level=poem-generator&cityTime");
  assert.deepEqual(await evaluate(({ document }) => {
    const mona = document.getElementById("mona"), box = mona.getBoundingClientRect();
    const nav = document.querySelector(".ccity-head").getBoundingClientRect();
    return [mona.hasAttribute("data-anchored"), box.top >= nav.bottom, box.left >= 0, box.right <= innerWidth, box.bottom <= innerHeight];
  }), [true, true, true, true, true]);
});

cityTest("the tutorial close-up returns to the town without disconnecting the guide", async ({ evaluate, navigate }) => {
  await navigate("?practice&level=poem-generator&cityTime");
  assert.deepEqual(await evaluate(async ({ document, RepoTown, town }) => {
    const viewer = town.viewer, guide = document.getElementById("mona");
    RepoTown.advanceTime("town", { game: 5 });
    await new Promise(requestAnimationFrame);
    const point = viewer.screenPosition("tusk"), bubble = guide.querySelector(".mona-bubble").getBoundingClientRect();
    const closeup = viewer.camera().zoom;
    const attached = guide.hasAttribute("data-anchored") && Math.abs(bubble.left - point.x) < 40 &&
      Math.abs(bubble.top - point.y) < 40;
    const noDuplicate = !viewer.world.npc("tusk").speech;
    guide.querySelector(".mona-town").click();
    await new Promise(requestAnimationFrame);
    return [attached, noDuplicate, viewer.camera().zoom < closeup, guide.hasAttribute("data-anchored"),
      guide.querySelector(".mona-town").hidden];
  }), [true, true, true, true, true]);
});

cityTest("menu theme icons switch palettes and carry the choice to levels and Creative", async ({ evaluate, send }) => {
  assert.deepEqual(await evaluate(({ document }) => {
    document.querySelector(".version").click();
    const menu = document.querySelector("#menu");
    const choices = [...menu.querySelectorAll("#theme input[type=radio]")];
    choices.find(input => input.checked).focus();
    return [!!menu.querySelector("select, #open-settings"), choices.map(input => input.getAttribute("aria-label")),
      menu.querySelectorAll("#theme svg").length, document.activeElement.value];
  }), [false, ["Night shift", "Daylight", "Dark dimmed", "High contrast"], 4, "night"]);
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  const selection = ({ document }) => [document.querySelector("#theme :checked").value, document.documentElement.dataset.scheme,
    document.querySelector("#levels a").hash, document.querySelector("#creative").search];
  assert.deepEqual(await evaluate(selection), ["daylight", "light", "#level=poem-generator&theme=daylight", "?creative&theme=daylight"]);
  await evaluate(({ document }) => document.querySelector('#theme input[value="night"]').click());
  assert.deepEqual(await evaluate(selection), ["night", "dark", "#level=poem-generator&theme=night", "?creative"]);
});

// A 3MF is itself a ZIP archive.
function modelFiles(file) {
  let pos = 0;
  const files = {};
  while (file.readUInt32LE(pos) === 0x04034b50) {
    const start = pos + 30 + file.readUInt16LE(pos + 26), end = start + file.readUInt32LE(pos + 18);
    files[file.toString("utf8", pos + 30, start)] = inflateRawSync(file.subarray(start, end)).toString();
    pos = end;
  }
  return files;
}

cityTest("Physical game downloads share one snapshot, with cards for PR floors but one solid per lot", async ({ evaluate, navigate, send }) => {
  const data = { name: "octo/test", features: [{ id: "f", title: "Search" }],
    pulls: [{ id: "pr", feature: "f", title: "Find cafés" }], people: [{ id: "m", avatar: "mona", label: "Creator" }],
    issues: Array.from({ length: 4 }, (_, i) => ({ id: `issue-${i}`, title: `Task ${i}` })) };
  const game = { game: "town", features: { npcEditor: false, dependencies: false, releases: false }, map: { ring: 0 } };
  await navigate("?cityTime&config=" + encodeURIComponent(JSON.stringify({ data, game })));
  const dir = await mkdtemp(join(tmpdir(), "repotown-physical-"));
  try {
    await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir });
    await evaluate(async ({ town, document }) => {
      await town.viewer.ui.ready;
      document.querySelector("button.settings").click();
      document.querySelector("#settings-tab-physical").click();
      for (const key of ["board", "cards", "models"]) {
        const button = document.querySelector(`#settings [data-setting=${key}] button`);
        if (!button.checkVisibility()) throw new Error(`Missing ${key} button`);
        button.click();
        while (button.disabled) await new Promise(resolve => setTimeout(resolve, 20));
        const message = document.querySelector("#settings-panel > small").textContent;
        if (!message.includes(`repotown-${key}`)) throw new Error(message);
        if (key === "board") town.viewer.update({ name: "octo/next" });
      }
    });
    for (let i = 0; i < 100 && !(await readdir(dir)).includes("repotown-models.zip"); i++)
      await new Promise(resolve => setTimeout(resolve, 20));
    for (const [name, pages] of [["board", 1], ["cards", 2]]) {
      const pdf = (await readFile(join(dir, `repotown-${name}.pdf`))).toString("latin1");
      assert.ok(pdf.startsWith("%PDF-"));
      assert.equal(pdf.match(/\/Type \/Page /g)?.length, pages);
      assert.ok(pdf.slice(Number(/startxref\n(\d+)/.exec(pdf)[1])).startsWith("xref\n"));
    }
    const zip = await readFile(join(dir, "repotown-models.zip"));
    const models = new Map();
    let pos = 0, inventory;
    while (zip.readUInt32LE(pos) === 0x04034b50) {
      const start = pos + 30 + zip.readUInt16LE(pos + 26);
      const end = start + zip.readUInt32LE(pos + 18);
      const file = inflateRawSync(zip.subarray(start, end));
      assert.equal(crc32(file), zip.readUInt32LE(pos + 14));
      const name = zip.toString("utf8", pos + 30, start);
      if (name === "reels.json") inventory = JSON.parse(file.toString());
      else models.set(name, modelFiles(file));
      pos = end;
    }
    assert.equal(zip.readUInt32LE(zip.length - 6), pos, "central directory offset");
    const kinds = [...models.keys()].filter(name => !name.startsWith("terrain-")).map(name => name.split("-")[1]);
    assert.deepEqual(kinds, ["hall.3mf", "feature.3mf", ...Array(4).fill("issue.3mf"), "meeting.3mf", "meeting.3mf", "npc.3mf"]);
    assert.equal(new Set(inventory.map(reel => reel.code)).size, inventory.length);
    const parts = inventory.flatMap(reel => reel.parts.map(part => ({ ...part, code: reel.code })));
    assert.deepEqual(new Set(parts.map(part => part.file)), new Set(models.keys()));
    for (const [name, files] of models) {
      const model = files["3D/3dmodel.model"];
      const palette = [...model.matchAll(/<m:color color="(.+?)"/g)].map(m => m[1]);
      const reels = JSON.parse(files["Metadata/reels.json"]);
      assert.deepEqual(reels.map(r => r.target), palette.map(color => color.slice(0, 7)), name);
      assert.deepEqual(parts.filter(part => part.file === name).sort((a, b) => a.tray - b.tray),
        reels.map(({ target, code }, tray) => ({ file: name, tray, target, code })), name);
      // Each oriented edge must meet exactly one opposite edge, including along the flat base.
      const edges = new Set(), used = new Set();
      for (const m of model.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)" pid="1" p1="(\d+)"/g)) {
        const ids = m.slice(1, 4), color = Number(m[4]);
        used.add(color);
        ids.forEach((a, j) => {
          const edge = `${a}>${ids[(j + 1) % 3]}`;
          assert.ok(!edges.has(edge), name);
          edges.add(edge);
        });
      }
      for (const edge of edges) assert.ok(edges.has(edge.split(">").reverse().join(">")), name);
      assert.ok(palette.length > (name === "terrain-lawn.3mf" ? 0 : 1) && palette.length <= 4, `${name}: ${palette}`);
      assert.equal(used.size, palette.length, name);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

cityTest("Settings tabs filter by category and search returns one list across tabs", async ({ evaluate, navigate }) => {
  await navigate("?creative");
  assert.deepEqual(await evaluate(({ document }) => {
    document.querySelector("button.settings").click();
    const d = document.querySelector("#settings"), search = d.querySelector("input[type=search]");
    const tabs = d.querySelector("[role=tablist]");
    const visible = () => [...d.querySelectorAll("[data-setting]")].filter(el => el.checkVisibility()).map(el => el.dataset.setting);
    const find = value => { search.value = value; search.dispatchEvent(new Event("input")); };
    const preferences = visible();
    tabs.firstChild.dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight", bubbles:true}));
    const audio = [document.activeElement.dataset.tab, visible()];
    find("  a  ");
    const results = [tabs.checkVisibility(), visible().includes("language"), visible().includes("effects"),
      visible().includes("townHall"), d.querySelector("#feature-settings").checkVisibility()];
    find("MuSiC");
    const music = [visible(), d.querySelector("#feature-settings").checkVisibility()];
    find("not-a-setting");
    const empty = [visible(), d.querySelector("[role=status]").innerText];
    find("");
    return [preferences, audio, results, music, empty, tabs.checkVisibility(), visible()];
  }), [["language", "lighting", "economyCoins", "issueLabels", "keyboardCursor"], ["audio", ["sound", "music", "effects"]], [false, true, true, true, true],
    [["music"], false], [[], "No matching settings."], true, ["sound", "music", "effects"]]);
});

cityTest("hiding issue labels persists across lessons without clearing labels on save", async ({ evaluate, navigate }) => {
  const toggle = ({ document }) => {
    document.querySelector("button.settings").click();
    const button = document.querySelector('#settings [data-setting="issueLabels"] button');
    button.click();
    document.querySelector("#settings .close").click();
    return button.getAttribute("aria-pressed");
  };
  const visibility = ({ document }) => {
    const form = document.querySelector(".ccity-is:not([hidden])");
    const labels = form.querySelector('[aria-label="Labels"]');
    return [labels.previousElementSibling.checkVisibility(), labels.checkVisibility(),
      form.querySelector('[aria-label="Assignee"]').checkVisibility()];
  };
  assert.equal(await evaluate(toggle), "false");
  await navigate("?practice&level=poem-generator&cityTime");
  await evaluate(({ RepoTown, town }) => { RepoTown.advanceTime("town", { wall: 3 }); town.viewer.buildMenu(); });
  assert.deepEqual(await evaluate(visibility), [false, false, true]);
  await navigate("?demo&cityTime");
  await evaluate(({ town }) => {
    town.viewer.update({name: "team/project", issues: [{id: "i", title: "Fix", labels: ["bug"]}]});
    town.viewer.editIssue("i");
  });
  assert.deepEqual(await evaluate(visibility), [false, false, true]);
  assert.deepEqual(await evaluate(({ document, town }) => {
    document.querySelector(".ccity-is-name").value = "Fix wording";
    document.querySelector('[data-control="issue.submit"]').click();
    const issue = town.viewer.world.resolve("i");
    return [issue.label, issue.labels];
  }), ["Fix wording", ["bug"]]);
  assert.equal(await evaluate(toggle), "true");
  await evaluate(({ town }) => town.viewer.editIssue("i"));
  assert.deepEqual(await evaluate(visibility), [true, true, true]);
  assert.equal(await evaluate(({ document }) => document.querySelector('.ccity-is [aria-label="Labels"] [aria-pressed=true]').textContent), "bug");
});

function toggleKeyboardHints({ document }) {
  document.querySelector("button.settings").click();
  document.querySelector('#settings [data-setting="keyboardHints"] button').click();
  document.querySelector("#settings .close").click();
}

cityTest("keyboard cursor opts into map navigation and activates the announced target", async ({ evaluate, navigate }) => {
  const toggle = ({ document }) => {
    document.querySelector("button.settings").click();
    const button = document.querySelector('#settings [data-setting="keyboardCursor"] button');
    button.click();
    document.querySelector("#settings .close").click();
    return button.getAttribute("aria-pressed");
  };
  const pan = ({ town }) => {
    const v = town.viewer, canvas = v.el.querySelector(".ccity-gl");
    canvas.focus();
    const before = v.camera();
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    return [v.el.querySelector(".ccity-cursor").hidden, before.x !== v.camera().x];
  };
  assert.deepEqual(await evaluate(pan), [true, true]);
  assert.equal(await evaluate(toggle), "true");
  await navigate("?demo&cityTime&theme=daylight");
  const result = await evaluate(({ town, RepoTown }) => {
    const v = town.viewer, canvas = v.el.querySelector(".ccity-gl"), cursor = v.el.querySelector(".ccity-cursor");
    canvas.focus();
    const key = key => canvas.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    const before = v.camera(), start = cursor.getBoundingClientRect().left;
    key("ArrowRight");
    const rect = cursor.getBoundingClientRect(), map = canvas.getBoundingClientRect();
    const target = v.pick(rect.left + rect.width / 2 - map.left, rect.top + rect.height / 2 - map.top);
    const announcement = v.el.querySelector(".ccity-info").textContent;
    const after = v.camera();
    key("Enter");
    return { before, after, moved: rect.left > start, target, announcement, label: v.model.byId.get(target)?.label,
      selected: RepoTown.query("town", "navigation").selected };
  });
  assert.deepEqual(result.before, result.after);
  assert.ok(result.moved && result.target);
  assert.ok(result.announcement.includes(result.label));
  assert.equal(result.selected, result.target);
  assert.equal(await evaluate(toggle), "false");
  assert.deepEqual(await evaluate(pan), [true, true]);
});

cityTest("Clover moves and inspects the keyboard cursor locally without selecting the tile", async ({ evaluate, send }) => {
  const result = await evaluate(({ document, town, RepoTown }) => {
    const v = town.viewer;
    document.querySelector(".clover-toggle").click();
    const input = document.querySelector(".clover-line input");
    const chat = text => {
      input.value = text;
      input.form.requestSubmit();
      return document.querySelector(".clover-log").lastElementChild.textContent;
    };
    const off = chat("/cursor move right");
    v.setKeyboardCursor(true);
    const before = v.snapshot(), start = v.cursorInfo();
    const moved = chat("/cursor move right 3"), position = chat("/cursor"), tile = chat("/cursor tile");
    const invalid = chat("/cursor move up -1"), end = v.cursorInfo();
    const ring = v.el.querySelector(".ccity-cursor").getBoundingClientRect();
    const map = v.el.querySelector(".ccity-gl").getBoundingClientRect();
    const immediate = Math.abs(ring.left + ring.width / 2 - map.left - end.x) < 1;
    const halo = v.snapshot() !== before;
    v.setKeyboardCursor(false);
    return { off, moved, position, tile, invalid, start, end, immediate, halo, cleared: v.snapshot() === before,
      focus: document.activeElement === input, selected: RepoTown.query("town", "navigation").selected };
  });
  assert.match(result.off, /off.*Settings/);
  assert.equal(result.moved, result.position);
  assert.match(result.invalid, /Usage:/);
  assert.ok(result.end.x > result.start.x && result.end.y === result.start.y,
    `Expected horizontal cursor movement; ${JSON.stringify({ start: result.start, end: result.end, reply: result.moved })}`);
  assert.ok(result.end.tile.id && result.tile.includes(result.end.tile.id) && result.tile.includes(result.end.tile.description));
  assert.ok(result.immediate && result.halo && result.cleared && result.focus);
  assert.equal(result.selected, null);

  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const positions = await evaluate(({ town, RepoTown }) => {
    const v = town.viewer, ring = v.el.querySelector(".ccity-cursor");
    v.setKeyboardCursor(true);
    v.moveCursor(0, 0);
    const left = () => ring.getBoundingClientRect().left;
    const start = left();
    v.moveCursor(-3, 0);
    RepoTown.advanceTime("town", { wall: 0.07 });
    const middle = left();
    RepoTown.advanceTime("town", { wall: 0.2 });
    return [start, middle, left()];
  });
  assert.ok(positions[0] > positions[1] && positions[1] > positions[2]);
});

cityTest("keyboard hints mode is off by default, persists and rewrites tutorial instructions", async ({ evaluate, navigate }) => {
  const hint = ({ RepoTown, document }) => {
    RepoTown.advanceTime("town", { wall: 2.1 });
    const mona = document.querySelector("#mona");
    for (let i = 0; i < 300 && mona.hasAttribute("data-speaking"); i++) RepoTown.advanceTime("town", { wall: 0.1 });
    return [mona.querySelector(".mona-msg:last-child .mona-sr").textContent,
      document.querySelector('#settings [data-setting="keyboardHints"] button')?.getAttribute("aria-pressed")];
  };
  await navigate("?practice&level=poem-generator&cityTime");
  assert.deepEqual(await evaluate(hint), ["Choose an outlined tile to open the issue draft.", "false"]);
  await evaluate(toggleKeyboardHints);
  assert.deepEqual(await evaluate(hint), ["Choose an outlined tile or press B to open the issue draft.", "true"]);
  await navigate("?practice&level=poem-generator&cityTime");
  assert.deepEqual(await evaluate(hint), ["Choose an outlined tile or press B to open the issue draft.", "true"]);
  await evaluate(toggleKeyboardHints);
  await navigate("?creative");
  assert.equal(await evaluate(({ document }) => document.querySelector('#settings [data-setting="keyboardHints"]')), null);
});

cityTest("Town lighting follows the game day subtly and remembers fixed lighting", async ({ evaluate, navigate, send }) => {
  const result = await evaluate(({ document, town, RepoTown }) => {
    document.querySelector("button.settings").click();
    const lighting = document.querySelector("#lighting"), v = town.viewer;
    const ctx = document.createElement("canvas").getContext("2d");
    function brightness(mode) {
      if (mode) lighting.querySelector('input[type=radio][value="' + mode + '"]')
        .closest("label").querySelector(".lighting-icon-box").click();
      v.snapshot();
      ctx.drawImage(v.el.querySelector(".ccity-gl"), 0, 0, 300, 150);
      const pixels = ctx.getImageData(0, 0, 300, 150).data;
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) sum += 0.213 * pixels[i] + 0.715 * pixels[i+1] + 0.072 * pixels[i+2];
      return sum;
    }
    const samples = [];
    for (let i = 0; i <= 4; i++) {
      if (i) RepoTown.advanceTime("town", { game: RepoTown.economy.dayLength / 4 });
      const solar = brightness(i ? "solar" : null);
      const label = () => v.el.querySelector(".ccity-daylight .ccity-daylight-name").textContent;
      samples.push([solar, label(), brightness("night"), label(), brightness("day"), label()]);
    }
    // The economy rolls its calendar on the tick after the day boundary.
    RepoTown.advanceTime("town", { game: 1 });
    const chip = v.el.querySelector(".ccity-daylight");
    return { samples, date: chip.querySelector("b").textContent, title: chip.title,
      calendar: !!v.el.querySelector('.ccity-stats [data-id="calendar"]') };
  });
  const { samples, date, title, calendar } = result;
  const [day, days] = date.split("/");
  assert.equal(day, "2", date);
  assert.ok(title.startsWith(`Day. Month 1, day ${day} of ${days};`), title);
  assert.equal(calendar, false);
  for (const [i, [solar, period, night, fixedNight, day, fixedDay]] of samples.entries()) {
    assert.deepEqual([period, fixedNight, fixedDay], [["Night", "Day", "Day", "Night", "Night"][i], "Night", "Day"]);
    assert.ok(night < day && night > day * 0.96);
    if (i % 2) assert.ok(night < solar && solar < day);
    else assert.equal(solar, i === 2 ? day : night);
  }
  await navigate("?demo&cityTime");
  assert.equal(await evaluate(({ document }) => document.querySelector("#lighting :checked").value), "day");
  await evaluate(({ document }) => {
    document.querySelector("button.settings").click();
    document.querySelector("#lighting :checked").focus();
  });
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  assert.equal(await evaluate(({ document }) => document.querySelector("#lighting :checked:focus").value), "solar");
});

cityTest("open sea dims with the town clock and fixed night lighting", async ({ evaluate, navigate }) => {
  await navigate("?islands&cityTime");
  const [midnight, noon, night] = await evaluate(({ town, document, RepoTown }) => {
    const v = town.viewer, canvas = v.el.querySelector(".ccity-gl");
    const ctx = document.createElement("canvas").getContext("2d");
    function sea() {
      v.snapshot();
      ctx.drawImage(canvas, 0, 0, 64, 64, 0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }
    const midnight = sea();
    RepoTown.advanceTime(v.debugId, { game: RepoTown.economy.dayLength / 2 });
    const noon = sea();
    v.setLighting("night");
    return [midnight, noon, sea()];
  });
  assert.deepEqual(midnight, night);
  assert.ok(night.every((value, i) => value < noon[i] * 0.75 && value > noon[i] * 0.65));
});

cityTest("Settings bind live controls and languages without losing focus or Creative drafts", async ({ evaluate, navigate }) => {
  await navigate("?creative");
  const state = await evaluate(async ({ town, document }) => {
    const v = town.viewer, d = document.querySelector("#settings");
    document.querySelector("button.settings").click();
    const language = d.querySelector("#language"), music = d.querySelector("[name=music]");
    const select = tag => { language.value = tag; language.dispatchEvent(new Event("change")); };
    const manifest = order => ({version: 1, id: "lesson", contributes: [
      {id:"volume", point:"settings.controls", view:{control:"music", order, label:"<b>Level</b>",
        hint:{when:{field:"soundEnabled"},then:"{musicVolume}%",else:"Muted"}}},
      {id:"es", point:"ui.locales", view:{locale:"es",messages:{"settings.title":"Ajustes"}}}
    ]});
    d.querySelector('[data-tab="delivery"]').click();
    d.querySelector('[data-feature="releases"]').click();
    d.querySelector('[data-tab="town"]').click();
    d.querySelector("#town-hall").value = "city";
    d.querySelector('[data-tab="audio"]').click();
    v.setSound(false);
    const ext = v.ui.install(manifest(1));
    const row = music.closest("label"), first = () => d.querySelector("[data-setting]").dataset.setting;
    const before = [first(), row.querySelector("strong").textContent, row.querySelector("small").textContent,
      [...language.options].map(o => o.value)];
    music.focus(); music.value = 40; music.dispatchEvent(new Event("input"));
    ext.reload(manifest(50));
    const after = [first(), row.querySelector("small").textContent, document.activeElement === music];
    select("es");
    const custom = d.querySelector("h2").textContent;
    select("fr"); ext.dispose(); await v.ui.ready;
    return { before, after, custom, restored: [row.querySelector("strong").textContent, language.value, d.lang,
      d.querySelector('[data-feature="npcEditor"]').getAttribute("aria-label"),
      d.querySelector("h2").textContent, d.querySelector('[data-feature="releases"]').getAttribute("aria-pressed"),
      d.querySelector("#town-hall").value, v.sound.volume.music, d.open, [...language.options].map(o => o.value)] };
  });
  assert.deepEqual(state, {
    before: ["music", "<b>Level</b>", "Muted", ["", "en", "fr", "es"]],
    after: ["language", "40%", true], custom: "Ajustes",
    restored: ["Musique", "fr", "fr", "Modifier le comportement des PNJ", "Paramètres", "false", "city", 0.4, true, ["", "en", "fr"]],
  });
  await navigate("?demo");
  assert.deepEqual(await evaluate(({ document, town, navigator }) => {
    document.querySelector("button.settings").click();
    const language = document.querySelector("#language"), stored = language.value;
    language.value = ""; language.dispatchEvent(new Event("change"));
    return [stored, town.viewer.ui.locale === new Intl.Locale(navigator.language).baseName, localStorage.getItem("repotown-language")];
  }), ["fr", true, null]);
});

cityTest("Settings set separate music and sound levels and stay in sync with the town's sound button", async ({ evaluate, navigate }) => {
  const state = ({ document, town }) => {
    const d = document.querySelector("#settings"), s = town.viewer.sound;
    return { open: d.open, toggle: d.querySelector("#sound-toggle").getAttribute("aria-pressed"),
      music: d.querySelector("[name=music]").closest("label").querySelector("output").textContent,
      effects: d.querySelector("[name=effects]").closest("label").querySelector("output").textContent,
      lit: d.querySelector("[name=music]").closest("label").querySelectorAll(".on").length,
      button: document.querySelector("[aria-label^='Sound']").getAttribute("aria-pressed"), muted: s.muted, volume: s.volume };
  };
  await evaluate(({ town, document }) => { town.viewer.setSound(false); document.querySelector('.ccity-bar button[aria-label="Settings"]').click(); });
  assert.equal(await evaluate(({ document }) => document.querySelector("#menu").open), false, "toolbar opens settings directly");
  assert.deepEqual(await evaluate(state), { open: true, toggle: "false", music: "100%", effects: "100%", lit: 10, button: "false", muted: true, volume: { music: 1, effects: 1 } });
  await evaluate(({ document }) => { const i = document.querySelector("[name=music]"); i.value = 30; i.dispatchEvent(new Event("input", { bubbles: true })); });
  assert.deepEqual(await evaluate(state), { open: true, toggle: "true", music: "30%", effects: "100%", lit: 3, button: "true", muted: false, volume: { music: 0.3, effects: 1 } }, "raising a level turns sound on");
  await evaluate(({ document }) => { const i = document.querySelector("[name=effects]"); i.value = 0; i.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("#sound-toggle").click(); });
  assert.deepEqual(await evaluate(state), { open: true, toggle: "false", music: "30%", effects: "Off", lit: 3, button: "false", muted: true, volume: { music: 0.3, effects: 0 } }, "the toggle mutes the whole town");
  await navigate("?creative");
  await evaluate(({ document }) => document.querySelector('button.settings').click());
  assert.deepEqual((await evaluate(state)).volume, { music: 0.3, effects: 0 }, "levels survive a reload");
  assert.equal(await evaluate(({ document }) => {
    return document.querySelector("#settings button.mc[type=submit], #settings form button").click(), document.querySelector("#settings").open;
  }), false);
});

cityTest("vital signs form an icon-and-count resource bar that keeps their names", async ({ send, evaluate }) => {
  const { root } = await send("DOM.getDocument");
  const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: '.ccity-stats [data-pick="issues"]' });
  const issueName = async () => {
    const { nodes: [issue] } = await send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
    assert.equal(issue.role.value, "button");
    return issue.name.value;
  };
  const sample = width => evaluate(async ({ document, frames2, town }, width) => {
    const main = document.querySelector("main");
    main.style.width = `${width}px`;
    await frames2();
    const stats = main.querySelector(".ccity-stats");
    const chip = stats.querySelector('[data-pick="issues"]');
    chip.focus();
    const tooltip = document.getElementById(chip.getAttribute("aria-describedby"));
    const labels = [...stats.querySelectorAll(".ccity-chip-label")];
    return { cityWidth: town.viewer.el.clientWidth, chipWidth: chip.getBoundingClientRect().width,
      visibleSparks: [...stats.querySelectorAll(".ccity-ui-spark")].filter(spark => spark.checkVisibility()).length,
      historyVisible: tooltip.querySelector(".ccity-ui-history").checkVisibility(),
      visibleLabels: labels.filter(label => label.getBoundingClientRect().width > 1).length,
      hasIcon: chip.querySelector("svg").getBoundingClientRect().width > 1, count: chip.querySelector("b").innerText,
      hint: tooltip.checkVisibility() ? tooltip.innerText : "",
      alert: getComputedStyle(stats.querySelector('[data-pick="alerts"] b')).color,
      merged: getComputedStyle(stats.querySelector('[data-pick="merged"] b')).color };
  }, width);
  const wide = await sample(901);
  assert.equal(wide.cityWidth, 901);
  assert.equal(wide.visibleLabels, 0, "the resource bar names counters by icon, tooltip and accessible name");
  assert.ok(wide.visibleSparks > 0);
  assert.notEqual(wide.alert, wide.merged, "a nonzero failure count is tinted");
  const name = await issueName();
  assert.match(name, /\d+ open issues/i);

  const compact = await sample(900);
  assert.equal(compact.cityWidth, 900);
  assert.equal(compact.visibleLabels, 0);
  assert.equal(compact.visibleSparks, 0);
  assert.equal(compact.historyVisible, true);
  assert.ok(compact.chipWidth < wide.chipWidth);
  assert.equal(compact.hasIcon, true);
  assert.equal(compact.count, wide.count);
  assert.match(compact.hint, /open issues/i);
  assert.equal(await issueName(), name);
  assert.equal(await evaluate(({ document, town }) => {
    document.querySelector('.ccity-stats [data-pick="issues"]').click();
    return !town.viewer.el.querySelector(".ccity-pick").hidden;
  }), true);
  assert.equal((await sample(901)).visibleSparks, wide.visibleSparks);
});

cityTest("factory vital signs skip read-only trends in keyboard order and expose their descriptions", async ({ send, evaluate, navigate }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 780, height: 493, deviceScaleFactor: 1, mobile: false });
  await navigate('?room&config={"game":{"game":"town","seed":"factory"}}&cityTime');
  await evaluate(async ({ town, document }) => {
    await town.viewer.ui.ready;
    document.querySelector(".ccity-gl").focus();
  });
  const { visiblePicks, visibleGroups } = await evaluate(({ document }) => {
    const visible = selector => [...document.querySelectorAll(`.ccity-stats ${selector}`)].filter(el => el.getClientRects().length);
    return { visiblePicks: visible("[data-pick]").map(el => el.dataset.pick), visibleGroups: visible('[role="group"][tabindex="0"]').length };
  });
  const stops = [];
  assert.ok(visiblePicks.length > 0);
  for (let i = 0; i <= visiblePicks.length + visibleGroups; i++) {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab" });
    const stop = await evaluate(({ document }) => {
      const el = document.activeElement;
      return { tag: el.tagName, pick: el.dataset.pick ?? null,
        stats: !!el.closest(".ccity-stats"), readOnlyTrend: el.matches('.ccity-trend [role="group"]') };
    });
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: ":focus" });
    const { nodes: [node] } = await send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
    stops.push({ ...stop, role: node.role.value, name: node.name.value });
  }
  const counters = stops.slice(0, -1);
  assert.deepEqual(counters.filter(stop => stop.pick).map(stop => stop.pick), visiblePicks);
  for (const stop of counters) {
    assert.ok(stop.stats && !stop.readOnlyTrend, `Unexpected counter tab stop: ${stop.name}`);
    assert.ok(stop.name);
    assert.equal(stop.role, stop.tag === "BUTTON" ? "button" : "group");
  }
  assert.equal(stops.at(-1).stats, false, "Tab leaves the counters without focusing their read-only trends");

  const debt = await evaluate(({ document }) => {
    const list = document.querySelector('.ccity-stats[role="list"]');
    const counter = [...list.querySelectorAll(".ccity-chip")].find(el => el.textContent.includes("simulated debt"));
    const tip = document.getElementById(counter.getAttribute("aria-describedby"));
    const rect = counter.getBoundingClientRect();
    return { role: counter.getAttribute("role"), name: counter.getAttribute("aria-label"), tabIndex: counter.tabIndex,
      parentRole: counter.parentElement.getAttribute("role"), description: tip.textContent,
      focusableListitems: list.querySelectorAll('[role="listitem"][tabindex]').length,
      x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  assert.equal(debt.role, "group");
  assert.equal(debt.name, "0 simulated debt (min)");
  assert.equal(debt.tabIndex, -1);
  assert.equal(debt.parentRole, "listitem");
  assert.equal(debt.focusableListitems, 0);
  assert.match(debt.description, /Remediation minutes: 0 borrowed, 0 repaid, 0 interest incurred/);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: debt.x, y: debt.y });
  assert.equal(await evaluate(({ document }) => {
    const counter = document.querySelector('[aria-label="0 simulated debt (min)"]');
    return document.getElementById(counter.getAttribute("aria-describedby")).checkVisibility();
  }), true, "hover reveals the associated tooltip");

  const { root } = await send("DOM.getDocument");
  const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: '[aria-label="0 simulated debt (min)"]' });
  const { nodes: [node] } = await send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
  assert.equal(node.role.value, "group");
  assert.equal(node.name.value, debt.name);
  assert.match(node.description.value, /Remediation minutes: 0 borrowed, 0 repaid, 0 interest incurred/);
});

cityTest("HUD chips stay readable and reachable across screen sizes", async ({ send, evaluate }) => {
  for (const [width, height] of [[320, 844], [390, 844], [800, 844], [1200, 500], [1200, 800]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    const layout = await evaluate(async ({ frames2, document }) => {
      await frames2();
      const stats = document.querySelector(".ccity-stats");
      const chips = [...stats.querySelectorAll(".ccity-chip")];
      const clipped = chips.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent);
      const overlapping = chips.slice(1).some((el, i) => {
        const a = chips[i].getBoundingClientRect(), b = el.getBoundingClientRect();
        return Math.abs(a.top - b.top) < 1 && a.right > b.left;
      });
      const row = stats.getBoundingClientRect();
      const hidden = chips.filter(el => {
        const r = el.getBoundingClientRect();
        return r.left < row.left - 1 || r.right > row.right + 1 || r.top < row.top - 1 || r.bottom > row.bottom + 1;
      }).map(el => el.textContent);
      return { clipped, overlapping, hidden, scrolls: stats.scrollWidth > stats.clientWidth + 1,
        contained: row.left >= 0 && row.right <= innerWidth,
        buttons: chips.filter(el => el.tagName === "BUTTON").length };
    });
    assert.deepEqual(layout.clipped, [], `${width}x${height}: labels fit their chips`);
    assert.equal(layout.overlapping, false, `${width}x${height}: chips do not overlap`);
    assert.deepEqual(layout.hidden, [], `${width}x${height}: chips wrap inside the stats row`);
    assert.equal(layout.scrolls, false, `${width}x${height}: the stats row wraps instead of scrolling`);
    assert.equal(layout.contained, true, `${width}x${height}: the stats row fits the viewport`);
    assert.ok(layout.buttons > 0, "pickable chips are covered");
  }
});

test("the full-screen story advances from filing to merge and resets on a narrow screen", {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 30000,
}, async t => {
  const { server, url } = await startPreview({ port: 0 });
  t.after(() => server.close());
  const browser = launch(chrome, ["--disable-webgl"]);
  t.after(() => browser.close());
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const loaded = new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
  await send("Page.navigate", { url: `${url}?story` });
  await loaded;
  const evaluate = pageEvaluator(send);
  const click = async point => {
    for (const type of ["mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
    }
  };
  const result = await evaluate(({ document, town }) => {
    const buttons = [...document.querySelectorAll(".ccity-bar button")];
    const next = buttons.find(b => b.textContent === "Next step");
    const { width, height } = document.querySelector(".ccity-gl").getBoundingClientRect();
    const compact = document.querySelector(".ccity-hud").getBoundingClientRect().bottom < height / 4;
    const states = Array.from({ length: 5 }, () => {
      next.click();
      const entities = town.viewer.model.byId;
      return [entities.get("issue-34")?.state, entities.get("pull-35")?.state];
    });
    return { width, height, compact, states };
  });
  const version = await evaluate(({ document }) => {
    const button = document.querySelector('footer button.version[aria-haspopup="dialog"]');
    const footer = button.parentElement;
    const list = footer.closest(".ccity-nogl").querySelector(":scope > .ccity-map > .ccity-sr");
    const ci = list.querySelector('button[data-id="run-32"]');
    ci.scrollIntoView({ block: "nearest" });
    const { x, y, width, height } = button.getBoundingClientRect();
    const point = { x: x + width / 2, y: y + height / 2 };
    return { text: button.textContent, point, hit: button.contains(document.elementFromPoint(point.x, point.y)),
      ci: ci.textContent, listAboveFooter: list.getBoundingClientRect().bottom <= footer.getBoundingClientRect().top };
  });
  assert.equal(version.ci, "Actions run CI: success");
  assert.ok(version.hit, "the center of the version button is reachable with the fallback list open");
  assert.ok(version.listAboveFooter, "the fallback list does not cover the footer");
  await click(version.point);
  const { open, source, close } = await evaluate(({ document }) => {
    const menu = document.querySelector("#menu");
    const source = menu.querySelector("#source");
    const { x, y, width, height } = menu.querySelector('form[method="dialog"] button').getBoundingClientRect();
    return { open: menu.open, source: [source.href, source.target], close: { x: x + width / 2, y: y + height / 2 } };
  });
  assert.equal(open, true);
  await click(close);
  const closed = await evaluate(({ document }) => !document.querySelector("#menu").open);
  const root = new URL("../", import.meta.url);
  const sha = existsSync(new URL(".git", root)) ? execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim() : null;
  assert.deepEqual({ ...result, closed, version: version.text, source }, { width: 390, height: 844, compact: true, closed: true,
    version: sha ? `RepoTown ${sha.slice(0, 7)}` : "RepoTown",
    source: [`https://github.com/githubnext/repotown${sha ? `/commit/${sha}` : ""}`, "_blank"],
    states: [["open", null], ["open", "draft"], ["open", "open"], ["closed", "merged"], [null, null]] });
});

test("the presenter can build R&D and reopen its cloud conversation without running an agent locally", {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 30000,
}, async t => {
  const tasks = [];
  const run = async (args, input) => {
    if (args[0] === "repo") return '{"nameWithOwner":"octo/city"}';
    if (args[1] === "user") return "octocat";
    if (args[0] === "agent-task") return "Checking the parser.\n\nBash: Run tests\n$ npm test\n<b>Passed</b>\n\nCloud output <b>literal</b>";
    if (input) {
      tasks.push(JSON.parse(input));
      return JSON.stringify({ id: `sample-${tasks.length}`, state: "queued" });
    }
    if (args[0] === "api") return JSON.stringify({ id: `sample-${tasks.length}`, state: "idle",
      sessions: [{ id: `session-${tasks.length}`, head_ref: "copilot/test", base_ref: "main" }] });
    return "[]";
  };
  const { server, presenter } = await startPreview({ port: 0, cwd: fileURLToPath(new URL("..", import.meta.url)), room: { host: "127.0.0.1", port: 0 }, city: { mode: "read", tasks: true, repo: "octo/city", run } });
  t.after(() => server.close());
  const browser = launch(chrome, []);
  t.after(() => browser.close());
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Page.enable");
  const loaded = new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
  await send("Page.navigate", { url: presenter });
  await loaded;
  const { root } = await send("DOM.getDocument");
  async function find(selector) {
    for (let i = 0; i < 100; i++) {
      const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector });
      if (nodeId) return nodeId;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.fail(`Missing ${selector}`);
  }
  async function key(selector, key) {
    await send("DOM.focus", { nodeId: await find(selector) });
    const code = key === "Enter" ? "Enter" : "KeyB", windowsVirtualKeyCode = key === "Enter" ? 13 : 66;
    await send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode, text: key === "Enter" ? "\r" : key });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode });
  }
  await key("canvas.ccity-gl", "b");
  await key(".ccity-build:not([hidden]) [data-kind=task]", "Enter");
  await find(".ccity-chat[open] textarea");
  await send("Input.insertText", { text: "Check the parser" });
  await key(".ccity-chat button[type=submit]", "Enter");
  const output = ".ccity-chat[open] .ccity-chat-log > div:nth-child(2) > div";
  const { node } = await send("DOM.describeNode", { nodeId: await find(output), depth: 1 });
  assert.equal(node.children[0].nodeValue, "Cloud output <b>literal</b>");
  await find(".ccity-chat-reasoning:not([open])");
  await key(".ccity-chat-tools:not([open]) summary", "Enter");
  const tool = await send("DOM.describeNode", { nodeId: await find(".ccity-chat-tools[open] pre"), depth: 1 });
  assert.equal(tool.node.children[0].nodeValue, "Bash: Run tests\n$ npm test\n<b>Passed</b>");
  await key('.ccity-chat .ccity-details-bar button[aria-label="Close conversation"]', "Enter");
  await key(".ccity button[data-id=lab-sample-1]", "Enter");
  await find(output);
  await find(".ccity-chat button[type=button]:not([hidden]):not(:disabled):not([aria-label])");
  await send("Input.insertText", { text: "Add a parser test" });
  await key(".ccity-chat textarea", "Enter");
  await find(".ccity-chat[open] .ccity-chat-log > div:nth-child(4)");
  assert.deepEqual(tasks[1], { prompt: "Add a parser test", head_ref: "copilot/test", base_ref: "main", create_pull_request: false });
});

cityTest("missing levels offer accessible themed recovery and capture startup traces without a viewer", async ({ evaluate, navigate, send }) => {
  const missing = '<img src=x onerror="window.injected=true">';
  for (const theme of ["night", "daylight"]) {
    await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 700, deviceScaleFactor: 1, mobile: false });
    await navigate(`?level=${encodeURIComponent(missing)}&theme=${theme}`);
    const result = await evaluate(window => {
      const failure = window.document.querySelector("#startup-error");
      window.document.querySelector("#trace button").click();
      const first = window.document.querySelector("#trace pre").textContent;
      window.document.querySelector("#trace button").click();
      return {
        title: window.document.title,
        heading: window.document.activeElement.id,
        scheme: window.document.documentElement.dataset.scheme,
        mounted: !!window.town || !!window.document.querySelector("canvas"),
        safe: !window.injected && !failure.querySelector("pre img"),
        details: failure.querySelector("pre").textContent,
        links: [...failure.querySelectorAll("a")].map(a => a.search),
        overflow: window.document.documentElement.scrollWidth > innerWidth || failure.scrollWidth > failure.clientWidth,
        trace: JSON.parse(first),
        repeat: first === window.document.querySelector("#trace pre").textContent,
      };
    });
    assert.deepEqual(result, {
      title: "Level not found · RepoTown", heading: "error-title", scheme: theme === "night" ? "dark" : "light",
      mounted: false, safe: true, details: `Unknown level: ${missing}`,
      links: theme === "night" ? ["", "?creative="] : ["?theme=daylight", "?creative=&theme=daylight"],
      overflow: false,
      trace: {
        state: null, navigation: null, events: { total: 0, items: [] },
        errors: { total: 1, items: [{ phase: "startup", message: `Unknown level: ${missing}` }] },
        entities: { total: 0, items: [] },
      },
      repeat: true,
    });
  }
  await navigate(await evaluate(({ document }) => document.querySelector("#startup-error a").search));
  assert.ok(await evaluate(({ document }) => !!document.querySelector("#menu.admission[open]")));
  await navigate("?level=create-issue&theme=daylight");
  await navigate(await evaluate(({ document }) => document.querySelector("#startup-error a:nth-child(2)").search));
  assert.ok(await evaluate(window => !!window.town?.viewer && window.document.documentElement.dataset.scheme === "light"));
});

cityTest("invalid config JSON still offers recovery and a working startup trace", async ({ evaluate, navigate }) => {
  await navigate("?config=not-json&theme=daylight");
  assert.deepEqual(await evaluate(({ document }) => {
    document.querySelector("#trace button").click();
    const trace = JSON.parse(document.querySelector("#trace pre").textContent);
    return [
      document.querySelector("#error-title").textContent,
      document.querySelector(".error-map span").textContent,
      document.documentElement.dataset.scheme,
      trace.state, trace.errors.items[0].phase,
      trace.errors.items[0].message === document.querySelector("#startup-error pre").textContent,
    ];
  }), ["This town couldn't open.", "!", "light", null, "startup", true]);
});

test("standalone City traces the configured game and reports invalid games", {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 30000,
}, async t => {
  const { server, url } = await startPreview({ port: 0 });
  t.after(() => server.close());
  const browser = launch(chrome, []);
  t.after(() => browser.close());
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Page.enable");
  async function play(config) {
    const loaded = new Promise(done => browser.on(e => {
      if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done();
    }));
    await send("Page.navigate", { url: config ? `${url}?config=${encodeURIComponent(JSON.stringify(config))}` : url });
    await loaded;
    const { root } = await send("DOM.getDocument", { depth: -1 });
    const select = async selector => (await send("DOM.querySelector", { nodeId: root.nodeId, selector })).nodeId;
    if (!await select("#trace button:disabled")) {
      const { model: { content } } = await send("DOM.getBoxModel", { nodeId: await select("#trace button") });
      for (const type of ["mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", { type, x: content[0] + 3, y: content[1] + 3, button: "left", clickCount: 1 });
      }
    }
    const { node } = await send("DOM.describeNode", { nodeId: await select("footer pre"), depth: 1 });
    return node.children[0]?.nodeValue;
  }
  const sample = JSON.parse(await play({}));
  assert.equal(sample.state.live, false);
  assert.ok(sample.state.npcs > 0);
  assert.equal(sample.navigation.navigationStep, sample.state.navigationStep);
  assert.equal(sample.navigation.minimap.layer, "status");
  const trace = JSON.parse(await play({ game: { game: "stroll", seed: "custom" }, data: { name: "example/custom" } }));
  assert.equal(trace.state.repo, "example/custom");
  assert.equal(trace.state.game, "stroll");
  assert.equal(trace.state.seed, "custom");
  assert.match(await play({ game: { game: "missing" } }), /not a defined game/);
  assert.match(await play({ game: null }), /Expected a game id/);
  assert.match(await play({ data: null }), /mount requires data/);
});

function sharedWindows(t) {
  const browser = launch(chrome, []);
  t.after(() => browser.close());
  return async function open(url) {
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => browser.send(method, params, sessionId);
    await send("Page.enable");
    const loaded = new Promise(done => browser.on(e => { if (e.sessionId === sessionId && e.method === "Page.loadEventFired") done(); }));
    await send("Page.navigate", { url });
    await loaded;
    return Object.assign(pageEvaluator(send), { close: () => browser.send("Target.closeTarget", { targetId }) });
  };
}

test("browser screens elect one host, replicate edits and hand off to a surviving viewer", {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 30000,
}, async t => {
  const { server, url } = await startPreview({ port: 0 });
  t.after(() => server.close());
  const open = sharedWindows(t);
  const wait = async ({ document, window }, players, issue) => {
    for (let i = 0; i < 100; i++) {
      const world = window.town?.viewer?.world;
      if (world?.connected && (!issue || world.model.byId.has(issue)) &&
          [...document.querySelectorAll(".ccity-bar button")].some(b => b.textContent === players)) return world.id;
      await new Promise(r => setTimeout(r, 50));
    }
    throw Error(document.body.innerText.slice(-500));
  };
  const edit = ({ town }, id) => town.viewer.world.transact([{ op: "put", key: `issues/${id}`, value: { id, title: id } }]);
  const a = await open(`${url}?screens=wall`);
  const first = await a(wait, "1 player");
  const b = await open(`${url}?screens=wall`);
  const second = await b(wait, "2 players");
  assert.notEqual(first, second);
  await b(edit, "from-b");
  assert.equal(await a(wait, "2 players", "from-b"), first);
  await a(edit, "from-a");
  assert.equal(await b(wait, "2 players", "from-a"), second);
  const c = await open(`${url}?screens=wall`);
  const third = await c(wait, "3 players", "from-a");
  await a.close();
  assert.equal(await b(wait, "2 players", "from-a"), second);
  await b(edit, "after-handoff");
  assert.equal(await c(wait, "2 players", "after-handoff"), third);
  assert.ok(await c(({ town }) => ["from-a", "from-b"].every(id => town.viewer.model.byId.has(id))));
  await c.close();
  assert.equal(await b(wait, "1 player", "after-handoff"), second);
});

test("two browsers play one shared city without a room", {
  skip: !chrome && "no Chrome/Chromium found (set CHROME_PATH)", timeout: 30000,
}, async t => {
  const { server, play, multiplayer } = await startPreview({ port: 0, copilotSdk: true, env: { REPO: "octo/demo" },
    multiplayer: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const open = sharedWindows(t);
  const ready = window => new Promise((done, fail) => {
    const end = Date.now() + 10000;
    (function poll() {
      const roster = [...window.document.querySelectorAll(".ccity-bar button")].find(b => / players?$/.test(b.textContent));
      if (window.town?.viewer && roster?.textContent === "2 players") return done({ hash: window.location.hash, stored: !!sessionStorage.getItem("repotown-join"),
        nav: window.document.querySelector("#menu nav").hidden, name: window.town.viewer.model.name });
      if (Date.now() > end) return fail(new Error("not joined: " + window.document.querySelector("footer pre").textContent));
      setTimeout(poll, 50);
    })();
  });
  const a = await open(play), b = await open(multiplayer.join);
  const joined = { hash: "", stored: true, nav: true, name: "repotown/shared" };
  assert.deepEqual(await a(ready), joined);
  assert.deepEqual(await b(ready), joined);
  assert.ok(await a(async ({ document }) => {
    for (let i=0; i<60 && !document.querySelector(".clover-toggle"); i++) await new Promise(r => setTimeout(r, 25));
    return !!document.querySelector(".clover-toggle") && !!sessionStorage.getItem("repotown-clover");
  }));
  // Joined players get only Clover's local commands, never the host's Copilot SDK key.
  assert.ok(await b(() => !sessionStorage.getItem("repotown-clover")));
  await a(({ town }) => {
    town.viewer.world.setPlanetarium({ id: "local.sky", contributes: [
      { id: "sky", point: "picker.views", view: { heading: "Local issues", filter: { kind: "issue" } } }
    ] });
    const data = town.viewer.world.data();
    town.viewer.update({ ...data, issues: [...data.issues, { id: "from-a", title: "Filed in browser A" }] });
  });
  assert.equal(await b(({ town }) => new Promise((done, fail) => {
    const end = Date.now() + 5000;
    (function poll() {
      const issue = town.viewer.model.byId.get("from-a");
      if (issue) return done(issue.label);
      if (Date.now() > end) return fail(new Error("B never saw A's issue"));
      setTimeout(poll, 50);
    })();
  })), "Filed in browser A");
  assert.equal(await a(({ town }) => town.viewer.model.byId.has("local.sky")), true);
  assert.equal(await b(({ town }) => town.viewer.model.byId.has("local.sky")), false);
});
