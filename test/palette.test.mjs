import assert from "node:assert/strict";
import { test } from "node:test";
import { categorical, contrast, INK, luminance, readable, rgbHex, scaleColor, scales, semanticColors, skins, tones } from "../src/engine/render/palette.js";
import { validate } from "../src/engine/ui/manifest.js";
import { drawDistrictLot } from "../src/engine/render/lots.js";
import { FACTIONS, factionHues, factionOfDistrict, factionTheme } from "../src/engine/render/factions.js";
import { buffer, STRIDE } from "../src/engine/render/mesh.js";
import { mix } from "../src/engine/render/style.js";
import schema from "../src/engine/ui/extension.schema.json" with { type: "json" };
import hud from "../src/engine/ui/hud.json" with { type: "json" };
import brands from "../src/engine/ui/brands.json" with { type: "json" };
import scanning from "../src/engine/ui/code-scanning.json" with { type: "json" };
import source from "../src/engine/ui/source.json" with { type: "json" };
import french from "../src/engine/ui/fr.json" with { type: "json" };

// Machado et al., severity 1.0, on linear sRGB. The separation floor is
// a regression guard for these three samples, not a WCAG criterion.
const simulations = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
function simulate(rgb, matrix) {
  const linear = rgb.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return matrix.map(row => Math.max(0, Math.min(1, row.reduce((sum, v, i) => sum + v * linear[i], 0))));
}

for (const [name, { tokens, scheme }] of Object.entries(skins)) {
  test(`${name}: semantic text, graphics and categorical separation`, () => {
    const bg = rgbHex(tokens["--ui-bg"]);
    const theme = semanticColors(key => tokens[key], scheme === "light", bg);
    for (const tone of tones) assert.ok(contrast(theme[tone], bg) >= 4.5, tone);
    for (const key of ["--ui-hi", "--ui-fg"]) assert.ok(contrast(rgbHex(tokens[key]), bg) >= 4.5, key);
    const colors = categorical(bg);
    for (const color of colors) assert.ok(contrast(color, bg) >= 3);
    for (const [kind, matrix] of Object.entries(simulations)) {
      const samples = colors.map(c => simulate(c, matrix));
      for (const [i, a] of samples.entries()) for (const b of samples.slice(i + 1))
        assert.ok(Math.hypot(...a.map((v, j) => v - b[j])) > 0.1, `${kind}: ${a} vs ${b}`);
    }
  });
}

test("numeric scales are ordered, bounded, and contrast with the painted map rim", () => {
  assert.deepEqual(Object.keys(scales), schema.definitions.layer.properties.palette.properties.name.enum);
  for (const [name, colors] of Object.entries(scales)) {
    const domain = { name, min: -10, max: 10 };
    assert.equal(scaleColor(domain, -11), colors[0]);
    assert.equal(scaleColor(domain, 11), colors.at(-1));
    assert.equal(scaleColor(domain, 0), colors[Math.floor(colors.length / 2)]);
    for (const [i, c] of colors.entries()) {
      assert.ok(contrast(c, INK) >= 3);
      if (i) assert.equal(luminance(c) > luminance(colors[i - 1]), name === "cividis" || i < colors.length / 2);
    }
  }
  assert.equal(contrast([0, 0, 0], [1, 1, 1]), 21);
  for (const bg of [INK, rgbHex("#777777"), [1, 1, 1]]) assert.ok(contrast(readable(bg, bg), bg) >= 4.5);
});

test("district patterns contrast with the final tinted WebGL ground, not the untinted token", () => {
  const T = { ground: INK, info: rgbHex("#4493f8") };
  for (const tint of [0, 0.35, 1]) {
    const solid = buffer();
    const c = color => [...mix(color, T.info, tint), 1, 0];
    drawDistrictLot({ T, solid, c, born: -1000 }, { tone: "info", pattern: "grid", scenes: ["lawn"] }, 0, 0, 0, true);
    const mesh = solid.view();
    const paint = vertex => {
      const offset = vertex * STRIDE + 6;
      assert.equal(mesh[offset + 3], 1, "opaque");
      assert.equal(mesh[offset + 4], 1, "unshaded");
      return Array.from(mesh.slice(offset, offset + 3), v => Math.round(v * 255) / 255);
    };
    assert.ok(contrast(paint(0), paint(6)) >= 3);
  }
});

test("validate shipped palettes and reject inaccessible or ambiguous extension styles", () => {
  for (const pack of [brands, hud, scanning, source, french]) validate(pack, new Set());
  const check = entry => validate({ version: 1, id: "sample", contributes: [{ id: "metric", ...entry }] }, new Set());
  const layer = patch => check({ point: "minimap.layers", layer: { name: "Health", query: "SELECT health AS value FROM pulls", ...patch } });
  const palette = { name: "balance", min: -1, max: 1 };
  layer({ palette });
  layer({ query: "SELECT state AS status FROM pulls", tones: { draft: "accent" } });
  for (const patch of [{ name: "rainbow" }, { min: 1 }, { max: 1e10 }, { colors: ["red"] }])
    assert.throws(() => layer({ palette: { ...palette, ...patch } }), /palette.*sample \/ metric/);
  assert.throws(() => layer({ palette, tones: {} }), /palette/);
  assert.throws(() => layer({ palette, query: "SELECT state AS status FROM pulls" }), /value column/);
  assert.throws(() => layer({ theme: "other" }), /theme.*sample \/ metric/);
  const chart = patch => check({ point: "hud.widgets", widget: { type: "chart", palette: "categorical", label: "Builds", series: [1, 2], ...patch } });
  chart({});
  for (const patch of [{ label: " " }, { tone: "info" }, { palette: "cividis" }, { series: [0, 1, 2, 3] }])
    assert.throws(() => chart(patch), TypeError);
  assert.throws(() => check({ point: "brands", brand: { paths: ["M0 0L2 2"], fg: "#ffffff", bg: "#eeeeee" } }),
    /brand.fg:.*3:1.*sample \/ metric/);
});

test("factions dress each product's buildings and districts in distinct hues without changing state colours", () => {
  const hues = factionHues(() => "", (_, fallback) => rgbHex(fallback));
  assert.equal(new Set(Object.values(FACTIONS).map(f => f.hue)).size, Object.keys(FACTIONS).length);
  assert.equal(factionHues(() => "", rgbHex, true), null, "forced colours keep the system palette");
  const T = { building: [0.3, 0.3, 0.3], roof: [0.25, 0.25, 0.25], ground: INK, park: INK, run: [1, 0.7, 0], ok: [0, 1, 0], factions: hues };
  const actions = factionTheme(T, "run"), pulls = factionTheme(T, "pull"), security = factionTheme(T, "scan");
  assert.notDeepEqual(actions.roof, pulls.roof);
  assert.equal(security.faction, "wardens", "security plots keep their product's faction in the Issues district");
  assert.equal(actions.run, T.run);
  assert.equal(factionTheme(T, "person"), T);
  const ground = district => {
    const solid = buffer();
    drawDistrictLot({ T, solid, c: rgb => [...rgb, 1, 0], born: -1000 }, { pattern: "plain" }, 0, 0, 0, true, district);
    return Array.from(solid.view().slice(6, 9), v => Math.round(v * 1e4));
  };
  assert.deepEqual(ground("run"), mix(INK, hues[factionOfDistrict("run")], 0.34).map(v => Math.round(v * 1e4)));
  assert.notDeepEqual(ground("run"), ground("pull"));
  assert.deepEqual(ground("open"), INK.map(v => Math.round(v * 1e4)), "unzoned land stays neutral");
});
