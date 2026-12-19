import { fail, random } from "../util.js";
import { createCardSupply } from "./supply.js";
import { compileRules } from "./rulebyte.js";

export const emptyTown = { issues: 0, pulls: 0, time: 0 };
export function townFacts({ issues, pulls, time }) {
  if (![issues, pulls, time].every(v => Number.isFinite(v) && v >= 0)) fail("Invalid card town snapshot");
  return { issues, pulls, time };
}
const bounded = n => Number.isFinite(n) && Math.abs(n) <= 1e9;
const sameMove = (a, b) => a.action === b.action && a.card === b.card && a.target === b.target;
const visible = (zone, owner, viewer) => zone === "public" || (zone === "owner" && owner === viewer);

function deal({ game, catalog, pools }, seat, seed) {
  const { deck, hand, resource, shuffle = true } = game.seats[seat];
  const zones = Object.fromEntries(Object.keys(game.zones).map(id => [id, []]));
  const supply = createCardSupply({ catalog, pools, zones: new Map(Object.entries(zones)),
    random: shuffle ? random(`${seed}:deck:${seat}`) : () => 0 });
  for (let i = 0; i < pools[deck].length; i++) supply.draw({ id: `${seat}:${i}`, poolId: deck, zoneId: "deck" });
  zones.deck = zones.deck.map(card => ({ ...card, owner: seat, controller: seat, state: { ...game.mutable } }));
  zones.hand.push(...zones.deck.splice(0, hand));
  return { zones, resource, score: 0 };
}

function bind(event, prefix, data) {
  for (const [k, v] of Object.entries(data)) event[`event_${prefix}_${k}`] = Number(v);
}

// Compile once per definition, including for paired experiments. No controller
// receives the hidden state or the randomness used to populate the decks.
export function prepareGame(input) {
  const definition = structuredClone(input);
  const { game, catalog } = definition, rules = compileRules(game);
  function bindCard(event, prefix, card) {
    bind(event, prefix, card ? catalog[card.definitionId].props : zeroProps);
    bind(event, `${prefix}_state`, card?.state ?? zeroState);
  }
  const zeros = obj => Object.fromEntries(Object.keys(obj ?? {}).map(k => [k, 0]));
  const zeroProps = zeros(game.schema), zeroState = zeros(game.mutable);
  function context(s, seat, town) {
    const me = s.players[seat], them = s.players[1 - seat];
    const event = { event_turn: s.turn, event_phase: game.phases.indexOf(s.phase), event_seat: seat,
      event_score: me.score, event_opponentScore: them.score, event_resource: me.resource, event_opponentResource: them.resource,
      event_issues: town.issues, event_pulls: town.pulls, event_time: town.time };
    bind(event, "state", s.state);
    for (const zone of Object.keys(game.zones)) {
      event[`event_my_${zone}`] = me.zones[zone].length;
      event[`event_their_${zone}`] = them.zones[zone].length;
    }
    for (const q of rules.queries) {
      let total = 0;
      for (const card of (q.opponent ? them : me).zones[q.zone]) {
        bindCard(event, "item", card);
        if (q.where(event)) total += q.sum(event);
      }
      if (!bounded(total)) fail("Aggregate overflow");
      event[`event_total_${q.key}`] = total;
    }
    return event;
  }
  function options(s, town) {
    const me = s.players[s.active], them = s.players[1 - s.active], event = context(s, s.active, town);
    const legal = [], rejected = [];
    let checked = 0;
    for (const a of rules.moves) {
      if (s.phase !== a.phase || (s.used[a.id] ?? 0) >= (a.limit ?? 1)) continue;
      for (const card of a.from ? me.zones[a.from] : [null]) {
        for (const target of a.target ? (a.opponent ? them : me).zones[a.target] : [null]) {
          if (card && card === target) continue;
          if (++checked > 512) return { legal: [], rejected, limit: true };
          bindCard(event, "card", card);
          bindCard(event, "target", target);
          const move = { action: a.id, card: card?.id ?? null, target: target?.id ?? null };
          const reject = reason => rejected.push({ ...move, reason });
          if (!a.when(event)) { reject("Rule predicate failed"); continue; }
          const cost = a.cost(event);
          if (cost < 0 || cost > me.resource) { reject("Invalid or unaffordable cost"); continue; }
          const effect = {};
          for (const [key, run] of Object.entries(a.values)) {
            effect[key] = typeof run === "function" ? run(event) :
              Object.fromEntries(Object.entries(run).map(([k, fn]) => [k, fn(event)]));
          }
          const draw = effect.draw ?? 0;
          if (!Number.isInteger(draw) || draw < 0 || draw > me.zones.deck.length) { reject("Invalid draw"); continue; }
          if (me.resource - cost + (effect.resource ?? 0) < 0 || them.resource + (effect.opponentResource ?? 0) < 0) {
            reject("Insufficient resources"); continue;
          }
          const entry = { move, label: a.label, cost, gain: effect.score ?? 0, signal: effect.signal ?? 0,
            ends: Number(a.next === "turn"), card, target, effect, a };
          if (a.auto) return { legal: [entry], rejected, limit: false };
          legal.push(entry);
        }
      }
    }
    return { legal, rejected, limit: false };
  }
  function outcome(s, town, maxTurns, maxActions) {
    const wins = [0, 1].filter(i => rules.win(context(s, i, town)));
    const event = context(s, s.active, town);
    if (wins.length) return { winner: wins.length === 1 ? wins[0] : null, reason: "victory" };
    if (rules.draw(event)) return { winner: null, reason: "draw" };
    if (rules.end(event) || s.turn > game.turns) {
      const diff = s.players[0].score - s.players[1].score;
      return { winner: diff === 0 ? null : diff > 0 ? 0 : 1, reason: "score" };
    }
    if (s.revision >= maxActions || s.turn > maxTurns || s.steps >= 128) return { winner: null, reason: "limit" };
    const { legal, limit } = options(s, town);
    return legal.length ? null : { winner: null, reason: limit ? "limit" : "stalled" };
  }
  function start({ seed = 1, maxTurns = 1000, maxActions = 2048, town = emptyTown } = {}) {
    if (![seed, maxTurns, maxActions].every(Number.isSafeInteger) || maxTurns < 1 || maxTurns > 1000 ||
      maxActions < 1 || maxActions > 2048) fail("Invalid seed or card match budget");
    const receipts = new Map(), history = [];
    let s = { revision: 0, active: game.first ?? 0, phase: game.phases[0], turn: 1, steps: 0,
      state: { ...game.state }, players: [0, 1].map(i => deal(definition, i, seed)), used: {}, outcome: null };
    const initialTown = townFacts(town);
    s.outcome = outcome(s, initialTown, maxTurns, maxActions);
    function project(seat, town = initialTown, includeHistory = true) {
      const players = s.players.map((p, i) => ({
        ...p, zones: Object.fromEntries(Object.entries(p.zones).map(([key, cards]) =>
          [key, visible(game.zones[key], i, seat) ? cards : { count: cards.length }])) }));
      const { legal, rejected } = seat === s.active && !s.outcome ? options(s, townFacts(town)) : { legal: [], rejected: [] };
      return structuredClone({ ...s, players, seat, town, rejected, visibility: game.zones,
        legal: legal.map(({ move, label, cost, gain, signal, ends, a }) => ({ ...move, label, cost, gain, signal, ends, auto: !!a.auto })),
        history: includeHistory ? history.map(({ command, turn, phase, town, cost }) => ({ seat: command.seat, action: command.action, turn, phase, town, cost })) : [] });
    }
    function submit(command, town = initialTown, signal = Number.isFinite) {
      const { id, seat, revision, action, card = null, target = null } = command;
      if (typeof id !== "string" || !id || id.length > 96 || ![0, 1].includes(seat)) fail("Invalid command identity");
      const previous = receipts.get(id);
      const intent = { id, seat, revision, action, card, target };
      if (previous) {
        if (previous.seat !== seat || previous.revision !== revision || !sameMove(previous, intent)) fail("Conflicting command id");
        return revision + 1;
      }
      if (revision !== s.revision) fail("Stale card revision");
      if (s.outcome || seat !== s.active) fail("Not your turn");
      const input = townFacts(town), { legal, rejected } = options(s, input);
      const choice = legal.find(c => sameMove(c.move, intent));
      if (!choice) {
        const rule = rules.moves.find(a => a.id === action);
        if (!rule) fail("Unknown card action");
        if (rule.phase !== s.phase) fail(`Illegal action: ${action} requires phase ${rule.phase}`);
        if ((s.used[action] ?? 0) >= (rule.limit ?? 1)) fail("Action limit reached");
        fail(rejected.find(c => sameMove(c, intent))?.reason ?? "Illegal card selection or target");
      }
      const { a, cost, effect } = choice;
      const draft = structuredClone(s), me = draft.players[seat], them = draft.players[1 - seat];
      function move(player, from, to, id, fields) {
        if (!from) return;
        const zone = player.zones[from], i = zone.findIndex(c => c.id === id);
        Object.assign(zone[i].state, fields);
        if (to) {
          const [copy] = zone.splice(i, 1);
          const transfer = to.startsWith("opponent.");
          if (transfer) copy.controller = 1 - copy.controller;
          draft.players[copy.controller].zones[transfer ? to.slice(9) : to].push(copy);
        }
      }
      move(me, a.from, a.effects.move, card, effect.cardState);
      move(a.opponent ? them : me, a.target, a.effects.moveTarget, target, effect.targetState);
      me.zones.hand.push(...me.zones.deck.splice(0, effect.draw ?? 0));
      me.score += effect.score ?? 0;
      them.score += effect.opponentScore ?? 0;
      me.resource += (effect.resource ?? 0) - cost;
      them.resource += effect.opponentResource ?? 0;
      if (![me.score, them.score, me.resource, them.resource].every(bounded) || me.resource < 0 || them.resource < 0)
        fail("Invalid card balance");
      Object.assign(draft.state, effect.state);
      draft.revision++;
      draft.steps++;
      draft.used[action] = (draft.used[action] ?? 0) + 1;
      if (a.next === "turn") {
        draft.active = 1 - seat;
        draft.phase = game.phases[0];
        draft.turn++;
        draft.steps = 0;
        draft.used = {};
      } else if (a.next) draft.phase = a.next;
      draft.outcome = outcome(draft, input, maxTurns, maxActions);
      // One synchronous, host-authorized emission, after all fallible game work.
      if (effect.signal !== undefined && signal(effect.signal) !== true) fail("Town rejected card signal");
      history.push({ command: intent, town: input, turn: s.turn, phase: s.phase, cost,
        resourceSpent: cost + Math.max(0, -(effect.resource ?? 0)), opponentSpent: Math.max(0, -(effect.opponentResource ?? 0)),
        definition: choice.card?.definitionId ?? null, targetDefinition: choice.target?.definitionId ?? null });
      receipts.set(id, intent);
      s = draft;
      return s.revision;
    }
    function decision(strategy, town = initialTown) {
      const p = rules.algorithms.get(strategy);
      if (!p) fail(`Unknown card strategy ${strategy}`);
      const view = project(s.active, town, false);
      const event = context(s, s.active, town);
      bind(event, "param", p.parameters ?? {});
      const cards = view.players.flatMap(player => Object.values(player.zones).filter(Array.isArray).flat());
      function evaluate(move) {
        bindCard(event, "card", cards.find(c => c.id === move.card));
        bindCard(event, "target", cards.find(c => c.id === move.target));
        for (const a of rules.moves) event[`event_action_${a.id}`] = Number(a.id === move.action);
        for (const key of ["cost", "gain", "ends", "signal"]) event[`event_${key}`] = move[key];
        return p.utility(event) + p.criteria.reduce((n, c) => n + c.weight * c.run(event), 0);
      }
      const { kind, priority, threshold } = p;
      return { view, evaluate, policy: { kind, priority: priority?.slice(), threshold }, sample: random(`${seed}:choice:${s.revision}`)() };
    }
    return { project, submit, decision,
      get revision() { return s.revision; }, get active() { return s.active; }, get finished() { return !!s.outcome; },
      inspect: () => structuredClone({ ...s, history, seed, initialTown, maxTurns, maxActions }),
      players: () => structuredClone(s.players) };
  }
  return { start };
}
