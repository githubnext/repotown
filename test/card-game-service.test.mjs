import assert from "node:assert/strict";
import { test } from "node:test";
import { createCardGameService, CARD_GAME_SERVICE } from "../src/engine/cards/game-service.js";
import { channel, serve, frame } from "../src/engine/net/rpc.js";
import { createServer } from "../src/engine/net/server.js";
import { connect as connectCity } from "../src/engine/net/client.js";
import { duel } from "./fixtures/card-game.js";
import intervention from "../src/engine/cards/town-intervention.json" with { type: "json" };
import { validate } from "../src/engine/ui/manifest.js";
import { createCityCardTown, createSyntheticCardTown } from "../src/engine/cards/town.js";
import { cardGameChannel } from "../src/engine/cards/game-client.js";
import { worker as cityWorker } from "../src/engine/net/worker.js";
import { scheduleCopilotCardPlayer } from "../src/server/card-game-controller.mjs";

test("card-game RPC binds seats, synchronizes projections and supports reconnect", async t => {
  const service = createCardGameService();
  service.add("duel", duel, 4);
  const connect = seat => {
    const { port1, port2 } = new MessageChannel();
    const server = serve(port2, service.bind(() => seat)), client = channel(port1);
    t.after(() => { client.close(); server.close(true); port1.close(); port2.close(); });
    return client;
  };
  const first = connect(0), second = connect(1), spectator = connect(null);
  const call = (client, method, data = {}) => client.call(`${CARD_GAME_SERVICE}/${method}`, { game: "duel", ...data });
  const frames = [];
  const watch = cardGameChannel(() => second, "duel").watch(frame => frames.push(frame));
  watch.catch(() => {});
  const until = async predicate => {
    for (let i = 0; i < 100; i++) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("Timed out waiting for card-game snapshot.");
  };
  await until(() => frames.length === 1);
  await assert.rejects(call(spectator, "Command", { command: { id: "x", revision: 0, action: "draw" } }), { status: "PERMISSION_DENIED" });
  const command = { id: "draw", revision: 0, action: "draw" };
  assert.deepEqual(await call(first, "Explain", { command }), { valid: true, requiresTownCommit: false });
  await assert.rejects(call(spectator, "Explain", { command }), { status: "PERMISSION_DENIED" });
  await call(first, "Command", { command });
  await until(() => frames.at(-1)?.revision === 1);
  assert.deepEqual(frames.at(-1).zones["hand:0"], [{ hidden: true }]);
  assert.equal((await call(first, "Snapshot")).zones["hand:0"][0].definition.title.length > 0, true);
  assert.deepEqual(await call(first, "Command", { command }), { revision: 1 });
  const reconnected = connect(1);
  assert.deepEqual(await call(reconnected, "Snapshot"), frames.at(-1));
  const rival = connect(0);
  const attempts = await Promise.allSettled([
    call(first, "Command", { command: { id: "concurrent-a", revision: 1, action: "draw" } }),
    call(rival, "Command", { command: { id: "concurrent-b", revision: 1, action: "end" } }),
  ]);
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(attempts.filter(result => result.status === "rejected").length, 1);
  assert.equal((await call(first, "Snapshot")).revision, 2);
  watch.cancel();
});

test("card-game watchers start with a snapshot and then send redacted revision deltas", async t => {
  const service = createCardGameService();
  service.add("duel", duel, 4);
  const { port1, port2 } = new MessageChannel();
  const server = serve(port2, service.bind(() => 1)), client = channel(port1), frames = [];
  t.after(() => { client.close(); server.close(true); port1.close(); port2.close(); });
  const watch = client.call(`${CARD_GAME_SERVICE}/Watch`, { game: "duel" }, { onMessage: frame => frames.push(frame) });
  watch.catch(() => {});
  const game = service.bind(() => 0);
  for (let i = 0; i < 50 && !frames.length; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(frames.length, 1);
  game[`${CARD_GAME_SERVICE}/Command`].handler({ game: "duel", command: { id: "draw", revision: 0, action: "draw" } });
  for (let i = 0; i < 50 && frames.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(frames[0].full, true);
  assert.equal(frames[1].full, false);
  assert.equal(frames[1].baseRevision, 0);
  assert.equal(frames[1].revision, 1);
  assert.deepEqual(frames[1].changes.zones["hand:0"], [{ hidden: true }]);
  watch.cancel();
});

test("an explicitly scheduled Copilot seat plays only its turns and cleans up", async t => {
  const service = createCardGameService();
  service.add("duel", duel, 4);
  const { port1, port2 } = new MessageChannel();
  const server = serve(port2, service.bind(() => 1)), rpc = channel(port1);
  t.after(() => { rpc.close(); server.close(true); port1.close(); port2.close(); });
  const opponent = cardGameChannel(() => rpc, "duel"), human = service.bind(() => 0);
  const sessions = [], disconnected = [], deleted = [];
  const sdk = {
    async createSession() {
      const sessionId = `copilot:${sessions.length}`;
      sessions.push(sessionId);
      return { sessionId, async sendAndWait({ prompt }) {
        const observation = JSON.parse(prompt.slice(prompt.indexOf("\n") + 1));
        assert.equal(observation.snapshot.viewer, 1);
        assert.deepEqual(observation.snapshot.zones["deck:0"], [{ hidden: true }, { hidden: true }, { hidden: true }]);
        return { data: { content: JSON.stringify({ choice: observation.actions.findIndex(move => move.action === "end") }) } };
      }, async abort() {}, async disconnect() { disconnected.push(sessionId); } };
    },
    async deleteSession(id) { deleted.push(id); },
  };
  const scheduled = scheduleCopilotCardPlayer(sdk, opponent, { id: "host:seat1" });
  t.after(() => scheduled.stop());
  const waitFor = async revision => {
    for (let i = 0; i < 100; i++) {
      if ((await opponent.snapshot()).revision >= revision) return;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("Timed out waiting for the scheduled Copilot turn.");
  };
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(sessions.length, 0);
  human[`${CARD_GAME_SERVICE}/Command`].handler({ game: "duel", command: { id: "human:0", revision: 0, action: "end" } });
  await waitFor(2);
  human[`${CARD_GAME_SERVICE}/Command`].handler({ game: "duel", command: { id: "human:2", revision: 2, action: "end" } });
  await waitFor(4);
  await scheduled.stop();
  assert.equal(sessions.length, 2);
  assert.deepEqual(disconnected, sessions);
  assert.deepEqual(deleted, sessions);
  assert.equal((await opponent.snapshot()).active, 0);
});

test("stopping a scheduled Copilot seat aborts its in-flight session before resolving", async t => {
  const service = createCardGameService(), game = service.add("duel", duel, 4);
  const { port1, port2 } = new MessageChannel();
  const server = serve(port2, service.bind(() => 0)), rpc = channel(port1);
  t.after(() => { rpc.close(); server.close(true); port1.close(); port2.close(); });
  let started, rejectSend;
  const ready = new Promise(resolve => { started = resolve; }), calls = [];
  const sdk = {
    async createSession() {
      return { sessionId: "pending", sendAndWait() {
        started();
        return new Promise((_resolve, reject) => { rejectSend = reject; });
      }, async abort() { calls.push("abort"); rejectSend(new Error("aborted")); },
      async disconnect() { calls.push("disconnect"); } };
    },
    async deleteSession() { calls.push("delete"); },
  };
  const scheduled = scheduleCopilotCardPlayer(sdk, cardGameChannel(() => rpc, "duel"), { id: "host:seat0" });
  await ready;
  await scheduled.stop();
  assert.deepEqual(calls, ["abort", "disconnect", "delete"]);
  assert.equal(game.project(0).revision, 0);
});

test("scheduled Copilot failures are surfaced and do not submit a move", async t => {
  const service = createCardGameService(), game = service.add("duel", duel, 4);
  const { port1, port2 } = new MessageChannel();
  const server = serve(port2, service.bind(() => 0)), rpc = channel(port1);
  t.after(() => { rpc.close(); server.close(true); port1.close(); port2.close(); });
  const calls = [];
  const sdk = {
    async createSession() { return { sessionId: "invalid", async sendAndWait() { return { data: { content: '{"choice":999}' } }; },
      async abort() { calls.push("abort"); }, async disconnect() { calls.push("disconnect"); } }; },
    async deleteSession() { calls.push("delete"); },
  };
  const scheduled = scheduleCopilotCardPlayer(sdk, cardGameChannel(() => rpc, "duel"), { id: "host:seat0" });
  await assert.rejects(scheduled.done, /invalid card-game choice/);
  assert.deepEqual(calls, ["abort", "disconnect", "delete"]);
  assert.equal(game.project(0).revision, 0);
});

test("a scheduled Copilot player handles consecutive turns as separate budgets", async t => {
  const service = createCardGameService(), game = service.add("duel", { ...duel, victory: [], turnOrder: [0, 0, 1] }, 4);
  const { port1, port2 } = new MessageChannel();
  const server = serve(port2, service.bind(() => 0)), rpc = channel(port1);
  t.after(() => { rpc.close(); server.close(true); port1.close(); port2.close(); });
  let sessions = 0;
  const sdk = {
    async createSession() {
      sessions++;
      return { sessionId: `turn:${sessions}`, async sendAndWait({ prompt }) {
        const observation = JSON.parse(prompt.slice(prompt.indexOf("\n") + 1));
        return { data: { content: JSON.stringify({ choice: observation.actions.findIndex(move => move.action === "end") }) } };
      }, async abort() {}, async disconnect() {} };
    },
    async deleteSession() {},
  };
  const scheduled = scheduleCopilotCardPlayer(sdk, cardGameChannel(() => rpc, "duel"), { id: "host:seat0", maxActions: 1 });
  t.after(() => scheduled.stop());
  for (let i = 0; i < 100 && game.project(0).active === 0; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(game.project(0).active, 1);
  assert.equal(game.project(0).turn, 3);
  await scheduled.stop();
  assert.equal(sessions, 2);
});

test("algorithmic decisions use revisioned, idempotent commands", async t => {
  const service = createCardGameService();
  service.add("duel", duel, 4, [{ kind: "random" }, null]);
  const { port1, port2 } = new MessageChannel();
  const server = serve(port2, service.bind(() => 0)), client = channel(port1);
  t.after(() => { client.close(); server.close(true); port1.close(); port2.close(); });
  const request = { game: "duel", id: "step", revision: 0 };
  const first = await client.call(`${CARD_GAME_SERVICE}/Act`, request);
  assert.deepEqual(await client.call(`${CARD_GAME_SERVICE}/Act`, request), first);
  const snapshot = await client.call(`${CARD_GAME_SERVICE}/Snapshot`, { game: "duel" });
  assert.ok(snapshot && typeof snapshot === "object" && "revision" in snapshot);
  assert.equal(snapshot.revision, 1);
  await assert.rejects(client.call(`${CARD_GAME_SERVICE}/Act`, { ...request, revision: 1 }), { status: "ABORTED" });
});

test("policy diagnostics are read-only and restricted to the active policy seat", async t => {
  const service = createCardGameService();
  service.add("duel", duel, 4, [{ kind: "random" }, null]);
  const connect = seat => {
    const { port1, port2 } = new MessageChannel();
    const server = serve(port2, service.bind(() => seat)), client = channel(port1);
    t.after(() => { client.close(); server.close(true); port1.close(); port2.close(); });
    return client;
  };
  const own = connect(0), opponent = connect(1), spectator = connect(null);
  const decide = client => client.call(`${CARD_GAME_SERVICE}/Decide`, { game: "duel" });
  await assert.rejects(decide(opponent), { status: "PERMISSION_DENIED" });
  await assert.rejects(decide(spectator), { status: "PERMISSION_DENIED" });
  const first = await decide(own);
  assert.deepEqual(await decide(own), first);
  assert.equal(first.revision, 0);
  const acted = await own.call(`${CARD_GAME_SERVICE}/Act`, { game: "duel", id: "step", revision: 0 });
  assert.ok(acted && typeof acted === "object" && "action" in acted && "candidates" in acted);
  assert.deepEqual(acted.action, first.action);
  assert.deepEqual(acted.candidates, first.candidates);
});

test("a player can advance the configured opponent without receiving its private decision", async t => {
  const service = createCardGameService();
  service.add("duel", duel, 4, [null, { kind: "priority", priority: { draw: 2, end: 1 } }]);
  const { port1, port2 } = new MessageChannel();
  const server = serve(port2, service.bind(() => 0)), client = channel(port1);
  t.after(() => { client.close(); server.close(true); port1.close(); port2.close(); });
  const call = (method, data = {}) => client.call(`${CARD_GAME_SERVICE}/${method}`, { game: "duel", ...data });
  await call("Command", { command: { id: "end", revision: 0, action: "end" } });
  const request = { id: "opponent", revision: 1 };
  assert.deepEqual(await call("Act", request), { acted: true, revision: 2 });
  assert.deepEqual(await call("Act", request), { acted: true, revision: 2 });
  const snapshot = await call("Snapshot");
  assert.ok(snapshot && typeof snapshot === "object" && "zones" in snapshot);
  assert.deepEqual(snapshot.zones["hand:1"], [{ hidden: true }]);
});

test("a rejected town transaction does not advance the policy random stream", () => {
  const contribution = validate(intervention, new Set()).cardGames.get("intervention");
  const definition = { ...contribution.definition, victory: [],
    zones: contribution.definition.zones.map(zone => zone.id === "hand" ? { ...zone, cards: ["signal", "signal"] } : zone),
    actions: contribution.definition.actions.filter(action => action.id === "signal") };
  const services = [createCardGameService(), createCardGameService()];
  let reject = true;
  for (const [index, service] of services.entries()) {
    const town = createSyntheticCardTown(contribution.environment);
    service.add("town", definition, 1, [{ kind: "random" }, null], {
      read: town.read,
      commit(revision, commands) {
        if (index === 0 && reject) { reject = false; throw new Error("Town refused."); }
        town.commit(revision, commands);
      },
    }, { replayIdentitySeed: "policy-replay" });
  }
  const first = services[0].bind(() => 0)[`${CARD_GAME_SERVICE}/Act`].handler;
  const baseline = services[1].bind(() => 0)[`${CARD_GAME_SERVICE}/Act`].handler;
  const request = { game: "town", id: "move", revision: 0 };
  assert.throws(() => first(request), /Town refused/);
  assert.deepEqual(first(request), baseline(request));
});

test("invalid policies are rejected before automatic town effects at registration", () => {
  const contribution = validate(intervention, new Set()).cardGames.get("intervention");
  const definition = { ...contribution.definition, actions: [{
    id: "automatic", phases: ["act"], automatic: true, limitPerTurn: 1,
    when: "result = 1 == 1", effects: [{ type: "town", command: "signal" }],
  }] };
  const town = createSyntheticCardTown(contribution.environment), service = createCardGameService();
  assert.throws(() => service.add("town", definition, 1, [{ kind: "not-a-policy" }, null], town));
  assert.equal(town.read().values.signals, 0);
  service.add("town", definition, 1, [{ kind: "random" }, null], town);
  assert.equal(town.read().values.signals, 1);
});

test("trusted checkpoints restore cards, policy streams, and duplicate receipts", () => {
  const service = createCardGameService();
  service.add("duel", { ...duel, actions: [duel.actions[0]] }, 4, [{ kind: "random" }, null]);
  const methods = service.bind(() => 0), act = methods[`${CARD_GAME_SERVICE}/Act`].handler;
  const request = { game: "duel", id: "first", revision: 0 };
  const first = act(request), checkpoint = JSON.parse(JSON.stringify(service.checkpoint("duel")));
  const restored = createCardGameService();
  restored.restore("duel", checkpoint);
  const original = service.bind(() => 0), recovered = restored.bind(() => 0);
  assert.deepEqual(recovered[`${CARD_GAME_SERVICE}/Snapshot`].handler({ game: "duel" }),
    original[`${CARD_GAME_SERVICE}/Snapshot`].handler({ game: "duel" }));
  assert.deepEqual(recovered[`${CARD_GAME_SERVICE}/Act`].handler(request), first);
  const next = { game: "duel", id: "second", revision: 1 };
  assert.deepEqual(recovered[`${CARD_GAME_SERVICE}/Act`].handler(next), original[`${CARD_GAME_SERVICE}/Act`].handler(next));
  const bad = structuredClone(checkpoint);
  const [zone] = Object.keys(bad.game.state.zones);
  bad.game.state.zones[zone].push(bad.game.state.zones[zone][0]);
  assert.throws(() => createCardGameService().restore("bad", bad), /checkpoint/);
  const badReceipt = structuredClone(checkpoint);
  badReceipt.game.receipts[0][1].result.revision++;
  assert.throws(() => createCardGameService().restore("bad", badReceipt), /checkpoint/);
  const badHistory = structuredClone(checkpoint);
  badHistory.game.state.history[0].resourceSpends = [{ resource: "energy", amount: -1 }];
  assert.throws(() => createCardGameService().restore("bad", badHistory), /checkpoint/);
});

test("restoring a checkpoint does not repeat automatic town effects", () => {
  const contribution = validate(intervention, new Set()).cardGames.get("intervention");
  const definition = { ...contribution.definition, victory: [], actions: [
    { id: "automatic", phases: ["act"], automatic: true, limitPerTurn: 1,
      when: "result = 1 == 1", effects: [{ type: "town", command: "signal" }] },
    contribution.definition.actions.find(action => action.id === "end"),
  ] };
  const town = createSyntheticCardTown(contribution.environment), service = createCardGameService();
  service.add("town", definition, 1, [null, null], town);
  assert.equal(town.read().values.signals, 1);
  const restored = createCardGameService();
  restored.restore("town", service.checkpoint("town"), town);
  assert.equal(town.read().values.signals, 1);
  restored.bind(() => 0)[`${CARD_GAME_SERVICE}/Command`].handler({
    game: "town", command: { id: "end", revision: 0, action: "end" },
  });
  assert.equal(town.read().values.signals, 2);
});

test("checkpoints allow multiple phase advances within one action", () => {
  const definition = { ...duel, maxActions: 1, actions: [{
    id: "advanceTwice", phases: ["play"], when: "result = 1 == 1",
    effects: [{ type: "advance" }, { type: "advance" }],
  }] };
  const service = createCardGameService(), game = service.add("duel", definition, 1);
  game.submit(0, { id: "advance", revision: 0, action: "advanceTwice" });
  assert.equal(game.inspect().turn, 3);
  assert.deepEqual(createCardGameService().restore("duel", service.checkpoint("duel")).inspect(), game.inspect());
});

test("checkpoints preserve the authority's turn budget", () => {
  const service = createCardGameService(), game = service.add("duel", duel, 1, [null, null], null, { maxTurns: 1 });
  const restored = createCardGameService().restore("duel", service.checkpoint("duel"));
  const command = { id: "end", revision: 0, action: "end" };
  game.submit(0, command);
  restored.submit(0, command);
  assert.deepEqual(restored.inspect(), game.inspect());
  assert.equal(restored.project(0).status, "limit");
  assert.equal(restored.project(0).turn, 1);
});

test("the city server hosts the same card authority without coupling its clock", async t => {
  const service = createCardGameService();
  service.add("duel", duel, 4);
  const server = createServer({ name: "sample/cards", issues: [], pulls: [], people: [] }, {}, { cardGames: service });
  const { port1, port2 } = new MessageChannel();
  const served = server.serve(port2, { clientId: "player", cardSeat: () => 0 });
  const client = connectCity(port1, { id: "player" });
  t.after(() => { client.close(); served.close(true); server.close(); port1.close(); port2.close(); });
  await client.ready;
  const cards = client.cardGame("duel");
  const before = server.world.time;
  server.step();
  assert.ok(server.world.time > before);
  assert.equal((await cards.snapshot()).revision, 0);
  const time = server.world.time;
  await cards.submit({ id: "draw", revision: 0, action: "draw" });
  assert.equal(server.world.time, time);
  assert.equal((await cards.snapshot()).revision, 1);
});

test("the city worker registers card games and binds seats to trusted ports", async () => {
  const control = new MessageChannel(), host = cityWorker(control.port2), clients = [];
  control.port1.postMessage(frame({ k: "init", p: {
    data: { name: "sample/cards", issues: [], pulls: [], people: [] },
    cardGames: [{ id: "duel", definition: duel, seed: 4 }],
  } }));
  const join = (id, seats, n) => {
    const { port1, port2 } = new MessageChannel();
    control.port1.postMessage(frame({ k: "port", p: { clientId: id, cardSeats: seats, n } }), [port2]);
    const client = connectCity(port1, { id });
    clients.push(client);
    return client;
  };
  const first = join("first", { duel: 0 }, 1), second = join("second", { duel: 1 }, 2);
  const spectator = join("spectator", { duel: null }, 3), unauthorized = join("outsider", {}, 4);
  try {
    await Promise.all(clients.map(client => client.ready));
    const firstGame = first.cardGame("duel"), secondGame = second.cardGame("duel");
    await assert.rejects(unauthorized.cardGame("duel").snapshot(), { status: "PERMISSION_DENIED" });
    await assert.rejects(spectator.cardGame("duel").submit({ id: "bad", revision: 0, action: "draw" }),
      { status: "PERMISSION_DENIED" });
    await firstGame.submit({ id: "draw", revision: 0, action: "draw" });
    assert.ok((await firstGame.snapshot()).zones["hand:0"][0].definition);
    assert.deepEqual((await secondGame.snapshot()).zones["hand:0"], [{ hidden: true }]);
    assert.equal((await secondGame.snapshot()).revision, 1);
  } finally {
    for (const client of clients) client.close();
    control.port1.postMessage(frame({ k: "close" }));
    host.server?.close();
    control.port1.close();
    control.port2.close();
  }
});

test("the city worker binds explicit live-town inputs and authorized events", async () => {
  const control = new MessageChannel(), host = cityWorker(control.port2), { port1, port2 } = new MessageChannel();
  const definition = validate(intervention, new Set()).cardGames.get("intervention").definition;
  control.port1.postMessage(frame({ k: "init", p: {
    data: { name: "sample/cards", issues: [{ id: "i1", state: "open" }], pulls: [], people: [] },
    cardGames: [{ id: "town", definition, seed: 4, cityTown: {
      inputs: { openIssues: { kind: "issue", state: "open" }, signals: { value: 0 } },
      events: { signal: "cardgame:signal" },
    } }],
  } }));
  control.port1.postMessage(frame({ k: "port", p: { clientId: "player", cardSeats: { town: 0 } } }), [port2]);
  const client = connectCity(port1, { id: "player" });
  try {
    await client.ready;
    const game = client.cardGame("town"), events = [];
    host.server.world.on("cardgame:signal", event => events.push(event));
    const move = (await game.legal()).actions.find(action => action.action === "signal");
    host.server.transact({ clientId: "writer", seq: 1, ops: [{ op: "merge", key: "issues/i1", value: { state: "closed" } }] });
    await assert.rejects(game.submit({ id: "closed", revision: 0, ...move }));
    assert.equal((await game.snapshot()).revision, 0);
    host.server.transact({ clientId: "writer", seq: 2, ops: [{ op: "merge", key: "issues/i1", value: { state: "open" } }] });
    await game.submit({ id: "open", revision: 0, ...move });
    host.server.step();
    assert.equal(events.length, 1);
    assert.equal(events[0].cardCommand, "signal");
    const finished = await game.snapshot();
    assert.equal(finished.status, "finished");
    assert.equal(finished.outcome, 0);
  } finally {
    client.close();
    control.port1.postMessage(frame({ k: "close" }));
    host.server?.close();
    control.port1.close();
    control.port2.close();
  }
});

test("a duplicate City transaction is not reported as a successful town effect", () => {
  const server = { revision: 1, world: { frame: 1 }, model: {}, transact: () => ({ duplicate: true }) };
  const town = createCityCardTown(server, { clientId: "cards", readValues: () => ({}), events: { signal: "cardgame:signal" } });
  assert.throws(() => town.commit(town.read().revision, ["signal"]), /already acknowledged/);
});

test("an authorized card event observes the current city and does not commit after the town changes", () => {
  const definition = validate(intervention, new Set()).cardGames.get("intervention");
  const service = createCardGameService();
  const server = createServer({ name: "sample/cards", issues: [{ id: "i1", state: "open" }], pulls: [], people: [] }, {}, { cardGames: service });
  try {
    const town = createCityCardTown(server, {
      clientId: "card-town",
      readValues: model => ({ openIssues: model.entities.filter(entity => entity.kind === "issue" && entity.state === "open").length, signals: 0 }),
      events: { signal: "cardgame:signal" },
    });
    const game = service.add("town", definition.definition, 4, [null, null], town), events = [];
    server.world.on("cardgame:signal", event => events.push(event));
    const move = game.legal(0).find(action => action.action === "signal");
    server.transact({ clientId: "writer", seq: 1, ops: [{ op: "merge", key: "issues/i1", value: { state: "closed" } }] });
    assert.throws(() => game.submit(0, { id: "closed", revision: 0, ...move }), /predicate/);
    assert.equal(game.inspect().revision, 0);
    server.transact({ clientId: "writer", seq: 2, ops: [{ op: "merge", key: "issues/i1", value: { state: "open" } }] });
    game.submit(0, { id: "open", revision: 0, ...move });
    server.step();
    assert.equal(events.length, 1);
    assert.equal(events[0].cardCommand, "signal");
  } finally { server.close(); }
});
