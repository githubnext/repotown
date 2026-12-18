import assert from "node:assert/strict";
import documentary from "../skills/repotown/references/documentary.json" with { type: "json" };
import { cityTest } from "./city-browser.mjs";

const film = `?cityTime&config=${encodeURIComponent(JSON.stringify(documentary))}`;

cityTest("documentary plates survive capture, split and wall masks, cuts and reduced motion", async ({ navigate, evaluate }) => {
  await navigate(film);
  const result = await evaluate(({ town, RepoTown }) => {
    const v = town.viewer, frame = v.world.frame;
    const layer = v.el.querySelector(".ccity-labels").getContext("2d");
    function plate(t) {
      v.mosaic.seek(t);
      v.snapshot();
      return v.mosaic.graphics().map(g => {
        if (!g.placement) throw Error(g.warnings.join("; "));
        const { x, y, w, h } = g.placement;
        const pixel = (u, v) => [...layer.getImageData(2 * (x + u), 2 * (y + v), 1, 1).data];
        return { accent: pixel(2, 2), background: pixel(8, h - 4), progress: g.progress, x, right: x + w, y };
      });
    }
    const [intro] = plate(0.1);
    v.cutScenes.play("dispatch:wall");
    const split = plate(1), wall = plate(v.mosaic.analysis()[1].transitionEnd + 1);
    const diagnostic = RepoTown.query(v.debugId, { what: "mosaic", offset: 1, limit: 1 });
    v.cutScenes.play("dispatch:incident");
    const [event] = plate(1);
    v.cutScenes.play("dispatch:journey");
    const [custom] = plate(v.mosaic.analysis()[1].transitionEnd + 1);
    return { intro, split, wall, event, custom, change: v.world.frame - frame,
      query: [diagnostic.graphics.length, diagnostic.timeline.items[0].at] };
  });
  assert.equal(result.change, 0);
  assert.deepEqual(result.query, [3, 5]);
  assert.equal(result.intro.progress, 1);
  assert.deepEqual(result.intro.accent, [95, 237, 131, 255]);
  assert.deepEqual(result.intro.background, [13, 17, 23, 255]);
  assert.deepEqual(result.event.accent, [255, 123, 114, 255]);
  assert.deepEqual(result.custom.background, [240, 246, 252, 255]);
  assert.ok(result.split[0].right < 600 && result.split[1].x > 600);
  assert.ok(result.wall[0].right < 800 && result.wall[1].x > 800 && result.wall[1].y < 400 && result.wall[2].y > 400);
  assert.deepEqual(result.wall[2].accent, [121, 192, 255, 255]);
});

cityTest("motion uses edit time, leaves transitions clear and defers captions in tiny panes", async ({ navigate, evaluate, send }) => {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await navigate(film);
  const phases = await evaluate(({ town, RepoTown }) => {
    const v = town.viewer;
    v.cutScenes.play("dispatch:wall");
    const edit = v.mosaic;
    const read = () => { v.snapshot(); return edit.graphics().map(g => g.progress); };
    const seek = t => { edit.seek(t); return read(); };
    const start = seek(0.25);
    RepoTown.advanceTime(v.debugId, { wall: 1 });
    const held = read();
    edit.play();
    RepoTown.advanceTime(v.debugId, { wall: 1 });
    const playing = read(), cut = edit.analysis()[1].at;
    const exit = seek(cut - 0.25), wipe = seek(cut + 1), replay = seek(0.25);
    return [start, held, playing, exit, wipe, replay];
  });
  assert.deepEqual(phases, [[0.5, 0.5], [0.5, 0.5], [1, 1], [0.5, 0.5], [], [0.5, 0.5]]);
  await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 600, deviceScaleFactor: 1, mobile: false });
  assert.deepEqual(await evaluate(async ({ town, requestAnimationFrame }) => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const v = town.viewer;
    v.mosaic.seek(v.mosaic.analysis()[1].transitionEnd + 1);
    v.snapshot();
    return v.mosaic.graphics().map(g => !!g.placement || !g.warnings.some(w => w.includes("Deferred")));
  }), [true, false, false]);
});

cityTest("graphic replacement is atomic and scoped to the owning extension", async ({ navigate, evaluate }) => {
  await navigate("?cityTime&config=%7B%7D");
  const result = await evaluate(({ town }) => {
    const v = town.viewer;
    const pack = tone => ({ version: 1, id: "local", contributes: [
      { id: "byline", point: "city.cutSceneGraphics", view: { fields: ["headline"], tone } },
      { id: "tour", point: "city.cutScenes", view: { title: "Film", scenes: [
        { at: 0, target: "m", graphics: [{ template: "byline", headline: "$name" }] },
      ] } },
    ] });
    const handle = v.ui.install(pack("agent"));
    const play = () => v.cutScenes.play("local:tour", { name: "Developer" });
    play();
    let message;
    try { handle.reload(pack("invalid")); } catch (err) { message = err.message; }
    const current = () => v.mosaic.analysis()[0].graphics[0].style.tone;
    const kept = current();
    handle.reload(pack("info"));
    const stopped = v.mosaic === null;
    play();
    const replaced = current();
    handle.dispose();
    return [message.includes("tone"), kept, stopped, replaced, v.mosaic];
  });
  assert.deepEqual(result, [true, "agent", true, "info", null]);
});
