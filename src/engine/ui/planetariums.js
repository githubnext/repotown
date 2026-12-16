import { openSaved } from "../saved.js";

export const tileManifest = ({ id, contributes }) => ({ version: 1, id, contributes });

export function createPlanetariums(world, ui, refresh, scope, files) {
  const installed = new Map(), pending = new Map(), saved = new Map();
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
  function install(tile, persist = null) {
    const existing = world.model.byId.get(tile.id);
    if (existing && existing.kind !== "planetarium") throw new TypeError(`Occupied Planetarium id ${tile.id}`);
    const manifest = tileManifest(tile);
    const previous = installed.get(tile.id);
    const json = JSON.stringify(manifest);
    const ongoing = pending.get(tile.id);
    if (ongoing) {
      if (ongoing.json === json && !persist) return ongoing.promise;
      const reconcile = () => {
        if (destroyed) return;
        if (persist) return install(tile, persist);
        const latest = world.model.byId.get(tile.id);
        if (latest?.kind === "planetarium") return install(latest);
        return remove(tile.id);
      };
      return ongoing.promise.then(reconcile, reconcile);
    }
    if (previous?.json === json) return;
    const handle = previous?.handle ?? ui.install(manifest, persist);
    const operation = previous ? handle.reload(manifest, persist) :
      manifest.contributes.some(entry => entry.point === "dashboards" || entry.point === "metrics") ? handle.ready : null;
    if (!operation) {
      installed.set(tile.id, { handle, json, manifest });
      return;
    }
    const promise = Promise.resolve(operation).then(() => {
      if (destroyed) { handle.dispose(); return; }
      installed.set(tile.id, { handle, json, manifest });
    }, error => {
      if (!previous) handle.dispose();
      throw error;
    }).finally(() => { if (pending.get(tile.id)?.promise === promise) pending.delete(tile.id); });
    pending.set(tile.id, { json, promise });
    return promise;
  }
  function remove(id) {
    const ongoing = pending.get(id);
    if (ongoing) {
      if (ongoing.json === null) return ongoing.promise;
      const reconcile = () => {
        if (destroyed || world.model.byId.get(id)?.kind === "planetarium") return;
        return remove(id);
      };
      return ongoing.promise.then(reconcile, reconcile);
    }
    const entry = installed.get(id);
    if (!entry) return;
    const operation = entry.handle.dispose();
    installed.delete(id);
    if (!operation) return;
    const promise = operation.finally(() => { if (pending.get(id)?.promise === promise) pending.delete(id); });
    pending.set(id, { json: null, promise });
    return promise;
  }
  function sync() {
    if (destroyed) return;
    const tasks = [];
    for (const id of new Set([...installed.keys(), ...pending.keys()])) {
      if (world.model.byId.get(id)?.kind === "planetarium") continue;
      const operation = remove(id);
      if (operation) tasks.push(operation.catch(error => console.warn("RepoTown Planetarium:", error.message)));
    }
    for (const tile of world.model.entities) {
      if (tile.kind !== "planetarium") continue;
      try {
        const operation = install(tile);
        if (operation) tasks.push(operation.then(() => {
          if (world.model.byId.get(tile.id)?.kind === "planetarium") return;
          return remove(tile.id);
        }).catch(error => {
          console.warn("RepoTown Planetarium:", error.message);
          if (world.model.byId.get(tile.id)?.kind !== "planetarium") return remove(tile.id);
        }));
      }
      catch (error) {
        if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
        console.warn("RepoTown Planetarium:", error.message);
      }
    }
    return Promise.all(tasks);
  }
  async function restore() {
    const loaded = files && await files({ extensions: "load", scope: key });
    // A server without a checkout leaves approved Planetariums to browser storage.
    if (loaded?.browser) files = null;
    const tiles = files ? loaded.tiles : await storage(db => db.get(key));
    if (!tiles || !active()) return;
    if (!Array.isArray(tiles)) throw new TypeError("Invalid saved Planetariums");
    for (const tile of tiles) {
      try {
        await install(tile);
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
    /** @type {(() => void) | undefined} */
    let undo;
    async function persist() {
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
    }
    try {
      await install(tile, persist);
      if (!undo) await persist();
    } catch (error) {
      undo?.();
      await sync();
      throw new Error(`Could not save the Planetarium: ${error.message}`, { cause: error });
    } finally { refresh(); }
  }
  const ready = scope && world.setPlanetarium ? restore() : Promise.resolve();
  ready.catch(error => console.warn("RepoTown Planetarium:", error.message));
  return {
    sync, save, edit: null,
    get browser() { return !files; },
    destroy() { destroyed = true; },
    manifest: id => installed.get(id)?.manifest,
    ready,
  };
}
