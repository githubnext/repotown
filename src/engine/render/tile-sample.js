import { factionTheme } from "./factions.js";
import { normalize, LOBBY } from "../model.js";
import { resolveRef } from "../refs.js";
import { validate } from "../ui/manifest.js";
import { buildingTone } from "../minimap.js";
import { ALWAYS } from "./buildings.js";
import { LOT_SCENES } from "./lots.js";
import { buffer, dot, packColor, STRIDE } from "./mesh.js";
import { mix } from "./style.js";
import { buildingStates, terrainContext, tileBounds } from "./tiles.js";
import { meshProgram } from "./webgl.js";

const previews = new WeakMap();

// Use a separate drawing surface so a sample cannot change the shared island canvas or camera.
function surface(doc) {
  const current = previews.get(doc);
  if (current && !current.gl.isContextLost()) return current;
  const canvas = doc.createElement("canvas");
  canvas.width = canvas.height = 512;
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
  if (!gl || gl.isContextLost()) {
    console.warn("RepoTown tile preview: WebGL is unavailable; geometry and measurements are still available.");
    return null;
  }
  const prog = meshProgram(gl);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  prog.bind();
  const result = { canvas, gl, prog };
  previews.set(doc, result);
  return result;
}

export function sampleEntity(kind, state) {
  const id = "sample";
  if (kind === "pull") return normalize({ pulls: [{ id, state, size: 10 }] }).byId.get(id);
  if (kind === "bank") return { kind, id, state, secrets: state === "stored" ? ["sample"] : [], variables: [] };
  return { kind, id, state, count: state === "empty" ? 0 : 3, assets: 2, files: state === "empty" ? [] : ["sample"],
    stack: { floors: state === "planned" ? [] : ["sample"], top: state === "planned" ? LOBBY : 0.9 } };
}

// Fit the emitted vertices, not just the footprint: effects can extend above the roof.
function projection(buffers, { right, up, forward }) {
  let left = Infinity, rightmost = -Infinity, bottom = Infinity, top = -Infinity;
  for (const buf of buffers) {
    const v = buf.view();
    for (let i = 0; i < v.length; i += STRIDE) {
      const p = v.subarray(i, i + 3), x = dot(p, right), y = dot(p, up);
      left = Math.min(left, x); rightmost = Math.max(rightmost, x);
      bottom = Math.min(bottom, y); top = Math.max(top, y);
    }
  }
  const scale = 1.7 / Math.max(rightmost - left, top - bottom, 0.1);
  if (!Number.isFinite(left + rightmost + top + bottom)) throw new Error("Tile has no finite geometry");
  return new Float32Array([
    ...right.flatMap((x, i) => [x * scale, up[i] * scale, forward[i] / 256, 0]),
    -(left + rightmost) * scale / 2, -(bottom + top) * scale / 2, 0, 1,
  ]);
}

export function tileGeometry({ tileFor, openStyle, T, basis, traffic }, e, lot, tile = tileFor(e)) {
  const solid = buffer(), lines = buffer(), alpha = buffer();
  const ctx = terrainContext({ T: factionTheme(T, e.kind), solid, lines, alpha, openStyle, c: packColor, stateColor: entity => T[buildingTone(entity)],
    born: ALWAYS, basis, still: true, time: 0, arrival: 0, pulse: 1, sprite() {}, ...traffic }, tileFor);
  if (LOT_SCENES.includes(e.kind)) ctx.tile("grass", 0, 0);
  tile.draw(ctx, e, lot, ALWAYS);
  tile.effect?.(ctx, e, lot, ALWAYS);
  return [solid, lines, alpha];
}

export function tileSample({ doc, model, plan, tileFor, openStyle, T, basis, traffic }, q) {
  const draft = q.tile === undefined ? null : validate({ version: 1, id: "sample",
    contributes: [{ id: "preview", point: "city.tiles", view: q.tile }] }, new Set()).tiles[0];
  if (q.compare && !draft) throw new TypeError("A tile comparison requires a draft view");
  const ref = q.ref ?? draft?.ref;
  const item = ref == null ? null : resolveRef(model, ref);
  if (ref != null && (!item || item.kind === "person")) throw new TypeError("tile ref must name a building");
  const kind = q.kind ?? item?.kind ?? draft?.kind;
  if (!kind || !tileFor({ kind })) throw new TypeError("tile needs a known kind, building ref or tile view");
  const states = buildingStates[kind], state = q.state ?? item?.state ?? draft?.state ?? states?.[0];
  if (state != null && !states?.includes(state)) throw new TypeError(`Invalid tile state for ${kind}`);
  if (item && (item.kind !== kind || item.state !== state)) throw new TypeError("Tile kind or state does not match ref");
  const e = item ?? sampleEntity(kind, state);
  if (draft && (kind !== draft.kind || draft.state && draft.state !== state || draft.ref && draft.ref !== e.id)) {
    throw new TypeError("Tile view does not match sample");
  }
  const installed = tileFor(item ?? { kind, state });
  const lot = { slot: 0, ...plan.lots.get(item?.id), x: 0, z: 0, r: 0.5 };
  const { width, depth, spans } = tileBounds(e, lot);
  const geometry = tile => tileGeometry({ tileFor, openStyle, T, basis, traffic: item && traffic }, e, lot, tile);
  const buffers = geometry(draft ?? installed), current = q.compare ? geometry(installed) : [];
  // A shared projection keeps a smaller alternate from looking as large as the original.
  const mvp = projection([...buffers, ...current], basis);
  const [solid, lines, alpha] = buffers;
  return { kind, state, ref: item?.id, contribution: draft ? null : `${installed.extension}:${installed.id}`,
    dimensions: { width, depth, height: spans.at(-1)[1] - spans[0][0] },
    triangles: (solid.count + alpha.count) / 3, lines: lines.count / 2,
    ...(q.compare && { currentDataUrl: render(doc, T, current, mvp) }), dataUrl: render(doc, T, buffers, mvp) };
}

function render(doc, T, buffers, mvp) {
  const surfaceResult = surface(doc);
  if (!surfaceResult) return null;
  const { gl, canvas, prog } = surfaceResult;
  gl.depthMask(true); gl.disable(gl.BLEND);
  gl.clearColor(...T.bg, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  prog.use(mvp, 0, 0, false, mix(T.run, [1, 1, 1], 0.35));
  const [, lines, alpha] = buffers;
  for (const buf of buffers) {
    if (!buf.count) continue;
    if (buf === alpha) { gl.enable(gl.BLEND); gl.depthMask(false); }
    gl.bufferData(gl.ARRAY_BUFFER, buf.view(), gl.STREAM_DRAW);
    gl.drawArrays(buf === lines ? gl.LINES : gl.TRIANGLES, 0, buf.count);
  }
  const url = canvas.toDataURL("image/png");
  if (!url.startsWith("data:image/png;base64,")) throw new Error("Could not encode the tile preview as PNG");
  return url;
}
