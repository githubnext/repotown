import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";

cityTest("live demo deals quietly, rewards issue filing and moves individual copies over the same town", async ({ evaluate, navigate, send }) => {
  assert.equal(await evaluate(({ document }) => !!document.querySelector(".ccity-cards")), false);
  await navigate("?demo&cards&cityTime");
  const count = () => evaluate(({ document }) => [
    document.querySelector(".card-bottom .card-row").checkVisibility(),
    ...["bottom", "left", "right"].map(side => document.querySelectorAll(`.card-${side} .card-face`).length),
  ]);
  const advance = wall => evaluate(({ RepoTown }, wall) => { RepoTown.advanceTime("town", { wall }); }, wall);
  await advance(9.9);
  assert.deepEqual(await count(), [false, 3, 0, 0]);
  await advance(0.1);
  assert.deepEqual(await count(), [false, 4, 0, 0]);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "i", code: "KeyI" });
  await evaluate(({ document }) => {
    const title = document.querySelector(".ccity-is-name");
    title.value = "Map the walking trails";
    title.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector('[data-control="issue.submit"]').click();
  });
  await advance(0.1);
  assert.deepEqual(await count(), [false, 5, 0, 0]);
  assert.match(await evaluate(({ document }) => document.querySelector(".card-messages").innerText), /Received Trailblazer/);
  // Filing zooms to the new issue. Return to town scale to see both world edges.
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
    const moved = q(".card-left .card-face");
    const after = canvas.getBoundingClientRect();
    return [focused, moved.dataset.key === first.dataset.key, document.activeElement === moved,
      canvas === q(".ccity-gl"), before.width === after.width, before.height === after.height];
  }), [true, true, true, true, true, true]);
  assert.deepEqual(await count(), [true, 9, 1, 0]);
  await evaluate(({ document }) => document.querySelector(".card-handle").click());
  const projected = () => evaluate(({ document, RepoTown, town }) => {
    RepoTown.advanceTime("town", { wall: 0 });
    const card = document.querySelector(".card-left .card-face"), rect = card.getBoundingClientRect();
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    const labels = document.querySelector(".ccity-labels"), scale = labels.width / labels.clientWidth;
    const pixel = labels.getContext("2d").getImageData(x * scale, y * scale, 1, 1).data;
    const { pitch, zoom } = town.viewer.camera();
    const { a, b, c, d } = new DOMMatrix(getComputedStyle(card).transform);
    const felt = labels.getContext("2d").getImageData((x + a * card.offsetWidth) * scale, (y + b * card.offsetWidth) * scale, 1, 1).data;
    const units = (dx, dy, size) => Math.hypot(dx, dy / Math.sin(pitch * Math.PI / 180)) * size / zoom;
    const mat = felt[3] === 255 && felt[1] !== pixel[1] && Math.max(...felt.slice(0, 3)) - Math.min(...felt.slice(0, 3)) < 16;
    return { x, y, width: rect.width, painted: pixel[3] === 255, mat,
      hit: document.elementFromPoint(x, y)?.closest("button") === card,
      footprint: [units(a, b, card.offsetWidth), units(c, d, card.offsetHeight)].map(n => Number(n.toFixed(3))) };
  });
  const left = await projected();
  assert.ok(left.mat && left.painted && left.hit && left.x < 600);
  assert.deepEqual(left.footprint, [2, 3]);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "r", code: "KeyR" });
  const right = await projected();
  assert.ok(right.mat && right.painted && right.hit && right.x > 600);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "-", code: "Minus" });
  const zoomed = await projected();
  assert.ok(zoomed.mat && zoomed.painted && zoomed.hit && zoomed.width < right.width);
  assert.deepEqual(zoomed.footprint, [2, 3]);
  for (const type of ["mousePressed", "mouseReleased"])
    await send("Input.dispatchMouseEvent", { type, x: zoomed.x, y: zoomed.y, button: "left", clickCount: 1 });
  await evaluate(({ document }) => document.querySelector(".card-action").click());
  assert.deepEqual(await count(), [false, 9, 0, 1]);
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate(async ({ document, town, RepoTown }) => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    town.viewer.fit();
    RepoTown.advanceTime("town", { wall: 0 });
    const rect = document.querySelector(".card-right .card-face").getBoundingClientRect();
    document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2).closest("button").click();
  });
  assert.equal(await evaluate(({ document }) => {
    const action = document.querySelector(".card-action"), rect = action.getBoundingClientRect();
    return document.elementFromPoint(rect.x + 8, rect.bottom - 2) === action && rect.bottom < document.querySelector("main footer").getBoundingClientRect().top;
  }), true);
  await evaluate(({ document }) => document.querySelector(".card-action").click());
  assert.deepEqual(await count(), [false, 10, 0, 0]);
  assert.equal(await evaluate(({ document }) => document.activeElement === document.querySelector(".card-handle")), true);
});

cityTest("the hand slides up and down above a fixed handle and skips motion when requested", async ({ evaluate, navigate, send }) => {
  await navigate("?demo&cards&cityTime");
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
    const detail = map.querySelector(".card-detail");
    const face = detail.textContent, markup = !!detail.querySelector("img");
    let error;
    try { table.update({ zones: [{ ...zone, cards: [card, card] }] }); } catch (e) { error = e.message; }
    first.nextElementSibling.click();
    const hidden = detail.textContent, same = first === map.querySelector(".card-face");
    table.destroy();
    return { intents, face, markup, hidden, same, error };
  });
  assert.deepEqual(result.intents, [{ type: "card-action", cardId: "copy", zoneId: "inbox", actionId: "offer" }]);
  assert.match(result.face, /<img src=x>.*Effort: 2/);
  assert.equal(result.markup, false);
  assert.match(result.error, /duplicate/);
  assert.equal(result.same, true);
  assert.equal(result.hidden, "Face down");
});
