// A template for a new game. Load <script src="city/examples/game.js"> after engine/city.js, then pick it by id:
// RepoTown.mount(container, { id: "city", data, game: "standup" }) or RepoTown.spawn({ data, game: "standup" }).
// The city worker loads this same file by its URL. See city.md "Game files".
"use strict";

RepoTown.registerGame("standup", {
  defaultScript: "attendee",
  scripts: {
    // Everyone meets at the town hall, reports the open pull requests, then goes back to their own lots.
    *attendee(npc, api) {
      yield api.walkTo("branch");
      const open = api.find({ kind: "pull", state: "open" }).length;
      api.say(`${open} open pull request${open === 1 ? "" : "s"}`, 3);
      yield 3;
      for (;;) {
        yield api.walkTo(api.pick(npc.person.visits) || "branch");
        yield 1;
      }
    },
  },
});
