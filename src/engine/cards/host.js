import { fail, random } from "../util.js";
import { createCardSupply } from "./supply.js";
import { cardPreview, createCardTable } from "./table.js";
export { margin } from "./ground.js";

const areas = [
  { id: "active", label: "Active", placement: "right" },
  { id: "hand", label: "Hand", placement: "bottom" },
];
const moves = {
  hand: [{ id: "play", label: "Play", swipe: "up" }, { id: "toss", label: "Toss", swipe: "down" }],
  active: [{ id: "toss", label: "Toss" }],
};

// `art(kind)` returns an image URL for a face that names a tile kind, or null while none is available.
/** @param {(kind: string) => string | null} [art] */
export function createCardHost(map, seed, changed, art = () => null) {
  const zones = new Map(areas.map(area => [area.id, []]));
  const catalog = Object.create(null), decks = new Map();
  const awards = new Map();
  let table, suspended = false, hint = () => "";
  function publish(status = "") {
    if (!table) {
      table = createCardTable(map, submit);
      table.hide(suspended);
      changed();
    }
    table.update({
      status, hint: hint(),
      zones: areas.map(area => ({
        ...area,
        cards: zones.get(area.id).map(({ id, definitionId }) => {
          const face = catalog[definitionId], image = face.tile && art(face.tile);
          return { id, ...face, ...(image && { image }), actions: moves[area.id] };
        }),
      })),
    });
  }
  function submit({ cardId, zoneId, actionId }) {
    const from = zones.get(zoneId);
    const index = from?.findIndex(card => card.id === cardId) ?? -1;
    if (index < 0 || !moves[zoneId].some(action => action.id === actionId))
      return publish("That move is no longer available.");
    const [card] = from.splice(index, 1);
    if (actionId === "play") zones.get("active").push(card);
    publish(`${actionId === "play" ? "Played" : "Tossed"} ${catalog[card.definitionId].title}`);
  }
  function replace(extension, cards = new Map(), definitions = new Map()) {
    const prefix = `${extension}:`;
    for (const key of Object.keys(catalog)) if (key.startsWith(prefix)) delete catalog[key];
    for (const [key, face] of cards) catalog[prefix + key] = face;
    for (const key of awards.keys()) if (!catalog[key]) awards.delete(key);
    // Keep stock and dealt copies when Clover only edits a face or an unrelated contribution.
    const retired = new Set();
    for (const [id, deck] of decks) {
      if (deck.extension !== extension) continue;
      const next = definitions.get(deck.key);
      if (next && next.cards.length === deck.cards.length && next.cards.every((key, i) => key === deck.cards[i])) continue;
      decks.delete(id);
      for (const copy of deck.dealt) retired.add(copy);
    }
    for (const [key, { title, cards }] of definitions) {
      const id = prefix + key;
      const old = decks.get(id);
      if (old) { old.title = title; continue; }
      const pools = { [id]: cards.map(card => prefix + card) };
      const supply = createCardSupply({ zones, catalog, pools, random: random(`${seed}:cards:${id}`) });
      decks.set(id, { extension, key, title, cards, supply, dealt: new Set() });
    }
    for (const zone of zones.values()) {
      for (let i = zone.length - 1; i >= 0; i--)
        if (!catalog[zone[i].definitionId] || retired.has(zone[i])) zone.splice(i, 1);
    }
    if (!table) return;
    if (areas.some(area => zones.get(area.id).length)) publish();
    else {
      table.destroy();
      table = null;
      changed();
    }
  }
  function deck(id) {
    return decks.get(id) ?? fail(`Unknown card deck: ${id}`);
  }
  const api = {
    // Render unsaved faces, e.g. a Clover proposal, exactly as the hand would, without dealing them.
    preview: faces => cardPreview(map.ownerDocument, faces.map(face => {
      const image = face.tile && art(face.tile);
      return { ...face, ...(image && { image }) };
    })),
    list: () => structuredClone(Object.entries(catalog).map(([id, face]) => ({ id, ...face }))),
    decks: () => Array.from(decks, ([id, entry]) => ({
      id, title: entry.title, cards: entry.cards.map(key => `${entry.extension}:${key}`), remaining: entry.supply.remaining(id),
    })),
    remaining: id => deck(id).supply.remaining(id),
    draw(id, reason = deck(id).title) {
      const { supply, dealt } = deck(id);
      const receipt = supply.draw({ id: `draw:${id}:${dealt.size}`, poolId: id, zoneId: "hand", reason });
      if (receipt.card) {
        dealt.add(receipt.card);
        publish(`Received ${catalog[receipt.card.definitionId].title} · ${reason}`);
      }
      return receipt;
    },
    award(definitionId, id, reason = "") {
      if (!catalog[definitionId]) fail(`Unknown card definition: ${definitionId}`);
      if (typeof id !== "string" || !id.trim()) fail("Missing award ID");
      if (!awards.has(definitionId)) awards.set(definitionId, createCardSupply({ zones, catalog, pools: {}, random: undefined }));
      const hand = zones.get("hand"), before = hand.length;
      const receipt = awards.get(definitionId).award({ definitionId, id: `award:${definitionId}:${id}`, zoneId: "hand", reason });
      if (hand.length > before) publish(`Received ${catalog[definitionId].title}${reason ? ` · ${reason}` : ""}`);
      return receipt;
    },
    message(status, nextHint = () => "") {
      hint = nextHint;
      if (table) publish(status);
    },
  };
  return {
    api, replace,
    suspend(value) { suspended = value; table?.hide(value); },
    refresh() { if (table) publish(); },
    get active() { return !!table; },
    draw: frame => table?.draw(frame),
    destroy() { table?.destroy(); table = null; },
  };
}
