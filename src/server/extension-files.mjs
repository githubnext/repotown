import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { validate } from "../engine/ui/manifest.js";
import hud from "../engine/ui/hud.json" with { type: "json" };
import { validateDashboards } from "./dashboard-validation.mjs";

const picks = new Set(hud.contributes.filter(c => c.point === "picker.views").map(c => `pick.${c.id}`));
const maxBytes = 2 * 1024 * 1024;

async function directory(root, scope, create) {
  const town = createHash("sha256").update(scope).digest("hex").slice(0, 24);
  for (const part of [".repotown", "extensions", town]) {
    root = join(root, part);
    if (create) {
      try { await mkdir(root); }
      catch (error) { if (error.code !== "EEXIST") throw error; }
    }
    try {
      if (!(await lstat(root)).isDirectory()) throw new Error("Expected a directory, not a link");
    } catch (error) {
      if (!create && error.code === "ENOENT") return null;
      throw error;
    }
  }
  return root;
}

async function checked({ id, name, summary, contributes, lot }) {
  const { dashboards, metrics } = validate({ version: 1, id, contributes }, picks);
  if (typeof name !== "string" || name.length > 160 || typeof summary !== "string" || summary.length > 4000 ||
      !Number.isSafeInteger(lot?.bx) || !Number.isSafeInteger(lot.bz) || ![0, 1, 2, 3].includes(lot.slot))
    throw new TypeError("Invalid Planetarium metadata");
  await validateDashboards(id, dashboards, metrics);
  return { id, name, summary, contributes, lot: { bx: lot.bx, bz: lot.bz, slot: lot.slot } };
}

export async function loadTiles(root, scope) {
  const dir = await directory(root, scope, false);
  if (!dir) return [];
  const tiles = [];
  for (const file of (await readdir(dir)).sort()) {
    if (!file.endsWith(".json")) continue;
    if (tiles.length >= 64) throw new Error("Extension capacity exceeded");
    try {
      const path = join(dir, file);
      const stat = await lstat(path);
      if (!stat.isFile() || stat.size > maxBytes) throw new TypeError("Invalid extension file");
      const tile = await checked(JSON.parse(await readFile(path, "utf8")));
      if (`${tile.id}.json` !== file) throw new TypeError("Planetarium filename must match its ID");
      tiles.push(tile);
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof TypeError || error instanceof RangeError)) throw error;
      console.warn("Skipping invalid Planetarium:", file, error.message);
    }
  }
  return tiles;
}

export async function saveTile(root, scope, tile) {
  const json = `${JSON.stringify(await checked(tile), null, 2)}\n`;
  if (Buffer.byteLength(json) > maxBytes) throw new RangeError("Extension file too large");
  const dir = await directory(root, scope, true);
  const temp = join(dir, `${randomUUID()}.tmp`);
  try {
    await writeFile(temp, json, { flag: "wx" });
    await rename(temp, join(dir, `${tile.id}.json`));
  } finally {
    await rm(temp, { force: true });
  }
}
