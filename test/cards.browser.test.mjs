import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

async function openCardDemo(navigate, evaluate, search = "?demo&cards&cityTime") {
  await navigate(search);
  // The demo module can finish loading after the page's load event.
  assert.ok(await evaluate(async ({ document }) => {
    for (let i = 0; i < 120 && !document.querySelector(".card-handle"); i++)
      await new Promise(resolve => requestAnimationFrame(resolve));
    return !!document.querySelector(".card-handle");
  }), "Card demo did not finish dealing the opening hand");
}

cityTest("Planetariums draw independent copies, retain face edits and retire only the changed deck", async ({ navigate, evaluate }) => {
  const planetariums = ["north", "south"].map(id => ({ id, name: id, contributes: [
    { id: "sky", point: "city.decks", view: { title: "Night sky", cards: ["comet", "comet"] } },
    { id: "comet", point: "city.cards", view: { title: `${id} comet`, icon: "rocket" } },
  ] }));
  await navigate(`?cityTime&config=${encodeURIComponent(JSON.stringify({ data: { name: "local/sky", planetariums } }))}`);
  const result = await evaluate(async ({ town, RepoTown, document }) => {
    const v = town.viewer, { cards } = v;
    await v.planetariums.ready;
    const q = selector => document.querySelector(selector);
    const visible = () => Array.from(document.querySelectorAll(".card-zone .card-face strong"), el => el.textContent);
    const quiet = !q(".ccity-cards");
    const entries = RepoTown.query("town", { what: "ui", customOnly: true, match: "city.decks" }).contributions.items;
    v.inspect("north");
    const button = q('[data-deck="north:sky"]');
    const label = button.getAttribute("aria-label");
    button.click();
    q(".card-handle").click();
    q(".card-bottom .card-face").click();
    q(".card-action").click();
    cards.draw("north:sky");
    const unique = new Set(Array.from(document.querySelectorAll(".card-face"), el => el.dataset.key)).size;
    v.inspect("north");
    const exhausted = q('[data-deck="north:sky"]').disabled && cards.draw("north:sky").empty;
    v.closeInspector();
    cards.draw("south:sky");
    const state = RepoTown.toState(v.world.model);
    const update = async () => { v.update(state); await v.planetariums.sync(); };
    state.planetariums[0].contributes[1].view.title = "Revised";
    await update();
    const revised = [visible(), cards.remaining("north:sky")];
    state.planetariums[0].contributes[0].view.cards.pop();
    await update();
    const reset = [visible(), cards.remaining("north:sky"), cards.remaining("south:sky")];
    state.planetariums = [];
    await update();
    return { quiet, decks: entries.map(entry => entry.extension).sort(), label, unique, exhausted, revised, reset,
      removed: !q(".ccity-cards") && ![...cards.list(), ...cards.decks()].some(({ id }) => /^(north|south):/.test(id)) };
  });
  assert.deepEqual(result, { quiet: true, decks: ["north", "south"], label: "Draw from Night sky · 2 left", unique: 2,
    exhausted: true, revised: [["Revised", "Revised", "south comet"], 0], reset: [["south comet"], 1, 1], removed: true });
});

cityTest("tossing the last earned copy leaves no pile and retrying the award cannot recover it", async ({ evaluate }) => {
  const result = await evaluate(({ town, document }) => {
    const { ui, cards } = town.viewer;
    const handle = ui.install({ version: 1, id: "awards", contributes: [
      { id: "moon", point: "city.cards", view: { title: "Moon" } },
    ] });
    const award = () => cards.award("awards:moon", "night-1");
    const first = award();
    document.querySelector(".card-handle").click();
    document.querySelector(".card-face").click();
    document.querySelector('[data-swipe="down"]').click();
    const same = award() === first;
    const status = document.querySelector(".card-messages").textContent;
    const copies = document.querySelectorAll(".card-face").length;
    handle.dispose();
    return { same, status, copies, removed: !document.querySelector(".ccity-cards") };
  });
  assert.deepEqual(result, { same: true, status: "Tossed Moon", copies: 0, removed: true });
});

cityTest("tile cards show their terrain rendered with the installed tile design", async ({ evaluate }) => {
  const result = await evaluate(async ({ town, document }) => {
    town.viewer.cards.award("repotown.tilecards:water", "river");
    town.viewer.cards.award("repotown.npcs:mona", "maintainer");
    document.querySelector(".card-handle").click();
    const faces = [...document.querySelectorAll(".card-face")];
    const art = faces.map(face => face.querySelector(".card-art"));
    await Promise.all(art.filter(Boolean).map(img => img.decode()));
    return { water: art[0]?.src.slice(0, 22), width: art[0]?.naturalWidth > 0, npc: art[1] === null };
  });
  assert.deepEqual(result, { water: "data:image/png;base64,", width: true, npc: true });
});

cityTest("live demo deals quietly, rewards issue filing and moves individual copies over the same town", async ({ evaluate, navigate, send }) => {
  assert.equal(await evaluate(({ document }) => !!document.querySelector(".ccity-cards")), false);
  await openCardDemo(navigate, evaluate);
  const count = () => evaluate(({ document }) => [
    document.querySelector(".card-bottom .card-row").checkVisibility(),
    ...["bottom", "right"].map(side => document.querySelectorAll(`.card-${side} .card-face`).length),
    document.querySelectorAll(".ccity-cards .card-zone").length,
  ]);
  const advance = wall => evaluate(({ RepoTown }, wall) => { RepoTown.advanceTime("town", { wall }); }, wall);
  await advance(9.9);
  assert.deepEqual(await count(), [false, 3, 0, 2]);
  await advance(0.1);
  assert.deepEqual(await count(), [false, 4, 0, 2]);
  assert.deepEqual(await evaluate(({ document }) => {
    const count = document.querySelector(".card-count");
    return [count.textContent, count.getAnimations({ subtree: true }).length];
  }), ["4", 0]);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "i", code: "KeyI" });
  await evaluate(({ document }) => {
    const title = document.querySelector(".ccity-is-name");
    title.value = "Map the walking trails";
    title.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector('[data-control="issue.submit"]').click();
  });
  await advance(0.1);
  assert.deepEqual(await count(), [false, 5, 0, 2]);
  assert.match(await evaluate(({ document }) => document.querySelector(".card-messages").innerText), /Received Trailblazer/);
  // Filing zooms to the new issue. Return to town scale to see the active cards.
  await evaluate(({ document }) => document.querySelector(".ccity-gl").focus());
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "0", code: "Digit0" });
  assert.deepEqual(await evaluate(({ document, RepoTown }) => {
    const q = selector => document.querySelector(selector);
    const canvas = q(".ccity-gl"), before = canvas.getBoundingClientRect();
    q(".card-handle").click();
    const first = q(".card-bottom .card-face");
    first.click();
    const play = q(".card-action");
    play.focus();
    RepoTown.advanceTime("town", { wall: 60 });
    const focused = document.activeElement === play;
    play.click();
    const moved = q(".card-right .card-face");
    const after = canvas.getBoundingClientRect();
    return [focused, moved.dataset.key === first.dataset.key, document.activeElement === moved,
      canvas === q(".ccity-gl"), before.width === after.width, before.height === after.height];
  }), [true, true, true, true, true, true]);
  assert.deepEqual(await count(), [true, 9, 1, 2]);
  assert.equal(await evaluate(({ document }) => !!document.querySelector(".card-exit")), false);
  await evaluate(({ document }) => document.querySelector(".card-handle").click());
  const projected = () => evaluate(({ document, RepoTown, town }) => {
    RepoTown.advanceTime("town", { wall: 0 });
    const card = document.querySelector(".card-right .card-face"), rect = card.getBoundingClientRect();
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    const labels = document.querySelector(".ccity-labels"), scale = labels.width / labels.clientWidth;
    const pixel = labels.getContext("2d").getImageData(x * scale, y * scale, 1, 1).data;
    const { pitch, zoom } = town.viewer.camera();
    const { a, b, c, d } = new DOMMatrix(getComputedStyle(card).transform);
    const beside = labels.getContext("2d").getImageData((x + a * card.offsetWidth) * scale, (y + b * card.offsetWidth) * scale, 1, 1).data;
    const units = (dx, dy, size) => Math.hypot(dx, dy / Math.sin(pitch * Math.PI / 180)) * size / zoom;
    return { x, y, width: rect.width, painted: pixel[3] === 255 && beside[3] === 0,
      hit: document.elementFromPoint(x, y)?.closest("button") === card,
      footprint: [units(a, b, card.offsetWidth), units(c, d, card.offsetHeight)].map(n => Number(n.toFixed(3))) };
  });
  const near = await projected();
  assert.ok(near.painted && near.hit && near.x > 600 && near.y > 400);
  assert.deepEqual(near.footprint, [2, 3]);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "r", code: "KeyR" });
  const rotated = await projected();
  assert.ok(rotated.painted && rotated.hit && rotated.x < 600);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "-", code: "Minus" });
  const zoomed = await projected();
  assert.ok(zoomed.painted && zoomed.hit && zoomed.width < rotated.width);
  assert.deepEqual(zoomed.footprint, [2, 3]);
  for (const type of ["mousePressed", "mouseReleased"])
    await send("Input.dispatchMouseEvent", { type, x: zoomed.x, y: zoomed.y, button: "left", clickCount: 1 });
  assert.equal(await evaluate(({ document }) => document.querySelector(".card-action").textContent), "Toss");
  await evaluate(({ document }) => document.querySelector(".card-selected .card-face").click());
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate(async ({ document, town, RepoTown }) => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    town.viewer.fit();
    RepoTown.advanceTime("town", { wall: 0 });
    const rect = document.querySelector(".card-right .card-face").getBoundingClientRect();
    document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2).closest("button").click();
  });
  assert.equal(await evaluate(({ document }) => {
    const action = document.querySelector(".card-right .card-selected .card-action"), rect = action.getBoundingClientRect();
    return document.elementFromPoint(rect.x + 8, rect.bottom - 2) === action && rect.bottom < document.querySelector("main footer").getBoundingClientRect().top;
  }), true);
  await evaluate(({ document }) => document.querySelector(".card-action").click());
  assert.deepEqual(await count(), [false, 9, 0, 2]);
  assert.equal(await evaluate(({ document }) => document.activeElement === document.querySelector(".card-handle")), true);
});

cityTest("hand and world cards share a subtly tinted surface in both themes", async ({ evaluate, navigate }) => {
  for (const theme of ["night", "daylight"]) {
    await openCardDemo(navigate, evaluate, `?demo&cards&cityTime&theme=${theme}`);
    const { paper, ground, world } = await evaluate(({ document, RepoTown }) => {
      const q = selector => document.querySelector(selector);
      q(".card-handle").click();
      q(".card-bottom .card-face").click();
      q(".card-action").click();
      RepoTown.advanceTime("town", { wall: 0 });
      const canvas = q(".ccity-labels"), scale = canvas.width / canvas.clientWidth;
      const card = q(".card-right .card-face"), { a, b, c, d, e, f } = new DOMMatrix(getComputedStyle(card).transform);
      const x = e + a * card.offsetWidth * 0.12 + c * card.offsetHeight * 0.14;
      const y = f + b * card.offsetWidth * 0.12 + d * card.offsetHeight * 0.14;
      const ground = Array.from(canvas.getContext("2d").getImageData(x * scale, y * scale, 1, 1).data);
      const ctx = document.createElement("canvas").getContext("2d");
      function fill(selector) {
        ctx.fillStyle = getComputedStyle(q(selector)).backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data);
      }
      return { paper: fill(".card-bottom .card-slot"), ground, world: fill(".ccity") };
    });
    assert.equal(ground[3], 255);
    assert.ok(paper.every((channel, i) => Math.abs(channel - ground[i]) <= 2), theme);
    const difference = Math.abs(paper[1] - world[1]);
    assert.ok(difference > 10 && difference < 40, theme);
  }
});

cityTest("a draw ticks and bumps just the count on the retracted hand", async ({ evaluate, navigate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await openCardDemo(navigate, evaluate);
  const result = await evaluate(({ document, RepoTown }) => {
    const count = document.querySelector(".card-count"), handle = document.querySelector(".card-handle");
    handle.focus();
    RepoTown.advanceTime("town", { wall: 9.9 });
    const width = () => count.getBoundingClientRect().width;
    const before = width(), initial = count.getAnimations({ subtree: true }).length;
    RepoTown.advanceTime("town", { wall: 0.1 });
    const animations = count.getAnimations({ subtree: true });
    const reading = () => getComputedStyle(count.querySelector(".ccity-reel"), "::before").content;
    const start = reading();
    for (const animation of animations) {
      animation.pause();
      animation.currentTime = animation.effect.getTiming().duration * 0.65;
    }
    const increased = width() > before, end = reading();
    for (const animation of animations) animation.finish();
    return [initial, start, end, count.textContent, increased, width() === before,
      document.activeElement === handle, handle.getAttribute("aria-expanded")];
  });
  assert.deepEqual(result, [0, '"3"', '"4"', "4", true, true, true, "false"]);
});

cityTest("selecting a card lifts and outlines it with inline actions that slide in and out", async ({ evaluate, navigate, send }) => {
  await openCardDemo(navigate, evaluate);
  await evaluate(({ document }) => {
    document.querySelector(".card-handle").click();
    document.querySelector(".card-bottom .card-face").click();
  });
  assert.equal(await evaluate(({ document }) => document.querySelector(".card-actions").getAnimations().length), 0);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  assert.equal(await evaluate(({ document }) => document.activeElement.textContent), "Play");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate(({ document }) => document.activeElement === document.querySelector(".card-bottom .card-face") &&
    !document.querySelector(".card-actions")), true);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const result = await evaluate(({ document }) => {
    const face = document.activeElement, slot = face.parentElement;
    const top = slot.getBoundingClientRect().top;
    function travel() {
      const actions = slot.querySelector(".card-actions"), [animation] = actions.getAnimations();
      animation.pause();
      animation.currentTime = 0;
      const start = actions.getBoundingClientRect().top;
      animation.currentTime = animation.effect.getTiming().duration * 0.75;
      const distance = actions.getBoundingClientRect().top - start;
      animation.finish();
      return distance;
    }
    face.click();
    const up = travel() < 0, rect = slot.getBoundingClientRect();
    const highlighted = rect.top < top && parseFloat(getComputedStyle(slot).outlineWidth) >= 3;
    const inline = !document.querySelector(".ccity-cards [role=dialog]") && Array.from(slot.querySelectorAll("button.card-action"), button => {
      const box = button.getBoundingClientRect();
      return box.left >= rect.left && box.right <= rect.right && box.top >= rect.top && box.bottom <= rect.bottom && button.textContent;
    });
    face.click();
    return { up, highlighted, inline, down: travel() > 0, inert: slot.querySelector(".card-actions").inert,
      selected: face.getAttribute("aria-pressed") };
  });
  assert.deepEqual(result, { up: true, highlighted: true, inline: ["Play", "Toss"], down: true, inert: true, selected: "false" });
});

cityTest("Play slides up and Toss slides down without delaying focus or closing the hand", async ({ evaluate, navigate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await openCardDemo(navigate, evaluate);
  await evaluate(async ({ document }) => {
    document.querySelector(".card-handle").click();
    await Promise.all(document.querySelector(".card-bottom .card-row").getAnimations().map(a => a.finished));
  });
  for (const action of ["Play", "Toss"]) {
    const result = await evaluate(async ({ document, RepoTown }, action) => {
      const first = document.querySelector(".card-bottom .card-face");
      first.click();
      RepoTown.advanceTime("town", { wall: 10 });
      const quiet = !document.querySelector(".card-exit");
      Array.from(document.querySelectorAll(".card-action")).find(button => button.textContent === action).click();
      const exit = document.querySelector(".card-exit");
      const moved = document.querySelector(`.card-zone .card-face[data-key="${first.dataset.key}"]`);
      const focused = action === "Play" ? document.activeElement === moved && !!moved.closest(".card-right") :
        !moved && document.activeElement === document.querySelector(".card-handle");
      const slides = exit.getAnimations({ subtree: true });
      const downward = slides.map(animation => {
        animation.pause();
        animation.currentTime = 0;
        const top = animation.effect.target.getBoundingClientRect().top;
        animation.currentTime = animation.effect.getTiming().duration / 2;
        return animation.effect.target.getBoundingClientRect().top > top;
      });
      const inert = exit.inert;
      for (const animation of slides) animation.finish();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return { quiet, focused, inert, downward, removed: !exit.isConnected, open: document.querySelector(".card-bottom .card-row").checkVisibility() };
    }, action);
    assert.deepEqual(result, { quiet: true, focused: true, inert: true, downward: [action === "Toss"], removed: true, open: true });
  }
});

cityTest("vertical swipes move one hand card; short, cancelled and horizontal gestures leave it alone", async ({ evaluate, navigate, send }) => {
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await openCardDemo(navigate, evaluate);
  await evaluate(({ document }) => document.querySelector(".card-handle").click());
  const swipe = async (dx, dy, cancel = false) => {
    const { x, y, id } = await evaluate(({ document }) => {
      const face = document.querySelector(".card-bottom .card-face");
      const rect = face.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, id: face.dataset.key };
    });
    const touch = (type, touchPoints) => send("Input.dispatchTouchEvent", { type, touchPoints });
    await touch("touchStart", [{ x, y }]);
    for (const t of [0.4, 0.75, 1]) await touch("touchMove", [{ x: x + dx * t, y: y + dy * t }]);
    await touch(cancel ? "touchCancel" : "touchEnd", []);
    return id;
  };
  const state = () => evaluate(({ document }) => ({
    hand: document.querySelector(".card-count").textContent,
    played: document.querySelector(".card-right .card-face")?.dataset.key,
    selected: !!document.querySelector(".card-selected"),
  }));
  await swipe(0, -30);
  await swipe(4, 75, true);
  await swipe(-85, -10);
  assert.deepEqual(await state(), { hand: "3", selected: false });
  assert.ok(await evaluate(({ document }) => document.querySelector(".card-bottom .card-row").scrollLeft > 0));
  await evaluate(({ document }) => { document.querySelector(".card-bottom .card-row").scrollLeft = 0; });
  const played = await swipe(5, -85);
  assert.deepEqual(await state(), { hand: "2", played, selected: false });
  await evaluate(({ document }) => document.querySelector(".card-bottom .card-face").click());
  const tossed = await swipe(-4, 85);
  assert.deepEqual(await state(), { hand: "1", played, selected: false });
  assert.equal(await evaluate(({ document }, id) => !!document.querySelector(`.card-face[data-key="${id}"]`), tossed), false);
});

cityTest("a drag uses the host's current action and snaps back on rejection", async ({ evaluate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const { x, y, top } = await evaluate(async window => {
    const { createCardTable } = await import(new URL("/engine/modules/cards/table.js", location.href).href);
    const map = window.document.createElement("div");
    map.className = "ccity";
    map.style.cssText = "position:fixed;inset:0;z-index:10";
    window.document.body.append(map);
    window.intents = [];
    const table = createCardTable(map, intent => {
      window.intents.push(intent);
      window.publish(false);
    });
    window.publish = disabled => table.update({ zones: [{ id: "hand", placement: "bottom", label: "Hand",
      cards: [{ id: "copy", title: "Custom card", actions: [{ id: "offer", label: "Offer", swipe: "up", disabled }] }] }] });
    window.publish(false);
    map.querySelector(".card-handle").click();
    await Promise.all(map.querySelector(".card-row").getAnimations().map(animation => animation.finished));
    const face = map.querySelector(".card-face");
    face.click();
    await Promise.all(map.querySelector(".card-actions").getAnimations().map(animation => animation.finished));
    const rect = face.getBoundingClientRect();
    return { x: rect.left + 50, y: rect.top + 100, top: rect.top };
  });
  for (const disable of [true, false]) {
    await evaluate(window => window.publish(false));
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: y - 72, button: "left", buttons: 1 });
    const dragged = await evaluate(({ document }) => document.querySelector(".card-selected .card-face").getBoundingClientRect().top);
    assert.ok(dragged < top);
    if (disable) await evaluate(window => window.publish(true));
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y: y - 72, button: "left", clickCount: 1 });
    assert.deepEqual(await evaluate(async ({ document }) => {
      const slot = document.querySelector(".card-selected");
      await Promise.all(slot.getAnimations().map(animation => animation.finished));
      return [slot.querySelector(".card-face").getBoundingClientRect().top, !!document.querySelector(".card-exit")];
    }), [top, false]);
  }
  assert.deepEqual(await evaluate(window => window.intents), [{ type: "card-action", cardId: "copy", zoneId: "hand", actionId: "offer" }]);
});

cityTest("the hand slides up and down above a fixed handle and skips motion when requested", async ({ evaluate, navigate, send }) => {
  await openCardDemo(navigate, evaluate);
  const toggle = () => evaluate(async ({ document }) => {
    const row = document.querySelector(".card-bottom .card-row"), handle = document.querySelector(".card-handle");
    const top = handle.getBoundingClientRect().top;
    handle.click();
    const animations = row.getAnimations();
    const slide = animations.find(animation => animation.transitionProperty === "transform");
    const positions = [];
    if (slide) {
      slide.pause();
      for (const fraction of [0, 0.5, 0.99]) {
        slide.currentTime = slide.effect.getTiming().duration * fraction;
        positions.push(row.getBoundingClientRect().top);
      }
    }
    for (const animation of animations) animation.finish();
    await Promise.all(animations.map(animation => animation.finished));
    return { positions, visible: row.checkVisibility(), fixed: handle.getBoundingClientRect().top === top,
      focused: document.activeElement === handle, inert: row.inert };
  });
  assert.deepEqual(await toggle(), { positions: [], visible: true, fixed: true, focused: true, inert: false });
  assert.deepEqual(await toggle(), { positions: [], visible: false, fixed: true, focused: true, inert: true });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const up = await toggle(), down = await toggle();
  const [start, middle, end] = up.positions, [from, midway, to] = down.positions;
  assert.ok(start > middle && middle > end && up.fixed && up.visible && up.focused && !up.inert);
  assert.ok(from < midway && midway < to && down.fixed && !down.visible && down.focused && down.inert);
});

cityTest("custom views send opaque intents; rejected and invalid updates leave cards in place", async ({ evaluate }) => {
  const result = await evaluate(async ({ document }) => {
    const { createCardTable } = await import(new URL("/engine/modules/cards/table.js", location.href).href);
    const intents = [];
    const map = document.querySelector(".ccity-map"), table = createCardTable(map, intent => intents.push(intent));
    const card = { id: "copy", title: "<img src=x>", body: "A custom face", fields: [{ label: "Effort", value: 2 }],
      actions: [{ id: "offer", label: "Offer review" }] };
    const zone = { id: "inbox", label: "Inbox", placement: "left", cards: [card, { id: "hidden", face: "down" }] };
    table.update({ zones: [zone] });
    const first = map.querySelector(".card-face");
    first.click();
    map.querySelector(".card-action").click();
    table.update({ zones: [zone], status: "Rejected" });
    const face = first.textContent, markup = !!first.querySelector("img");
    const retained = first.getAttribute("aria-pressed") === "true" && first.nextElementSibling.textContent === "Offer review";
    let error;
    try { table.update({ zones: [{ ...zone, cards: [card, card] }] }); } catch (e) { error = e.message; }
    first.parentElement.nextElementSibling.querySelector(".card-face").click();
    const hidden = map.querySelector(".card-selected").textContent, same = first === map.querySelector(".card-face");
    table.destroy();
    return { intents, face, markup, retained, hidden, same, error };
  });
  assert.deepEqual(result.intents, [{ type: "card-action", cardId: "copy", zoneId: "inbox", actionId: "offer" }]);
  assert.match(result.face, /<img src=x>.*Effort: 2/);
  assert.equal(result.markup, false);
  assert.equal(result.retained, true);
  assert.match(result.error, /duplicate/);
  assert.equal(result.same, true);
  assert.equal(result.hidden, "Face down");
});

cityTest("card skins: tone, pattern and gem reach the face; unknown styles are rejected", async ({ evaluate }) => {
  const result = await evaluate(async ({ document }) => {
    const { createCardTable } = await import(new URL("/engine/modules/cards/table.js", location.href).href);
    const map = document.querySelector(".ccity-map"), table = createCardTable(map, () => {});
    const card = { id: "fix", title: "Hotfix", tone: "warn", pattern: "stripes", gem: "Risk",
      fields: [{ label: "Cost", value: 1 }, { label: "Risk", value: 3, icon: "shield" }, { label: "Constructor", value: 2 }] };
    table.update({ zones: [{ id: "hand", label: "Hand", placement: "bottom", cards: [card] }] });
    const slot = map.querySelector(".card-slot"), gem = slot.querySelector(".card-cost").textContent;
    const errors = [];
    for (const bad of [{ tone: "neon" }, { pattern: "plaid" }, { fields: [{ label: "Risk", value: 1, icon: "nope" }] }]) {
      try { table.update({ zones: [{ id: "hand", label: "Hand", placement: "bottom", cards: [{ ...card, ...bad }] }] }); }
      catch (e) { errors.push(e.message); }
    }
    table.destroy();
    return { tone: slot.dataset.tone, pattern: slot.dataset.pattern, gem, errors };
  });
  assert.equal(result.tone, "warn");
  assert.equal(result.pattern, "stripes");
  assert.equal(result.gem, "Risk: 3");
  assert.equal(result.errors.length, 3);
});
