import { fail } from "../util.js";
import { summarize } from "../model.js";
import { emptyTown, prepareGame, townFacts } from "./match.js";
import { chooseMove, commandFor } from "./controllers.js";
import { validate } from "../ui/manifest.js";
import workshop from "./games.json" with { type: "json" };

export const service = "/cracktro.city.v1.CardGames/";

export function sampleTown(world) {
  const { openIssues, openPulls } = summarize(world.model);
  return { issues: openIssues, pulls: openPulls, time: world.time };
}

// Planetariums are operator-local, not writable City rows. A remote caller
// can only name a validated definition installed by the server operator.
export function gameCatalog(extensions = []) {
  const definitions = new Map();
  function install({ id, contributes }) {
    const { cardGames } = validate({ version: 1, id, contributes }, new Set());
    for (const key of definitions.keys()) if (key.startsWith(`${id}:`)) definitions.delete(key);
    for (const [key, definition] of cardGames) definitions.set(`${id}:${key}`, definition);
  }
  for (const extension of [workshop, ...extensions]) install(extension);
  return { install, get: id => definitions.get(id) ?? fail("Unknown server card game") };
}

function delta(previous, next) {
  if (!previous) return { snapshot: next };
  const changes = {};
  for (const key of Object.keys(next)) {
    if (key !== "history" && JSON.stringify(previous[key]) !== JSON.stringify(next[key])) changes[key] = next[key];
  }
  return { base: previous.revision, changes, append: next.history.slice(previous.history.length) };
}

export function createCardService({ readTown, emit, catalog = null, child = null }) {
  const games = new Map();
  const find = id => games.get(id) ?? fail("Unknown card match");
  function remove(id) {
    const g = find(id);
    games.delete(id);
    clearTimeout(g.timer);
    g.abort.abort();
    for (const w of g.watchers) w.end();
  }
  function publish(g) {
    for (const w of [...g.watchers]) w.update();
  }
  function snapshot(g, seat) {
    return { ...g.match.project(seat, readTown()), playersBySeat: [...g.players], game: g.game, error: g.error };
  }
  function schedule(g) {
    if (g.match.finished || g.error || g.abort.signal.aborted) return;
    const seat = g.match.active, player = g.players[seat], revision = g.match.revision;
    const view = snapshot(g, seat), auto = view.legal.find(m => m.auto);
    if (!auto && player === "human") return;
    g.timer = setTimeout(async () => {
      try {
        const facts = readTown();
        const selected = auto ?? (player === "child" ? await child({ ...snapshot(g, seat), rules: structuredClone(g.rules) }, g.abort.signal) :
          chooseMove(g.match.decision(player, facts)).selected);
        if (g.abort.signal.aborted || g.match.revision !== revision) return;
        g.match.submit(commandFor(view, selected, `auto:${revision}`), readTown(), emit);
        publish(g);
        schedule(g);
      } catch (error) {
        if (g.abort.signal.aborted) return;
        g.error = `Seat ${seat + 1} could not act: ${player === "child" ? "child session failed" : error.message}`;
        publish(g);
      }
    }, 0);
  }
  function start(request, trusted = false) {
    const definition = catalog ? catalog.get(request.game) : request.definition;
    const { game } = definition;
    const players = request.players ?? game.seats.map(s => s.controller);
    if (!Array.isArray(players) || players.length !== 2 || players.filter(p => p === "human").length > 1 ||
      !players.every(p => typeof p === "string" && (p === "human" || (trusted && child && p === "child") ||
        Object.hasOwn(game.strategies, p)))) fail("Invalid card controllers");
    if (games.size >= 64) {
      const retired = [...games].find(([, g]) => !g.watchers.size && (g.match.finished || g.error));
      if (!retired) fail("Too many active card matches");
      remove(retired[0]);
    }
    const seed = !catalog || (trusted && request.seed !== undefined) ? request.seed : crypto.getRandomValues(new Uint32Array(1))[0];
    const match = prepareGame(definition).start({ seed, town: readTown() });
    const id = crypto.randomUUID(), token = crypto.randomUUID();
    const g = { match, game: request.game, rules: game, players: [...players], seat: players.indexOf("human"), token,
      timer: null, abort: new AbortController(), watchers: new Set(), error: null };
    games.set(id, g);
    schedule(g);
    return { id, token, catalog: structuredClone(definition.catalog) };
  }
  const methods = {
    [`${service}Start`]: { handler: request => start(request) },
    [`${service}Watch`]: { stream: true, handler({ id, token }, ctx) {
      const g = find(id), seat = token === g.token ? g.seat : -1;
      let last, credit = true, dirty = false;
      const w = { end: () => ctx.stream.end(), update() {
        if (!credit) { dirty = true; return; }
        const next = snapshot(g, seat);
        credit = dirty = false;
        ctx.stream.send(delta(last, next));
        last = next;
      } };
      ctx.stream.onAck = () => { credit = true; if (dirty) w.update(); };
      ctx.onCancel(() => g.watchers.delete(w));
      g.watchers.add(w);
      w.update();
    } },
    [`${service}Command`]: { handler({ id, token, command }) {
      const g = find(id);
      if (g.token !== token || g.seat < 0 || command.seat !== g.seat) fail("Not your card seat");
      if (typeof command.id !== "string" || command.id.startsWith("auto:")) fail("Invalid command id");
      const before = g.match.revision;
      if (command.revision === before && snapshot(g, g.seat).legal.some(m => m.auto)) fail("Automatic phase");
      try {
        const revision = g.match.submit(command, readTown(), emit);
        if (g.match.revision !== before) schedule(g);
        return { revision };
      } finally { publish(g); }
    } },
    [`${service}Close`]: { handler({ id, token }) {
      if (find(id).token !== token) fail("Not your card match");
      remove(id);
      return {};
    } },
  };
  return { methods, start: request => start(request, true), hasMatches: () => games.size > 0,
    close() { for (const id of games.keys()) remove(id); } };
}

export function cityCardService(world, options, extensions) {
  let catalog;
  const installed = () => catalog ??= gameCatalog(extensions);
  const host = createCardService({
    catalog: { get: id => installed().get(id) }, child: options.cardChild,
    readTown: () => sampleTown(world),
    emit(value) {
      if (world.model.host || options.cardSignals === false) return false;
      world.emit("cards:signal", { value });
      return true;
    },
  });
  return { ...host, install: manifest => installed().install(manifest) };
}

export function controlledTown(input = emptyTown) {
  const facts = townFacts(input);
  return () => facts;
}
