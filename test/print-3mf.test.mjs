import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { inflateRawSync } from "node:zlib";
import { shoppingList } from "../public/filaments.js";
import { profile, trays } from "../scripts/print-3mf.mjs";
import { box } from "../src/engine/render/mesh.js";
import { pieceJob, pieceMesh } from "../src/engine/ui/game-models.js";
import { CELL_MM } from "../src/engine/ui/physical-game.js";
import { connectUrl } from "../src/engine/ui/print-3mf.js";

test("filament short links open one exact US product variant per color or reject the whole list", () => {
  const product = "https://us.store.bambulab.com/products/pla-basic-filament?id=";
  assert.deepEqual(shoppingList("#10101,10802"), [
    { code: "10101", pack: "Spool", url: `${product}41078274654344` },
    { code: "10802", pack: "Spool", url: `${product}565815336288092185` },
  ]);
  for (const hash of ["", "#10101,99999", "#10101,10101", "#constructor"])
    assert.equal(shoppingList(hash), null);
});

test("Connect imports a local absolute path and a separately encoded display name", () => {
  const file = resolve("prints/Blue & green #1.gcode.3mf");
  const url = connectUrl(file, "Blue & green #1");
  assert.equal(url, `bambu-connect://import-file?path=${encodeURIComponent(file)}&name=Blue%20%26%20green%20%231&version=1.0.0`);
  assert.equal(connectUrl("C:\\Prints\\Blue #1.gcode"),
    "bambu-connect://import-file?path=C%3A%5CPrints%5CBlue%20%231.gcode&name=Blue%20%231&version=1.0.0");
  for (const invalid of ["part.gcode.3mf", "/prints/model.3mf", "https://example.com/a.gcode", "//example.com/a.gcode"])
    assert.equal(connectUrl(invalid), null);
});

test("Connect link-only mode cannot start a LAN print", () => {
  const result = spawnSync(process.execPath, ["scripts/print-3mf.mjs", "part.3mf", "--printer", "desk", "--print", "--link-only"], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--link-only requires --connect/);
});

test("Connect cannot request a headless print or silently ignore LAN options", () => {
  for (const option of [["--print"], ["--printer", "desk"], ["--ams-map", "0"]]) {
    const result = spawnSync(process.execPath, ["scripts/print-3mf.mjs", "part.3mf", "--connect", "a1mini", ...option], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /--connect cannot be combined/);
  }
});

test("headless slicing resolves inherited Studio settings and machine templates", t => {
  const root = mkdtempSync(join(tmpdir(), "repotown-profiles-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "machine"));
  const save = (name, data) => writeFileSync(join(root, "machine", `${name}.json`), JSON.stringify(data));
  save("base", { nozzle_diameter: ["0.4"], printable_height: "256" });
  save("common", { inherits: "base", include: ["start"] });
  save("start", { name: "start", machine_start_gcode: "; start" });
  save("printer", { name: "printer", inherits: "common", printable_height: "180" });
  assert.deepEqual(profile(root, "machine", "printer"), {
    name: "printer", nozzle_diameter: ["0.4"], printable_height: "180", machine_start_gcode: "; start",
  });
});

test("the AMS map has one distinct physical tray per model color", () => {
  const colors = ["#000000", "#FFFFFF"];
  assert.equal(trays(colors), "0,1");
  assert.equal(trays(colors, "3,0"), "3,0");
  for (const invalid of ["0", "1,1", "0,4", "1,2,3", "1,-1"])
    assert.throws(() => trays(colors, invalid), /AMS tray/);
});

function modelBounds(buffer) {
  let xml = "";
  for (let pos = 0; buffer.readUInt32LE(pos) === 0x04034b50;) {
    const start = pos + 30 + buffer.readUInt16LE(pos + 26), end = start + buffer.readUInt32LE(pos + 18);
    if (buffer.toString("utf8", pos + 30, start) === "3D/3dmodel.model") {
      xml = inflateRawSync(buffer.subarray(start, end)).toString();
      break;
    }
    pos = end;
  }
  assert.ok(xml, "3D/3dmodel.model present");
  const points = [...xml.matchAll(/<vertex x="(.+?)" y="(.+?)" z="(.+?)"/g)].map(m => m.slice(1).map(Number));
  const triangles = [...xml.matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map(m => m.slice(1).map(Number));
  const edges = new Set();
  for (const [a, b, c] of triangles) for (const edge of [`${a},${b}`, `${b},${c}`, `${c},${a}`]) edges.add(edge);
  const closed = [...edges].every(edge => edges.has(edge.split(",").reverse().join()));
  const min = [0, 1, 2].map(i => Math.min(...points.map(p => p[i])));
  const max = [0, 1, 2].map(i => Math.max(...points.map(p => p[i])));
  return { points, closed, min, max };
}

test("printable tiles and pawns use compact 8 mm grid footprints and heights", async () => {
  assert.equal(CELL_MM, 8);
  const theme = {
    bg: [0.05, 0.07, 0.09], ground: [0.1, 0.13, 0.17], road: [0.16, 0.2, 0.25], fg: [0.94, 0.96, 0.99],
    line: [0.24, 0.27, 0.3], accent: [0.25, 0.73, 0.31], ok: [0.25, 0.73, 0.31], open: [0.25, 0.73, 0.31],
    done: [0.67, 0.49, 0.97], run: [0.82, 0.6, 0.13], fail: [0.97, 0.32, 0.29], warn: [0.86, 0.43, 0.16],
    info: [0.27, 0.58, 0.97], agent: [0.54, 0.34, 0.9], idle: [0.57, 0.6, 0.63],
  };
  const town = {
    theme,
    tileFor: () => ({
      draw: (ctx, e) => {
        const r = e.r ?? 0.35;
        box(ctx.solid, -r, 0, -r, r, e.h ?? 0.5, r, ctx.c(ctx.T.accent, 1, 1), ctx.born);
      },
    }),
  };
  const inspect = async piece => modelBounds(Buffer.from(await (await pieceJob({ town, piece }).file()).arrayBuffer()));

  const road = await inspect({ lot: { kind: "road" }, items: [{ kind: "road" }], width: 1, depth: 1 });
  assert.ok(road.closed);
  assert.deepEqual(road.min, [0, 0, 0]);
  assert.deepEqual(road.max, [7.8, 7.8, 2.1]);

  const water = await inspect({ lot: { kind: "water" }, items: [{ kind: "water", h: 0.2 }], width: 2, depth: 2 });
  assert.ok(water.closed);
  assert.deepEqual(water.max.slice(0, 2), [15.8, 15.8]);
  assert.ok(Math.abs(water.max[2] - 3.2) < 0.01, `0.2-unit relief + 1.6 mm plinth = 3.2 mm, got ${water.max[2]}`);

  const airport = await inspect({
    lot: { kind: "deployment" },
    items: [{ kind: "deployment", state: "active", h: 4 }],
    width: 6,
    depth: 2,
    number: 12,
  });
  assert.ok(airport.closed);
  assert.deepEqual(airport.max.slice(0, 2), [47.8, 15.8]);
  assert.ok(Math.abs(airport.max[2] - 24) < 0.01, `tall relief caps at 24 mm, got ${airport.max[2]}`);

  const mast = await inspect({ lot: { kind: "trees" }, items: [{ kind: "trees", r: 0.02, h: 1 }], width: 1, depth: 1 });
  assert.ok(mast.closed);
  const tip = mast.points.filter(p => p[2] > mast.max[2] - 0.5);
  const tipSpan = [0, 1].map(i => Math.max(...tip.map(p => p[i])) - Math.min(...tip.map(p => p[i])));
  assert.ok(Math.min(...tipSpan) >= 0.7, `thin mast widens to printable width >= 0.7 mm, got ${tipSpan}`);

  const npc = await inspect({ person: { id: "a", avatar: "ada", label: "Ada" }, lot: { kind: "road" }, number: 1 });
  assert.ok(npc.closed);
  assert.deepEqual(npc.max.slice(0, 2), [7.8, 7.8]);
  assert.ok(Math.abs(npc.max[2] - 12.8) < 0.15, `pawn height ${npc.max[2]} mm should be ~12.8 mm`);

  const mona = { person: { avatar: "mona" } }, ducky = { person: { avatar: "ducky" } };
  const monaModel = await inspect(mona), duckyModel = await inspect(ducky);
  for (const resident of [monaModel, duckyModel]) {
    assert.ok(resident.closed);
    assert.deepEqual(resident.max.slice(0, 2), [7.8, 7.8]);
  }
  assert.notDeepEqual(monaModel.points, duckyModel.points);
  const palette = piece => pieceJob({ town, piece }).settings.filament_colour;
  assert.ok(palette(mona).includes("#4594F7"), "Mona uses the info blue");
  assert.ok(palette(ducky).includes("#D19921") && palette(ducky).includes("#DB6E29"), "Ducky uses gold and orange");

  // Numbered pieces must produce the exact same geometry as unnumbered ones (no embossed numerals).
  const numbered = await inspect({ lot: { kind: "issue" }, items: [{ kind: "issue", h: 0.5 }], width: 1, depth: 1, number: 71 });
  const unnumbered = await inspect({ lot: { kind: "issue" }, items: [{ kind: "issue", h: 0.5 }], width: 1, depth: 1 });
  assert.deepEqual(numbered.points, unnumbered.points, "3D models omit raised numbers");

  // WebGL preview mesh matches the printable 3MF dimensions with centered finite vertices and unit normals.
  const mesh = pieceMesh({ town, piece: { lot: { kind: "issue" }, items: [{ kind: "issue", h: 0.5 }], width: 1, depth: 1 } });
  assert.equal(mesh.width, 7.8);
  assert.equal(mesh.depth, 7.8);
  assert.ok(mesh.height > 1.6 && mesh.radius > 0);
  assert.equal(mesh.count % 3, 0);
  assert.equal(mesh.vertices.length, mesh.count * 9);
  for (let i = 0; i < mesh.vertices.length; i += 9) {
    assert.ok(Number.isFinite(mesh.vertices[i]) && Number.isFinite(mesh.vertices[i + 1]) && Number.isFinite(mesh.vertices[i + 2]));
    const nLen = Math.hypot(mesh.vertices[i + 3], mesh.vertices[i + 4], mesh.vertices[i + 5]);
    assert.ok(Math.abs(nLen - 1) < 1e-4, `expected unit normal, got length ${nLen}`);
  }
});
