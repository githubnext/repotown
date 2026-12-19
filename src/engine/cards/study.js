import { fail } from "../util.js";
import { emptyTown, prepareGame, townFacts } from "./match.js";
import { chooseMove, commandFor } from "./controllers.js";

export function replayGame(definition, { seed, history, initialTown = emptyTown, maxTurns, maxActions }) {
  const match = prepareGame(definition).start({ seed, town: initialTown, maxTurns, maxActions });
  for (const { command, town } of history) {
    const view = match.project(command.seat, town, false);
    if (view.revision !== command.revision) fail("Out-of-order card replay");
    match.submit(commandFor(view, command, command.id), town);
  }
  return match.inspect();
}

function inventory(players) {
  return players.flatMap(p => Object.values(p.zones).flat().map(c => `${c.id}/${c.definitionId}/${c.owner}`)).sort().join(",");
}

// Match the production study convention: paired seats share a seed, not a
// mutable RNG. Yield between actions so even one slow game can be cancelled.
export async function study(definition, options, signal = null) {
  const { seeds, players, swap = true, town = emptyTown, maxActions, maxTurns, trace = false } = options;
  if (!Array.isArray(seeds) || !seeds.length || seeds.length > (trace ? 32 : 10000) ||
    !Array.isArray(players) || players.length !== 2 || !players.every(id => Object.hasOwn(definition.game.strategies, id)))
    fail("Expected bounded seeds and two algorithmic players");
  const prepared = prepareGame(definition);
  const results = [], usage = Object.create(null), performanceByPolicy = Object.fromEntries(players.map(id =>
    [id, { wins: 0, losses: 0, draws: 0, spent: 0, score: 0 }]));
  const wins = [0, 0];
  let limits = 0, invalid = 0, violations = 0, draws = 0, firstWins = 0, actions = 0, turns = 0;
  let nextYield = performance.now() + 16, traceEntries = 0;
  for (const seed of seeds) for (const pair of swap ? [players, [...players].reverse()] : [players]) {
    signal?.throwIfAborted();
    const inputs = index => townFacts(Array.isArray(town) ? town[Math.min(index, town.length - 1)] : town);
    const initialTown = inputs(0);
    const match = prepared.start({ seed, maxActions, maxTurns, town: initialTown });
    const initial = match.inspect(), baseline = inventory(initial.players), decisions = [];
    let error;
    while (!match.finished) {
      if (performance.now() >= nextYield) {
        await new Promise(resolve => setTimeout(resolve, 0));
        nextYield = performance.now() + 16;
      }
      signal?.throwIfAborted();
      const seat = match.active, revision = match.revision, facts = inputs(revision);
      try {
        const context = match.decision(pair[seat], facts);
        const decision = chooseMove(context);
        if (trace) {
          traceEntries += 1 + decision.candidates.length;
          decisions.push(decision);
        }
        match.submit(commandFor(context.view, decision.selected, `step:${revision}`), facts);
      } catch (e) { invalid++; error = e.message; break; }
      if (traceEntries > 50000) fail("Card trace limit exceeded; use fewer seeds or omit trace");
      const current = match.players();
      if (inventory(current) !== baseline || current.some((p, i) => p.resource < 0 || !Number.isFinite(p.score) ||
        Object.values(p.zones).some(zone => zone.some(card => card.controller !== i)))) {
        violations++; error = "Card invariant failed"; break;
      }
    }
    const final = match.inspect(), scores = final.players.map(p => p.score), spent = [0, 0];
    for (const row of final.history) {
      for (const id of [row.definition, row.targetDefinition]) if (id) usage[id] = (usage[id] ?? 0) + 1;
      spent[row.command.seat] += row.resourceSpent;
      spent[1 - row.command.seat] += row.opponentSpent;
    }
    const count = final.history.at(-1)?.turn ?? 0;
    turns += count;
    actions += final.revision;
    if (final.outcome) {
      const { winner, reason } = final.outcome;
      if (reason === "limit") limits++;
      if (winner === null) draws++;
      else { wins[winner]++; if (winner === initial.active) firstWins++; }
      pair.forEach((policy, seat) => {
        const stats = performanceByPolicy[policy];
        stats[winner === null ? "draws" : winner === seat ? "wins" : "losses"]++;
        stats.spent += spent[seat];
        stats.score += scores[seat];
      });
    }
    results.push({ seed, players: pair, turns: count, actions: final.revision, scores, spent, outcome: final.outcome,
      ...(error && { error }), ...(trace && { initialTown, maxActions, maxTurns, history: final.history, decisions }) });
  }
  return { results, wins, draws, firstWins, firstPlayerAdvantage: (2 * firstWins - wins[0] - wins[1]) / results.length,
    turns, actions, usage: { ...usage }, performanceByPolicy, invalid, limits, violations };
}
