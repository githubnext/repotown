import { localCards } from "./client.js";
import { sampleTown } from "./service.js";
import { createCardTable } from "./table.js";
import { fail } from "../util.js";
import { commandFor } from "./controllers.js";

export function gameBoard(map, world, changed, art, disabled) {
  const games = new Map();
  let current = null, pending = false, disposed = false, report, worker;
  const localHost = () => worker ??= localCards(value => world.emit("cards:signal", { value }));
  function replace(extension, definitions = new Map()) {
    const prefix = `${extension}:`;
    for (const id of games.keys()) if (id.startsWith(prefix)) games.delete(id);
    for (const [id, definition] of definitions) games.set(prefix + id, definition);
  }
  function render(session, state) {
    if (current !== session) return;
    session.state = state;
    const { legal, players, active, phase, turn, outcome, seat } = state;
    const own = seat < 0 ? 0 : seat, catalog = session.catalog;
    const visible = players.flatMap(player => Object.values(player.zones).filter(Array.isArray).flat());
    const handCards = players[own].zones.hand;
    const targets = new Set(legal.filter(move => !move.auto).map(move => move.target));
    const handLabels = new Map();
    if (Array.isArray(handCards)) {
      handCards.forEach((card, index) => {
        if (targets.has(card.id)) handLabels.set(card.id, `${catalog[card.definitionId].title} #${index + 1}`);
      });
    }
    const actions = legal.flatMap((move, index) => {
      if (move.auto) return [];
      const target = visible.find(c => c.id === move.target);
      const label = target && (handLabels.get(target.id) ?? `${catalog[target.definitionId].title} (${target.id.split(":").at(-1)})`);
      return [{ id: String(index), card: move.card, label: label ? `${move.label} ${label}` : move.label }];
    });
    const zones = [];
    for (const [i, player] of players.entries()) {
      for (const [id, cards] of Object.entries(player.zones)) {
        if (!Array.isArray(cards) || (!cards.length && id !== "hand" && id !== "mat")) continue;
        const hand = i === own && id === "hand";
        zones.push({ id: `${i}:${id}`, label: hand ? "Hand" : `Seat ${i + 1} ${id}`, open: true,
          placement: hand ? "bottom" : i === own ? "right" : "left",
          cards: cards.map((card, index) => {
            const face = catalog[card.definitionId], image = face.tile && art(face.tile);
            const subtitle = face.subtitle || [face.type, ...(face.tags ?? [])].filter(Boolean).join(" · ");
            return { ...face, title: handLabels.get(card.id) ?? face.title, id: card.id, subtitle,
              accessibleLabel: `${face.title}, ${hand ? "Hand" : `Seat ${i + 1} ${id}`} card ${index + 1}`,
              ...(image && { image }), actions: actions.filter(a => a.card === card.id) };
          }) });
      }
    }
    const status = outcome ? outcome.winner === null ? `Draw · ${outcome.reason}` : `Seat ${outcome.winner + 1} wins` :
      `Turn ${turn} · Seat ${active + 1} · ${phase}`;
    const hint = players.map((p, i) => `${seat === i ? "You" : `Seat ${i + 1}`}: ${p.score} points · ${p.resource} energy · ${p.zones.hand.count ?? p.zones.hand.length} cards`).join(" / ");
    const controls = actions.filter(a => !a.card);
    if (outcome && session.local) controls.push({ id: "replay", label: "Play again" });
    controls.push({ id: "close", label: outcome ? "Close game" : "Leave game" });
    session.table.update({ zones, status: state.error ?? status, hint, controls });
    changed(true);
  }
  async function close(leave = false) {
    const session = current;
    if (!session) return;
    current = null;
    session.stop();
    session.table.destroy();
    changed(false);
    if (!leave || session.local) await session.client.close(session.access);
  }
  async function submit(index) {
    const session = current, state = session?.state, move = state?.legal[index];
    if (!move || move.auto) fail("No such legal action");
    session.local?.town(sampleTown(world));
    return session.client.submit(session.access, commandFor(state, move, crypto.randomUUID()));
  }
  function attach(client, local, access, options = {}) {
    const table = createCardTable(map, ({ actionId }) => {
      const action = actionId === "close" ? close() : actionId === "replay" ?
        deal(session.state.game, options, session) : submit(Number(actionId));
      action.catch(error => table.message(error.message));
    }, { match: true });
    const session = current = { local, client, catalog: access.catalog, table, access, state: null, stop: null };
    session.stop = client.watch(access, state => render(session, state), error => {
      table.update({ zones: [], status: error.message, controls: [{ id: "close", label: "Leave game" }] });
    });
  }
  function resume(access) {
    if (disabled || disposed || pending || current || !world.cardGames) fail("Connected card table unavailable or busy");
    attach(world.cardGames, null, structuredClone(access));
  }
  async function deal(id, options, previous) {
    if (disabled || disposed || pending || current !== previous) fail("Card table unavailable or busy");
    const definition = games.get(id) ?? fail("Unknown card game");
    const local = world.cardGames ? null : localHost();
    const client = local ?? world.cardGames;
    pending = true;
    try {
      local?.town(sampleTown(world));
      const access = await client.start({ game: id, players: options.players, ...(local && { definition, seed: options.seed }) });
      if (disposed || current !== previous) { await client.close(access); return; }
      // Keep the result available until the replacement match has started.
      const retiring = previous && close();
      attach(client, local, access, options);
      if (retiring) await retiring.catch(error => console.error("Closing card game:", error));
      return local ? { id: access.id } : structuredClone(access);
    } finally { pending = false; }
  }
  function start(id, options = {}) {
    return deal(id, { players: structuredClone(options.players), seed: options.seed }, null);
  }
  async function study(id, options, signal = null) {
    const definition = games.get(id) ?? fail("Unknown card game");
    if (disposed) fail("Card table unavailable");
    signal?.throwIfAborted();
    const run = localHost().study(definition, options);
    const cancel = () => run.cancel();
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      const { results, ...summary } = /** @type {Awaited<ReturnType<typeof import("./study.js").study>>} */ (await run);
      report = structuredClone({ id, ...summary, sample: results[0] });
      return { ...summary, results };
    } finally {
      signal?.removeEventListener("abort", cancel);
    }
  }
  const list = () => Array.from(games, ([id, def]) => ({ id, title: def.game.title, strategies: Object.keys(def.game.strategies) }));
  const inspect = () => structuredClone({ games: list(), match: current?.state ?? null, study: report ?? null });
  return { replace, api: { list, start, resume, close: () => close(), submit, study, inspect },
    get active() { return !!current; },
    draw: frame => current?.table.draw(frame),
    destroy() {
      disposed = true;
      close(true).catch(error => console.error("Closing card game:", error)).finally(() => worker?.destroy());
    } };
}
