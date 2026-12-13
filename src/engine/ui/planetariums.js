import { openSaved } from "../saved.js";

export const tileManifest = ({ id, contributes }) => ({ version: 1, id, contributes });

export function createPlanetariums(world, ui, refresh, scope, files) {
  const installed = new Map(), saved = new Map();
  const { name: town, host } = world.model;
  const key = JSON.stringify([town, host, !!world.live, world.game?.id, scope]);
  let destroyed = false;
  const active = () => !destroyed && world.model.name === town && world.model.host === host;

  async function storage(action) {
    const db = await openSaved(town);
    if (!db) throw new Error("Planetariums require browser storage. Enable IndexedDB and try again.");
    try { return await action(db); }
    finally { db.close(); }
  }
  function install(tile) {
    const existing = world.model.byId.get(tile.id);
    if (existing && existing.kind !== "planetarium") throw new TypeError(`Occupied Planetarium id ${tile.id}`);
    const manifest = tileManifest(tile);
    const previous = installed.get(tile.id);
    const json = JSON.stringify(manifest);
    if (previous?.json === json) return;
    const handle = previous?.handle ?? ui.install(manifest);
    if (previous) handle.reload(manifest);
    installed.set(tile.id, { handle, json, manifest });
  }
  function sync() {
    if (destroyed) return;
    for (const [id, entry] of installed) {
      if (world.model.byId.get(id)?.kind === "planetarium") continue;
      entry.handle.dispose();
      installed.delete(id);
    }
    for (const tile of world.model.entities) {
      if (tile.kind !== "planetarium") continue;
      try { install(tile); }
      catch (error) {
        if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
        console.warn("RepoTown Planetarium:", error.message);
      }
    }
  }
  async function restore() {
    const tiles = files ? (await files({ extensions: "load", scope: key })).tiles : await storage(db => db.get(key));
    if (!tiles || !active()) return;
    if (!Array.isArray(tiles)) throw new TypeError("Invalid saved Planetariums");
    for (const tile of tiles) {
      try {
        install(tile);
        world.setPlanetarium(tile, tile.lot);
        saved.set(tile.id, tile);
      } catch (error) {
        sync();
        console.warn("RepoTown Planetarium:", error.message);
      }
    }
    refresh();
  }
  async function save(manifest, summary, approval = null) {
    await ready;
    if (!scope || !active() || !world.setPlanetarium) throw new Error("Cannot save a Planetarium in this town.");
    const { id, contributes } = manifest;
    const tile = { id, contributes, summary, name: world.model.byId.get(id)?.label ?? "Clover’s Planetarium" };
    install(tile);
    let undo;
    try {
      undo = world.setPlanetarium(tile);
      const { bx, bz, slot } = world.plan.lots.get(id);
      const record = { ...tile, lot: { bx, bz, slot } };
      if (files) {
        await files({ extensions: "approve", scope: key, id, name: tile.name, lot: record.lot,
          chat: approval?.chat, proposal: approval?.proposal });
      } else {
        const next = new Map(saved).set(id, record);
        await storage(db => db.put(key, [...next.values()]));
      }
      saved.set(id, record);
    } catch (error) {
      undo?.();
      sync();
      throw new Error(`Could not save the Planetarium: ${error.message}`, { cause: error });
    } finally { refresh(); }
  }
  const ready = scope && world.setPlanetarium ? restore() : Promise.resolve();
  ready.catch(error => console.warn("RepoTown Planetarium:", error.message));
  return {
    sync, save, edit: null,
    destroy() { destroyed = true; },
    manifest: id => installed.get(id)?.manifest,
    ready,
  };
}
