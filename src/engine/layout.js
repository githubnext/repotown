// Lot layout and street routing. One cell is one world unit. Blocks of 2 x 2 lots repeat every 3 cells, so one-cell
// roads run between them and every lot touches a road. Town Hall anchors the central plaza.
import { fail } from "./util.js";
import { HALL, KINDS, zoneOf } from "./catalog.js";
import { normalize, LOBBY } from "./model.js";
import { constructionHeight } from "./architecture.js";
import { houseDesign } from "./house-designs.js";
import { defineMap, DEFAULT_MAP, HALLS } from "./map.js";
import { resolveRef } from "./refs.js";
import { FEATURES, KIND_FEATURE } from "./features.js";

const PITCH = 3;
const BERTH = 1.7;
const AIRPORT = Object.freeze({ width: 6, depth: 2, towerX: -2.5, towerZ: -0.5, height: 1.18 });
// The middle block, both cross streets and the inner column of each neighbour.
const AIRPORT_BLOCKS = [{ dx: 0, slots: [0, 1, 2, 3] }, { dx: -1, slots: [1, 3] }, { dx: 1, slots: [0, 2] }];
const roadAt = k => PITCH * k - 1.5;
const keyOf = (bx, bz) => `${bx},${bz}`;
// A pull request that names a feature is a floor of that feature's building, not a building of its own.
const floorOf = e => e.kind === "pull" && !!e.feature;
// An agentic workflow is a 2 x 1 building: its greenhouse and X-ray machine fill one row of its block (slots 0 and 1,
// or 2 and 3). Its lot sits midway between the two tiles and keeps the row's first slot. A Copilot lab stays 1 x 1.
const wideOf = e => e.kind === "agent" && !e.lab;
const lotOf = (e, bx, bz, slot) => {
  if (!wideOf(e)) return { id: e.id, kind: e.kind, bx, bz, slot, x: PITCH * bx + (slot % 2) - 0.5, z: PITCH * bz + (slot >> 1) - 0.5 };
  slot &= 2;
  return { id: e.id, kind: e.kind, bx, bz, slot, x: PITCH * bx, z: PITCH * bz + (slot >> 1) - 0.5, wide: true };
};
const fits = (block, e, slot) => wideOf(e) ? block.slots[slot & 2] == null && block.slots[(slot & 2) + 1] == null : block.slots[slot] == null;
const freeSlot = (block, e) => wideOf(e) ? [0, 2].find(slot => fits(block, e, slot)) ?? -1 : block.slots.indexOf(null);
function take(lots, block, e, slot) {
  const lot = lotOf(e, block.bx, block.bz, slot);
  block.slots[lot.slot] = e.id;
  if (lot.wide) block.slots[lot.slot + 1] = e.id;
  lots.set(e.id, lot);
}

/**
 * Assigns every building a lot. Pass the previous layout to keep surviving buildings where they were, and a map
 * definition (see defineMap) to pre-zone districts, pin GitHub items to blocks and reserve terrain; the previous
 * layout's map is the default. Pinned items always take their block, which no other building may use. wanted maps
 * the ids of new buildings to the free lot ({ bx, bz, slot }) the player chose for them (see lotAt), in any district; a
 * lot that is taken by then is ignored and the building goes to its district as usual.
 * Returns { lots, blocks, bounds, river, terrain, map }.
 */
function layout(model, previous, map, wanted, features = previous?.features) {
  if (!model?.byId) model = normalize(model);
  map = map == null ? previous?.map || DEFAULT_MAP : defineMap(map);
  const { zoned, terrain, zones } = map;
  const lots = new Map(), blocks = new Map();
  blocks.set(keyOf(0, 0), { kind: "hall", bx: 0, bz: 0, slots: [HALL, HALL, HALL, HALL] });
  const featureCount = Object.keys(FEATURES).filter(key => features?.[key] !== false).length;
  const hallSize = map.growTownHall
    ? model.entities.some(e => e.kind === "release") ? "capital" : model.branch.files?.length ? "city" : "village"
    : map.townHall ?? (featureCount <= 5 ? "village" : featureCount <= 10 ? "city" : "capital");
  const hall = HALLS[hallSize];
  lots.set(HALL, { id: HALL, kind: "hall", bx: 0, bz: 0, slot: -1, x: 0, z: 0, hall });
  // Zoned map cells are empty blocks from the start, so their district fills them before it sprawls.
  for (const [key, kind] of zoned) { const [bx, bz] = key.split(",").map(Number); blocks.set(key, { kind, bx, bz, slots: [null, null, null, null] }); }
  // Pinned blocks hold exactly the items their map cell names; the first resolved item sets the block's district.
  const pinnedIds = new Set(), airportPins = new Map();
  for (const [key, refs] of map.pinned) {
    const [bx, bz] = key.split(",").map(Number);
    let block = null;
    for (const ref of refs) {
      const e = resolveRef(model, ref);
      if (!e || e.work?.unplaced || e.kind === "dependency" || !(KINDS.includes(e.kind) || e.kind === "feature" || e.kind === "memory" || e.kind === "bank" || e.kind === "scan" || e.kind === "advisory" || e.kind === "planetarium") || floorOf(e) || pinnedIds.has(e.id) || (block && block.kind !== zoneOf(e.kind))) continue;
      if (e.kind === "deployment") {
        if (airportPins.has(e.id)) continue;
        airportPins.set(e.id, { bx, bz });
        break;
      }
      if (!block) { block = { kind: zoneOf(e.kind), bx, bz, slots: [null, null, null, null], pinned: true }; blocks.set(key, block); }
      const slot = freeSlot(block, e);
      if (slot < 0) continue;
      take(lots, block, e, slot); pinnedIds.add(e.id);
    }
  }
  const pending = Object.fromEntries(KINDS.map(k => [k, []])), hinted = [], docks = [], boats = [], tables = [], airports = [];
  for (const e of model.entities) {
    if (e.work?.unplaced) continue;
    if (e.kind === "meeting") { tables.unshift(e); continue; }
    if (e.kind === "playbook" || e.kind === "portal") { tables.push(e); continue; }
    if (e.kind === "release") { docks.push(e); continue; }
    if (e.kind === "dependency") { boats.push(e); continue; }
    if (e.kind === "deployment") { airports.push(e); continue; }
    if (e.kind === "hall" || pinnedIds.has(e.id) || floorOf(e)) continue;
    const old = previous?.lots?.get(e.id), zone = zoneOf(e.kind), hint = !old && wanted?.get(e.id);
    if (hint && Number.isInteger(hint.bx) && Number.isInteger(hint.bz) && [0, 1, 2, 3].includes(hint.slot)) { hinted.push([e, hint]); continue; }
    if (old && old.kind === e.kind && !(old.bx === 0 && old.bz === 0) && !terrain.has(keyOf(old.bx, old.bz)) && !map.pinned.has(keyOf(old.bx, old.bz))) {
      const key = keyOf(old.bx, old.bz);
      // A block keeps its district even when a player built another kind on one of its lots.
      if (!blocks.has(key)) blocks.set(key, { kind: KINDS.includes(previous.blocks?.get(key)?.kind) ? previous.blocks.get(key).kind : zone, bx: old.bx, bz: old.bz, slots: [null, null, null, null] });
      const block = blocks.get(key);
      if (fits(block, e, old.slot)) { take(lots, block, e, old.slot); continue; }
    }
    pending[zone].push(e);
  }
  // Keep the previous zoning so new buildings move into their district's empty lots before it sprawls.
  if (previous?.blocks) for (const [key, b] of previous.blocks) if (!blocks.has(key) && !terrain.has(key) && !map.pinned.has(key) && KINDS.includes(b.kind)) blocks.set(key, { kind: b.kind, bx: b.bx, bz: b.bz, slots: [null, null, null, null] });
  // New buildings take the free lot the player chose, in any district, once every surviving building and district is back in place.
  for (const [e, { bx, bz, slot }] of hinted) {
    const key = keyOf(bx, bz), zone = zoneOf(e.kind);
    if (!blocks.has(key) && !terrain.has(key) && !map.pinned.has(key)) blocks.set(key, { kind: zone, bx, bz, slots: [null, null, null, null] });
    const block = blocks.get(key);
    if (block && block.kind !== "hall" && !block.pinned && fits(block, e, slot)) take(lots, block, e, slot);
    else pending[zone].push(e);
  }
  // Keep each dispatch component together, including shared workers and cycles. Existing lots anchor new neighbours.
  const neighbours = new Map();
  for (const { from, to, label } of model.flows) {
    if (label !== "dispatch-workflow" || model.byId.get(from)?.kind !== "agent" || model.byId.get(to)?.kind !== "agent") continue;
    for (const [a, b] of [[from, to], [to, from]]) {
      if (!neighbours.has(a)) neighbours.set(a, new Set());
      neighbours.get(a).add(b);
    }
  }
  if (neighbours.size) {
    const remaining = new Map(pending.agent.map(e => [e.id, e])), ordered = [];
    const seen = new Set();
    for (const start of neighbours.keys()) {
      if (seen.has(start)) continue;
      const group = new Set([start]);
      for (const id of group) {
        seen.add(id);
        if (remaining.has(id)) ordered.push(remaining.get(id));
        remaining.delete(id);
        for (const other of neighbours.get(id)) group.add(other);
      }
    }
    pending.agent = ordered.concat([...remaining.values()]);
  }
  const cost = (bx, bz, kind) => Math.hypot(bx, bz) - 0.5 * (bx * zones[kind][0] + bz * zones[kind][1]) / Math.hypot(zones[kind][0], zones[kind][1]);
  const total = Object.values(pending).reduce((n, list) => n + Math.ceil(list.reduce((w, e) => w + (wideOf(e) ? 2 : 1), 0) / 4), 0) + blocks.size + terrain.size + 3 * airports.length;
  const e0 = map.extent;
  const radius = Math.max(Math.ceil(Math.sqrt(total)) + 3, e0 ? Math.max(-e0.minBx, e0.maxBx, -e0.minBz, e0.maxBz) + 2 : 0);
  const better = (a, b) => a.c < b.c - 1e-9 || (Math.abs(a.c - b.c) <= 1e-9 && (a.bz < b.bz || (a.bz === b.bz && a.bx < b.bx)));
  function placeAirport(e, bx, bz, pinned = false) {
    for (const { dx, slots } of AIRPORT_BLOCKS) {
      const key = keyOf(bx + dx, bz), b = blocks.get(key);
      if (terrain.has(key) || (map.pinned.has(key) && !(pinned && dx === 0))) return false;
      if (b && (dx === 0 || zoned.has(key)) && b.kind !== "deployment") return false;
      if (b && slots.some(i => b.slots[i] != null)) return false;
    }
    for (const { dx, slots } of AIRPORT_BLOCKS) {
      const key = keyOf(bx + dx, bz);
      const b = blocks.get(key) ?? { kind: "deployment", bx: bx + dx, bz, slots: [null, null, null, null] };
      for (const i of slots) b.slots[i] = e.id;
      if (!dx) { b.airport = true; b.pinned = pinned; }
      blocks.set(key, b);
    }
    lots.set(e.id, { id: e.id, kind: e.kind, bx, bz, slot: 0, x: PITCH * bx, z: PITCH * bz, airport: AIRPORT });
    return true;
  }
  const unplaced = [];
  for (const e of airports) {
    const pin = airportPins.get(e.id), old = previous?.lots?.get(e.id);
    const a = pin ?? (old?.kind === "deployment" ? old : wanted?.get(e.id));
    if (a && Number.isInteger(a.bx) && Number.isInteger(a.bz) && placeAirport(e, a.bx, a.bz, !!pin)) continue;
    unplaced.push(e);
  }
  if (unplaced.length) {
    const sites = [];
    for (let bz = -radius; bz <= radius; bz++) for (let bx = -radius; bx <= radius; bx++) {
      sites.push({ bx, bz, zoned: zoned.get(keyOf(bx, bz)) === "deployment", c: cost(bx, bz, "deployment") });
    }
    sites.sort((a, b) => Number(b.zoned) - Number(a.zoned) || a.c - b.c);
    let next = 0;
    for (const e of unplaced) {
      while (next < sites.length) {
        const { bx, bz } = sites[next++];
        if (placeAirport(e, bx, bz)) break;
      }
      if (!lots.has(e.id)) fail("No space for deployment airport");
    }
  }
  const placeOne = (kind, e) => {
    let best = null;
    const near = [...(neighbours.get(e.id) || [])].map(id => lots.get(id)).filter(Boolean);
    const score = (bx, bz) => cost(bx, bz, kind) + near.reduce((sum, lot) => sum + 3 * Math.hypot(bx - lot.bx, bz - lot.bz), 0);
    for (const b of blocks.values()) if (b.kind === kind && !b.pinned && freeSlot(b, e) >= 0) {
      const candidate = { c: score(b.bx, b.bz), bx: b.bx, bz: b.bz, block: b };
      if (!best || better(candidate, best)) best = candidate;
    }
    if (!best) {
      for (let bz = -radius; bz <= radius; bz++) for (let bx = -radius; bx <= radius; bx++) {
        const key = keyOf(bx, bz);
        if (blocks.has(key) || terrain.has(key) || map.pinned.has(key)) continue;
        const candidate = { c: score(bx, bz), bx, bz, block: null };
        if (!best || better(candidate, best)) best = candidate;
      }
      best.block = { kind, bx: best.bx, bz: best.bz, slots: [null, null, null, null] };
      blocks.set(keyOf(best.bx, best.bz), best.block);
    }
    take(lots, best.block, e, freeSlot(best.block, e));
  };
  // Round-robin across zones so the districts grow at the same pace.
  const cursor = Object.fromEntries(KINDS.map(k => [k, 0]));
  for (let left = KINDS.reduce((n, k) => n + pending[k].length, 0); left > 0;) {
    for (const kind of KINDS) if (cursor[kind] < pending[kind].length) { placeOne(kind, pending[kind][cursor[kind]++]); left--; }
  }
  // A feature's pull requests are its floors: they stand on the feature's lot.
  for (const e of model.entities) if (floorOf(e)) { const lot = lots.get(e.feature); lots.set(e.id, { ...lot, id: e.id, kind: e.kind }); }
  for (const [key, b] of blocks) if (b.slots.every(s => s == null)) blocks.delete(key);
  let minBx = 0, maxBx = 0, minBz = 0, maxBz = 0;
  const grow = (bx, bz) => { minBx = Math.min(minBx, bx); maxBx = Math.max(maxBx, bx); minBz = Math.min(minBz, bz); maxBz = Math.max(maxBz, bz); };
  for (const b of blocks.values()) grow(b.bx, b.bz);
  if (e0) { grow(e0.minBx, e0.minBz); grow(e0.maxBx, e0.maxBz); }
  // A ring of parkland around the built-up area (and the map).
  const r = map.ring;
  const bounds = { minBx: Math.min(-1, minBx - r), maxBx: Math.max(1, maxBx + r), minBz: Math.min(-1, minBz - r), maxBz: Math.max(1, maxBz + r) };
  // A "launched" map keeps dry land until the first release or dependency reaches the water.
  if (features?.dependencies === false && features?.releases === false || map.river === "launched" && !docks.length && !boats.length) {
    return withPlaybookLots({ lots, blocks, bounds, river: null, terrain, map, features }, tables, previous);
  }
  // Reserve a strip of land between the northern road and the river, outside player-buildable lots.
  const x0 = roadAt(bounds.minBx), x1 = roadAt(bounds.maxBx + 1), bank = roadAt(bounds.minBz) - 0.6;
  const columns = (x1 - x0) / 1.5, rows = Math.ceil(docks.length / columns);
  const z1 = bank - rows * 1.5;
  // Share the town quay: dependencies on the left, the Shipyard and its launch lane on the right.
  const yardWidth = Math.min(columns, docks.length) * 1.5, pierWidth = boats.length * BERTH;
  const gap = boats.length && docks.length ? 1.2 : 0;
  const center = (x0 + x1) / 2, yard = center + Math.min(pierWidth + gap, x1 - x0 - yardWidth) / 2;
  const pier = docks.length ? yard - yardWidth / 2 - gap - pierWidth : center - pierWidth / 2;
  const launch = yard + yardWidth / 2 - 0.3;
  const river = { x0: Math.min(x0, pier) - 1, x1: docks.length ? Math.max(x1 + 1, launch + 4) : Math.max(x1, pier + pierWidth) + 1,
    z0: z1 - (boats.length ? 3.5 : 2.4), z1, bank, launch, docks: docks.map(e => e.id) };
  docks.forEach(({ id, kind }, i) => {
    const row = Math.floor(i / columns), count = Math.min(columns, docks.length - row * columns);
    const x = yard + (i % columns - (count - 1) / 2) * 1.5;
    lots.set(id, { id, kind, bx: Math.round(x / PITCH), bz: bounds.minBz, slot: -1, x, z: z1 + 0.8 + row * 1.5 });
  });
  boats.forEach(({ id, kind }, i) => {
    const x = pier + (i + 0.5) * BERTH;
    lots.set(id, { id, kind, bx: Math.round(x / PITCH), bz: bounds.minBz, slot: -1, x, z: z1 - 0.98 });
  });
  return withPlaybookLots({ lots, blocks, bounds, river, terrain, map, features }, tables, previous);
}

// The local designer occupies free blocks south of the plaza, sharing them with the meeting room. Work from a copy so
// opening a checkout or importing a template cannot move a road, NPC or repository lot.
function withPlaybookLots(plan, tiles, previous) {
  if (!tiles.length) return plan;
  const blocks = new Map(plan.blocks), lots = new Map(plan.lots), bounds = { ...plan.bounds };
  const fixed = key => plan.terrain.has(key) || plan.map.pinned.has(key) || plan.map.zoned.has(key);
  const available = key => !fixed(key) && (!plan.blocks.has(key) || plan.blocks.get(key).kind === "playbook");
  const free = (key, slot) => !blocks.get(key)?.slots[slot];
  function place(tile, bx, bz, slot) {
    const key = keyOf(bx, bz), block = blocks.get(key);
    blocks.set(key, block ? { ...block, slots: [...block.slots] } : { kind: "playbook", bx, bz, slots: [null, null, null, null] });
    blocks.get(key).slots[slot] = tile.id;
    if (tile.neighborhood) blocks.get(key).neighborhood = tile.neighborhood;
    lots.set(tile.id, lotOf(tile, bx, bz, slot));
    bounds.maxBz = Math.max(bounds.maxBz, bz);
  }
  for (const tile of tiles) {
    const old = previous?.lots?.get(tile.id), key = old && keyOf(old.bx, old.bz);
    if (old?.kind === tile.kind && !lots.has(tile.id) && available(key) && free(key, old.slot) &&
        (!blocks.has(key) || blocks.get(key).neighborhood === tile.neighborhood)) place(tile, old.bx, old.bz, old.slot);
  }
  // The low meeting room takes a block's front corner, where the taller tables cannot hide its attendees.
  for (const tile of tiles.filter(e => !lots.has(e.id))) {
    const order = tile.kind === "meeting" ? [3, 2, 1, 0] : tile.kind === "portal" ? [1, 2, 0, 3] : [0, 1, 2, 3];
    search: for (let bz = 1; ; bz++) for (const bx of [0, -1, 1]) {
      const key = keyOf(bx, bz);
      if (!available(key) || blocks.has(key) && blocks.get(key).neighborhood !== tile.neighborhood) continue;
      for (const slot of order) if (free(key, slot)) { place(tile, bx, bz, slot); break search; }
    }
  }
  return { ...plan, lots, blocks, bounds, buildBounds: plan.buildBounds ?? plan.bounds };
}

// Building kinds a player may raise on an empty lot.
const BUILDABLE = ["issue", "agent"];
/**
 * The free lot of plan under the world point (x, z), or null: { bx, bz, slot, x, z, kinds, district } where kinds
 * lists the buildable kinds the lot takes (districts do not restrict building, but an agent needs its row partner free) and district is the kind of
 * its block's district, or null on open parkland. The town hall, terrain, pinned blocks and the streets are never free lots.
 */
function lotAt(plan, x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const bx = Math.round(x / PITCH) || 0, bz = Math.round(z / PITCH) || 0, dx = x - PITCH * bx, dz = z - PITCH * bz;
  if (Math.abs(dx) > 1 || Math.abs(dz) > 1) return null;
  const { minBx, maxBx, minBz, maxBz } = plan.buildBounds ?? plan.bounds;
  if (bx < minBx || bx > maxBx || bz < minBz || bz > maxBz) return null;
  const key = keyOf(bx, bz);
  if (plan.terrain.has(key) || plan.map?.pinned?.has(key)) return null;
  const block = plan.blocks.get(key), slot = (dx < 0 ? 0 : 1) + (dz < 0 ? 0 : 2);
  if (block && (block.pinned || block.slots[slot] != null)) return null;
  const district = block?.kind || plan.map?.zoned?.get(key) || null;
  // An agentic workflow needs the whole row: both lots beside each other on the same side of the block.
  const kinds = BUILDABLE.filter(kind => plan.features?.[KIND_FEATURE[kind]] !== false && (kind !== "agent" || !block || block.slots[slot ^ 1] == null));
  return { bx, bz, slot, x: PITCH * bx + (slot % 2) - 0.5, z: PITCH * bz + (slot >> 1) - 0.5, kinds, district };
}

const waterfront = lot => lot.kind === "release" || lot.kind === "dependency";
const doorOf = (lot, toward) => lot.kind === "hall"
  ? { x: toward.x >= 0 ? 1.5 : -1.5, z: 0 }
  : waterfront(lot) || lot.airport ? { x: lot.x, z: roadAt(lot.bz) }
  : { x: roadAt(lot.bx + (lot.slot % 2)), z: lot.z };
const rowNear = (z, target) => {
  const r0 = roadAt(Math.floor((z + 1.5) / PITCH)), r1 = r0 + PITCH;
  return Math.abs(z - r1) + Math.abs(r1 - target) < Math.abs(z - r0) + Math.abs(r0 - target) ? r1 : r0;
};
/** Manhattan route along the roads from one lot's centre to another's, as [{ x, z }] corner points. */
function route(plan, from, to) {
  const a = plan.lots.get(String(from)), b = plan.lots.get(String(to));
  if (!a || !b) fail(`route: unknown lot ${a ? to : from}`);
  return routeBetween(plan, a, b);
}
function routeBetween(plan, a, b) {
  const da = doorOf(a, b), db = doorOf(b, a), row = waterfront(b) || b.airport ? db.z : rowNear(da.z, db.z);
  const points = [{ x: a.x, z: a.z }, da];
  function alongStreet(x, from, to) {
    const dir = Math.sign(to - from), column = Math.round((x + 1.5) / PITCH);
    // Check complete blocks in travel order; the airport covers both inner streets.
    for (let bz = Math.ceil((dir * from + 1) / PITCH); bz * PITCH + 1 <= dir * to; bz++) {
      const rowIndex = dir * bz;
      const blocked = k => plan.blocks.get(keyOf(k, rowIndex))?.airport || plan.blocks.get(keyOf(k - 1, rowIndex))?.airport;
      if (!blocked(column)) continue;
      let k = column;
      const side = plan.blocks.get(keyOf(column, rowIndex))?.airport ? -1 : 1;
      while (blocked(k)) k += side;
      const near = PITCH * rowIndex - dir * 1.5, far = PITCH * rowIndex + dir * 1.5;
      points.push({ x, z: near }, { x: roadAt(k), z: near }, { x: roadAt(k), z: far }, { x, z: far });
    }
    points.push({ x, z: to });
  }
  const column = a.airport || (waterfront(a) && b.airport) ? roadAt(a.bx) : da.x;
  points.push({ x: column, z: da.z });
  alongStreet(column, da.z, row);
  points.push({ x: db.x, z: row });
  alongStreet(db.x, row, db.z);
  points.push({ x: b.x, z: b.z });
  const out = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 1e-9 && Math.abs(last.z - p.z) < 1e-9) continue;
    const prev = out[out.length - 2];
    if (prev && last && ((Math.abs(prev.x - last.x) < 1e-9 && Math.abs(last.x - p.x) < 1e-9) || (Math.abs(prev.z - last.z) < 1e-9 && Math.abs(last.z - p.z) < 1e-9))) out.pop();
    out.push({ x: p.x, z: p.z });
  }
  return out;
}
const lengthOf = path => path.reduce((n, p, i) => i ? n + Math.abs(p.x - path[i - 1].x) + Math.abs(p.z - path[i - 1].z) : 0, 0);
/** A point d along a path, clamped to its ends (walkers stop at their destination). */
const pathAt = (path, d) => path.length < 2 ? { ...(path[0] || { x: 0, z: 0 }), dx: 0, dz: 0 } : sample(path, Math.max(0, d));
function sample(path, d) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], seg = Math.abs(b.x - a.x) + Math.abs(b.z - a.z);
    if (d <= seg || i === path.length - 1) { const t = seg ? Math.min(1, d / seg) : 0; return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: Math.sign(b.x - a.x), dz: Math.sign(b.z - a.z) }; }
    d -= seg;
  }
  return path[path.length - 1];
}

// Height of a building's roof (a floor's ceiling), for picking, labels and the camera fit.
function heightOf(e, lot = null) {
  if (e.kind === "hall") return (lot?.hall ?? HALLS.capital).height;
  if (e.kind === "issue") return 0.2;
  if (e.kind === "scan" || e.kind === "advisory") return 0.45;
  if (e.kind === "run") return 1.1;
  if (e.kind === "deployment") return AIRPORT.height;
  if (e.kind === "release") return 1.05;
  if (e.kind === "agent") return e.lab ? 1.15 : 0.8;
  if (e.kind === "dependency") return 0.8;
  if (e.kind === "memory") return 0.55;
  if (e.kind === "bank") return 0.5;
  if (e.kind === "planetarium") return 0.76;
  if (e.kind === "observatory") return 1.32;
  if (e.kind === "soc2") return 1.19;
  if (e.kind === "playbook") return e.state === "empty" ? 0.42 : 0.55;
  if (e.kind === "meeting") return houseDesign(e.houseType)?.height ?? 0.36;
  if (e.kind === "portal") return 1.26;
  if (e.kind === "queue") return 0.14 + 0.23 * Math.min(e.count, 6);
  if (e.kind === "feature") return Math.max(0.35, (e.stack?.top ?? 0) + 0.08);
  if (e.stack) return e.stack.top;
  return e.state === "closed" ? 0.25 : 0.05 + constructionHeight(e);
}
// Height of a building's (or a floor's) bottom: a feature's floors stack on each other.
// Vertical ranges a pointer can pick an entity in: a feature by its lobby and roof (its floors fill the middle).
function spansOf(e) {
  if (e.kind === "feature" && e.stack?.floors.length) return [[0, LOBBY + 0.02], [e.stack.top, heightOf(e)]];
  if (e.kind === "pull" && e.stack?.feature) return e.stack.floor < 0 ? [[0, 0.2]] : [[e.stack.base, e.stack.top]];
  return [[0, heightOf(e)]];
}
const baseOf = e => (e.kind === "pull" && e.stack?.feature && e.stack.floor >= 0 ? e.stack.base : 0);

export { PITCH, BERTH, AIRPORT, roadAt, keyOf, layout, withPlaybookLots, lotAt, BUILDABLE, route, routeBetween, doorOf, lengthOf, pathAt, heightOf, baseOf, spansOf };
