import { createCardTable } from "./table.js";
import { spawnCardGame } from "./game-client.js";

// A local player and an algorithmic opponent share the worker's command interface.
export function createCardMatch({ map, game, strategy, seed, changed, onClose }) {
  const session = spawnCardGame(game.definition, seed, [null, game.strategies[strategy]], game.environment);
  let closed = false, human, npc, watch, latest, choices = [], busy = false, pumping = false, failure = "", generation = 0, serial = 0;
  const table = createCardTable(map, intent);
  const title = text => text.replace(/[-_.]/g, " ").replace(/^./, c => c.toUpperCase());
  function close() {
    if (closed) return;
    closed = true;
    watch?.cancel?.();
    human?.close();
    npc?.close();
    session.close();
    table.destroy();
    onClose();
  }
  function render() {
    if (closed) return;
    if (!latest) return table.update({ zones: [], status: failure || "Starting card game…",
      commands: [{ id: "close", label: "Close game" }] });
    const zones = [], visibleCards = new Map();
    for (const zone of game.definition.zones) {
      if (zone.visibility === "hidden") continue;
      for (const seat of zone.scope === "shared" ? ["shared"] : [0, 1]) {
        const key = `${zone.id}:${seat}`, cards = latest.zones[key].map((card, index) => {
          if (card.hidden) return { id: `hidden:${key}:${index}`, face: "down" };
          visibleCards.set(card.id, card.definition.title);
          return { id: card.id, ...card.definition };
        });
        zones.push({ id: key, label: `${seat === "shared" ? "Shared" : seat === 0 ? "Your" : "Opponent"} ${title(zone.id)}`,
          placement: seat === 0 && zone.visibility === "owner" ? "bottom" : seat === 1 ? "left" : "right", cards });
      }
    }
    const commands = choices.map((choice, index) => {
      const selected = choice.cardId ? [choice.cardId] : choice.cardIds ?? [];
      const names = selected.map(id => visibleCards.get(id) ?? "card").join(" + ");
      return { id: `move:${index}`, label: `${title(choice.action)}${names ? ` · ${names}` : ""}`, disabled: busy };
    });
    commands.push({ id: "close", label: "Close game", disabled: false });
    const player = resources => Object.entries(resources).map(([name, value]) => `${title(name)} ${value}`).join(", ");
    const hint = `You: ${player(latest.players[0]) || "no resources"} · Opponent: ${player(latest.players[1]) || "no resources"}` +
      (latest.town ? ` · Town: ${player(latest.town.values)}` : "");
    const status = failure || (latest.status === "finished" ?
      latest.outcome === "draw" ? "Draw." : latest.outcome === 0 ? "You won." : "Opponent won." :
      latest.status !== "playing" ? "Game reached its action limit." : latest.active === 0 ?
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
      const moves = snapshot.status === "playing" && snapshot.active === 0 ? (await human.legal()).actions : [];
      if (closed || version !== generation) return;
      choices = moves;
      render();
      if (snapshot.status === "playing" && snapshot.active === 1) pump().catch(report);
    } catch (error) { report(error); }
  }
  async function pump() {
    if (pumping || closed) return;
    pumping = true;
    try {
      for (let i = 0; i < 128 && !closed; i++) {
        const snapshot = await npc.snapshot();
        if (closed || snapshot.status !== "playing" || snapshot.active !== 1) return;
        const decision = await npc.act({ id: `step:${snapshot.revision}`, revision: snapshot.revision });
        if (!decision.action) throw new Error("Opponent has no legal action.");
      }
      if (!closed) {
        const snapshot = await npc.snapshot();
        if (snapshot.status === "playing" && snapshot.active === 1) throw new Error("Opponent exceeded the turn action budget.");
      }
    } finally { pumping = false; }
  }
  function intent({ actionId }) {
    if (actionId === "close") return close();
    const choice = choices[Number(actionId.slice(5))];
    if (!choice || busy || !latest || latest.active !== 0) return;
    busy = true;
    failure = "";
    render();
    human.submit({ id: `human:${++serial}`, revision: latest.revision, ...choice }).then(
      () => { busy = false; if (!closed) render(); },
      error => { busy = false; report(error); },
    );
  }
  render();
  const ready = session.ready.then(() => {
    if (closed) return;
    human = session.connect(0);
    npc = session.connect(1);
    watch = human.watch(snapshot => { update(snapshot).catch(report); });
    watch.catch(error => { if (!closed) report(error); });
  }).catch(error => { report(error); throw error; });
  changed();
  return { ready, close, draw: frame => table.draw(frame) };
}
