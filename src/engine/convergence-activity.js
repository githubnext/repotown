import town from "./index.js";
import { HOUR } from "./playbooks/calendar.js";
import { fail } from "./util.js";
import { activityPolicy, spatialProtocol } from "./convergence-spatial.js";

// A separate, timed interruption: Study H does not generate on-call traffic.
// No incident is inferred from an ordinary CI failure or an unmerged issue.
export function activityTrial(seed) {
  const owner = "eli";
  const data = { ...town.emptyCity("enterprise/response"),
    people: [{ id: owner, avatar: "mona", script: "idle" }],
    issues: [{ id: "i", work: { domain: "api", regions: ["menu"] } }] };
  const book = structuredClone(town.playbooks.find(b => b.id === "town.code"));
  const model = book.contributes.find(c => c.rule).rule.model;
  delete model.startDelayHours;
  delete model.workHours;
  model.startDelayMinutes = [[0, 50], [1, 50]];
  model.workMinutes = [[120, 50], [121, 50]];
  function run(mode) {
    const workTransition = activityPolicy(mode);
    const world = town.createWorld(data, { step: 1 / 72, seed: String(seed), simulation: {
      workTransition, meetings: [{ start: 645, minutes: 15 }], focusMinutes: 1, setupMinutes: 0,
      developers: { [owner]: { skills: { api: 100 }, localChecks: "test" } },
    } }, { scientific: true });
    world.playbooks.enable(book, [owner]);
    for (let minute = 0; minute < 480; minute++) {
      if (minute === 30) world.playbooks.request(owner, {
        source: "incident", urgency: "emergency", activity: "respond", target: "airport", seconds: 600,
      });
      world.step();
    }
    const { humanAccounting: h, trace, error, stats } = world.playbooks.snapshot();
    const t = h.transitions;
    if (world.errors.length || error || h.residualSeconds || t.unattributedSeconds || t.byAction.incident?.serviceSeconds !== 600)
      fail(`Unreconciled activity panel: ${error || JSON.stringify(world.errors)}`);
    const submitted = trace.find(row => row.type === "completed" && row.action === "code");
    return { policy: workTransition, submitted: stats.submissions, leadHours: submitted ? submitted.time / HOUR - 9 : null,
      scheduled: h.scheduledSeconds, occupied: h.occupiedSeconds, blocked: h.blockedSeconds, idle: h.idleSeconds,
      incident: t.byAction.incident.serviceSeconds, escalation: t.byAction.incident.coordinationSeconds,
      meeting: h.byActivity.meetings, testing: h.byActivity.testing, physical: t.physicalSeconds,
      coordination: t.coordinationSeconds, productive: t.serviceSeconds, interrupted: t.interrupted };
  }
  return Object.fromEntries(spatialProtocol.policies.map(mode => [mode, run(mode)]));
}
