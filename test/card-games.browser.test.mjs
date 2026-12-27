import assert from "node:assert/strict";
import { cityTest } from "./city-browser.mjs";
import { gameCatalog } from "../src/engine/cards/service.js";
import { study } from "../src/engine/cards/study.js";
import pack from "../src/engine/cards/games.json" with { type: "json" };

cityTest("Card games on the title screen opens the Workshop and starts a playable match", async ({ navigate, evaluate, waitForNavigation }) => {
  await navigate("?theme=daylight&counters=issues&navigationButtons=0");
  const loaded = waitForNavigation();
  await evaluate(({ document }) => {
    const button = document.querySelector('#landing [data-choice="cardGames"]');
    if (!button?.checkVisibility()) throw new Error("Missing Card games choice");
    button.click();
  });
  await loaded;
  const result = await evaluate(async window => {
    const { document, location } = window;
    for (let i = 0; i < 250 && !document.querySelector('[data-game="workshop:duel"]'); i++) await new Promise(r => setTimeout(r, 20));
    const games = [...document.querySelectorAll("[data-game]")].map(button => button.dataset.game);
    document.querySelector('[data-game="workshop:duel"]').click();
    const board = window.town.viewer.cardGames;
    for (let i = 0; i < 250 && !board.inspect().match?.legal.some(move => !move.auto); i++) await new Promise(r => setTimeout(r, 20));
    const { game, legal, seat, active } = board.inspect().match;
    return { games, game, playable: seat === active && legal.some(move => !move.auto), params: Object.fromEntries(new URLSearchParams(location.search)) };
  });
  assert.deepEqual(result.games, [
    "workshop:duel",
    "workshop:pairs",
    "workshop:intervention",
    "workshop:merge-queue",
    "workshop:conflict-garden",
    "workshop:incident-runbook",
  ]);
  assert.equal(result.game, "workshop:duel");
  assert.ok(result.playable);
  assert.deepEqual(result.params, { demo: "", cardGames: "", theme: "daylight", counters: "issues", navigationButtons: "0" });
});

cityTest("pair choices identify the matching cards in the current hand after a redraw", async ({ navigate, evaluate }) => {
  await navigate("?demo&cardGames&cityTime");
  const result = await evaluate(async ({ town, document }) => {
    const board = town.viewer.cardGames;
    await town.viewer.planetariums.ready;
    await board.start("workshop:pairs", { seed: 1 });
    async function choices(turn) {
      for (let i = 0; i < 250 && board.inspect().match?.turn !== turn; i++) await new Promise(r => setTimeout(r, 20));
      const hand = [...document.querySelectorAll(".card-bottom .card-face")];
      hand[1].click();
      return { titles: hand.map(card => card.querySelector("strong").textContent),
        actions: [...document.querySelectorAll(".card-selected .card-action")].map(b => b.textContent) };
    }
    const first = await choices(1);
    document.querySelectorAll(".card-selected .card-action")[1].click();
    const next = await choices(3);
    return { first, next, score: board.inspect().match.players[0].score };
  });
  assert.deepEqual(result.first, { titles: ["Moon", "Sun #2", "Sun #3", "Sun #4"],
    actions: ["Pair with Sun #3", "Pair with Sun #4", "Discard"] });
  assert.equal(result.score, 2);
  assert.deepEqual(result.next, { titles: ["Moon #1", "Sun #2", "Moon #3", "Sun #4"],
    actions: ["Pair with Sun #4", "Discard"] });
});

cityTest("the match table keeps the hand visible and shows played cards on both sides", async ({ navigate, evaluate, send }) => {
  await navigate("?demo&cardGames&cityTime");
  await evaluate(async ({ town }) => {
    await town.viewer.planetariums.ready;
    await town.viewer.cardGames.start("workshop:duel", { seed: 1 });
    for (let i = 0; i < 250 && !town.viewer.cardGames.inspect().match?.legal.some(move => !move.auto); i++)
      await new Promise(r => setTimeout(r, 20));
  });
  const inspect = () => evaluate(({ document }) => {
    const root = document.querySelector(".card-match"), hand = root.querySelector(".card-bottom .card-row");
    const cards = [...hand.querySelectorAll(".card-face")];
    const rect = hand.getBoundingClientRect(), bounds = root.getBoundingClientRect();
    const first = cards[0].getBoundingClientRect();
    return { open: hand.checkVisibility(), count: cards.length, inBounds: rect.top >= bounds.top && rect.bottom <= bounds.bottom,
      clickable: document.elementFromPoint(first.x + first.width / 2, first.y + first.height / 2)?.closest(".card-face") === cards[0],
      own: root.querySelectorAll(".card-right .card-face").length, opponent: root.querySelectorAll(".card-left .card-face").length,
      hidden: [...root.querySelectorAll(".card-left .card-face")].some(card => /Hand card/.test(card.ariaLabel ?? "")) };
  });
  assert.deepEqual(await inspect(), { open: true, count: 3, inBounds: true, clickable: true, own: 0, opponent: 0, hidden: false });
  await evaluate(async ({ document, town }) => {
    document.querySelector(".card-bottom .card-face").click();
    document.querySelector(".card-action").click();
    for (let i = 0; i < 250 && town.viewer.cardGames.inspect().match?.turn !== 3; i++)
      await new Promise(r => setTimeout(r, 20));
  });
  const played = await inspect();
  assert.equal(played.own, 1);
  assert.equal(played.opponent, 1);
  assert.equal(played.hidden, false);
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await evaluate(async window => new Promise(resolve => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve))));
  const mobile = await inspect();
  assert.ok(mobile.open && mobile.inBounds && mobile.clickable && mobile.count > 0);
});

cityTest("duplicate game cards have distinct accessible names across hands and played zones", async ({ navigate, evaluate }) => {
  await navigate("?demo&cardGames&cityTime");
  const result = await evaluate(async ({ town, document }) => {
    const board = town.viewer.cardGames;
    await town.viewer.planetariums.ready;
    await board.start("workshop:duel", { seed: 1 });
    async function waitFor(turn) {
      for (let i = 0; i < 250; i++) {
        if (board.inspect().match?.turn === turn && document.querySelector(".card-bottom .card-face")) return;
        await new Promise(r => setTimeout(r, 20));
      }
      throw new Error(`Timed out waiting for turn ${turn}`);
    }
    const names = () => [...document.querySelectorAll(".card-zone .card-face")].map(button => button.ariaLabel);
    await waitFor(1);
    const first = names();
    const descriptions = [...document.querySelectorAll(".card-bottom .card-face")].map(button => button.getAttribute("aria-description"));
    document.querySelector(".card-bottom .card-face").click();
    document.querySelector(".card-action").click();
    await waitFor(3);
    const next = names();
    await board.close();
    return { first, next, descriptions };
  });
  for (const names of [result.first, result.next]) {
    assert.ok(names.every(name => name && /, (Hand|Seat \d+ \w+) card \d+$/.test(name)));
    assert.equal(new Set(names).size, names.length);
  }
  assert.ok(result.first.some(name => name.endsWith("Hand card 1")));
  assert.ok(result.next.some(name => name.includes("Seat 1 mat card 1")));
  assert.ok(result.descriptions.every(description => /Cost: \d+/.test(description) && /Points: \d+/.test(description)));
});

cityTest("score and energy changes are announced as accessible match status", async ({ navigate, evaluate, send }) => {
  await navigate("?demo&cardGames&cityTime");
  await evaluate(async ({ town }) => {
    await town.viewer.planetariums.ready;
    town.viewer.closeInspector();
    await town.viewer.cardGames.start("workshop:duel", { seed: 1 });
    for (let i = 0; i < 250; i++) {
      if (town.viewer.cardGames.inspect().match?.revision === 1) return;
      await new Promise(r => setTimeout(r, 20));
    }
    throw new Error("Missing opening turn");
  });
  async function scoreboard() {
    const { nodes } = await send("Accessibility.getFullAXTree");
    const byId = new Map(nodes.map(node => [node.nodeId, node]));
    return nodes.filter(node => !node.ignored && node.role?.value === "StaticText" && /^You:/.test(node.name?.value ?? ""))
      .map(node => ({ text: node.name.value, role: byId.get(node.parentId)?.role?.value }));
  }
  const first = await scoreboard();
  await evaluate(async ({ town, document }) => {
    document.querySelector(".card-bottom .card-face").click();
    document.querySelector(".card-action").click();
    for (let i = 0; i < 250; i++) {
      if (town.viewer.cardGames.inspect().match?.revision === 5) return;
      await new Promise(r => setTimeout(r, 20));
    }
    throw new Error("Missing next player turn");
  });
  const next = await scoreboard();
  assert.equal(first.length, 1);
  assert.equal(next.length, 1);
  assert.equal(first[0].role, "status");
  assert.equal(next[0].role, "status");
  assert.match(first[0].text, /^You: 0 points · 3 energy · 3 cards/);
  assert.match(next[0].text, /^You: 2 points · 3 energy · 3 cards/);
  assert.notEqual(next[0].text, first[0].text);
});

cityTest("Play again deals a fresh local match only after the result", async ({ navigate, evaluate }) => {
  await navigate("?demo&cardGames&cityTime");
  const result = await evaluate(async ({ town, document }) => {
    const board = town.viewer.cardGames;
    await town.viewer.planetariums.ready;
    await board.start("workshop:intervention");
    const button = label => [...document.querySelectorAll(".card-command")].find(b => b.textContent === label);
    async function waitFor(turn) {
      for (let i = 0; i < 250; i++) {
        const match = board.inspect().match;
        if (match?.turn === turn) return match;
        await new Promise(r => setTimeout(r, 20));
      }
      throw new Error(`Timed out waiting for turn ${turn}`);
    }
    for (const turn of [1, 3, 5]) {
      await waitFor(turn);
      if (button("Play again")) throw new Error("Replay offered during play");
      button("Stand by").click();
    }
    await waitFor(7);
    if (!button("Play again")) throw new Error("Missing replay at the result");
    button("Play again").click();
    const match = await waitFor(1);
    button("Stand by").click();
    await waitFor(3);
    button("Leave game").click();
    return { game: match.game, scores: match.players.map(p => p.score), outcome: match.outcome, closed: !board.inspect().match };
  });
  assert.deepEqual(result, { game: "workshop:intervention", scores: [0, 0], outcome: null, closed: true });
});

cityTest("connected tables reattach to the existing City authority rather than starting a local game", async ({ evaluate }) => {
  const result = await evaluate(async ({ RepoTown, document }) => {
    const server = RepoTown.spawn({ data: { name: "local/workshop", host: false } });
    const box = document.createElement("div");
    document.body.append(box);
    const client = server.connect({ id: "player" });
    try {
      await client.ready;
      const access = await client.cardGames.start({ game: "workshop:intervention" });
      const attach = async (revision, act) => {
        const viewer = RepoTown.view(box, null, { world: client, active: false, motion: false, sound: false });
        try {
          viewer.cardGames.resume(access);
          for (let i = 0; i < 250; i++) {
            const state = viewer.cardGames.inspect().match;
            if (state?.revision === revision) {
              await act(viewer.cardGames);
              return state;
            }
            await new Promise(r => setTimeout(r, 20));
          }
          throw new Error("Missing authoritative card snapshot");
        } finally { viewer.destroy(); }
      };
      const first = await attach(0, games => games.submit(0));
      const after = await attach(2, games => games.close());
      return { seats: [first.seat, after.seat], score: after.players[0].score, history: after.history.map(row => row.action) };
    } finally { server.terminate(); box.remove(); }
  });
  assert.deepEqual(result, { seats: [0, 0], score: 1, history: ["signal", "signal"] });
});

cityTest("a human plays in the offline workshop and worker action traces match Node", async ({ navigate, evaluate, send }) => {
  await navigate("?demo&cardGames&cityTime");
  await evaluate(async w => {
    const v = w.town.viewer;
    await v.planetariums.ready;
    const start = w.document.querySelector('[data-game="workshop:duel"]');
    if (!start) throw new Error("Workshop inspector did not open");
    start.click();
    for (let i = 0; i < 250; i++) {
      if (v.cardGames.inspect().match?.revision === 1) return;
      await new Promise(r => setTimeout(r, 20));
    }
    throw new Error("Card table timed out");
  });
  await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  const games = await evaluate(async w => {
    const v = w.town.viewer;
    const state = () => w.RepoTown.query("town", { what: "cardGames" }).match;
    w.document.querySelector(".card-bottom .card-face").click();
    w.document.querySelector(".card-action").click();
    for (let i = 0; i < 250 && state()?.revision !== 5; i++) await new Promise(r => setTimeout(r, 20));
    const match = state();
    await v.cardGames.close();
    return { match, games: v.cardGames.list() };
  });
  assert.equal(games.match.turn, 3);
  assert.ok(games.match.players[0].score > 0 && games.match.players[1].score > 0);
  assert.equal(games.games.length, 6);
  const catalog = gameCatalog();
  for (const { id, strategies } of games.games) {
    const options = { players: strategies.slice(0, 2), seeds: [5, 73], trace: true, town: { issues: 3, pulls: 1, time: 40 } };
    const expected = await study(catalog.get(id), options);
    const result = await evaluate((w, key, settings) => w.town.viewer.cardGames.study(key, settings), id, options);
    assert.deepEqual(result, JSON.parse(JSON.stringify(expected)));
    assert.equal(result.invalid + result.violations + result.limits, 0);
  }
  const edit = await evaluate((w, manifest) => {
    const v = w.town.viewer;
    manifest.id = "custom";
    const handle = v.ui.install(manifest);
    const duel = manifest.contributes.find(c => c.id === "duel");
    duel.view.title = "New game";
    handle.reload(manifest);
    duel.view.win = "unknown > 3";
    let error;
    try { handle.reload(manifest); } catch (e) { error = e.message; }
    const title = v.cardGames.list().find(game => game.id === "custom:duel").title;
    handle.dispose();
    return { error, title, count: v.cardGames.list().length };
  }, pack);
  assert.match(edit.error, /unknown input/);
  assert.equal(edit.title, "New game");
  assert.equal(edit.count, 6);
});
