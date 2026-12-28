import assert from "node:assert/strict";
import archive from "../spec/empirical/friday-release-registered.json" with { type: "json" };
import { followFriday } from "./friday-release-replay.mjs";
import { isMain } from "../src/is-main.mjs";

export function bridge(seed, policy) {
  const [row, ...duplicates] = archive.observations.filter(r => r.seed === seed && r.config.policy === policy);
  assert.ok(row && !duplicates.length);
  const cuts = followFriday(seed, policy);
  const [fixed, follow] = cuts;
  assert.equal(fixed.exposure, row.state.customerMinutes);
  assert.equal(follow.exposure - fixed.exposure, row.state.followExposure);
  const measured = follow.incidents.filter(c => c.onset >= 2 * 10080 && c.onset < fixed.minute);
  assert.equal(measured.length, row.state.triggered);
  for (const incident of measured) {
    const old = row.state.incidents.find(c => c.id === incident.id);
    assert.deepEqual([incident.onset, incident.contained ?? -1, incident.recoveredAt ?? -1],
      [old.onset, old.containment, old.recovery]);
  }
  return { seed, policy, cuts: cuts.map(({ incidents, ...cut }) => cut), incidents: cuts.at(-1).incidents };
}

if (isMain(import.meta.url)) {
  for (const seed of archive.recipe.seeds) for (const policy of ["continuous", "cutoff"])
    console.log(JSON.stringify(bridge(seed, policy)));
}
