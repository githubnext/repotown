import { test } from "node:test";
import assert from "node:assert/strict";
import { actionConfig } from "../src/engine/action-resources.js";
import { createDeveloperProfile, effectiveSupervisionCapacity } from "../src/engine/developer-model.js";
import { developer, settings, workOf } from "../src/engine/playbooks/settings.js";

test("developer supervision defaults and overrides retain their separate model semantics", () => {
  const config = settings({ developerModel: true });
  const person = developer(config, "ada");
  assert.deepEqual(effectiveSupervisionCapacity(2, person.supervisionCapacity, person.coordinationTooling),
    effectiveSupervisionCapacity(2));
  assert.equal(createDeveloperProfile(1, "ada", 0, person.learningAlternative).learningAlternative, "engagement");

  const custom = developer(settings({ developerModel: true, developers: {
    ada: { supervisionCapacity: 32, coordinationTooling: 1, learningAlternative: "neutral" },
  } }), "ada");
  assert.equal(effectiveSupervisionCapacity(64, custom.supervisionCapacity, custom.coordinationTooling).saturated, false);
  assert.equal(createDeveloperProfile(1, "ada", 0, custom.learningAlternative).learningAlternative, "neutral");
  assert.throws(() => settings({ developers: { ada: { supervisionCapacity: 0 } } }), /supervisionCapacity/);
  assert.throws(() => settings({ developers: { ada: { coordinationTooling: 1.01 } } }), /coordinationTooling/);
  const disabled = settings({ developerModel: false });
  assert.equal(disabled.developerModel, false);
  assert.equal(disabled.organization, undefined);
});

test("review requirements and review routes remain independently configured", () => {
  const defaults = settings();
  assert.equal(defaults.requiredReviewers, 1);
  assert.equal(defaults.agentReviewRoute, "human");
  const config = settings({ requiredReviewers: 0, agentReviewRoute: "none" });
  assert.equal(config.requiredReviewers, 0);
  assert.equal(config.agentReviewRoute, "none");
  assert.equal(workOf({ reviewRoute: "bot", requiredReviewers: 0 }, "pull", true).work.reviewRoute, "bot");
  assert.throws(() => settings({ requiredReviewers: -1 }), /requiredReviewers/);
  assert.throws(() => workOf({ reviewRoute: "invalid" }, "pull", true), /reviewRoute/);
});

test("testing model flakiness is independent of playbook CI flake percent", () => {
  const defaults = settings({ testing: true });
  assert.equal(defaults.flakePercent, 25);
  assert.equal(defaults.testing.flakinessBase, 0.04);
  const config = settings({ flakePercent: 0, testing: { flakinessBase: 1 } });
  assert.equal(config.flakePercent, 0);
  assert.equal(config.testing.flakinessBase, 1);
  assert.throws(() => settings({ flakePercent: 100 }), /flakePercent/);
  assert.throws(() => settings({ testing: { flakinessBase: 1.01 } }), /flakinessBase/);
  assert.equal(settings({ testing: false }).testing, undefined);
});

test("town runner slots and Actions pool capacity preserve their independent inputs", () => {
  assert.equal(settings().runnerSlots, undefined);
  assert.equal(actionConfig({}).pools[0].capacity, 4);
  const config = settings({ runnerSlots: 1, actions: { capacity: 7 } });
  assert.equal(config.runnerSlots, 1);
  assert.equal(actionConfig(config.actions).pools[0].capacity, 7);
  assert.equal(settings({ actions: { capacity: 0 } }).runnerSlots, 4);
  assert.equal(actionConfig({ capacity: 0 }).pools[0].capacity, 0);
  assert.throws(() => settings({ runnerSlots: 0 }), /runnerSlots/);
  assert.throws(() => settings({ actions: { capacity: -1 } }), /capacity/);
});
