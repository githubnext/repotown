// Fixture game file: everyone patrols, except that the "clumsy" script throws shortly after it starts.
"use strict";

RepoTown.registerGame("fixture", {
  defaultScript: "patrol",
  scripts: {
    *clumsy(npc, api) {
      api.say("Hold my coffee", 2);
      yield 0.2;
      throw new Error("dropped the build");
    },
  },
});
