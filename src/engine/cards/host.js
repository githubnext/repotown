import { fail, random } from "../util.js";
import { createCardSupply } from "./supply.js";
import { createCardTable } from "./table.js";
import { spawnCardGame, restoreCardGame } from "./game-client.js";
import { startCardExperiments } from "./experiment-client.js";
import { createCardMatch } from "./match.js";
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
export function createCardHost(map, seed, changed, art = () => null, authority = null) {
  const zones = new Map(areas.map(area => [area.id, []]));
  const catalog = Object.create(null), decks = new Map(), games = new Map(), sessions = new Set(), experiments = new Set();
  const awards = new Map();
  let table, match, hint = () => "";
  function publish(status = "") {
    if (!table) {
      table = createCardTable(map, submit);
      if (match) table.show(false);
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
  function replace(extension, cards = new Map(), definitions = new Map(), gameDefinitions = new Map()) {
    const prefix = `${extension}:`;
    for (const key of Object.keys(catalog)) if (key.startsWith(prefix)) delete catalog[key];
    for (const [key, face] of cards) catalog[prefix + key] = face;
    for (const key of games.keys()) if (key.startsWith(prefix)) games.delete(key);
    for (const [key, game] of gameDefinitions) games.set(prefix + key, structuredClone(game));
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
    list: () => structuredClone(Object.entries(catalog).map(([id, face]) => ({ id, ...face }))),
    games: () => structuredClone(Array.from(games, ([id, game]) => ({ id, ...game }))),
    startGame(id, seed, controllers = [null, null]) {
      const game = games.get(id);
      if (!game) fail(`Unknown card game: ${id}`);
      if (!Array.isArray(controllers) || controllers.length !== 2 ||
          controllers.some(name => name !== null && !Object.hasOwn(game.strategies, name)))
        fail("Invalid card-game controllers");
      const session = spawnCardGame(game.definition, seed, controllers.map(name => name === null ? null : game.strategies[name]), game.environment);
      sessions.add(session);
      return { ...session, close() { sessions.delete(session); session.close(); } };
    },
    restoreGame(checkpoint, environment = null) {
      const session = restoreCardGame(checkpoint, environment);
      sessions.add(session);
      return { ...session, close() { sessions.delete(session); session.close(); } };
    },
    async playGame(id, strategy, seed = Date.now()) {
      const game = games.get(id);
      if (!game || !authority && !Object.hasOwn(game.strategies, strategy)) fail("Unknown card game or strategy");
      match?.close();
      table?.show(false);
      let next;
      try {
        next = createCardMatch({ id, map, game, strategy, seed, changed, authority: authority?.(id), onClose() {
          if (match === next) match = null;
          table?.show(true);
          changed();
        } });
      } catch (error) {
        table?.show(true);
        changed();
        throw error;
      }
      match = next;
      try { await next.ready; }
      catch (error) { next.close(); throw error; }
    },
    stopGame() { match?.close(); },
    experiment(id, names, options) {
      const game = games.get(id);
      if (!game) fail(`Unknown card game: ${id}`);
      if (!Array.isArray(names) || names.length !== 2 || names.some(name => !Object.hasOwn(game.strategies, name)))
        fail("Choose two defined card-game strategies");
      const job = startCardExperiments(game.definition, names.map(name => ({ name, policy: game.strategies[name] })),
        { ...options, environment: game.environment });
      experiments.add(job);
      job.result.then(() => experiments.delete(job), () => experiments.delete(job));
      return job;
    },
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
    diagnostics() { return { games: api.games(), active: match ? { id: match.id, inspect: match.inspect, explain: match.explain, decide: match.decide } : null }; },
    refresh() { if (table) publish(); },
    get active() { return !!table || !!match; },
    draw(frame) {
      table?.draw(frame);
      match?.draw(frame);
    },
    destroy() {
      match?.close();
      for (const session of sessions) session.close();
      sessions.clear();
      for (const experiment of experiments) experiment.cancel();
      experiments.clear();
      table?.destroy(); table = null;
    },
  };
}
