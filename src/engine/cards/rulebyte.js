import { parseTownByte, tokenize } from "../townbyte/parser.js";
import { compileTrigger } from "../townbyte/runtime.js";
import { fail, isObject, oneOf } from "../util.js";

const check = (ok, message) => { if (!ok) fail(`RuleByte: ${message}`); };
const number = n => Number.isFinite(n) && Math.abs(n) <= 1e9;
const name = id => typeof id === "string" && /^[a-z][a-zA-Z0-9]{0,31}$/.test(id) && !(id in Object.prototype);
function keys(obj, allowed, at, max = 32) {
  check(isObject(obj) && Object.keys(obj).length <= max, `expected object at ${at}`);
  for (const key of Object.keys(obj)) check(name(key) && (!allowed || allowed.includes(key)), `unexpected ${at}.${key}`);
  return Object.keys(obj);
}
function list(items, at, min = 1, max = 16) {
  check(Array.isArray(items) && items.length >= min && items.length <= max, `expected ${min}-${max} ${at}`);
  return items;
}

// RuleByte expressions share TownByte's lexer, AST limits and trigger VM. Only
// host-declared numeric slots are linked; flags cannot enter arithmetic.
function expression(source, slots, at, predicate = false) {
  if (isObject(source)) {
    keys(source, ["if", "then", "else"], at);
    check(![source.if, source.then, source.else].some(isObject), `nested conditional at ${at}`);
    const when = expression(source.if, slots, at, true);
    const yes = expression(source.then, slots, at, predicate);
    const no = expression(source.else, slots, at, predicate);
    return event => when(event) ? yes(event) : no(event);
  }
  if (number(source)) source = String(source);
  check(typeof source === "string" && source.length <= 512 && !/[\r\n#]/.test(source), `invalid expression at ${at}`);
  const linked = tokenize(source).tokens.map(t => t.kind === "name" && slots.has(t.text) ? `event_${t.text}` : t.text).join("");
  const program = `result = ${linked}`;
  function type(node) {
    if (node.kind === "literal") {
      check(number(node.value), `literal out of range in ${at}`);
      return "number";
    }
    if (node.kind === "read") {
      const key = node.name.slice(6);
      check(node.name.startsWith("event_") && slots.has(key), `unknown input ${node.name} in ${at}`);
      return slots.get(key);
    }
    const left = type(node.left ?? node.operand), right = node.right ? type(node.right) : "number";
    if (["and", "or"].includes(node.op)) return "comparison";
    if (["==", "!="].includes(node.op)) {
      check(left === right, `incompatible comparison in ${at}`);
      return "comparison";
    }
    check(left !== "boolean" && right !== "boolean", `numeric operands required in ${at}`);
    return ["<", ">", "<=", ">="].includes(node.op) ? "comparison" : "number";
  }
  const result = type(parseTownByte(program, at, true).body[0].value);
  check(predicate || result !== "boolean", `numeric expression required in ${at}`);
  const run = compileTrigger(program, Array.from(slots.keys(), key => `event_${key}`), ["result"], at);
  return facts => {
    const [value] = run(facts);
    check(number(value) && (!predicate || value === 0 || value === 1), `invalid ${predicate ? "predicate" : "value"} at ${at}`);
    return value;
  };
}

export function compileRules(game) {
  const { schema, cards, seats, zones, phases, actions, strategies, state = {}, mutable = {}, aggregates = {} } = game;
  keys(game, ["title", "schema", "cards", "seats", "zones", "phases", "actions", "strategies", "state", "mutable",
    "aggregates", "first", "win", "draw", "end", "turns"], "game");
  check(typeof game.title === "string" && game.title.trim() && game.title.length <= 80, "missing title");
  const props = keys(schema, null, "schema", 12);
  for (const prop of props) oneOf(schema[prop], ["number", "integer", "boolean"], prop);
  for (const [id, card] of Object.entries(cards)) {
    keys(card, ["type", "tags", "props"], id);
    check(typeof card.type === "string" && card.type && list(card.tags ?? [], "tags", 0).every(t => typeof t === "string"), `invalid type or tags for ${id}`);
    keys(card.props, props, id);
    for (const prop of props) {
      const value = card.props[prop], kind = schema[prop];
      check(kind === "boolean" ? typeof value === kind : number(value) && (kind !== "integer" || Number.isInteger(value)), `${id}.${prop} must be ${kind}`);
    }
  }
  const zoneNames = keys(zones, null, "zones", 12);
  for (const zone of zoneNames) oneOf(zones[zone], ["owner", "public", "hidden"], zone);
  check(zones.deck === "hidden" && zones.hand && zones.mat && zones.discard, "expected hidden deck, hand, mat and discard");
  check(list(phases, "phases").every(name) && new Set(phases).size === phases.length && !phases.includes("turn"), "invalid phases");
  oneOf(game.first ?? 0, [0, 1], "first");
  check(Number.isInteger(game.turns) && game.turns > 0 && game.turns <= 1000, "expected 1-1000 turns");
  const policies = keys(strategies, null, "strategies", 12);
  check(policies.length && !policies.includes("human") && !policies.includes("child"), "invalid strategies");
  for (const seat of list(seats, "seats", 2, 2)) {
    keys(seat, ["deck", "hand", "resource", "shuffle", "controller"], "seat");
    check(typeof seat.deck === "string" && Number.isInteger(seat.hand) && seat.hand >= 0 && seat.hand <= 128 &&
      number(seat.resource) && seat.resource >= 0 && typeof (seat.shuffle ?? true) === "boolean", "invalid seat");
    oneOf(seat.controller, ["human", ...policies], "controller");
  }
  check(seats.filter(s => s.controller === "human").length <= 1, "only one human seat is supported");
  const base = new Map(["turn", "phase", "seat", "score", "opponentScore", "resource", "opponentResource",
    "issues", "pulls", "time", ...zoneNames.flatMap(z => [`my_${z}`, `their_${z}`])].map(k => [k, "number"]));
  const cardSlots = (slots, prefix) => {
    for (const key of props) slots.set(`${prefix}_${key}`, schema[key] === "boolean" ? "boolean" : "number");
    for (const key of Object.keys(mutable)) slots.set(`${prefix}_state_${key}`, "number");
  };
  for (const [k, obj] of Object.entries({ state, mutable })) {
    for (const key of keys(obj, null, k, 8)) {
      check(number(obj[key]), `invalid ${k}.${key}`);
      if (k === "state") base.set(`state_${key}`, "number");
    }
  }
  function visible(zone, opponent) {
    check(zoneNames.includes(zone) && (zones[zone] === "public" || (!opponent && zones[zone] === "owner")), `cannot select ${zone}`);
  }
  const items = new Map(base);
  cardSlots(items, "item");
  const queries = keys(aggregates, null, "aggregates", 6).map(key => {
    const q = aggregates[key];
    keys(q, ["zone", "opponent", "where", "sum"], key);
    visible(q.zone, q.opponent);
    check(typeof (q.opponent ?? false) === "boolean", "invalid aggregate owner");
    base.set(`total_${key}`, "number");
    return { ...q, key, where: expression(q.where ?? 1, items, key, true), sum: expression(q.sum ?? 1, items, key) };
  });
  const choices = new Map(base);
  cardSlots(choices, "card");
  cardSlots(choices, "target");
  for (const key of ["gain", "cost", "ends", "signal"]) choices.set(key, "number");
  const ids = new Set();
  const moves = list(actions, "actions", 1, 24).map(a => {
    keys(a, ["id", "label", "phase", "auto", "limit", "from", "target", "opponent", "when", "cost", "effects", "next"], "action");
    check(name(a.id) && !ids.has(a.id) && typeof a.label === "string" && a.label.trim(), "missing or duplicate action");
    ids.add(a.id);
    oneOf(a.phase, phases, a.id);
    if (a.next !== undefined) oneOf(a.next, [...phases, "turn"], a.id);
    check(typeof (a.auto ?? false) === "boolean" && typeof (a.opponent ?? false) === "boolean" &&
      Number.isInteger(a.limit ?? 1) && (a.limit ?? 1) > 0 && (a.limit ?? 1) <= 128, `invalid action limit or flag: ${a.id}`);
    const slots = new Map(base);
    if (a.from !== undefined) { visible(a.from, false); cardSlots(slots, "card"); }
    if (a.target !== undefined) { visible(a.target, a.opponent); cardSlots(slots, "target"); }
    const effects = a.effects ?? {};
    const values = {};
    for (const k of keys(effects, ["move", "moveTarget", "draw", "score", "opponentScore", "resource", "opponentResource",
      "state", "cardState", "targetState", "signal"], a.id)) {
      const value = effects[k];
      if (k === "move" || k === "moveTarget") {
        check(k === "move" ? a.from : a.target, `missing selector for ${k}`);
        oneOf(value, [...zoneNames, ...zoneNames.map(z => `opponent.${z}`)], k);
      } else if (["state", "cardState", "targetState"].includes(k)) {
        check(k === "state" || (k === "cardState" ? a.from : a.target), `missing selector for ${k}`);
        values[k] = Object.fromEntries(keys(value, Object.keys(k === "state" ? state : mutable), k)
          .map(field => [field, expression(value[field], slots, field)]));
      } else values[k] = expression(value, slots, `${a.id}.${k}`);
    }
    choices.set(`action_${a.id}`, "number");
    return { ...a, effects, values, when: expression(a.when ?? 1, slots, a.id, true), cost: expression(a.cost ?? 0, slots, a.id) };
  });
  const algorithms = new Map();
  for (const id of policies) {
    const p = strategies[id], slots = new Map(choices);
    keys(p, ["kind", "priority", "utility", "criteria", "threshold", "parameters"], id);
    oneOf(p.kind, ["random", "priority", "greedy", "weighted", "heuristic"], id);
    for (const k of keys(p.parameters ?? {}, null, id, 8)) {
      check(number(p.parameters[k]), `invalid parameter ${k}`);
      slots.set(`param_${k}`, "number");
    }
    for (const key of list(p.priority ?? [], "priority", 0, 24)) check(ids.has(key), `unknown action ${key}`);
    check(number(p.threshold ?? 0), "invalid threshold");
    const criteria = list(p.criteria ?? [], "criteria", 0, 8).map(c => {
      keys(c, ["weight", "value"], id);
      check(number(c.weight), "invalid weight");
      return { weight: c.weight, run: expression(c.value, slots, id) };
    });
    algorithms.set(id, { ...p, criteria, utility: expression(p.utility ?? (p.kind === "heuristic" ? 0 : "gain"), slots, id) });
  }
  return { queries, moves, algorithms, win: expression(game.win, base, "win", true),
    draw: expression(game.draw ?? 0, base, "draw", true), end: expression(game.end ?? 0, base, "end", true) };
}

export function defineCardGame(view, faces, decks) {
  compileRules(view);
  const catalog = {}, pools = {};
  for (const [id, card] of Object.entries(view.cards)) {
    check(faces.has(id), `unknown face ${id}`);
    catalog[id] = { ...faces.get(id), ...card };
  }
  for (const seat of view.seats) {
    const deck = decks.get(seat.deck);
    check(deck && seat.hand <= deck.cards.length && deck.cards.every(id => Object.hasOwn(catalog, id)), `invalid deck ${seat.deck}`);
    pools[seat.deck] = deck.cards;
  }
  return { game: view, catalog, pools };
}
