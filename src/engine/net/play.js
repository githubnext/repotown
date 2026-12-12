// Phone controllers send intentions to the presenter's simulation, never store edits or GitHub requests.
"use strict";

const { doorOf, roadAt } = require("../layout.js");
const { text } = require("../util.js");
const { copilotTask } = require("../workflow.js");

const PAGE = 40;

function hostPlayers(world, room) {
  if (world.live || !world.createPlayer) throw new Error("City play needs a local simulation");
  const players = new Map();
  let version = -1;
  /** @type {Array<{ id: string, label: string, task?: boolean, draft?: boolean, ready?: boolean, point?: number[] }>} */
  let targets = [];
  function refresh() {
    for (const p of players.values()) if (p.claim && !p.claim.active) release(p);
    targets = [];
    for (const n of world.npcs) {
      if (copilotTask(n))
        targets.push({ id: n.id, task: true, label: `Copilot: ${n.person.visits[0]}` });
    }
    for (const e of world.model.entities) {
      if (e.kind === "agent" && e.engine === "copilot" && e.state === "running")
        targets.push({ id: e.id, task: true, label: `Copilot: ${e.label}` });
      if (e.kind === "pull" && ["open", "draft"].includes(e.state))
        targets.push({ id: e.id, label: `${e.number ? `#${e.number}` : e.id} ${e.label}`, draft: e.state === "draft", ready: e.stack.ready });
    }
    for (const t of targets) {
      const at = world.plan.lots.get(t.id) || world.npc(t.id);
      if (at) t.point = [at.x, at.z];
    }
    version = world.version;
  }
  function release(p) {
    p.claim?.release();
    p.claim = null;
    p.actor = "";
  }
  function send(from, p, message) {
    const pages = Math.max(1, Math.ceil(targets.length / PAGE));
    p.page = Math.min(p.page, pages - 1);
    const n = world.npc(p.actor);
    const b = world.plan.bounds;
    pipe.send(from, JSON.stringify({ actor: p.actor, message, page: p.page, pages,
      bounds: [roadAt(b.minBx), roadAt(b.minBz), roadAt(b.maxBx + 1), roadAt(b.maxBz + 1)],
      targets: n ? targets.slice(p.page * PAGE, (p.page + 1) * PAGE) : [],
      position: n && [n.x, n.z] }));
  }
  function broadcast() {
    refresh();
    for (const [from, p] of players) send(from, p);
  }
  function act(from, p, cmd) {
    if (cmd.op === "join") {
      if (p.claim?.active) return "Already playing.";
      const who = room.state()?.participants.find(person => person.id === from);
      if (!who) return "Waiting for the room. Tap Play City again.";
      const claim = world.createPlayer(who);
      if (!claim) return "Your actor is unavailable.";
      p.actor = claim.id; p.claim = claim;
      return `Playing as ${world.npc(p.actor).person.label}.`;
    }
    if (cmd.actor !== p.actor) return "You can only control your own actor.";
    if (!p.claim?.active) return "Tap Play City first.";
    if (cmd.op === "leave") { release(p); return "You left City."; }
    const n = world.npc(p.actor), by = n.person.label;
    if (cmd.op === "page" && Number.isSafeInteger(cmd.page) && cmd.page >= 0) {
      p.page = cmd.page;
      return "";
    }
    if (cmd.op === "walk") {
      if (!p.claim.walk(cmd.x, cmd.z)) return "Outside the city.";
      return n.walking ? "Walking…" : "Arrived.";
    }
    const e = world.model.byId.get(cmd.target);
    if (!e) return "Target unavailable.";
    if (cmd.op === "visit") {
      const lot = world.plan.lots.get(e.id), at = lot ? doorOf(lot, n) : world.npc(e.id);
      return at && p.claim.walk(at.x, at.z) ? `Walking to ${e.label}.` : "Destination unavailable.";
    }
    if (cmd.op === "steer" || cmd.op === "comment") {
      const line = typeof cmd.body === "string" && text(cmd.body, "message", 80);
      if (!line) return "Enter a message.";
      const steer = cmd.op === "steer";
      if (!(steer ? world.steer(e.id, line, by) : world.comment(e.id, line, by))) return "Task or PR no longer active.";
      p.claim.say(line);
      return steer ? "Guidance sent to Copilot." : "Comment posted.";
    }
    if (e.kind !== "pull") return "Select a pull request.";
    if (cmd.op === "ready") return world.markReady(e.id, by) ? "Ready for review." : "Not a draft.";
    if (cmd.op === "merge") return world.merge(e.id, by) ? "Merged." : "Merge blocked: check approval, checks and earlier floors.";
    return "Unknown action.";
  }
  function reset() {
    for (const p of players.values()) release(p);
    players.clear();
  }
  const pipe = room.pipe("city-play", {
    message(from, frame) {
      let cmd;
      try { cmd = JSON.parse(frame); } catch { cmd = null; }
      const p = players.get(from) || { actor: "", page: 0 };
      players.set(from, p);
      let message;
      try { message = cmd ? act(from, p, cmd) : "Invalid command."; }
      catch (err) { message = err.message; }
      if (version !== world.version) {
        refresh();
        for (const [id, other] of players) if (id !== from) send(id, other);
      }
      send(from, p, message);
    },
    leave(from) {
      const p = players.get(from);
      players.delete(from);
      if (p?.claim) release(p);
    },
    reset,
    error(err) { reset(); console.error(err); },
  });
  const timer = setInterval(() => {
    if (!players.size) return;
    if (version !== world.version) return broadcast();
    for (const [id, p] of players) {
      const n = p.actor && world.npc(p.actor);
      if (n?.walking) pipe.send(id, JSON.stringify({ moving: p.actor, position: [n.x, n.z] }));
    }
  }, 250);
  const off = world.on("npc:arrived", e => {
    for (const [id, p] of players) if (p.actor === e.id && p.claim.active && !world.npc(e.id).walking) send(id, p, "Arrived.");
  });
  return { close() { clearInterval(timer); off(); reset(); pipe.close(); } };
}

module.exports = { hostPlayers };
