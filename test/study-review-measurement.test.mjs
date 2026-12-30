import assert from "node:assert/strict";
import test from "node:test";
import town from "../public/engine/modules/index.js";
import { advanceTrust, aiTrustTown, openPullCount, trustObservation } from "../public/cracktro/studies/ai-trust-town.js";
import { developerTrial } from "../public/cracktro/studies/developer-town.js";
import { sampleAI } from "../src/engine/playbooks/ai-metrics.js";

// The original study predicates count all draft and open PRs, not just review-eligible PRs.
const originalOpenPulls = entities => entities.filter(e => e.kind === "pull" && ["draft", "open"].includes(e.state)).length;

function launch(seed, config) {
  const scenario = aiTrustTown(seed, config);
  const world = town.createWorld(scenario.data, scenario.game);
  for (const { manifest, developers } of scenario.playbooks)
    world.playbooks.enable(town.playbooks.find(book => book.id === manifest), developers);
  return world;
}

test("open pull measurement retains the original predicate across entity states", () => {
  const entities = [
    { kind: "pull", state: "draft" }, { kind: "pull", state: "open" },
    { kind: "pull", state: "open", checks: "failing" }, { kind: "pull", state: "merged" },
    { kind: "pull", state: "closed" }, { kind: "pull" }, { kind: "issue", state: "open" },
    { kind: "issue", state: "draft" }, { state: "open" },
  ];
  assert.equal(originalOpenPulls(entities), 3);
  assert.equal(openPullCount(entities), originalOpenPulls(entities));
  assert.equal(openPullCount([]), 0);

  const world = launch(7, { policy: "open", developerModel: true });
  const observation = trustObservation({ ...world, model: { ...world.model, entities } });
  assert.equal(JSON.parse(observation.metrics).open, originalOpenPulls(entities));
  // Backlog is the eligible-review queue, not the live open/draft count.
  assert.equal(observation.backlog, world.playbooks.aiTrust().timeline.at(-1).backlog);
  assert.notEqual(observation.backlog, originalOpenPulls(entities));
});

test("review backlog excludes drafts and pulls not currently eligible for human review", () => {
  const cases = [
    { id: "eligible", item: {}, pull: {} },
    { id: "draft", item: {}, pull: { state: "draft" } },
    { id: "approved", item: { votes: ["reviewer"] }, pull: {} },
    { id: "no-human-review", item: { H: false }, pull: {} },
    { id: "ci-running", item: { ci: true }, pull: {} },
    { id: "review-running", item: {}, pull: {} },
    { id: "failing-checks", item: {}, pull: { checks: "failure", requireCI: true } },
    { id: "changes-requested", item: {}, pull: { review: "changes" } },
  ];
  const items = new Map(), pulls = new Map();
  for (const { id, item, pull } of cases) {
    items.set(id, { id, kind: "pull", H: true, votes: [], humanGoal: 1, bugs: [], ...item });
    pulls.set(id, { id, kind: "pull", state: "open", ...pull });
  }
  const ctx = { now: 0, observingSince: 0, config: { aiTrust: {} }, ai: { people: new Map(), timeline: [] },
    items, model: { byId: pulls }, jobs: new Map([["pull:review-running", {}]]), ledger: {} };
  sampleAI(ctx);
  assert.equal(ctx.ai.timeline[0].backlog, 1);
  assert.equal(originalOpenPulls([...pulls.values()]), 8);
});

test("trust and developer study paths retain matched open and review backlog measurements", () => {
  for (const seed of [7, 41]) {
    const config = { policy: "open", developerModel: true, adopters: 4, interactionStrategy: "delegator" };
    const world = launch(seed, config);
    const trial = developerTrial(seed, config, false);
    for (let day = 0; day < 4; day++) {
      advanceTrust(town, world, seed, config, day);
      trial.advance();
      const trust = trustObservation(world);
      const developer = trial.observe();
      assert.equal(JSON.parse(trust.metrics).open, originalOpenPulls(world.model.entities));
      assert.equal(developer.openPulls, originalOpenPulls(world.model.entities));
      assert.equal(developer.backlog, trust.backlog);
      assert.equal(trust.backlog, world.playbooks.aiTrust().timeline.at(-1).backlog);
      assert.deepEqual(world.errors, []);
    }
  }
});
