import { BERTH } from "../layout.js";
import { tileBounds } from "../render/tiles.js";

export const CELL_MM = 15;

export function printSize(e, lot) {
  const { width, depth } = tileBounds(e, lot);
  return {
    width: lot.wide ? 2 : e.kind === "dependency" ? BERTH : width,
    depth: e.kind === "dependency" ? 2 : depth,
  };
}

// Capture the viewer projection (including local playbook lots), not a save or a camera crop.
export function physicalGame(viewers, tileSets, theme) {
  let number = 0;
  return viewers.map(({ model, layout, world, el }) => {
    const { tileFor } = tileSets.get(el);
    const tiles = [], byId = new Map();
    for (const e of model.entities) {
      const lot = layout.lots.get(e.id);
      if (!lot || e.kind === "pull" && e.feature) continue;
      const tile = { number: ++number, lot, items: [e], ...printSize(e, lot) };
      byId.set(e.id, tile);
      tiles.push(tile);
    }
    // PR floors share a single printable building, but keep their own cards.
    for (const e of model.entities) if (e.kind === "pull" && e.feature && layout.lots.has(e.id)) {
      const tile = byId.get(e.feature);
      tile.items.push(e);
      byId.set(e.id, tile);
    }
    const residents = layout.features?.people === false ? [] : world.npcs.filter(n => !world.portal || !world.isAway(n.id));
    const npcs = residents.map(n => {
      const distance = ({ lot }) => Math.hypot(lot.x - n.x, lot.z - n.z);
      const start = byId.get(n.seated ?? n.lot) ?? tiles.reduce((a, b) => distance(b) < distance(a) ? b : a);
      return { number: ++number, person: n.person, script: n.script, start: start.number };
    });
    return { name: model.name, layout, tiles, npcs, tileFor, theme };
  });
}
