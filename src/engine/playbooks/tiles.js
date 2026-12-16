import { withPlaybookLots } from "../layout.js";
import { ACTIONS, definePlaybook, MAX_BOOKS, STARTERS } from "./manifest.js";

export const firstRule = book => book.contributes.find(c => c.rule).rule;
export const label = book => {
  const { action } = firstRule(book);
  return ACTIONS[action.id] + (action.draft ? " (draft PR)" : "");
};

/** One catalog drives the map, individual editors and resident inventories. Only the board owns saved rules. */
export function createPlaybookTiles(world, library, changed) {
  const board = world.playbooks, entries = new Map(), tiles = new Map(), warnings = [];
  const available = new Map(STARTERS.map(manifest => [manifest.id, { manifest, source: "Starter" }]));
  let version = -1;
  if (library) Promise.resolve(library).then(({ manifests, diagnostics = [] }) => {
    warnings.push(...diagnostics);
    for (const input of manifests) {
      try {
        const manifest = definePlaybook(input);
        if (available.has(manifest.id)) warnings.push(`${manifest.id} already has a tile`);
        else available.set(manifest.id, { manifest, source: "Checkout" });
      } catch (error) { warnings.push(error.message); }
    }
  }, error => warnings.push(`Could not load checkout playbooks: ${error.message}`)).then(() => {
    version = -1;
    changed();
  });

  function project(previous) {
    const { model, plan } = world;
    version = board.catalogVersion;
    entries.clear();
    tiles.clear();
    const pinned = board.entries();
    if (!pinned.length && available.size === STARTERS.length && !board.roster().length) return { model, plan };
    for (const [id, entry] of available) entries.set(id, entry);
    for (const book of pinned) entries.set(book.manifest.id, { ...book, source: "In town" });
    const byId = new Map(model.byId);
    function place(playbookId, name, state, action = null) {
      let id = `playbook:${playbookId ?? "+"}`;
      // Repository ids take precedence, including lots reserved for incoming deliveries.
      while (byId.has(id) || plan.lots.has(id)) id += ":";
      const tile = { id, kind: "playbook", label: name, state, playbookId, action };
      tiles.set(playbookId, tile);
      byId.set(id, tile);
    }
    place(null, "New playbook", "empty");
    for (const [id, { manifest, enabled }] of entries) {
      place(id, STARTERS.some(s => s.id === id) ? label(manifest) : `${id} \u00b7 ${label(manifest)}`,
        enabled ? "enabled" : "disabled", firstRule(manifest).action.id);
    }
    const buildings = [...tiles.values()];
    const projected = { ...model, byId, entities: model.entities.concat(buildings) };
    return { model: projected, plan: withPlaybookLots(plan, buildings, previous) };
  }
  function add(manifest) {
    if (entries.has(manifest.id)) return;
    if ([...available.values()].filter(e => e.source === "Imported").length >= MAX_BOOKS)
      throw new Error(`Only ${MAX_BOOKS} imported playbooks can be open at once`);
    available.set(manifest.id, { manifest, source: "Imported" });
    version = -1;
    changed();
  }
  return { entries, tiles, warnings, project, add, get dirty() { return version !== board.catalogVersion; } };
}
