// Map definitions: an ASCII block grid plus a legend that pre-zones districts and places terrain, as in tile-based sims.
// One character is one city block (2 x 2 lots between roads). "H" marks the town hall, which is always block (0, 0).
// Pins name real GitHub items ("#12", "owner/repo#7" or a URL) so a block always shows those issues or pull requests.
import { fail, isObject } from "./util.js";
import { KINDS, ZONES, DISTRICTS } from "./catalog.js";

const TERRAIN = ["park", "water", "plaza"];
const TILES = ["hall", ...KINDS, ...TERRAIN, "open"];
const LEGEND = { H: "hall", i: "issue", p: "pull", r: "run", a: "agent", d: "dependency", q: "queue", s: "deployment", "*": "park", "~": "water", "=": "plaza", ".": "open" };
const MAX_SIDE = 64;
const MAX_PINS = 4;
const HALLS = {
  village: Object.freeze({ name: "Village Hall", width: 1, depth: 1, eaves: 0.48, height: 1, tower: 0.16 }),
  city: Object.freeze({ name: "City Hall", width: 2, depth: 1, eaves: 0.63, height: 1.35, tower: 0.22 }),
  capital: Object.freeze({ name: "Capital", width: 2, depth: 2, eaves: 0.88, height: 1.85, tower: 0.32 }),
};
const maps = new WeakSet();
const keyOf = (bx, bz) => `${bx},${bz}`;

function rowsOf(grid) {
  if (typeof grid === "string") return grid.split(/\r?\n/).map(row => row.trim()).filter(Boolean);
  if (Array.isArray(grid)) return grid.map((row, i) => typeof row === "string" ? row : fail(`map.grid[${i}] must be a string`));
  return fail("map.grid must be a string or an array of strings");
}

/**
 * Validates a map definition and returns a frozen map for layout(): { zoned, terrain, pinned, extent, zones, districts, ring, townHall, growTownHall, river }.
 * zoned and terrain map "bx,bz" block keys to a district kind or a terrain type, pinned maps them to up to four
 * references (entity ids or GitHub references, resolved by layout), and extent is the grid's block bounds.
 */
function defineMap(input = {}) {
  if (maps.has(input)) return input;
  if (!isObject(input)) fail("map must be an object");
  const legend = { ...LEGEND };
  // Older maps could pin a building with these characters before they had tiles.
  for (const ch of ["q", "s"]) if (input.pins && Object.hasOwn(input.pins, ch)) delete legend[ch];
  if (input.legend != null) {
    if (!isObject(input.legend)) fail("map.legend must be an object");
    for (const [ch, tile] of Object.entries(input.legend)) {
      if ([...ch].length !== 1) fail(`map.legend key ${JSON.stringify(ch)} must be one character`);
      if (!TILES.includes(tile)) fail(`map.legend ${JSON.stringify(ch)} is ${JSON.stringify(tile)}; expected one of ${TILES.join(", ")}`);
      legend[ch] = tile;
    }
  }
  const pins = {};
  if (input.pins != null) {
    if (!isObject(input.pins)) fail("map.pins must be an object");
    for (const [ch, value] of Object.entries(input.pins)) {
      if ([...ch].length !== 1) fail(`map.pins key ${JSON.stringify(ch)} must be one character`);
      if (legend[ch]) fail(`map.pins ${JSON.stringify(ch)} is already the ${legend[ch]} tile`);
      const refs = Array.isArray(value) ? value : [value];
      if (!refs.length || refs.length > MAX_PINS) fail(`map.pins ${JSON.stringify(ch)} must name 1 to ${MAX_PINS} references`);
      pins[ch] = refs.map(ref => (typeof ref === "string" || typeof ref === "number") && String(ref).trim() && String(ref).length <= 200
        ? String(ref).trim() : fail(`map.pins ${JSON.stringify(ch)} has an invalid reference ${JSON.stringify(ref)}`));
    }
  }
  const zoned = new Map(), terrain = new Map(), pinned = new Map();
  let extent = null;
  if (input.grid != null) {
    const rows = rowsOf(input.grid).map(row => [...row]);
    if (!rows.length) fail("map.grid is empty");
    if (rows.length > MAX_SIDE || rows.some(row => row.length > MAX_SIDE)) fail(`map.grid must fit in ${MAX_SIDE} x ${MAX_SIDE} blocks`);
    const halls = [];
    rows.forEach((row, z) => row.forEach((ch, x) => {
      const tile = legend[ch];
      if (!tile && !pins[ch]) fail(`map.grid row ${z + 1} column ${x + 1} has unknown tile ${JSON.stringify(ch)}`);
      if (tile === "hall") halls.push([x, z]);
    }));
    if (halls.length !== 1) fail("map.grid needs exactly one town hall cell (H)");
    const [hx, hz] = halls[0];
    extent = { minBx: -hx, maxBx: Math.max(...rows.map(r => r.length)) - 1 - hx, minBz: -hz, maxBz: rows.length - 1 - hz };
    rows.forEach((row, z) => row.forEach((ch, x) => {
      const tile = legend[ch], key = keyOf(x - hx, z - hz);
      if (pins[ch]) pinned.set(key, pins[ch]);
      else if (KINDS.includes(tile)) zoned.set(key, tile);
      else if (TERRAIN.includes(tile)) terrain.set(key, tile);
    }));
  }
  const zones = { ...ZONES };
  if (input.zones != null) {
    if (!isObject(input.zones)) fail("map.zones must be an object");
    for (const [kind, dir] of Object.entries(input.zones)) {
      if (!KINDS.includes(kind)) fail(`map.zones has unknown district ${kind}; expected one of ${KINDS.join(", ")}`);
      if (!Array.isArray(dir) || dir.length !== 2 || !dir.every(Number.isFinite) || (dir[0] === 0 && dir[1] === 0)) fail(`map.zones.${kind} must be a non-zero [dx, dz] direction`);
      zones[kind] = [dir[0], dir[1]];
    }
  }
  const districts = { ...DISTRICTS };
  if (input.districts != null) {
    if (!isObject(input.districts)) fail("map.districts must be an object");
    for (const [kind, name] of Object.entries(input.districts)) {
      if (!KINDS.includes(kind)) fail(`map.districts has unknown district ${kind}; expected one of ${KINDS.join(", ")}`);
      if (typeof name !== "string") fail(`map.districts.${kind} must be text`);
      districts[kind] = name.replace(/\s+/g, " ").trim().slice(0, 40);
    }
  }
  const ring = input.ring ?? 1;
  if (!Number.isInteger(ring) || ring < 0 || ring > 4) fail("map.ring must be an integer from 0 to 4");
  const { townHall } = input;
  if (townHall !== undefined && (typeof townHall !== "string" || !Object.hasOwn(HALLS, townHall))) fail("map.townHall must be village, city or capital");
  const growTownHall = input.growTownHall ?? false;
  if (typeof growTownHall !== "boolean" || growTownHall && townHall !== undefined) fail("map.growTownHall must be boolean and cannot be combined with map.townHall");
  const river = input.river ?? "always";
  if (!["always", "launched"].includes(river)) fail("map.river must be always or launched");
  const map = Object.freeze({ zoned, terrain, pinned, extent, zones: Object.freeze(zones), districts: Object.freeze(districts), ring, townHall, growTownHall, river });
  maps.add(map);
  return map;
}

const DEFAULT_MAP = defineMap({});

/** The JSON input that defineMap() turns back into an equivalent map: how servers ship their map to clients. */
function mapInput(map) {
  map = defineMap(map);
  const out = { zones: { ...map.zones }, districts: { ...map.districts }, ring: map.ring };
  if (map.townHall) out.townHall = map.townHall;
  if (map.growTownHall) out.growTownHall = true;
  if (map.river !== "always") out.river = map.river;
  if (!map.extent) return out;
  const char = Object.fromEntries(Object.entries(LEGEND).map(([ch, tile]) => [tile, ch]));
  const pins = {}, grid = [];
  for (let bz = map.extent.minBz; bz <= map.extent.maxBz; bz++) {
    let row = "";
    for (let bx = map.extent.minBx; bx <= map.extent.maxBx; bx++) {
      const key = keyOf(bx, bz), refs = map.pinned.get(key);
      if (bx === 0 && bz === 0) row += "H";
      else if (refs) { const ch = String.fromCodePoint(0x100 + Object.keys(pins).length); pins[ch] = refs.slice(); row += ch; }
      else row += char[map.zoned.get(key) || map.terrain.get(key) || "open"];
    }
    grid.push(row);
  }
  return { ...out, grid, pins };
}

export { defineMap, mapInput, DEFAULT_MAP, TERRAIN, LEGEND, HALLS };
