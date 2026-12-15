import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";
import { contrast, skins } from "../src/engine/render/palette.js";

cityTest("numeric layers keep a keyboard-readable equivalent and visible canvas and WebGL keys", async ({ evaluate, send }) => {
  const result = await evaluate(async window => {
    const v = window.town.viewer;
    v.update({ name: "sample/metrics", pulls: [{ id: "low", title: "Clock", health: 0 }, { id: "high", title: "Tower", health: 100 }] });
    window.metrics = (name, field = "health") => ({ version: 1, id: "metrics", contributes: [
      { point: "minimap.layers", id: "heat", layer: { name: "Readings", query: "SELECT " + field + " AS value FROM pulls",
        palette: { name, min: 0, max: 100 }, town: { tint: 0 } } }
    ] });
    window.handle = v.ui.install(window.metrics("cividis"));
    v.minimap(true); v.minimapLayer("heat"); await window.frames2();
    const panel = v.el.querySelector(".ccity-minimap"), canvas = panel.querySelector("canvas");
    const dot = id => {
      const { x, y } = v.minimapLocate(id);
      return Array.from(canvas.getContext("2d").getImageData(x * canvas.width / canvas.clientWidth, y * canvas.height / canvas.clientHeight, 1, 1).data);
    };
    const pixels = async () => {
      const image = new Image(); image.src = v.snapshot(); await image.decode();
      const c = window.document.createElement("canvas"); c.width = image.width; c.height = image.height;
      const ctx = c.getContext("2d"); ctx.drawImage(image, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let matches = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] === 254 && data[i+1] === 232 && data[i+2] === 56) matches++;
      return matches;
    };
    const before = await pixels();
    panel.querySelector("input").click(); await window.frames2();
    const after = await pixels(), errors = [];
    for (const bad of [window.metrics("rainbow"), window.metrics("balance", "title")]) {
      try { window.handle.reload(bad); } catch (e) { errors.push(e.message); }
    }
    canvas.focus();
    return { renderer: v.stats().renderer, before, after, low: dot("low"), high: dot("high"), errors };
  });
  assert.equal(await evaluate(({ town }) => town.viewer.el.querySelector('.ccity-minimap [data-control="minimap.data"]') === null), true);
  assert.equal(result.renderer, "webgl");
  assert.ok(result.after > result.before, JSON.stringify(result));
  assert.deepEqual(result.low, [102, 105, 112, 255]);
  assert.deepEqual(result.high, [254, 232, 56, 255]);
  assert.match(result.errors[0], /palette.name.*metrics \/ heat/);
  assert.match(result.errors[1], /layer.query:.*numeric.*metrics \/ heat/);
  const press = async (key, code) => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", {
      type, key, windowsVirtualKeyCode: code, text: type === "keyDown" && key === "Enter" ? "\r" : "",
    });
    await evaluate(({ frames2 }) => frames2());
  };
  await press("Enter", 13);
  const { nodes } = await send("Accessibility.getFullAXTree");
  const names = nodes.filter(n => !n.ignored).map(n => n.name?.value);
  assert.ok(names.includes("Readings data"));
  assert.ok(names.some(text => /Clock.*: 0/.test(text)));
  assert.ok(names.some(text => /Tower.*: 100/.test(text)));
  await press("Escape", 27);
  assert.equal(await evaluate(({ document }) => document.activeElement.matches(".ccity-minimap canvas")), true);
  assert.deepEqual(await evaluate(async ({ town, handle, metrics, frames2 }) => {
    const v = town.viewer;
    handle.reload(metrics("balance")); await frames2();
    const at = v.minimapLocate("high"), c = v.el.querySelector(".ccity-minimap canvas");
    const pixel = [...c.getContext("2d").getImageData(at.x*c.width/c.clientWidth, at.y*c.height/c.clientHeight, 1, 1).data];
    handle.dispose();
    return [pixel, v.minimapLayer()];
  }), [[219, 109, 40, 255], "status"]);
});

cityTest("HUD text and categorical bars contrast with their rendered surfaces across skins", async ({ evaluate, send }) => {
  await evaluate(({ town }) => {
    town.viewer.ui.install({ version: 1, id: "visual", contributes: [
    { id: "badge", point: "alerts", widget: { type: "badge", value: "Delayed", tone: "agent" } },
    { id: "graph", point: "hud.widgets", widget: { type: "chart", label: "Samples", series: [1, 3, 2], palette: "categorical" } }
  ] }); return town.viewer.ui.ready;
  });
  for (const { tokens } of Object.values(skins)) {
    const result = await evaluate(async ({ town, frames2 }, tokens) => {
      const v = town.viewer, root = v.el.parentElement;
      root.style.cssText = "";
      for (const [key, value] of Object.entries(tokens)) root.style.setProperty(key, value);
      await frames2(); await v.ui.ready;
      const badge = [...v.el.querySelectorAll(".ccity-budget")].find(el => el.textContent === "Delayed");
      const chart = v.el.querySelector('[aria-label="Samples: 1, 3, 2"]');
      const rgb = css => css.match(/[0-9.]+/g).map(n => n / 255);
      // Resource-bar cells are transparent; the chart renders on the nearest painted surface.
      const surface = el => {
        for (; el; el = el.parentElement) {
          const color = getComputedStyle(el).backgroundColor;
          if (color === "rgba(0, 0, 0, 0)") continue;
          return color.startsWith("color(srgb") ? color.match(/[0-9.]+/g).slice(0, 3).map(Number) : rgb(color).slice(0, 3);
        }
      };
      return { ink: rgb(getComputedStyle(badge).color), bg: rgb(getComputedStyle(badge).backgroundColor),
        chart: surface(chart.parentElement),
        bars: [...chart.children].map(el => rgb(getComputedStyle(el).backgroundColor)) };
    }, tokens);
    assert.equal(result.bg.length, 3);
    assert.ok(contrast(result.ink, result.bg) >= 4.5, JSON.stringify(result));
    assert.equal(new Set(result.bars.map(String)).size, 3);
    for (const bar of result.bars) assert.ok(contrast(bar, result.chart) >= 3);
  }
  await send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
  assert.equal(await evaluate(async ({ frames2, town }) => {
    await frames2();
    const chart = town.viewer.el.querySelector('[aria-label="Samples: 1, 3, 2"]');
    return matchMedia("(forced-colors: active)").matches && chart.parentElement.innerText.includes("1, 3, 2") &&
      getComputedStyle(chart.firstChild).backgroundColor !== getComputedStyle(chart.parentElement).backgroundColor;
  }), true);
});
