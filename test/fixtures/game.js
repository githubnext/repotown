// Loaded only by the diagnostic page's import map and the Node fixture world.
import { GAMES as games, SCRIPTS as scripts } from "../../src/engine/games.js";

export const GAMES = { ...games, fixture: "patrol" };
export const SCRIPTS = {
  ...scripts,
  *editor(npc, api) {
    const [pull] = npc.person.visits;
    api.edit(pull);
    yield 1;
    api.edit(pull);
  },
  *clumsy(_npc, api) {
    api.say("Hold my coffee", 2);
    yield 0.2;
    throw new Error("dropped the build");
  },
  *courier(npc, api) {
    api.place("#12");
    npc.memory.got = api.get("#13").id;
    const arrived = yield api.walkTo("octo-org/docs#7");
    api.say(`arrived ${arrived}`);
    const event = yield api.waitFor("bell", e => e.loud);
    npc.memory.rang = event.loud;
    api.emit("done", { lot: npc.lot });
  },
  watcher: {
    init(_npc, api) { api.place("branch"); },
    on: {
      "entity:changed"(npc, e) { npc.memory.change = [e.id, e.changed, e.previous.state]; },
    },
  },
};
