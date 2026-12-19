import { createCardTable } from "./table.js";
import { spawnCardGame } from "./game-client.js";

// A local player and an algorithmic opponent share the worker's command interface.
export function createCardMatch({ id, map, game, strategy, seed, changed, onClose, authority = null }) {
  const session = authority ? null : spawnCardGame(game.definition, seed, [null, game.strategies[strategy]], game.environment);
  let closed = false, human, npc, watch, latest, choices = [], busy = false, pumping = false, failure = "", generation = 0, serial = 0;
  const table = createCardTable(map, intent);
  const title = text => text.replace(/[-_.]/g, " ").replace(/^./, c => c.toUpperCase());
  function close() {
    if (closed) return;
    closed = true;
    watch?.cancel?.();
    human?.close?.();
    if (npc !== human) npc?.close?.();
    session?.close();
    table.destroy();
    onClose();
  }
  function render() {
    if (closed) return;
    if (!latest) return table.update({ zones: [], status: failure || "Starting card game…",
      commands: [{ id: "close", label: "Close game" }] });
    const zones = [], visibleCards = new Map();
    const viewer = latest.viewer;
    for (const zone of game.definition.zones) {
      if (zone.visibility === "hidden") continue;
      for (const seat of zone.scope === "shared" ? ["shared"] : [0, 1]) {
        const key = `${zone.id}:${seat}`, cards = latest.zones[key].map((card, index) => {
          if (card.hidden) return { id: `hidden:${key}:${index}`, face: "down" };
          visibleCards.set(card.id, card.definition.title);
          return { id: card.id, ...card.definition };
        });
        zones.push({ id: key, label: `${seat === "shared" ? "Shared" : seat === viewer ? "Your" : "Opponent"} ${title(zone.id)}`,
          placement: seat === viewer && zone.visibility === "owner" ? "bottom" : seat !== viewer && seat !== "shared" ? "left" : "right", cards });
      }
    }
    const commands = choices.map((choice, index) => {
      const selected = choice.cardId ? [choice.cardId] : choice.cardIds ?? [];
      const names = selected.map(id => visibleCards.get(id) ?? "card").join(" + ");
      const target = choice.targetId?.startsWith("seat:") ?
        Number(choice.targetId.slice(5)) === viewer ? "You" : "Opponent" :
        choice.targetId ? visibleCards.get(choice.targetId) ?? "card" : "";
      return { id: `move:${index}`, label: `${title(choice.action)}${names ? ` · ${names}` : ""}${target ? ` → ${target}` : ""}`, disabled: busy };
    });
    commands.push({ id: "close", label: "Close game", disabled: false });
    const player = resources => Object.entries(resources).map(([name, value]) => `${title(name)} ${value}`).join(", ");
    const hint = viewer === null ? `Player 1: ${player(latest.players[0])} · Player 2: ${player(latest.players[1])}` :
      `You: ${player(latest.players[viewer]) || "no resources"} · Opponent: ${player(latest.players[1 - viewer]) || "no resources"}` +
      (latest.town ? ` · Town: ${player(latest.town.values)}` : "");
    const status = failure || (latest.status === "finished" ?
      latest.outcome === "draw" ? "Draw." : viewer === null ? `Player ${latest.outcome + 1} won.` : latest.outcome === viewer ? "You won." : "Opponent won." :
      latest.status !== "playing" ? "Game reached its action limit." : viewer === null ? "Watching game." : latest.active === viewer ?
        choices.length ? `Your turn · ${title(latest.phase)}` : "No legal actions." : "Opponent is playing.");
    table.update({ zones, commands, status, hint });
  }
  function report(error) {
    if (closed) return;
    failure = error.message || String(error);
    render();
  }
  async function update(snapshot) {
    if (closed) return;
    latest = snapshot;
    const version = ++generation;
    choices = [];
    render();
    try {
      const moves = snapshot.status === "playing" && snapshot.viewer !== null && snapshot.active === snapshot.viewer ? (await human.legal()).actions : [];
      if (closed || version !== generation) return;
      choices = moves;
      render();
      if (snapshot.status === "playing" && snapshot.viewer !== null && snapshot.active !== snapshot.viewer) pump().catch(report);
    } catch (error) { report(error); }
  }
  async function pump() {
    if (pumping || closed) return;
    pumping = true;
    try {
      for (let i = 0; i < 128 && !closed; i++) {
        const snapshot = await npc.snapshot();
        if (closed || snapshot.status !== "playing" || snapshot.active === latest.viewer) return;
        const decision = await npc.act({ id: `step:${snapshot.revision}`, revision: snapshot.revision });
        if (decision.waiting) return;
        if (!decision.acted) throw new Error("Opponent has no legal action.");
      }
      if (!closed) {
        const snapshot = await npc.snapshot();
        if (snapshot.status === "playing" && snapshot.active !== latest.viewer) throw new Error("Opponent exceeded the turn action budget.");
      }
    } finally { pumping = false; }
  }
  function intent({ actionId }) {
    if (actionId === "close") return close();
    const choice = choices[Number(actionId.slice(5))];
    if (!choice || busy || !latest || latest.active !== latest.viewer) return;
    busy = true;
    failure = "";
    render();
    human.submit({ id: `human:${++serial}`, revision: latest.revision, ...choice }).then(
      () => { busy = false; if (!closed) render(); },
      error => { busy = false; report(error); },
    );
  }
  render();
  const ready = (session?.ready ?? Promise.resolve()).then(async () => {
    if (closed) return;
    human = authority ?? session.connect(0);
    npc = authority ?? session.connect(1);
    await human.snapshot();
    if (closed) return;
    watch = human.watch(snapshot => { update(snapshot).catch(report); });
    watch.catch(error => { if (!closed) report(error); });
  }).catch(error => { report(error); throw error; });
  changed();
  return {
    id, ready, close, draw: frame => table.draw(frame),
    async inspect() {
      if (!latest || !human) return { id, ready: false, error: failure || null };
      const snapshot = structuredClone(latest), moves = structuredClone(choices);
      const { entries } = await human.history();
      if (closed || latest.revision !== snapshot.revision) throw new Error("Card game changed during inspection; retry.");
      return { id, ready: true, snapshot, legal: moves, history: entries, error: failure || null };
    },
    explain(action, cards, target) {
      if (!latest || !human || latest.viewer === null) throw new Error("No player card-game projection is available.");
      return human.explain({ id: `diagnostic:${crypto.randomUUID()}`, revision: latest.revision, action,
        ...(cards.length === 1 && { cardId: cards[0] }), ...(cards.length > 1 && { cardIds: cards }),
        ...(target !== undefined && { targetId: target }) });
    },
    decide() {
      if (!latest || !human || latest.viewer === null) throw new Error("No player card-game projection is available.");
      return human.decide();
    },
  };
}
