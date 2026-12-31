import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inflateRawSync } from "node:zlib";
import { markJob } from "../scripts/logo-3mf.mjs";

function entry(zip, name) {
  for (let pos = 0; zip.readUInt32LE(pos) === 0x04034b50;) {
    const start = pos + 30 + zip.readUInt16LE(pos + 26), end = start + zip.readUInt32LE(pos + 18);
    if (zip.toString("utf8", pos + 30, start) === name) return inflateRawSync(zip.subarray(start, end)).toString();
    pos = end;
  }
  throw new Error(`Missing ${name} in the archive`);
}

test("the printable mark is one watertight solid with one green spool for streets and blocks", async () => {
  const svg = readFileSync(new URL("../public/favicon.svg", import.meta.url), "utf8");
  const mark = readFileSync(new URL("../public/repotown-mark.3mf", import.meta.url));
  const generated = Buffer.from(await (await markJob(svg).file()).arrayBuffer());
  for (const name of ["3D/3dmodel.model", "Metadata/project_settings.config", "Metadata/reels.json"])
    assert.ok(entry(mark, name) === entry(generated, name), "run node scripts/logo-3mf.mjs");
  const xml = entry(mark, "3D/3dmodel.model");
  const settings = JSON.parse(entry(mark, "Metadata/project_settings.config"));
  assert.deepEqual(settings, JSON.parse(readFileSync(new URL("../public/repotown-mark.json", import.meta.url), "utf8")));
  const reels = JSON.parse(entry(mark, "Metadata/reels.json"));
  assert.deepEqual(reels.map(reel => reel.target), settings.filament_colour);
  assert.deepEqual(reels.map(reel => [reel.tray, reel.code]), [[0, "10101"], [1, "10502"], [2, "10301"]]);
  assert.deepEqual(settings.filament_colour, ["#0D1117", "#3FB950", "#BF8700"]);
  for (const [, index, paint] of xml.matchAll(/<triangle .*? p1="(\d+)".*? paint_color="([^"]+)"/g))
    assert.equal(paint, ["4", "8", "0C"][Number(index)]);

  const points = [...xml.matchAll(/<vertex x="(.+?)" y="(.+?)" z="(.+?)"/g)].map(m => m.slice(1).map(Number));
  const triangles = [...xml.matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)" pid="1" p1="(\d+)"/g)].map(m => m.slice(1).map(Number));
  assert.equal(xml.match(/ paint_color=/g)?.length, triangles.length);
  const edges = new Set();
  let volume = 0;
  for (const [a, b, c] of triangles) {
    for (const edge of [`${a},${b}`, `${b},${c}`, `${c},${a}`]) {
      assert.ok(!edges.has(edge), `edge ${edge} is used twice in one direction`);
      edges.add(edge);
    }
    const [p, q, r] = [points[a], points[b], points[c]];
    volume += (p[0] * (q[1] * r[2] - q[2] * r[1]) + p[1] * (q[2] * r[0] - q[0] * r[2]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
  }
  for (const edge of edges) assert.ok(edges.has(edge.split(",").reverse().join()), `edge ${edge} is open`);

  // Tile, streets and blocks, computed from the mark's areas at 1 mm per unit.
  const expected = (32 * 32 - (4 - Math.PI) * 49) * 1.6 + 88 * 1.2 + 64 * (3.6 + 2.4 + 4.8);
  assert.ok(Math.abs(volume - expected) / expected < 0.001, `volume ${volume}, expected ${expected}`);
  assert.deepEqual([0, 1, 2].map(i => [Math.min(...points.map(p => p[i])), Math.max(...points.map(p => p[i]))]), [[0, 32], [0, 32], [0, 6.4]]);
  assert.deepEqual([...xml.matchAll(/<m:color color="(.+?)"/g)].map(m => m[1]), ["#0D1117FF", "#3FB950FF", "#BF8700FF"]);
  const tops = triangles.filter(([a, b, c]) => points[a][2] === points[b][2] && points[a][2] === points[c][2]);
  for (const height of [2.8, 4, 5.2])
    assert.deepEqual(new Set(tops.filter(([a]) => points[a][2] === height).map(t => t[3])), new Set([1]));
  assert.deepEqual([...new Set(triangles.map(t => t[3]))].sort(), [0, 1, 2]);
});
